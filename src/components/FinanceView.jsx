import { useMemo, useState } from 'react'
import { CalendarClock, ChevronLeft, ChevronRight, Minus, Plus, Settings2, Tags } from 'lucide-react'
import BudgetSummary from './finance/BudgetSummary.jsx'
import MovementList from './finance/MovementList.jsx'
import MovementModal from './finance/MovementModal.jsx'
import IncomeModal from './finance/IncomeModal.jsx'
import CategoryManager from './finance/CategoryManager.jsx'
import FinanceHistory from './finance/FinanceHistory.jsx'
import FixedExpenses from './finance/FixedExpenses.jsx'
import FixedExpenseModal from './finance/FixedExpenseModal.jsx'
import { Segmented, Switch } from './finance/Modal.jsx'
import { byDateDesc, fixedPlan, formatMoney, inPeriod, periodLabel, periodOf, periodSummary, shiftPeriod } from '../lib/finance.js'
import { daysLabel, incomeRule, nextOccurrence } from '../lib/recurrence.js'
import { fmtShort, fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

const NEG = 'text-rose-500 dark:text-rose-400'

// Bajo el Disponible actual: lo que quedaría al descontar los gastos fijos que aún se cargarán en el
// periodo (y, con días de pago, al sumar los pagos que aún llegan). No cambia el Disponible actual.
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

export default function FinanceView({ fin }) {
  const { finance } = fin
  const today = useToday()
  const [anchor, setAnchor] = useState(null) // null = periodo actual
  const [view, setView] = useState('summary') // 'summary' | 'history'
  const [modal, setModal] = useState(null) // { type: 'expense'|'extra'|'income'|'incomeSettings'|'fixed'|'categories', item? }
  const todayKey = toKey(today)

  const period = useMemo(() => periodOf(finance.period, anchor || today), [finance.period, anchor, today])
  const summary = useMemo(() => periodSummary(finance, period, todayKey), [finance, period, todayKey])
  const isCurrent = inPeriod(todayKey, period)
  const schedule = finance.incomeSchedule
  const plan = useMemo(() => fixedPlan(finance), [finance])
  const nextPay = useMemo(() => nextOccurrence(incomeRule(finance), todayKey), [finance, todayKey])
  const money = (c) => formatMoney(c, finance.currency)

  const move = (dir) => setAnchor(fromKey(shiftPeriod(period, dir).start))
  const defaultDate = isCurrent ? toKey(today) : period.start

  const openEdit = (kind, item) => setModal({ type: kind, item })
  const deleteFns = { extra: fin.deleteExtra, income: fin.deleteIncomeMovement, expense: fin.deleteExpense }
  const askDelete = (kind, item) => {
    const label = item.description || (kind === 'extra' ? 'este ingreso extra' : kind === 'income' ? 'este pago de ingreso fijo' : 'este gasto')
    const auto = item.ruleId ? '\nEs un movimiento automático: no se volverá a generar.' : ''
    if (!window.confirm(`¿Eliminar "${label}" (${money(item.amount)})?${auto}`)) return
    deleteFns[kind](item.id)
  }
  const askDeleteFixed = (rule) => {
    if (window.confirm(`¿Eliminar el gasto fijo "${rule.name}"? Dejará de descontarse; los cargos ya registrados se quedan en el historial.`)) fin.deleteFixedExpense(rule.id)
  }

  const expenseRows = useMemo(() => [...summary.expenses].sort(byDateDesc).map((item) => ({ kind: 'expense', item })), [summary.expenses])
  const incomeRows = useMemo(
    () => [...summary.extras.map((item) => ({ kind: 'extra', item })), ...summary.incomes.map((item) => ({ kind: 'income', item }))].sort((a, b) => byDateDesc(a.item, b.item)),
    [summary.extras, summary.incomes]
  )

  // Nota bajo el ingreso fijo: explica de dónde sale la cifra.
  const fixedNote = summary.mode === 'scheduled'
    ? summary.projected > 0 ? `de ${money(summary.expectedFixed)} esperado` : `${summary.incomes.length} abono(s)`
    : summary.incomes.length ? `${summary.incomes.length} abono(s)`
    : finance.incomeMonthly === 0
      ? 'Sin registrar'
      : finance.period === 'biweekly'
        ? `Mitad de ${money(finance.incomeMonthly)}/mes`
        : 'Mensual'

  return (
    // Padding inferior: deja ver todo el contenido por encima del selector flotante de periodo
    // (y en móvil, también por encima de la barra de navegación y del área segura).
    <section className="space-y-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-24">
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
              <button className="icon-btn" onClick={() => setModal({ type: 'incomeSettings' })} aria-label="Editar ingreso fijo, días de pago y moneda" title="Ingreso fijo, días de pago y moneda"><Settings2 size={18} /></button>
            </div>
            <Projection summary={summary} money={money} />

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
            {schedule ? (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-stone-100 px-3 py-2.5 text-sm dark:bg-ink-800">
                <CalendarClock size={16} className="shrink-0 muted" aria-hidden="true" />
                <button type="button" onClick={() => setModal({ type: 'incomeSettings' })} className="min-w-0 flex-1 text-left">
                  <span className="block truncate">Abonos automáticos · {daysLabel(schedule.days)}</span>
                  <span className="block truncate text-xs muted">
                    {!schedule.active ? 'Pausado: no se registrarán abonos' : nextPay ? `Próximo: ${money(nextPay.amount)} el ${fmtShort(fromKey(nextPay.date))}` : 'Sin próximos abonos'}
                  </span>
                </button>
                <Switch checked={schedule.active} onChange={fin.setScheduleActive} label={schedule.active ? 'Pausar abonos automáticos' : 'Activar abonos automáticos'} />
              </div>
            ) : finance.incomeMonthly === 0 ? (
              <button onClick={() => setModal({ type: 'incomeSettings' })} className="mt-4 text-sm text-emerald-600 hover:underline dark:text-emerald-400">Registrar ingreso fijo</button>
            ) : (
              <button onClick={() => setModal({ type: 'incomeSettings' })} className="mt-4 text-xs muted hover:text-stone-900 dark:hover:text-stone-100">Programar días de pago para abonarlo automáticamente</button>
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
      {modal?.type === 'incomeSettings' && (
        <IncomeModal
          incomeMonthly={finance.incomeMonthly}
          currency={finance.currency}
          defaultUnit={finance.period}
          schedule={schedule}
          today={todayKey}
          onSave={fin.saveIncome}
          onDelete={fin.deleteFixedIncome}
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
        <CategoryManager categories={finance.categories} expenses={[...finance.expenses, ...finance.fixedExpenses]} onSave={fin.saveCategory} onDelete={fin.deleteCategory} onClose={() => setModal(null)} />
      )}
    </section>
  )
}
