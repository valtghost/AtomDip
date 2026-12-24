import { formatMoney } from '../../lib/finance.js'
import { balances } from '../../lib/fx.js'
import { tr } from '../../lib/i18n.js'

// Saldo de cada moneda por separado (nunca se suman entre sí) y, debajo, el total en la principal.
export default function Balances({ finance, period, total }) {
  const base = finance.currency
  const rows = balances(finance, period)
  if (!rows.some((r) => r.currency !== base && (r.in || r.out))) return null
  return (
    <section aria-label={tr('Saldo por moneda')} className="card px-4 py-3">
      <h2 className="text-sm muted">{tr('Saldo por moneda en este periodo')}</h2>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.currency} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-sm">{r.currency}<span className="ml-2 text-xs tabular-nums muted">+{formatMoney(r.in, r.currency)} · −{formatMoney(r.out, r.currency)}</span></span>
            <span className={`text-sm font-semibold tabular-nums ${r.net < 0 ? 'text-danger' : ''}`}>{formatMoney(r.net, r.currency)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap justify-between gap-x-3 border-t border-slate-200 pt-2 text-xs dark:border-ink-700">
        <span className="muted">{tr('Total en {base}, con el tipo de cada operación', { base })}</span>
        <span className="font-medium tabular-nums">{formatMoney(total, base)}</span>
      </p>
    </section>
  )
}
