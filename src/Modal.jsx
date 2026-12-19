import React, {useEffect,useRef,useId} from 'react'
import {X} from 'lucide-react'
import {createPortal} from 'react-dom'

export function Modal({title, onClose, children, wide=false}) {
  const ref=useRef(null)
  const label=useId()
  useEffect(()=>{
    const dialog=ref.current
    const previous=document.activeElement
    dialog.showModal()
    return ()=>{dialog.close(); previous?.focus?.({preventScroll:true})}
  },[])
  return createPortal(<dialog ref={ref} aria-labelledby={label} className={'modal'+(wide?' wide':'')}
    onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===ref.current)onClose()}}>
    <div className="modal-body">
      <header className="modal-header"><h2 id={label}>{title}</h2>
      <button className="icon-btn" aria-label="Tutup" onClick={onClose}><X size={22}/></button></header>
      {children}
    </div>
  </dialog>, document.body)
}
