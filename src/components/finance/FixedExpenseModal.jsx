import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, Switch, fieldCls, selectCls } from './Modal.jsx'
import { BLOCKS, DATE_RE, blocksOf, centsToInput, fixedPlan, formatMoney, halfLabel, halfOfDay, parseAmount, pctText } from '../../lib/finance.js'
import { isDay } from '../../lib/recurrence.js'

const NEG = 'text-rose-500 dark:text-rose-400'

// Vista previa del efecto del gasto (se recalcula al escribir monto, día o categoría): cómo quedaría
// su bloque del método al mes y el total de fijos frente al ingreso; en vista quincenal, también la
// quincena donde cae su día. Usa fixedPlan con este gasto como borrador (sustituye al original si se edita).
function Preview({ finance, periodType, rule, amount, cat, dayNum, active, currency }) {
  const cents = parseAmount(amount)
  if (!finance || !cat || !cents) return null
  const money = (c) => formatMoney(c, currency)
  const box = (children) => <div aria-live="polite" className="space-y-0.5 rounded-xl bg-stone-100 px-3 py-2.5 text-xs tabular-nums dark:bg-ink-800">{children}</div>
  if (!active) return box(<p className="muted">Pausado: no cuenta en tus gastos fijos hasta que lo actives.</p>)
  const plan = fixedPlan(finance, { id: rule?.id, amount: cents, categoryId: cat.id, day: isDay(dayNum) ? dayNum : rule?.day, active: true })
  const line = (b, where) => b.over > 0
    ? <p className={NEG}>Con este gasto, {b.label} quedaría en {money(b.fixed)} de {money(b.assigned)}{where}: te excedes por {money(b.over)}.</p>
    : <p>Con este gasto, {b.label} quedaría en {money(b.fixed)} de {money(b.assigned)}{where}.</p>
  const m = plan.month
  if (!m.income) return box(<p className="muted">Agrega tus ingresos fijos para ver si este gasto cabe en tu presupuesto.</p>)
  const half = periodType === 'biweekly' && isDay(dayNum) ? halfOfDay(dayNum) : 0
  const h = half ? plan.halves[half - 1] : null
  return box(
    <>
      {line(m.blocks.find((b) => b.id === cat.block), ' al mes')}
      <p className={m.over > 0 ? NEG : 'muted'}>
        Tus gastos fijos sumarían {money(m.fixed)}/mes, el {pctText(m.pct)} de tus ingresos fijos ({money(m.income)}/mes){m.over > 0 ? `: los superan en ${money(m.over)}` : ''}.
      </p>
      {h && (h.income > 0
        ? line(h.blocks.find((b) => b.id === cat.block), ` en la ${halfLabel(half)}`)
        : <p className={NEG}>Cae en la {halfLabel(half)}, donde no tienes ingresos fijos.</p>)}
    </>
  )
}

// Crear / editar un gasto fijo recurrente (alquiler, servicios, suscripciones...).
export default function FixedExpenseModal({ rule, finance, periodType, categories, currency, today, onSave, onDelete, onClose }) {
  const [name, setName] = useState(rule?.name || '')
  const [amount, setAmount] = useState(centsToInput(rule?.amount))
  const [categoryId, setCategoryId] = useState(rule?.categoryId || categories.find((c) => c.block === 'needs')?.id || categories[0]?.id || '')
  const [day, setDay] = useState(rule ? String(rule.day) : '')
  const [startDate, setStartDate] = useState(rule?.startDate || today)
  const [active, setActive] = useState(rule ? rule.active : true)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '' }))

  const cat = categories.find((c) => c.id === categoryId)
  const block = cat && blocksOf(finance).find((b) => b.id === cat.block)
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
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(rule.id); onClose() }} label={`Eliminar ${rule.name}`}
              hint="Mantén pulsado para eliminar (los cargos ya registrados se quedan)"
              confirmText={`¿Eliminar el gasto fijo "${rule.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-rose-500 hover:bg-rose-500/10">
              <Trash2 size={15} />Eliminar
            </HoldToDeleteButton>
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

      <Field label="Categoría" error={errors.category} hint={block ? `Cuenta en el bloque ${block.label} (${block.pct}% de tus ingresos).` : undefined}>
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

      <Preview finance={finance} periodType={periodType} rule={rule} amount={amount} cat={cat} dayNum={dayNum} active={active} currency={currency} />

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
