import { useState } from 'react'
import Modal, { Field, ModalFooter, fieldCls, selectCls } from './Modal.jsx'
import { CURRENCIES } from '../../lib/finance.js'
import { MAIN_CURRENCIES, parseRate, rateText } from '../../lib/fx.js'

// Tipos de cambio de referencia, a mano. Solo rellenan operaciones nuevas (fin.setReferenceRate); vacío lo quita.
export default function RatesModal({ finance, onSave, onClose }) {
  const base = finance.currency
  const saved = (c) => (finance.rates?.[c] ? rateText(finance.rates[c].rate) : '')
  const [codes, setCodes] = useState(() => [...new Set([...MAIN_CURRENCIES, 'EUR', 'MXN', ...Object.keys(finance.rates || {})])].filter((c) => c !== base))
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const value = (c) => values[c] ?? saved(c)
  const others = CURRENCIES.filter((c) => c !== base && !codes.includes(c))

  const submit = (e) => {
    e.preventDefault()
    const changed = codes.filter((c) => value(c).trim() !== saved(c)).map((c) => [c, value(c).trim() ? parseRate(value(c)) : null, value(c).trim()])
    const bad = Object.fromEntries(changed.filter(([, rate, text]) => text && rate == null).map(([c]) => [c, 'No se entiende. Usa un solo separador decimal (ej. 3.75).']))
    if (Object.keys(bad).length) return setErrors(bad)
    for (const [c, rate] of changed) {
      const r = onSave(c, rate)
      if (!r.ok) return setErrors({ [c]: r.error })
    }
    onClose()
  }

  return (
    <Modal title="Tipos de cambio" onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <p className="text-sm muted">Cuántos {base} es 1 unidad de cada moneda. Lo escribes tú y solo rellena operaciones nuevas: las guardadas no cambian. Déjalo vacío para quitarlo.</p>
      <div className="space-y-3">
        {codes.map((c) => (
          <Field key={c} label={`1 ${c} en ${base}`} error={errors[c]}>
            <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={value(c)} placeholder="Sin referencia" aria-invalid={!!errors[c]}
              onChange={(e) => { setValues({ ...values, [c]: e.target.value }); setErrors({ ...errors, [c]: '' }) }} />
          </Field>
        ))}
      </div>
      {others.length > 0 && (
        <Field label="Añadir otra moneda">
          <select className={selectCls} value="" onChange={(e) => e.target.value && setCodes([...codes, e.target.value])}>
            <option value="">Elige…</option>
            {others.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      )}
    </Modal>
  )
}
