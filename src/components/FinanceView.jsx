import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRightLeft, ChevronLeft, ChevronRight, Coins, EllipsisVertical, Minus, Plus } from 'lucide-react'
import BudgetSummary from './finance/BudgetSummary.jsx'
import Pyramid, { PyramidPeek } from './finance/Pyramid.jsx'
import BudgetSplitModal from './finance/BudgetSplitModal.jsx'
import MovementList from './finance/MovementList.jsx'
import MovementModal from './finance/MovementModal.jsx'
import CurrencyModal from './finance/CurrencyModal.jsx'
import FixedIncomes from './finance/FixedIncomes.jsx'
import FixedIncomeModal from './finance/FixedIncomeModal.jsx'
import FinanceHistory from './finance/FinanceHistory.jsx'
import FixedExpenseModal from './finance/FixedExpenseModal.jsx'
import { Segmented } from './finance/Modal.jsx'
import RecurringPayments from './finance/RecurringPayments.jsx'
import Debts from './finance/Debts.jsx'
import ChargeAlerts from './finance/ChargeAlerts.jsx'
import Balances from './finance/Balances.jsx'
import RatesModal from './finance/RatesModal.jsx'
import PendingRates from './finance/PendingRates.jsx'
import { CurrencyBreakdown } from './finance/MoneyFields.jsx'
import Investments from './finance/Investments.jsx'
import SavedNote from './finance/SavedNote.jsx'
import { NewInvestmentModal } from './finance/InvestmentModals.jsx'
import { NewGoalModal } from './GoalsView.jsx'
import Menu, { MenuChoice, MenuItem, MenuLine } from './Menu.jsx'
import { byDateDesc, fixedPlan, formatMoney, inPeriod, periodLabel, periodOf, periodSummary, shiftPeriod } from '../lib/finance.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'
import { visibleFinance } from '../lib/yearArchive.js'
import { needsBaseCurrency } from '../lib/fx.js'
import { pyramid } from '../lib/pyramid.js'
import { upcomingCharges } from '../lib/subs.js'
import { debtAlerts, debtCommitment, debtRules, dueBetween, wantsImpact, wantsText } from '../lib/debts.js'
import { tr, langOf } from '../lib/i18n.js'

const NEG = 'text-danger'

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
      {pending > 0 && row(tr('Disponible proyectado'), projectedAvailable, tr('tras {pending} de gastos fijos por cargar', { pending: money(pending) }))}
      {incoming > 0 && row(tr('Al cierre del periodo'), closing, pending > 0 ? tr('+{incoming} de ingreso por llegar − {pending} fijos', { incoming: money(incoming), pending: money(pending) }) : tr('+{incoming} de ingreso por llegar', { incoming: money(incoming) }))}
      {closing < 0 ? (
        <p className={`text-xs ${NEG}`}>
          {fixedExceeds
            ? tr('Tus gastos fijos superan tus ingresos del periodo en {fixedOver}.', { fixedOver: money(fixedOver) })
            : tr('Con los gastos fijos por cargar, al cierre te faltarían {closing}.', { closing: money(-closing) })}
        </p>
      ) : projectedAvailable < 0 && incoming > 0 ? (
        <p className="text-xs muted">{tr('Se cubre con el ingreso que aún llega en el periodo.')}</p>
      ) : null}
    </div>
  )
}

// `focus` ({ id, date, debt? }): movimiento, regla o deuda abierto desde el Calendario. Se muestra el periodo de esa
// fecha, se lleva la fila a la vista y se resalta un momento; `onFocused` avisa de que ya se atendió.
// profile: lo guardado del perfil (corte de «Empezar de 0» e insignias) · onAsk(texto): abre Dipas con ese mensaje escrito.
// goalsApi: useGoals, para crear una meta desde un gasto. goals: las metas ya resueltas (useStats).
export default function FinanceView({ fin, invest, debts: debtsApi, goalsApi, goals, profile, yearArchive, focus, onFocused, onAsk }) {
  const { finance } = fin
  const today = useToday()
  const [anchor, setAnchor] = useState(() => (focus ? fromKey(focus.date) : null)) // null = periodo actual
  const [view, setView] = useState('summary') // 'summary' | 'invest' | 'debts' | 'history'
  const [filter, setFilter] = useState('all') // de Pagos recurrentes
  const [modal, setModalRaw] = useState(null) // { type: 'expense'|'extra'|'income'|'currency'|'fixedIncome'|'fixed'|'split', item?, draft?, linkTo?, preset? }
  const [refused, setRefused] = useState('') // por qué no se pudo borrar un movimiento
  const [saved, setSaved] = useState(null) // { name, amount } de la inversión recién registrada desde un gasto
  const investments = invest.investments.items
  const { debts } = debtsApi
  const todayKey = toKey(today)
  // Sin moneda principal elegida no se registra nada (useFinance lo rechaza): primero se pregunta.
  const noCurrency = needsBaseCurrency(finance)
  const setModal = (m) => setModalRaw(m && noCurrency ? { type: 'currency' } : m)

  const period = useMemo(() => periodOf(finance.period, anchor || today), [finance.period, anchor, today, langOf()])
  const rootRef = useRef(null)
  useEffect(() => {
    if (!focus) return
    // Si Finanzas ya estaba montada (vuelta rápida entre pestañas), primero cambia de periodo y de vista.
    const wanted = focus.debt ? 'debts' : 'summary'
    if (view !== wanted) return setView(wanted)
    if (filter !== 'all') return setFilter('all')
    if (!focus.debt && !inPeriod(focus.date, period)) return setAnchor(fromKey(focus.date))
    const row = rootRef.current?.querySelector(`[data-fin-id="${CSS.escape(focus.id)}"]`)
    if (row) {
      row.scrollIntoView({ block: 'center' })
      row.querySelector('button')?.focus({ preventScroll: true })
      row.classList.add('finance-focus')
      setTimeout(() => row.classList.remove('finance-focus'), 2400) // algo más que la animación (index.css)
    }
    onFocused()
  }, [focus, view, filter, period, onFocused])

  const summary = useMemo(() => periodSummary(finance, period, todayKey), [finance, period, todayKey, langOf()])
  const isCurrent = inPeriod(todayKey, period)
  const plan = useMemo(() => fixedPlan({ ...finance, fixedExpenses: [...finance.fixedExpenses, ...debtRules(debts, finance, todayKey)] }), [finance, debts, todayKey, langOf()])
  const wantsNote = useMemo(() => wantsText(wantsImpact(debts, finance, summary, period, todayKey), finance.currency), [debts, finance, summary, period, todayKey, langOf()])
  const dueNow = useMemo(() => (isCurrent ? dueBetween(debts, finance, '0000-01-01', period.end, todayKey).reduce((a, x) => a + x.base, 0) : 0), [isCurrent, debts, finance, period.end, todayKey, langOf()])
  const resetDay = profile.reset?.day || ''
  const resilience = useMemo(() => pyramid({ finance, investments: invest.investments, goals, debts, today: todayKey, day: resetDay }), [finance, invest.investments, goals, debts, todayKey, resetDay, langOf()])
  const [floor, setFloor] = useState('') // piso de la pirámide abierto, desde la tira de arriba o desde el dibujo
  const own = view === 'invest' || view === 'debts' // vistas sin periodo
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
  const askDelete = (kind, item) => { const r = deleteFns[kind](item.id); setRefused(r.ok ? '' : r.error) }
  const askDeleteIncome = (rule) => fin.deleteFixedIncome(rule.id)
  const archivedTo = finance.purged?.to || ''
  const off = (k) => k <= archivedTo || !!yearArchive.hidden('finance', k) // borrado, o archivado (se puede reabrir)
  const archived = off(period.start)
  const allArchived = off(period.end)
  const shown = useMemo(() => visibleFinance(finance, yearArchive), [finance, yearArchive, langOf()]) // solo para listas: los totales usan todo
  // Duplicar: abre "Nuevo ingreso fijo" con los mismos datos para cambiar solo lo necesario (p. ej. el día).
  const duplicateIncome = (rule) => setModal({ type: 'fixedIncome', draft: { name: tr('{name} (copia)', { name: rule.name }).slice(0, 60), amount: rule.amount, day: rule.day, ...(rule.fx ? { fx: rule.fx } : {}) } })
  const duplicateFixed = ({ name, amount, day, block, tag, sub, fx }) => setModal({ type: 'fixed', draft: { name: tr('{name} (copia)', { name }).slice(0, 60), amount, day, block, tag, ...(sub ? { sub } : {}), ...(fx ? { fx } : {}) } })
  const askDeleteFixed = (rule) => fin.deleteFixedExpense(rule.id)

  const expenseRows = useMemo(() => summary.expenses.filter((x) => !yearArchive.hidden('finance', x.date)).sort(byDateDesc).map((item) => ({ kind: 'expense', item })), [summary.expenses, yearArchive, langOf()])
  const incomeRows = useMemo(
    () => [...summary.extras.map((item) => ({ kind: 'extra', item })), ...summary.incomes.map((item) => ({ kind: 'income', item }))].filter(({ item }) => !yearArchive.hidden('finance', item.date)).sort((a, b) => byDateDesc(a.item, b.item)),
    [summary.extras, summary.incomes, yearArchive, langOf()]
  )

  // Nota bajo los ingresos fijos: explica de dónde sale la cifra.
  const fixedNote = summary.projected > 0
    ? tr('de {expectedFixed} esperado', { expectedFixed: money(summary.expectedFixed) })
    : summary.incomes.length ? tr('{length} abono(s)', { length: summary.incomes.length })
    : hasIncomes ? tr('Sin abonos') : tr('Sin registrar')

  return (
    <section ref={rootRef} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm muted">{own ? tr('Finanzas') : (finance.period === 'biweekly' ? isCurrent ? tr('Finanzas · Quincena actual') : tr('Finanzas · Quincena') : isCurrent ? tr('Finanzas · Mes actual') : tr('Finanzas · Mes'))}</p>
          <h1 className="page-title mt-1">{view === 'invest' ? tr('Inversiones') : view === 'debts' ? tr('Deudas') : periodLabel(period)}</h1>
        </div>
        <div className="flex items-center gap-1">
          {!own && (
            <>
              <button className="icon-btn" onClick={() => move(-1)} aria-label={tr('Periodo anterior')}><ChevronLeft size={18} /></button>
              <button className="rounded-lg px-2.5 py-1.5 text-sm muted hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-ink-700" onClick={() => setAnchor(null)} disabled={isCurrent && !anchor}>{tr('Actual')}</button>
              <button className="icon-btn" onClick={() => move(1)} aria-label={tr('Periodo siguiente')}><ChevronRight size={18} /></button>
            </>
          )}
          <Menu label={tr('Opciones de Finanzas')} icon={<EllipsisVertical size={18} />}>
            {(close) => (
              <>
                <MenuChoice label={tr('Periodo de cálculo')} options={[['biweekly', tr('Quincenal')], ['monthly', tr('Mensual')]]} value={finance.period} onChange={(k) => { fin.setPeriodType(k); close() }} />
                <MenuLine />
                <MenuItem icon={<Coins size={16} />} note={finance.currency} onClick={() => { close(); setModal({ type: 'currency' }) }}>{tr('Moneda')}</MenuItem>
                <MenuItem icon={<ArrowRightLeft size={16} />} onClick={() => { close(); setModal({ type: 'rates' }) }}>{tr('Tipos de cambio')}</MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>

      <div>
        <Segmented magnet compact sound="off" label={tr('Sección de finanzas')} className="sm:max-w-md" options={[['summary', tr('Resumen')], ['invest', tr('Inversiones')], ['debts', tr('Deudas')], ['history', tr('Historial')]]} value={view} onChange={(v) => { setRefused(''); setView(v) }} />
      </div>

      {noCurrency && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-100 px-3 py-2.5 text-sm dark:bg-ink-800">
          <span>{tr('Elige tu moneda principal para empezar. Tus totales y tu presupuesto se calculan en ella.')}</span>
          <button type="button" className="text-accent hover:underline" onClick={() => setModal({ type: 'currency' })}>{tr('Elegir moneda')}</button>
        </div>
      )}

      {refused && <p role="alert" className="rounded-lg bg-warn/10 px-3 py-2.5 text-sm text-warn">{refused}</p>}

      {!own && archived && <p role="status" className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">{period.start <= archivedTo ? tr('El detalle de este periodo se borró y no se puede añadir ni cambiar.') : tr('Este periodo es de un año archivado: es de solo lectura y sus movimientos no se listan. Puedes reabrirlo en Estadísticas › Año.')}</p>}

      {view === 'summary' && <ChargeAlerts charges={upcomingCharges(finance, todayKey)} debts={debtAlerts(debts, finance, todayKey)} base={finance.currency} onDebts={() => setView('debts')} />}

      {view === 'debts' ? (
        <Debts api={debtsApi} finance={finance} today={todayKey} investments={investments} wantsNote={wantsNote} needsCurrency={noCurrency} onCurrency={() => setModal({ type: 'currency' })}
          onEditExpense={(id) => openEdit('expense', finance.expenses.find((x) => x.id === id))} />
      ) : view === 'invest' ? (
        <Investments invest={invest} debts={debts} finance={finance} today={todayKey} needsCurrency={noCurrency} onCurrency={() => setModal({ type: 'currency' })}
          onRates={() => setModal({ type: 'rates' })} onReturn={(inv) => setModal({ type: 'extra', linkTo: inv.id })} />
      ) : view === 'summary' ? (
        // escritorio (lg+): dos columnas. Izquierda: disponible, acciones y método de presupuesto; derecha: ingresos y
        // gastos fijos y movimientos del periodo. En móvil los envoltorios no cambian nada (mismo espaciado).
        <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
          <div className="min-w-0 space-y-6">
            <div className="card px-5 py-5">
              <p className="text-sm muted">{isCurrent ? tr('Disponible actual') : tr('Disponible en este periodo')}</p>
              <p className={`mt-1 text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${summary.available < 0 ? 'text-danger' : ''}`}>{money(summary.available)}</p>
              <Projection summary={summary} money={money} />
              {dueNow > 0 && <p className="mt-2 text-xs muted tabular-nums">{tr('Aparte, cuotas de deudas por pagar en este periodo: {dueNow}. No se cargan solas.', { dueNow: money(dueNow) })}</p>}

              <dl className="mt-5 grid grid-cols-3 gap-3 text-sm">
                <div className="min-w-0">
                  <dt className="text-xs muted">{tr('Ingresos fijos')}</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums">{money(summary.fixed)}</dd>
                  <dd className="truncate text-[11px] muted lg:text-[.6875rem]">{fixedNote}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs muted">{tr('Extras')}</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums text-ok">+{money(summary.extraTotal)}</dd>
                  <dd className="text-[11px] muted lg:text-[.6875rem]">{tr('{length} mov.', { length: summary.extras.length })}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs muted">{tr('Gastos')}</dt>
                  <dd className="mt-0.5 truncate font-medium tabular-nums">−{money(summary.spent)}</dd>
                  <dd className="text-[11px] muted lg:text-[.6875rem]">{tr('{length} mov.', { length: summary.expenses.length })}</dd>
                </div>
              </dl>
              {!hasIncomes && (
                <button onClick={() => setModal({ type: 'fixedIncome' })} className="mt-4 text-sm text-accent hover:underline">{tr('Agregar ingreso fijo')}</button>
              )}
            </div>

            <PyramidPeek p={resilience} onPick={setFloor} />

            <Balances finance={finance} period={period} total={summary.available} />

            <div className="flex flex-wrap gap-2">
              {/* imán: data-magnet; el <span> interior se desplaza más */}
              <button data-magnet onClick={() => setModal({ type: 'expense' })} className="flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium">
                <span className="flex items-center gap-1.5"><Minus size={16} strokeWidth={2.5} />{tr('Gasto')}</span>
              </button>
              <button data-magnet onClick={() => setModal({ type: 'extra' })} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-800">
                <span className="flex items-center gap-1.5"><Plus size={16} strokeWidth={2.5} />{tr('Ingreso extra')}</span>
              </button>
            </div>

            <BudgetSummary summary={summary} currency={finance.currency} notes={{ wants: wantsNote }} onEdit={() => setModal({ type: 'split' })} />

            <Pyramid given={resilience} floor={floor} onFloor={setFloor} finance={finance} investments={invest.investments} debts={debts} goals={goals} today={todayKey} profile={profile} locked={off}
              onSettings={fin.setPyramid} onContribute={(preset) => setModal({ type: 'expense', preset })} onAssign={(item) => openEdit('expense', item)}
              onIncome={() => setModal({ type: 'fixedIncome' })} onDebts={() => setView('debts')} onAsk={onAsk} />
          </div>

          <div className="min-w-0 space-y-6">
            <PendingRates finance={finance} onExpense={fin.saveExpense} onIncome={fin.saveIncomeMovement} />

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

            <RecurringPayments
              finance={finance}
              today={todayKey}
              pending={summary.pendingExpenses}
              plan={plan}
              period={period}
              debts={debtCommitment(debts, finance, todayKey)}
              filter={filter}
              onFilter={setFilter}
              onDebts={() => setView('debts')}
              onNew={() => setModal({ type: 'fixed', asSub: filter === 'sub' })}
              onDuplicate={duplicateFixed}
              onEdit={(rule) => setModal({ type: 'fixed', item: rule })}
              onDelete={askDeleteFixed}
              onToggle={fin.setFixedExpenseActive}
            />

            <div className="space-y-3">
              <h2 className="section-title">{tr('Gastos del periodo')}</h2>
              <MovementList rows={expenseRows} currency={finance.currency} investments={investments} debts={debts.items} goals={goals.items} onEdit={openEdit} onDelete={askDelete} empty={allArchived ? tr('Archivado.') : tr('Aún sin gastos en este periodo. Anotar cada uno es el primer paso para decidir a dónde va tu dinero.')} />
              <CurrencyBreakdown title={tr('Gastos')} list={summary.expenses} base={finance.currency} />
            </div>

            <div className="space-y-3">
              <h2 className="section-title">{tr('Ingresos del periodo')}</h2>
              <MovementList rows={incomeRows} currency={finance.currency} investments={investments} onEdit={openEdit} onDelete={askDelete} empty={allArchived ? tr('Archivado.') : tr('Aún sin ingresos en este periodo. Los fijos se abonan solos en su día; los extra, cuando los registres.')} />
              <CurrencyBreakdown title={tr('Ingresos')} list={[...summary.extras, ...summary.incomes]} base={finance.currency} />
            </div>
          </div>
        </div>
      ) : (
        <FinanceHistory finance={shown} hiddenTo={shown === finance ? archivedTo : yearArchive.hiddenTo('finance')} period={period} today={today} investments={investments} debts={debts.items} goals={goals.items} onEdit={openEdit} onDelete={askDelete} />
      )}

      {['expense', 'extra', 'income'].includes(modal?.type) && (
        <MovementModal
          kind={modal.type}
          item={modal.item}
          preset={modal.preset}
          defaultDate={modal.linkTo || modal.preset ? todayKey : defaultDate}
          finance={finance}
          investments={investments}
          debts={debts.items}
          goals={goals.items}
          addForms={{
            goal: ({ onCreated, onClose }) => <NewGoalModal api={goalsApi} currency={finance.currency} today={todayKey} onCreated={onCreated} onClose={onClose} />,
            investment: (props) => <NewInvestmentModal {...props} api={invest} finance={finance} today={todayKey} />,
          }}
          linkTo={modal.linkTo}
          onSave={{ expense: fin.saveExpense, extra: fin.saveExtra, income: fin.saveIncomeMovement }[modal.type]}
          onDelete={deleteFns[modal.type]}
          onRegistered={setSaved}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'currency' && (
        <CurrencyModal currency={finance.currency} onSave={fin.setCurrency} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'rates' && <RatesModal finance={finance} onSave={fin.setReferenceRate} onClose={() => setModal(null)} />}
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
          finance={finance}
          today={todayKey}
          onSave={fin.saveFixedIncome}
          onDelete={fin.deleteFixedIncome}
          onDuplicate={duplicateIncome}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'fixed' && (
        <FixedExpenseModal
          key={modal.item?.id || (modal.draft ? `copy-${modal.draft.name}` : 'new')}
          rule={modal.item}
          draft={modal.draft}
          asSub={modal.asSub}
          debts={debts}
          finance={finance}
          periodType={finance.period}
          today={todayKey}
          onSave={fin.saveFixedExpense}
          onDelete={fin.deleteFixedExpense}
          onClose={() => setModal(null)}
        />
      )}
      <SavedNote item={saved} currency={finance.currency} onDone={() => setSaved(null)} />
    </section>
  )
}
