import { blockOf, BLOCKS, formatMoney } from '../../lib/finance.js'
import { fixedPayments } from '../../lib/subs.js'
import { moneyLabel } from './MoneyFields.jsx'

// Subsección «Suscripciones y pagos fijos»: lo comprometido al mes y, debajo, las dos listas (children).
export default function Committed({ finance, today, children }) {
  const money = (c) => formatMoney(c, finance.currency)
  const { monthly, byBlock, by, active } = fixedPayments(finance, today)
  const foreign = by.some((c) => c.currency !== finance.currency)
  return (
    <section aria-labelledby="committed" className="space-y-4">
      <h2 id="committed" className="section-title">Suscripciones y pagos fijos</h2>
      {active > 0 && (
        <div className="card space-y-2 px-4 py-3">
          <p className="text-xs muted">Comprometido al mes</p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">{money(monthly)}</p>
          <dl className="space-y-0.5 text-xs tabular-nums">
            {BLOCKS.filter((b) => byBlock[b.id]).map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 muted"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: blockOf(b.id).color }} />{b.label}</dt>
                <dd>{money(byBlock[b.id])}</dd>
              </div>
            ))}
          </dl>
          {foreign && (
            <p className="text-xs tabular-nums muted">Por moneda: {by.map((c) => (c.currency === finance.currency ? money(c.base) : `${moneyLabel(c.monthly, c.currency)} (${money(c.base)})`)).join(' · ')}</p>
          )}
          <p className="text-[11px] muted">Lo anual cuenta 1/12 al mes. Los pausados no cuentan.</p>
        </div>
      )}
      {children}
    </section>
  )
}
