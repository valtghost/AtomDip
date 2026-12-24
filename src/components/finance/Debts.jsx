import { useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { Bar } from './BudgetSummary.jsx'
import { DebtModal, PaymentModal, day } from './DebtModals.jsx'
import { rowAction } from '../Menu.jsx'
import { blockOf, formatMoney } from '../../lib/finance.js'
import { debtReturn, debtStatus, debtTotals, leftText, NO_DEBTS, rateLabel, returnText } from '../../lib/debts.js'

const dues = (n) => `${n} cuota${n === 1 ? '' : 's'}`

// Subvista de Finanzas. Todo lo que se ve sale de debtStatus(): los abonos son gastos con `debtId`.
export default function Debts({ api, finance, today, investments, wantsNote, onCurrency, needsCurrency, onEditExpense }) {
  const debts = api.debts
  const [modal, setModal] = useState(null) // { type: 'edit' | 'pay', id? }
  const [error, setError] = useState('')
  const run = (r) => setError(r.ok ? '' : r.error)
  const all = debts.items.map((debt) => ({ debt, s: debtStatus(debt, finance, today) }))
  const active = all.filter((x) => x.s.active).sort((a, b) => (a.s.next.date < b.s.next.date ? -1 : 1))
  const done = all.filter((x) => !x.s.active).reverse()
  const item = modal?.id && debts.items.find((x) => x.id === modal.id)
  const t = debtTotals(debts, finance, today)
  const money = (c) => formatMoney(c, finance.currency)
  const add = () => (needsCurrency ? onCurrency() : setModal({ type: 'edit' }))
  const list = (rows) => (
    <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
      {rows.map(({ debt, s }) => <Card key={debt.id} d={debt} s={s} finance={finance} investments={investments} api={api} run={run} onEditExpense={onEditExpense} open={(type) => setModal({ type, id: debt.id })} />)}
    </ul>
  )
  return (
    <div className="space-y-5">
      {!active.length ? (
        <div className="empty">
          <p>{NO_DEBTS}</p>
          <button type="button" onClick={add} className="mt-4 inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} />Registrar deuda</button>
        </div>
      ) : (
        <>
          <div className="card space-y-3 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs muted">Falta por pagar</p>
                <p className="text-2xl font-semibold tracking-tight tabular-nums">{money(t.remaining)}</p>
              </div>
              <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium"><Plus size={16} strokeWidth={2.5} />Añadir</button>
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {t.bad > 0 && <Figure label="Deuda mala" value={money(t.bad)} />}
              {t.good > 0 && <Figure label="Deuda buena" value={money(t.good)} />}
              <Figure label="Interés por venir" value={money(t.interestLeft)} />
            </dl>
            {wantsNote && <p className="text-xs">{wantsNote}</p>}
          </div>
          {list(active)}
        </>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {done.length > 0 && <div className="space-y-3"><h2 className="section-title">Pagadas</h2>{list(done)}</div>}
      {all.length > 0 && <p className="text-xs muted">Las cuotas y los intereses son una estimación con cuota fija: no incluyen seguros, comisiones ni mora. Manda el cronograma de quien te prestó. No es asesoría financiera.</p>}

      {modal?.type === 'edit' && <DebtModal item={item} finance={finance} today={today} investments={investments} api={api} onClose={() => setModal(null)} onNeedCurrency={() => { setModal(null); onCurrency() }} />}
      {modal?.type === 'pay' && item && <PaymentModal item={item} finance={finance} debts={debts} today={today} api={api} onClose={() => setModal(null)} />}
    </div>
  )
}

function Figure({ label, value, note }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs muted">{label}</dt>
      <dd className="mt-0.5 break-words font-medium tabular-nums">{value}</dd>
      {note && <dd className="text-[11px] muted lg:text-[.6875rem]">{note}</dd>}
    </div>
  )
}

// Deuda buena vinculada: cuánto falta para pagarla y su avance frente al retorno. También en la tarjeta de la inversión (Investments.jsx).
export function DebtVsReturn({ d, s, finance, investments, titled = false }) {
  const r = debtReturn(d, s, finance, { items: investments })
  const row = (label, pct, color) => (
    <div className="space-y-1">
      <p className="flex justify-between gap-3 text-xs"><span className="muted">{label}</span><span className="tabular-nums">{pct} %</span></p>
      <Bar value={pct} max={Math.max(100, pct)} color={color} label={`${d.name}, ${label.toLowerCase()}: ${pct} %`} />
    </div>
  )
  return (
    <div className="space-y-2">
      <p className="font-medium">{leftText(s)}{titled && <span className="font-normal muted"> ({d.name})</span>}</p>
      {row('Deuda pagada', s.progress, 'rgb(var(--accent))')}
      {r && row('Retorno sobre lo que cuesta', r.returnPct, 'rgb(var(--ok))')}
      {r && <p className="text-xs muted">{returnText(r, finance.currency)}{r.closed ? ' La inversión ya está terminada.' : ''}</p>}
    </div>
  )
}

function Card({ d, s, finance, investments, api, run, onEditExpense, open }) {
  const [settling, setSettling] = useState(false)
  const show = (c) => formatMoney(c, d.currency)
  const foreign = d.currency !== finance.currency
  const approx = (c) => (foreign && !s.mismatch ? `≈ ${formatMoney(c, finance.currency)}` : '')
  const good = d.debtType === 'good'
  const own = s.payments.filter((p) => p.id).reverse()
  const past = s.payments.length - own.length
  return (
    <li data-fin-id={d.id} className="card space-y-3 px-4 py-4 text-sm">
      <div>
        <h3 className="break-words font-medium">{d.name}</h3>
        <p className="text-xs muted">{[good ? 'Deuda buena' : 'Deuda mala', rateLabel(d), `abonos en ${blockOf(d.block).label}`].join(' · ')}</p>
      </div>

      {!s.active ? (
        <p className="font-medium text-ok">Deuda pagada{s.paidAt ? ` el ${day(s.paidAt)}` : ''}{s.waived > 0 && <span className="block text-xs font-normal muted">La diste por pagada con {show(s.waived)} de la estimación sin abonar.</span>}</p>
      ) : (
        <>
          {good ? <DebtVsReturn d={d} s={s} finance={finance} investments={investments} /> : (
            <div className="space-y-1.5">
              <Bar value={s.progress} max={100} color="rgb(var(--accent))" label={`${d.name}: ${s.progress} % pagado`} />
              <p className="font-medium">{leftText(s)}</p>
            </div>
          )}
          {good && d.investmentId && !investments.some((i) => i.id === d.investmentId) && <p className="text-xs text-warn">La inversión que financiaba ya no existe. Edita la deuda para vincular otra.</p>}
          {good && !d.investmentId && <p className="text-xs muted">Sin inversión vinculada: no hay retorno con el que comparar.</p>}
          {s.overdue > 0
            ? <p className="text-xs text-danger" role="status">{dues(s.overdue)} vencida{s.overdue === 1 ? '' : 's'} desde el {day(s.next.date)}. La mora no se calcula aquí: consúltala con quien te prestó.</p>
            : <p className="text-xs">Próximo pago: <span className="font-medium tabular-nums">{day(s.next.date)} · {show(s.next.missing)}</span></p>}
          <dl className="grid grid-cols-2 gap-3">
            <Figure label="Cuota estimada" value={show(s.next.amount)} note={approx(s.base.installment)} />
            <Figure label="Cuotas pagadas" value={`${s.installmentsPaid} de ${s.installmentsTotal}`} note={s.partial > 0 ? `y ${show(s.partial)} a cuenta` : ''} />
            <Figure label="Falta por pagar" value={show(s.remaining)} note={approx(s.base.remaining)} />
            <Figure label="Capital pendiente" value={show(s.capital)} />
            {s.interestTotal > 0 && <Figure label="Interés ya pagado" value={show(s.interestPaid)} note={`de ${show(s.interestTotal)}`} />}
            {s.interestTotal > 0 && <Figure label="Interés por venir" value={show(s.interestLeft)} />}
          </dl>
        </>
      )}
      {s.mismatch && <p className="text-xs text-warn">Se registró con {d.baseCurrency} como moneda principal: no suma en tus totales ni admite abonos.</p>}

      {s.payments.length > 0 && (
        <details className="group text-xs">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg muted [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
            <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />Abonos ({s.payments.length})
          </summary>
          <ul className="space-y-0.5 pl-5">
            {own.map((p) => (
              <li key={p.id}><button type="button" onClick={() => onEditExpense(p.id)} className="flex min-h-9 w-full items-center justify-between gap-3 rounded-md text-left tabular-nums hover:text-accent" aria-label={`Editar o borrar el abono del ${day(p.date)}`}><span className="muted">{day(p.date)}</span><span>{show(p.paid)}</span></button></li>
            ))}
            {past > 0 && <li className="py-1 muted">Y {past} de años borrados, que siguen contando.</li>}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 pt-2 dark:border-ink-700">
        {s.active && !s.mismatch && <button type="button" className={rowAction} onClick={() => open('pay')}>Registrar abono</button>}
        {s.active && !settling && <button type="button" className={rowAction} onClick={() => setSettling(true)}>Dar por pagada</button>}
        {s.settled && <button type="button" className={rowAction} onClick={() => run(api.reopen(d.id))}>Reabrir</button>}
        {!s.mismatch && <button type="button" className={rowAction} onClick={() => open('edit')}>Editar</button>}
        <HoldToDeleteButton exitTarget={null} className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => run(api.remove(d.id))} label={`Eliminar ${d.name}`}
          hint="Mantén pulsado para eliminar (sus abonos se quedan como gastos)" confirmText={`¿Eliminar «${d.name}»?\nSus abonos se quedan en Finanzas como gastos normales.`} />
      </div>
      {s.active && settling && (
        <div role="group" aria-label="Dar por pagada" className="flex flex-wrap items-center gap-2 text-xs">
          <span className="min-w-0 flex-1 basis-48">¿Ya no debes nada? Quedan {show(s.remaining)} de la estimación sin abonar. No se registra ningún gasto: si pagaste algo, usa antes «Registrar abono».</span>
          <button type="button" className={rowAction} onClick={() => setSettling(false)}>Cancelar</button>
          <button type="button" className="min-h-9 rounded-lg border border-accent/50 px-2.5 py-1.5 text-xs font-medium hover:bg-accent/10" onClick={() => { setSettling(false); run(api.settle(d.id)) }}>Sí, dar por pagada</button>
        </div>
      )}
    </li>
  )
}
