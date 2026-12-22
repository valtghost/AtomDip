import { Pencil, Plus, Repeat } from 'lucide-react'
import { Switch } from './Modal.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { colorOf } from '../../lib/habits.js'
import { formatMoney, halfLabel, pctText } from '../../lib/finance.js'
import { splitText } from '../../lib/budgetSplit.js'
import { expenseRule, nextOccurrence } from '../../lib/recurrence.js'
import { fmtShort, fromKey } from '../../lib/dates.js'

const NEG = 'text-rose-500 dark:text-rose-400'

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
export default function FixedExpenses({ rules, categories, currency, today, pending, plan, period, onNew, onEdit, onDelete, onToggle }) {
  const catById = new Map(categories.map((c) => [c.id, c]))
  const money = (c) => formatMoney(c, currency)
  const monthly = plan.month.fixed
  const half = period.type === 'biweekly' ? plan.halves[period.half - 1] : null

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="shrink-0 text-base font-medium">Gastos fijos</h2>
        {rules.length > 0 && (
          <span className="text-right text-xs tabular-nums muted">
            {money(monthly)}/mes{pending > 0 && ` · por cargar en el periodo: ${money(pending)}`}
          </span>
        )}
      </div>

      {monthly > 0 && (
        <div className="card space-y-2 px-4 py-3 text-xs tabular-nums">
          {plan.month.income === 0 ? (
            <p className="muted">Fijos: {money(monthly)}/mes. Agrega tus ingresos fijos para ver si caben en tu ingreso y en tu método {splitText(plan.split)}.</p>
          ) : (
            <PlanScope title="Al mes" scope={plan.month} money={money} />
          )}
          {half && plan.month.income > 0 && (half.fixed > 0 || half.income > 0) && (
            <div className="border-t border-stone-200 pt-2 dark:border-ink-700">
              <PlanScope title={halfLabel(period.half)} scope={half} money={money} />
            </div>
          )}
          <p className="muted">Se calcula con tus gastos fijos e ingresos fijos activos, aunque el día de cargo aún no llegue.{half ? ' Cada gasto e ingreso fijo cuenta entero en la quincena donde cae su día.' : ''}</p>
        </div>
      )}

      {rules.length === 0 ? (
        <div className="card px-5 py-6 text-center text-sm muted">
          <p>Alquiler, servicios, suscripciones… se descuentan solos el día que elijas.</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-emerald-600 hover:underline dark:text-emerald-400"><Plus size={15} />Agregar gasto fijo</button>
        </div>
      ) : (
        <ul className="space-y-2">
          {rules.map((r) => {
            const cat = catById.get(r.categoryId)
            const next = nextOccurrence(expenseRule(r), today)
            const meta = [cat?.name, `Día ${r.day}`, r.active ? (next ? `próximo ${fmtShort(fromKey(next.date))}` : '') : 'Pausado'].filter(Boolean).join(' · ')
            return (
              <li key={r.id} data-fin-id={r.id}>
                <div className={`card flex items-center gap-3 py-2.5 pl-4 pr-2 transition-opacity ${r.active ? '' : 'opacity-60'}`}>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf(cat?.color) }} aria-hidden="true" />
                  <button type="button" onClick={() => onEdit(r)} className="min-w-0 flex-1 text-left">
                    <span className="flex items-center gap-1.5 truncate text-sm font-medium"><Repeat size={12} className="shrink-0 muted" aria-hidden="true" />{r.name}</span>
                    <span className="block truncate text-xs muted">{meta}</span>
                  </button>
                  <span className="shrink-0 text-sm font-medium tabular-nums">−{money(r.amount)}</span>
                  <Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={`${r.active ? 'Pausar' : 'Activar'} ${r.name}`} className="mx-1" />
                  <button type="button" className="icon-btn hidden h-8 w-8 sm:inline-flex" onClick={() => onEdit(r)} aria-label={`Editar ${r.name}`}><Pencil size={15} /></button>
                  <HoldToDeleteButton className="icon-btn h-8 w-8 hover:!text-rose-500" onConfirm={() => onDelete(r)} label={`Eliminar ${r.name}`}
                    hint="Mantén pulsado para eliminar (los cargos ya registrados se quedan)"
                    confirmText={`¿Eliminar el gasto fijo "${r.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`} />
                </div>
              </li>
            )
          })}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 py-2.5 text-sm muted hover:border-stone-400 hover:text-stone-900 dark:border-ink-600 dark:hover:text-stone-100">
              <Plus size={16} />Nuevo gasto fijo
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
