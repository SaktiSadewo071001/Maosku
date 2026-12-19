import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { once } from 'node:events'
import { loanState, setupLoans } from '../server/loans.js'

const day = 86_400_000
const request = { bookId: 'b', branchId: 'jogja' }

function database(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY, name, role, active);
    INSERT INTO users VALUES ('ani','Ani','anggota',1), ('tono','Tono','anggota',1),
      ('staf','Mawar','admin',1), ('kepala','Intan','superadmin',1), ('nonaktif','Nonaktif','anggota',0);
    CREATE TABLE books(id TEXT PRIMARY KEY,title,author,category,age,description,cover,isbn,
      license,source,content,digital,curated,createdAt,popularity);
    INSERT INTO books VALUES ('b','Kancil','Apel','Fabel','anak','Petualangan.','/c.webp','123',
      'CC BY 4.0','Apel','Isi buku.',1,1,0,0);
    CREATE TABLE branches(id TEXT PRIMARY KEY, name);
    INSERT INTO branches VALUES ('jogja','Jogja'), ('solo','Solo');
    CREATE TABLE copies(id TEXT PRIMARY KEY,bookId,branchId,shelf,condition);
    INSERT INTO copies VALUES ('001','b','jogja','B2','baik'), ('002','b','jogja','A1','rusak'),
      ('003','b','solo','U2','baik'), ('004','b','jogja','A1','hilang');
  `)
  return db
}

test('katalog publik membatasi salinan dan menyembunyikan isi teks', t => {
  const db = database(t)
  setupLoans({ post() {}, get() {} }, db)
  const { books } = loanState(db, null)
  assert.equal(books.length, 1)
  assert.equal(books[0].digitalAvailable, 1)
  assert.equal(books[0].downloadable, true)
  assert.equal('content' in books[0], false)
  assert.deepEqual(books[0].copies.filter(c => c.available).map(c => c.id).sort(), ['001', '003'])
})

async function fixture(t) {
  const { default: express } = await import('express')
  const db = database(t)
  const app = express()
  const user = id => db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(id)
  app.use(express.json(), (req, res, next) => {
    req.user = user(req.headers.member)
    next()
  })
  setupLoans(app, db)
  app.use((req, res) => res.status(404).json({ error: 'Rute tidak ditemukan.' }))
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  async function call(member, path, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/${path}`, {
      method: body ? 'POST' : 'GET', headers: { member, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: response.status, ...await response.json() }
  }
  return { db, call, state: id => loanState(db, user(id)) }
}

for (const action of ['reserve', 'borrow']) {
  test(`${action} hanya memberi satu anggota salinan terakhir`, async t => {
    const { call, state } = await fixture(t)
    const results = await Promise.all(['ani', 'tono'].map(id => call(id, action, request)))
    const successCount = results.filter(r => r.status === 200).length
    assert.equal(successCount, 1)
    assert.equal(results.some(r => r.status === 409), true)
    const { books, loans } = state('tamu')
    assert.equal(books[0].digitalAvailable, action === 'borrow' ? 0 : 1)
    assert.deepEqual(books[0].copies.filter(c => c.available).map(c => c.id).sort(),
      action === 'borrow' ? ['001', '003'] : ['003'])
    assert.equal('content' in books[0], false)
    assert.deepEqual(loans, [])
  })
}

test('reservasi menahan salinan di cabang pilihan selama 48 jam dan bisa dibatalkan pemilik', async t => {
  const { db, call, state } = await fixture(t)
  assert.equal((await call('tamu', 'reserve', request)).status, 401)
  const { loan } = await call('ani', 'reserve', request)
  assert.equal(loan.copyId, '001')
  assert.equal(loan.dueAt - loan.createdAt, 2 * day)
  assert.equal(loan.startAt, null)
  assert.equal((await call('ani', 'reserve', { ...request, branchId: 'solo' })).status, 409)
  assert.equal((await call('tono', 'cancel', { id: loan.id })).status, 403)
  assert.equal((await call('ani', 'cancel', { id: loan.id })).status, 200)
  const retry = (await call('tono', 'reserve', request)).loan
  db.prepare('UPDATE loans SET dueAt=? WHERE id=?').run(Date.now() - 1, retry.id)
  assert.equal((await call('staf', 'pickup', { id: retry.id, copyId: retry.copyId })).status, 409)
  assert.equal(state('tono').loans[0].status, 'cancelled')
  assert.equal((await call('ani', 'reserve', request)).status, 200)
})

test('daftar pengambilan hanya untuk petugas, tanpa nama, dan mengikuti pembatalan', async t => {
  const { call, state } = await fixture(t)
  const { loan } = await call('ani', 'reserve', request)
  assert.deepEqual(state('tono').reservations, [])
  assert.deepEqual(state('tamu').reservations, [])
  assert.deepEqual(state('staf').reservations, [
    { id:loan.id, bookId:'b', copyId:'001', branchId:'jogja', dueAt:loan.dueAt }
  ])
  await call('ani', 'cancel', { id:loan.id })
  assert.deepEqual(state('kepala').reservations, [])
})

test('petugas mencari transaksi fisik aktif, mencocokkan barcode dan menyerahkan selama 14 hari', async t => {
  const { db, call, state } = await fixture(t)
  const { loan } = await call('ani', 'reserve', request)
  db.prepare('UPDATE loans SET createdAt=createdAt-? WHERE id=?').run(day, loan.id)
  const { id, copyId } = loan
  await call('ani', 'borrow', request)
  assert.equal((await call('ani', 'lookup', { code: id })).status, 403)
  for (const code of ['ani', '001', id]) {
    const result = await call('staf', 'lookup', { code })
    assert.deepEqual(result.loans.map(row => row.id), [id])
    assert.equal(result.loans[0].name, 'Ani')
  }
  assert.equal((await call('ani', 'pickup', { id, copyId })).status, 403)
  assert.equal((await call('staf', 'pickup', { id, copyId: '003' })).status, 409)
  const result = await call('staf', 'pickup', { id, copyId })
  assert.equal(result.loan.dueAt - result.loan.startAt, 14 * day)
  assert.ok(result.loan.startAt - result.loan.createdAt >= day)
  assert.equal(result.loan.branchId, 'jogja')
  assert.equal((await call('staf', 'pickup', { id, copyId })).status, 409)
  assert.equal((await call('ani', 'return', { id, copyId })).status, 403)
  assert.equal((await call('ani', 'finish', { id })).status, 200)
  const returned = await call('kepala', 'return', { id, copyId })
  assert.equal(returned.status, 200)
  assert.equal('finished' in returned.loan, false)
  assert.equal((await call('staf', 'return', { id, copyId })).status, 409)
  assert.deepEqual((await call('staf', 'lookup', { code: id })).loans, [])
  assert.deepEqual(state('staf').loans, [])
  assert.equal(state('ani').books[0].popularity, 2)
})

test('pinjam langsung menolak anggota nonaktif, buku rusak, reservasi dan pinjaman ganda', async t => {
  const { call } = await fixture(t)
  const direct = { userId: 'ani', copyId: '001' }
  assert.equal((await call('tono', 'lend', direct)).status, 403)
  assert.equal((await call('staf', 'lend', { ...direct, userId: 'nonaktif' })).status, 409)
  assert.equal((await call('staf', 'lend', { ...direct, copyId: '002' })).status, 409)
  const result = await call('staf', 'lend', direct)
  assert.equal(result.loan.dueAt - result.loan.startAt, 14 * day)
  assert.equal((await call('staf', 'lend', { ...direct, copyId: '003' })).status, 409)
  await call('tono', 'reserve', { ...request, branchId: 'solo' })
  assert.equal((await call('staf', 'lend', { userId: 'kepala', copyId: '003' })).status, 409)
})

test('petugas dapat mengatur, membebaskan, atau meniadakan denda. Nilai akhir tersimpan', async t => {
  const { db, call, state } = await fixture(t)
  assert.equal((await call('ani', 'policy', { finePerDay: 1 })).status, 403)
  assert.equal((await call('staf', 'policy', { finePerDay: -1 })).status, 400)
  const direct = { userId: 'ani', copyId: '001' }
  for (const [rate, waived] of [[2500, false], [1900, true], [0, false]]) {
    assert.equal((await call('staf', 'policy', { finePerDay: rate })).status, 200)
    const { loan } = await call('staf', 'lend', direct)
    db.prepare('UPDATE loans SET dueAt=? WHERE id=?').run(Date.now() - day - 1, loan.id)
    assert.equal(state('ani').loans.find(l => l.id === loan.id).fine, rate * 2)
    const body = { id: loan.id, copyId: loan.copyId }
    if (rate) assert.equal((await call('staf', 'return', body)).status, 409)
    const result = await call('staf', 'return', { ...body, waived, settled: !waived })
    assert.equal(result.loan.fine, waived ? 0 : rate * 2)
    assert.equal(Boolean(result.loan.waived), waived)
  }
  assert.deepEqual(state('ani').loans.map(l => l.fine).sort(), [0, 0, 5000])
})

test('hanya peminjam digital aktif dapat membaca dan mengembalikan', async t => {
  const { db, call, state } = await fixture(t)
  db.exec('UPDATE books SET digital=2')
  const { loan } = await call('ani', 'borrow', request)
  const { id } = loan
  assert.equal(loan.dueAt - loan.startAt, 7 * day)
  assert.equal((await call('ani', 'borrow', request)).status, 409)
  const read = await call('ani', `read/${id}`)
  assert.equal(read.content, 'Isi buku.')
  assert.equal(read.downloadable, true)
  assert.equal((await call('tamu', `read/${id}`)).status, 401)
  assert.equal((await call('staf', `read/${id}`)).status, 403)
  assert.equal((await call('tono', 'return', { id })).status, 403)
  assert.equal((await call('ani', 'return', { id })).status, 200)
  assert.equal((await call('ani', 'return', { id })).status, 409)
  assert.equal((await call('ani', `read/${id}`)).status, 403)
  assert.equal(state('ani').books[0].digitalAvailable, 2)
  const physical = await call('staf', 'lend', { userId: 'ani', copyId: '001' })
  assert.equal((await call('ani', `read/${physical.loan.id}`)).status, 403)
})

test('hak digital berakhir setelah tujuh hari dan saat izin dicabut', async t => {
  const { db, call, state } = await fixture(t)
  const { loan } = await call('ani', 'borrow', request)
  db.prepare('UPDATE loans SET dueAt=? WHERE id=?').run(Date.now(), loan.id)
  assert.equal((await call('ani', `read/${loan.id}`)).status, 403)
  assert.equal(state('ani').completed, 0)
  const next = await call('tono', 'borrow', request)
  db.exec("UPDATE books SET license='Izin penulis'")
  assert.equal((await call('tono', `read/${next.loan.id}`)).downloadable, false)
  db.exec("UPDATE books SET license='Tanpa izin',digital=2")
  assert.equal((await call('tono', `read/${next.loan.id}`)).status, 403)
  assert.equal(state('ani').books[0].digitalAvailable, 0)
  assert.equal((await call('ani', 'borrow', request)).status, 409)
  db.exec("UPDATE books SET license='CC0',source=' '")
  assert.equal((await call('ani', 'borrow', request)).status, 409)
})

test('penghapusan melepas identitas tanpa menghapus pinjaman berjalan, statistik dan jumlah selesai', async t => {
  const { db, call, state } = await fixture(t)
  const { loan } = await call('ani', 'borrow', request)
  const { id } = loan
  assert.equal((await call('tono', 'finish', { id })).status, 403)
  assert.equal((await call('ani', 'finish', { id })).status, 200)
  assert.equal((await call('ani', 'finish', { id })).status, 409)
  await call('ani', 'return', { id })
  const next = await call('ani', 'reserve', request)
  assert.equal((await call('ani', 'finish', { id: next.loan.id })).status, 409)
  await call('tono', 'borrow', request)
  assert.equal((await call('ani', 'clear-history', {})).status, 200)
  assert.deepEqual(state('ani').loans.map(l => l.id), [next.loan.id])
  assert.equal(state('ani').completed, 1)
  assert.equal(state('ani').books[0].popularity, 2)
  assert.equal(state('tono').loans.length, 1)
  assert.equal(db.prepare('SELECT userId FROM loans WHERE id=?').get(id).userId, null)
})

test('favorit hanya tersimpan di rak anggota terkait', async t => {
  const { call, state } = await fixture(t)
  assert.equal((await call('tamu', 'favorite', request)).status, 401)
  await call('ani', 'favorite', request)
  assert.deepEqual(state('ani').favorites, ['b'])
  assert.deepEqual(state('tono').favorites, [])
  await call('ani', 'favorite', request)
  assert.deepEqual(state('ani').favorites, [])
})
