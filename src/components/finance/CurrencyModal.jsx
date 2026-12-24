import { useState } from 'react'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import { CURRENCIES, formatMoney, isValidCurrency } from '../../lib/finance.js'

// Moneda principal. Nunca convierte lo guardado (ver currencyChange en lib/fx.js).
export default function CurrencyModal({ currency, onSave, onClose }) {
  const [cur, setCur] = useState(currency)
  const [error, setError] = useState('')
  const [ask, setAsk] = useState(false) // ya hay montos: solo se puede corregir la etiqueta
  const [relabel, setRelabel] = useState(false)
  const code = cur.trim().toUpperCase()

  const submit = (e) => {
    e.preventDefault()
    if (!isValidCurrency(code)) { setError('Usa un código de moneda ISO de 3 letras (ej. MXN, USD, PEN).'); return }
    const r = onSave(code, { relabel })
    if (r.ok) return onClose()
    setAsk(r.need === 'relabel')
    setError(r.error)
  }

  return (
    <Modal title="Moneda" onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <Field label="Código de moneda" error={error} hint={`Tus totales se muestran en ella. No se convierte ningún monto.${isValidCurrency(code) ? ` Ej. ${formatMoney(150000, code)}` : ''}`}>
        <input autoFocus className={`${fieldCls} uppercase`} list="atomdip-currencies" value={cur} maxLength={3} autoComplete="off"
          aria-invalid={!!error} onChange={(e) => { setCur(e.target.value); setError(''); setAsk(false); setRelabel(false) }} />
        <datalist id="atomdip-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      {ask && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 accent-accent" checked={relabel} onChange={(e) => setRelabel(e.target.checked)} />
          Mis montos ya estaban en {code}: corregir solo la moneda, sin convertir.
        </label>
      )}
    </Modal>
  )
}
