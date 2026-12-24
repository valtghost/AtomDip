import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { BlockPicker, TagField } from './ExpenseFields.jsx'
import Modal, { Field, ModalFooter, Segmented, Switch, fieldCls } from './Modal.jsx'
import Select from '../Select.jsx'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import { subError } from '../../lib/subs.js'
import { debtRules } from '../../lib/debts.js'
import { DATE_RE, blocksOf, fixedPlan, formatMoney, halfLabel, halfOfDay, pctText } from '../../lib/finance.js'
import { isDay } from '../../lib/recurrence.js'
import { tr, locale } from '../../lib/i18n.js'

const NEG = 'text-danger'

// Vista previa del efecto del gasto (se recalcula al escribir monto, día o bloque): cómo quedaría
// su bloque del método al mes y el total de fijos frente al ingreso; en vista quincenal, también la
// quincena donde cae su día. extra: las cuotas de deudas, que también comprometen el ingreso. Usa fixedPlan con este gasto como borrador (sustituye al original si se edita).
function Preview({ finance, extra, periodType, rule, cents, sub, block, dayNum, active }) {
  if (!block || !cents) return null
  const money = (c) => formatMoney(c, finance.currency)
  const box = (children) => <div aria-live="polite" className="space-y-0.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs tabular-nums dark:bg-ink-800">{children}</div>
  if (!active) return box(<p className="muted">{tr('Pausado: no cuenta en lo comprometido hasta que lo actives.')}</p>)
  const plan = fixedPlan({ ...finance, fixedExpenses: [...finance.fixedExpenses, ...extra] }, { id: rule?.id, amount: cents, block, day: isDay(dayNum) ? dayNum : rule?.day, sub, active: true })
  const line = (b, where) => b.over > 0
    ? <p className={NEG}>{tr('Con este gasto, {label} quedaría en {fixed} de {assigned}{where}: te excedes por {over}.', { label: b.label, fixed: money(b.fixed), assigned: money(b.assigned), where, over: money(b.over) })}</p>
    : <p>{tr('Con este gasto, {label} quedaría en {fixed} de {assigned}{where}.', { label: b.label, fixed: money(b.fixed), assigned: money(b.assigned), where })}</p>
  const m = plan.month
  if (!m.income) return box(<p className="muted">{tr('Agrega tus ingresos fijos para ver si este gasto cabe en tu presupuesto.')}</p>)
  const half = periodType === 'biweekly' && isDay(dayNum) ? halfOfDay(dayNum) : 0
  const h = half ? plan.halves[half - 1] : null
  return box(
    <>
      {line(m.blocks.find((b) => b.id === block), tr(' al mes'))}
      <p className={m.over > 0 ? NEG : 'muted'}>{extra.length ? m.over > 0 ? tr('Lo comprometido, con las cuotas de tus deudas, sumaría {fixed}/mes, el {pct} de tus ingresos fijos ({income}/mes): lo supera en {over}.', { fixed: money(m.fixed), pct: pctText(m.pct), income: money(m.income), over: money(m.over) }) : tr('Lo comprometido, con las cuotas de tus deudas, sumaría {fixed}/mes, el {pct} de tus ingresos fijos ({income}/mes).', { fixed: money(m.fixed), pct: pctText(m.pct), income: money(m.income) }) : m.over > 0 ? tr('Lo comprometido sumaría {fixed}/mes, el {pct} de tus ingresos fijos ({income}/mes): lo supera en {over}.', { fixed: money(m.fixed), pct: pctText(m.pct), income: money(m.income), over: money(m.over) }) : tr('Lo comprometido sumaría {fixed}/mes, el {pct} de tus ingresos fijos ({income}/mes).', { fixed: money(m.fixed), pct: pctText(m.pct), income: money(m.income) })}</p>
      {h && (h.income > 0
        ? line(h.blocks.find((b) => b.id === block), tr(' en la {half}', { half: halfLabel(half) }))
        : <p className={NEG}>{tr('Cae en la {half}, donde no tienes ingresos fijos.', { half: halfLabel(half) })}</p>)}
    </>
  )
}

// Crear / editar un pago recurrente: Fijo (obligaciones y servicios base) o Suscripción (membresías y apps).
const months = () => Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString(locale(), { month: 'long' }))

const TYPE_HINT = { get fixed() { return tr('Obligaciones y servicios base: alquiler, luz, agua, internet.') }, get sub() { return tr('Membresías y apps: música, series, nube, gimnasio.') } }

// `asSub`: uno nuevo que nace como suscripción. `draft`: con qué se rellena una copia.
export default function FixedExpenseModal({ rule: saved, draft, asSub = false, debts, finance, periodType, today, onSave, onDelete, onClose }) {
  const rule = saved || draft
  const [name, setName] = useState(rule?.name || '')
  const money = useMoneyInput(rule, finance, saved)
  const [isSub, setIsSub] = useState(rule ? !!rule.sub : asSub)
  const [cycle, setCycle] = useState(rule?.sub?.cycle || 'monthly')
  const [month, setMonth] = useState(rule?.sub?.month || Number(today.slice(5, 7)))
  const [block, setBlock] = useState(rule?.block || 'needs')
  const [tag, setTag] = useState(rule?.tag || '')
  const [day, setDay] = useState(rule ? String(rule.day) : '')
  const [startDate, setStartDate] = useState(rule?.startDate || today)
  const [active, setActive] = useState(saved ? saved.active : true)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))
  const sub = !isSub ? undefined : cycle === 'yearly' ? { cycle, month } : { cycle: 'monthly' }
  const yearly = sub?.cycle === 'yearly'

  const { label, pct } = blocksOf(finance).find((b) => b.id === block)
  const dayNum = /^\d{1,2}$/.test(day.trim()) ? Number(day) : NaN

  const submit = (e) => {
    e.preventDefault()
    const errs = money.errors(tr('450 o 39.90'))
    if (!name.trim()) errs.name = tr('Ponle un nombre (ej. Alquiler).')
    if (!isDay(dayNum)) errs.day = tr('Escribe un día del 1 al 31.')
    else if (sub && subError({ ...sub, day: dayNum })) errs.form = subError({ ...sub, day: dayNum })
    if (!DATE_RE.test(startDate)) errs.startDate = tr('Elige una fecha de inicio válida.')
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({ ...(saved ? { id: saved.id } : {}), name: name.trim(), ...money.payload(), block, tag, day: dayNum, startDate, active, ...(sub || saved?.sub ? { sub } : {}) })
    if (!r.ok) return setErrors({ form: r.error })
    onClose()
  }

  return (
    <Modal
      title={saved ? isSub ? tr('Editar suscripción') : tr('Editar pago fijo') : isSub ? isSub ? tr('Nueva suscripción') : tr('Nueva pago fijo') : isSub ? tr('Nuevo suscripción') : tr('Nuevo pago fijo')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={saved && (
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(rule.id); onClose() }} label={tr('Eliminar {name}', { name: rule.name })}
              hint={tr('Mantén pulsado para eliminar (los cargos ya registrados se quedan)')}
              confirmText={tr('¿Eliminar "{name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.', { name: rule.name })}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
              <Trash2 size={15} />{tr('Eliminar')}</HoldToDeleteButton>
          )}
        />
      }
    >
      <Field label={tr('Nombre')} error={errors.name}>
        <input autoFocus className={fieldCls} value={name} maxLength={60} placeholder={isSub ? tr('Ej. Spotify, Gimnasio') : tr('Ej. Alquiler, Internet')} aria-invalid={!!errors.name}
          onChange={(e) => { setName(e.target.value); clear('name') }} />
      </Field>

      <MoneyFields money={money} finance={finance} errors={errors} clear={clear} />

      <div className="space-y-1.5">
        <Segmented label={tr('Tipo de pago')} options={[['fixed', tr('Fijo')], ['sub', tr('Suscripción')]]} value={isSub ? 'sub' : 'fixed'} onChange={(v) => { setIsSub(v === 'sub'); clear('form') }} />
        <p className="text-xs muted">{TYPE_HINT[isSub ? 'sub' : 'fixed']}</p>
      </div>
      {isSub && <Segmented label={tr('Se cobra')} options={[['monthly', tr('Cada mes')], ['yearly', tr('Cada año')]]} value={cycle} onChange={setCycle} />}

      <div className="grid grid-cols-2 gap-4">
        {yearly && (
          <Field label={tr('Mes de cobro')}>
            <Select value={month} onChange={(m) => { setMonth(m); clear('form') }} options={months().map((m, i) => [i + 1, m.charAt(0).toUpperCase() + m.slice(1)])} />
          </Field>
        )}
        <Field label={yearly ? tr('Día') : tr('Día del mes')} error={errors.day} hint={dayNum > 28 && dayNum <= 31 ? tr('En meses más cortos, el último día.') : undefined}>
          <input type="number" inputMode="numeric" min={1} max={31} className={`${fieldCls} tabular-nums`} value={day} placeholder="1–31" aria-invalid={!!errors.day}
            onChange={(e) => { setDay(e.target.value); clear('day') }} />
        </Field>
      </div>
      {yearly && money.baseCents > 0 && <p className="text-xs muted">{tr('Se cobra entera en su mes. En el plan cuenta {amount} al mes.', { amount: formatMoney(Math.round(money.baseCents / 12), finance.currency) })}</p>}

      <BlockPicker value={block} onChange={setBlock} hint={tr('Cuenta en {label}: {pct} % de tus ingresos.', { label, pct })} />
      <TagField finance={finance} block={block} value={tag} onChange={setTag} />

      <Preview finance={finance} extra={debtRules(debts, finance, today)} periodType={periodType} rule={saved} cents={money.baseCents} sub={sub} block={block} dayNum={dayNum} active={active} />

      <Field label={tr('Empieza el')} error={errors.startDate} hint={saved ? tr('Los cambios solo afectan a los próximos cargos.') : tr('Si el día de este mes ya pasó, el primer cargo será el próximo mes (salvo que elijas una fecha anterior).')}>
        <input type="date" className={fieldCls} value={startDate} aria-invalid={!!errors.startDate} onChange={(e) => { setStartDate(e.target.value); clear('startDate') }} />
      </Field>

      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{tr('Activo')}</span>
        <Switch checked={active} onChange={setActive} label={tr('Pago recurrente activo')} />
      </div>
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}
