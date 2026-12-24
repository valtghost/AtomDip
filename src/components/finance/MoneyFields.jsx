import { useState } from 'react'
import { Field, fieldCls } from './Modal.jsx'
import Select from '../Select.jsx'
import { CURRENCIES, centsToInput, formatMoney, parseAmount } from '../../lib/finance.js'
import { byCurrency, convert, fxError, MAIN_CURRENCIES, moneyOf, parseRate, rateText, suggestRate } from '../../lib/fx.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { tr } from '../../lib/i18n.js'

export const moneyLabel = (cents, code) => `${formatMoney(cents, code)} ${code}`

// Monto de un formulario, en la moneda principal o en otra (fx.js). `item`: con qué se rellena. `prev`: lo que se está
// editando (undefined al crear). payload() no manda nada de dinero si no cambió: así un tipo «por confirmar» sigue así.
export function useMoneyInput(item, finance, prev) {
  const base = finance.currency
  const [currency, setCurrency] = useState(item?.fx?.currency || base)
  const [amount, setAmount] = useState(centsToInput(item?.fx ? item.fx.amount : item?.amount))
  const [rate, setRate] = useState(item?.fx ? rateText(item.fx.rate) : '')
  const foreign = currency !== base
  const cents = parseAmount(amount)
  const rateValue = foreign ? parseRate(rate) : null
  const baseCents = foreign ? convert(cents, rateValue) : cents

  const errors = (example) => {
    if (cents == null || cents <= 0) return { amount: tr('Escribe un monto mayor a 0 (ej. {example}).', { example }) }
    if (!foreign) return {}
    if (rateValue == null) return { rate: rate.trim() ? tr('No se entiende ese tipo de cambio. Usa un solo separador decimal (ej. 3.75).') : tr('Escribe el tipo de cambio: cuántos {base} es 1 {currency}.', { base, currency }) }
    const e = fxError({ amount: cents, currency, rate: rateValue }, base)
    return e ? { rate: e } : {}
  }
  const payload = () => {
    if (!foreign) return { amount: cents, ...(prev?.fx ? { fx: null } : {}) }
    const same = prev?.fx && prev.fx.amount === cents && prev.fx.currency === currency && prev.fx.rate === rateValue
    return same ? {} : { fx: { amount: cents, currency, rate: rateValue } }
  }
  const changeCurrency = (c) => {
    // Al ir y volver de la moneda original sin haber tocado el monto, cada moneda muestra el suyo (10 USD no pasan a ser 10 soles).
    if (item?.fx) {
      const [other, own] = [centsToInput(item.fx.amount), centsToInput(item.amount)]
      if (c === base && currency === item.fx.currency && amount === other) setAmount(own)
      else if (c === item.fx.currency && currency === base && amount === own) setAmount(other)
    }
    setCurrency(c)
    setRate(item?.fx?.currency === c ? rateText(item.fx.rate) : '')
  }

  return { base, currency, amount, rate, foreign, cents, rateValue, baseCents, setAmount, setRate, changeCurrency, errors, payload }
}

// rateNote: de dónde salió el tipo propuesto, si no lo escribió el usuario.
export function MoneyFields({ money, finance, errors, clear, autoFocus, rateNote = '', example = '0.00', amountClass = '', label = tr('Monto'), hint }) {
  const { base, currency, foreign, baseCents } = money
  const codes = [...new Set([base, ...MAIN_CURRENCIES, ...CURRENCIES, currency])]
  const last = foreign ? suggestRate(finance, currency) : null
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-3">
        <Field label={`${label} (${currency})`} error={errors.amount} hint={hint}>
          <input autoFocus={autoFocus} inputMode="decimal" className={`${fieldCls} tabular-nums ${amountClass}`} value={money.amount} placeholder={example}
            aria-invalid={!!errors.amount} onChange={(e) => { money.setAmount(e.target.value); clear('amount') }} />
        </Field>
        <Field label={tr('Moneda')}>
          <Select value={currency} onChange={(c) => { money.changeCurrency(c); clear('rate') }} options={codes.map((c) => [c, c])} />
        </Field>
      </div>
      {foreign && (
        <div className="space-y-1.5">
          <Field label={tr('Tipo de cambio: {base} por 1 {currency}', { base, currency })} error={errors.rate}>
            <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={money.rate} placeholder={tr('Ej. 3.75')} aria-invalid={!!errors.rate}
              onChange={(e) => { money.setRate(e.target.value); clear('rate') }} />
          </Field>
          {last && (
            <button type="button" className="min-h-9 text-left text-xs text-accent hover:underline" onClick={() => { money.setRate(rateText(last.rate)); clear('rate') }}>{last.source === 'reference' ? tr('Usar {rate}, tu tipo de referencia', { rate: rateText(last.rate) }) : tr('Usar {rate}, el último que usaste ({date} {date2})', { rate: rateText(last.rate), date: fmtShort(fromKey(last.date)), date2: last.date.slice(0, 4) })}
            </button>
          )}
          <p className="text-xs muted" aria-live="polite">{baseCents ? tr('Equivale a {baseCents}. Ese valor queda fijo en esta operación.', { baseCents: formatMoney(baseCents, base) }) : rateNote ? '' : tr('El tipo lo escribes tú: la app no lo busca.')}</p>
          {rateNote && <p className="text-xs muted" aria-live="polite">{rateNote}</p>}
        </div>
      )}
    </div>
  )
}

// Lo que se pagó o cobró, si fue en otra moneda (bajo el monto en la principal).
export function Original({ x, base, className = '' }) {
  if (!x.fx) return null
  const m = moneyOf(x, base)
  return <span className={`block text-[11px] font-normal muted lg:text-[.6875rem] ${className}`}>{moneyLabel(m.amount, m.currency)}{m.est && <span className="text-warn">{' '}{tr('· por confirmar')}</span>}</span>
}

// Total de una lista repartido por la moneda original. Sin operaciones en otra moneda, nada.
export function CurrencyBreakdown({ title, list, base }) {
  const { by } = byCurrency(list, base)
  if (!by.some((c) => c.currency !== base)) return null
  return (
    <div className="space-y-0.5 text-xs tabular-nums">
      <p className="font-medium">{tr('{title} por moneda original', { title })}</p>
      {by.map((c) => (
        <p key={c.currency} className="flex flex-wrap justify-between gap-x-3 muted">
          <span>{c.currency === base ? formatMoney(c.amount, base) : moneyLabel(c.amount, c.currency)}</span>
          {c.currency !== base && <span>= {formatMoney(c.base, base)}</span>}
        </p>
      ))}
    </div>
  )
}
