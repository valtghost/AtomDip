import { formatMoney } from '../../lib/finance.js'

// Barra de progreso simple (CSS). value/max en centavos.
export function Bar({ value, max, color, label }) {
  const over = max > 0 ? value > max : value > 0
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
      className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-ink-700">
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: over ? '#fb7185' : color }} />
    </div>
  )
}

// Método 50/30/20: asignado vs gastado vs restante por bloque.
// La base es el ingreso ESPERADO del periodo (summary.total): con días de pago incluye también los
// pagos programados que aún no llegan; el Disponible, en cambio, solo cuenta lo ya acreditado.
export default function BudgetSummary({ summary, currency }) {
  const money = (c) => formatMoney(c, currency)
  const left = summary.total - summary.spent
  return (
    <div className="card space-y-5 px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-medium">Método 50 / 30 / 20</h2>
        <span className="text-xs muted">sobre {money(summary.total)}</span>
      </div>
      {summary.mode === 'scheduled' && summary.total > 0 && (
        <p className="-mt-3 text-xs muted">
          Base: ingreso esperado del periodo (pagos de ingreso fijo{summary.projected > 0 ? ', incluidos los que aún no llegan,' : ''} + extras).
        </p>
      )}

      {summary.total === 0 && (
        <p className="text-sm muted">Registra tu ingreso fijo o un ingreso extra para calcular el reparto.</p>
      )}

      <ul className="space-y-4">
        {summary.blocks.map((b) => {
          const over = b.remaining < 0
          return (
            <li key={b.id} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                  <span className="font-medium">{b.label}</span>
                  <span className="text-xs muted">{b.pct}%</span>
                </span>
                <span className="tabular-nums">
                  {money(b.spent)} <span className="muted">/ {money(b.assigned)}</span>
                </span>
              </div>
              <Bar value={b.spent} max={b.assigned} color={b.color} label={`${b.label}: gastado sobre asignado`} />
              <p className={`text-xs tabular-nums ${over ? 'text-rose-500 dark:text-rose-400' : 'muted'}`}>
                {over ? `Excedido por ${money(-b.remaining)}` : `Restan ${money(b.remaining)}`}
              </p>
            </li>
          )
        })}
      </ul>

      <div className="space-y-1.5 border-t border-stone-200 pt-4 dark:border-ink-700">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">Total</span>
          <span className="tabular-nums">{money(summary.spent)} <span className="muted">/ {money(summary.total)}</span></span>
        </div>
        <Bar value={summary.spent} max={summary.total} color="#10b981" label="Total gastado sobre ingreso" />
        <p className={`text-xs tabular-nums ${left < 0 ? 'text-rose-500 dark:text-rose-400' : 'muted'}`}>
          {left < 0
            ? `Gastaste ${money(-left)} más de lo ${summary.projected > 0 ? 'esperado' : 'que ingresó'}`
            : `Restan ${money(left)}${summary.projected > 0 ? ' del ingreso esperado' : ''}`}
        </p>
      </div>
    </div>
  )
}
