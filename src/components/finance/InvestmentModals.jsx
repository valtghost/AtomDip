import { useState } from 'react'
import Modal, { Field, ModalFooter, Segmented, fieldCls, selectCls } from './Modal.jsx'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import { CURRENCIES, formatMoney } from '../../lib/finance.js'
import { MAIN_CURRENCIES, RATE_SCALE } from '../../lib/fx.js'
import { ASSET_TYPES, closeError, closePreview, costOf, MAX_NAME, METALS, parseScaled, resultText, scaledText, UNITS } from '../../lib/investments.js'
import Outcome from './Outcome.jsx'

export const currencyCodes = (...first) => [...new Set([...first.filter(Boolean), ...MAIN_CURRENCIES, ...CURRENCIES])]

const BAD_PRICE = 'Escribe un precio mayor que cero, con un solo separador decimal (ej. 1250.50).'
const priceLabel = (type, per) => (per === 'total' ? 'Valor actual de toda la inversión' : type === 'gold' ? 'Precio actual por onza troy de metal fino' : 'Precio actual por unidad')

// Alta y edición. Terminada, o registrada con otra moneda principal: solo nombre y moneda de consulta.
export function InvestmentModal({ item, finance, today, api, onClose, onNeedCurrency }) {
  const base = finance.currency
  const limited = !!item && (item.status === 'closed' || item.baseCurrency !== base)
  const cost = !item ? undefined : item.buyCurrency === base ? { amount: item.costBasis } : { amount: costOf(item), fx: { amount: item.costBasis, currency: item.buyCurrency, rate: item.fxRateAtBuy } }
  const money = useMoneyInput(cost, finance)
  const [name, setName] = useState(item?.name || '')
  const [type, setType] = useState(item?.assetType || 'crypto')
  const [symbol, setSymbol] = useState(item && item.assetType !== 'gold' ? item.symbol || '' : '')
  const [metal, setMetal] = useState(item?.assetType === 'gold' ? item.symbol : 'XAU')
  const [unit, setUnit] = useState(item?.unit || 'oz')
  const [quantity, setQuantity] = useState(item?.quantity ? scaledText(item.quantity) : '')
  const [buyDate, setBuyDate] = useState(item?.buyDate || today)
  const [display, setDisplay] = useState(item?.displayCurrency || base)
  const [price, setPrice] = useState('')
  const [priceCurrency, setPriceCurrency] = useState(base)
  const [expense, setExpense] = useState(false)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))
  const per = quantity.trim() ? 'unit' : 'total'

  const submit = (e) => {
    e.preventDefault()
    let r
    if (limited) {
      if (!name.trim()) return setErrors({ name: 'Escribe un nombre para la inversión.' })
      r = api.edit(item.id, { name, displayCurrency: display })
    } else {
      const errs = money.errors('100 o 100.50')
      const q = quantity.trim() ? parseScaled(quantity) : undefined
      const p = price.trim() ? parseScaled(price) : undefined
      if (!name.trim()) errs.name = 'Escribe un nombre para la inversión.'
      if (q === null) errs.quantity = 'Escribe una cantidad mayor que cero, con un solo separador decimal, o déjala vacía.'
      if (p === null) errs.price = BAD_PRICE
      setErrors(errs)
      if (Object.keys(errs).length) return
      const draft = {
        name, assetType: type, symbol: type === 'gold' ? metal : type === 'custom' ? undefined : symbol.trim() || undefined,
        quantity: q, unit: type === 'gold' ? unit : undefined, buyDate, costBasis: money.cents, buyCurrency: money.currency,
        fxRateAtBuy: money.foreign ? money.rateValue : RATE_SCALE, displayCurrency: display,
      }
      r = item ? api.edit(item.id, draft) : api.create(draft, { expense })
      if (r.ok && !item && p) r = api.setPrice(r.id, { price: p, currency: priceCurrency, per })
    }
    if (r.need === 'currency') return onNeedCurrency()
    if (!r.ok) return setErrors({ form: r.error })
    onClose()
  }

  return (
    <Modal title={item ? 'Editar inversión' : 'Nueva inversión'} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      {limited && <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">{item.status === 'closed' ? 'Está terminada: reábrela para corregir sus datos.' : `Se registró con ${item.baseCurrency} como moneda principal: aquí solo cambian el nombre y la moneda de consulta.`}</p>}
      <Field label="Nombre" error={errors.name}>
        <input autoFocus className={fieldCls} value={name} maxLength={MAX_NAME} placeholder="Ej. Oro, BTC, Mi puesto" aria-invalid={!!errors.name} onChange={(e) => { setName(e.target.value); clear('name') }} />
      </Field>
      {!limited && (
        <>
          <Field label="Tipo de activo">
            <select className={selectCls} value={type} onChange={(e) => { setType(e.target.value); clear('form') }}>
              {ASSET_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          {(type === 'crypto' || type === 'equity') && (
            <Field label="Símbolo (opcional)" hint={type === 'crypto' ? 'Ej. BTC, ETH. Sirve para consultar el precio.' : 'Ej. VOO, AAPL.'}>
              <input className={`${fieldCls} uppercase`} value={symbol} maxLength={12} autoComplete="off" onChange={(e) => { setSymbol(e.target.value); clear('form') }} />
            </Field>
          )}
          {type === 'gold' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Metal">
                <select className={selectCls} value={metal} onChange={(e) => setMetal(e.target.value)}>{METALS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </Field>
              <Field label="Unidad">
                <select className={selectCls} value={unit} onChange={(e) => setUnit(e.target.value)}>{UNITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </Field>
            </div>
          )}
          <Field label="Cantidad (opcional)" error={errors.quantity} hint="Sin ella no se calcula el valor actual por unidad.">
            <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={quantity} placeholder="Ej. 0.5" aria-invalid={!!errors.quantity} onChange={(e) => { setQuantity(e.target.value); clear('quantity') }} />
          </Field>
          <Field label="Fecha de compra">
            <input type="date" className={fieldCls} value={buyDate} max={today} onChange={(e) => { setBuyDate(e.target.value); clear('form') }} />
          </Field>
          <p className="text-xs muted">Cuánto invertiste en total, en la moneda en la que pagaste. El tipo de cambio queda congelado.</p>
          <MoneyFields money={money} finance={finance} errors={errors} clear={clear} />
        </>
      )}
      <Field label="Moneda de consulta" hint="Solo cambia cómo se muestra. Los totales siguen en tu moneda principal.">
        <select className={selectCls} value={display} onChange={(e) => setDisplay(e.target.value)}>{currencyCodes(base, display).map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </Field>
      {!item && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-3">
            <Field label={`${priceLabel(type, per)} (opcional)`} error={errors.price}>
              <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={price} placeholder="A mano" aria-invalid={!!errors.price} onChange={(e) => { setPrice(e.target.value); clear('price') }} />
            </Field>
            <Field label="Moneda del precio">
              <select className={selectCls} value={priceCurrency} onChange={(e) => setPriceCurrency(e.target.value)}>{currencyCodes(base).map((c) => <option key={c} value={c}>{c}</option>)}</select>
            </Field>
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" checked={expense} onChange={(e) => setExpense(e.target.checked)} />
            <span>Registrar también como gasto de Ahorro / Inversión
              <span className="block text-xs muted">Déjalo sin marcar si la compra ya está en tus gastos: se contaría dos veces.</span>
            </span>
          </label>
        </>
      )}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}

export function PriceModal({ item, finance, api, onClose }) {
  const m = item.manual
  const [price, setPrice] = useState(m ? scaledText(m.price) : '')
  const [currency, setCurrency] = useState(m?.currency || (item.assetType === 'crypto' || item.assetType === 'gold' ? 'USD' : finance.currency))
  const [per, setPer] = useState(item.quantity ? m?.per || 'unit' : 'total')
  const [error, setError] = useState('')
  const save = (value) => {
    const r = api.setPrice(item.id, value)
    if (!r.ok) return setError(r.error)
    onClose()
  }
  const submit = (e) => {
    e.preventDefault()
    const p = parseScaled(price)
    if (!p) return setError(BAD_PRICE)
    save({ price: p, currency, per })
  }
  return (
    <Modal title="Precio a mano" onClose={onClose} onSubmit={submit}
      footer={<ModalFooter onClose={onClose} left={m && <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => save(null)}>Quitar precio</button>} />}>
      <p className="break-words text-sm muted">{item.name}. Se mostrará como escrito por ti, con la hora en que lo guardes.</p>
      {item.quantity ? <Segmented label="Qué escribes" options={[['unit', item.assetType === 'gold' ? 'Por onza' : 'Por unidad'], ['total', 'Valor total']]} value={per} onChange={setPer} />
        : <p className="text-xs muted">Sin cantidad se escribe el valor de toda la inversión.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-3">
        <Field label={priceLabel(item.assetType, per)} error={error}>
          <input autoFocus inputMode="decimal" className={`${fieldCls} tabular-nums`} value={price} aria-invalid={!!error} onChange={(e) => { setPrice(e.target.value); setError('') }} />
        </Field>
        <Field label="Moneda">
          <select className={selectCls} value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencyCodes(finance.currency, currency).map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </Field>
      </div>
    </Modal>
  )
}

// Terminar: primero los datos, después el resultado, y solo entonces se confirma.
export function CloseModal({ item, finance, today, api, onClose }) {
  const money = useMoneyInput(undefined, finance)
  const [date, setDate] = useState(today)
  const [record, setRecord] = useState(true)
  const [review, setReview] = useState(false)
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))
  const nothing = money.cents === 0
  const proceeds = nothing ? 0 : money.baseCents || 0
  const preview = closePreview(item, finance, proceeds)
  const show = (c) => formatMoney(c, finance.currency)

  const submit = (e) => {
    e.preventDefault()
    if (!review) {
      const errs = nothing ? {} : money.errors('120 o 0')
      if (money.cents == null) errs.amount = 'Escribe cuánto recibiste, o 0 si no recibiste nada.'
      const wrong = !Object.keys(errs).length && closeError(item, finance, { date, proceeds }, today)
      if (wrong) errs.form = wrong
      setErrors(errs)
      if (!Object.keys(errs).length) setReview(true)
      return
    }
    const sale = nothing ? { amount: 0 } : money.foreign ? { fx: { amount: money.cents, currency: money.currency, rate: money.rateValue } } : { amount: money.cents }
    const r = api.close(item.id, { date, sale, record })
    if (!r.ok) { setReview(false); return setErrors({ form: r.error }) }
    onClose()
  }

  return (
    <Modal title="Terminar inversión" onClose={onClose} onSubmit={submit}
      footer={<ModalFooter onClose={onClose} submitLabel={review ? 'Confirmar y terminar' : 'Ver resultado'}
        left={review && <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => setReview(false)}>Volver</button>} />}>
      <p className="break-words font-medium">{item.name}</p>
      {review ? (
        <div role="status" className="space-y-3">
          <Outcome result={preview.result} text={resultText(preview.result, finance.currency)} />
          <dl className="space-y-1 text-sm">
            {[['Costo', preview.cost], ['Devuelto antes', preview.returned], ['Cobrado al terminar', preview.proceeds]].map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3"><dt className="muted">{l}</dt><dd className="tabular-nums">{show(v)}</dd></div>
            ))}
          </dl>
          <p className="text-xs muted">{proceeds > 0 && record ? 'Lo cobrado se registra como ingreso extra. ' : ''}Sus ingresos quedan bloqueados hasta que la reabras.</p>
        </div>
      ) : (
        <>
          <Field label="Fecha en que terminó">
            <input type="date" className={fieldCls} value={date} min={item.buyDate} max={today} onChange={(e) => { setDate(e.target.value); clear('form') }} />
          </Field>
          <p className="text-xs muted">Lo que recibiste al venderla o liquidarla, sin contar los retornos ya registrados. Escribe 0 si no recibiste nada.</p>
          <MoneyFields money={money} finance={finance} errors={errors} clear={clear} autoFocus />
          {money.cents > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" checked={record} onChange={(e) => setRecord(e.target.checked)} />
              <span>Registrar como ingreso extra
                <span className="block text-xs muted">Desmárcalo si ese dinero ya está en tus ingresos. Si marcas, cuenta en tu 50/30/20.</span>
              </span>
            </label>
          )}
          {money.cents > 0 && <p className="text-xs muted tabular-nums" aria-live="polite">{resultText(preview.result, finance.currency)}</p>}
        </>
      )}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}
