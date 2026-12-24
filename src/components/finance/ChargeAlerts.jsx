import { formatMoney } from '../../lib/finance.js'
import { moneyLabel } from './MoneyFields.jsx'

const when = (days) => (days === 0 ? 'hoy' : days === 1 ? 'mañana' : `en ${days} días`)

// Cobros de los próximos días (upcomingCharges) y cuotas de deudas por vencer o vencidas (debtAlerts). Sin ninguno, no ocupa nada.
export default function ChargeAlerts({ charges, debts = [], base, onDebts }) {
  if (!charges.length && !debts.length) return null
  return (
    <ul aria-label="Cobros próximos" className="space-y-1 rounded-lg border border-warn/30 px-3 py-2 text-xs">
      {debts.map((c) => (
        <li key={`d-${c.id}`} className="flex items-start gap-2">
          <span aria-hidden="true" className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${c.days < 0 ? 'bg-danger' : 'bg-warn'}`} />
          <span className="min-w-0 break-words tabular-nums">
            La cuota de <button type="button" onClick={onDebts} className="font-medium text-accent hover:underline">{c.name}</button> {c.days < 0 ? `venció hace ${-c.days} día${c.days === -1 ? '' : 's'}${c.overdue > 1 ? ` (${c.overdue} cuotas vencidas)` : ''}` : `vence ${when(c.days)}`} · {c.currency === base ? formatMoney(c.amount, base) : `${moneyLabel(c.amount, c.currency)} (${formatMoney(c.base, base)})`}
          </span>
        </li>
      ))}
      {charges.map((c) => (
        <li key={c.id} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
          <span className="min-w-0 break-words tabular-nums">
            <span className="font-medium">{c.name}</span> se cobra {when(c.days)} · {c.currency === base ? formatMoney(c.amount, base) : `${moneyLabel(c.original, c.currency)} (${formatMoney(c.amount, base)})`}
          </span>
        </li>
      ))}
    </ul>
  )
}
