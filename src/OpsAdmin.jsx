import React, { useState, useEffect } from 'react'
import {
  BookOpen, Building2, CalendarDays, ChartColumn, Download, FileUp,
  Lightbulb, Megaphone, Plus, ScanBarcode, Users
} from 'lucide-react'
import { Modal } from './Modal.jsx'
import { useOps, Field, Empty, ActionForm, EditButton } from './OpsCommon.jsx'

function BranchField({ value, onChange }) {
  const { state } = useOps()
  return <Field name="branchId" value={value ?? state.branches[0]?.id} label="Cabang"
    options={state.branches.map(b => [b.id, b.name])} onChange={onChange} />
}

function BookEditor({ book, close }) {
  function fields(values) {
    return { ...values, id: book.id, curated: !!values.curated, clearText: !!values.clearText }
  }
  return <Modal title={book.id ? 'Ubah judul' : 'Tambah judul'} onClose={close}>
    <ActionForm path="book" fields={fields} done={close} submit="Simpan judul" message="Judul disimpan.">
      <Field name="title" value={book.title} label="Judul buku" maxLength={500} />
      <Field name="author" value={book.author} label="Penulis" maxLength={500} />
      <div className="ops-grid">
        <Field name="category" value={book.category} label="Kategori" />
        <Field name="age" label="Kelompok usia" value={book.age ?? 'dewasa'}
          options={[['anak','Anak'],['remaja','Remaja'],['dewasa','Dewasa']]} />
      </div>
      <Field name="isbn" value={book.isbn} label="ISBN (opsional)" optional />
      <Field name="cover" value={book.cover} label="Alamat gambar sampul (opsional)" placeholder="/covers/1.webp" optional />
      <Field name="description" value={book.description} label="Deskripsi (opsional)" type="textarea" optional />
      <label className="ops-check"><input type="checkbox" name="curated" defaultChecked={!!book.curated} /> Pilihan pustakawan</label>
      <details className="ops-details" open={book.digital > 0}>
        <summary>Bacaan digital dan izin</summary>
        <div className="ops-stack">
          <p>Isi sumber, izin dan teks untuk meminjamkan buku digital. Gunakan nol salinan untuk menampilkan informasi buku saja.</p>
          <Field name="digital" label="Batas salinan digital" type="number" min={0} max={100000} value={book.digital ?? 0} />
          <Field name="source" label="Sumber atau tautan mitra" value={book.source} optional />
          <Field name="license" label="Lisensi atau keterangan izin" value={book.license} list="ops-license" optional />
          <datalist id="ops-license">{['Tanpa izin','CC BY 4.0','CC0','Domain publik'].map(s => <option key={s} value={s} />)}</datalist>
          <p>Unduhan luring tersedia untuk CC BY 4.0, CC0 dan Domain publik. Untuk izin penulis, cantumkan nama pemberi izin dan ketentuannya.</p>
          <Field name="content" type="textarea" label="Isi buku (teks biasa)" optional maxLength={1000000}
            placeholder={book.id ? 'Biarkan kosong untuk mempertahankan teks lama.' : 'Tempel teks berizin di sini.'} />
          {book.id && <label className="ops-check"><input type="checkbox" name="clearText" /> Hapus teks tersimpan saat menyimpan judul</label>}
        </div>
      </details>
    </ActionForm>
  </Modal>
}

function Copies({ book, close }) {
  const { state } = useOps()
  const [copy, setCopy] = useState({})
  return <Modal title="Eksemplar fisik" onClose={close}>
    <div className="ops-stack">
      <h3>{book.title}</h3>
      {book.copies.map(c => <div className="ops-between ops-copy" key={c.id}>
        <div>
          <strong>{c.id}</strong>
          <p>{state.branches.find(b => b.id === c.branchId)?.name} · {c.shelf} · {c.condition}</p>
        </div>
        {c.available || c.condition !== 'baik' ?
          <EditButton label={'Ubah ' + c.id} open={() => setCopy(c)} /> : <span className="badge">Dipinjam atau dipesan</span>}
      </div>)}
      <div className="ops-between">
        <h3>{copy.id ? 'Ubah eksemplar' : 'Tambah eksemplar'}</h3>
        {copy.id && <button className="btn" onClick={() => setCopy({})}>Batal ubah</button>}
      </div>
      {!state.branches.length ? <p>Tambahkan cabang dahulu.</p> :
        <ActionForm key={copy.id || 'add'} path="copy" fields={v => ({ ...v, bookId: book.id, edit: !!copy.id })}
          message="Eksemplar disimpan." done={() => setCopy({})} submit="Simpan eksemplar" reset>
          <Field name="id" value={copy.id} label="Barcode" readOnly={!!copy.id} maxLength={100}
            onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />
          <BranchField value={copy.branchId} />
          <Field name="shelf" value={copy.shelf} label="Rak" maxLength={100} />
          <Field name="condition" label="Kondisi" value={copy.condition || 'baik'}
            options={[['baik','Baik'],['rusak','Rusak'],['hilang','Hilang']]} />
        </ActionForm>}
    </div>
  </Modal>
}

function Catalog() {
  const { state } = useOps()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)
  const [stock, setStock] = useState(null)
  const selected = state.books.find(b => b.id === stock)
  const books = state.books.filter(b => [b.title, b.author, b.isbn, ...b.copies.map(c => c.id)]
    .some(v => v?.toLowerCase().includes(query.trim().toLowerCase()))).sort((a, b) => b.createdAt - a.createdAt)
  return <div className="ops-stack">
    <div className="ops-between">
      <h2>Koleksi buku</h2>
      <button className="btn primary" onClick={() => setEditing({})}><Plus size={17} /> Tambah judul</button>
    </div>
    <input type="search" className="ops-search" aria-label="Cari koleksi" placeholder="Judul, penulis, ISBN, atau barcode"
      value={query} onChange={e => setQuery(e.target.value)} />
    {!books.length && <Empty>Tidak ada judul.</Empty>}
    {books.map(b => <article key={b.id} className="panel ops-between">
      <div className="ops-book">
        <img alt="" src={b.cover || '/book.svg'} loading="lazy" referrerPolicy="no-referrer" />
        <div>
          <h3>{b.title}</h3>
          <p>{b.author}</p>
          <small>{b.copies.length} fisik · {b.digital} digital{b.curated ? ' · Pilihan pustakawan' : ''}</small>
        </div>
      </div>
      <div className="ops-actions">
        <EditButton label={'Ubah ' + b.title} open={() => setEditing(b)} />
        <button className="btn" onClick={() => setStock(b.id)}>Eksemplar</button>
      </div>
    </article>)}
    {editing && <BookEditor book={editing} close={() => { setEditing(null); setQuery('') }} />}
    {selected && <Copies book={selected} close={() => setStock(null)} />}
  </div>
}

const summary = {
  found:'Ditemukan', missing:'Belum ditemukan', borrowed:'Dipinjam', reserved:'Dipesan', unknown:'Tidak tercatat di cabang'
}

function Inventory() {
  const [result, setResult] = useState(null)
  return <div className="ops-columns">
    <div className="panel ops-card">
      <h2>Stok opname</h2>
      <p>Pindai atau ketik satu barcode per baris. Barcode ganda dihitung sekali. Hasil pemeriksaan tidak mengubah stok.</p>
      <ActionForm path="inventory" submit="Bandingkan stok" done={setResult}
        fields={v => ({ branchId: v.branchId, barcodes: v.codes.split(/\r?\n/).map(s => s.trim()).filter(Boolean) })}>
        <BranchField onChange={() => setResult(null)} />
        <Field type="textarea" name="codes" label="Barcode ditemukan" rows={7} optional onChange={() => setResult(null)} />
      </ActionForm>
    </div>
    {result && <div className="panel ops-card" aria-live="polite">
      <h2>Hasil pemeriksaan</h2>
      {Object.entries(summary).map(([key, label]) => <div key={key}>
        <strong>{label} ({result[key].length})</strong>
        {result[key].length > 0 && <p>{result[key].join(', ')}</p>}
      </div>)}
    </div>}
  </div>
}

function Visits() {
  return <div className="panel ops-card">
    <h2>Kunjungan loket</h2>
    <p>Kunjungan dihitung dalam laporan harian WIB.</p>
    <ActionForm path="visit" submit="Catat kunjungan" message="Kunjungan tercatat.">
      <BranchField />
      <Field label="Jumlah pengunjung" name="count" type="number" value={1} min={1} max={100000} />
    </ActionForm>
  </div>
}

function DownloadLink({ format, children }) {
  return <a className="btn" download href={'/api/ops/export/' + format}><Download size={17} />{children}</a>
}

function Reports() {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setResult(null)
    setError('')
    fetch('/api/ops/report?' + query, { signal: controller.signal }).then(async response => {
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Laporan tidak tersedia.')
      setResult(data)
    }).catch(e => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [query])
  return <div className="ops-stack">
    <h2>Laporan layanan</h2>
    <form className="panel ops-actions" onSubmit={e => {
      e.preventDefault()
      setQuery(new URLSearchParams(new FormData(e.currentTarget)).toString())
    }}>
      <Field label="Mulai (WIB)" type="date" name="from" optional />
      <Field label="Sampai (WIB)" type="date" name="to" optional />
      <button className="btn primary">Terapkan</button>
    </form>
    {error ? <p role="alert" className="ops-error">{error}</p> : !result ? <p>Memuat laporan…</p> : <>
      <div className="ops-grid">
        {Object.entries({ visits:'Kunjungan', members:'Anggota baru', loans:'Peminjaman' }).map(([key, label]) =>
          <div className="panel ops-card" key={key}><span>{label}</span><strong className="ops-total">{result[key]}</strong></div>)}
      </div>
      <section className="panel ops-card">
        <h3>Jumlah judul per kategori saat ini</h3>
        {!result.categories.length && <p>Belum ada koleksi.</p>}
        {result.categories.map(({ category, count }) => <div className="ops-between" key={category}>
          <span>{category}</span><strong>{count}</strong>
        </div>)}
      </section>
      <div><DownloadLink format={'report?' + query}>Unduh laporan CSV</DownloadLink></div>
    </>}
  </div>
}

function Transfer() {
  async function fields(values) {
    if (values.csv.size > 1000000) throw new Error('Ukuran berkas melebihi 1 MB.')
    return { delimiter: values.delimiter, csv: await values.csv.text() }
  }
  return <div className="ops-columns">
    <section className="panel ops-card">
      <h2>Impor CSV SLiMS</h2>
      <p>Pilih CSV UTF-8 hingga 1 MB dan 2.000 judul. Gunakan 18 kolom SLiMS atau kepala kolom title, authors, topics, isbn_issn dan notes.</p>
      <p>Setiap baris menambah judul baru untuk usia dewasa, tanpa stok dan teks digital. Tinjau usia dan tambahkan eksemplar di Koleksi.</p>
      <ActionForm path="import" fields={fields} submit="Impor koleksi" message={r => r.count + ' judul ditambahkan.'} reset>
        <label className="ops-field">Berkas CSV<input name="csv" type="file" accept=".csv,text/csv" required /></label>
        <Field label="Pemisah" name="delimiter" value="," options={[[',','Koma'],[';','Titik koma']]} />
      </ActionForm>
    </section>
    <section className="panel ops-card">
      <h2>Ekspor katalog</h2>
      <p>Unduh data bibliografi tanpa isi bacaan maupun riwayat peminjam. Ekspor CSV juga memuat barcode eksemplar.</p>
      <DownloadLink format="slims">SLiMS CSV</DownloadLink>
      <DownloadLink format="dc">Dublin Core XML</DownloadLink>
      <DownloadLink format="marc">MARC21 XML</DownloadLink>
    </section>
  </div>
}

const sections = [
  ['Koleksi', BookOpen, Catalog], ['Stok opname', ScanBarcode, Inventory],
  ['Kegiatan', CalendarDays], ['Pengumuman', Megaphone], ['Cabang', Building2], ['Usulan', Lightbulb],
  ['Kunjungan', Users, Visits], ['Laporan', ChartColumn, Reports], ['Impor & ekspor', FileUp, Transfer]
]

export default function OpsAdmin({ Community }) {
  const { state } = useOps()
  const [section, choose] = useState('Koleksi')
  const Current = sections.find(([name]) => name === section)[2]
  const needsBranch = ['Stok opname', 'Kunjungan'].includes(section) && !state.branches.length
  return <div className="ops-stack">
    <nav className="ops-menu" aria-label="Pengelolaan perpustakaan">
      {sections.map(([name, Icon]) => <button key={name} aria-pressed={section === name} onClick={() => choose(name)}>
        <Icon size={17} aria-hidden="true" />{name}
      </button>)}
    </nav>
    {needsBranch ? <Empty>Tambahkan cabang terlebih dahulu.</Empty> :
      Current ? <Current /> : <Community key={section} section={section} />}
  </div>
}
