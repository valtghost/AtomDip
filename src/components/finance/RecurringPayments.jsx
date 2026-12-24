import { ChevronDown, Copy, Ellipsis, Pencil, Plus, Repeat } from 'lucide-react'
import { Segmented, Switch } from './Modal.jsx'
import { rowAction, useRowMenu } from '../Menu.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { blockOf, BLOCKS, formatMoney, halfLabel, pctText } from '../../lib/finance.js'
import { splitText } from '../../lib/budgetSplit.js'
import { expenseRule, nextOccurrence } from '../../lib/recurrence.js'
import { cycleLabel, fixedPayments, PAYMENT_TYPES, recurringList } from '../../lib/subs.js'
import { moneyLabel, Original } from './MoneyFields.jsx'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { m, tr, locale } from '../../lib/i18n.js'

const NEG = 'text-danger'

// Un alcance del plan (mes o quincena): total comprometido frente al ingreso y, por bloque, frente a lo asignado por el método
// (porcentajes del usuario). Solo lista los bloques con algo comprometido.
function PlanScope({ title, scope, money }) {
  return (
    <div className="space-y-0.5">
      <p className={scope.over > 0 ? NEG : ''}>
        <span className="font-medium">{title}:</span>{' '}
        {scope.income > 0
          ? <>{scope.over > 0 ? tr('{fixed} de {income} de ingreso ({pct}) · superan tu ingreso en {over}', { fixed: money(scope.fixed), income: money(scope.income), pct: pctText(scope.pct), over: money(scope.over) }) : tr('{fixed} de {income} de ingreso ({pct})', { fixed: money(scope.fixed), income: money(scope.income), pct: pctText(scope.pct) })}</>
          : <>{tr('{fixed} · sin ingresos fijos en esta quincena', { fixed: money(scope.fixed) })}</>}
      </p>
      {scope.blocks.filter((b) => b.fixed > 0).map((b) => (
        <p key={b.id} className={`flex items-start gap-2 ${b.over > 0 ? NEG : 'muted'}`}>
          <span className="mt-[5px] lg:mt-[.3125rem] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: b.color }} aria-hidden="true" />
          <span>{b.over > 0 ? tr('{label}: {fixed} de {assigned} asignados · te excedes por {over}', { label: b.label, fixed: money(b.fixed), assigned: money(b.assigned), over: money(b.over) }) : tr('{label}: {fixed} de {assigned} asignados', { label: b.label, fixed: money(b.fixed), assigned: money(b.assigned) })}</span>
        </p>
      ))}
    </div>
  )
}

// ¿Cabe en el ingreso y en cada bloque? No depende de si el día de cargo ya llegó. Lo importante se lee sin abrir el detalle.
function Fits({ plan, period, money, withDebts }) {
  const half = period.type === 'biweekly' ? plan.halves[period.half - 1] : null
  if (!(plan.month.fixed > 0)) return null
  const scopes = [plan.month, half].filter(Boolean)
  const tight = plan.month.income > 0 && scopes.some((s) => s.over > 0 || s.blocks.some((b) => b.over > 0))
  const fits = plan.month.income === 0 ? tr('Aún no se puede comparar con tu ingreso')
    : scopes.some((s) => s.over > 0 && s.income > 0) ? tr('Superan tu ingreso: ver el detalle')
      : tight ? tr('Se pasan de lo asignado: {x}', { x: [...new Set(scopes.flatMap((s) => s.blocks.filter((b) => b.over > 0).map((b) => b.label)))].join(', ') })
        : tr('Caben en tu ingreso ({pct})', { pct: pctText(plan.month.pct) })
  return (
    <details className="group text-xs tabular-nums">
      <summary className={`flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${tight ? NEG : 'muted'}`}>
        <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />{fits}
      </summary>
      <div className="space-y-2 pb-1 pl-5 pt-1">
        {plan.month.income === 0
          ? <p className="muted">{tr('Agrega tus ingresos fijos para ver si caben en tu ingreso y en tu método {split}.', { split: splitText(plan.split) })}</p>
          : <PlanScope title={tr('Al mes')} scope={plan.month} money={money} />}
        {half && plan.month.income > 0 && (half.fixed > 0 || half.income > 0) && (
          <div className="border-t border-slate-200 pt-2 dark:border-ink-700"><PlanScope title={halfLabel(period.half)} scope={half} money={money} /></div>
        )}
        <p className="muted">{withDebts ? half ? tr('Compara todo lo comprometido (también las cuotas de tus deudas) con tus ingresos fijos activos, aunque el día de cargo aún no llegue. Cada pago e ingreso cuenta entero en la quincena donde cae su día.') : tr('Compara todo lo comprometido (también las cuotas de tus deudas) con tus ingresos fijos activos, aunque el día de cargo aún no llegue.') : half ? tr('Compara todo lo comprometido con tus ingresos fijos activos, aunque el día de cargo aún no llegue. Cada pago e ingreso cuenta entero en la quincena donde cae su día.') : tr('Compara todo lo comprometido con tus ingresos fijos activos, aunque el día de cargo aún no llegue.')}</p>
      </div>
    </details>
  )
}

const TEXT = {
  all: [m('Alquiler, servicios, membresías… Saber cuánto se va solo cada mes te dice cuánto es realmente tuyo.'), m('Agregar pago recurrente'), m('Nuevo pago recurrente')],
  fixed: [m('Obligaciones y servicios base: alquiler, luz, agua, internet. Se descuentan solos el día que elijas.'), m('Agregar pago fijo'), m('Nuevo pago fijo')],
  sub: [m('Membresías y apps: música, series, nube, gimnasio. Mensuales o anuales, se cobran solas.'), m('Agregar suscripción'), m('Nueva suscripción')],
}

// Subsección «Pagos recurrentes»: una sola lista (state.fixedExpenses) con su tipo, Fijo o Suscripción (`sub`), filtros y totales en la
// moneda principal. debts: debtCommitment(); se suma aparte porque una cuota no es un pago recurrente ni se carga sola.
export default function RecurringPayments({ finance, today, pending, plan, period, debts, filter, onFilter, onNew, onEdit, onDuplicate, onDelete, onToggle, onDebts }) {
  const money = (c) => formatMoney(c, finance.currency)
  const t = fixedPayments(finance, today)
  const list = recurringList(finance, today, filter)
  const foreign = t.by.some((c) => c.currency !== finance.currency)
  const [empty, add, addMore] = TEXT[filter].map((x) => tr(x))
  const line = (label, value, note) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="muted">{label}{note && <span className="block text-[11px] lg:text-[.6875rem]">{note}</span>}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  )
  return (
    <section aria-labelledby="recurring" className="space-y-3">
      <h2 id="recurring" className="section-title">{tr('Pagos recurrentes')}</h2>
      {(t.active > 0 || debts.count > 0) && (
        <div className="card space-y-3 px-4 py-3">
          <div>
            <p className="text-xs muted">{tr('Total comprometido al mes')}</p>
            <p className="text-2xl font-semibold tracking-tight tabular-nums">{money(t.monthly + debts.monthly)}</p>
          </div>
          <dl className="space-y-1 text-xs tabular-nums">
            {line(tr('Fijos'), money(t.fixed))}
            {line(tr('Suscripciones'), money(t.subs), t.subsYearly > 0 && tr('{subsYearly} al año', { subsYearly: money(t.subsYearly) }))}
            {debts.count > 0 && line(<button type="button" className="text-accent hover:underline" onClick={onDebts}>{tr('Cuotas de deudas')}</button>, money(debts.monthly))}
          </dl>
          <dl className="space-y-0.5 border-t border-slate-200 pt-2 text-xs tabular-nums dark:border-ink-700">
            {BLOCKS.filter((b) => t.byBlock[b.id] + debts.byBlock[b.id]).map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 muted"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: blockOf(b.id).color }} />{b.label}</dt>
                <dd>{money(t.byBlock[b.id] + debts.byBlock[b.id])}</dd>
              </div>
            ))}
          </dl>
          {foreign && (
            <p className="text-xs tabular-nums muted">{tr('Recurrentes por moneda: {x}', { x: t.by.map((c) => (c.currency === finance.currency ? money(c.base) : `${moneyLabel(c.monthly, c.currency)} (${money(c.base)})`)).join(' · ') })}</p>
          )}
          {pending > 0 && <p className="text-xs tabular-nums">{tr('Por cargar en el periodo: {pending}', { pending: money(pending) })}</p>}
          <p className="text-[11px] muted lg:text-[.6875rem]">{tr('Lo anual cuenta 1/12 al mes. Los pausados no cuentan.')}</p>
        </div>
      )}
      <Fits plan={plan} period={period} money={money} withDebts={debts.count > 0} />

      <Segmented label={tr('Mostrar')} options={PAYMENT_TYPES} value={filter} onChange={onFilter} />
      {!list.length ? (
        <div className="empty">
          <p>{empty}</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-accent hover:underline"><Plus size={15} />{add}</button>
        </div>
      ) : (
        <ul className="rows">
          {list.map((r) => <Row key={r.id} r={r} base={finance.currency} today={today} money={money} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onDelete} onToggle={onToggle} />)}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 rounded-b-2xl px-4 py-2.5 text-sm muted hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-ink-800 dark:hover:text-frost">
              <Plus size={16} />{addMore}
            </button>
          </li>
        </ul>
      )}
    </section>
  )
}

function Row({ r, base, today, money, onEdit, onDuplicate, onDelete, onToggle }) {
  const menu = useRowMenu(r.name)
  const block = blockOf(r.block)
  const next = nextOccurrence(expenseRule(r), today)
  const when = r.sub ? (r.sub.cycle === 'yearly' ? tr('{r} · cada {day} de {x}', { r: cycleLabel(r), day: r.day, x: new Date(2026, r.sub.month - 1, 1).toLocaleDateString(locale(), { month: 'long' }) }) : tr('{r} · día {day}', { r: cycleLabel(r), day: r.day })) : tr('Día {day}', { day: r.day })
  const meta = [when, block.label, r.tag, r.active ? (next ? (tr('próximo {date}{x}', { date: fmtShort(fromKey(next.date)), x: r.sub?.cycle === 'yearly' ? ` ${next.date.slice(0, 4)}` : '' })) : '') : tr('Pausado')].filter(Boolean).join(' · ')
  return (
    <li data-fin-id={r.id}>
      <div className="flex items-center gap-3 py-2 pl-4 pr-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.active ? '' : 'opacity-50'}`} style={{ backgroundColor: block.color }} aria-hidden="true" />
        <button type="button" onClick={() => onEdit(r)} className={`min-w-0 flex-1 rounded-md text-left ${r.active ? '' : 'opacity-60'}`}>
          <span className="flex items-center gap-1.5 text-sm font-medium"><Repeat size={12} className="shrink-0 muted" aria-hidden="true" /><span className="truncate">{r.name}</span></span>
          <span className="block truncate text-xs muted"><span className="font-medium">{r.sub ? tr('Suscripción') : tr('Fijo')}</span> · {meta}</span>
        </button>
        <span className={`shrink-0 text-right text-sm font-medium tabular-nums ${r.active ? '' : 'opacity-60'}`}>−{money(r.amount)}<Original x={r} base={base} /></span>
        <button {...menu.button}><Ellipsis size={16} /></button>
      </div>
      {menu.open && (
        <div id={menu.id} className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <span className="inline-flex items-center gap-2 px-2 text-xs"><Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={r.active ? tr('Pausar {name}', { name: r.name }) : tr('Activar {name}', { name: r.name })} /><span className="max-[374px]:sr-only">{r.active ? tr('Activo') : tr('Pausado')}</span></span>
          <button type="button" className={rowAction} onClick={() => onEdit(r)} aria-label={tr('Editar {name}', { name: r.name })}><Pencil size={14} />{tr('Editar')}</button>
          <button type="button" className={rowAction} onClick={() => onDuplicate(r)} aria-label={tr('Duplicar {name}', { name: r.name })}><Copy size={14} />{tr('Duplicar')}</button>
          <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => onDelete(r)} label={tr('Eliminar {name}', { name: r.name })}
            hint={tr('Mantén pulsado para eliminar (los cargos ya registrados se quedan)')}
            confirmText={tr('¿Eliminar "{name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.', { name: r.name })} />
        </div>
      )}
    </li>
  )
}
