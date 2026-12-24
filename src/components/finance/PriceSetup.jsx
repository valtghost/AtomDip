import { useState } from 'react'
import { fieldCls } from './Modal.jsx'
import { PRICE_NOTICE } from '../../lib/prices.js'

const plain = 'rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700'

// La única aceptación de las consultas en línea: aquí o en el formulario, vale para las dos. Hasta entonces no sale nada.
export function PriceConsent({ prices }) {
  if (prices.on === false) {
    return <p className="text-xs muted">Precios en línea apagados. <button type="button" className="min-h-9 text-accent hover:underline" onClick={() => prices.setOn(true)}>Activar</button></p>
  }
  if (prices.on) return null
  return (
    <div role="group" aria-label="Precios en línea" className="card space-y-3 px-4 py-3 text-sm">
      <p>{PRICE_NOTICE}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg btn-primary px-3 py-2 text-sm font-medium" onClick={() => prices.setOn(true)}>Activar precios en línea</button>
        <button type="button" className={plain} onClick={() => prices.setOn(false)}>Seguir a mano</button>
      </div>
    </div>
  )
}

// Clave gratuita de Twelve Data: solo en este navegador. No es un <form>: puede ir dentro del de la inversión.
export function StockKey({ prices }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const save = () => {
    if (!text.trim()) return setError('Pega tu clave.')
    if (!prices.setKey(text)) return setError('Esa clave no es válida: solo lleva letras y números.')
    setText('')
    setError('')
  }
  if (prices.hasKey) {
    return <p className="text-xs muted">Clave de Twelve Data guardada en este navegador. <button type="button" className="min-h-9 text-danger hover:underline" onClick={() => prices.setKey('')}>Borrar clave</button></p>
  }
  return (
    <div role="group" aria-label="Clave para acciones y ETF" className="space-y-2 rounded-lg bg-slate-100 px-3 py-3 text-xs dark:bg-ink-800">
      <p>Ningún servicio fiable da precios de acciones sin clave. Con una gratuita de <a className="text-accent hover:underline" href="https://twelvedata.com/pricing" target="_blank" rel="noopener noreferrer">Twelve Data</a> (uso personal, bolsa de EE. UU.) se calculan solos. Sin ella, escribe el precio.</p>
      <div className="flex gap-2">
        <input type="password" autoComplete="off" spellCheck={false} className={`${fieldCls} min-w-0 flex-1 font-mono`} aria-label="Clave de Twelve Data" aria-invalid={!!error} placeholder="Tu clave" value={text}
          onChange={(e) => { setText(e.target.value); setError('') }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} />
        <button type="button" className="shrink-0 rounded-lg btn-primary px-3 py-2 text-sm font-medium" onClick={save}>Guardar clave</button>
      </div>
      {error && <p className="text-danger" role="alert">{error}</p>}
      <p className="muted">Se guarda solo en este navegador y se envía solo a Twelve Data: no va en tu cuenta ni en los respaldos. No la guardes en un equipo compartido.</p>
    </div>
  )
}
