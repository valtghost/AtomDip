import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, Tags } from 'lucide-react'
import BudgetSummary from './finance/BudgetSummary.jsx'
import BudgetSplitModal from './finance/BudgetSplitModal.jsx'
import MovementList from './finance/MovementList.jsx'
import MovementModal from './finance/MovementModal.jsx'
import CurrencyModal from './finance/CurrencyModal.jsx'
import FixedIncomes from './finance/FixedIncomes.jsx'
import FixedIncomeModal from './finance/FixedIncomeModal.jsx'
import CategoryManager from './finance/CategoryManager.jsx'
import FinanceHistory from './finance/FinanceHistory.jsx'
import FixedExpenses from './finance/FixedExpenses.jsx'
import FixedExpenseModal from './finance/FixedExpenseModal.jsx'
import { Segmented } from './finance/Modal.jsx'
import PillGroup from './SlidingPill.jsx'
import { byDateDesc, fixedPlan, formatMoney, inPeriod, periodLabel, periodOf, periodSummary, shiftPeriod } from '../lib/finance.js'
import { DEFAULT_SPLIT } from '../lib/budgetSplit.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

const NEG = 'text-rose-500 dark:text-rose-400'

// Bajo el Disponible actual: lo que quedaría al descontar los gastos fijos que aún se cargarán en el
// periodo (y al sumar los abonos de ingresos fijos que aún llegan). No cambia el Disponible actual.
function Projection({ summary, money }) {
  const { pendingExpenses: pending, projected: incoming, projectedAvailable, closingAvailable: closing, fixedOver } = summary
  const fixedExceeds = closing < 0 && fixedOver > 0
  if (!pending && !incoming && !fixedExceeds) return null
  const row = (label, value, note) => (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className="muted">{label}</span>
      <span className={`font-medium tabular-nums ${value < 0 ? NEG : ''}`}>{money(value)}</span>
      <span className="text-xs muted">{note}</span>
    </div>
  )
  return (
    <div className="mt-2 space-y-0.5 text-sm">
      {pending > 0 && row('Disponible proyectado', projectedAvailable, `tras ${money(pending)} de gastos fijos por cargar`)}
      {incoming > 0 && row('Al cierre del periodo', closing, `+${money(incoming)} de ingreso por llegar${pending > 0 ? ` − ${money(pending)} fijos` : ''}`)}
      {closing < 0 ? (
        <p className={`text-xs ${NEG}`}>
          {fixedExceeds
            ? `Tus gastos fijos superan tus ingresos del periodo en ${money(fixedOver)}.`
            : `Con los gastos fijos por cargar, al cierre te faltarían ${money(-closing)}.`}
        </p>
      ) : projectedAvailable < 0 && incoming > 0 ? (
        <p className="text-xs muted">Se cubre con el ingreso que aún llega en el periodo.</p>
      ) : null}
    </div>
  )
}

// `focus` ({ id, date }): movimiento o regla abierto desde el Calendario. Se muestra el periodo de esa
// fecha, se lleva la fila a la vista y se resalta un momento; `onFocused` avisa de que ya se atendió.
export default function FinanceView({ fin, focus, onFocused }) {
  const { finance } = fin
  const today = useToday()
  const [anchor, setAnchor] = useState(() => (focus ? fromKey(focus.date) : null)) // null = periodo actual
  const [view, setView] = useState('summary') // 'summary' | 'history'
  const [modal, setModal] = useState(null) // { type: 'expense'|'extra'|'income'|'currency'|'fixedIncome'|'fixed'|'categories'|'split', item?, draft? }
  const todayKey = toKey(today)

  const period = useMemo(() => periodOf(finance.period, anchor || today), [finance.period, anchor, today])
  const rootRef = useRef(null)
  useEffect(() => {
    if (!focus) return
    // Si Finanzas ya estaba montada (vuelta rápida entre pestañas), primero cambia de periodo y de vista.
    if (view !== 'summary') return setView('summary')
    if (!inPeriod(focus.date, period)) return setAnchor(fromKey(focus.date))
    const row = rootRef.current?.querySelector(`[data-fin-id="${CSS.escape(focus.id)}"]`)
    if (row) {
      row.scrollIntoView({ block: 'center' })
      row.querySelector('button')?.focus({ preventScroll: true })
      row.classList.add('finance-focus')
      setTimeout(() => row.classList.remove('finance-focus'), 2400) // algo más que la animación (index.css)
    }
    onFocused()
  }, [focus, view, period, onFocused])

  const summary = useMemo(() => periodSummary(finance, period, todayKey), [finance, period, todayKey])
  const isCurrent = inPeriod(todayKey, period)
  const plan = useMemo(() => fixedPlan(finance), [finance])
  const hasIncomes = finance.fixedIncomes.length > 0
  const money = (c) => formatMoney(c, finance.currency)

  // Editor de porcentajes: montos según el ingreso esperado del MES actual, también en vista quincenal.
  const monthPeriod = periodOf('monthly', today)

  const move = (dir) => setAnchor(fromKey(shiftPeriod(period, dir).start))
  const defaultDate = isCurrent ? toKey(today) : period.start

  const openEdit = (kind, item) => setModal({ type: kind, item })
  const deleteFns = { extra: fin.deleteExtra, income: fin.deleteIncomeMovement, expense: fin.deleteExpense }
  // hold-to-delete: la confirmación es mantener pulsada la papelera (HoldToDeleteButton); los avisos
  // que antes iban en el window.confirm están en la pista del botón (MovementList, FixedIncomes...).
  const askDelete = (kind, item) => deleteFns[kind](item.id)
  const askDeleteIncome = (rule) => fin.deleteFixedIncome(rule.id)
  // Duplicar: abre "Nuevo ingreso fijo" con los mismos datos para cambiar solo lo necesario (p. ej. el día).
  const duplicateIncome = (rule) => setModal({ type: 'fixedIncome', draft: { name: `${rule.name} (copia)`.slice(0, 60), amount: rule.amount, day: rule.day } })
  const askDeleteFixed = (rule) => fin.deleteFixedExpense(rule.id)

  const expenseRows = useMemo(() => [...summary.expenses].sort(byDateDesc).map((item) => ({ kind: 'expense', item })), [summary.expenses])
  const incomeRows = useMemo(
    () => [...summary.extras.map((item) => ({ kind: 'extra', item })), ...summary.incomes.map((item) => ({ kind: 'income', item }))].sort((a, b) => byDateDesc(a.item, b.item)),
    [summary.extras, summary.incomes]
  )

  // Nota bajo los ingresos fijos: explica de dónde sale la cifra.
  const fixedNote = summary.projected > 0
    ? `de ${money(summary.expectedFixed)} esperado`
    : summary.incomes.length ? `${summary.incomes.length} abono(s)`
    : hasIncomes ? 'Sin abonos' : 'Sin registrar'

  // Selector Quincenal/Mensual: pastilla deslizante (SlidingPill) + imán de grupo (la barra se acerca
  // al cursor y las etiquetas algo más). Se usa flotante (< lg) o en línea (lg+); solo uno es visible.
  const periodPicker = (className = '') => (
    <PillGroup index={finance.period === 'biweekly' ? 0 : 1} pillClassName="rounded-lg bg-emerald-500" data-magnet="group"
      role="radiogroup" aria-label="Periodo de cálculo" className={`flex rounded-xl border border-stone-200 bg-white/90 p-1 text-sm dark:border-ink-700 dark:bg-ink-900/90 ${className}`}>
      {[['biweekly', 'Quincenal'], ['monthly', 'Mensual']].map(([k, l]) => (
        <button key={k} role="radio" aria-checked={finance.period === k} onClick={() => fin.setPeriodType(k)}
          className={`relative rounded-lg px-5 py-1.5 ${finance.period === k ? 'font-medium text-ink-950' : 'muted hover:text-stone-900 dark:hover:text-stone-100'}`}><span data-magnet-inner>{l}</span></button>
      ))}
    </PillGroup>
  )

  return (
    // Padding inferior: deja ver todo el contenido por encima del selector flotante de periodo
    // (y en móvil, también por encima de la barra de navegación y del área segura). Desde lg no flota.
    <section ref={rootRef} className="space-y-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-24 lg:pb-0">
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

      <div className="lg:flex lg:items-center lg:justify-between lg:gap-4">
        <Segmented magnet label="Sección de finanzas" className="sm:max-w-xs lg:flex-1" options={[['summary', 'Resumen'], ['history', 'Historial']]} value={view} onChange={setView} />
        {/* escritorio (lg+): el selector de periodo va aquí, alineado a la derecha del contenedor */}
        <div className="hidden lg:flex">{periodPicker()}</div>
      </div>

      {view === 'summary' ? (
        // escritorio (lg+): dos columnas. Izquierda: disponible, acciones y método de presupuesto; derecha: ingresos y
        // gastos fijos y movimientos del periodo. En móvil los envoltorios no cambian nada (mismo espaciado).
        <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
          <div className="min-w-0 space-y-6">
            <div className="card px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm muted">{isCurrent ? 'Disponible actual' : 'Disponible en este periodo'}</p>
                  <p className={`mt-1 text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${summary.available < 0 ? 'text-rose-500 dark:text-rose-400' : ''}`}>{money(summary.available)}</p>
                </div>
                <button type="button" onClick={() => setModal({ type: 'currency' })} aria-label={`Moneda: ${finance.currency}. Cambiar moneda`} title="Cambiar moneda"
                  className="rounded-lg border border-stone-200 px-2 py-1 text-xs font-medium tabular-nums muted hover:bg-stone-100 hover:text-stone-900 dark:border-ink-700 dark:hover:bg-ink-700 dark:hover:text-stone-100">{finance.currency}</button>
              </div>
              <Projection summary={summary} money={money} />

              <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-stone-200 pt-4 text-sm dark:border-ink-700">
                <div className="min-w-0">
                  <dt className="text-xs muted">Ingresos fijos</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums">{money(summary.fixed)}</dd>
                  <dd className="truncate text-[11px] muted lg:text-[.6875rem]">{fixedNote}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs muted">Extras</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums text-emerald-600 dark:text-emerald-400">+{money(summary.extraTotal)}</dd>
                  <dd className="text-[11px] muted lg:text-[.6875rem]">{summary.extras.length} mov.</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs muted">Gastos</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums">−{money(summary.spent)}</dd>
                  <dd className="text-[11px] muted lg:text-[.6875rem]">{summary.expenses.length} mov.</dd>
                </div>
              </dl>
              {!hasIncomes && (
                <button onClick={() => setModal({ type: 'fixedIncome' })} className="mt-4 text-sm text-emerald-600 hover:underline dark:text-emerald-400">Agregar ingreso fijo</button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {/* imán: data-magnet; el <span> interior se desplaza más */}
              <button data-magnet onClick={() => setModal({ type: 'expense' })} className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400">
                <span className="flex items-center gap-1.5"><Minus size={16} strokeWidth={2.5} />Gasto</span>
              </button>
              <button data-magnet onClick={() => setModal({ type: 'extra' })} className="flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-100 dark:border-ink-600 dark:hover:bg-ink-800">
                <span className="flex items-center gap-1.5"><Plus size={16} strokeWidth={2.5} />Ingreso extra</span>
              </button>
              <button onClick={() => setModal({ type: 'categories' })} className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm muted hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-ink-700 dark:hover:text-stone-100">
                <Tags size={16} />Categorías
              </button>
            </div>

            <BudgetSummary summary={summary} currency={finance.currency} onEdit={() => setModal({ type: 'split' })} onReset={() => fin.setBudgetSplit(DEFAULT_SPLIT)} />
          </div>

          <div className="min-w-0 space-y-6">
            <FixedIncomes
              rules={finance.fixedIncomes}
              currency={finance.currency}
              today={todayKey}
              monthly={plan.month.income}
              incoming={summary.projected}
              onNew={() => setModal({ type: 'fixedIncome' })}
              onEdit={(rule) => setModal({ type: 'fixedIncome', item: rule })}
              onDuplicate={duplicateIncome}
              onDelete={askDeleteIncome}
              onToggle={fin.setFixedIncomeActive}
            />

            <FixedExpenses
              rules={finance.fixedExpenses}
              categories={finance.categories}
              currency={finance.currency}
              today={todayKey}
              pending={summary.pendingExpenses}
              plan={plan}
              period={period}
              onNew={() => setModal({ type: 'fixed' })}
              onEdit={(rule) => setModal({ type: 'fixed', item: rule })}
              onDelete={askDeleteFixed}
              onToggle={fin.setFixedExpenseActive}
            />

            <div className="space-y-3">
              <h2 className="text-base font-medium">Gastos del periodo</h2>
              <MovementList rows={expenseRows} categories={finance.categories} currency={finance.currency} onEdit={openEdit} onDelete={askDelete} empty="Sin gastos en este periodo." />
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-medium">Ingresos del periodo</h2>
              <MovementList rows={incomeRows} categories={finance.categories} currency={finance.currency} onEdit={openEdit} onDelete={askDelete} empty="Sin ingresos extra en este periodo. Se suman solos a tu disponible según su fecha." />
            </div>
          </div>
        </div>
      ) : (
        <FinanceHistory finance={finance} period={period} today={today} onEdit={openEdit} onDelete={askDelete} />
      )}

      {/* Selector de periodo: fijo abajo, por encima de la barra de navegación móvil. Desde lg, con dos
          columnas, flotando en el centro quedaría sobre el hueco entre ellas: allí se oculta y se usa
          el de la fila de Resumen/Historial (mismo control). */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 sm:bottom-6 lg:hidden">
        {periodPicker('pointer-events-auto shadow-lg backdrop-blur')}
      </div>

      {['expense', 'extra', 'income'].includes(modal?.type) && (
        <MovementModal
          kind={modal.type}
          item={modal.item}
          defaultDate={defaultDate}
          categories={finance.categories}
          currency={finance.currency}
          onSave={{ expense: fin.saveExpense, extra: fin.saveExtra, income: fin.saveIncomeMovement }[modal.type]}
          onDelete={deleteFns[modal.type]}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'currency' && (
        <CurrencyModal currency={finance.currency} onSave={fin.setCurrency} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'split' && (
        <BudgetSplitModal
          split={summary.split}
          income={periodSummary(finance, monthPeriod, todayKey).total}
          monthLabel={periodLabel(monthPeriod).toLowerCase()}
          currency={finance.currency}
          onSave={fin.setBudgetSplit}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'fixedIncome' && (
        <FixedIncomeModal
          key={modal.item?.id || (modal.draft ? `copy-${modal.draft.name}` : 'new')}
          rule={modal.item}
          draft={modal.draft}
          currency={finance.currency}
          today={todayKey}
          onSave={fin.saveFixedIncome}
          onDelete={fin.deleteFixedIncome}
          onDuplicate={duplicateIncome}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'fixed' && (
        <FixedExpenseModal
          rule={modal.item}
          finance={finance}
          periodType={finance.period}
          categories={finance.categories}
          currency={finance.currency}
          today={todayKey}
          onSave={fin.saveFixedExpense}
          onDelete={fin.deleteFixedExpense}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'categories' && (
        <CategoryManager split={summary.split} categories={finance.categories} expenses={[...finance.expenses, ...finance.fixedExpenses]} onSave={fin.saveCategory} onDelete={fin.deleteCategory} onClose={() => setModal(null)} />
      )}
    </section>
  )
}
