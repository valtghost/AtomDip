import { useState } from 'react'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import Select from '../Select.jsx'
import { CURRENCIES, formatMoney, isValidCurrency } from '../../lib/finance.js'
import { tr } from '../../lib/i18n.js'

// Moneda principal. Nunca convierte lo guardado (ver currencyChange en lib/fx.js).
export default function CurrencyModal({ currency, onSave, onClose }) {
  const listed = CURRENCIES.includes(currency)
  const [cur, setCur] = useState(currency)
  const [other, setOther] = useState(!listed) // un código que no está en la lista se escribe
  const [error, setError] = useState('')
  const [ask, setAsk] = useState(false) // ya hay montos: solo se puede corregir la etiqueta
  const [relabel, setRelabel] = useState(false)
  const code = cur.trim().toUpperCase()

  const change = (c) => { setCur(c); setError(''); setAsk(false); setRelabel(false) }
  const hint = isValidCurrency(code) ? tr('Tus totales se muestran en ella. No se convierte ningún monto. Ej. {formatMoney}', { formatMoney: formatMoney(150000, code) }) : tr('Tus totales se muestran en ella. No se convierte ningún monto.')

  const submit = (e) => {
    e.preventDefault()
    if (!isValidCurrency(code)) { setError(tr('Usa un código de moneda ISO de 3 letras (ej. MXN, USD, PEN).')); return }
    const r = onSave(code, { relabel })
    if (r.ok) return onClose()
    setAsk(r.need === 'relabel')
    setError(r.error)
  }

  return (
    <Modal title={tr('Moneda')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <Field label={tr('Moneda principal')} error={other ? '' : error} hint={other ? '' : hint}>
        <Select autoFocus={!other} value={other ? 'other' : cur} invalid={!other && !!error} onChange={(c) => { setOther(c === 'other'); change(c === 'other' ? '' : c) }} options={[...CURRENCIES.map((c) => [c, c]), ['other', tr('Otra…')]]} />
      </Field>
      {other && (
        <Field label={tr('Código (3 letras)')} error={error} hint={hint}>
          <input autoFocus className={`${fieldCls} uppercase`} value={cur} maxLength={3} autoComplete="off" aria-invalid={!!error} onChange={(e) => change(e.target.value)} />
        </Field>
      )}
      {ask && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="check mt-0.5" checked={relabel} onChange={(e) => setRelabel(e.target.checked)} />{tr('Mis montos ya estaban en {code}: corregir solo la moneda, sin convertir.', { code })}</label>
      )}
    </Modal>
  )
}
