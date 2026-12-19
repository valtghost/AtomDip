import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import Modal, { Field, ModalFooter, Switch, fieldCls, selectCls } from './Modal.jsx'
import { BLOCKS, DATE_RE, blockOf, centsToInput, parseAmount } from '../../lib/finance.js'
import { isDay } from '../../lib/recurrence.js'

// Crear / editar un gasto fijo recurrente (alquiler, servicios, suscripciones...).
export default function FixedExpenseModal({ rule, categories, currency, today, onSave, onDelete, onClose }) {
  const [name, setName] = useState(rule?.name || '')
  const [amount, setAmount] = useState(centsToInput(rule?.amount))
  const [categoryId, setCategoryId] = useState(rule?.categoryId || categories.find((c) => c.block === 'needs')?.id || categories[0]?.id || '')
  const [day, setDay] = useState(rule ? String(rule.day) : '')
  const [startDate, setStartDate] = useState(rule?.startDate || today)
  const [active, setActive] = useState(rule ? rule.active : true)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '' }))

  const cat = categories.find((c) => c.id === categoryId)
  const dayNum = /^\d{1,2}$/.test(day.trim()) ? Number(day) : NaN

  const submit = (e) => {
    e.preventDefault()
    const cents = parseAmount(amount)
    const errs = {}
    if (!name.trim()) errs.name = 'Ponle un nombre (ej. Alquiler).'
    if (cents == null || cents <= 0) errs.amount = 'Escribe un monto mayor a 0 (ej. 450 o 39.90).'
    if (!cat) errs.category = 'Elige una categoría.'
    if (!isDay(dayNum)) errs.day = 'Escribe un día del 1 al 31.'
    if (!DATE_RE.test(startDate)) errs.startDate = 'Elige una fecha de inicio válida.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    onSave({ ...(rule ? { id: rule.id } : {}), name: name.trim(), amount: cents, categoryId, day: dayNum, startDate, active })
    onClose()
  }

  return (
    <Modal
      title={rule ? 'Editar gasto fijo' : 'Nuevo gasto fijo'}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={rule && (
            <button type="button" onClick={() => { if (window.confirm(`¿Eliminar el gasto fijo "${rule.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`)) { onDelete(rule.id); onClose() } }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-rose-500 hover:bg-rose-500/10">
              <Trash2 size={15} />Eliminar
            </button>
          )}
        />
      }
    >
      <Field label="Nombre" error={errors.name}>
        <input autoFocus className={fieldCls} value={name} maxLength={60} placeholder="Ej. Alquiler, Internet, Spotify" aria-invalid={!!errors.name}
          onChange={(e) => { setName(e.target.value); clear('name') }} />
      </Field>

      <div className="grid grid-cols-2 gap-4">
        <Field label={`Monto (${currency})`} error={errors.amount}>
          <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={amount} placeholder="0.00" aria-invalid={!!errors.amount}
            onChange={(e) => { setAmount(e.target.value); clear('amount') }} />
        </Field>
        <Field label="Día del mes" error={errors.day} hint={dayNum > 28 && dayNum <= 31 ? 'En meses más cortos, el último día.' : undefined}>
          <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day} placeholder="1–31" aria-invalid={!!errors.day}
            onChange={(e) => { setDay(e.target.value); clear('day') }} />
        </Field>
      </div>

      <Field label="Categoría" error={errors.category} hint={cat ? `Cuenta en el bloque ${blockOf(cat.block).label} del 50/30/20.` : undefined}>
        <select className={selectCls} value={categoryId} aria-invalid={!!errors.category} onChange={(e) => { setCategoryId(e.target.value); clear('category') }}>
          {BLOCKS.map((b) => {
            const list = categories.filter((c) => c.block === b.id)
            return list.length ? (
              <optgroup key={b.id} label={b.label}>
                {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ) : null
          })}
        </select>
      </Field>

      <Field label="Empieza el" error={errors.startDate} hint={rule ? 'Los cambios solo afectan a los próximos cargos.' : 'Si el día de este mes ya pasó, el primer cargo será el próximo mes (salvo que elijas una fecha anterior).'}>
        <input type="date" className={fieldCls} value={startDate} aria-invalid={!!errors.startDate} onChange={(e) => { setStartDate(e.target.value); clear('startDate') }} />
      </Field>

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Activo</span>
        <Switch checked={active} onChange={setActive} label="Gasto fijo activo" />
      </div>
    </Modal>
  )
}
