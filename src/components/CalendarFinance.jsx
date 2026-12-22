import { ChevronRight } from 'lucide-react'
import { dayBalance } from '../lib/calendarFinance.js'
import { formatMoney } from '../lib/finance.js'

// Finanzas dentro del Calendario (solo lectura). Los hábitos son círculos y etiquetas con fondo; las
// finanzas, triángulos y texto sin fondo: ▲ verde = ingreso, ▼ ámbar = gasto (se distinguen también
// sin color). Relleno = registrado; solo contorno = programado.

const signed = (x, currency, short) => `${x.kind === 'income' ? '+' : '−'}${formatMoney(x.amount, currency, short)}`

function Mark({ item, className = 'h-2 w-2' }) {
  const income = item.kind === 'income'
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 ${income ? 'text-emerald-500' : 'text-amber-600 dark:text-amber-400'} ${className}`}
      fill={item.scheduled ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d={income ? 'M5 1.5 9 8.5H1Z' : 'M5 8.5 1 1.5H9Z'} />
    </svg>
  )
}

// Mes en móvil: hasta 3 marcas, o 2 y «+N».
export function FinanceMarks({ items, className = '' }) {
  const shown = items.length > 3 ? 2 : items.length
  return (
    <span aria-hidden="true" className={`flex items-center justify-center gap-0.5 ${className}`}>
      {items.slice(0, shown).map((x) => <Mark key={x.key} item={x} />)}
      {items.length > shown && <span className="text-[9px] leading-none muted">+{items.length - shown}</span>}
    </span>
  )
}

// Líneas compactas: `max` visibles (`maxLg` desde lg), con «+N» en la última. `amounts` añade el
// monto debajo del nombre (vista semana, desde sm).
export function FinanceLines({ items, max = Infinity, maxLg = max, amounts = false, currency, className = '' }) {
  const n = items.length
  return (
    <span aria-hidden="true" className={`w-full flex-col ${amounts ? 'gap-1' : 'gap-0.5'} ${className}`}>
      {items.slice(0, Math.max(max, maxLg)).map((x, i) => (
        <span key={x.key} className={`w-full items-start gap-1 px-0.5 text-left text-[10px] leading-tight text-stone-600 dark:text-stone-300 sm:text-[11px] lg:text-[.6875rem] ${i >= max ? 'hidden lg:flex' : 'flex'}`}>
          <Mark item={x} className="mt-[.2em] h-[.7em] w-[.7em]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{x.name}</span>
            {amounts && <span className="hidden truncate tabular-nums muted sm:block">{signed(x, currency, true)}</span>}
          </span>
          {i === max - 1 && n > max && <span className={`shrink-0 muted ${maxLg > max ? 'lg:hidden' : ''}`}>+{n - max}</span>}
          {i === maxLg - 1 && maxLg > max && n > maxLg && <span className="shrink-0 muted">+{n - maxLg}</span>}
        </span>
      ))}
    </span>
  )
}

const typeLabel = (x) => (x.source === 'fixed' ? (x.kind === 'income' ? 'Ingreso fijo' : 'Gasto fijo') : x.source === 'extra' ? 'Ingreso extra' : 'Gasto')

// Detalle del día: cada fila lleva a Finanzas (onOpen). Sin casilla ni borrar.
export function FinanceDayList({ items, currency, onOpen }) {
  if (!items.length) return <div className="card px-5 py-5 text-center text-sm muted">Sin movimientos este día.</div>
  const balance = dayBalance(items)
  return (
    <>
      <ul className="habit-list space-y-2">
        {items.map((x, i) => (
          <li key={x.key} className="fade-up" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
            <button type="button" onClick={() => onOpen(x)} title="Ver en Finanzas"
              className="card flex w-full items-center gap-3 py-2.5 pl-4 pr-2.5 text-left hover:border-stone-300 dark:hover:border-ink-600">
              <Mark item={x} className="h-3 w-3" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium">{x.name}</span>
                <span className="block text-xs muted">{typeLabel(x)} · {x.scheduled ? 'Programado' : 'Registrado'}</span>
              </span>
              <span className={`shrink-0 text-sm font-medium tabular-nums ${x.kind === 'income' ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>{signed(x, currency)}</span>
              <ChevronRight size={14} className="shrink-0 muted" aria-hidden="true" />
              <span className="sr-only">Ver en Finanzas</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > 1 && (
        <p className="flex justify-between gap-3 px-4 text-xs muted">
          <span>Balance del día</span>
          <span className="font-medium tabular-nums">{balance > 0 ? '+' : balance < 0 ? '−' : ''}{formatMoney(Math.abs(balance), currency)}</span>
        </p>
      )}
    </>
  )
}
