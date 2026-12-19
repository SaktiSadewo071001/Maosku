import React, { useEffect, useId, useRef, useState } from 'react'
import { BookOpen, Eye, EyeOff, KeyRound, MailCheck, Pencil, Search, UserPlus, Users } from 'lucide-react'
import { Modal } from './Modal.jsx'
import './account.css'

const roles = { anggota: 'Anggota', admin: 'Petugas', superadmin: 'Superadmin' }

function Form({ submit, label, danger, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await submit(Object.fromEntries(new FormData(event.currentTarget)))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={send} className="acct-form">
    {children}
    {error && <p className="acct-error" role="alert">{error}</p>}
    <button className={danger ? 'btn danger' : 'btn primary'} disabled={busy}>
      {busy ? 'Memproses…' : label}
    </button>
  </form>
}

function Password({ current = false, name = 'password', label = 'Kata sandi' }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  return <div className="acct-password">
    <label htmlFor={id}>{label}</label>
    <div>
      <input id={id} name={name} type={visible ? 'text' : 'password'} required maxLength={128}
        placeholder={current ? 'Masukkan kata sandi' : 'Minimal 8 karakter'} minLength={current ? undefined : 8}
        autoComplete={current ? 'current-password' : 'new-password'} />
      <button type="button" className="icon-btn" onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}>
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </div>
  </div>
}

function Name({ value }) {
  return <label>Nama lengkap<input name="name" autoComplete="name" required maxLength={80} defaultValue={value} /></label>
}

function Email({ value, required = true }) {
  return <label>Email<input type="email" name="email" autoComplete="email" placeholder="nama@contoh.id"
    maxLength={254} required={required} defaultValue={value} /></label>
}

function Age({ value = 'anak' }) {
  return <label>Kelompok usia<select name="age" defaultValue={value}>
    <option value="anak">Anak</option><option value="remaja">Remaja</option>
  </select></label>
}

function GoogleButton({ clientId, login }) {
  const target = useRef(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    function render() {
      if (!active) return
      const google = window.google.accounts.id
      google.initialize({ client_id: clientId, callback: async ({ credential }) => {
        if (!active) return
        try { await login(credential) } catch (err) { setError(err.message) }
      } })
      google.renderButton(target.current, { locale: 'id', text: 'continue_with', size: 'large' })
    }
    const script = document.createElement('script')
    if (window.google?.accounts?.id) render()
    else {
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = render
      script.onerror = () => setError('Google belum dapat dimuat.')
      document.head.append(script)
    }
    return () => { active = false; script.remove() }
  }, [clientId, login])
  return <div className="acct-google">
    <span className="muted">atau</span>
    <div ref={target} />
    {error && <p role="alert" className="acct-error">{error}</p>}
  </div>
}

function SignIn({ page, state, act, go, onSuccess }) {
  const [verification, setVerification] = useState(null)
  const register = page === 'daftar'
  async function enter(route, body) {
    await act(route, body)
    onSuccess()
  }
  async function submit(body) {
    if (verification) return enter('/verify', { registrationId: verification.registrationId, code: body.code })
    if (!register) return enter('/login', body)
    const result = await act('/register', body)
    setVerification({ email: body.email, ...result })
  }
  const title = verification ? 'Verifikasi email' : register ? 'Daftar anggota' : 'Masuk ke Maosku'
  return <section className="acct-auth panel">
    <div className="acct-symbol">{verification ? <MailCheck /> : <BookOpen />}</div>
    <h1>{title}</h1>
    {verification ? <>
      <p className="muted">Masukkan kode untuk <strong>{verification.email}</strong>. Kode berlaku selama 10 menit.</p>
      {verification.demoCode && <p className="acct-demo">Kode uji lokal <strong>{verification.demoCode}</strong></p>}
      <Form key="verify" submit={submit} label="Verifikasi dan masuk">
        <label>Kode 6 digit<input required autoFocus name="code" inputMode="numeric" pattern="[0-9]{6}"
          maxLength={6} autoComplete="one-time-code" /></label>
      </Form>
      <button className="acct-link" onClick={() => setVerification(null)}>Ulangi pendaftaran</button>
    </> : <>
      {register && <p className="muted">Khusus anggota dewasa. Daftarkan anak dan remaja melalui akun orang tua.</p>}
      <Form key={page} submit={submit} label={register ? 'Kirim kode verifikasi' : 'Masuk'}>
        {register ? <><Name /><Email /></> :
          <label>ID atau email<input name="id" required autoComplete="username" placeholder="ID anggota atau email" /></label>}
        <Password current={!register} />
      </Form>
      {state.googleClientId && <GoogleButton clientId={state.googleClientId} login={credential => enter('/google', { credential })} />}
      <p>{register ? 'Sudah punya akun?' : 'Belum punya akun?'}{' '}
        <button className="acct-link" onClick={() => go(register ? 'login' : 'daftar')}>{register ? 'Masuk' : 'Daftar'}</button>
      </p>
      {!register && state.demo && <aside className="acct-demo">
        <strong>Akun demo lokal</strong>
        <span>ID <b>anggota</b>, <b>admin</b>, atau <b>superadmin</b></span>
        <span>Kata sandi <b>Maosku123!</b></span>
      </aside>}
    </>}
  </section>
}

function Card({ user }) {
  const [qr, setQR] = useState('')
  useEffect(() => {
    let active = true
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(user.id, { width: 240, margin: 4 }))
      .then(url => { if (active) setQR(url) })
      .catch(() => { if (active) setQR(null) })
    return () => { active = false }
  }, [user.id])
  return <div className="acct-card">
    <div>
      <span><BookOpen size={22} /> maosku</span>
      <h2>{user.name}</h2>
      <p>{roles[user.role]} · {user.age}</p>
      <strong>ID {user.id}</strong>
    </div>
    {qr ? <img width="120" height="120" src={qr} alt="Kode QR anggota untuk dipindai di loket" />
      : <span role="status">{qr === null ? 'Tunjukkan ID di loket.' : 'Memuat QR…'}</span>}
  </div>
}

function Profile({ state: { user, children, googleOnly }, act, notify }) {
  const [dialog, setDialog] = useState('')
  async function submit(body) {
    const { id } = await act('/' + dialog, body)
    setDialog('')
    notify(dialog === 'child' ? 'Akun anak dibuat dengan ID ' + id : 'Kata sandi berhasil diubah.')
  }
  return <section className="acct-profile">
    <h1 className="page-title">Akun saya</h1>
    <div className="acct-columns">
      <div className="acct-block">
        <Card key={user.id} user={user} />
        <p className="muted">Tunjukkan kartu ini saat meminjam buku di loket.</p>
        {user.email && <p>{user.email}</p>}
        {!googleOnly && <button className="btn" onClick={() => setDialog('password')}><KeyRound size={18} /> Ubah kata sandi</button>}
      </div>
      {user.age === 'dewasa' && <section className="acct-block panel">
        <h2><Users size={22} /> Akun keluarga</h2>
        {children.length === 0 && <p className="muted">Tambahkan akun anak atau remaja agar mereka bisa masuk dengan ID dan kata sandi sendiri.</p>}
        {children.map(child => <div key={child.id} className="acct-child">
          <strong>{child.name}</strong> · {child.age}{!child.active && ' · Nonaktif'}
          <p className="muted">ID {child.id}</p>
        </div>)}
        <button className="btn primary" onClick={() => setDialog('child')}><UserPlus size={18} /> Tambah anak</button>
      </section>}
    </div>
    {dialog && <Modal title={dialog === 'child' ? 'Tambah akun anak' : 'Ubah kata sandi'} onClose={() => setDialog('')}>
      <Form submit={submit} label={dialog === 'child' ? 'Buat akun anak' : 'Simpan kata sandi'}>
        {dialog === 'child' ? <><Name /><Age /></> : <>
          <p className="muted">Sesi di perangkat lain akan berakhir.</p>
          <Password current name="currentPassword" label="Kata sandi sekarang" />
        </>}
        <Password label={dialog === 'child' ? 'Kata sandi anak' : 'Kata sandi baru'} />
      </Form>
    </Modal>}
  </section>
}

function UserEditor({ action, target, close, act, notify }) {
  const titles = { create: 'Tambah pengguna', update: 'Ubah pengguna', reset: 'Atur ulang kata sandi',
    status: target.active ? 'Nonaktifkan akun' : 'Aktifkan akun' }
  async function submit(body) {
    if (action === 'status') body.active = !target.active
    const { id } = await act('/users', { action, id: target.id, ...body })
    close()
    notify(action === 'create' ? 'Akun dibuat dengan ID ' + id : 'Perubahan disimpan.')
  }
  return <Modal title={titles[action]} onClose={close}>
    <Form submit={submit} danger={action === 'status' && target.active} label={action === 'update' ? 'Simpan perubahan' : titles[action]}>
      {target.id && <p className="muted">{target.name} · ID {target.id}</p>}
      {(action === 'create' || action === 'update') && <>
        <Name value={target.name} />
        {target.parentId ? <Age value={target.age} /> : <>
          <Email value={target.email || ''} required={action === 'create' || !!target.email} />
          <label>Peran<select name="role" defaultValue={target.role || 'anggota'}>
            {Object.entries(roles).map(([role, name]) => <option key={role} value={role}>{name}</option>)}
          </select></label>
        </>}
      </>}
      {action === 'status' && <p>{target.active ? 'Pengguna akan keluar dari semua perangkat dan tidak dapat masuk lagi hingga akunnya diaktifkan.' : 'Pengguna dapat masuk kembali.'}</p>}
      {action === 'reset' && <p>Pengguna akan keluar dari semua perangkat.</p>}
      {(action === 'create' || action === 'reset') && <Password label="Kata sandi baru" />}
    </Form>
  </Modal>
}

function UsersPage({ state, act, notify }) {
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState(null)
  if (state.user.role !== 'superadmin') return <p role="alert">Halaman ini khusus superadmin.</p>
  const users = state.users.filter(user =>
    [user.id, user.name, user.email].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  return <section className="acct-users">
    <header>
      <h1 className="page-title">Kelola pengguna</h1>
      <button className="btn primary" onClick={() => setEditor({ action: 'create', target: {} })}><UserPlus size={18} /> Tambah pengguna</button>
    </header>
    <label className="acct-search"><Search size={19} />
      <input type="search" aria-label="Cari pengguna" placeholder="Cari nama, email, atau ID" value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <div className="panel">
      {!users.length && <p className="muted">Pengguna tidak ditemukan.</p>}
      {users.map(target => <article key={target.id}>
        <div>
          <strong>{target.name}</strong> · {roles[target.role]} · {target.active ? 'Aktif' : 'Nonaktif'}
          <p className="muted">{target.id}{target.email && ' · ' + target.email}</p>
        </div>
        <div className="acct-actions">
          <button className="btn" onClick={() => setEditor({ action: 'update', target })}><Pencil size={16} /> Ubah</button>
          <button className="btn" onClick={() => setEditor({ action: 'reset', target })}>Atur ulang sandi</button>
          <button className="btn" onClick={() => setEditor({ action: 'status', target })}>{target.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
        </div>
      </article>)}
    </div>
    {editor && <UserEditor {...editor} close={() => setEditor(null)} act={act} notify={notify} />}
  </section>
}

export default function Account(props) {
  const { page, state } = props
  if (page === 'login' || page === 'daftar' || !state.user) return <SignIn key={page} {...props} />
  return page === 'pengguna' ? <UsersPage {...props} /> : <Profile {...props} />
}
