import { useState } from 'react'
import { ChevronDown, Copy, Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, Switch, fieldCls } from './Modal.jsx'
import { DATE_RE, formatMoney } from '../../lib/finance.js'
import { MoneyFields, moneyLabel, useMoneyInput } from './MoneyFields.jsx'
import { effectiveDay, isDay, occurrencesBetween } from '../../lib/recurrence.js'
import { fmtShort, fromKey, toKey } from '../../lib/dates.js'
import { tr } from '../../lib/i18n.js'
import { trx } from '../trx.js'

// Crear / editar un ingreso fijo: un nombre, un monto y un día del mes. Si alguien cobra dos veces
// al mes, crea dos ingresos (o usa "Duplicar"). La fecha de inicio queda en "Opciones avanzadas".
// `draft` (opcional) rellena un ingreso NUEVO, p. ej. al duplicar otro.
export default function FixedIncomeModal({ rule, draft, finance, today, onSave, onDelete, onDuplicate, onClose }) {
  const base = rule || draft
  const [name, setName] = useState(base?.name || '')
  const amount = useMoneyInput(base, finance, rule)
  const currency = finance.currency
  const [day, setDay] = useState(base ? String(base.day) : '')
  const [startDate, setStartDate] = useState(rule?.startDate || today)
  const [active, setActive] = useState(rule ? rule.active : true)
  const [advanced, setAdvanced] = useState(false)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))

  const money = (c) => formatMoney(c, currency)
  const cents = amount.baseCents
  const dayNum = /^\d{1,2}$/.test(day.trim()) ? Number(day) : NaN
  const validStart = DATE_RE.test(startDate)

  // El abono de este mes ya pasó y queda antes del inicio: no se registrará (salvo inicio anterior).
  const t = fromKey(today)
  const thisMonth = isDay(dayNum) ? toKey(new Date(t.getFullYear(), t.getMonth(), effectiveDay(dayNum, t.getFullYear(), t.getMonth()))) : ''
  const skipped = thisMonth && validStart && (!rule || startDate !== rule.startDate) && thisMonth < startDate && thisMonth <= today
  // Primer abono desde la fecha de inicio (si ya pasó, se registra al guardar).
  const first = !rule && active && cents > 0 && isDay(dayNum) && validStart
    ? occurrencesBetween([dayNum], [cents], startDate, toKey(new Date(fromKey(startDate).getFullYear(), fromKey(startDate).getMonth() + 2, 0)))[0]
    : null

  const submit = (e) => {
    e.preventDefault()
    const errs = amount.errors(tr('1500 o 1500.50'))
    if (!name.trim()) errs.name = tr('Ponle un nombre (ej. Sueldo o Depa 2B – Carlos).')
    if (!isDay(dayNum)) errs.day = tr('Escribe un día del 1 al 31.')
    if (!validStart) { errs.startDate = tr('Elige una fecha de inicio válida.'); setAdvanced(true) }
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({ ...(rule ? { id: rule.id } : {}), name: name.trim(), ...amount.payload(), day: dayNum, startDate, active })
    if (!r.ok) return setErrors({ form: r.error })
    onClose()
  }

  return (
    <Modal
      title={rule ? tr('Editar ingreso fijo') : tr('Nuevo ingreso fijo')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={rule && (
            <div className="flex items-center gap-1">
              <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(rule.id); onClose() }} label={tr('Eliminar {name}', { name: rule.name })}
                hint={tr('Mantén pulsado para eliminar (los abonos ya registrados se quedan)')}
                confirmText={tr('¿Eliminar el ingreso fijo "{name}"? Dejará de abonarse; los abonos ya registrados se quedan en el historial.', { name: rule.name })}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
                <Trash2 size={15} />{tr('Eliminar')}</HoldToDeleteButton>
              <button type="button" onClick={() => onDuplicate(rule)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" title={tr('Crear otro ingreso con los mismos datos')}>
                <Copy size={15} />{tr('Duplicar')}</button>
            </div>
          )}
        />
      }
    >
      <Field label={tr('Nombre')} error={errors.name}>
        <input autoFocus className={fieldCls} value={name} maxLength={60} placeholder={tr('Ej. Sueldo, Depa 2B – Carlos')} aria-invalid={!!errors.name}
          onChange={(e) => { setName(e.target.value); clear('name') }} />
      </Field>

      <MoneyFields money={amount} finance={finance} errors={errors} clear={clear} />

      <div>
        <Field label={tr('Día del mes')} error={errors.day} hint={dayNum > 28 && dayNum <= 31 ? tr('En meses más cortos, el último día.') : undefined}>
          <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day} placeholder="1–31" aria-invalid={!!errors.day}
            onChange={(e) => { setDay(e.target.value); clear('day') }} />
        </Field>
      </div>

      {cents > 0 && isDay(dayNum) && (
        <p aria-live="polite" className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">
          {trx('Se abonará {amount} el día {day} de cada mes.', { day: dayNum, amount: <strong className="font-medium text-slate-700 dark:text-frost">{amount.foreign ? `${moneyLabel(amount.cents, amount.currency)} (${money(cents)})` : money(cents)}</strong> })}
          {[
            amount.foreign && tr('Cada abono usa este tipo y queda por confirmar.'),
            rule ? tr('Los cambios solo afectan a los próximos abonos.')
              : !active ? tr('Está pausado: no se abonará hasta que lo actives.')
              : first && (first.date <= today ? tr('Primer abono: {date} (ya pasó: se registra al guardar).', { date: fmtShort(fromKey(first.date)) }) : tr('Primer abono: {date}.', { date: fmtShort(fromKey(first.date)) })),
            skipped && tr('El abono del día {x} de este mes ya pasó y no se registrará; si ya lo cobraste, elige en Opciones avanzadas una fecha de inicio anterior.', { x: fromKey(thisMonth).getDate() }),
          ].filter(Boolean).map((x) => ` ${x}`)}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{tr('Activo')}</span>
        <Switch checked={active} onChange={setActive} label={tr('Ingreso fijo activo')} />
      </div>
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}

      <div>
        <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}
          className="inline-flex items-center gap-1 text-xs muted hover:text-slate-900 dark:hover:text-frost">
          <ChevronDown size={14} className={`transition-transform ${advanced ? 'rotate-180' : ''}`} aria-hidden="true" />{tr('Opciones avanzadas')}</button>
        {advanced && (
          <div className="mt-3">
            <Field label={tr('Empieza el')} error={errors.startDate} hint={rule ? tr('Si eliges una fecha anterior, se registran los abonos que falten desde ahí.') : tr('Por defecto hoy. No se registran abonos anteriores a esta fecha.')}>
              <input type="date" className={fieldCls} value={startDate} aria-invalid={!!errors.startDate} onChange={(e) => { setStartDate(e.target.value); clear('startDate') }} />
            </Field>
          </div>
        )}
      </div>
    </Modal>
  )
}
