import { Pencil, TrendingUp, Wallet } from 'lucide-react'
import { AutoBadge } from './Modal.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { colorOf } from '../../lib/habits.js'
import { formatMoney } from '../../lib/finance.js'
import { fmtShort, fromKey } from '../../lib/dates.js'

// Lista de movimientos. Cada elemento: { kind: 'expense'|'extra'|'income', item }.
// Los generados por una regla recurrente (item.ruleId) llevan la etiqueta "Automático".
export default function MovementList({ rows, categories, currency, onEdit, onDelete, empty }) {
  if (!rows.length) return <div className="card px-5 py-8 text-center text-sm muted">{empty}</div>
  const catById = new Map(categories.map((c) => [c.id, c]))
  return (
    <ul className="space-y-2">
      {rows.map(({ kind, item }, i) => {
        const isIncome = kind === 'income'
        const isExtra = kind === 'extra' || isIncome
        const cat = catById.get(item.categoryId)
        const color = colorOf(cat?.color)
        const kindLabel = isIncome ? 'Ingreso fijo' : 'Ingreso extra'
        const title = item.description || (isExtra ? kindLabel : cat?.name || 'Gasto')
        const meta = [isExtra ? kindLabel : cat?.name, fmtShort(fromKey(item.date))].filter(Boolean).join(' · ')
        return (
          <li key={`${kind}-${item.id}`} data-fin-id={item.id} className="fade-up" style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
            <div className="card flex items-center gap-3 py-2.5 pl-4 pr-2">
              {isIncome
                ? <Wallet size={14} className="shrink-0 text-emerald-500" aria-hidden="true" />
                : isExtra
                ? <TrendingUp size={14} className="shrink-0 text-emerald-500" aria-hidden="true" />
                : <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
              <button type="button" onClick={() => onEdit(kind, item)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-medium">{title}{item.ruleId && <AutoBadge />}</span>
                <span className="block truncate text-xs muted">{meta}</span>
              </button>
              <span className={`shrink-0 text-sm font-medium tabular-nums ${isExtra ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
                {isExtra ? '+' : '−'}{formatMoney(item.amount, currency)}
              </span>
              <button type="button" className="icon-btn hidden h-8 w-8 sm:inline-flex" onClick={() => onEdit(kind, item)} aria-label={`Editar ${title}`}><Pencil size={15} /></button>
              <HoldToDeleteButton className="icon-btn h-8 w-8 hover:!text-rose-500" onConfirm={() => onDelete(kind, item)} label={`Eliminar ${title}`}
                hint={item.ruleId ? 'Mantén pulsado para eliminar (automático: no se volverá a generar)' : undefined}
                confirmText={`¿Eliminar "${title}" (${formatMoney(item.amount, currency)})?${item.ruleId ? '\nEs un movimiento automático: no se volverá a generar.' : ''}`} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
