import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'

const minute = 60_000
const roles = ['anggota', 'admin', 'superadmin']
const ageGroups = ['anak', 'remaja', 'dewasa']
const profile = 'id, name, email, age, role, parentId'

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}
function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}
function digest(value) {
  return createHash('sha256').update(value).digest('hex')
}
function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    fail(400, 'Gunakan kata sandi sepanjang 8–128 karakter.')
  }
  const salt = randomBytes(16).toString('hex')
  return salt + '.' + scryptSync(password, salt, 64).toString('hex')
}
function matches(password, stored) {
  if (!stored || typeof password !== 'string' || password.length > 128) return false
  const [salt, hash] = stored.split('.')
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'))
}

function insertUser(db, {
  id = 'M-' + randomBytes(6).toString('hex').toUpperCase(), name, email = null, age = 'dewasa',
  role = 'anggota', parentId = null, hash = null, googleId = null,
}) {
  db.prepare(`INSERT INTO users (id, name, email, age, role, parentId, createdAt, hash, googleId)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, name, email, age, role, parentId, Date.now(), hash, googleId)
  return id
}

function setupTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY COLLATE NOCASE, name TEXT NOT NULL, email TEXT UNIQUE COLLATE NOCASE,
      age TEXT NOT NULL, role TEXT NOT NULL, parentId TEXT REFERENCES users(id),
      active INTEGER NOT NULL DEFAULT 1, createdAt INTEGER NOT NULL, hash TEXT, googleId TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, hash TEXT NOT NULL,
      codeHash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS authMode (demo INTEGER PRIMARY KEY);
  `)
  const local = ['127.0.0.1', 'localhost', '::1'].includes(process.env.HOST || '127.0.0.1')
  const demo = local && process.env.NODE_ENV !== 'production' && !['0', 'false'].includes(process.env.DEMO)
  const mode = db.prepare('SELECT demo FROM authMode').get()
  if (!mode) db.prepare('INSERT INTO authMode VALUES (?)').run(+demo)
  if (mode?.demo && !demo) throw new Error('Gunakan basis data terpisah untuk produksi dan demo lokal.')
  if (db.prepare("SELECT 1 FROM users WHERE role = 'superadmin' LIMIT 1").get()) return
  if (mode?.demo ?? demo) {
    for (const [role, name] of [['anggota', 'Ayu Lestari'], ['admin', 'Bayu Setiawan'], ['superadmin', 'Rani Putri']]) {
      insertUser(db, { id: role, name, role, hash: passwordHash('Maosku123!') })
    }
  } else if (process.env.SUPERADMIN_PASSWORD) {
    insertUser(db, { id: 'superadmin', name: 'Superadmin', role: 'superadmin', hash: passwordHash(process.env.SUPERADMIN_PASSWORD) })
  }
}

export function authState(db, user) {
  const children = user ? db.prepare('SELECT id, name, age, active FROM users WHERE parentId = ? ORDER BY name').all(user.id) : []
  const users = user?.role === 'superadmin'
    ? db.prepare(`SELECT ${profile}, active, createdAt FROM users ORDER BY name COLLATE NOCASE`).all()
    : []
  const demo = Boolean(db.prepare('SELECT demo FROM authMode').get().demo)
  const googleOnly = Boolean(user && db.prepare('SELECT 1 FROM users WHERE id = ? AND hash IS NULL').get(user.id))
  return { user, children, users, demo, googleOnly, googleClientId: process.env.GOOGLE_CLIENT_ID || '' }
}

function requireUser(req) {
  if (!req.user) fail(401, 'Silakan masuk terlebih dahulu.')
}

function fullName(value) {
  const name = clean(value)
  if (!name || name.length > 80) fail(400, 'Nama wajib diisi, maksimal 80 karakter.')
  return name
}

function emailAddress(db, value, currentId = '') {
  const email = clean(value).toLowerCase()
  if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
    fail(400, 'Periksa kembali alamat email.')
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id != ?').get(email, currentId)) {
    fail(409, 'Email ini sudah terdaftar. Silakan masuk dengan akun Anda.')
  }
  return email
}

function rateLimiter() {
  const attempts = new Map()
  return (key, limit) => {
    const now = Date.now()
    for (const [key, item] of attempts) if (item.until <= now) attempts.delete(key)
    const item = attempts.get(key) || { until: now + 10 * minute, count: 0 }
    if (++item.count > limit) fail(429, 'Terlalu banyak percobaan. Coba lagi dalam 10 menit.')
    attempts.set(key, item)
    return () => attempts.delete(key)
  }
}

function changePassword(db, id, password) {
  db.prepare('UPDATE users SET hash = ? WHERE id = ?').run(passwordHash(password), id)
  db.prepare('DELETE FROM sessions WHERE userId = ?').run(id)
}

function manageUser(db, body) {
  const { action, role, password, active } = body
  if (action === 'create') {
    if (!roles.includes(role)) fail(400, 'Pilih peran pengguna.')
    return insertUser(db, {
      name: fullName(body.name), email: emailAddress(db, body.email), role, hash: passwordHash(password),
    })
  }
  const target = db.prepare(`SELECT ${profile}, active, googleId FROM users WHERE id = ?`).get(clean(body.id))
  if (!target) fail(404, 'Pengguna tidak ditemukan.')
  const id = target.id
  const nextRole = role ?? target.role
  const demoting = action === 'update' && nextRole !== 'superadmin'
  const disabling = action === 'status' && active === false
  if (target.active && target.role === 'superadmin' && (demoting || disabling)) {
    const replacement = db.prepare("SELECT 1 FROM users WHERE active = 1 AND role = 'superadmin' AND id != ?").get(id)
    if (!replacement) fail(409, 'Sisakan minimal satu superadmin aktif.')
  }
  if (action === 'status') {
    if (typeof active !== 'boolean') fail(400, 'Status akun tidak valid.')
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(+active, id)
    if (!active) db.prepare('DELETE FROM sessions WHERE userId = ?').run(id)
  } else if (action === 'reset') {
    changePassword(db, id, password)
  } else if (action === 'update') {
    const name = fullName(body.name ?? target.name)
    const age = body.age ?? target.age
    if (!ageGroups.includes(age) || (target.parentId ? age === 'dewasa' : age !== 'dewasa')) {
      fail(400, 'Kelompok usia tidak sesuai jenis akun.')
    }
    if (!roles.includes(nextRole) || (target.parentId && nextRole !== 'anggota')) {
      fail(400, 'Peran tidak sesuai jenis akun.')
    }
    const email = body.email === undefined || (!target.email && !body.email)
      ? target.email : emailAddress(db, body.email, id)
    if (target.googleId && email !== target.email) fail(400, 'Email akun Google tidak dapat diubah.')
    db.prepare('UPDATE users SET name = ?, email = ?, role = ?, age = ? WHERE id = ?')
      .run(name, email, nextRole, age, id)
  } else fail(400, 'Tindakan tidak dikenal.')
  return id
}

export function setupAuth(router, db) {
  setupTables(db)
  const { demo, googleClientId } = authState(db, null)
  const limit = rateLimiter()
  const lifetime = 7 * 24 * 60 * minute
  const cookie = { httpOnly: true, sameSite: 'lax', path: '/api', secure: process.env.NODE_ENV === 'production' }
  const sessionUser = db.prepare(`SELECT ${profile} FROM users WHERE active = 1 AND id =
    (SELECT userId FROM sessions WHERE digest = ? AND expires > ?)`)

  function endSession(req) {
    if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE digest = ?').run(req.sessionHash)
  }

  function signIn(req, res, id) {
    endSession(req)
    const token = randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
    db.prepare('INSERT INTO sessions (digest, userId, expires) VALUES (?, ?, ?)')
      .run(digest(token), id, Date.now() + lifetime)
    res.cookie('maosku', token, { ...cookie, maxAge: lifetime })
    res.json({ id })
  }

  router.use((req, res, next) => {
    const token = req.headers.cookie?.match(/(?:^|;\s*)maosku=([a-f0-9]{64})(?:;|$)/)?.[1]
    req.sessionHash = token ? digest(token) : null
    req.user = token ? sessionUser.get(req.sessionHash, Date.now()) || null : null
    next()
  })

  router.post('/login', (req, res) => {
    const id = clean(req.body?.id).toLowerCase()
    limit('login:' + req.ip, 60)
    const reset = limit('login:' + req.ip + ':' + id.slice(0, 254), 8)
    const user = db.prepare('SELECT id, hash, active FROM users WHERE id = ? OR email = ?').get(id, id)
    if (!user?.active || !matches(req.body?.password, user.hash)) fail(401, 'ID, email, atau kata sandi tidak sesuai.')
    reset()
    signIn(req, res, user.id)
  })

  router.post('/logout', (req, res) => {
    endSession(req)
    res.clearCookie('maosku', cookie)
    res.json({ ok: true })
  })

  router.post('/register', async (req, res) => {
    limit('register:' + req.ip, 8)
    const { SMTP_URL, SMTP_FROM } = process.env
    if (!demo && !(SMTP_URL && SMTP_FROM)) fail(503, 'Layanan verifikasi email belum tersedia. Hubungi pustakawan.')
    const name = fullName(req.body?.name)
    const email = emailAddress(db, req.body?.email)
    const hash = passwordHash(req.body?.password)
    const registrationId = randomBytes(24).toString('hex')
    const code = String(randomInt(100000, 1000000))
    if (SMTP_URL && SMTP_FROM) {
      const { default: nodemailer } = await import('nodemailer')
      try {
        await nodemailer.createTransport(SMTP_URL).sendMail({
          from: SMTP_FROM, to: email, subject: 'Verifikasi akun maosku',
          text: `Kode verifikasi Anda adalah ${code}. Kode berlaku selama 10 menit. Jangan bagikan kepada siapa pun.`,
        })
      } catch {
        fail(503, 'Kode belum berhasil dikirim. Silakan coba lagi nanti.')
      }
    }
    db.prepare('DELETE FROM registrations WHERE expires <= ?').run(Date.now())
    db.prepare(`INSERT INTO registrations (id, name, email, hash, codeHash, expires)
                VALUES (?, ?, ?, ?, ?, ?)`)
      .run(registrationId, name, email, hash, digest(registrationId + code), Date.now() + 10 * minute)
    res.json({ registrationId, demoCode: demo && !(SMTP_URL && SMTP_FROM) ? code : undefined })
  })

  router.post('/verify', (req, res) => {
    limit('verify:' + req.ip, 40)
    const id = clean(req.body?.registrationId)
    const item = db.prepare('SELECT * FROM registrations WHERE id = ? AND expires > ?').get(id, Date.now())
    if (!item || item.attempts >= 5) fail(400, 'Kode tidak berlaku. Silakan daftar kembali.')
    if (item.codeHash !== digest(id + clean(req.body?.code))) {
      db.prepare('UPDATE registrations SET attempts = attempts + 1 WHERE id = ?').run(id)
      fail(400, 'Kode verifikasi tidak sesuai.')
    }
    const email = emailAddress(db, item.email)
    const userId = insertUser(db, { name: item.name, email, hash: item.hash })
    db.prepare('DELETE FROM registrations WHERE email = ?').run(email)
    signIn(req, res, userId)
  })

  router.post('/google', async (req, res) => {
    if (!googleClientId) fail(503, 'Masuk dengan Google belum diaktifkan.')
    limit('google:' + req.ip, 20)
    const { OAuth2Client } = await import('google-auth-library')
    let payload
    try {
      const ticket = await new OAuth2Client(googleClientId).verifyIdToken({
        idToken: clean(req.body?.credential), audience: googleClientId,
      })
      payload = ticket.getPayload()
    } catch {
      fail(401, 'Google tidak dapat memverifikasi akun Anda.')
    }
    if (!payload?.email_verified || !payload.sub) fail(401, 'Gunakan akun Google dengan email terverifikasi.')
    const user = db.prepare('SELECT id, active FROM users WHERE googleId = ?').get(payload.sub)
    if (user && !user.active) fail(403, 'Akun ini dinonaktifkan. Hubungi pustakawan.')
    const id = user?.id ?? insertUser(db, {
      name: fullName(payload.name || payload.email.split('@')[0]),
      email: emailAddress(db, payload.email), googleId: payload.sub,
    })
    signIn(req, res, id)
  })

  router.post('/password', (req, res) => {
    requireUser(req)
    const reset = limit('password:' + req.user.id, 8)
    const user = db.prepare('SELECT hash FROM users WHERE id = ?').get(req.user.id)
    if (!matches(req.body?.currentPassword, user.hash)) fail(400, 'Kata sandi sekarang tidak sesuai.')
    changePassword(db, req.user.id, req.body.password)
    reset()
    signIn(req, res, req.user.id)
  })

  router.post('/child', (req, res) => {
    requireUser(req)
    if (req.user.age !== 'dewasa') fail(403, 'Hanya akun dewasa yang dapat menambahkan anak.')
    const { name, age, password } = req.body || {}
    if (!['anak', 'remaja'].includes(age)) fail(400, 'Pilih kelompok usia anak atau remaja.')
    const id = insertUser(db, { name: fullName(name), age, parentId: req.user.id, hash: passwordHash(password) })
    res.json({ id })
  })

  router.post('/users', (req, res) => {
    requireUser(req)
    if (req.user.role !== 'superadmin') fail(403, 'Hanya superadmin yang dapat mengelola pengguna.')
    res.json({ id: manageUser(db, req.body || {}) })
  })
}
