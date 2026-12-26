import { useState } from 'react'
import { Field, fieldCls } from './finance/Modal.jsx'
import Select from './Select.jsx'
import { RegionPicker } from './sleep/lazy.jsx'
import { NAME_LABEL, NameInput } from './NameField.jsx'
import { linkBtn, primaryBtn } from './cloud/status.js'
import { isValidCurrency } from '../lib/finance.js'
import { m, opts, tr } from '../lib/i18n.js'

const OPTIONS = opts([['PEN', m('Sol peruano (PEN, S/)')], ['USD', m('Dólar (USD, $)')], ['EUR', m('Euro (EUR, €)')], ['MXN', m('Peso mexicano (MXN, $)')]])

// Primera configuración: la moneda principal. No es un modal para no tapar la app ni frenar la sincronización.
// onName: profile.saveName (el nombre es opcional y solo se pide si aún no hay)
// onSave: fin.setCurrency · onLater: oculta hasta la próxima vez que se abra la app (Finanzas la seguirá pidiendo).
export default function FirstCurrency({ onSave, name, onName, region, onRegion, onLater }) {
  const [choice, setChoice] = useState('PEN')
  const [other, setOther] = useState('')
  const [alias, setAlias] = useState('')
  const [place, setPlace] = useState(region)
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const code = (choice === 'other' ? other : choice).trim().toUpperCase()
    if (!isValidCurrency(code)) return setError(tr('Usa un código de moneda de 3 letras (ej. COP, CLP).'))
    const named = name || !alias.trim() ? { ok: true } : onName(alias)
    if (!named.ok) return setError(named.error)
    if (place && place !== region) onRegion(place)
    const r = onSave(code)
    if (!r.ok) setError(r.error)
  }
  return (
    <form onSubmit={submit} noValidate aria-labelledby="first-currency" className="card mb-6 space-y-3 px-4 py-4">
      <h2 id="first-currency" className="section-title">{tr('Para empezar')}</h2>
      <p className="text-sm muted">{tr('Elige tu moneda principal: tus totales y tu presupuesto se calculan en ella. Después podrás registrar operaciones en otras con su tipo de cambio.')}</p>
      <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
        <Field label={tr('Moneda principal')}>
          <Select value={choice} onChange={(c) => { setChoice(c); setError('') }} options={[...OPTIONS, ['other', tr('Otra…')]]} />
        </Field>
        {choice === 'other' && (
          <Field label={tr('Código (3 letras)')}>
            <input className={`${fieldCls} uppercase`} maxLength={3} autoComplete="off" value={other} onChange={(e) => { setOther(e.target.value); setError('') }} />
          </Field>
        )}
        {!name && <div className="sm:col-span-2"><Field label={tr(NAME_LABEL)} hint={tr('Podrás cambiarlo en Ajustes.')}><NameInput value={alias} onChange={(v) => { setAlias(v); setError('') }} /></Field></div>}
        {!region && <div className="sm:col-span-2"><RegionPicker value={place} onChange={setPlace} /></div>}
      </div>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className={primaryBtn}>{tr('Guardar')}</button>
        <button type="button" className={`${linkBtn} min-h-9`} onClick={onLater}>{tr('Ahora no')}</button>
      </div>
    </form>
  )
}
