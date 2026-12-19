import React, { createContext, useContext, useState } from 'react'
import { Pencil } from 'lucide-react'

export const OpsContext = createContext(null)
export const useOps = () => useContext(OpsContext)

export function Field({ label, name, type = 'text', value, options, optional = false, ...props }) {
  const input = { name, defaultValue: value ?? '', required: !optional, ...props }
  return <label className="ops-field">
    <span>{label}</span>
    {options ? <select {...input}>
      {options.map(item => {
        const [key, title] = Array.isArray(item) ? item : [item, item]
        return <option key={key} value={key}>{title}</option>
      })}
    </select> : type === 'textarea' ? <textarea rows={4} {...input} /> : <input type={type} {...input} />}
  </label>
}

export function ActionForm({ path, fields, done, message, submit, children, reset = false }) {
  const { act, notify } = useOps()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function send(event) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setError('')
    setPending(true)
    try {
      const body = fields ? await fields(values) : values
      const response = await act('/ops/' + path, body)
      if (reset) form.reset()
      done?.(response)
      if (message) notify(typeof message === 'function' ? message(response) : message)
    } catch (e) {
      setError(e.message)
    } finally {
      setPending(false)
    }
  }
  return <form className="ops-form" onSubmit={send}>
    {children}
    {error && <div role="alert" className="ops-error">{error}</div>}
    <button type="submit" className="btn primary" disabled={pending}>{pending ? 'Memproses…' : submit}</button>
  </form>
}

export function Empty({ children }) {
  return <div className="panel ops-empty">{children}</div>
}

export function EditButton({ label, open }) {
  return <button type="button" className="btn" aria-label={label} onClick={open}><Pencil size={16} aria-hidden="true" /> Ubah</button>
}
