import React, {useState} from 'react'
import {ArrowRight, BookOpen, Bookmark, Sparkles, Flame, BookPlus, LibraryBig, Tablet, CheckCircle2, MapPin, Search, ChevronRight, RotateCcw, ArrowUpRight, CalendarDays} from 'lucide-react'
import {Modal} from './Modal.jsx'
import {catalog} from './catalog.js'

const names={baru:'Buku Baru', populer:'Paling Banyak Dipinjam',pilihan:'Pilihan Pustakawan',rekomendasi:'Rekomendasi untukmu'}
const ageNames = {anak:'Anak',remaja:'Remaja',dewasa:'Dewasa'}
const colors=['#d6edf5','#f6eadd','#ffe5d7','#e0ebf5','#f7dad1','#fff0c8','#f0dff5','#dff1dd','#e2e3fb','#fbe2e6','#d4efea','#ffeec7','#dceef7','#eee7dd','#e3e8fd','#fff1da','#fbe2e8','#cbefeb']
const coverColor = book => colors[Number(book.id.slice(3))-1] || '#ece7fc'
const when = time => new Date(time).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' WIB'

function Cover({book,priority=false,full=false}) {
  const [error,setError]=useState(false)
  const image = !full && /^\/covers\/(?:[1-9]|1[0-8])\.webp$/.test(book.cover)
    ? book.cover.replace('/covers/','/thumbs/') : book.cover
  return <div className="cover-bg" style={{'--tint':coverColor(book)}}>
    <div className="cover">{error || !book.cover ? <strong>{book.title}</strong> :
    <img src={image} loading={priority?'eager':'lazy'} alt="" onError={()=>setError(true)}/>}</div>
  </div>
}

function Save({book,state,act,notify,requireLogin}) {
  const saved=state.favorites.includes(book.id)
  const [busy,setBusy]=useState(false)
  async function toggle() {
    if(!state.user) return requireLogin(book.id)
    setBusy(true)
    try {
      const result=await act('/favorite',{bookId:book.id})
      notify(result.favorite?'Disimpan di favorit.':'Dihapus dari favorit.')
    } catch(e){ notify(e.message) }
    finally {setBusy(false)}
  }
  return <button disabled={busy} onClick={toggle} className={'save'+(saved?' saved':'')} aria-label={(saved?'Hapus dari favorit ':'Simpan ke favorit ')+book.title} aria-pressed={saved}><Bookmark fill={saved?'currentColor':'none'} size={18}/></button>
}

function Card(props) {
  const {book,openBook,priority}=props
  const physical=book.copies.some(c=>c.available)
  return <article className="book-card">
    <button className="book-main" aria-label={'Detail '+book.title} onClick={()=>openBook(book.id)}>
      <Cover book={book} priority={priority}/>
      <strong>{book.title}</strong>
      <span className="author">{book.author}</span>
      <span className="formats">
        {physical && <span><BookOpen/>Fisik</span>}
        {book.digitalAvailable > 0 && <span className="ebook"><Tablet/>Digital</span>}
        {!physical && !book.digitalAvailable && <span className="unavailable">Belum tersedia</span>}
      </span>
    </button>
    <Save {...props}/>
  </article>
}

function Rail({title,sort,books,icon:Icon,props}) {
  if (!books.length) return null
  return <section className="rail">
    <div className="section-head">
      <h2><Icon className={'rail-icon '+sort} aria-hidden="true"/>{title}</h2>
      <button className="text-action" onClick={()=>props.showCatalog({sort})} aria-label={'Lihat semua '+title}>Lihat semua <ChevronRight size={18}/></button>
    </div>
    <div className="book-grid">{books.slice(0,6).map((book,i)=><Card key={book.id} {...props} book={book} priority={sort==='rekomendasi' && i<4}/>)}</div>
  </section>
}

export function Home(props) {
  const {state:{books,user,events},showCatalog,go}=props
  return <>
    <section className="hero">
      <div className="hero-copy">
        <h1>Baca Buku, <span>Buka Dunia.</span></h1>
        <p>Pesan buku fisik<span className="hero-long"> sebelum berkunjung</span> atau baca buku digital <span className="hero-long">langsung </span>dari rumah.</p>
        <button onClick={()=>showCatalog({})}>Jelajahi Katalog <ArrowRight size={18}/></button>
      </div>
      <img src="/reader.webp" srcSet="/reader-small.webp 544w, /reader.webp 930w"
        sizes="(max-width:560px) 63vw, 42vw" alt="" fetchPriority="high"/>
      <div className="hero-orbits" aria-hidden="true"/>
    </section>
    <Rail title={names.rekomendasi} sort="rekomendasi" icon={Sparkles} books={catalog(books,{agePreference:user?.age})} props={props}/>
    <Rail title={names.populer} sort="populer" icon={Flame} books={catalog(books,{sort:'populer'})} props={props}/>
    <Rail title={names.baru} sort="baru" icon={BookPlus} books={catalog(books,{sort:'baru'})} props={props}/>
    <Rail title={names.pilihan} sort="pilihan" icon={LibraryBig} books={catalog(books,{sort:'pilihan'})} props={props}/>
    {!books.length && <p className="panel">Koleksi belum tersedia.</p>}
    {events.some(e=>e.startAt>Date.now()) && <section className="rail">
      <div className="section-head"><h2><CalendarDays/>Kegiatan Mendatang</h2>
        <button className="text-action" onClick={()=>go('kegiatan')}>Lihat semua <ChevronRight size={18}/></button></div>
      <div className="event-row">{events.filter(e=>e.startAt>Date.now()).slice(0,3).map(e=>
        <button key={e.id} className="panel" onClick={()=>go('kegiatan')}><span>{when(e.startAt)}</span><strong>{e.title}</strong>{e.location}</button>)}</div>
    </section>}
  </>
}

export function Catalog(props) {
  const {state,filters,setFilters}=props
  const books = catalog(state.books,{...filters,agePreference:state.user?.age})
  function select(key,label,options,empty=label) {
    return <select aria-label={label} value={filters[key]||''} onChange={e=>setFilters({...filters,[key]:e.target.value})}>
      <option value="">{empty}</option>
      {Object.entries(options).map(([value,name])=><option key={value} value={value}>{name}</option>)}
    </select>
  }
  const categories=[...new Set(state.books.map(b=>b.category))].sort()
  return <section>
    <div className="section-head catalog-title"><h1 className="page-title">{filters.q?'Hasil pencarian':names[filters.sort]||'Katalog Buku'}</h1>
      <span className="muted" aria-live="polite">{books.length} judul</span>
    </div>
    <div className="filters">
      {select('format','Format',{fisik:'Buku fisik',digital:'Buku digital'},'Semua format')}
      {select('category','Kategori',Object.fromEntries(categories.map(c=>[c,c])),'Semua kategori')}
      {select('age','Usia',ageNames,'Semua usia')}
      {select('sort','Urutkan',{...names,judul:'Judul A–Z'},'Urutan awal')}
      <label><input type="checkbox" checked={!!filters.available} onChange={e=>setFilters({...filters,available:e.target.checked})}/> Tersedia</label>
      <button className="text-action" onClick={()=>setFilters({})}><RotateCcw size={16}/>Reset</button>
    </div>
    {books.length ? <div className="book-grid">{books.map(book=><Card {...props} key={book.id} book={book}/>)}</div> :
      <div className="panel empty"><Search/><h2>Tidak ada buku yang cocok</h2><p>Coba kata kunci lain atau hapus beberapa filter.</p><button className="btn primary" onClick={()=>props.go('usulan')}>Usulkan buku</button></div>}
  </section>
}

export function Detail(props) {
  const {book,state,act,go,onClose,requireLogin}=props
  const locations = state.branches.map(branch=>({...branch,copies:book.copies.filter(c=>c.branchId===branch.id)}))
    .filter(b=>b.copies.length).map(b=>({...b,stock:b.copies.filter(c=>c.available).length}))
  const [branchId,choose]=useState(locations.find(b=>b.stock)?.id||'')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [loan,setLoan]=useState(null)
  const physical = state.loans.find(l=>l.bookId===book.id && l.copyId && ['reserved','active'].includes(l.status))
  const digital = state.loans.find(l=>l.bookId===book.id && !l.copyId && l.status==='active')
  async function request(path) {
    if(!state.user) return requireLogin(book.id)
    setBusy(true)
    try {
      const data=await act(path,{bookId:book.id,branchId})
      setLoan(data.loan)
    } catch(e) {setError(e.message)}
    finally {setBusy(false)}
  }
  if (loan) return <Modal title={loan.copyId?'Reservasi berhasil':'Buku berhasil dipinjam'} onClose={onClose}>
    <div className="success">
      <CheckCircle2 size={52}/><h3>{book.title}</h3>
      {loan.copyId ? <><p>Tunjukkan kode ini dan kartu anggota di {locations.find(b=>b.id===branchId)?.name}.</p>
        <strong>{loan.id}</strong><p>Ambil sebelum {when(loan.dueAt)}.</p>
        <button className="btn primary" onClick={()=>go('rak')}>Lihat rak saya</button></> :
        <><p>Baca hingga {when(loan.dueAt)}. Buku akan kembali otomatis.</p>
        <button className="btn primary" onClick={()=>go('baca/'+loan.id)}>Mulai membaca</button></>}
    </div>
  </Modal>
  return <Modal wide title="Detail buku" onClose={onClose}>
    <div className="detail">
      <div className="detail-cover"><Cover book={book} full/><Save {...props}/></div>
      <div className="detail-text">
        <span className="badge">{book.category} · {ageNames[book.age]}</span>
        <h3>{book.title}</h3>
        <span>{book.author}</span>
        <p>{book.description}</p>{book.isbn && <small>ISBN {book.isbn}</small>}
      </div>
    </div>
    {!!locations.length && <section className="borrow-box">
      <h3><MapPin size={19}/>Ambil di perpustakaan</h3>
      {physical ? <button className="btn" onClick={()=>go('rak')}>Lihat {physical.status==='reserved'?'reservasi':'pinjaman'} di rak saya</button> : <>
        {locations.map(b=><label key={b.id} className={'branch-option'+(branchId===b.id?' chosen':'')}>
          <input type="radio" name="cabang" checked={branchId===b.id} disabled={!b.stock} onChange={()=>choose(b.id)}/>
          <span><b>{b.name}</b><small>{[...new Set(b.copies.filter(c=>c.available || !b.stock).map(c=>c.shelf))].join(', ')} · {b.hours}</small></span>
          <small>{b.stock} tersedia</small>
        </label>)}
        <div className="borrow-action"><small>Ambil dalam 48 jam. Pinjam selama 14 hari.</small>
          <button className="btn primary" disabled={busy||!locations.some(b=>b.id===branchId && b.stock)} onClick={()=>request('/reserve')}>{state.user?'Reservasi buku':'Masuk untuk reservasi'}</button></div>
      </>}
    </section>}
    {book.readable && <section className="borrow-box">
      <h3><Tablet size={19}/>Buku digital</h3>
      <div className="borrow-action"><small>{book.digitalAvailable} dari {book.digital} tersedia · 7 hari · {book.license}</small>
        {digital ? <button className="btn primary" onClick={()=>go('baca/'+digital.id)}>Baca sekarang</button> :
        <button className="btn primary" disabled={busy||!book.digitalAvailable} onClick={()=>request('/borrow')}>{state.user?'Pinjam digital':'Masuk untuk pinjam digital'}</button>}
      </div>
    </section>}
    {/^https?:\/\//i.test(book.source) && <p><a className="text-action" href={book.source} rel="noreferrer" target="_blank">Buka sumber {book.license}<ArrowUpRight size={18}/></a></p>}
    {!locations.length && !book.readable && <p className="muted">Belum ada salinan yang dapat dipinjam di Maosku.</p>}
    {error && <p role="alert">{error}</p>}
  </Modal>
}
