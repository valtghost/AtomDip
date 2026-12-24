import { ChevronDown, Ellipsis, Pencil, Plus, Repeat } from 'lucide-react'
import { Switch } from './Modal.jsx'
import { rowAction, useRowMenu } from '../Menu.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { blockOf, formatMoney, halfLabel, pctText } from '../../lib/finance.js'
import { splitText } from '../../lib/budgetSplit.js'
import { expenseRule, monthlyAmount, nextOccurrence } from '../../lib/recurrence.js'
import { cycleLabel, isSub } from '../../lib/subs.js'
import { Original } from './MoneyFields.jsx'
import { fmtShort, fromKey } from '../../lib/dates.js'

const NEG = 'text-danger'

// Un alcance del plan (mes o quincena): total de fijos frente al ingreso y, por bloque, frente a lo
// asignado por el método (porcentajes del usuario). Solo lista los bloques con gastos fijos.
function PlanScope({ title, scope, money }) {
  return (
    <div className="space-y-0.5">
      <p className={scope.over > 0 ? NEG : ''}>
        <span className="font-medium">{title}:</span>{' '}
        {scope.income > 0
          ? <>fijos {money(scope.fixed)} de {money(scope.income)} de ingreso ({pctText(scope.pct)}){scope.over > 0 && ` · superan tu ingreso en ${money(scope.over)}`}</>
          : <>fijos {money(scope.fixed)} · sin ingresos fijos en esta quincena</>}
      </p>
      {scope.blocks.filter((b) => b.fixed > 0).map((b) => (
        <p key={b.id} className={`flex items-start gap-2 ${b.over > 0 ? NEG : 'muted'}`}>
          <span className="mt-[5px] lg:mt-[.3125rem] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: b.color }} aria-hidden="true" />
          <span>{b.label}: fijos {money(b.fixed)} de {money(b.assigned)} asignados{b.over > 0 && ` · te excedes por ${money(b.over)}`}</span>
        </p>
      ))}
    </div>
  )
}

// Lista de gastos fijos recurrentes con interruptor, editar y eliminar. Arriba, si hay fijos activos,
// el plan: ¿caben en el ingreso y en cada bloque? (no depende de si el día de cargo ya llegó).
// Las suscripciones tienen su propia lista (Subscriptions); el plan (¿cabe en el ingreso?) las cuenta igual.
export default function FixedExpenses({ rules: all, currency, today, pending, plan, period, onNew, onEdit, onDelete, onToggle }) {
  const rules = all.filter((r) => !isSub(r))
  const own = rules.reduce((a, r) => a + (r.active ? monthlyAmount(r) : 0), 0)
  const money = (c) => formatMoney(c, currency)
  const monthly = plan.month.fixed
  const half = period.type === 'biweekly' ? plan.halves[period.half - 1] : null

  // Lo importante se lee sin abrir el detalle: si algo se pasa, dónde.
  const scopes = [plan.month, half].filter(Boolean)
  const tight = plan.month.income > 0 && scopes.some((s) => s.over > 0 || s.blocks.some((b) => b.over > 0))
  const fits = plan.month.income === 0 ? 'Aún no se puede comparar con tu ingreso'
    : scopes.some((s) => s.over > 0 && s.income > 0) ? 'Superan tu ingreso: ver el detalle'
      : tight ? `Se pasan de lo asignado: ${[...new Set(scopes.flatMap((s) => s.blocks.filter((b) => b.over > 0).map((b) => b.label)))].join(', ')}`
        : `Caben en tu ingreso (${pctText(plan.month.pct)})`

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="shrink-0 text-sm font-medium">Pagos fijos</h3>
        {rules.length > 0 && (
          <span className="text-right text-xs tabular-nums muted">
            {money(own)}/mes{pending > 0 && ` · por cargar en el periodo, con suscripciones: ${money(pending)}`}
          </span>
        )}
      </div>

      {monthly > 0 && (
        <details className="group text-xs tabular-nums">
          <summary className={`flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${tight ? NEG : 'muted'}`}>
            <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />{fits}
          </summary>
          <div className="space-y-2 pb-1 pl-5 pt-1">
          {plan.month.income === 0 ? (
            <p className="muted">Fijos: {money(monthly)}/mes. Agrega tus ingresos fijos para ver si caben en tu ingreso y en tu método {splitText(plan.split)}.</p>
          ) : (
            <PlanScope title="Al mes" scope={plan.month} money={money} />
          )}
          {half && plan.month.income > 0 && (half.fixed > 0 || half.income > 0) && (
            <div className="border-t border-slate-200 pt-2 dark:border-ink-700">
              <PlanScope title={halfLabel(period.half)} scope={half} money={money} />
            </div>
          )}
          <p className="muted">Se calcula con tus gastos fijos (también las suscripciones; las anuales, 1/12 al mes) e ingresos fijos activos, aunque el día de cargo aún no llegue.{half ? ' Cada gasto e ingreso fijo cuenta entero en la quincena donde cae su día.' : ''}</p>
          </div>
        </details>
      )}

      {rules.length === 0 ? (
        <div className="empty">
          <p>Alquiler, servicios, suscripciones… Conocerlos te dice cuánto es realmente tuyo. Se descuentan solos el día que elijas.</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-accent hover:underline"><Plus size={15} />Agregar gasto fijo</button>
        </div>
      ) : (
        <ul className="rows">
          {rules.map((r) => <Row key={r.id} r={r} base={currency} today={today} money={money} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} />)}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 rounded-b-2xl px-4 py-2.5 text-sm muted hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-ink-800 dark:hover:text-frost">
              <Plus size={16} />Nuevo gasto fijo
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}

export function Row({ r, base, today, money, onEdit, onDelete, onToggle }) {
  const menu = useRowMenu(r.name)
  const block = blockOf(r.block)
  const next = nextOccurrence(expenseRule(r), today)
  const when = r.sub ? `${cycleLabel(r)} · ${r.sub.cycle === 'yearly' ? `cada ${r.day} de ${new Date(2026, r.sub.month - 1, 1).toLocaleDateString('es', { month: 'long' })}` : `día ${r.day}`}` : `Día ${r.day}`
  const meta = [when, block.label, r.tag, r.active ? (next ? `próximo ${fmtShort(fromKey(next.date))}${r.sub?.cycle === 'yearly' ? ` ${next.date.slice(0, 4)}` : ''}` : '') : 'Pausado'].filter(Boolean).join(' · ')
  return (
    <li data-fin-id={r.id}>
      <div className="flex items-center gap-3 py-2 pl-4 pr-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.active ? '' : 'opacity-50'}`} style={{ backgroundColor: block.color }} aria-hidden="true" />
        <button type="button" onClick={() => onEdit(r)} className={`min-w-0 flex-1 rounded-md text-left ${r.active ? '' : 'opacity-60'}`}>
          <span className="flex items-center gap-1.5 text-sm font-medium"><Repeat size={12} className="shrink-0 muted" aria-hidden="true" /><span className="truncate">{r.name}</span></span>
          <span className="block truncate text-xs muted">{meta}</span>
        </button>
        <span className={`shrink-0 text-right text-sm font-medium tabular-nums ${r.active ? '' : 'opacity-60'}`}>−{money(r.amount)}<Original x={r} base={base} /></span>
        <button {...menu.button}><Ellipsis size={16} /></button>
      </div>
      {menu.open && (
        <div id={menu.id} className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <span className="inline-flex items-center gap-2 px-2 text-xs"><Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={`${r.active ? 'Pausar' : 'Activar'} ${r.name}`} /><span className="max-[374px]:sr-only">{r.active ? 'Activo' : 'Pausado'}</span></span>
          <button type="button" className={rowAction} onClick={() => onEdit(r)} aria-label={`Editar ${r.name}`}><Pencil size={14} />Editar</button>
          <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => onDelete(r)} label={`Eliminar ${r.name}`}
            hint="Mantén pulsado para eliminar (los cargos ya registrados se quedan)"
            confirmText={`¿Eliminar el gasto fijo "${r.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`} />
        </div>
      )}
    </li>
  )
}
