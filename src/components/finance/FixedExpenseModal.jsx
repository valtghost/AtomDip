import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { BlockPicker, TagField } from './ExpenseFields.jsx'
import Modal, { Field, ModalFooter, Segmented, Switch, fieldCls, selectCls } from './Modal.jsx'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import { subError } from '../../lib/subs.js'
import { DATE_RE, blocksOf, fixedPlan, formatMoney, halfLabel, halfOfDay, pctText } from '../../lib/finance.js'
import { isDay } from '../../lib/recurrence.js'

const NEG = 'text-danger'

// Vista previa del efecto del gasto (se recalcula al escribir monto, día o bloque): cómo quedaría
// su bloque del método al mes y el total de fijos frente al ingreso; en vista quincenal, también la
// quincena donde cae su día. Usa fixedPlan con este gasto como borrador (sustituye al original si se edita).
function Preview({ finance, periodType, rule, cents, sub, block, dayNum, active }) {
  if (!block || !cents) return null
  const money = (c) => formatMoney(c, finance.currency)
  const box = (children) => <div aria-live="polite" className="space-y-0.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs tabular-nums dark:bg-ink-800">{children}</div>
  if (!active) return box(<p className="muted">Pausado: no cuenta en tus gastos fijos hasta que lo actives.</p>)
  const plan = fixedPlan(finance, { id: rule?.id, amount: cents, block, day: isDay(dayNum) ? dayNum : rule?.day, sub, active: true })
  const line = (b, where) => b.over > 0
    ? <p className={NEG}>Con este gasto, {b.label} quedaría en {money(b.fixed)} de {money(b.assigned)}{where}: te excedes por {money(b.over)}.</p>
    : <p>Con este gasto, {b.label} quedaría en {money(b.fixed)} de {money(b.assigned)}{where}.</p>
  const m = plan.month
  if (!m.income) return box(<p className="muted">Agrega tus ingresos fijos para ver si este gasto cabe en tu presupuesto.</p>)
  const half = periodType === 'biweekly' && isDay(dayNum) ? halfOfDay(dayNum) : 0
  const h = half ? plan.halves[half - 1] : null
  return box(
    <>
      {line(m.blocks.find((b) => b.id === block), ' al mes')}
      <p className={m.over > 0 ? NEG : 'muted'}>
        Tus gastos fijos sumarían {money(m.fixed)}/mes, el {pctText(m.pct)} de tus ingresos fijos ({money(m.income)}/mes){m.over > 0 ? `: los superan en ${money(m.over)}` : ''}.
      </p>
      {h && (h.income > 0
        ? line(h.blocks.find((b) => b.id === block), ` en la ${halfLabel(half)}`)
        : <p className={NEG}>Cae en la {halfLabel(half)}, donde no tienes ingresos fijos.</p>)}
    </>
  )
}

// Crear / editar un gasto fijo recurrente (alquiler, servicios, suscripciones...).
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('es', { month: 'long' }))

// `asSub`: un gasto fijo nuevo que nace como suscripción.
export default function FixedExpenseModal({ rule, asSub = false, finance, periodType, today, onSave, onDelete, onClose }) {
  const [name, setName] = useState(rule?.name || '')
  const money = useMoneyInput(rule, finance, rule)
  const [isSub, setIsSub] = useState(rule ? !!rule.sub : asSub)
  const [cycle, setCycle] = useState(rule?.sub?.cycle || 'monthly')
  const [month, setMonth] = useState(rule?.sub?.month || Number(today.slice(5, 7)))
  const [block, setBlock] = useState(rule?.block || 'needs')
  const [tag, setTag] = useState(rule?.tag || '')
  const [day, setDay] = useState(rule ? String(rule.day) : '')
  const [startDate, setStartDate] = useState(rule?.startDate || today)
  const [active, setActive] = useState(rule ? rule.active : true)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))
  const sub = !isSub ? undefined : cycle === 'yearly' ? { cycle, month } : { cycle: 'monthly' }
  const yearly = sub?.cycle === 'yearly'

  const { label, pct } = blocksOf(finance).find((b) => b.id === block)
  const dayNum = /^\d{1,2}$/.test(day.trim()) ? Number(day) : NaN

  const submit = (e) => {
    e.preventDefault()
    const errs = money.errors('450 o 39.90')
    if (!name.trim()) errs.name = 'Ponle un nombre (ej. Alquiler).'
    if (!isDay(dayNum)) errs.day = 'Escribe un día del 1 al 31.'
    else if (sub && subError({ ...sub, day: dayNum })) errs.form = subError({ ...sub, day: dayNum })
    if (!DATE_RE.test(startDate)) errs.startDate = 'Elige una fecha de inicio válida.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({ ...(rule ? { id: rule.id } : {}), name: name.trim(), ...money.payload(), block, tag, day: dayNum, startDate, active, ...(sub || rule?.sub ? { sub } : {}) })
    if (!r.ok) return setErrors({ form: r.error })
    onClose()
  }

  return (
    <Modal
      title={`${rule ? 'Editar' : isSub ? 'Nueva' : 'Nuevo'} ${isSub ? 'suscripción' : 'gasto fijo'}`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={rule && (
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(rule.id); onClose() }} label={`Eliminar ${rule.name}`}
              hint="Mantén pulsado para eliminar (los cargos ya registrados se quedan)"
              confirmText={`¿Eliminar "${rule.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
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

      <MoneyFields money={money} finance={finance} errors={errors} clear={clear} />

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Es una suscripción</span>
        <Switch checked={isSub} onChange={setIsSub} label="Es una suscripción" />
      </div>
      {isSub && <Segmented label="Se cobra" options={[['monthly', 'Cada mes'], ['yearly', 'Cada año']]} value={cycle} onChange={setCycle} />}

      <div className="grid grid-cols-2 gap-4">
        {yearly && (
          <Field label="Mes de cobro">
            <select className={selectCls} value={month} onChange={(e) => { setMonth(Number(e.target.value)); clear('form') }}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>)}
            </select>
          </Field>
        )}
        <Field label={yearly ? 'Día' : 'Día del mes'} error={errors.day} hint={dayNum > 28 && dayNum <= 31 ? 'En meses más cortos, el último día.' : undefined}>
          <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day} placeholder="1–31" aria-invalid={!!errors.day}
            onChange={(e) => { setDay(e.target.value); clear('day') }} />
        </Field>
      </div>
      {yearly && money.baseCents > 0 && <p className="text-xs muted">Se cobra entera en su mes. En el plan cuenta {formatMoney(Math.round(money.baseCents / 12), finance.currency)} al mes.</p>}

      <BlockPicker value={block} onChange={setBlock} hint={`Cuenta en ${label}: ${pct} % de tus ingresos.`} />
      <TagField finance={finance} block={block} value={tag} onChange={setTag} />

      <Preview finance={finance} periodType={periodType} rule={rule} cents={money.baseCents} sub={sub} block={block} dayNum={dayNum} active={active} />

      <Field label="Empieza el" error={errors.startDate} hint={rule ? 'Los cambios solo afectan a los próximos cargos.' : 'Si el día de este mes ya pasó, el primer cargo será el próximo mes (salvo que elijas una fecha anterior).'}>
        <input type="date" className={fieldCls} value={startDate} aria-invalid={!!errors.startDate} onChange={(e) => { setStartDate(e.target.value); clear('startDate') }} />
      </Field>

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Activo</span>
        <Switch checked={active} onChange={setActive} label="Gasto fijo activo" />
      </div>
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}
