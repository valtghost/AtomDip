import { useState } from 'react'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import { CURRENCIES, formatMoney, isValidCurrency } from '../../lib/finance.js'

// Moneda de Finanzas: solo cambia el formato de los montos, no convierte nada.
export default function CurrencyModal({ currency, onSave, onClose }) {
  const [cur, setCur] = useState(currency)
  const [error, setError] = useState('')
  const code = cur.trim().toUpperCase()

  const submit = (e) => {
    e.preventDefault()
    if (!isValidCurrency(code)) { setError('Usa un código de moneda ISO de 3 letras (ej. MXN, USD, PEN).'); return }
    onSave(code)
    onClose()
  }

  return (
    <Modal title="Moneda" onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <Field label="Código de moneda" error={error} hint={`Solo cambia el formato; no se convierte ningún monto.${isValidCurrency(code) ? ` Ej. ${formatMoney(150000, code)}` : ''}`}>
        <input autoFocus className={`${fieldCls} uppercase`} list="atomdip-currencies" value={cur} maxLength={3} autoComplete="off"
          aria-invalid={!!error} onChange={(e) => { setCur(e.target.value); setError('') }} />
        <datalist id="atomdip-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
    </Modal>
  )
}
