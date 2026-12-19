import { Pencil, Plus, Repeat, Trash2 } from 'lucide-react'
import { Switch } from './Modal.jsx'
import { colorOf } from '../../lib/habits.js'
import { formatMoney } from '../../lib/finance.js'
import { expenseRule, nextOccurrence } from '../../lib/recurrence.js'
import { fmtShort, fromKey } from '../../lib/dates.js'

// Lista de gastos fijos recurrentes con interruptor, editar y eliminar.
export default function FixedExpenses({ rules, categories, currency, today, pending, onNew, onEdit, onDelete, onToggle }) {
  const catById = new Map(categories.map((c) => [c.id, c]))
  const money = (c) => formatMoney(c, currency)
  const monthly = rules.filter((r) => r.active).reduce((a, r) => a + r.amount, 0)

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-medium">Gastos fijos</h2>
        {rules.length > 0 && (
          <span className="text-xs tabular-nums muted">
            {money(monthly)}/mes{pending > 0 && ` · por cargar en el periodo: ${money(pending)}`}
          </span>
        )}
      </div>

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
              <li key={r.id}>
                <div className={`card flex items-center gap-3 py-2.5 pl-4 pr-2 transition-opacity ${r.active ? '' : 'opacity-60'}`}>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf(cat?.color) }} aria-hidden="true" />
                  <button type="button" onClick={() => onEdit(r)} className="min-w-0 flex-1 text-left">
                    <span className="flex items-center gap-1.5 truncate text-sm font-medium"><Repeat size={12} className="shrink-0 muted" aria-hidden="true" />{r.name}</span>
                    <span className="block truncate text-xs muted">{meta}</span>
                  </button>
                  <span className="shrink-0 text-sm font-medium tabular-nums">−{money(r.amount)}</span>
                  <Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={`${r.active ? 'Pausar' : 'Activar'} ${r.name}`} className="mx-1" />
                  <button type="button" className="icon-btn hidden h-8 w-8 sm:inline-flex" onClick={() => onEdit(r)} aria-label={`Editar ${r.name}`}><Pencil size={15} /></button>
                  <button type="button" className="icon-btn h-8 w-8 hover:!text-rose-500" onClick={() => onDelete(r)} aria-label={`Eliminar ${r.name}`}><Trash2 size={15} /></button>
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
