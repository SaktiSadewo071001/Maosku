import { randomUUID } from 'node:crypto'
import { parse } from 'csv-parse/sync'
import { csvText, dcXml, marcXml, slimsCsv, slimsFields } from './ops-formats.js'

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}

function field(value, name, max = 200, optional = false) {
  if (optional && value == null) return ''
  check(typeof value === 'string' && (optional || value.trim()), `Lengkapi ${name}.`)
  check(value.trim().length <= max && !value.includes('\0'), `Periksa ${name} (maks. ${max} karakter).`)
  return value.trim()
}

function number(value, name, min = 1, max = 100000) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  check(Number.isSafeInteger(n) && n >= min && n <= max, `Periksa ${name}.`)
  return n
}

function website(value) {
  const url = field(value, 'tautan', 2048)
  check(/^https?:\/\//i.test(url) && URL.canParse(url), 'Gunakan tautan http atau https yang valid.')
  return url
}

function authorize(user, staffOnly) {
  check(user, 'Silakan masuk dahulu.', 401)
  check(!staffOnly || isStaff(user), 'Khusus petugas.', 403)
}

function changed(result) {
  check(result.changes, 'Data tidak ditemukan. Muat ulang halaman.', 404)
}

const isStaff = user => ['admin', 'superadmin'].includes(user?.role)

function seedCommunity(db) {
  const now = Date.now()
  const day = 86_400_000
  const midnight = Math.floor((now + 7 * 3600000) / day) * day - 7 * 3600000
  const insert = db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?)')
  for (const [offset, hour, title, location, capacity, description] of [
    [2, 10, 'Dongeng di bawah pohon', 'Taman baca', 24, 'Bawa tikar dan dengarkan cerita rakyat bersama keluarga. Anak boleh membawa boneka kesayangannya.'],
    [5, 15, 'Klub baca sore', 'Ruang diskusi', 16, 'Bawa satu buku yang berkesan untukmu. Kita bergiliran membaca satu halaman dan berbagi cerita di balik pilihan itu.'],
    [9, 9, 'Menulis cerita dari foto', 'Aula utama', 20, 'Pilih sebuah foto dari album keluarga dan ubah kenangan di dalamnya menjadi cerita pendek.'],
    [17, 13, 'Lokakarya jurnal baca', 'Ruang kreatif', 12, 'Buat jurnal baca pertamamu dengan kertas daur ulang. Semua alat dan bahan tersedia di tempat.']
  ]) insert.run(randomUUID(), title, description, location, midnight + offset * day + hour * 3600000, capacity)
  const publish = db.prepare('INSERT INTO news VALUES (?,?,?,?)')
  publish.run(randomUUID(), 'Titip buku pilihanmu di loket', 'Pilih cabang saat memesan buku fisik. Petugas akan menyimpannya selama 48 jam. Siapkan kartu anggota dan kode reservasi saat mengambil buku.', now)
  publish.run(randomUUID(), 'Punya rekomendasi buku?', 'Kirim judul dan nama penulis lewat Usulan buku. Kamu bisa mengikuti hasil peninjauan pustakawan di halaman yang sama.', now - day)
}

function saveBook(db, data) {
  const id = data.id == null ? randomUUID() : field(data.id, 'ID buku')
  const previous = data.id != null && db.prepare('SELECT * FROM books WHERE id=?').get(id)
  check(data.id == null || previous, 'Buku tidak ditemukan.', 404)
  const title = field(data.title, 'judul', 500)
  const author = field(data.author, 'penulis', 500)
  const category = field(data.category, 'kategori')
  const description = field(data.description, 'deskripsi', 8000, true)
  const cover = field(data.cover, 'sampul', 2048, true)
  if (cover && !/^\/covers\/[\w.-]+$/.test(cover)) website(cover)
  const isbn = field(data.isbn, 'ISBN', 100, true)
  check(['anak', 'remaja', 'dewasa'].includes(data.age), 'Pilih kelompok usia.')
  const digital = number(data.digital ?? 0, 'jumlah salinan digital', 0)
  const curated = Number(data.curated === true || data.curated === 1)
  const license = field(data.license, 'izin', 500, true)
  const source = field(data.source, 'sumber', 2048, true)
  const replacement = field(data.content, 'isi buku', 1000000, true)
  const content = data.clearText === true ? '' : replacement || previous?.content || ''
  if (digital) {
    check(source && license && license.toLowerCase() !== 'tanpa izin' && content.trim(),
      'Lengkapi sumber, izin, dan isi buku untuk pinjaman digital.')
  }
  const values = [title, author, category, data.age, description, cover, isbn, license, source, content, digital, curated]
  if (previous) {
    const { active } = db.prepare(
      "SELECT COUNT(*) AS active FROM loans WHERE bookId=? AND copyId IS NULL AND status='active'"
    ).get(id)
    check(active <= digital, `Masih ada ${active} pinjaman digital aktif.`, 409)
    check(!active || (content === previous.content && source === previous.source && license === previous.license),
      'Tunggu pinjaman digital selesai sebelum mengubah sumber, izin, atau teks.', 409)
    db.prepare(`UPDATE books SET title=?,author=?,category=?,age=?,description=?,cover=?,isbn=?,
      license=?,source=?,content=?,digital=?,curated=? WHERE id=?`).run(...values, id)
  } else {
    db.prepare('INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(id, ...values, Date.now())
  }
  return { id }
}

function importCatalog(db, data) {
  const text = field(data.csv, 'CSV', 1000000)
  let rows
  try {
    rows = parse(text, {
      bom: true, trim: true, skip_empty_lines: true, max_record_size: 65536,
      delimiter: data.delimiter === ';' ? ';' : ','
    })
  } catch (error) {
    check(false, `Periksa format CSV di sekitar baris ${error.lines || 1}.`)
  }
  const first = rows[0]?.map(name => name.toLowerCase())
  const hasHeader = first?.includes('title') || first?.includes('judul')
  check(hasHeader || first?.length === slimsFields.length, 'Cantumkan kepala kolom atau gunakan 18 kolom SLiMS.')
  const columns = hasHeader ? first : slimsFields
  if (hasHeader) rows.shift()
  check(rows.length > 0 && rows.length <= 2000, 'Impor 1–2.000 judul sekaligus.')
  const unpack = item => (item || '').replace(/^<|>$/g, '').replaceAll('><', ', ')
  for (const [index, row] of rows.entries()) {
    const record = Object.fromEntries(columns.map((name, i) => [name, row[i]]))
    const title = record.title || record.judul
    check(title, `Judul pada data ke-${index + 1} kosong. Belum ada data yang disimpan.`)
    saveBook(db, {
      title, age: 'dewasa',
      author: unpack(record.authors || record.author || record.penulis || record.sor) || 'Tanpa nama',
      category: unpack(record.topics || record.category || record.kategori) || 'Umum',
      isbn: record.isbn_issn || record.isbn,
      description: record.notes || record.description || record.deskripsi
    })
  }
  return { count: rows.length }
}

function report(db, query) {
  function startOfDay(day) {
    const stamp = Date.parse(day + 'T00:00:00Z')
    check(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(day), 'Periksa tanggal laporan.')
    return stamp - 7 * 3600000
  }
  const from = query.from ? startOfDay(query.from) : 0
  const until = query.to ? startOfDay(query.to) + 86_400_000 : Number.MAX_SAFE_INTEGER
  check(from < until, 'Tanggal awal melewati tanggal akhir.')
  const count = sql => db.prepare(sql).get(from, until).n
  return {
    visits: count('SELECT coalesce(SUM(count),0) AS n FROM visits WHERE createdAt>=? AND createdAt<?'),
    members: count("SELECT COUNT(*) AS n FROM users WHERE role='anggota' AND createdAt>=? AND createdAt<?"),
    loans: count("SELECT COUNT(*) AS n FROM loans WHERE status IN ('active','returned') AND startAt>=? AND startAt<?"),
    categories: db.prepare('SELECT category,COUNT(*) AS count FROM books GROUP BY category ORDER BY count DESC, category').all()
  }
}

function exportData(db, format, query) {
  if (format === 'report') {
    const data = report(db, query)
    return csvText([
      ['Indikator', 'Jumlah', 'Mulai (WIB)', 'Sampai (WIB)'],
      ['Kunjungan', data.visits, query.from, query.to],
      ['Anggota baru', data.members, query.from, query.to],
      ['Peminjaman', data.loans, query.from, query.to],
      ['Kategori saat ini', 'Jumlah judul', '', ''],
      ...data.categories.map(c => [c.category, c.count, '', ''])
    ])
  }
  check(['slims', 'dc', 'marc'].includes(format), 'Format tidak tersedia.', 404)
  const books = db.prepare(`
    SELECT b.id,title,author,category,description,isbn,license,source,
      (SELECT group_concat('<'||c.id||'>','') FROM copies c WHERE c.bookId=b.id) AS codes
    FROM books b ORDER BY title
  `).all()
  if (format === 'slims') return slimsCsv(books)
  return format === 'dc' ? dcXml(books) : marcXml(books)
}

export function setupOps(router, db) {
  const firstRun = !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='events'").get()
  db.exec(`
    CREATE TABLE IF NOT EXISTS branches(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL, hours TEXT NOT NULL, map TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS books(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, category TEXT NOT NULL,
      age TEXT NOT NULL, description TEXT, cover TEXT NOT NULL, isbn TEXT, license TEXT,
      source TEXT, content TEXT, digital INTEGER NOT NULL DEFAULT 0, curated INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL, popularity INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS copies(
      id TEXT PRIMARY KEY, bookId TEXT NOT NULL REFERENCES books(id),
      branchId TEXT NOT NULL REFERENCES branches(id), shelf TEXT NOT NULL,
      condition TEXT NOT NULL CHECK(condition IN ('baik','rusak','hilang'))
    );
    CREATE INDEX IF NOT EXISTS copies_by_book ON copies(bookId, branchId);
    CREATE TABLE IF NOT EXISTS events(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, location TEXT NOT NULL,
      startAt INTEGER NOT NULL, capacity INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS signups(
      eventId TEXT REFERENCES events(id) ON DELETE CASCADE, userId TEXT NOT NULL REFERENCES users(id),
      PRIMARY KEY(eventId, userId)
    );
    CREATE TABLE IF NOT EXISTS news(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS suggestions(
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, author TEXT NOT NULL, status TEXT NOT NULL, createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS visits(
      id TEXT PRIMARY KEY, branchId TEXT NOT NULL REFERENCES branches(id),
      count INTEGER NOT NULL, createdAt INTEGER NOT NULL
    );
  `)
  const hasMode = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='authMode'").get()
  const demo = hasMode ? db.prepare('SELECT demo FROM authMode').get()?.demo :
    process.env.NODE_ENV !== 'production' && !['0', 'false'].includes(process.env.DEMO)
  if (firstRun && demo) seedCommunity(db)

  function post(name, handler, staffOnly = true) {
    router.post('/ops/' + name, (req, res) => {
      authorize(req.user, staffOnly)
      db.exec('BEGIN IMMEDIATE')
      let data
      try {
        data = handler(req.body ?? {}, req.user)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      res.json(data || { ok: true })
    })
  }

  post('event', data => {
    const id = data.id == null ? randomUUID() : field(data.id, 'ID kegiatan')
    const title = field(data.title, 'nama kegiatan')
    const description = field(data.description, 'deskripsi', 4000, true)
    const location = field(data.location, 'lokasi')
    const startAt = number(data.startAt, 'jadwal kegiatan', Date.now() + 1, 253402300799999)
    const capacity = number(data.capacity, 'kuota')
    if (data.id == null) {
      db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?)').run(id, title, description, location, startAt, capacity)
    } else {
      const { total } = db.prepare('SELECT COUNT(*) AS total FROM signups WHERE eventId=?').get(id)
      check(total <= capacity, `Sudah ada ${total} pendaftar. Tambah kuota.`, 409)
      changed(db.prepare('UPDATE events SET title=?,description=?,location=?,startAt=?,capacity=? WHERE id=?')
        .run(title, description, location, startAt, capacity, id))
    }
    return { id }
  })

  post('remove-event', data => {
    changed(db.prepare('DELETE FROM events WHERE id=?').run(field(data.id, 'ID kegiatan')))
  })

  post('join', (data, user) => {
    const id = field(data.id, 'ID kegiatan')
    const event = db.prepare('SELECT * FROM events WHERE id=?').get(id)
    check(event, 'Kegiatan tidak ditemukan.', 404)
    check(event.startAt > Date.now(), 'Pendaftaran sudah ditutup.', 409)
    const { total, joined } = db.prepare(
      'SELECT COUNT(*) AS total, MAX(userId=?) AS joined FROM signups WHERE eventId=?'
    ).get(user.id, id)
    check(!joined, 'Kamu sudah terdaftar.', 409)
    check(total < event.capacity, 'Kuota sudah penuh.', 409)
    db.prepare('INSERT INTO signups VALUES (?,?)').run(id, user.id)
  }, false)

  post('cancel', (data, user) => {
    changed(db.prepare('DELETE FROM signups WHERE eventId=? AND userId=?').run(field(data.id, 'ID kegiatan'), user.id))
  }, false)

  post('news', data => {
    const title = field(data.title, 'judul')
    const body = field(data.body, 'isi pengumuman', 8000)
    const id = data.id == null ? randomUUID() : field(data.id, 'ID pengumuman')
    if (data.id == null) db.prepare('INSERT INTO news VALUES (?,?,?,?)').run(id, title, body, Date.now())
    else changed(db.prepare('UPDATE news SET title=?,body=? WHERE id=?').run(title, body, id))
    return { id }
  })

  post('remove-news', data => {
    changed(db.prepare('DELETE FROM news WHERE id=?').run(field(data.id, 'ID pengumuman')))
  })

  post('suggest', (data, user) => {
    const id = randomUUID()
    db.prepare('INSERT INTO suggestions VALUES (?,?,?,?,?,?)').run(
      id, user.id, field(data.title, 'judul'), field(data.author, 'penulis', 300, true), 'Menunggu', Date.now()
    )
    return { id }
  }, false)

  post('review', data => {
    check(['Menunggu', 'Diterima', 'Ditolak'].includes(data.status), 'Pilih status usulan.')
    changed(db.prepare('UPDATE suggestions SET status=? WHERE id=?').run(data.status, field(data.id, 'ID usulan')))
  })

  post('branch', data => {
    const name = field(data.name, 'nama cabang')
    const address = field(data.address, 'alamat', 500)
    const hours = field(data.hours, 'jam layanan', 500)
    const map = website(data.map)
    const id = data.id == null ? randomUUID() : field(data.id, 'ID cabang')
    if (data.id == null) db.prepare('INSERT INTO branches VALUES (?,?,?,?,?)').run(id, name, address, hours, map)
    else changed(db.prepare('UPDATE branches SET name=?,address=?,hours=?,map=? WHERE id=?')
      .run(name, address, hours, map, id))
    return { id }
  })

  function branch(value) {
    const id = field(value, 'cabang')
    check(db.prepare('SELECT id FROM branches WHERE id=?').get(id), 'Cabang tidak ditemukan.', 404)
    return id
  }

  post('visit', data => {
    db.prepare('INSERT INTO visits VALUES (?,?,?,?)').run(
      randomUUID(), branch(data.branchId), number(data.count, 'jumlah pengunjung'), Date.now()
    )
  })

  post('book', data => saveBook(db, data))
  post('import', data => importCatalog(db, data))

  post('copy', data => {
    const id = field(data.id, 'barcode', 100)
    const bookId = field(data.bookId, 'buku')
    const branchId = branch(data.branchId)
    const shelf = field(data.shelf, 'rak', 100)
    const condition = data.condition
    check(['baik', 'rusak', 'hilang'].includes(condition), 'Pilih kondisi buku.')
    check(db.prepare('SELECT id FROM books WHERE id=?').get(bookId), 'Buku tidak ditemukan.', 404)
    const copy = db.prepare('SELECT bookId FROM copies WHERE id=?').get(id)
    if (data.edit === true) {
      check(copy?.bookId === bookId, 'Eksemplar tidak sesuai judul.', 404)
      const busy = db.prepare("SELECT 1 FROM loans WHERE copyId=? AND status IN ('active','reserved')").get(id)
      check(!busy, 'Eksemplar sedang dipinjam atau dipesan.', 409)
      db.prepare('UPDATE copies SET branchId=?,shelf=?,condition=? WHERE id=?').run(branchId, shelf, condition, id)
    } else {
      check(!copy, 'Barcode sudah digunakan.', 409)
      db.prepare('INSERT INTO copies VALUES (?,?,?,?,?)').run(id, bookId, branchId, shelf, condition)
    }
    return { id }
  })

  post('inventory', data => {
    const branchId = branch(data.branchId)
    check(Array.isArray(data.barcodes), 'Masukkan daftar barcode.')
    const scans = new Set(data.barcodes.map(code => field(code, 'barcode', 100)))
    const copies = db.prepare(`
      SELECT c.id,l.status FROM copies c LEFT JOIN loans l
        ON c.id=l.copyId AND l.status IN ('active','reserved')
      WHERE c.branchId=? ORDER BY c.id
    `).all(branchId)
    const result = { borrowed: [], reserved: [], missing: [], found: [] }
    for (const { id, status } of copies) {
      const scanned = scans.delete(id)
      if (status === 'active') result.borrowed.push(id)
      else if (status === 'reserved') result.reserved.push(id)
      else if (scanned) result.found.push(id)
      else result.missing.push(id)
    }
    return { ...result, unknown: [...scans] }
  })

  router.get('/ops/report', (req, res) => {
    authorize(req.user, true)
    res.json(report(db, req.query))
  })

  router.get('/ops/export/:format', (req, res) => {
    authorize(req.user, true)
    const { format } = req.params
    const body = exportData(db, format, req.query)
    const ext = ['slims', 'report'].includes(format) ? 'csv' : 'xml'
    res.attachment(`maosku-${format}.${ext}`).send(body)
  })
}

export function opsState(db, user) {
  const branches = db.prepare('SELECT * FROM branches ORDER BY name').all()
  const events = db.prepare(`
    SELECT e.*, capacity - COUNT(s.userId) AS remaining, MAX(s.userId = ?) AS joined
    FROM events e LEFT JOIN signups s ON s.eventId = e.id
    GROUP BY e.id ORDER BY e.startAt
  `).all(user?.id ?? null).map(e => ({ ...e, joined: Boolean(e.joined) }))
  const news = db.prepare('SELECT * FROM news ORDER BY createdAt DESC').all()
  const suggestions = user ? db.prepare(`
    SELECT id,title,author,status,createdAt FROM suggestions
    WHERE userId = ? OR ? ORDER BY createdAt DESC
  `).all(user.id, Number(isStaff(user))) : []
  return { branches, events, news, suggestions }
}
