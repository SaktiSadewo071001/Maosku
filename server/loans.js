import { randomBytes } from 'node:crypto'

const day = 86_400_000
const openLicenses = new Set(['CC BY 4.0', 'Domain publik', 'CC0'])
const inUse = "status IN ('reserved','active')"
const availableCopy = `condition='baik' AND NOT EXISTS (
  SELECT 1 FROM loans WHERE copyId=copies.id AND ${inUse}
)`
const digitalStock = `digital - (
  SELECT COUNT(*) FROM loans WHERE bookId=books.id AND copyId IS NULL AND status='active'
)`
const readable = `digital>0 AND trim(source)<>'' AND lower(trim(license)) NOT IN ('','tanpa izin')
  AND trim(content, char(9)||char(10)||char(13)||' ')<>''`

export function setupLoans(router, db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS loans(
      id TEXT PRIMARY KEY COLLATE NOCASE, userId TEXT REFERENCES users(id), bookId TEXT NOT NULL REFERENCES books(id),
      copyId TEXT REFERENCES copies(id), branchId TEXT REFERENCES branches(id),
      status TEXT NOT NULL CHECK(status IN ('reserved','active','returned','cancelled')),
      createdAt INTEGER NOT NULL, startAt INTEGER, dueAt INTEGER NOT NULL, returnedAt INTEGER,
      finished INTEGER NOT NULL DEFAULT 0, fine INTEGER NOT NULL DEFAULT 0, waived INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_loan_per_copy ON loans(copyId) WHERE ${inUse};
    CREATE UNIQUE INDEX IF NOT EXISTS one_loan_per_format ON loans(userId,bookId,(copyId IS NULL)) WHERE ${inUse};
    CREATE INDEX IF NOT EXISTS personal_loans ON loans(userId, createdAt);
    CREATE INDEX IF NOT EXISTS digital_loans ON loans(bookId) WHERE copyId IS NULL AND status='active';
    CREATE INDEX IF NOT EXISTS loan_expiry ON loans(dueAt) WHERE ${inUse};
    CREATE TABLE IF NOT EXISTS favorites(
      userId TEXT REFERENCES users(id), bookId TEXT REFERENCES books(id), PRIMARY KEY(userId,bookId)
    );
    CREATE TABLE IF NOT EXISTS reading_totals(userId TEXT PRIMARY KEY REFERENCES users(id), completed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS loan_policy(id INTEGER PRIMARY KEY, finePerDay INTEGER NOT NULL);
    INSERT OR IGNORE INTO loan_policy VALUES (1,1000);
  `)

  // Keep all stock checks and writes inside one synchronous SQLite transaction.
  function post(path, action) {
    router.post(path, (req, res) => {
      signedIn(req.user)
      const now = Date.now()
      expireLoans(db, now)
      db.exec('BEGIN IMMEDIATE')
      let result
      try {
        result = action(req.body || {}, req.user, now)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      // A service desk receipt does not include the member's personal reading progress.
      if (result.loan && result.loan.userId !== req.user.id) delete result.loan.finished
      res.json(result)
    })
  }

  post('/reserve', (body, user, now) => {
    const copy = db.prepare(`SELECT * FROM copies WHERE bookId=? AND branchId=? AND ${availableCopy}
      ORDER BY id LIMIT 1`).get(code(body.bookId), code(body.branchId))
    if (!copy) fail(409, 'Semua salinan di cabang ini sedang tidak tersedia.')
    return createLoan(db, now, user.id, copy.bookId, copy, true)
  })

  post('/borrow', (body, user, now) => {
    const book = db.prepare(`SELECT id FROM books WHERE id=? AND ${readable} AND (${digitalStock})>0`)
      .get(code(body.bookId))
    if (!book) fail(409, 'Salinan digital tidak tersedia.')
    return createLoan(db, now, user.id, book.id)
  })

  post('/cancel', (body, user, now) => {
    const loan = findLoan(db, body.id)
    owner(user, loan)
    if (loan.status !== 'reserved') fail(409, 'Reservasi ini sudah tidak aktif.')
    db.prepare("UPDATE loans SET status='cancelled',returnedAt=? WHERE id=?").run(now, loan.id)
    return { ok: true }
  })

  post('/favorite', (body, user) => {
    const id = code(body.bookId)
    if (!db.prepare('SELECT 1 FROM books WHERE id=?').get(id)) fail(404, 'Buku tidak ditemukan.')
    const removed = db.prepare('DELETE FROM favorites WHERE userId=? AND bookId=?').run(user.id, id)
    if (!removed.changes) db.prepare('INSERT INTO favorites VALUES (?,?)').run(user.id, id)
    return { favorite: !removed.changes }
  })

  post('/finish', (body, user) => {
    const loan = findLoan(db, body.id)
    owner(user, loan)
    if (loan.status !== 'active' || loan.finished) fail(409, 'Bacaan sudah selesai atau pinjaman tidak aktif.')
    db.prepare('UPDATE loans SET finished=1 WHERE id=?').run(loan.id)
    db.prepare(`INSERT INTO reading_totals VALUES (?,1)
      ON CONFLICT(userId) DO UPDATE SET completed=completed+1`).run(user.id)
    return { ok: true }
  })

  post('/clear-history', (body, user) => {
    db.prepare("UPDATE loans SET userId=NULL WHERE userId=? AND status IN ('cancelled','returned')").run(user.id)
    return { ok: true }
  })

  post('/lookup', (body, user, now) => {
    staff(user)
    const key = code(body.code)
    const finePerDay = rate(db)
    const loans = db.prepare(`SELECT l.id,l.copyId,l.userId,l.bookId,l.status,l.dueAt,l.branchId,u.name
      FROM loans l JOIN users u ON u.id=l.userId
      WHERE l.copyId IS NOT NULL AND l.status IN ('reserved','active')
      AND (u.id=? OR l.id=? OR l.copyId=?) ORDER BY l.dueAt`).all(key, key, key)
    return { loans: loans.map(l => withFine(l, finePerDay, now)) }
  })

  post('/lend', (body, user, now) => {
    staff(user)
    const borrower = activeUser(db, body.userId)
    const copy = db.prepare(`SELECT * FROM copies WHERE id=? AND ${availableCopy}`).get(code(body.copyId))
    if (!copy) fail(409, 'Eksemplar tidak tersedia. Periksa kode atau cari reservasi anggota.')
    return createLoan(db, now, borrower.id, copy.bookId, copy)
  })

  post('/pickup', (body, user, now) => {
    staff(user)
    const loan = findLoan(db, body.id)
    if (loan.status !== 'reserved') fail(409, 'Reservasi ini sudah tidak aktif.')
    activeUser(db, loan.userId)
    matchCopy(loan, body.copyId)
    const valid = db.prepare(`SELECT 1 FROM copies WHERE id=? AND bookId=? AND branchId=? AND condition='baik'`)
      .get(loan.copyId, loan.bookId, loan.branchId)
    if (!valid) fail(409, 'Eksemplar tidak siap diambil.')
    db.prepare("UPDATE loans SET status='active',startAt=?,dueAt=? WHERE id=?").run(now, now + 14 * day, loan.id)
    db.prepare('UPDATE books SET popularity=popularity+1 WHERE id=?').run(loan.bookId)
    return { loan: findLoan(db, loan.id) }
  })

  post('/policy', (body, user) => {
    staff(user)
    const amount = body.finePerDay
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000) {
      fail(400, 'Masukkan nominal rupiah utuh dari 0 hingga 1.000.000.000.')
    }
    db.prepare('UPDATE loan_policy SET finePerDay=? WHERE id=1').run(amount)
    return { finePerDay: amount }
  })

  post('/return', (body, user, now) => {
    const loan = findLoan(db, body.id)
    if (loan.copyId) {
      staff(user)
      matchCopy(loan, body.copyId)
    } else owner(user, loan)
    if (loan.status !== 'active') fail(409, 'Pinjaman sudah berakhir atau belum diambil.')
    const { fine } = withFine(loan, rate(db), now)
    if (body.expectedFine !== undefined && body.expectedFine !== fine) {
      fail(409, 'Denda berubah. Cari ulang transaksi untuk melihat jumlah terbaru.')
    }
    const waived = fine > 0 && body.waived === true
    if (fine && waived === (body.settled === true)) fail(409, 'Pilih pelunasan atau pembebasan denda.')
    db.prepare("UPDATE loans SET status='returned',returnedAt=?,fine=?,waived=? WHERE id=?")
      .run(now, waived ? 0 : fine, Number(waived), loan.id)
    return { loan: findLoan(db, loan.id) }
  })

  router.get('/read/:id', (req, res) => {
    signedIn(req.user)
    const now = Date.now()
    expireLoans(db, now)
    const book = db.prepare(`SELECT l.id,l.bookId,l.dueAt,b.title,b.author,b.license,b.source,b.content
      FROM loans l JOIN books b ON b.id=l.bookId
      WHERE l.id=? AND l.userId=? AND l.copyId IS NULL AND l.status='active' AND l.dueAt>? AND ${readable}`)
      .get(req.params.id, req.user.id, now)
    if (!book) fail(403, 'Akses bacaan berakhir atau pinjaman tidak ditemukan.')
    res.set('Cache-Control', 'private, no-store').json({ ...book, downloadable: openLicenses.has(book.license) })
  })
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

function signedIn(user) {
  if (!user) fail(401, 'Silakan masuk dahulu.')
}

function owner(user, loan) {
  if (user.id !== loan.userId) fail(403, 'Anda tidak memiliki akses ke pinjaman ini.')
}

function staff(user) {
  if (!['admin', 'superadmin'].includes(user.role)) fail(403, 'Hanya petugas yang dapat melakukan tindakan ini.')
}

function activeUser(db, id) {
  const borrower = db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(code(id))
  if (!borrower) fail(409, 'Nomor anggota tidak ditemukan atau sudah nonaktif.')
  return borrower
}

function matchCopy(loan, copyId) {
  if (code(copyId) !== loan.copyId) fail(409, 'Barcode tidak cocok dengan eksemplar pada transaksi.')
}

function code(value) {
  if (typeof value !== 'string' || !value.trim()) fail(400, 'Kode belum lengkap.')
  return value.trim()
}

function findLoan(db, id) {
  const loan = db.prepare('SELECT * FROM loans WHERE id=?').get(code(id))
  if (!loan) fail(404, 'Transaksi tidak ditemukan.')
  return loan
}

function createLoan(db, now, userId, bookId, copy = null, reserved = false) {
  const duplicate = db.prepare(`SELECT 1 FROM loans WHERE userId=? AND bookId=?
    AND (copyId IS NULL)=? AND ${inUse}`).get(userId, bookId, Number(!copy))
  if (duplicate) fail(409, 'Buku dengan format ini sudah ada di rak anggota.')
  const id = 'R-' + randomBytes(5).toString('hex').toUpperCase()
  const dueAt = now + (reserved ? 2 : copy ? 14 : 7) * day
  db.prepare(`INSERT INTO loans(id,userId,bookId,copyId,branchId,status,createdAt,startAt,dueAt)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, userId, bookId, copy?.id ?? null, copy?.branchId ?? null,
    reserved ? 'reserved' : 'active', now, reserved ? null : now, dueAt)
  if (!reserved) db.prepare('UPDATE books SET popularity=popularity+1 WHERE id=?').run(bookId)
  return { loan: findLoan(db, id) }
}

export function expireLoans(db, now = Date.now()) {
  db.prepare(`UPDATE loans SET status='cancelled',returnedAt=dueAt
    WHERE status='reserved' AND dueAt<=?`).run(now)
  db.prepare(`UPDATE loans SET status='returned',returnedAt=dueAt
    WHERE status='active' AND copyId IS NULL AND dueAt<=?`).run(now)
}

function rate(db) {
  return db.prepare('SELECT finePerDay FROM loan_policy WHERE id=1').get().finePerDay
}

function withFine(loan, finePerDay, now) {
  if (loan.copyId && loan.status === 'active') {
    const lateDays = Math.max(0, Math.ceil((now - loan.dueAt) / day))
    return { ...loan, lateDays, fine: lateDays * finePerDay }
  }
  return loan
}

export function loanState(db, user) {
  const now = Date.now()
  expireLoans(db, now)
  const finePerDay = rate(db)
  const byBook = new Map()
  for (const copy of db.prepare(`SELECT copies.*, (${availableCopy}) AS available FROM copies`).all()) {
    if (!byBook.has(copy.bookId)) byBook.set(copy.bookId, [])
    byBook.get(copy.bookId).push({ ...copy, available: Boolean(copy.available) })
  }
  const books = db.prepare(`SELECT id,title,author,category,age,description,cover,isbn,
    license,source,digital,curated,createdAt,popularity,
    (${readable}) AS readable, (${digitalStock}) AS digitalAvailable FROM books`).all().map(book => ({
    ...book, copies: byBook.get(book.id) || [],
    readable: Boolean(book.readable), downloadable: Boolean(book.readable && openLicenses.has(book.license)),
    digitalAvailable: book.readable ? Math.max(0, book.digitalAvailable) : 0
  }))
  const loans = user ? db.prepare('SELECT * FROM loans WHERE userId=? ORDER BY createdAt DESC').all(user.id)
    .map(loan => withFine(loan, finePerDay, now)) : []
  const favorites = user ? db.prepare('SELECT bookId FROM favorites WHERE userId=?').all(user.id).map(r => r.bookId) : []
  const totals = user && db.prepare('SELECT completed FROM reading_totals WHERE userId=?').get(user.id)
  const reservations = ['admin','superadmin'].includes(user?.role)
    ? db.prepare(`SELECT id,bookId,copyId,branchId,dueAt FROM loans
        WHERE status='reserved' ORDER BY dueAt`).all().map(row => ({ ...row }))
    : []
  return { books, loans, favorites, reservations, completed: totals?.completed || 0, finePerDay }
}
