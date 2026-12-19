import React, { useState } from 'react'
import {
  ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight,
  Clock3, MapPin, Megaphone, Plus, Trash2, Users
} from 'lucide-react'
import { Modal } from './Modal.jsx'
import { OpsContext, useOps, Field, Empty, ActionForm, EditButton } from './OpsCommon.jsx'
import OpsAdmin from './OpsAdmin.jsx'
import './ops.css'

export function dateLabel(time, options = { dateStyle: 'long' }) {
  return new Date(time).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', ...options })
}

const stamp = time => new Date(time + 7 * 3600000).toISOString().slice(0, 16)
const monthKey = time => stamp(time).slice(0, 7)
const dayKey = time => stamp(time).slice(0, 10)
const atMidnight = day => Date.parse(day + 'T00:00:00+07:00')

function Action({ path, data, confirmText, message, children, className = 'btn', label }) {
  const { act, notify } = useOps()
  const [pending, setPending] = useState(false)
  async function handleClick() {
    if (pending || (confirmText && !window.confirm(confirmText))) return
    setPending(true)
    try {
      await act('/ops/' + path, data)
      notify(message)
    } catch (error) {
      notify(error.message)
    } finally {
      setPending(false)
    }
  }
  return <button type="button" className={className} aria-label={label} disabled={pending} onClick={handleClick}>{children}</button>
}

function RecordActions({ record, kind, edit }) {
  return <div className="ops-actions">
    <EditButton label={'Ubah ' + record.title} open={() => edit(record)} />
    <Action path={'remove-' + kind} data={{ id: record.id }} className="icon-btn"
      confirmText={`Hapus “${record.title}”${kind === 'event' ? ' beserta semua pendaftarannya' : ''}?`}
      message="Data dihapus." label={'Hapus ' + record.title}><Trash2 size={18} /></Action>
  </div>
}

function Calendar({ events, month, setMonth, selected, choose }) {
  const start = atMidnight(month + '-01')
  const first = new Date(start + 7 * 3600000)
  const year = first.getUTCFullYear()
  const index = first.getUTCMonth()
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate()
  const offset = (first.getUTCDay() + 6) % 7
  const marked = new Set(events.map(e => dayKey(e.startAt)))
  const today = dayKey(Date.now())
  function move(n) {
    setMonth(monthKey(Date.UTC(year, index + n, 1)))
    choose('')
  }
  return <section className="panel ops-calendar" aria-label="Kalender kegiatan">
    <div className="ops-between">
      <button className="icon-btn" aria-label="Bulan sebelumnya" onClick={() => move(-1)}><ChevronLeft size={20} /></button>
      <strong aria-live="polite">{dateLabel(start, { month: 'long', year: 'numeric' })}</strong>
      <button className="icon-btn" aria-label="Bulan berikutnya" onClick={() => move(1)}><ChevronRight size={20} /></button>
    </div>
    <div className="ops-days">
      {['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(d => <span key={d}>{d}</span>)}
      {Array.from({ length: offset }, (_, i) => <span key={'blank' + i} />)}
      {Array.from({ length: days }, (_, i) => {
        const day = month + '-' + String(i + 1).padStart(2, '0')
        return <button key={day} aria-label={dateLabel(atMidnight(day))} aria-pressed={selected === day}
          aria-current={day === today ? 'date' : undefined} disabled={!marked.has(day)}
          onClick={() => choose(selected === day ? '' : day)}>{i + 1}</button>
      })}
    </div>
    <button className="btn" onClick={() => choose('')}>Semua tanggal</button>
  </section>
}

function EventCard({ event, edit }) {
  const { state, go } = useOps()
  const { id, startAt, title, location, description, remaining, capacity, joined } = event
  const ended = startAt <= Date.now()
  return <article className="panel ops-card">
    <div className="ops-date">
      <CalendarDays size={17} aria-hidden="true" />
      <time dateTime={new Date(startAt).toISOString()}>{dateLabel(startAt, { weekday:'long', day:'numeric', month:'long', year:'numeric' })}</time>
    </div>
    <h2>{title}</h2>
    <div className="ops-meta">
      <span><Clock3 size={16} />{dateLabel(startAt, { hour:'2-digit', minute:'2-digit' })} WIB</span>
      <span><MapPin size={16} />{location}</span>
    </div>
    {description && <p>{description}</p>}
    <div className="ops-between">
      <span className="ops-date"><Users size={17} />{ended ? 'Sudah berlangsung' : `Sisa ${remaining} dari ${capacity} tempat`}</span>
      {edit ? <RecordActions record={event} kind="event" edit={edit} /> : !ended && (
        joined ? <div className="ops-actions">
          <span className="ops-confirmed"><Check size={16} /> Terdaftar</span>
          <Action path="cancel" data={{ id }} confirmText={`Batalkan pendaftaran “${title}”?`} message="Pendaftaran dibatalkan.">Batalkan pendaftaran</Action>
        </div> : !remaining ? <span className="badge">Penuh</span> :
        state.user ? <Action className="btn primary" path="join" data={{ id }} message="Kamu sudah terdaftar.">Daftar kegiatan</Action> :
          <button className="btn primary" onClick={() => go('login')}>Masuk untuk daftar</button>
      )}
    </div>
  </article>
}

function Agenda() {
  const { state } = useOps()
  const events = state.events.filter(e => e.startAt > Date.now())
  const [month, setMonth] = useState(() => monthKey(events[0]?.startAt ?? Date.now()))
  const [selected, choose] = useState('')
  const [location, setLocation] = useState('')
  const filtered = events.filter(e => !location || location === e.location)
  const visible = filtered.filter(e => selected ? dayKey(e.startAt) === selected : monthKey(e.startAt) === month)
  return <div className="ops-agenda">
    <aside className="ops-stack">
      <Calendar events={filtered} {...{ month, setMonth, selected, choose }} />
      <Field label="Lokasi kegiatan" name="location" value={location} optional
        options={[[ '', 'Semua lokasi' ], ...new Set(events.map(e => e.location))]}
        onChange={e => { setLocation(e.target.value); choose('') }} />
    </aside>
    <div className="ops-stack">
      {visible.map(event => <EventCard key={event.id} event={event} />)}
      {!visible.length && <Empty>Belum ada kegiatan pada pilihan ini. Pilih bulan atau lokasi lain.</Empty>}
    </div>
  </div>
}

function News({ edit }) {
  const { state, go } = useOps()
  return state.news.length ? <div className="ops-stack">
    {state.news.map(item => <article key={item.id} className="panel ops-card">
      <div className="ops-date"><Megaphone size={17} />{dateLabel(item.createdAt)}</div>
      <h2>{item.title}</h2>
      <p>{item.body}</p>
      {edit && <RecordActions record={item} kind="news" edit={edit} />}
    </article>)}
    {!edit && <button className="btn" onClick={() => go('usulan')}>Usulkan buku</button>}
  </div> : <Empty>Belum ada pengumuman.</Empty>
}

function Branches({ edit }) {
  const { state } = useOps()
  return state.branches.length ? <div className="ops-grid">
    {state.branches.map(item => <article className="panel ops-card" key={item.id}>
      <span className="ops-symbol"><MapPin size={24} /></span>
      <h2>{item.name}</h2>
      <p>{item.address}</p>
      <div className="ops-meta"><span><Clock3 size={18} />{item.hours}</span></div>
      <div className="ops-between">
        <a className="btn" href={item.map} target="_blank" rel="noreferrer">Buka peta <ArrowUpRight size={17} /></a>
        {edit && <EditButton open={() => edit(item)} label={'Ubah ' + item.name} />}
      </div>
    </article>)}
  </div> : <Empty>Belum ada cabang.</Empty>
}

function Suggestions({ manage }) {
  const { state, go } = useOps()
  if (!state.user) return <Empty><p>Masuk untuk memberi usulan buku dan melihat hasilnya.</p>
    <button className="btn primary" onClick={() => go('login')}>Masuk</button></Empty>
  return <div className={manage ? 'ops-stack' : 'ops-columns'}>
    {!manage && <section className="panel ops-card">
      <h2>Usulkan bacaan</h2>
      <p>Punya rekomendasi untuk koleksi perpustakaan? Kirim usulanmu ke pustakawan.</p>
      <ActionForm path="suggest" message="Usulan dikirim." submit="Kirim usulan" reset>
        <Field label="Judul buku" name="title" maxLength={200} />
        <Field label="Penulis (opsional)" name="author" optional maxLength={300} />
      </ActionForm>
    </section>}
    <div className="ops-stack">
      {!manage && <h2>Riwayat usulan</h2>}
      {state.suggestions.map(s => <article key={s.id} className="panel ops-between">
        <div>
          <small className="muted">{dateLabel(s.createdAt)}</small>
          <h3>{s.title}</h3>
          {s.author && <span>{s.author}</span>}
        </div>
        {manage ? <ActionForm path="review" fields={v => ({ ...v, id:s.id })} message="Status usulan diperbarui." submit="Simpan">
          <Field label="Status usulan" name="status" value={s.status} options={['Menunggu','Diterima','Ditolak']} />
        </ActionForm> : <span className="badge">{s.status}</span>}
      </article>)}
      {!state.suggestions.length && <Empty>Belum ada usulan buku.</Empty>}
    </div>
  </div>
}

export function CommunityAdmin({ section }) {
  const { state } = useOps()
  const [editing, setEditing] = useState(null)
  if (section === 'Usulan') return <Suggestions manage />
  const [path, noun] = {
    Kegiatan: ['event', 'kegiatan'], Pengumuman: ['news', 'pengumuman'], Cabang: ['branch', 'cabang']
  }[section]
  const close = () => setEditing(null)
  function payload(values) {
    if (path === 'event') values.startAt = Date.parse(values.startAt + ':00+07:00')
    return { ...values, id: editing.id }
  }
  return <div className="ops-stack">
    <div className="ops-between">
      <h2>{section}</h2>
      <button className="btn primary" onClick={() => setEditing({})}><Plus size={18} /> Tambah {noun}</button>
    </div>
    {path === 'event' && (state.events.length ?
      state.events.map(event => <EventCard key={event.id} event={event} edit={setEditing} />) :
      <Empty>Belum ada kegiatan.</Empty>)}
    {path === 'news' && <News edit={setEditing} />}
    {path === 'branch' && <Branches edit={setEditing} />}
    {editing && <Modal title={(editing.id ? 'Ubah ' : 'Tambah ') + noun} onClose={close}>
      <ActionForm path={path} fields={payload} done={close} submit={'Simpan ' + noun} message="Perubahan disimpan.">
        {path === 'branch' ? <>
          <Field label="Nama cabang" name="name" value={editing.name} />
          <Field label="Alamat" name="address" value={editing.address} />
          <Field label="Jam layanan" name="hours" value={editing.hours} />
          <Field label="Tautan peta" type="url" name="map" value={editing.map} />
        </> : <Field label="Judul" name="title" value={editing.title} maxLength={200} />}
        {path === 'news' && <Field label="Isi pengumuman" type="textarea" name="body" value={editing.body} maxLength={8000} />}
        {path === 'event' && <>
          <Field label="Waktu mulai (WIB)" type="datetime-local" name="startAt" min={stamp(Date.now())}
            value={editing.startAt && stamp(editing.startAt)} />
          <Field label="Lokasi" name="location" value={editing.location} />
          <Field label="Kuota peserta" type="number" min={1} max={100000} name="capacity" value={editing.capacity ?? 20} />
          <Field label="Deskripsi (opsional)" type="textarea" name="description" value={editing.description} optional />
        </>}
      </ActionForm>
    </Modal>}
  </div>
}

const titles = {
  kegiatan: 'Kalender kegiatan', cabang: 'Cabang perpustakaan', berita: 'Pengumuman',
  usulan: 'Usulan buku', kelola: 'Kelola perpustakaan'
}

export default function Operations(props) {
  const { page, state } = props
  return <OpsContext.Provider value={props}>
    <div className="ops-root" key={state.user?.id ?? 'guest'}>
      <h1 className="page-title">{titles[page]}</h1>
      {page === 'kegiatan' && <Agenda />}
      {page === 'cabang' && <Branches />}
      {page === 'berita' && <News />}
      {page === 'usulan' && <Suggestions />}
      {page === 'kelola' && (['admin', 'superadmin'].includes(state.user?.role)
        ? <OpsAdmin Community={CommunityAdmin} /> : <Empty>Halaman ini khusus petugas.</Empty>)}
    </div>
  </OpsContext.Provider>
}
