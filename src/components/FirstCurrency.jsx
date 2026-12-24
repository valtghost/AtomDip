import { useState } from 'react'
import { Field, fieldCls, selectCls } from './finance/Modal.jsx'
import { linkBtn, primaryBtn } from './cloud/status.js'
import { isValidCurrency } from '../lib/finance.js'

const OPTIONS = [['PEN', 'Sol peruano (PEN, S/)'], ['USD', 'Dólar (USD, $)'], ['EUR', 'Euro (EUR, €)'], ['MXN', 'Peso mexicano (MXN, $)']]

// Primera configuración: la moneda principal. No es un modal para no tapar la app ni frenar la sincronización.
// onSave: fin.setCurrency · onLater: oculta hasta la próxima vez que se abra la app (Finanzas la seguirá pidiendo).
export default function FirstCurrency({ onSave, onLater }) {
  const [choice, setChoice] = useState('PEN')
  const [other, setOther] = useState('')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const code = (choice === 'other' ? other : choice).trim().toUpperCase()
    if (!isValidCurrency(code)) return setError('Usa un código de moneda de 3 letras (ej. COP, CLP).')
    const r = onSave(code)
    if (!r.ok) setError(r.error)
  }
  return (
    <form onSubmit={submit} noValidate aria-labelledby="first-currency" className="card mb-6 space-y-3 px-4 py-4">
      <h2 id="first-currency" className="section-title">Elige tu moneda principal</h2>
      <p className="text-sm muted">Tus totales y tu presupuesto se calculan en ella. Después podrás registrar operaciones en otras con su tipo de cambio.</p>
      <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
        <Field label="Moneda principal">
          <select className={selectCls} value={choice} onChange={(e) => { setChoice(e.target.value); setError('') }}>
            {OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="other">Otra…</option>
          </select>
        </Field>
        {choice === 'other' && (
          <Field label="Código (3 letras)">
            <input className={`${fieldCls} uppercase`} maxLength={3} autoComplete="off" value={other} onChange={(e) => { setOther(e.target.value); setError('') }} />
          </Field>
        )}
      </div>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className={primaryBtn}>Usar esta moneda</button>
        <button type="button" className={`${linkBtn} min-h-9`} onClick={onLater}>Ahora no</button>
      </div>
    </form>
  )
}
