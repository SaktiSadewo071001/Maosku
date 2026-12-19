import test from 'node:test'
import assert from 'node:assert/strict'
import { clearDownloads, getDownload, offlineState, readBook, removeDownload, saveDownload, syncDownloads } from '../src/downloads.js'

function storage(t) {
  const data = new Map()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, item) => data.set(key, item),
    removeItem: key => data.delete(key)
  } })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  })
  return data
}

const entry = {
  id: 'loan', bookId: 'book', title: 'Kancil', author: 'Apel', source: 'Apel', license: 'CC0',
  content: 'Isi buku', dueAt: Date.now() + 86_400_000, downloadable: true
}

test('luring hanya menyimpan bacaan terbuka pilihan dan memisahkan isi teks dari rak', t => {
  const data = storage(t)
  assert.throws(() => saveDownload({ ...entry, license: 'Izin penulis' }))
  assert.throws(() => saveDownload({ ...entry, downloadable: false }))
  assert.throws(() => saveDownload({ ...entry, dueAt: Date.now() }))
  assert.equal(data.size, 0)
  saveDownload({ ...entry, email: 'secret@example.com' })
  assert.ok(!JSON.stringify([...data.values()]).includes('secret@example.com'))
  assert.equal(getDownload('loan').content, 'Isi buku')
  assert.equal(offlineState().books[0].title, 'Kancil')
  assert.equal(offlineState().loans[0].id, 'loan')
  assert.ok(!JSON.stringify(offlineState()).includes('Isi buku'))
  removeDownload('loan')
  assert.equal(data.size, 0)
})

test('pemeriksaan masa aktif menghapus salinan kedaluwarsa dari perangkat', t => {
  const data = storage(t)
  saveDownload(entry)
  assert.equal(getDownload('loan')?.content, 'Isi buku')
  t.mock.method(Date, 'now', () => entry.dueAt)
  assert.equal(getDownload('loan'), null)
  assert.equal(data.size, 0)
})

test('pembaca menolak salinan luring saat server mencabut akses', async t => {
  const data = storage(t)
  saveDownload(entry)
  assert.equal((await readBook('loan', true)).content, 'Isi buku')
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Akses berakhir.' }, { status: 403 }))
  await assert.rejects(readBook('loan', false), /Akses berakhir/)
  assert.equal(data.size, 0)
  await assert.rejects(readBook('loan', true))
})

test('pembaca memakai teks dari server tanpa mengunduh otomatis', async t => {
  const data = storage(t)
  t.mock.method(globalThis, 'fetch', async () => Response.json(entry))
  assert.equal((await readBook('loan', false)).content, 'Isi buku')
  assert.equal(data.size, 0)
})

test('sinkronisasi menjaga pinjaman aktif dan mencabut izin saat kembali, ganti akun, atau keluar', t => {
  const data = storage(t)
  const state = {
    user: { id: 'ani' },
    loans: [{ id: 'loan', bookId: 'book', status: 'active', dueAt: entry.dueAt, copyId: null }],
    books: [{ id: 'book', downloadable: true, license: entry.license, source: entry.source }]
  }
  saveDownload(entry)
  syncDownloads(state)
  assert.equal(getDownload('loan')?.title, 'Kancil')
  syncDownloads({ ...state, loans: [{ ...state.loans[0], status: 'returned' }] })
  assert.equal(data.size, 0)
  saveDownload(entry)
  syncDownloads({ ...state, books: [{ ...state.books[0], downloadable: false }] })
  assert.equal(data.size, 0)
  saveDownload(entry)
  syncDownloads({ ...state, user: { id: 'tono' }, loans: [] })
  assert.equal(data.size, 0)
  saveDownload(entry)
  clearDownloads()
  assert.equal(data.size, 0)
})
