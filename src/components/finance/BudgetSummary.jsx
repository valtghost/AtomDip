import { SlidersHorizontal } from 'lucide-react'
import Fill from '../Fill.jsx'
import { formatMoney } from '../../lib/finance.js'
import { splitText } from '../../lib/budgetSplit.js'
import { tr } from '../../lib/i18n.js'

const OVER = 'rgb(var(--danger-text))' // la variante que se distingue sobre las tarjetas
const TOTAL = 'rgb(var(--accent))'
// Rayado para lo comprometido (gastos fijos aún por cargar): mismo color, más tenue.
const stripes = (c) => `repeating-linear-gradient(135deg, ${c} 0 3px, transparent 3px 6px)`

// Barra de progreso simple (CSS). value/max en centavos. `pending` (opcional) se dibuja a
// continuación de `value` como un tramo rayado y tenue: lo que aún se cargará.
export function Bar({ value, pending = 0, max, color, label }) {
  const over = max > 0 ? value > max : value > 0
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0
  const pendingOver = !over && (max > 0 ? value + pending > max : pending > 0)
  const pendingPct = pending > 0 ? (max > 0 ? Math.min(100 - pct, (pending / max) * 100) : 100 - pct) : 0
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
      className="relative h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
      {/* El rayado ocupa todo el carril y se corre hasta donde llega; lo gastado se pinta encima. Así nada cambia de ancho. */}
      {pendingPct > 0 && (
        <div className="bar-fill absolute inset-0 opacity-60" style={{ transform: `translate3d(${pct + pendingPct - 100}%, 0, 0)`, backgroundImage: stripes(pendingOver ? OVER : color) }} />
      )}
      <div className="absolute inset-0"><Fill pct={pct} color={over ? OVER : color} /></div>
    </div>
  )
}

// Muestra pequeña del rayado, para la leyenda "Por cargar".
function PendingSwatch({ color }) {
  return <span className="inline-block h-2 w-3 shrink-0 rounded-sm opacity-60" style={{ backgroundImage: stripes(color) }} aria-hidden="true" />
}

// Línea bajo cada barra: restante (o exceso) y, si hay gastos fijos por cargar, cuánto y qué queda libre.
// `remaining` = asignado − gastado (solo lo ya cargado); `pending` = gastos fijos por cargar.
function Status({ remaining, pending, color, money, suffix = '', overText }) {
  const free = remaining - pending
  const warn = remaining < 0 || free < 0
  const text = remaining < 0
    ? overText(-remaining)
    : free < 0
      ? tr('Con lo por cargar te excederías por {free}', { free: money(-free) })
      : pending > 0
        ? tr('Restan {free}{suffix} · {pending} comprometidos', { free: money(free), suffix, pending: money(pending) })
        : tr('Restan {remaining}{suffix}', { remaining: money(remaining), suffix })
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs tabular-nums">
      <p className={warn ? 'text-danger' : 'muted'}>{text}</p>
      {pending > 0 && (
        <p className="flex items-center gap-1.5 muted"><PendingSwatch color={color} />{tr('Por cargar: {pending}', { pending: money(pending) })}</p>
      )}
    </div>
  )
}

// Método de presupuesto (porcentajes del usuario, 50/30/20 por defecto): asignado vs gastado vs restante por bloque.
// La base es el ingreso ESPERADO del periodo (summary.total): abonos de ingresos fijos ya acreditados
// + los que aún llegan en el periodo + extras; el Disponible, en cambio, solo cuenta lo ya acreditado.
// "Gastado" es solo lo ya cargado; los gastos fijos activos que aún faltan en el periodo se muestran
// aparte como "Por cargar" (tramo rayado) y se descuentan de lo que queda libre en cada bloque.
// notes: { [bloque]: texto } bajo su barra (p. ej. las deudas de consumo en Gustos).
export default function BudgetSummary({ summary, currency, onEdit, notes = {} }) {
  const money = (c) => formatMoney(c, currency)
  const left = summary.total - summary.spent
  const pending = summary.pendingExpenses
  return (
    <div className="card space-y-5 px-5 py-4">
      <div>
        <div className="flex items-center gap-3">
          <h2 className="min-w-0 flex-1 section-title tabular-nums">{tr('Método {split}', { split: splitText(summary.split, ' / ') })}</h2>
          <span className="text-right text-xs tabular-nums muted">{tr('sobre {total}', { total: money(summary.total) })}</span>
          <button type="button" onClick={onEdit} className="icon-btn -my-2 -mr-2 h-11 w-11 shrink-0 sm:h-9 sm:w-9" aria-label={tr('Ajustar porcentajes del método')} title={tr('Ajustar porcentajes')}><SlidersHorizontal size={18} /></button>
        </div>
      </div>
      {(summary.expectedFixed > 0 || pending > 0) && (
        <p className="-mt-3 text-xs muted">{pending > 0 ? tr('Sobre tu ingreso esperado del periodo. Lo rayado son gastos fijos por cargar: ya cuentan en lo que te queda.') : tr('Sobre tu ingreso esperado del periodo.')}
        </p>
      )}

      {summary.total === 0 && (
        <p className="text-sm muted">{tr('Agrega tus ingresos fijos o un ingreso extra para calcular el reparto.')}</p>
      )}

      <ul className="space-y-4">
        {summary.blocks.map((b) => (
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
            <Bar value={b.spent} pending={b.pending} max={b.assigned} color={b.color} label={b.pending > 0 ? tr('{label}: gastado sobre asignado; {pending} por cargar', { label: b.label, pending: money(b.pending) }) : tr('{label}: gastado sobre asignado', { label: b.label })} />
            <Status remaining={b.remaining} pending={b.pending} color={b.color} money={money} overText={(x) => tr('Excedido por {x}', { x: money(x) })} />
            {notes[b.id] && <p className="text-xs tabular-nums">{notes[b.id]}</p>}
          </li>
        ))}
      </ul>

      <div className="space-y-1.5 pt-1">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">{tr('Total')}</span>
          <span className="tabular-nums">{money(summary.spent)} <span className="muted">/ {money(summary.total)}</span></span>
        </div>
        <Bar value={summary.spent} pending={pending} max={summary.total} color={TOTAL} label={pending > 0 ? tr('Total gastado sobre ingreso; {pending} por cargar', { pending: money(pending) }) : tr('Total gastado sobre ingreso')} />
        <Status
          remaining={left}
          pending={pending}
          color={TOTAL}
          money={money}
          suffix={summary.projected > 0 ? tr(' del ingreso esperado') : ''}
          overText={(x) => summary.projected > 0 ? tr('Gastaste {x} más de lo esperado', { x: money(x) }) : tr('Gastaste {x} más de lo que ingresó', { x: money(x) })}
        />
      </div>
    </div>
  )
}
