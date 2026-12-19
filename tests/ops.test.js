import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import express from 'express'
import { parse } from 'csv-parse/sync'
import { setupOps, opsState } from '../server/ops.js'
import { csvText, marcXml, dcXml } from '../server/ops-formats.js'

const admin = { id: 'staff', role: 'admin' }
const ana = { id: 'ana', role: 'anggota' }
const adi = { id: 'adi', role: 'anggota' }
const branch = { name: 'Cabang A', address: 'Jl. Merdeka', hours: '08–16', map: 'https://maps.example.org/' }
const book = { title: 'Awan', author: 'Sari', category: 'Alam', age: 'anak' }

async function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY, role TEXT, createdAt INTEGER);
    INSERT INTO users VALUES ('ana','anggota',100),('adi','anggota',200),('staff','admin',300);
    CREATE TABLE loans(id TEXT PRIMARY KEY,userId TEXT,bookId TEXT,copyId TEXT,
      status TEXT,createdAt INTEGER,startAt INTEGER,dueAt INTEGER,returnedAt INTEGER,finished INTEGER);
  `)
  const app = express()
  app.use(express.json(), (req, res, next) => {
    req.user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.get('actor') || '') || null
    next()
  })
  setupOps(app, db)
  app.use((e, req, res, next) => res.status(e.status || 500).json({ error: e.message }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); db.close() })
  function request(path, body, user = admin) {
    return fetch('http://127.0.0.1:' + server.address().port + '/ops/' + path, {
      headers: { actor: user?.id || '', 'content-type': 'application/json' },
      method: body === undefined ? 'GET' : 'POST', body: JSON.stringify(body)
    })
  }
  async function ok(path, body, user) {
    const res = await request(path, body, user)
    const data = await res.json()
    assert.equal(res.status, 200, data.error)
    return data
  }
  return { request, ok, db, state: user => opsState(db, user) }
}

test('judul baru tanpa sampul tidak menampilkan sampul judul lain', async t => {
  const { db, ok } = await fixture(t)
  const { id } = await ok('book', book)
  assert.equal(db.prepare('SELECT cover FROM books WHERE id=?').get(id).cover, '')
})

test('agenda dan berita contoh tersedia dan tidak bertambah saat mulai ulang', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE authMode(demo INTEGER); INSERT INTO authMode VALUES (1)')
  setupOps(express.Router(), db)
  const first = opsState(db, null)
  assert.ok(first.events.some(e => e.startAt > Date.now() && e.remaining > 0))
  assert.ok(first.news.length > 0)
  setupOps(express.Router(), db)
  assert.deepEqual(opsState(db, null), first)
  db.close()
})

test('basis data non-demo dimulai dengan agenda dan pengumuman kosong', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE authMode(demo INTEGER); INSERT INTO authMode VALUES (0)')
  setupOps(express.Router(), db)
  const { events, news } = opsState(db, null)
  assert.deepEqual(events, [])
  assert.deepEqual(news, [])
  db.close()
})

test('ekspor mencegah rumus lembar kerja dan karakter XML tak valid', () => {
  const content = csvText([['Judul', 'Pengarang'], [' =2+2', 'Budi, "Pak"']])
  assert.equal(content.trim(), '"Judul","Pengarang"\r\n"\' =2+2","Budi, ""Pak"""')
  const metadata = { ...book, id: 'u1', title: 'Kata <kita> & dia\u001A', isbn:'123' }
  for (const xml of [marcXml([metadata]), dcXml([metadata])]) {
    assert.match(xml, /Kata &lt;kita&gt; &amp; dia/)
    assert.match(xml, /123/)
    assert.doesNotMatch(xml, /\u001A|undefined/)
  }
})

test('kuota terakhir hanya diberikan sekali dan bebas kembali setelah dibatalkan', async t => {
  const { state, request, ok } = await fixture(t)
  const event = { title: 'Menulis', location: 'Aula', startAt: Date.now() + 3_600_000, capacity: 1 }
  const { id } = await ok('event', event)
  const results = await Promise.all([ana, adi].map(user => request('join', { id }, user)))
  const [success, pendaftarTerakhir] = results.sort((a, b) => a.status - b.status)
  assert.equal(success.status, 200)
  assert.equal(pendaftarTerakhir.status, 409)
  const view = user => state(user).events.find(e => e.id === id)
  const winner = view(ana).joined ? ana : adi
  const other = winner === ana ? adi : ana
  assert.equal(view(other).joined, false)
  assert.equal(view(null).remaining, 0)
  await ok('event', { ...event, id, capacity: 2 })
  assert.equal((await request('join', { id }, winner)).status, 409)
  await ok('join', { id }, other)
  assert.equal((await request('event', { ...event, id })).status, 409)
  await ok('cancel', { id }, winner)
  assert.equal(view(null).remaining, 1)
  await ok('remove-event', { id })
  assert.equal(view(null), undefined)
})

test('tamu dan anggota tidak dapat mengelola perpustakaan atau mengunduh laporan', async t => {
  const { request } = await fixture(t)
  for (const path of ['event','remove-event','news','remove-news','review','book','copy','branch','inventory','visit','import']) {
    assert.equal((await request(path, {}, ana)).status, 403, path)
  }
  for (const path of ['report','export/slims','export/dc','export/marc','export/report']) {
    assert.equal((await request(path, undefined, ana)).status, 403, path)
  }
  for (const path of ['join','cancel','suggest','book']) {
    assert.equal((await request(path, {}, null)).status, 401, path)
  }
})

test('usulan hanya terlihat oleh pengirim dan petugas, berita terlihat oleh tamu', async t => {
  const { ok, state } = await fixture(t)
  const { id } = await ok('suggest', { title: 'Langit "Biru"', author: 'Rini' }, ana)
  assert.deepEqual(state(null).suggestions, [])
  assert.deepEqual(state(adi).suggestions, [])
  assert.equal(state(admin).suggestions[0].title, 'Langit "Biru"')
  await ok('review', { id, status: 'Diterima' })
  assert.equal(state(ana).suggestions[0].status, 'Diterima')
  const news = await ok('news', { title: 'Libur', body: 'Senin' })
  await ok('news', { id: news.id, title: 'Libur', body: 'Selasa' })
  assert.equal(state(null).news.find(n => n.id === news.id).body, 'Selasa')
  await ok('remove-news', news)
  assert.equal(state(null).news.some(n => n.id === news.id), false)
})

test('opname memisahkan pinjaman dan reservasi, perubahan stok terkunci saat dipakai', async t => {
  const { ok, db, request, state } = await fixture(t)
  const { id: branchId } = await ok('branch', branch)
  const { id: bookId } = await ok('book', book)
  const copy = { branchId, bookId, shelf: 'Rak 1', condition: 'baik' }
  for (const id of ['A','B','C','D']) await ok('copy', { ...copy, id })
  assert.equal((await request('copy', { ...copy, id: 'A' })).status, 409)
  db.exec("INSERT INTO loans(id,copyId,status) VALUES ('1','A','active'), ('2','B','reserved'), ('3','C','returned')")
  for (const id of ['A','B']) {
    assert.equal((await request('copy', { ...copy, id, edit: true, condition: 'hilang' })).status, 409)
  }
  await ok('copy', { ...copy, id: 'C', edit: true, shelf: 'Rak 2' })
  assert.equal(db.prepare("SELECT shelf FROM copies WHERE id='C'").get().shelf, 'Rak 2')
  const result = await ok('inventory', { branchId, barcodes: ['D','D','X'] })
  assert.deepEqual(result, { borrowed: ['A'], reserved: ['B'], missing: ['C'], found: ['D'], unknown: ['X'] })
  assert.equal((await request('branch', { ...branch, map: 'javascript:foo()' })).status, 400)
  await ok('branch', { ...branch, id: branchId, hours: '09–15' })
  assert.equal(state(null).branches[0].hours, '09–15')
})

test('salinan digital wajib memiliki izin, sumber dan teks serta melindungi pinjaman aktif', async t => {
  const { db, ok, request } = await fixture(t)
  const digital = { ...book, digital: 1, source: 'Penulis', license: 'CC0', content: 'Teks rahasia' }
  for (const invalid of [{ source:'' }, { license:'Tanpa izin' }, { content:'' }, { digital:-1 }]) {
    assert.equal((await request('book', { ...digital, ...invalid })).status, 400)
  }
  const { id } = await ok('book', digital)
  db.prepare("INSERT INTO loans(id,bookId,status) VALUES ('1',?,'active')").run(id)
  assert.equal((await request('book', { ...digital, id, digital:0 })).status, 409)
  assert.equal((await request('book', { ...digital, id, content:'Pengganti' })).status, 409)
  assert.equal((await request('book', { ...digital, cover:'//invalid.example' })).status, 400)
  await ok('book', { ...digital, id, content: '', title: 'Awan & Laut', curated: true })
  assert.equal(db.prepare('SELECT content FROM books').get().content, 'Teks rahasia')
  for (const format of ['slims','dc','marc']) {
    const res = await request('export/' + format)
    assert.equal(res.status, 200)
    assert.doesNotMatch(await res.text(), /Teks rahasia/)
  }
})

test('pemetaan SLiMS mempertahankan kutipan dan mengamankan CSV serta XML', async t => {
  const { request, ok, db } = await fixture(t)
  const csv = 'title,isbn_issn,authors,topics,notes\r\n"Air, ""laut"" & <hujan>",123,<Anisa>,<Puisi>,=1+2'
  assert.equal((await ok('import', { csv })).count, 1)
  const row = db.prepare('SELECT * FROM books').get()
  assert.equal(row.title, 'Air, "laut" & <hujan>')
  assert.equal(row.category, 'Puisi')
  assert.equal(row.author, 'Anisa')
  assert.equal(row.isbn, '123')
  assert.equal(row.digital, 0)
  const output = await (await request('export/slims')).text()
  const [header, record] = parse(output, { bom: true })
  assert.equal(header.length, 18)
  assert.equal(record[0], row.title)
  assert.equal(record[15], '<Anisa>')
  assert.equal(record[12], "'=1+2")
  const dc = await (await request('export/dc')).text()
  assert.match(dc, /<dc:title>Air, "laut" &amp; &lt;hujan&gt;<\/dc:title>/)
  const marc = await (await request('export/marc')).text()
  assert.match(marc, /tag="245".*Air, "laut" &amp; &lt;hujan&gt;/)
  assert.equal((await request('import', { csv:'title,authors\nBaru,Rini\n,Budi' })).status, 400)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM books').get().n, 1)
})

test('laporan berdasarkan WIB menghitung peminjaman anonim, tanpa identitas atau reservasi', async t => {
  const { ok, request, db } = await fixture(t)
  const { id: branchId } = await ok('branch', branch)
  await ok('book', book)
  await ok('visit', { branchId, count:3 })
  const midnight = Date.parse('2026-01-01T00:00:00+07:00')
  db.prepare("UPDATE users SET createdAt=? WHERE id IN ('ana','staff')").run(midnight)
  db.exec(`INSERT INTO loans(id,userId,status,startAt) VALUES ('1',NULL,'returned',${midnight}),
    ('2','ana','active',${midnight - 1}), ('3','ana','reserved',NULL)`)
  assert.equal((await ok('report')).visits, 3)
  assert.equal((await request('report?from=2026-02-29')).status, 400)
  assert.equal((await request('report?from=2026-02-01&to=2026-01-01')).status, 400)
  const metadata = await (await request('export/slims')).text()
  assert.match(metadata, /"Awan"/)
  assert.match(metadata, /"<Sari>","<Alam>"/)
  const range = '?from=2026-01-01&to=2026-01-01'
  const report = await ok('report' + range)
  assert.equal(report.members, 1)
  assert.equal(report.loans, 1)
  assert.deepEqual(report.categories, [{ category:'Alam', count:1 }])
  const csv = await (await request('export/report' + range)).text()
  assert.match(csv, /Alam/)
  assert.doesNotMatch(csv, /Awan|ana|staff/)
})
