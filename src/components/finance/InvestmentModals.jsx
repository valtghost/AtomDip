import { useEffect, useRef, useState } from 'react'
import Modal, { Field, ModalFooter, Segmented, fieldCls } from './Modal.jsx'
import DatePicker from '../DatePicker.jsx'
import { PAST_DATES } from '../../lib/datepick.js'
import Select from '../Select.jsx'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import { CURRENCIES, formatMoney } from '../../lib/finance.js'
import { MAIN_CURRENCIES, RATE_SCALE, rateText } from '../../lib/fx.js'
import { nameOf } from '../../lib/assets.js'
import { unitsFor } from '../../lib/buying.js'
import { FAIL_TEXT, PRICES_URL, TTL } from '../../lib/prices.js'
import { useAsset, useBuyPrice, useBuyRate } from '../../lib/useBuying.js'
import { usePrices } from '../../lib/usePrices.js'
import AssetFound, { metalOf } from './AssetFound.jsx'
import { PriceConsent, StockKey } from './PriceSetup.jsx'
import { dayText, unitName } from './priceText.js'
import { ASSET_TYPES, closeError, closePreview, costOf, MAX_NAME, METALS, parseScaled, resultText, scaledText, unitCostText, UNITS } from '../../lib/investments.js'
import Outcome from './Outcome.jsx'
import { uid } from '../../lib/habits.js'
import { m, tr } from '../../lib/i18n.js'
import { trx } from '../trx.js'

export const currencyCodes = (...first) => [...new Set([...first.filter(Boolean), ...MAIN_CURRENCIES, ...CURRENCIES])]

const BAD_PRICE = m('Escribe un precio mayor que cero, con un solo separador decimal (ej. 1250.50).')
const priceLabel = (type, per) => (per === 'total' ? tr('Valor actual de toda la inversión') : type === 'gold' ? tr('Precio actual por onza troy de metal fino') : tr('Precio actual por unidad'))

// Por qué no hay precio y qué se le pide al usuario.
const askFor = (kind) => (kind === 'nopast' ? tr('No hay precio de ese día.') : FAIL_TEXT[kind] || tr('No se pudo consultar el precio.'))

// Alta y edición. Terminada, o registrada con otra moneda principal: solo nombre y moneda de consulta.
// El activo sale del nombre y el precio, del mercado en la fecha de compra (useBuying.js); con el monto, las unidades se estiman solas.
// from: { money, date, record?, tag? } del gasto que se está anotando (NewInvestmentModal). record: ese gasto es nuevo y lo registra este formulario,
// con el monto de aquí; sin él ya existe y no se ofrece registrarlo otra vez. onCreated(id, { name, amount }), en moneda principal.
export function InvestmentModal({ item, from, finance, today, api, prices, onClose, onCreated, onNeedCurrency }) {
  const base = finance.currency
  const limited = !!item && (item.status === 'closed' || item.baseCurrency !== base)
  const cost = !item ? from?.money : item.buyCurrency === base ? { amount: item.costBasis } : { amount: costOf(item), fx: { amount: item.costBasis, currency: item.buyCurrency, rate: item.fxRateAtBuy } }
  const money = useMoneyInput(cost, finance)
  const [name, setName] = useState(item?.name || '')
  const [type, setType] = useState(item?.assetType || 'crypto')
  const [picked, setPicked] = useState(item?.symbol ? { symbol: item.symbol, name: '' } : null) // elegido a mano: manda sobre el nombre
  const [typing, setTyping] = useState(false) // se escribe el símbolo
  const [unit, setUnit] = useState(item?.unit || 'oz')
  const [quantity, setQuantity] = useState(item?.quantity ? scaledText(item.quantity) : null) // null: la que se estima
  const [paid, setPaid] = useState('') // precio pagado por unidad, si no hay uno en línea
  const [buyDate, setBuyDate] = useState(item?.buyDate || (from?.date && from.date <= today ? from.date : today))
  const [display, setDisplay] = useState(item?.displayCurrency || base)
  const [expense, setExpense] = useState(false)
  const [newId] = useState(uid) // uno por formulario: guardar dos veces no crea dos
  const [errors, setErrors] = useState({})
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))

  const market = type !== 'custom' && !limited
  const on = market && prices.on === true
  const found = useAsset({ type: limited ? 'custom' : type, text: name, on, stockKey: prices.prices.key })
  const symbol = picked ? picked.symbol.trim().toUpperCase() : found.asset?.symbol || ''
  const asset = !market || !symbol ? null : type === 'gold' ? metalOf(symbol) : { symbol, name: picked ? picked.name || nameOf(type, symbol) : found.asset.name }
  const noKey = type === 'equity' && !prices.hasKey && !PRICES_URL
  // Una inversión que ya tiene cantidad no se recalcula: es un dato del usuario.
  const fill = !item?.quantity
  const [again, setAgain] = useState(0)
  const price = useBuyPrice({ again, want: on && fill && !noKey, asset: { assetType: type, symbol, unit: type === 'gold' ? unit : undefined }, day: buyDate, today, buyCurrency: money.currency, finance, prices: prices.prices, absorb: prices.absorb })

  // Tipo de cambio del día de la compra, propuesto en el campo. Lo que escriba el usuario no se toca.
  const buyRate = useBuyRate({ want: on && money.foreign && (!item || money.currency !== item.buyCurrency || buyDate !== item.buyDate), currency: money.currency, day: buyDate, today, finance, absorb: prices.absorb })
  const auto = useRef('')
  const proposed = buyRate.status === 'ok' ? rateText(buyRate.value.rate) : ''
  useEffect(() => {
    if (!money.foreign || (money.rate !== '' && money.rate !== auto.current) || money.rate === proposed) return
    auto.current = proposed
    money.setRate(proposed)
  }, [proposed, money.foreign]) // eslint-disable-line react-hooks/exhaustive-deps
  const rateNote = !on || !money.foreign ? '' : buyRate.status === 'busy' ? tr('Consultando el tipo de cambio…') : buyRate.status === 'failed' ? tr('No se pudo consultar el tipo de cambio de esa fecha: escríbelo.')
    : proposed && money.rate === proposed ? (buyRate.value.source === 'reference' ? tr('Tu tipo de cambio guardado.') : tr('Automático: Frankfurter, {date}. Corrígelo si te aplicaron otro.', { date: dayText(buyRate.value.date) })) : ''

  const paidPrice = paid.trim() ? parseScaled(paid) : null
  const unitPrice = price.status === 'ok' ? price.value.unitPrice : paidPrice
  const estimate = market && fill ? unitsFor(money.cents, unitPrice) : null
  const offered = !!item && quantity === null && estimate // a una ya registrada se le propone, no se le cambia
  const shownQuantity = quantity ?? (item || !estimate ? '' : scaledText(estimate))
  const amount = shownQuantity.trim() ? parseScaled(shownQuantity) : null
  const estimated = quantity === null && !item && !!estimate
  const askPaid = market && fill && !!name.trim() && price.status !== 'ok' && price.status !== 'busy' && found.status !== 'busy'
  const kind = { assetType: type, unit }
  // Se deriva de lo escrito: no es un campo ni se guarda (unitCost en lib/investments.js). Con las unidades estimadas sería el mismo precio.
  const each = estimated ? '' : unitCostText(money.cents, amount, money.currency, kind)
  const eachBase = each && money.foreign ? unitCostText(money.baseCents, amount, base, kind) : ''
  const word = type !== 'gold' ? tr('unidad') : unit === 'g' ? tr('gramo') : tr('onza troy')

  const submit = (e) => {
    e.preventDefault()
    let r
    if (limited) {
      if (!name.trim()) return setErrors({ name: tr('Escribe un nombre para la inversión.') })
      r = api.edit(item.id, { name, displayCurrency: display })
    } else {
      const errs = money.errors(tr('100 o 100.50'))
      const q = shownQuantity.trim() ? amount : undefined
      if (!name.trim()) errs.name = tr('Escribe un nombre para la inversión.')
      if (q === null) errs.quantity = tr('Escribe una cantidad mayor que cero, con un solo separador decimal, o déjala vacía.')
      else if (!q && (price.status === 'busy' || (on && found.status === 'busy'))) errs.quantity = tr('Consultando el precio: espera un segundo o escribe la cantidad.')
      else if (estimated && buyDate === today && price.status === 'ok' && Date.now() - price.value.quote.fetchedAt > TTL) {
        errs.quantity = tr('El precio ya tenía un rato: lo estoy actualizando. Revisa la cantidad y guarda.')
        setAgain((n) => n + 1)
      }
      if (askPaid && paid.trim() && !paidPrice) errs.paid = tr(BAD_PRICE)
      if (type === 'gold' && !symbol) errs.metal = tr('Elige el metal.')
      setErrors(errs)
      if (Object.keys(errs).length) return
      const draft = {
        name, assetType: type, symbol: market && symbol ? symbol : undefined, quantity: q, unit: type === 'gold' ? unit : undefined, buyDate, costBasis: money.cents, buyCurrency: money.currency,
        fxRateAtBuy: money.foreign ? money.rateValue : RATE_SCALE, displayCurrency: display,
        ...(market && fill && unitPrice && q ? { buyUnitPrice: unitPrice } : {}),
      }
      r = item ? api.edit(item.id, draft) : api.create(draft, { id: newId, expense: from ? !!from.record : expense, tag: from?.tag })
    }
    if (r.need === 'currency') return onNeedCurrency()
    if (!r.ok) return setErrors({ form: r.error })
    if (!item) onCreated?.(r.id, { name: name.trim(), amount: money.baseCents })
    onClose()
  }
  const changeType = (t) => { setType(t); setPicked(null); setTyping(false); clear('form') }

  return (
    <Modal title={item ? tr('Editar inversión') : tr('Nueva inversión')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      {limited && <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">{item.status === 'closed' ? tr('Está terminada: reábrela para corregir sus datos.') : tr('Se registró con {baseCurrency} como moneda principal: aquí solo cambian el nombre y la moneda de consulta.', { baseCurrency: item.baseCurrency })}</p>}
      <div className="space-y-1.5">
        <Field label={tr('Nombre')} error={errors.name} hint={market && !name.trim() ? tr('El nombre o el símbolo: bitcoin, SOL, oro, AAPL…') : ''}>
          <input autoFocus className={fieldCls} value={name} maxLength={MAX_NAME} placeholder={tr('Ej. Oro, BTC, Mi puesto')} aria-invalid={!!errors.name} onChange={(e) => { setName(e.target.value); clear('name') }} />
        </Field>
        {market && name.trim() && !typing && <AssetFound type={type} text={name} on={on} found={found} asset={asset} price={price} past={buyDate !== today} unit={unit} currency={money.currency} base={base} canChange={type !== 'gold'}
          onPick={(a) => { setPicked(a); clear('form') }} onType={changeType} onChange={() => { setPicked({ symbol, name: '' }); setTyping(true) }} />}
      </div>
      {!limited && (
        <>
          <Field label={tr('Tipo de activo')}>
            <Select value={type} onChange={changeType} options={ASSET_TYPES} />
          </Field>
          {market && <PriceConsent prices={prices} />}
          {on && type === 'equity' && !PRICES_URL && <StockKey prices={prices} />}
          {(type === 'crypto' || type === 'equity') && (typing || (!asset && name.trim() && !found.choices.length && found.status !== 'busy')) && (
            <Field label={tr('Símbolo (opcional)')} hint={type === 'crypto' ? tr('Para consultar su precio. Ej. BTC, ETH.') : tr('Ej. VOO, AAPL.')}>
              <input autoFocus={typing} className={`${fieldCls} uppercase`} value={picked?.symbol || ''} maxLength={12} autoComplete="off" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
                onChange={(e) => { setPicked(e.target.value.trim() ? { symbol: e.target.value, name: '' } : null); clear('form') }} />
            </Field>
          )}
          {type === 'gold' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr('Metal')} error={errors.metal}>
                <Select value={symbol} onChange={(s) => { setPicked(s ? { symbol: s, name: '' } : null); clear('metal') }} options={symbol ? METALS : [['', tr('Elige…')], ...METALS]} />
              </Field>
              <Field label={tr('Unidad')}>
                <Select value={unit} onChange={setUnit} options={UNITS} />
              </Field>
            </div>
          )}
          <Field label={tr('Fecha de compra')} hint={tr('El día en que pagaste.')}>
            <DatePicker value={buyDate} max={today} quick={PAST_DATES} onChange={(k) => { setBuyDate(k); clear('form') }} />
          </Field>
          <MoneyFields money={money} finance={finance} errors={errors} clear={clear} rateNote={rateNote} hint={tr('Lo que pagaste en total, no por unidad.')} />
          {askPaid && (
            <Field label={tr('Precio pagado por {word} ({currency}, opcional)', { word, currency: money.currency })} error={errors.paid} hint={`${price.status === 'failed' ? `${askFor(price.kind)} ` : ''}${tr('Escríbelo y la cantidad se calcula sola, o pon la cantidad.')}`}>
              <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={paid} aria-invalid={!!errors.paid} onChange={(e) => { setPaid(e.target.value); clear('paid'); clear('quantity') }} />
            </Field>
          )}
          <Field label={estimated ? tr('Cantidad estimada') : tr('Cantidad (opcional)')} error={errors.quantity}
            hint={`${type === 'gold' ? (unit === 'g' ? tr('Gramos de metal fino: una joya lleva menos y no se paga como onza. ') : tr('Onzas troy de metal fino: una joya lleva menos y no se paga como onza. ')) : ''}${estimated ? tr('Sale de tu monto y ese precio. Corrígela con la que recibiste: la comisión la cambia.') : type === 'custom' ? tr('Unidades compradas. Si pones 60 y gastas 100, el costo unitario se calcula solo.') : tr('Sin ella no se puede calcular su valor.')}`}>
            <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={shownQuantity} placeholder={type === 'custom' ? tr('Ej. 60') : tr('Ej. 0.5')} aria-invalid={!!errors.quantity} onChange={(e) => { setQuantity(e.target.value); clear('quantity') }} />
          </Field>
          {(offered || (!item && quantity !== null && estimate)) && (
            <button type="button" className="min-h-9 text-left text-xs text-accent hover:underline tabular-nums" onClick={() => { setQuantity(item ? scaledText(estimate) : null); clear('quantity') }}>{tr('Usar la estimada: {estimate}', { estimate: scaledText(estimate) })}</button>
          )}
          <div aria-live="polite">
            {each && (
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg bg-slate-100 px-3 py-2.5 text-sm dark:bg-ink-800">
                <span className="text-xs muted">{tr('Costo unitario')}</span>
                <span className="min-w-0 break-words font-medium tabular-nums">{each}</span>
                {eachBase && <span className="w-full text-right text-xs tabular-nums muted">{eachBase}</span>}
              </p>
            )}
          </div>
        </>
      )}
      <Field label={tr('Moneda de consulta')} hint={tr('En qué moneda quieres verla. No cambia tus totales.')}>
        <Select value={display} onChange={setDisplay} options={currencyCodes(base, display).map((c) => [c, c])} />
      </Field>
      {!item && (
        <>
          {from?.record ? <Recording before={from.money?.amount} now={money.baseCents} currency={base} /> : from ? <p className="text-xs muted">{tr('El gasto es el que estabas anotando: al guardar vuelves a él, con esta inversión elegida.')}</p> : <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 check" checked={expense} onChange={(e) => setExpense(e.target.checked)} />
            <span>{trx('Registrar también como gasto de Ahorro / Inversión<1>No lo marques si ya anotaste ese gasto: se contaría dos veces.</1>', { 1: (c) => <span className="block text-xs muted">{c}</span> })}
            </span>
          </label>}
          {!market && <p className="text-xs muted">{tr('¿Sabes cuánto vale hoy? Es opcional: guárdala y usa «Precio a mano».')}</p>}
        </>
      )}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}

// Lo que pasará con el gasto que se estaba anotando. Si ya decía otro monto, manda el de la inversión, y se dice antes de guardar.
function Recording({ before, now, currency }) {
  return (
    <div className="space-y-1 text-xs" aria-live="polite">
      <p className="muted">{tr('Al guardar se registra también el gasto, una sola vez: se descuenta de tu disponible y suma en Ahorro / Inversión.')}</p>
      {before > 0 && now > 0 && before !== now && <p className="text-warn tabular-nums">{tr('Tu gasto decía {before}: se registrará {now}.', { before: formatMoney(before, currency), now: formatMoney(now, currency) })}</p>}
    </div>
  )
}

// Alta desde el formulario de un gasto. Los precios se consultan solo mientras está abierta, y solo el del activo que se escribe.
const NONE = []
export function NewInvestmentModal({ money, date, record, tag, ...props }) {
  const prices = usePrices(NONE, props.finance)
  return <InvestmentModal {...props} from={{ money, date, record, tag }} prices={prices} onNeedCurrency={props.onClose} />
}

// Valor actual, opcional y aparte del alta: cuánto vale hoy, no cuánto costó.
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
    if (!p) return setError(tr(BAD_PRICE))
    save({ price: p, currency, per })
  }
  return (
    <Modal title={tr('Precio a mano')} onClose={onClose} onSubmit={submit}
      footer={<ModalFooter onClose={onClose} left={m && <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => save(null)}>{tr('Quitar precio')}</button>} />}>
      <p className="break-words text-sm muted">{tr('{name}. Se mostrará como escrito por ti, con la hora en que lo guardes.', { name: item.name })}</p>
      {item.quantity ? <Segmented label={tr('Qué escribes')} options={[['unit', item.assetType === 'gold' ? tr('Por onza') : tr('Por unidad')], ['total', tr('Valor total')]]} value={per} onChange={setPer} />
        : <p className="text-xs muted">{tr('Sin cantidad se escribe el valor de toda la inversión.')}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-3">
        <Field label={priceLabel(item.assetType, per)} error={error}>
          <input autoFocus inputMode="decimal" className={`${fieldCls} tabular-nums`} value={price} aria-invalid={!!error} onChange={(e) => { setPrice(e.target.value); setError('') }} />
        </Field>
        <Field label={tr('Moneda')}>
          <Select value={currency} onChange={setCurrency} options={currencyCodes(finance.currency, currency).map((c) => [c, c])} />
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
      const errs = nothing ? {} : money.errors(tr('120 o 0'))
      if (money.cents == null) errs.amount = tr('Escribe cuánto recibiste, o 0 si no recibiste nada.')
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
    <Modal title={tr('Terminar inversión')} onClose={onClose} onSubmit={submit}
      footer={<ModalFooter onClose={onClose} submitLabel={review ? tr('Confirmar y terminar') : tr('Ver resultado')}
        left={review && <button type="button" className="rounded-lg px-3 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => setReview(false)}>{tr('Volver')}</button>} />}>
      <p className="break-words font-medium">{item.name}</p>
      {review ? (
        <div role="status" className="space-y-3">
          <Outcome result={preview.result} text={resultText(preview.result, finance.currency)} />
          <dl className="space-y-1 text-sm">
            {[[tr('Costo'), preview.cost], [tr('Devuelto antes'), preview.returned], [tr('Cobrado al terminar'), preview.proceeds]].map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3"><dt className="muted">{l}</dt><dd className="tabular-nums">{show(v)}</dd></div>
            ))}
          </dl>
          <p className="text-xs muted">{proceeds > 0 && record ? tr('Lo cobrado se registra como ingreso extra. Sus ingresos quedan bloqueados hasta que la reabras.') : tr('Sus ingresos quedan bloqueados hasta que la reabras.')}</p>
        </div>
      ) : (
        <>
          <Field label={tr('Fecha en que terminó')}>
            <DatePicker value={date} min={item.buyDate} max={today} quick={PAST_DATES} onChange={(k) => { setDate(k); clear('form') }} />
          </Field>
          <p className="text-xs muted">{tr('Lo que recibiste al venderla, sin contar los retornos ya anotados. 0 si no recibiste nada.')}</p>
          <MoneyFields money={money} finance={finance} errors={errors} clear={clear} autoFocus />
          {money.cents > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 check" checked={record} onChange={(e) => setRecord(e.target.checked)} />
              <span>{trx('Registrar como ingreso extra<1>Desmárcalo si ese dinero ya está en tus ingresos. Si marcas, cuenta en tu 50/30/20.</1>', { 1: (c) => <span className="block text-xs muted">{c}</span> })}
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
