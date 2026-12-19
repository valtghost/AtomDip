import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, Settings2, Tags } from 'lucide-react'
import BudgetSummary from './finance/BudgetSummary.jsx'
import MovementList from './finance/MovementList.jsx'
import MovementModal from './finance/MovementModal.jsx'
import IncomeModal from './finance/IncomeModal.jsx'
import CategoryManager from './finance/CategoryManager.jsx'
import FinanceHistory from './finance/FinanceHistory.jsx'
import { Segmented } from './finance/Modal.jsx'
import { byDateDesc, formatMoney, inPeriod, periodLabel, periodOf, periodSummary, shiftPeriod } from '../lib/finance.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

export default function FinanceView({ fin }) {
  const { finance } = fin
  const today = useToday()
  const [anchor, setAnchor] = useState(null) // null = periodo actual
  const [view, setView] = useState('summary') // 'summary' | 'history'
  const [modal, setModal] = useState(null) // { type: 'expense'|'extra'|'income'|'categories', item? }

  const period = useMemo(() => periodOf(finance.period, anchor || today), [finance.period, anchor, today])
  const summary = useMemo(() => periodSummary(finance, period), [finance, period])
  const isCurrent = inPeriod(toKey(today), period)
  const money = (c) => formatMoney(c, finance.currency)

  const move = (dir) => setAnchor(fromKey(shiftPeriod(period, dir).start))
  const defaultDate = isCurrent ? toKey(today) : period.start

  const openEdit = (kind, item) => setModal({ type: kind, item })
  const askDelete = (kind, item) => {
    const label = item.description || (kind === 'extra' ? 'este ingreso extra' : 'este gasto')
    if (!window.confirm(`¿Eliminar "${label}" (${money(item.amount)})?`)) return
    kind === 'extra' ? fin.deleteExtra(item.id) : fin.deleteExpense(item.id)
  }

  const expenseRows = useMemo(() => [...summary.expenses].sort(byDateDesc).map((item) => ({ kind: 'expense', item })), [summary.expenses])
  const extraRows = useMemo(() => [...summary.extras].sort(byDateDesc).map((item) => ({ kind: 'extra', item })), [summary.extras])

  const fixedNote = finance.incomeMonthly === 0
    ? 'Sin registrar'
    : finance.period === 'biweekly'
      ? `Mitad de ${money(finance.incomeMonthly)}/mes`
      : 'Mensual'

  return (
    <section className="space-y-6 pb-20 sm:pb-16">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm muted">Finanzas · {finance.period === 'biweekly' ? 'Quincena' : 'Mes'}{isCurrent ? ' actual' : ''}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{periodLabel(period)}</h1>
        </div>
        <div className="flex items-center gap-1">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Periodo anterior"><ChevronLeft size={18} /></button>
          <button className="rounded-lg px-2.5 py-1.5 text-sm muted hover:bg-stone-100 disabled:opacity-40 dark:hover:bg-ink-700" onClick={() => setAnchor(null)} disabled={isCurrent && !anchor}>Actual</button>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Periodo siguiente"><ChevronRight size={18} /></button>
        </div>
      </div>

      <Segmented label="Sección de finanzas" className="sm:max-w-xs" options={[['summary', 'Resumen'], ['history', 'Historial']]} value={view} onChange={setView} />

      {view === 'summary' ? (
        <>
          <div className="card px-5 py-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm muted">{isCurrent ? 'Disponible actual' : 'Disponible en este periodo'}</p>
                <p className={`mt-1 text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${summary.available < 0 ? 'text-rose-500 dark:text-rose-400' : ''}`}>{money(summary.available)}</p>
              </div>
              <button className="icon-btn" onClick={() => setModal({ type: 'income' })} aria-label="Editar ingreso fijo y moneda" title="Ingreso fijo y moneda"><Settings2 size={18} /></button>
            </div>
            <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-stone-200 pt-4 text-sm dark:border-ink-700">
              <div className="min-w-0">
                <dt className="text-xs muted">Ingreso fijo</dt>
                <dd className="mt-0.5 truncate font-medium tabular-nums">{money(summary.fixed)}</dd>
                <dd className="truncate text-[11px] muted">{fixedNote}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs muted">Extras</dt>
                <dd className="mt-0.5 truncate font-medium tabular-nums text-emerald-600 dark:text-emerald-400">+{money(summary.extraTotal)}</dd>
                <dd className="text-[11px] muted">{summary.extras.length} mov.</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs muted">Gastos</dt>
                <dd className="mt-0.5 truncate font-medium tabular-nums">−{money(summary.spent)}</dd>
                <dd className="text-[11px] muted">{summary.expenses.length} mov.</dd>
              </div>
            </dl>
            {finance.incomeMonthly === 0 && (
              <button onClick={() => setModal({ type: 'income' })} className="mt-4 text-sm text-emerald-600 hover:underline dark:text-emerald-400">Registrar ingreso fijo</button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={() => setModal({ type: 'expense' })} className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400">
              <Minus size={16} strokeWidth={2.5} />Gasto
            </button>
            <button onClick={() => setModal({ type: 'extra' })} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-100 dark:border-ink-600 dark:hover:bg-ink-800">
              <Plus size={16} strokeWidth={2.5} />Ingreso extra
            </button>
            <button onClick={() => setModal({ type: 'categories' })} className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm muted hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-ink-700 dark:hover:text-stone-100">
              <Tags size={16} />Categorías
            </button>
          </div>

          <BudgetSummary summary={summary} currency={finance.currency} />

          <div className="space-y-3">
            <h2 className="text-base font-medium">Gastos del periodo</h2>
            <MovementList rows={expenseRows} categories={finance.categories} currency={finance.currency} onEdit={openEdit} onDelete={askDelete} empty="Sin gastos en este periodo." />
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-medium">Ingresos extra del periodo</h2>
            <MovementList rows={extraRows} categories={finance.categories} currency={finance.currency} onEdit={openEdit} onDelete={askDelete} empty="Sin ingresos extra en este periodo. Se suman solos a tu disponible según su fecha." />
          </div>
        </>
      ) : (
        <FinanceHistory finance={finance} period={period} today={today} onEdit={openEdit} onDelete={askDelete} />
      )}

      {/* Selector de periodo: fijo abajo, por encima de la barra de navegación móvil. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 sm:bottom-6">
        <div role="radiogroup" aria-label="Periodo de cálculo" className="pointer-events-auto flex rounded-xl border border-stone-200 bg-white/90 p-1 text-sm shadow-lg backdrop-blur dark:border-ink-700 dark:bg-ink-900/90">
          {[['biweekly', 'Quincenal'], ['monthly', 'Mensual']].map(([k, l]) => (
            <button key={k} role="radio" aria-checked={finance.period === k} onClick={() => fin.setPeriodType(k)}
              className={`rounded-lg px-5 py-1.5 ${finance.period === k ? 'bg-emerald-500 font-medium text-ink-950' : 'muted hover:text-stone-900 dark:hover:text-stone-100'}`}>{l}</button>
          ))}
        </div>
      </div>

      {(modal?.type === 'expense' || modal?.type === 'extra') && (
        <MovementModal
          kind={modal.type}
          item={modal.item}
          defaultDate={defaultDate}
          categories={finance.categories}
          currency={finance.currency}
          onSave={modal.type === 'expense' ? fin.saveExpense : fin.saveExtra}
          onDelete={modal.type === 'expense' ? fin.deleteExpense : fin.deleteExtra}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'income' && (
        <IncomeModal
          incomeMonthly={finance.incomeMonthly}
          currency={finance.currency}
          defaultUnit={finance.period}
          onSave={({ incomeMonthly, currency }) => { fin.setIncome(incomeMonthly); fin.setCurrency(currency) }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'categories' && (
        <CategoryManager categories={finance.categories} expenses={finance.expenses} onSave={fin.saveCategory} onDelete={fin.deleteCategory} onClose={() => setModal(null)} />
      )}
    </section>
  )
}
