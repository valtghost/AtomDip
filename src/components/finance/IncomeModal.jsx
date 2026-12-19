import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import Modal, { Field, ModalFooter, Segmented, Switch, fieldCls } from './Modal.jsx'
import { CURRENCIES, DATE_RE, centsToInput, formatMoney, isValidCurrency, parseAmount } from '../../lib/finance.js'
import { daysLabel, effectiveDay, isDay, splitAmount } from '../../lib/recurrence.js'
import { fmtShort, fromKey, toKey } from '../../lib/dates.js'

// Ingreso fijo + moneda + días de pago (programación automática opcional).
// El ingreso se GUARDA como mensual; si el usuario lo escribe por quincena, se multiplica por 2.
export default function IncomeModal({ incomeMonthly, currency, defaultUnit, schedule, today, onSave, onDelete, onClose }) {
  const [unit, setUnit] = useState(defaultUnit === 'biweekly' ? 'biweekly' : 'monthly')
  const [amount, setAmount] = useState(centsToInput(unit === 'biweekly' ? Math.floor(incomeMonthly / 2) : incomeMonthly))
  const [cur, setCur] = useState(currency)
  const [scheduled, setScheduled] = useState(!!schedule)
  const [pays, setPays] = useState(schedule ? schedule.days.length : unit === 'biweekly' ? 2 : 1)
  const [day1, setDay1] = useState(String(schedule?.days[0] ?? (unit === 'biweekly' ? 5 : 1)))
  const [day2, setDay2] = useState(String(schedule?.days[1] ?? 20))
  const [startDate, setStartDate] = useState(schedule?.startDate || today)
  const [errors, setErrors] = useState({})

  const parsed = amount.trim() === '' ? 0 : parseAmount(amount)
  const monthly = parsed == null ? null : unit === 'biweekly' ? parsed * 2 : parsed
  const code = cur.trim().toUpperCase()
  const preview = isValidCurrency(code) ? code : currency
  const money = (c) => formatMoney(c, preview)

  const toDay = (v) => (/^\d{1,2}$/.test(v.trim()) ? Number(v) : NaN)
  const rawDays = (pays === 2 ? [day1, day2] : [day1]).map(toDay)
  const daysOk = rawDays.every(isDay) && new Set(rawDays).size === rawDays.length
  const days = daysOk ? [...rawDays].sort((a, b) => a - b) : []
  const parts = daysOk && monthly ? splitAmount(monthly, days.length) : []

  // Pagos de este mes que caen antes de la fecha de inicio: no se registran (salvo inicio anterior).
  const t = fromKey(today)
  const skipped = daysOk && DATE_RE.test(startDate) && (!schedule || startDate !== schedule.startDate)
    ? days.map((d) => toKey(new Date(t.getFullYear(), t.getMonth(), effectiveDay(d, t.getFullYear(), t.getMonth()))))
      .filter((k) => k < startDate && k <= today)
    : []

  const clear = (k) => setErrors((x) => ({ ...x, [k]: '' }))

  const changeUnit = (u) => {
    if (u === unit) return
    // Mantiene el mismo ingreso real al cambiar de unidad.
    if (monthly != null) setAmount(centsToInput(u === 'biweekly' ? Math.floor(monthly / 2) : monthly))
    setUnit(u)
  }

  const submit = (e) => {
    e.preventDefault()
    const errs = {}
    if (monthly == null) errs.amount = 'Escribe un monto válido (ej. 1500 o 1500.50), o déjalo vacío para 0.'
    else if (scheduled && monthly <= 0) errs.amount = 'Para programar los abonos, el ingreso debe ser mayor a 0.'
    if (!isValidCurrency(code)) errs.currency = 'Usa un código de moneda ISO de 3 letras (ej. MXN, USD, PEN).'
    if (scheduled) {
      if (!rawDays.every(isDay)) errs.days = 'Cada día de pago debe ser un número del 1 al 31.'
      else if (!daysOk) errs.days = 'Los dos días de pago deben ser distintos.'
      if (!DATE_RE.test(startDate)) errs.startDate = 'Elige una fecha de inicio válida.'
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    onSave({ incomeMonthly: monthly, currency: code, schedule: scheduled ? { days, startDate } : null })
    onClose()
  }

  const askDelete = () => {
    if (!window.confirm('¿Eliminar el ingreso fijo? Se detienen los abonos automáticos. Los pagos ya registrados se quedan en el historial.')) return
    onDelete()
    onClose()
  }

  return (
    <Modal
      title="Ingreso fijo y moneda"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={(incomeMonthly > 0 || schedule) && (
            <button type="button" onClick={askDelete} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-rose-500 hover:bg-rose-500/10">
              <Trash2 size={15} />Eliminar
            </button>
          )}
        />
      }
    >
      <div className="space-y-2">
        <span className="text-xs muted">Lo escribo como</span>
        <Segmented label="Unidad del ingreso" options={[['monthly', 'Mensual'], ['biweekly', 'Por quincena']]} value={unit} onChange={changeUnit} />
      </div>

      <Field label={unit === 'monthly' ? 'Ingreso fijo mensual' : 'Ingreso fijo por quincena'} error={errors.amount}>
        <input autoFocus inputMode="decimal" className={`${fieldCls} text-base tabular-nums`} value={amount} placeholder="0.00"
          aria-invalid={!!errors.amount} onChange={(e) => { setAmount(e.target.value); clear('amount') }} />
      </Field>

      <div className="space-y-4 rounded-xl border border-stone-200 p-4 dark:border-ink-700">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Días de pago</p>
            <p className="text-xs muted">Suma el ingreso a tu disponible automáticamente el día que cobras.</p>
          </div>
          <Switch checked={scheduled} onChange={(v) => { setScheduled(v); setErrors({}) }} label="Programar abonos automáticos" />
        </div>

        {scheduled && (
          <>
            <Segmented label="Pagos al mes" options={[[1, 'Un pago al mes'], [2, 'Dos pagos al mes']]} value={pays} onChange={(v) => { setPays(v); clear('days') }} />
            <div className={`grid gap-3 ${pays === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <Field label={pays === 2 ? 'Primer pago (día)' : 'Día de pago'}>
                <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day1}
                  aria-invalid={!!errors.days} onChange={(e) => { setDay1(e.target.value); clear('days') }} />
              </Field>
              {pays === 2 && (
                <Field label="Segundo pago (día)">
                  <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day2}
                    aria-invalid={!!errors.days} onChange={(e) => { setDay2(e.target.value); clear('days') }} />
                </Field>
              )}
            </div>
            {errors.days && <p className="text-xs text-rose-500" role="alert">{errors.days}</p>}

            <Field label="Empieza el" error={errors.startDate} hint={schedule ? 'Cambios de monto o días solo afectan a los próximos abonos.' : 'Desde esta fecha (inclusive) se registran los abonos.'}>
              <input type="date" className={fieldCls} value={startDate} aria-invalid={!!errors.startDate} onChange={(e) => { setStartDate(e.target.value); clear('startDate') }} />
            </Field>
          </>
        )}
      </div>

      {monthly != null && (
        <p className="rounded-lg bg-stone-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800" aria-live="polite">
          Se guarda como <strong className="font-medium text-stone-700 dark:text-stone-200">{money(monthly)} al mes</strong>.{' '}
          {scheduled && daysOk && monthly > 0 ? (
            <>
              Se abonará {days.map((d, i) => `${money(parts[i])} el día ${d}`).join(' y ')} de cada mes
              {DATE_RE.test(startDate) && `, desde el ${fmtShort(fromKey(startDate))}`}.
              {days.some((d) => d > 28) && ' Si el día no existe en el mes, se abona el último día.'}
              {skipped.length > 0 && ` El abono del ${daysLabel(skipped.map((k) => fromKey(k).getDate()))} de este mes queda antes del inicio y no se registrará; si ya lo cobraste, elige una fecha de inicio anterior.`}
            </>
          ) : (
            <>Sin días de pago, en vista quincenal cada quincena recibe la mitad (≈ {money(Math.floor(monthly / 2))}) y aplica a todos los periodos.</>
          )}
        </p>
      )}

      <Field label="Moneda" error={errors.currency} hint="Solo cambia el formato; no se convierte ningún monto.">
        <input className={`${fieldCls} uppercase`} list="atomdip-currencies" value={cur} maxLength={3} autoComplete="off"
          aria-invalid={!!errors.currency} onChange={(e) => { setCur(e.target.value); clear('currency') }} />
        <datalist id="atomdip-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
    </Modal>
  )
}
