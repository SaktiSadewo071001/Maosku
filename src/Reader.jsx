import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, Minus, Plus, Square, Trash2, Volume2, WifiOff } from 'lucide-react'
import { getDownload, readBook, removeDownload, saveDownload } from './downloads.js'

function Speech({ text, notify }) {
  const [speaking, setSpeaking] = useState(false)
  const session = useRef(0)
  const engine = window.speechSynthesis
  useEffect(() => () => {
    session.current++
    engine?.cancel()
  }, [text, engine])
  if (!engine || !window.SpeechSynthesisUtterance) {
    return <span className="muted">Baca nyaring tidak tersedia di peramban ini.</span>
  }
  function toggle() {
    const current = ++session.current
    engine.cancel()
    if (speaking) return setSpeaking(false)
    const voices = engine.getVoices()
    const voice = voices.find(item => /^id([_-]|$)/i.test(item.lang))
    if (voices.length && !voice) return notify('Suara bahasa Indonesia belum tersedia di perangkat ini.')
    // Short utterances avoid engine timeouts on longer texts.
    const parts = text.match(/[\s\S]{1,190}(?:\s+|$)|[\s\S]{1,190}/gu) || []
    let index = 0
    function next() {
      if (current !== session.current) return
      if (index >= parts.length) return setSpeaking(false)
      const part = new SpeechSynthesisUtterance(parts[index++])
      part.lang = 'id-ID'
      if (voice) part.voice = voice
      part.onend = next
      part.onerror = () => {
        if (current !== session.current) return
        setSpeaking(false)
        notify('Bacaan belum dapat disuarakan di perangkat ini.')
      }
      engine.speak(part)
    }
    setSpeaking(true)
    next()
  }
  return <button className="btn" onClick={toggle} aria-pressed={speaking}>
    {speaking ? <><Square size={17} />Hentikan</> : <><Volume2 size={18} />Baca nyaring</>}
  </button>
}

export default function Reader({ id, state, notify, go, when }) {
  const [size, setSize] = useState(115)
  const [book, setBook] = useState(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [offline, setOffline] = useState(() => state.offline || !navigator.onLine)
  const [retry, setRetry] = useState(0)
  const active = state.loans.find(loan => loan.id === id && loan.status === 'active' && !loan.copyId)
  const dueAt = active?.dueAt

  useEffect(() => {
    let controller
    let ended = false
    function close() {
      ended = true
      controller?.abort()
      removeDownload(id)
      setBook(null)
      setError('Masa pinjam telah berakhir. Silakan pinjam lagi untuk melanjutkan.')
    }
    async function validate() {
      if (ended) return
      if (!dueAt || Date.now() >= dueAt) return close()
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      const disconnected = !navigator.onLine || Boolean(state.offline)
      setOffline(disconnected)
      try {
        const data = await readBook(id, disconnected, signal)
        if (signal.aborted) return
        if (data.dueAt <= Date.now()) return close()
        setBook(data)
        setSaved(Boolean(getDownload(id)))
        setError('')
      } catch (err) {
        if (signal.aborted) return
        setBook(null)
        setError(err instanceof TypeError ? 'Tidak dapat menghubungi perpustakaan.' : err.message)
      }
    }
    validate()
    if (ended) return
    const expiry = setTimeout(close, dueAt - Date.now())
    const interval = setInterval(validate, 60_000)
    const events = ['online', 'offline', 'focus', 'pageshow', 'storage']
    for (const event of events) window.addEventListener(event, validate)
    return () => {
      ended = true
      controller?.abort()
      clearTimeout(expiry)
      clearInterval(interval)
      for (const event of events) window.removeEventListener(event, validate)
    }
  }, [id, dueAt, state.offline, retry])

  function toggleDownload() {
    try {
      if (saved) removeDownload(id)
      else saveDownload(book)
      notify(saved ? 'Unduhan dihapus dari perangkat ini.' : 'Buku siap dibaca luring.')
      setSaved(!saved)
      if (saved && offline) go('rak')
    } catch (err) {
      notify(err.message)
    }
  }

  return <div className="shelf shelf-reader">
    <button className="btn" onClick={() => go('rak')}><ArrowLeft size={18} />Rak saya</button>
    {error ? <section className="panel shelf-empty">
      <h1 className="page-title">Bacaan tidak tersedia</h1>
      <p role="alert">{error}</p>
      <button className="btn" onClick={() => setRetry(retry + 1)}>Coba lagi</button>
    </section> : !book ? <p role="status">Membuka bacaan…</p> :
      <article className="panel shelf-page">
        <header>
          <h1 className="page-title">{book.title}</h1>
          <p>{book.author}</p>
          <p className="muted">{offline && <><WifiOff size={17} />Luring · </>}Akses hingga {when(book.dueAt)}</p>
        </header>
        <div className="shelf-tools">
          <div className="shelf-size">
            <button className="icon-btn" aria-label="Perkecil huruf" disabled={size <= 85} onClick={() => setSize(size - 15)}>
              <Minus size={17} />
            </button>
            <output aria-label="Ukuran huruf">{size}%</output>
            <button className="icon-btn" aria-label="Perbesar huruf" disabled={size >= 220} onClick={() => setSize(size + 15)}>
              <Plus size={17} />
            </button>
          </div>
          <Speech text={book.content} notify={notify} />
          {book.downloadable && <button className="btn" onClick={toggleDownload}>
            {saved ? <><Trash2 size={17} />Hapus unduhan</> : <><Download size={17} />Unduh untuk luring</>}
          </button>}
        </div>
        {book.downloadable && !saved && <p className="muted shelf-note">
          Unduh hanya di perangkat pribadi. Salinan akan dihapus saat keluar, dikembalikan, atau masa pinjam berakhir.
        </p>}
        <div className="shelf-text" style={{ fontSize: size / 100 + 'rem' }}>{book.content}</div>
        <footer className="muted">Sumber {book.source} · {book.license}</footer>
      </article>}
  </div>
}
