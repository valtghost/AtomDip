import { useState } from 'react'
import Modal, { Field, ModalFooter, Segmented, fieldCls } from './Modal.jsx'
import { BlockPicker } from './ExpenseFields.jsx'
import { MoneyFields, moneyLabel, useMoneyInput } from './MoneyFields.jsx'
import Select from '../Select.jsx'
import { blockOf, centsToInput, formatMoney, parseAmount } from '../../lib/finance.js'
import { convert, parseRate, RATE_SCALE, rateText, suggestRate } from '../../lib/fx.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { classify } from '../../lib/dipas/spending.js'
import { debtError, debtStatus, DEBT_TYPES, DEFAULT_BLOCK, doubleCountNotes, isMonthEnd, MAX_NAME, parsePct, paymentPreview, paymentsOf, pctInput, schedule } from '../../lib/debts.js'

export const day = (k) => `${fmtShort(fromKey(k))} ${k.slice(0, 4)}`
const whole = (s) => (/^\d{1,3}$/.test(s.trim()) ? Number(s) : NaN)
const Line = ({ label, children }) => <div className="flex justify-between gap-3"><dt className="muted">{label}</dt><dd className="text-right tabular-nums">{children}</dd></div>
const Warn = ({ children }) => <p className="rounded-lg bg-warn/10 px-3 py-2.5 text-xs text-warn">{children}</p>

// Alta y edición. La cuota, el interés y el total se recalculan mientras se escribe.
export function DebtModal({ item, finance, today, investments, api, onClose, onNeedCurrency }) {
  const base = finance.currency
  const money = useMoneyInput(!item ? undefined : item.currency === base ? { amount: item.principal } : { amount: 0, fx: { amount: item.principal, currency: item.currency, rate: item.fxRate } }, finance)
  const [name, setName] = useState(item?.name || '')
  const [debtType, setDebtType] = useState(item?.debtType || 'bad')
  const [block, setBlock] = useState(item?.block || DEFAULT_BLOCK.bad)
  const [rate, setRate] = useState(item ? pctInput(item.interestRate) : '')
  const [ratePeriod, setRatePeriod] = useState(item?.ratePeriod || 'annual')
  const [total, setTotal] = useState(item ? String(item.installmentsTotal) : '')
  const [paid, setPaid] = useState(item ? String(item.installmentsPaid) : '0')
  const [due, setDue] = useState(item?.nextDueDate || '')
  const [last, setLast] = useState(item ? item.dueDay > fromKey(item.nextDueDate).getDate() : false)
  const [investmentId, setInvestmentId] = useState(item?.investmentId || '')
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))

  const pickType = (t) => { if (block === DEFAULT_BLOCK[debtType]) setBlock(DEFAULT_BLOCK[t]); setDebtType(t); clear('form') }
  const interestRate = parsePct(rate)
  const monthEnd = isMonthEnd(due)
  const draft = {
    name, principal: money.cents, currency: money.currency, fxRate: money.foreign ? money.rateValue : RATE_SCALE, interestRate, ratePeriod, installmentsTotal: whole(total), installmentsPaid: whole(paid || '0'),
    nextDueDate: due, dueDay: due ? (monthEnd && last ? 31 : fromKey(due).getDate()) : undefined, debtType, block, investmentId: debtType === 'good' ? investmentId : '',
  }
  const plan = !debtError({ ...draft, name: 'x' }, { finance, investments: { items: investments }, prevLink: investmentId }) && schedule({ ...draft })
  const show = (c) => formatMoney(c, money.currency)
  const needs = debtType === 'bad' && block === 'wants' && name.trim() && classify(name)?.block === 'needs'
  const notes = item ? [] : doubleCountNotes(draft, finance)
  const hasPayments = !!item && paymentsOf(finance, item).length > 0
  const options = investments.filter((i) => i.status === 'active' || i.id === investmentId)

  const submit = (e) => {
    e.preventDefault()
    const errs = money.errors('1500')
    if (!name.trim()) errs.name = 'Ponle un nombre (ej. Laptop en cuotas).'
    if (interestRate == null) errs.rate = 'No se entiende esa tasa. Escríbela como 35.9.'
    if (!(draft.installmentsTotal >= 1)) errs.total = 'Escribe cuántas cuotas son en total.'
    if (!(draft.installmentsPaid >= 0)) errs.paid = 'Escribe un número, o 0.'
    if (!due) errs.due = 'Elige la próxima fecha de pago.'
    if (!Object.keys(errs).length) {
      const r = item ? api.edit(item.id, draft) : api.create(draft)
      if (r.ok) return onClose()
      if (r.need === 'currency') return onNeedCurrency()
      errs.form = r.error
    }
    setErrors(errs)
  }

  return (
    <Modal title={item ? 'Editar deuda' : 'Nueva deuda'} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <Field label="Nombre" error={errors.name}>
        <input autoFocus className={fieldCls} value={name} maxLength={MAX_NAME} placeholder="Ej. Laptop en cuotas, Préstamo del taller" aria-invalid={!!errors.name} onChange={(e) => { setName(e.target.value); clear('name') }} />
      </Field>

      <div className="space-y-1.5">
        <Segmented label="Tipo de deuda" options={DEBT_TYPES} value={debtType} onChange={pickType} />
        <p className="text-xs muted">{debtType === 'good' ? 'Financia algo que devuelve dinero: una inversión o un proyecto. Podrás comparar lo que falta pagar con lo que ya te devolvió.' : 'Consumo que no devuelve más de lo que cuesta: compras, viajes, tarjeta.'}</p>
      </div>
      {debtType === 'good' && (options.length > 0
        ? <Field label="Inversión o proyecto que financia (opcional)"><Select value={investmentId} onChange={(v) => { setInvestmentId(v); clear('form') }} options={[['', 'Sin vincular'], ...options.map((i) => [i.id, i.name])]} /></Field>
        : <p className="text-xs muted">Si registras esa inversión en Inversiones, podrás vincularla aquí.</p>)}

      <MoneyFields money={money} finance={finance} errors={errors} clear={clear} label="Monto que debes" hint="El capital, sin intereses." />

      <div className="grid grid-cols-2 items-start gap-4">
        <Field label="Tasa de interés %" error={errors.rate} hint="Vacío: sin interés.">
          <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={rate} placeholder="0" aria-invalid={!!errors.rate} onChange={(e) => { setRate(e.target.value); clear('rate') }} />
        </Field>
        <Field label="La tasa es">
          <Select value={ratePeriod} onChange={(v) => { setRatePeriod(v); clear('form') }} options={[['annual', 'Anual (TEA)'], ['monthly', 'Mensual']]} />
        </Field>
        <Field label="Cuotas en total" error={errors.total}>
          <input inputMode="numeric" className={`${fieldCls} tabular-nums`} value={total} placeholder="Ej. 12" aria-invalid={!!errors.total} onChange={(e) => { setTotal(e.target.value); clear('total') }} />
        </Field>
        <Field label={item ? 'Pagadas al registrarla' : 'Cuotas ya pagadas'} error={errors.paid} hint="No crean gastos.">
          <input inputMode="numeric" className={`${fieldCls} tabular-nums`} value={paid} aria-invalid={!!errors.paid} onChange={(e) => { setPaid(e.target.value); clear('paid') }} />
        </Field>
      </div>
      <Field label={item ? 'Fecha de pago que tocaba al registrarla' : 'Próxima fecha de pago'} error={errors.due} hint="Las siguientes caen el mismo día de cada mes.">
        <input type="date" className={fieldCls} value={due} aria-invalid={!!errors.due} onChange={(e) => { setDue(e.target.value); clear('due') }} />
      </Field>
      {monthEnd && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" className="check" checked={last} onChange={(e) => setLast(e.target.checked)} />Vence el último día de cada mes
        </label>
      )}

      <BlockPicker value={block} onChange={setBlock} hint={hasPayments && block !== item.block ? 'Solo cambia los próximos abonos.' : `Los abonos se registran como gastos de ${blockOf(block).label}.`} />
      {needs && (
        <div className="space-y-2 rounded-lg bg-warn/10 px-3 py-2.5 text-xs text-warn">
          <p>Por el nombre parece una necesidad (salud, estudios, vivienda…). ¿Prefieres que sus abonos no ocupen tus Gustos?</p>
          <button type="button" className="min-h-9 rounded-lg border border-warn/50 px-2.5 font-medium" onClick={() => setBlock('needs')}>Contarla en Necesidades</button>
        </div>
      )}

      {plan && (
        <div aria-live="polite" className="space-y-1 rounded-xl bg-slate-100 px-3 py-2.5 text-xs dark:bg-ink-800">
          <dl className="space-y-1">
            <Line label="Cuota estimada">{show(plan.installment)}</Line>
            <Line label="Interés total">{show(plan.interest)}</Line>
            <Line label="Pagarás en total">{show(plan.total)}</Line>
          </dl>
          <p className="muted">Estimación con cuota fija. No incluye seguros, comisiones ni mora: manda el cronograma de quien te prestó.</p>
        </div>
      )}
      {notes.map((n) => <Warn key={n}>{n}</Warn>)}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}

// Abono: primero el monto, después qué cambia, y solo entonces se confirma.
export function PaymentModal({ item, finance, debts, today, api, onClose }) {
  const s = debtStatus(item, finance, today)
  const foreign = item.currency !== finance.currency
  const [amount, setAmount] = useState(centsToInput(s.next?.missing))
  const [rate, setRate] = useState('')
  const [date, setDate] = useState(today)
  const [review, setReview] = useState(null)
  const [error, setError] = useState('')
  const known = foreign ? suggestRate(finance, item.currency) : null
  const input = { amount: parseAmount(amount), date, ...(foreign ? { rate: parseRate(rate) } : {}) }
  const show = (c) => formatMoney(c, item.currency)
  const quick = [[s.partial ? `Completar la cuota ${s.next?.number}` : `Cuota ${s.next?.number}`, s.next?.missing], ['Todo lo que falta', s.remaining]].filter(([, v], i, l) => v && (i === 0 || v !== l[0][1]))

  const submit = (e) => {
    e.preventDefault()
    if (!review) {
      const p = paymentPreview(item, input, debts, finance, today)
      setError(p.error || '')
      return p.error ? undefined : setReview(p)
    }
    const r = api.pay(item.id, input)
    if (r.ok) return onClose()
    setReview(null)
    setError(r.error)
  }
  return (
    <Modal title="Registrar abono" onClose={onClose} onSubmit={submit}
      footer={<ModalFooter onClose={onClose} submitLabel={review ? 'Confirmar abono' : 'Revisar'}
        left={review && <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => setReview(null)}>Volver</button>} />}>
      <p className="break-words font-medium">{item.name}</p>
      {review ? (
        <div role="status" className="space-y-3 text-sm">
          <dl className="space-y-1">
            <Line label="Abono">{foreign ? `${moneyLabel(input.amount, item.currency)} (${formatMoney(review.amount, finance.currency)})` : show(input.amount)}</Line>
            <Line label="Fecha">{day(date)}</Line>
            <Line label="Cuotas pagadas">{review.before.installmentsPaid} → {review.after.installmentsPaid} de {item.installmentsTotal}</Line>
            {review.after.partial > 0 && <Line label="A cuenta de la siguiente">{show(review.after.partial)}</Line>}
            <Line label="Falta por pagar">{show(review.before.remaining)} → {show(review.after.remaining)}</Line>
            <Line label="Próximo pago">{review.after.next ? `${day(review.after.next.date)} · ${show(review.after.next.missing)}` : 'Ninguno: deuda pagada'}</Line>
          </dl>
          <p className="text-xs muted">Se registra como gasto en {blockOf(item.block).label}. Para deshacerlo, borra ese gasto y la deuda se recalcula sola.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Montos rápidos">
            {quick.map(([l, v]) => <button key={l} type="button" onClick={() => { setAmount(centsToInput(v)); setError('') }} className="min-h-9 rounded-lg border border-slate-300 px-3 py-1.5 text-xs tabular-nums hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-800">{l}: {show(v)}</button>)}
          </div>
          <Field label={`Monto (${item.currency})`} hint="Puede ser otro monto: una cuota cuenta como pagada cuando se completa. Seguros, comisiones o mora van en un gasto aparte.">
            <input autoFocus inputMode="decimal" className={`${fieldCls} !text-base tabular-nums`} value={amount} onChange={(e) => { setAmount(e.target.value); setError('') }} />
          </Field>
          {foreign && (
            <div className="space-y-1.5">
              <Field label={`Tipo de cambio: ${finance.currency} por 1 ${item.currency}`}>
                <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={rate} placeholder="Ej. 3.75" onChange={(e) => { setRate(e.target.value); setError('') }} />
              </Field>
              {known && <button type="button" className="min-h-9 text-left text-xs text-accent hover:underline" onClick={() => { setRate(rateText(known.rate)); setError('') }}>Usar {rateText(known.rate)}, {known.source === 'reference' ? 'tu tipo de referencia' : 'el último que usaste'}</button>}
              {input.amount > 0 && input.rate > 0 && <p className="text-xs muted tabular-nums">Equivale a {formatMoney(convert(input.amount, input.rate), finance.currency)}.</p>}
            </div>
          )}
          <Field label="Fecha en que lo pagaste">
            <input type="date" className={fieldCls} value={date} max={today} onChange={(e) => { setDate(e.target.value); setError('') }} />
          </Field>
        </>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}
