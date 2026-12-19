const key = 'maosku.downloads.v1'
const openLicenses = new Set(['CC BY 4.0', 'Domain publik', 'CC0'])
let expiryTimer

function allowed(item) {
  return item?.downloadable === true && openLicenses.has(item.license) &&
    item.dueAt > Date.now() && item.id && item.bookId && item.source && item.content
}

function schedule(items) {
  if (typeof window === 'undefined') return
  clearTimeout(expiryTimer)
  if (items.length) {
    const next = Math.min(...items.map(item => item.dueAt))
    expiryTimer = setTimeout(load, Math.min(next - Date.now() + 1, 2_147_483_647))
  }
}

function store(items) {
  if (!items.length) return clearDownloads()
  localStorage.setItem(key, JSON.stringify(items))
  schedule(items)
}

// Browser privacy settings may disable storage. Reading online still works.
function load() {
  try {
    const all = JSON.parse(localStorage.getItem(key) || '[]')
    const valid = all.filter(allowed)
    if (valid.length !== all.length) store(valid)
    else schedule(valid)
    return valid
  } catch {
    clearDownloads()
    return []
  }
}

export function clearDownloads() {
  clearTimeout(expiryTimer)
  try { localStorage.removeItem(key) } catch { /* Storage disabled */ }
}

export function getDownload(id) {
  return load().find(item => item.id === id) || null
}

export async function readBook(id, offline, signal) {
  if (offline) {
    const saved = getDownload(id)
    if (!saved) throw new Error('Unduhan tidak ada atau masa pinjam telah berakhir.')
    return saved
  }
  const response = await fetch('/api/read/' + encodeURIComponent(id), { cache: 'no-store', signal })
  if (!response.ok) {
    if (response.status === 401) clearDownloads()
    if ([403, 404].includes(response.status)) removeDownload(id)
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || body.message || 'Akses bacaan tidak tersedia.')
  }
  const book = await response.json()
  if (!book.downloadable) removeDownload(id)
  return book
}

export function saveDownload(item) {
  if (!allowed(item)) throw new Error('Bacaan ini tidak dapat diunduh.')
  const { id, bookId, title, author, source, license, content, dueAt, downloadable } = item
  const items = load().filter(saved => saved.id !== id)
  try {
    store([...items, { id, bookId, title, author, source, license, content, dueAt, downloadable }])
  } catch {
    throw new Error('Unduhan gagal. Periksa ruang kosong dan izin penyimpanan peramban.')
  }
}

export function removeDownload(id) {
  const items = load()
  const keep = items.filter(item => item.id !== id)
  if (keep.length !== items.length) store(keep)
}

export function syncDownloads(state) {
  if (state.offline) return
  if (!state.user) return clearDownloads()
  const items = load()
  const keep = items.filter(item => {
    const loan = state.loans.find(l => l.id === item.id && l.bookId === item.bookId)
    const book = state.books.find(b => b.id === item.bookId)
    return loan?.status === 'active' && !loan.copyId && loan.dueAt === item.dueAt &&
      book?.downloadable && book.license === item.license && book.source === item.source
  })
  if (keep.length !== items.length) store(keep)
}

export function offlineState() {
  const items = load()
  return {
    offline: true, user: null, completed: 0, favorites: [], children: [], users: [],
    branches: [], news: [], events: [], suggestions: [],
    books: items.map(({ bookId, title, author, license, source }) =>
      ({ id: bookId, title, author, license, source, copies: [], downloadable: true })),
    loans: items.map(({ id, bookId, dueAt }) => ({ id, bookId, dueAt, status: 'active', copyId: null }))
  }
}
