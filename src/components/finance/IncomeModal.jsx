import { useState } from 'react'
import Modal, { Field, ModalFooter, Segmented, fieldCls } from './Modal.jsx'
import { CURRENCIES, centsToInput, formatMoney, isValidCurrency, parseAmount } from '../../lib/finance.js'

// Ingreso fijo + moneda. El ingreso se GUARDA como mensual; si el usuario lo escribe
// por quincena, se multiplica por 2. La quincena siempre es la mitad del mensual.
export default function IncomeModal({ incomeMonthly, currency, defaultUnit, onSave, onClose }) {
  const [unit, setUnit] = useState(defaultUnit === 'biweekly' ? 'biweekly' : 'monthly')
  const [amount, setAmount] = useState(centsToInput(unit === 'biweekly' ? Math.floor(incomeMonthly / 2) : incomeMonthly))
  const [cur, setCur] = useState(currency)
  const [errors, setErrors] = useState({})

  const parsed = amount.trim() === '' ? 0 : parseAmount(amount)
  const monthly = parsed == null ? null : unit === 'biweekly' ? parsed * 2 : parsed
  const code = cur.trim().toUpperCase()
  const preview = isValidCurrency(code) ? code : currency

  const changeUnit = (u) => {
    if (u === unit) return
    // Mantiene el mismo ingreso real al cambiar de unidad.
    if (monthly != null) setAmount(centsToInput(u === 'biweekly' ? Math.floor(monthly / 2) : monthly))
    setUnit(u)
  }

  const submit = (e) => {
    e.preventDefault()
    const errs = {}
    if (monthly == null) errs.amount = 'Escribe un monto válido (ej. 15000 o 15000.50), o déjalo vacío para 0.'
    if (!isValidCurrency(code)) errs.currency = 'Usa un código de moneda ISO de 3 letras (ej. MXN, USD, EUR).'
    setErrors(errs)
    if (Object.keys(errs).length) return
    onSave({ incomeMonthly: monthly, currency: code })
    onClose()
  }

  return (
    <Modal title="Ingreso fijo y moneda" onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <div className="space-y-2">
        <span className="text-xs muted" id="income-unit">Lo escribo como</span>
        <Segmented label="Unidad del ingreso" options={[['monthly', 'Mensual'], ['biweekly', 'Por quincena']]} value={unit} onChange={changeUnit} />
      </div>

      <Field label={unit === 'monthly' ? 'Ingreso fijo mensual' : 'Ingreso fijo por quincena'} error={errors.amount}>
        <input autoFocus inputMode="decimal" className={`${fieldCls} text-base tabular-nums`} value={amount} placeholder="0.00"
          aria-invalid={!!errors.amount} onChange={(e) => { setAmount(e.target.value); setErrors((x) => ({ ...x, amount: '' })) }} />
      </Field>

      {monthly != null && (
        <p className="rounded-lg bg-stone-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">
          Se guarda como <strong className="font-medium text-stone-700 dark:text-stone-200">{formatMoney(monthly, preview)} al mes</strong>.
          En vista quincenal cada quincena recibe la mitad (≈ {formatMoney(Math.floor(monthly / 2), preview)}). Aplica a todos los periodos.
        </p>
      )}

      <Field label="Moneda" error={errors.currency} hint="Solo cambia el formato; no se convierte ningún monto.">
        <input className={`${fieldCls} uppercase`} list="atomdip-currencies" value={cur} maxLength={3} autoComplete="off"
          aria-invalid={!!errors.currency} onChange={(e) => { setCur(e.target.value); setErrors((x) => ({ ...x, currency: '' })) }} />
        <datalist id="atomdip-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
    </Modal>
  )
}
