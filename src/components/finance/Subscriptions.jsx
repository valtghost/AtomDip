import { Plus } from 'lucide-react'
import { Row } from './FixedExpenses.jsx'
import { formatMoney } from '../../lib/finance.js'
import { subscriptions } from '../../lib/subs.js'

// Gastos fijos marcados como suscripción: mismo cargo automático, con su ciclo y sus totales.
export default function Subscriptions({ finance, today, onNew, onEdit, onDelete, onToggle }) {
  const money = (c) => formatMoney(c, finance.currency)
  const { list, monthly, yearly, active } = subscriptions(finance, today)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-medium">Suscripciones</h3>
        {active > 0 && <span className="text-xs tabular-nums muted">{money(monthly)}/mes · {money(yearly)} al año</span>}
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <p>Música, series, nube, gimnasio… Mensuales o anuales, se cobran solas y ves cuánto suman.</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-accent hover:underline"><Plus size={15} />Agregar suscripción</button>
        </div>
      ) : (
        <ul className="rows">
          {list.map(({ rule }) => <Row key={rule.id} r={rule} base={finance.currency} today={today} money={money} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} />)}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 rounded-b-2xl px-4 py-2.5 text-sm muted hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-ink-800 dark:hover:text-frost">
              <Plus size={16} />Nueva suscripción
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
