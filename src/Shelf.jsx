import React, { useEffect, useState } from 'react'
import { Award, Barcode, BookOpen, Bookmark, Check, Clock3, Heart, Library, MapPin, Search, Trash2, WifiOff } from 'lucide-react'
import { Modal } from './Modal.jsx'
import { offlineState, removeDownload } from './downloads.js'
import Reader from './Reader.jsx'
import CameraScan from './CameraScan.jsx'
import './shelf.css'

const date = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta'
})
const when = time => date.format(time) + ' WIB'
const rupiah = value => 'Rp' + value.toLocaleString('id-ID')
const current = loan => ['reserved', 'active'].includes(loan.status)

function Confirmation({ title, message, label, children, onClose, submit, danger }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function confirm(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await submit(Object.fromEntries(new FormData(event.currentTarget)))
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <Modal title={title} onClose={() => !busy && onClose()}>
    <form className="shelf-form" onSubmit={confirm}>
      <p>{message}</p>
      {children}
      {error && <p role="alert" className="shelf-alert">{error}</p>}
      <div className="shelf-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Batal</button>
        <button type="submit" disabled={busy} className={danger ? 'btn danger' : 'btn primary'}>{busy ? 'Memproses…' : label}</button>
      </div>
    </form>
  </Modal>
}

function Choices({ options, value, onChange, label }) {
  return <div className="shelf-choices" role="group" aria-label={label}>
    {options.map(([id, text, count]) =>
      <button key={id} aria-pressed={id === value} onClick={() => onChange(id)}>
        {text}{count != null && <span>{count}</span>}
      </button>)}
  </div>
}

function Challenge({ completed }) {
  const goal = Math.floor(completed / 5) * 5 + 5
  const badge = completed >= 10 ? 'Kutu buku' : completed >= 5 ? 'Pembaca tekun' : 'Pembaca pemula'
  return <section className="shelf-challenge" aria-label="Tantangan membaca">
    <Award size={32} aria-hidden="true" />
    <div>
      <strong>{completed ? 'Lencana ' + badge : 'Tantangan membaca'}</strong>
      <progress max={goal} value={completed} aria-label="Progres tantangan membaca" />
      <span>{completed} dari {goal} buku selesai</span>
    </div>
  </section>
}

function Status({ loan, branch }) {
  const reserved = loan.status === 'reserved'
  const label = reserved ? 'Reservasi' : loan.copyId ? 'Buku fisik' : 'Digital'
  return <>
    <div className="shelf-labels">
      <span className="badge">{label}</span>
      {!!loan.finished && <span className="shelf-done"><Check size={16} />Selesai dibaca</span>}
    </div>
    {branch && <p><MapPin size={16} />{branch}</p>}
    {reserved && <p>Kode reservasi <strong className="shelf-code">{loan.id}</strong></p>}
    {loan.copyId && <p><Barcode size={17} />Eksemplar {loan.copyId}</p>}
    <p><Clock3 size={16} />{reserved ? 'Ambil sebelum' : loan.copyId ? 'Kembalikan sebelum' : 'Akses hingga'} {when(loan.dueAt)}</p>
    {!!loan.lateDays && <p className="shelf-alert">
      Terlambat {loan.lateDays} hari · Perkiraan denda {rupiah(loan.fine)}
    </p>}
  </>
}

function Past({ loan }) {
  const cancelled = loan.status === 'cancelled'
  const status = cancelled ? loan.returnedAt === loan.dueAt ? 'Reservasi kedaluwarsa' : 'Reservasi dibatalkan'
    : loan.copyId ? 'Dikembalikan' : 'Pinjaman digital berakhir'
  return <>
    <p>{status} · {when(loan.returnedAt)}</p>
    {!!loan.finished && <span className="shelf-done"><Check size={16} />Selesai dibaca</span>}
    {!!loan.waived && <p>Denda dibebaskan</p>}
    {!!loan.fine && <p>Denda lunas {rupiah(loan.fine)}</p>}
  </>
}

function MyShelf({ state, go, act, notify, openBook }) {
  const [tab, setTab] = useState('active')
  const [dialog, setDialog] = useState(null)
  const [saved, setSaved] = useState(() => state.offline && offlineState())
  const offline = state.offline
  useEffect(() => {
    if (!offline) return
    const update = () => setSaved(offlineState())
    update()
    window.addEventListener('storage', update)
    const timer = setInterval(update, 30_000)
    return () => { clearInterval(timer); window.removeEventListener('storage', update) }
  }, [offline])
  const items = offline && saved ? saved : state
  const active = items.loans.filter(current)
  const history = items.loans.filter(l => !current(l))
  const books = new Map(items.books.map(book => [book.id, book]))
  const category = offline ? 'active' : tab
  const list = category === 'favorites' ? state.favorites.map(bookId => ({ bookId }))
    : category === 'history' ? history : active
  const empty = offline ? 'Belum ada unduhan aktif di perangkat ini.'
    : category === 'history' ? 'Belum ada riwayat di rak ini.'
      : category === 'favorites' ? 'Simpan judul favorit dari halaman buku.'
        : 'Belum ada pinjaman atau reservasi aktif.'

  function ask(path, loan, title, message, label, success, danger = false) {
    setDialog({ title, message, label, danger, submit: async () => {
      await act(path, loan ? { id: loan.id } : {})
      if (path === '/return') removeDownload(loan.id)
      notify(success)
    } })
  }

  function actions(loan, book) {
    if (category === 'favorites') return <>
      <button className="btn primary" onClick={() => openBook(book.id)}>Lihat buku</button>
      <button className="btn" onClick={() => act('/favorite', { bookId: book.id }).catch(err => notify(err.message))}>
        <Heart size={17} fill="currentColor" />Hapus dari favorit
      </button>
    </>
    if (category === 'history') return <button className="btn" onClick={() => openBook(book.id)}>Lihat buku</button>
    if (loan.status === 'reserved') return <>
      <button className="btn primary" onClick={() => go('akun')}>Kartu anggota</button>
      <button className="btn" onClick={() => ask('/cancel', loan, 'Batalkan reservasi?',
        `Salinan “${book.title}” akan tersedia bagi anggota lain.`, 'Batalkan reservasi', 'Reservasi dibatalkan.', true)}>Batalkan reservasi</button>
    </>
    return <>
      {!loan.copyId && <button className="btn primary" onClick={() => go('baca/' + loan.id)}>
        <BookOpen size={17} />Baca
      </button>}
      {!offline && !loan.finished && <button className="btn" onClick={() => ask('/finish', loan, 'Tandai selesai?',
        `“${book.title}” akan dihitung satu kali untuk tantangan membaca. Masa pinjam tetap berjalan.`,
        'Tandai selesai', 'Bacaan ditambahkan ke tantangan.')}>
        <Check size={17} />Tandai selesai
      </button>}
      {!offline && !loan.copyId && <button className="btn" onClick={() => ask('/return', loan, 'Kembalikan buku?',
        `Akses ke “${book.title}” akan berakhir dan unduhannya dihapus dari perangkat ini.`,
        'Kembalikan', 'Buku digital dikembalikan.', true)}>Kembalikan</button>}
    </>
  }

  return <div className="shelf">
    <header className="shelf-heading">
      <h1 className="page-title">Rak saya</h1>
      {offline ? <p><WifiOff size={18} />Bacaan luring</p> : <Challenge completed={state.completed} />}
    </header>
    {!offline && <Choices value={tab} onChange={setTab} label="Isi rak" options={[
      ['active', 'Aktif', active.length], ['favorites', 'Favorit', state.favorites.length], ['history', 'Riwayat', history.length]
    ]} />}
    {!list.length && <section className="shelf-empty panel">
      {category === 'favorites' ? <Bookmark size={34} /> : <Library size={34} />}
      <p>{empty}</p>
      {!offline && <button className="btn primary" onClick={() => go('katalog')}>Jelajahi katalog</button>}
    </section>}
    {list.map(loan => {
      const book = books.get(loan.bookId)
      const branch = state.branches.find(b => b.id === loan.branchId)?.name
      if (!book) return null
      return <article className="shelf-item panel" key={loan.id || loan.bookId}>
        {book.cover && <img src={book.cover} alt="" loading="lazy" />}
        <div className="shelf-details">
          <h2>{book.title}</h2>
          <p className="muted">{book.author}</p>
          {category === 'active' && <Status loan={loan} branch={branch} />}
          {category === 'history' && <Past loan={loan} />}
        </div>
        <div className="shelf-actions">{actions(loan, book)}</div>
      </article>
    })}
    {category === 'history' && history.length > 0 && <button className="btn danger" onClick={() =>
      ask('/clear-history', null, 'Hapus semua riwayat?',
        'Judul di riwayat tidak lagi terkait dengan akun Anda. Jumlah buku selesai, lencana dan pinjaman aktif tetap tersimpan.',
        'Hapus riwayat', 'Riwayat dihapus.', true)}><Trash2 size={17} />Hapus riwayat</button>}
    {dialog && <Confirmation {...dialog} onClose={() => setDialog(null)} />}
  </div>
}

function Circulation({ state, act, notify, refresh }) {
  const [tab, setTab] = useState('find')
  const [dialog, setDialog] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scan, setScan] = useState('')
  const branchName = id => state.branches.find(b => b.id === id)?.name
  const bookFor = loan => state.books.find(b => b.id === loan.bookId)
  const views = [['find', 'Cari transaksi'], ['lend', 'Pinjam langsung'], ['policy', 'Atur denda']]
  const reset = value => {
    setTab(value)
    setError('')
    setResult(null)
    setScan('')
  }

  async function search(event, code = scan) {
    event?.preventDefault()
    if (busy || !code.trim()) return
    setScan(code)
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const { loans } = await act('/lookup', { code })
      setResult({ code: code.trim(), loans })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function handleLoan(loan) {
    const pickup = loan.status === 'reserved'
    const label = pickup ? 'Konfirmasi pengambilan' : 'Konfirmasi pengembalian'
    setDialog({
      title: pickup ? 'Serahkan buku' : 'Terima buku',
      message: `${bookFor(loan)?.title} · ${branchName(loan.branchId)} · ${loan.name} (${loan.userId})`,
      label,
      children: <>
        <CameraScan label="Barcode eksemplar" subject="barcode buku" name="copyId" onKeyDown={event => {
          // Many scanners append Enter. Confirmation must be a separate action.
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.form.querySelector('input[type=radio], button[type=submit]').focus()
          }
        }}
          defaultValue={loan.copyId === result.code ? loan.copyId : ''} placeholder="Pindai atau ketik barcode" />
        {pickup ? <p>Masa pinjam 14 hari sejak buku diserahkan.</p> : loan.fine > 0 ?
          <fieldset>
            <legend>Denda {rupiah(loan.fine)}</legend>
            <label><input type="radio" name="fine" value="settled" required />Lunas di loket</label>
            <label><input type="radio" name="fine" value="waived" />Bebaskan denda</label>
          </fieldset> : <p>Tidak ada denda.</p>}
      </>,
      submit: async ({ copyId, fine }) => {
        const response = await act(pickup ? '/pickup' : '/return', {
          id: loan.id, copyId, expectedFine: loan.fine, settled: fine === 'settled', waived: fine === 'waived'
        })
        reset('find')
        notify(pickup ? 'Buku diserahkan hingga ' + when(response.loan.dueAt) : 'Pengembalian tercatat.')
      }
    })
  }

  function direct(event) {
    event.preventDefault()
    setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const book = state.books.find(b => b.copies.some(c => c.id === data.copyId.trim()))
    const copy = book?.copies.find(c => c.id === data.copyId.trim())
    if (!copy) return setError('Barcode tidak ditemukan. Periksa kode eksemplar.')
    setDialog({
      title: 'Periksa pinjaman langsung',
      message: `Serahkan “${book.title}” (${copy.id}) di ${branchName(copy.branchId)} kepada anggota ${data.userId} untuk 14 hari?`,
      label: 'Konfirmasi pinjaman',
      submit: async () => {
        const { loan } = await act('/lend', data)
        reset('find')
        notify('Peminjaman tercatat hingga ' + when(loan.dueAt))
      }
    })
  }

  function policy(event) {
    event.preventDefault()
    const finePerDay = Number(new FormData(event.currentTarget).get('rate'))
    setDialog({
      title: 'Ubah tarif denda?',
      message: `Tarif ${rupiah(finePerDay)} per hari berlaku untuk semua pinjaman fisik yang belum dikembalikan.`,
      label: 'Simpan tarif',
      submit: async () => {
        await act('/policy', { finePerDay })
        notify('Tarif denda disimpan.')
      }
    })
  }

  return <div className="shelf">
    <h1 className="page-title">Sirkulasi</h1>
    <Choices options={views} value={tab} onChange={reset} label="Layanan loket" />
    {tab === 'find' && <>
      <form className="shelf-form panel" onSubmit={search}>
        <CameraScan label="Kode anggota, reservasi, atau eksemplar" subject="kartu atau kode"
          name="scan" value={scan} placeholder="Pindai atau ketik kode"
          onValue={value=>{setScan(value);setResult(null);setError('')}}/>
        <small className="muted">Foto satu QR atau barcode dengan kamera perangkat. Jika kamera tidak terbuka, pilih foto dari galeri. Foto diproses di perangkat.</small>
        <button className="btn primary" disabled={busy}><Search size={18} />{busy ? 'Mencari…' : 'Cari'}</button>
      </form>
      {result && !result.loans.length && <p role="status">Tidak ada reservasi atau pinjaman fisik aktif untuk kode ini.</p>}
      {!result && <>
        <div className="shelf-heading">
          <h2>Menunggu pengambilan ({state.reservations.length})</h2>
          <button className="text-action" onClick={refresh}>Perbarui</button>
        </div>
        {state.reservations.map(loan => {
          const book = bookFor(loan)
          const copy = book?.copies.find(c => c.id === loan.copyId)
          return <article className="shelf-item panel" key={loan.id}>
            <div className="shelf-details">
              <h2>{book?.title}</h2>
              <p>{branchName(loan.branchId)} · {copy?.shelf} · {loan.copyId}</p>
              <p>Kode reservasi <strong className="shelf-code">{loan.id}</strong></p>
              <p>Ambil sebelum {when(loan.dueAt)}</p>
            </div>
            <button className="btn" disabled={busy} onClick={()=>search(null,loan.id)}>Periksa reservasi</button>
          </article>
        })}
      </>}
      {result?.loans.map(loan => <article className="shelf-item panel" key={loan.id}>
        <div className="shelf-details">
          <h2>{bookFor(loan)?.title}</h2>
          <p>{loan.name} · {loan.userId}</p>
          <Status loan={loan} branch={branchName(loan.branchId)} />
        </div>
        <button className="btn primary" onClick={() => handleLoan(loan)}>
          {loan.status === 'reserved' ? 'Serahkan buku' : 'Terima buku'}
        </button>
      </article>)}
    </>}
    {tab === 'lend' && <form className="shelf-form panel" onSubmit={direct} autoComplete="off">
      <h2>Pinjam di loket</h2>
      <CameraScan label="Nomor anggota" subject="kartu anggota" name="userId" placeholder="Pindai kartu atau ketik nomor"
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.form.elements.copyId.focus()
          }
        }} />
      <CameraScan label="Barcode eksemplar" subject="barcode buku" name="copyId" placeholder="Pindai atau ketik barcode" />
      <small className="muted">Foto kartu dan barcode buku secara terpisah. Foto diproses di perangkat.</small>
      <button className="btn primary">Periksa pinjaman</button>
    </form>}
    {tab === 'policy' && <form className="shelf-form panel" onSubmit={policy}>
      <h2>Denda keterlambatan</h2>
      <p>Satu hari dihitung untuk setiap 24 jam atau bagiannya setelah batas pengembalian. Gunakan angka 0 untuk meniadakan denda.</p>
      <label>Rupiah per hari<input type="number" min="0" max="1000000000" step="1" required name="rate"
        defaultValue={state.finePerDay} /></label>
      <button className="btn primary">Ubah tarif</button>
    </form>}
    {error && <p role="alert" className="shelf-alert">{error}</p>}
    {dialog && <Confirmation {...dialog} onClose={() => setDialog(null)} />}
  </div>
}

export default function Shelf(props) {
  const { page, state } = props
  if (page.startsWith('baca/')) return <Reader {...props} key={page} id={page.slice(5)} when={when} />
  if (page === 'sirkulasi') {
    if (!['admin', 'superadmin'].includes(state.user?.role)) return <p>Halaman ini khusus petugas.</p>
    return <Circulation {...props} />
  }
  return <MyShelf {...props} />
}
