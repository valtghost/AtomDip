import { formatMoney } from '../../lib/finance.js'
import { moneyLabel } from './MoneyFields.jsx'
import { tr, trn } from '../../lib/i18n.js'

const when = (days) => (days === 0 ? tr('hoy') : days === 1 ? tr('mañana') : tr('en {days} días', { days }))

// Cobros de los próximos días (upcomingCharges) y cuotas de deudas por vencer o vencidas (debtAlerts). Sin ninguno, no ocupa nada.
export default function ChargeAlerts({ charges, debts = [], base, onDebts }) {
  if (!charges.length && !debts.length) return null
  return (
    <ul aria-label={tr('Cobros próximos')} className="space-y-1 rounded-lg border border-warn/30 px-3 py-2 text-xs">
      {debts.map((c) => (
        <li key={`d-${c.id}`} className="flex items-start gap-2">
          <span aria-hidden="true" className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${c.days < 0 ? 'bg-danger' : 'bg-warn'}`} />
          <span className="min-w-0 break-words tabular-nums">{tr('La cuota de')}{' '}<button type="button" onClick={onDebts} className="font-medium text-accent hover:underline">{c.name}</button> {c.days < 0 ? (c.overdue > 1 ? trn(-c.days, 'venció hace {n} día ({overdue} cuotas vencidas)', 'venció hace {n} días ({overdue} cuotas vencidas)', { overdue: c.overdue }) : trn(-c.days, 'venció hace {n} día', 'venció hace {n} días')) : tr('vence {days}', { days: when(c.days) })} · {c.currency === base ? formatMoney(c.amount, base) : `${moneyLabel(c.amount, c.currency)} (${formatMoney(c.base, base)})`}
          </span>
        </li>
      ))}
      {charges.map((c) => (
        <li key={c.id} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />
          <span className="min-w-0 break-words tabular-nums">
            <span className="font-medium">{c.name}</span>{' '}{tr('se cobra {days} · {x}', { days: when(c.days), x: c.currency === base ? formatMoney(c.amount, base) : `${moneyLabel(c.original, c.currency)} (${formatMoney(c.amount, base)})` })}
          </span>
        </li>
      ))}
    </ul>
  )
}
