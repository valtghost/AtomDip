import { Field } from './Modal.jsx'
import Select from '../Select.jsx'
import { toKey } from '../../lib/dates.js'
import { position, recoveryText } from '../../lib/investments.js'
import { tr } from '../../lib/i18n.js'

// Casilla «Marcar como retorno de inversión» del ingreso extra. Sin inversiones activas ni vínculo, no aparece.
export default function ReturnLink({ investments, linked, finance, checked, value, error, onToggle, onSelect }) {
  if (linked?.status === 'closed') {
    return <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">{tr('Pertenece a «{name}», que está terminada: para cambiar su monto, fecha o vínculo, reábrela en Inversiones.', { name: linked.name })}</p>
  }
  const active = investments.filter((x) => x.status === 'active')
  if (!active.length) return null
  const chosen = active.find((x) => x.id === value)
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <input type="checkbox" className="check" checked={checked} onChange={(e) => onToggle(e.target.checked)} />{tr('Marcar como retorno de inversión')}</label>
      {checked && (
        <>
          <Field label={tr('Inversión')} error={error}>
            <Select value={value} invalid={!!error} onChange={onSelect} options={[['', tr('Elige…')], ...active.map((x) => [x.id, x.name])]} />
          </Field>
          {chosen && <p className="text-xs muted">{tr('Antes de este cambio: {chosen}.', { chosen: recoveryText(position(chosen, finance, { today: toKey(new Date()) })) })}</p>}
          <p className="text-xs muted">{tr('Hasta recuperar el costo es capital que vuelve, no ganancia. Igual cuenta en la base de tu 50/30/20, como todo ingreso extra.')}</p>
        </>
      )}
    </div>
  )
}
