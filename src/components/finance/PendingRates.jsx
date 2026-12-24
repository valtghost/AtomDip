import { useState } from 'react'
import { fieldCls } from './Modal.jsx'
import { moneyLabel } from './MoneyFields.jsx'
import { confirmRate, convert, parseRate, pendingRates, rateText } from '../../lib/fx.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { formatMoney } from '../../lib/finance.js'
import { plainBtn } from '../cloud/status.js'
import { tr } from '../../lib/i18n.js'

const SHOWN = 5

function Row({ list, x, base, onSave }) {
  const [rate, setRate] = useState(rateText(x.fx.rate))
  const [error, setError] = useState('')
  const value = parseRate(rate)
  const total = value == null ? null : convert(x.fx.amount, value)
  const name = x.description || (list === 'incomes' ? tr('Ingreso fijo') : tr('Gasto fijo'))
  const submit = (e) => {
    e.preventDefault()
    if (value == null) return setError(tr('No se entiende ese tipo de cambio. Usa un solo separador decimal (ej. 3.75).'))
    const r = onSave(confirmRate(x, value))
    if (!r.ok) setError(r.error)
  }
  return (
    <li>
      <form onSubmit={submit} noValidate className="space-y-1.5 px-4 py-3">
        <p className="break-words text-sm font-medium">{name}</p>
        <p className="text-xs muted">{list === 'incomes' ? tr('Ingreso') : tr('Gasto')} · {fmtShort(fromKey(x.date))} · {moneyLabel(x.fx.amount, x.fx.currency)}{total != null && ` = ${formatMoney(total, base)}`}</p>
        <div className="flex items-center gap-2">
          <input inputMode="decimal" className={`${fieldCls} min-w-0 flex-1 tabular-nums`} value={rate} aria-label={tr('Tipo de cambio de {name}: {base} por 1 {currency}', { name, base, currency: x.fx.currency })}
            aria-invalid={!!error} onChange={(e) => { setRate(e.target.value); setError('') }} />
          <button type="submit" className={`${plainBtn} shrink-0`}>{tr('Confirmar')}</button>
        </div>
        {error && <p className="text-xs text-danger" role="alert">{error}</p>}
      </form>
    </li>
  )
}

// Cargos automáticos en otra moneda: cuentan con el tipo de su regla hasta que se confirma el real.
export default function PendingRates({ finance, onExpense, onIncome }) {
  const [all, setAll] = useState(false)
  const pending = pendingRates(finance)
  if (!pending.length) return null
  return (
    <div className="space-y-3">
      <h2 className="section-title">{tr('Tipos por confirmar')}{' '}<span className="text-sm font-normal muted">({pending.length})</span></h2>
      <p className="text-xs muted">{tr('Se cargaron solos con el tipo de su regla. Escribe el que te aplicaron y confirma.')}</p>
      <ul className="rows">
        {pending.slice(0, all ? pending.length : SHOWN).map(({ list, x }) => <Row key={x.id} list={list} x={x} base={finance.currency} onSave={list === 'incomes' ? onIncome : onExpense} />)}
      </ul>
      {pending.length > SHOWN && <button type="button" className="min-h-9 text-xs text-accent hover:underline" onClick={() => setAll(!all)}>{all ? tr('Ver menos') : tr('Ver los {length}', { length: pending.length })}</button>}
    </div>
  )
}
