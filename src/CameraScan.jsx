import React, { useRef, useState } from 'react'
import { Camera, Images } from 'lucide-react'

// Leave capture to the device picker. Only the decoded text has a form name.
export default function CameraScan({ label, subject, name, value, defaultValue = '', onValue, ...inputProps }) {
  const [manual, setManual] = useState(defaultValue)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const camera = useRef(null)
  const gallery = useRef(null)
  const request = useRef(0)
  const update = onValue || setManual
  const busy = status === 'reading'

  function edit(event) {
    request.current++
    update(event.target.value)
    setStatus('')
    setError('')
  }

  async function read(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const current = ++request.current
    update('')
    setError('')
    setStatus('reading')
    try {
      const { readPhoto } = await import('./readPhoto.js')
      const result = await readPhoto(file)
      if (current !== request.current || !camera.current) return
      if (result.error) {
        setError(result.error)
        setStatus('')
      } else {
        update(result.text)
        setStatus('done')
      }
    } catch {
      if (current !== request.current || !camera.current) return
      setStatus('')
      setError('Foto tidak dapat diproses. Coba foto JPG atau PNG, atau ketik kodenya.')
    }
  }

  return <div className="photo-scan">
    <label>{label}
      <input {...inputProps} required autoComplete="off" name={name} value={value ?? manual} onChange={edit}/>
    </label>
    <div hidden>
      <input type="file" ref={camera} accept="image/*" capture="environment" onChange={read}/>
      <input type="file" ref={gallery} accept="image/*" onChange={read}/>
    </div>
    <div className="photo-buttons">
      <button type="button" className="btn" disabled={busy} onClick={()=>camera.current.click()}>
        <Camera size={18}/>Foto {subject}
      </button>
      <button type="button" className="btn" disabled={busy} aria-label={'Pilih foto '+subject}
        onClick={()=>gallery.current.click()}><Images size={18}/>Pilih foto</button>
    </div>
    {status && <small role="status">{busy ? 'Membaca foto…' : 'Kode terbaca. Periksa sebelum melanjutkan.'}</small>}
    {error && <small role="alert">{error}</small>}
  </div>
}
