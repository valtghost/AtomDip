import { useMemo, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import MovementList from './MovementList.jsx'
import ExpandingSearch from '../ExpandingSearch.jsx'
import { useDebounced } from '../../lib/useDebounced.js'
import { Bar } from './BudgetSummary.jsx'
import { fieldCls, selectCls } from './Modal.jsx'
import { BLOCKS, blockOf, byDateDesc, filterMovements, formatMoney, groupByTag, NO_TAG, periodLabel, sumCents } from '../../lib/finance.js'
import { fromKey, toKey } from '../../lib/dates.js'
import { CurrencyBreakdown } from './MoneyFields.jsx'

const PRESETS = [
  ['period', 'Periodo seleccionado'],
  ['month', 'Este mes'],
  ['3m', 'Últimos 3 meses'],
  ['year', 'Este año'],
  ['all', 'Todo'],
  ['custom', 'Personalizado'],
]

function rangeFor(preset, today, period, custom) {
  const y = today.getFullYear()
  const m = today.getMonth()
  switch (preset) {
    case 'period': return { from: period.start, to: period.end }
    case 'month': return { from: toKey(new Date(y, m, 1)), to: toKey(new Date(y, m + 1, 0)) }
    case '3m': return { from: toKey(new Date(y, m - 2, 1)), to: toKey(new Date(y, m + 1, 0)) }
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` }
    case 'custom': return custom
    default: return { from: '', to: '' }
  }
}

// Historial con filtros, resumen por etiqueta y lista cronológica.
export default function FinanceHistory({ finance, hiddenTo = '', period, today, investments, onEdit, onDelete }) {
  const { currency } = finance
  const [preset, setPreset] = useState('period')
  const [custom, setCustom] = useState(() => ({ from: period.start, to: period.end }))
  const [kind, setKind] = useState('expenses')
  const [tag, setTag] = useState('')
  const [block, setBlock] = useState('')
  const [query, setQuery] = useState('')
  const search = useDebounced(query)
  const [more, setMore] = useState(false) // bloque y etiqueta, plegados

  const { from, to } = rangeFor(preset, today, period, custom)
  const { expenses, extras, incomes } = useMemo(
    () => filterMovements(finance, { from, to, kind, tag, block, query: search }),
    [finance, from, to, kind, tag, block, search]
  )
  const groups = useMemo(() => groupByTag(expenses), [expenses])
  const rows = useMemo(
    () => [
      ...expenses.map((item) => ({ kind: 'expense', item })),
      ...extras.map((item) => ({ kind: 'extra', item })),
      ...incomes.map((item) => ({ kind: 'income', item })),
    ].sort((a, b) => byDateDesc(a.item, b.item)),
    [expenses, extras, incomes]
  )
  const spent = sumCents(expenses)
  const earned = sumCents(extras) + sumCents(incomes)
  const money = (c) => formatMoney(c, currency)
  // Año archivado o borrado: ahí no es que falten datos, es que no se listan.
  const cut = hiddenTo
  const archived = !!cut && (!from || from <= cut)
  const allArchived = archived && !!to && to <= cut
  const hasFilters = kind !== 'expenses' || tag || block || query || preset !== 'period'

  const canMore = kind === 'expenses' || kind === 'all'
  const active = [block, tag].filter(Boolean).length
  const showMore = canMore && more

  const reset = () => { setPreset('period'); setKind('expenses'); setTag(''); setBlock(''); setQuery('') }
  // Solo las que tienen gastos: las demás no filtrarían nada.
  const tags = useMemo(() => groupByTag(finance.expenses).filter((g) => g.tag).map((g) => g.tag).sort((a, b) => a.localeCompare(b, 'es')), [finance.expenses])

  return (
    <div className="space-y-5">
      {/* escritorio (lg+): los filtros pasan a una barra horizontal (los grupos internos usan
          display: contents, así cada campo es una celda de la rejilla de 4 columnas) */}
      <div className="space-y-3 lg:grid lg:grid-cols-4 lg:items-end lg:gap-3 lg:space-y-0">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:contents">
          <label className="block space-y-1.5">
            <span className="text-xs muted">Rango</span>
            <select className={selectCls} value={preset} onChange={(e) => setPreset(e.target.value)}>
              {PRESETS.map(([k, l]) => <option key={k} value={k}>{k === 'period' ? `${l} (${periodLabel(period)})` : l}</option>)}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs muted">Tipo</span>
            <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="expenses">Gastos</option>
              <option value="extras">Ingresos extra</option>
              <option value="incomes">Abonos de ingresos fijos</option>
              <option value="all">Todos los movimientos</option>
            </select>
          </label>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-3 lg:contents">
            <label className="block space-y-1.5">
              <span className="text-xs muted">Desde</span>
              <input type="date" className={fieldCls} value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs muted">Hasta</span>
              <input type="date" className={fieldCls} value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </label>
          </div>
        )}

        {showMore && (
          <div className="grid grid-cols-2 gap-3 lg:contents">
            <label className="block space-y-1.5">
              <span className="text-xs muted">Bloque</span>
              <select className={selectCls} value={block} onChange={(e) => { setBlock(e.target.value) }}>
                <option value="">Todos</option>
                {BLOCKS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs muted">Etiqueta</span>
              <select className={selectCls} value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">Todas</option>
                {tags.map((t) => <option key={t} value={t}>{t}</option>)}
                <option value={NO_TAG}>Sin etiqueta</option>
              </select>
            </label>
          </div>
        )}

        <div className="flex items-center gap-3 lg:col-span-4">
        {canMore && <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="inline-flex min-h-9 items-center gap-1.5 text-xs muted hover:text-slate-900 dark:hover:text-frost"><SlidersHorizontal size={14} aria-hidden="true" />{more ? 'Menos filtros' : 'Bloque y etiqueta'}{active > 0 && ` (${active})`}</button>}
        {hasFilters && <button type="button" onClick={reset} className="min-h-9 text-xs muted hover:text-slate-900 dark:hover:text-frost">Limpiar filtros</button>}
        </div>
      </div>

      {/* escritorio (lg+): la lista de movimientos, ancha, a la izquierda; totales y resumen por
          etiqueta en una columna a su lado. En móvil este envoltorio no cambia nada (mismo espaciado). */}
      <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-x-8 lg:space-y-0">
        <div className="space-y-5 lg:col-start-2 lg:row-start-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs muted">Gastado</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums">{money(spent)}</p>
            </div>
            <div>
              <p className="text-xs muted">Ingresos</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-ok">{money(earned)}</p>
            </div>
          </div>

          <CurrencyBreakdown title="Gastos" list={expenses} base={currency} />
          <CurrencyBreakdown title="Ingresos" list={[...extras, ...incomes]} base={currency} />

          {groups.length > 0 && (
            <div className="card space-y-4 px-5 py-4">
              <h2 className="section-title">Por etiqueta</h2>
              <ul className="space-y-3.5">
                {groups.map((g) => {
                  const { label, color } = blockOf(g.block)
                  const name = g.tag || 'Sin etiqueta'
                  return (
                    <li key={name}>
                      <button type="button" aria-pressed={!!tag} title={tag ? 'Ver todas las etiquetas' : `Ver solo ${name}`} onClick={() => setTag(tag ? '' : g.tag || NO_TAG)} className="block w-full space-y-1.5 rounded-md text-left">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                          <span className="truncate font-medium">{name}</span>
                          <span className="hidden shrink-0 text-xs muted sm:inline">{label} · {g.count} mov.</span>
                        </span>
                        <span className="shrink-0 tabular-nums">{money(g.total)} <span className="text-xs muted">{g.pct.toFixed(1).replace('.', ',')}%</span></span>
                      </div>
                      <Bar value={g.total} max={spent} color={color} label={`${name}: ${g.pct.toFixed(1)}% del gasto`} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="space-y-3 lg:col-start-1 lg:row-start-1">
          {/* búsqueda expandible: ocupa el espacio libre junto al título y se desenrolla hacia la izquierda */}
          <div className="flex items-center gap-3">
            <h2 className="shrink-0 section-title">Movimientos <span className="text-sm font-normal muted">({rows.length})</span></h2>
            <ExpandingSearch value={query} onChange={setQuery} className="min-w-0 flex-1" />
          </div>
          {archived && <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">Archivado: el detalle hasta el {fromKey(cut).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })} no se lista. El resumen, y reabrirlo si no lo borraste, está en Estadísticas › Año.</p>}
          <MovementList rows={rows} currency={currency} investments={investments} onEdit={onEdit} onDelete={onDelete} empty={allArchived ? 'Archivado.' : 'No hay movimientos con estos filtros. Prueba con otro rango o quita alguno.'} />
        </div>
      </div>
    </div>
  )
}
