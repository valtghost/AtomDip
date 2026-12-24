import { Field, selectCls } from './Modal.jsx'
import { toKey } from '../../lib/dates.js'
import { position, recoveryText } from '../../lib/investments.js'

// Casilla «Marcar como retorno de inversión» del ingreso extra. Sin inversiones activas ni vínculo, no aparece.
export default function ReturnLink({ investments, linked, finance, checked, value, error, onToggle, onSelect }) {
  if (linked?.status === 'closed') {
    return <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs muted dark:bg-ink-800">Pertenece a «{linked.name}», que está terminada: para cambiar su monto, fecha o vínculo, reábrela en Inversiones.</p>
  }
  const active = investments.filter((x) => x.status === 'active')
  if (!active.length) return null
  const chosen = active.find((x) => x.id === value)
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <input type="checkbox" className="h-4 w-4 shrink-0 accent-accent" checked={checked} onChange={(e) => onToggle(e.target.checked)} />
        Marcar como retorno de inversión
      </label>
      {checked && (
        <>
          <Field label="Inversión" error={error}>
            <select className={selectCls} value={value} aria-invalid={!!error} onChange={(e) => onSelect(e.target.value)}>
              <option value="">Elige…</option>
              {active.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          {chosen && <p className="text-xs muted">Antes de este cambio: {recoveryText(position(chosen, finance, { today: toKey(new Date()) }))}.</p>}
          <p className="text-xs muted">Hasta recuperar el costo es capital que vuelve, no ganancia. Igual cuenta en la base de tu 50/30/20, como todo ingreso extra.</p>
        </>
      )}
    </div>
  )
}
