import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { authState, setupAuth } from '../server/auth.js'
import express from 'express'

const demoPassword = 'Maosku123!'
const newPassword = 'SandiBaru456!'

async function service(t, env = {}) {
  const config = {
    NODE_ENV: 'development', HOST: '127.0.0.1', DEMO: '1',
    GOOGLE_CLIENT_ID: '', SMTP_URL: '', SMTP_FROM: '', SUPERADMIN_PASSWORD: '',
    ...env,
  }
  for (const [key, value] of Object.entries(config)) {
    const original = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  const db = new DatabaseSync(':memory:')
  const app = express()
  app.use(express.json())
  setupAuth(app, db)
  app.get('/state', (req, res) => res.json(authState(db, req.user)))
  app.use((req, res) => res.status(404).json({ error: 'Rute tidak ditemukan.' }))
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
  })
  async function send(path, body, cookie = '') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(body),
    })
    const header = response.headers.get('set-cookie')
    return { status: response.status, data: await response.json(), cookie: header?.split(';')[0], header }
  }
  async function login(id, password = demoPassword) {
    const result = await send('login', { id, password })
    assert.equal(result.status, 200, result.data.error)
    assert.match(result.header, /HttpOnly/)
    return result.cookie
  }
  const state = async cookie => (await send('state', undefined, cookie)).data
  return { db, send, login, state }
}

test('akun biasa dan petugas tidak dapat melihat daftar pengguna atau menaikkan peran', async t => {
  const { state, send, login } = await service(t)
  assert.equal((await state()).user, null)
  for (const id of ['anggota', 'admin']) {
    const cookie = await login(id)
    const profile = await state(cookie)
    assert.deepEqual(profile.users, [])
    assert.equal(profile.user.role, id)
    const { status: statusAnggotaAturPeran } = await send('users', { action: 'update', id, role: 'superadmin' }, cookie)
    assert.equal(statusAnggotaAturPeran, 403)
  }
  const admin = await state(await login('superadmin'))
  assert.equal(admin.users.length, 3)
  assert.doesNotMatch(JSON.stringify(admin), /password|salt|hash|token|Maosku123!/i)
})

test('sesi akun nonaktif dicabut permanen walau akun diaktifkan kembali', async t => {
  const { state, send, login } = await service(t)
  const root = await login('superadmin')
  const member = await login('anggota')
  const toggle = active => send('users', { action: 'status', id: 'anggota', active }, root)
  assert.equal((await toggle(false)).status, 200)
  const { status: statusSesudahBlokir } = await send('child', {}, member)
  assert.equal(statusSesudahBlokir, 401)
  assert.equal((await send('login', { id: 'anggota', password: demoPassword })).status, 401)
  assert.equal((await toggle(true)).status, 200)
  assert.equal((await state(member)).user, null)
  assert.equal((await state(await login('anggota'))).user.id, 'anggota')
})

test('superadmin terakhir tidak dapat dinonaktifkan atau diturunkan', async t => {
  const { send, login, state } = await service(t)
  const root = await login('superadmin')
  for (const body of [{ action: 'status', active: false }, { action: 'update', role: 'admin' }]) {
    assert.equal((await send('users', { id: 'superadmin', ...body }, root)).status, 409)
  }
  const create = await send('users', {
    action: 'create', name: 'Rani', email: 'rani@example.org', role: 'superadmin', password: newPassword,
  }, root)
  assert.equal(create.status, 200)
  const other = await login('rani@example.org', newPassword)
  const update = await send('users', { action: 'update', id: 'superadmin', name: 'Nino', role: 'admin' }, other)
  assert.equal(update.status, 200)
  assert.equal((await state(root)).user.name, 'Nino')
  assert.equal((await send('users', { action: 'status', id: create.data.id, active: false }, root)).status, 403)
})

test('verifikasi email wajib dan sekali pakai, pendaftar selalu anggota dewasa', async t => {
  const { state, send, login, db } = await service(t)
  const profile = { name: 'Dewi', email: 'Dewi@example.org', password: newPassword, role: 'superadmin', age: 'anak' }
  const registration = await send('register', profile)
  assert.equal(registration.status, 200)
  const { registrationId, demoCode } = registration.data
  assert.match(demoCode, /^\d{6}$/)
  assert.equal((await send('login', { id: profile.email, password: newPassword })).status, 401)
  assert.equal((await send('verify', { registrationId, code: 'xxxxxx' })).status, 400)
  const verified = await send('verify', { registrationId, code: demoCode })
  assert.equal(verified.status, 200)
  const { user } = await state(verified.cookie)
  assert.equal(user.age, 'dewasa')
  assert.equal(user.role, 'anggota')
  assert.equal(user.email, 'dewi@example.org')
  assert.equal((await send('verify', { registrationId, code: demoCode })).status, 400)
  assert.equal((await send('register', profile)).status, 409)
  assert.equal((await state(await login(profile.email, newPassword))).user.id, user.id)
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM users').all()), /Maosku123!|SandiBaru456!/)
})

test('kode verifikasi tidak berlaku setelah sepuluh menit', async t => {
  const { send } = await service(t)
  const { data } = await send('register', { name: 'Adi', email: 'adi@example.org', password: newPassword })
  const future = Date.now() + 11 * 60_000
  t.mock.method(Date, 'now', () => future)
  assert.equal((await send('verify', { registrationId: data.registrationId, code: data.demoCode })).status, 400)
})

test('anak punya identitas sendiri, hanya dewasa dapat menambah anak', async t => {
  const { state, send, login } = await service(t)
  const parent = await login('anggota')
  const body = { name: 'Dini', age: 'anak', password: newPassword, role: 'admin', parentId: 'admin' }
  assert.equal((await send('child', { ...body, age: 'dewasa' }, parent)).status, 400)
  const created = await send('child', body, parent)
  assert.equal(created.status, 200)
  assert.deepEqual((await state(parent)).children.map(child => child.id), [created.data.id])
  assert.deepEqual((await state(await login('admin'))).children, [])
  const child = await login(created.data.id, newPassword)
  const { user } = await state(child)
  assert.equal(user.role, 'anggota')
  assert.equal(user.age, 'anak')
  assert.equal(user.parentId, 'anggota')
  assert.equal((await send('child', body, child)).status, 403)
})

test('ganti sandi, reset oleh petugas berwenang dan keluar membatalkan sesi lama', async t => {
  const { send, login, state } = await service(t)
  const root = await login('superadmin')
  const member = await login('anggota')
  const otherDevice = await login('anggota')
  const invalid = await send('password', { currentPassword: 'keliru', password: newPassword }, member)
  assert.equal(invalid.status, 400)
  const changed = await send('password', { currentPassword: demoPassword, password: newPassword }, member)
  assert.equal(changed.status, 200)
  assert.equal((await state(member)).user, null)
  assert.equal((await state(otherDevice)).user, null)
  assert.equal((await state(changed.cookie)).user.id, 'anggota')
  const recent = await login('anggota', newPassword)
  assert.equal((await send('users', { action: 'reset', id: 'anggota', password: demoPassword }, root)).status, 200)
  assert.equal((await state(recent)).user, null)
  const last = await login('anggota')
  assert.equal((await send('logout', {}, last)).status, 200)
  assert.equal((await state(last)).user, null)
})

test('percobaan masuk beruntun dibatasi', async t => {
  const { send } = await service(t)
  const attempt = () => send('login', { id: 'anon', password: 'salah' })
  assert.equal((await attempt()).status, 401)
  for (let i = 0; i < 10; i++) await attempt()
  assert.equal((await attempt()).status, 429)
})

test('produksi menolak login demo, Google tanpa konfigurasi, dan verifikasi tanpa SMTP', async t => {
  const { state, send, login } = await service(t, { NODE_ENV: 'production', SUPERADMIN_PASSWORD: newPassword })
  assert.equal((await state()).demo, false)
  assert.equal((await send('login', { id: 'superadmin', password: demoPassword })).status, 401)
  assert.equal((await send('google', { credential: 'dummy' })).status, 503)
  const signup = await send('register', { name: 'Ratri', email: 'ratri@example.org', password: newPassword })
  assert.equal(signup.status, 503)
  assert.equal(signup.data.demoCode, undefined)
  assert.equal((await state(await login('superadmin', newPassword))).user.role, 'superadmin')
})

test('akun Google tanpa kata sandi menyembunyikan penggantian kata sandi lokal', async t => {
  const { state, db, login } = await service(t)
  const session = await login('anggota')
  assert.equal((await state(session)).googleOnly, false)
  db.prepare("UPDATE users SET hash = NULL, googleId = 'subject-1' WHERE id = 'anggota'").run()
  assert.equal((await state(session)).googleOnly, true)
})

test('mode pengembangan pada antarmuka jaringan tidak mengaktifkan akun dan kode demo', async t => {
  const { state, send } = await service(t, { HOST: '0.0.0.0' })
  assert.equal((await state()).demo, false)
  assert.equal((await send('login', { id: 'anggota', password: demoPassword })).status, 401)
  assert.equal((await send('register', { name: 'Riri', email: 'rir@example.org', password: newPassword })).status, 503)
})

test('kode tidak dapat dipakai setelah lima percobaan gagal', async t => {
  const { send } = await service(t)
  const { data: { registrationId, demoCode } } = await send('register', {
    name: 'Riri', email: 'rir@example.org', password: newPassword,
  })
  for (let i = 0; i < 5; i++) {
    assert.equal((await send('verify', { registrationId, code: '000000' })).status, 400)
  }
  assert.equal((await send('verify', { registrationId, code: demoCode })).status, 400)
})

test('sesi kedaluwarsa tidak dapat mengotorisasi perubahan', async t => {
  const { login, send, state } = await service(t)
  const cookie = await login('superadmin')
  const future = Date.now() + 8 * 24 * 3_600_000
  t.mock.method(Date, 'now', () => future)
  assert.equal((await state(cookie)).user, null)
  assert.equal((await send('users', { action: 'status', id: 'anggota', active: false }, cookie)).status, 401)
})
