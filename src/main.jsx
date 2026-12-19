import React, {useState,useEffect,useRef,useCallback,lazy,Suspense} from 'react'
import {createRoot} from 'react-dom/client'
import { House, LibraryBig, BookOpen, CalendarDays, Megaphone, MapPin, Lightbulb, Bell, Search, X, Ellipsis, ChevronDown, CircleHelp, LogOut, UserRound, Users, ScanBarcode, Settings2, Minus, Plus, Contrast, WifiOff, ArrowRight, Accessibility, BookMarked, MonitorSmartphone, CircleCheck } from 'lucide-react'
import {Modal} from './Modal.jsx'
import {clearDownloads,offlineState,syncDownloads} from './downloads.js'
import {Home,Catalog,Detail} from './Library.jsx'
import './style.css'
import './responsive.css'

const Account=lazy(()=>import('./Account.jsx'))
const Operations=lazy(()=>import('./Operations.jsx'))
const Shelf=lazy(()=>import('./Shelf.jsx'))

const navigation=[
  ['beranda','Beranda',House,'Beranda'],
  ['katalog','Katalog Buku',LibraryBig,'Katalog Buku'],
  ['rak','Rak Saya',BookMarked,'Rak Kula'],
  ['kegiatan','Kegiatan',CalendarDays,'Kagiyatan'],
  ['berita','Pengumuman',Megaphone,'Woro-woro'],
  ['cabang','Lokasi Cabang',MapPin,'Papan Cabang'],
  ['usulan','Usulan Buku',Lightbulb,'Usul Buku']
]
const staff=[['sirkulasi','Sirkulasi',ScanBarcode],['kelola','Kelola Pustaka',Settings2],['pengguna','Pengguna',Users]]
const route=()=>location.hash.slice(1)||'beranda'
const authPages=['login','daftar']
const isShelf=page=>page==='rak'||page.startsWith('baca/')||page==='sirkulasi'
const person=role=>({admin:'Petugas',superadmin:'Superadmin',anggota:'Anggota'})[role]

function preference(key, fallback) {
  try {return localStorage.getItem('maosku.'+key)??fallback} catch{return fallback}
}
function remember(key,value) {
  try {localStorage.setItem('maosku.'+key,value)} catch{ /* optional preferences */ }
}

async function api(path,body) {
  const res=await fetch('/api'+path,body===undefined ? {cache:'no-store'} :
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await res.json()
  if(!res.ok) throw Object.assign(new Error(data.error||'Permintaan gagal.'),{status:res.status})
  return data
}

function Guide({go}) {
  return <div className="guide">
    <h3><UserRound/>Buat akun anggota</h3>
    <p>Daftar dengan email lalu masukkan kode verifikasi. Akun anak dapat dibuat di menu Akun saya milik orang tua.</p>
    <h3><BookOpen/>Pesan buku fisik</h3>
    <p>Pilih buku dan cabang, lalu tekan Reservasi buku. Ambil dalam 48 jam dengan menunjukkan kode dan kartu anggota. Kembalikan ke cabang yang sama dalam 14 hari sejak diambil.</p>
    <h3><MonitorSmartphone/>Baca buku digital</h3>
    <p>Pilih Pinjam digital untuk membaca selama 7 hari lewat Rak Saya. Untuk buku berlisensi terbuka, pilih Unduh untuk luring di pembaca pada perangkat pribadi.</p>
    <button className="btn primary" onClick={()=>go('katalog')}>Buka katalog <ArrowRight size={18}/></button>
  </div>
}

function App(){
  const [state,setState]=useState(null)
  const [requested,setRequested]=useState(route)
  const [panel,setPanel]=useState('')
  const [bookId,setBookId]=useState(null)
  const [filters,setFilters]=useState({})
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [size,setSize]=useState(()=>Number(preference('size','100')))
  const [contrast,setContrast]=useState(()=>preference('contrast','0')==='1')
  const [jawa,setJawa]=useState(()=>preference('nav','id')==='jv')
  const [lastNews,setLastNews]=useState(()=>Number(preference('news','0')))
  const afterLogin=useRef(null)
  const searchRef=useRef(null)
  const noticeTimer=useRef()
  const pending=useRef(0)
  const notify=useCallback(message=>{
    clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current=setTimeout(()=>setNotice(''),3200)
  },[])
  const refresh=useCallback(async()=>{
    const seq=++pending.current
    try {
      const data=await api('/state')
      if (seq===pending.current){
        syncDownloads(data)
        setState(data)
        setError('')
      }
      return data
    }catch(err){
      if (seq!==pending.current) return
      if(!navigator.onLine||err instanceof TypeError){
        setState(offlineState())
        setBookId(null)
        setPanel('')
      } else setError('Gagal memuat layanan. Periksa koneksi atau coba lagi.')
    }
  },[])
  const act=useCallback(async(path,body={})=>{
    try {
      const result=await api(path,body)
      if (['/login','/google','/verify','/logout','/password'].includes(path)) {
        // Notify other tabs without putting identity, session cookies or titles in storage.
        remember('sessionChange',Date.now())
      }
      await refresh()
      return result
    }catch(err){
      if([401,409].includes(err.status))await refresh()
      throw err
    }
  },[refresh])

  useEffect(()=>{
    refresh()
    function change() {
      const next=route()
      setRequested(next)
      setPanel('')
      setBookId(afterLogin.current?.page===next ? afterLogin.current.bookId : null)
      if (!authPages.includes(next)) afterLogin.current=null
      window.scrollTo(0,0)
    }
    function shortcut(e){
      if (e.key==='/' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]') &&
        !['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName) && searchRef.current) {
        e.preventDefault()
        searchRef.current.focus()
      }
    }
    function visible(){if(!document.hidden)refresh()}
    function sessionChange(event) {
      if (event.key!=='maosku.sessionChange') return
      afterLogin.current=null
      setPanel('')
      setBookId(null)
      setFilters({})
      setState(null)
      refresh()
    }
    window.addEventListener('storage',sessionChange)
    window.addEventListener('hashchange',change)
    window.addEventListener('online',refresh)
    window.addEventListener('keydown',shortcut)
    document.addEventListener('visibilitychange',visible)
    const timer=setInterval(visible,90000)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('storage',sessionChange)
      window.removeEventListener('hashchange',change)
      window.removeEventListener('online',refresh)
      window.removeEventListener('keydown',shortcut)
      document.removeEventListener('visibilitychange',visible)
    }
  },[refresh])
  useEffect(()=>{
    document.documentElement.style.fontSize=size+'%'
    document.documentElement.classList.toggle('contrast',contrast)
    document.documentElement.classList.toggle('large-text',size>=120)
    remember('size',size)
    remember('contrast',contrast?1:0)
    remember('nav',jawa?'jv':'id')
  },[size,contrast,jawa])

  function go(next) {
    setPanel('')
    setBookId(null)
    if(next===route())window.scrollTo(0,0)
    else location.hash=next
  }

  if(!state)return <div className="loading" role="status"><img src="/book.svg" alt="" width="50"/>{error||'Membuka Maosku…'}{error&&<button className="btn" onClick={refresh}>Coba lagi</button>}</div>
  const {user,offline,news}=state
  const isStaff=['admin','superadmin'].includes(user?.role)
  const page=offline && !requested.startsWith('baca/')?'rak':requested
  const protectedPage=['rak','akun','pengguna','kelola','sirkulasi'].includes(page)||page.startsWith('baca/')
  const showLogin=!offline && (authPages.includes(page)||protectedPage&&!user)
  const selected=state.books.find(b=>b.id===bookId)
  const adminNav=isStaff?staff.slice(0,user.role==='admin'?2:3):[]
  const unread=news.some(n=>n.createdAt>lastNews)

  function requireLogin(id) {
    afterLogin.current={page,bookId:id}
    go('login')
  }
  function onSuccess(){
    const next=afterLogin.current?.page || (protectedPage?page:'beranda')
    go(next)
  }
  async function logout(){
    try {
      await act('/logout')
      clearDownloads()
      afterLogin.current=null
      setFilters({})
      go('beranda')
      notify('Anda sudah keluar.')
    }catch(e){notify(e.message)}
  }
  function showCatalog(options={}) {setFilters(options);go('katalog')}
  function navItem([key,label,Icon,local]){
    const active=page===key || (key==='rak' && page.startsWith('baca/'))
    return <button className={'nav-item'+(active?' active':'')} aria-current={active?'page':undefined} key={key} onClick={()=>key==='katalog'?showCatalog():go(key)}>
      <Icon size={21} strokeWidth={1.85}/><span lang={jawa && local?'jv':'id'}>{jawa && local?local:label}</span>
    </button>
  }
  const logo=<a className="logo" href="#beranda" aria-label="Maosku, beranda"><img src="/book.svg" alt=""/><span>maosku</span></a>
  const staffGroup=adminNav.length>0 && <><div className="nav-group">PETUGAS</div>{adminNav.map(navItem)}</>
  const links=<>{navigation.slice(0,3).map(navItem)}
    <div className="nav-group">LAYANAN</div>{navigation.slice(3).map(navItem)}{staffGroup}</>
  function navigate(next) {
    if(next==='login' && !authPages.includes(page)) afterLogin.current={page}
    go(next)
  }
  const props={state,act,go:navigate,notify,refresh,page,openBook:setBookId,requireLogin,showCatalog,filters,setFilters}
  function content(){
    if(showLogin || ['akun','pengguna'].includes(page))return <Account {...props} page={showLogin && page!=='daftar'?'login':page} onSuccess={onSuccess}/>
    if(isShelf(page))return <Shelf {...props}/>
    if(['kegiatan','berita','cabang','usulan','kelola'].includes(page))return <Operations key={page} {...props}/>
    if(page==='katalog')return <Catalog {...props}/>
    return <Home {...props}/>
  }
  function markNews(){
    const latest=Math.max(0,...news.map(n=>n.createdAt))
    remember('news',latest)
    setLastNews(latest)
    setPanel('news')
  }
  return <>
    <a href="#utama" className="skip" onClick={e=>{e.preventDefault();document.getElementById('utama').focus()}}>Lewati ke konten</a>
    <aside className="sidebar">
      {logo}
      <nav aria-label="Menu utama">{links}</nav>
      <div className="side-help">
        {!offline && <img alt="" src="/stack.webp" width="100" height="100"/>}
        <strong>Baru di Maosku?</strong>
        <p>Pelajari cara meminjam buku dengan mudah.</p>
        <button onClick={()=>setPanel('guide')}>Panduan Pinjam <ArrowRight size={15}/></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        {logo}
        {!offline && <form className="search" role="search" onSubmit={e=>{e.preventDefault();showCatalog({q:filters.q||''});searchRef.current.blur()}}>
          <button aria-label="Cari buku"><Search size={21}/></button>
          <input type="search" ref={searchRef} placeholder="Cari judul buku, penulis, atau ISBN..." aria-label="Cari judul buku, penulis, atau ISBN"
            value={page==='katalog'?filters.q||'':''} onChange={e=>{
              const q=e.target.value
              setFilters(page==='katalog'?{...filters,q}:{q})
              if(page!=='katalog' && q)go('katalog')
            }}/>
          {!filters.q && <kbd>/</kbd>}
        </form>}
        {offline && <button className="btn" onClick={refresh}><WifiOff size={18}/>Luring · Coba lagi</button>}
        <div className="top-actions">
          <button className="icon-btn" onClick={()=>setPanel('access')} aria-label="Aksesibilitas" title="Aksesibilitas"><Accessibility size={22}/></button>
          {!offline && <button className="icon-btn bell" aria-label="Notifikasi" onClick={markNews} title="Notifikasi"><Bell size={21}/>{unread && <i/>}</button>}
          {!offline && <span className="divider"/>}
          {user ? <button className="profile-btn" onClick={()=>setPanel('profile')} aria-label="Menu akun">
            <span>{user.name.slice(0,1)}</span><b>{user.name.split(' ')[0]}</b><ChevronDown size={17}/></button> :
            !offline && <><button className="signin" onClick={()=>go('login')}>Masuk</button>
              <button className="btn primary signup" onClick={()=>go('daftar')}>Daftar</button></>}
        </div>
      </header>
      <main id="utama" tabIndex="-1">
        {error && <p role="alert">{error} <button className="text-action" onClick={refresh}>Muat ulang</button></p>}
        <Suspense fallback={<p role="status">Memuat halaman…</p>}>{content()}</Suspense>
      </main>
    </div>
    <nav className="mobile-bar" aria-label="Navigasi HP">
      {navigation.slice(0,4).map(navItem)}
      <button className="nav-item" onClick={()=>setPanel('more')}><Ellipsis size={22}/>Lainnya</button>
    </nav>
    {selected && <Detail {...props} key={bookId} book={selected} onClose={()=>setBookId(null)}/>}
    {panel && <Modal title={{access:'Aksesibilitas',more:'Menu lainnya',profile:'Akun saya',news:'Notifikasi',guide:'Panduan pinjam'}[panel]} onClose={()=>setPanel('')}>
      {panel==='guide' && <Guide go={go}/>}
      {panel==='access' && <div className="stack access">
        <div className="row"><strong>Ukuran huruf</strong><button className="btn" aria-label="Perkecil teks" disabled={size<=90} onClick={()=>setSize(size-10)}><Minus size={18}/></button>{size}%
          <button className="btn" aria-label="Perbesar teks" disabled={size>=150} onClick={()=>setSize(size+10)}><Plus size={18}/></button></div>
        <label className="row"><Contrast size={22}/>Kontras tinggi<input type="checkbox" checked={contrast} onChange={()=>setContrast(!contrast)}/></label>
        <label className="row">Bahasa menu <select value={jawa?'jv':'id'} onChange={e=>setJawa(e.target.value==='jv')}><option value="id">Indonesia</option><option value="jv">Jawa</option></select></label>
        <p className="muted">Untuk mendengarkan bacaan, buka buku digital di Rak Saya lalu pilih fitur suara.</p>
      </div>}
      {panel==='news' && <div className="stack announcements">
        {state.loans.filter(l=>['reserved','active'].includes(l.status)).map(l=>
          <button key={l.id} className="panel" onClick={()=>go('rak')}><b>{l.status==='reserved'?'Batas pengambilan':'Jatuh tempo'} · {new Date(l.dueAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}</b>{state.books.find(b=>b.id===l.bookId)?.title}</button>)}
        {news.slice(0,4).map(n=><button className="panel" key={n.id} onClick={()=>go('berita')}><b>{n.title}</b>{n.body}</button>)}
        {!news.length && <p>Belum ada pengumuman.</p>}
        <button className="text-action" onClick={()=>go('berita')}>Semua pengumuman <ArrowRight size={17}/></button>
      </div>}
      {['more','profile'].includes(panel) && <nav className="extra-links">
        {user ? <><b>{user.name} · {person(user.role)}</b>{navItem(['akun','Akun saya',UserRound])}</>
          :navItem(['daftar','Daftar anggota',UserRound])}
        {panel==='more' && navigation.slice(4).map(navItem)}
        {staffGroup}
        <button className="nav-item" onClick={()=>setPanel('guide')}><CircleHelp size={20}/>Panduan pinjam</button>
        {user && <button className="nav-item logout" onClick={logout}><LogOut size={20}/>Keluar</button>}
      </nav>}
    </Modal>}
    <div role="status" className={'toast'+(notice?' shown':'')}>{notice&&<><CircleCheck size={20}/>{notice}<button onClick={()=>setNotice('')} aria-label="Tutup pesan"><X size={16}/></button></>}</div>
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
if('serviceWorker' in navigator && import.meta.env.PROD) {
  const version = new URL(import.meta.url).pathname.split('/').pop()
  navigator.serviceWorker.register('/sw.js?v='+version).catch(()=>console.warn('Penyimpanan luring belum tersedia.'))
}
