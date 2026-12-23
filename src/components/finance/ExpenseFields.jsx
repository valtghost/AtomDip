import { useId } from 'react'
import { BLOCKS } from '../../lib/finance.js'
import { MAX_TAG, suggestTags, tagKey } from '../../lib/tags.js'
import { fieldCls } from './Modal.jsx'

const chip = 'min-h-9 max-w-full truncate rounded-full border px-3 text-xs sm:min-h-7'

// Bloque del gasto: Necesidades, Gustos o Ahorro / Inversión. value '' = por elegir.
export function BlockPicker({ value, onChange, error, hint }) {
  const id = useId()
  return (
    <div className="space-y-1.5" role="radiogroup" aria-labelledby={id}>
      <span id={id} className="block text-xs muted">Bloque</span>
      <div className="grid grid-cols-3 gap-2">
        {BLOCKS.map((b) => {
          const on = value === b.id
          return (
            <button type="button" key={b.id} role="radio" aria-checked={on} onClick={() => onChange(b.id)}
              className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-1.5 text-center text-xs leading-tight ${on ? 'border-stone-500 bg-stone-100 font-medium dark:border-stone-400 dark:bg-ink-700' : 'border-stone-200 muted hover:border-stone-400 dark:border-ink-700 dark:hover:border-ink-600'}`}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} aria-hidden="true" />
              {b.label}
            </button>
          )
        })}
      </div>
      {hint && !error && <span className="block text-xs muted">{hint}</span>}
      {error && <span className="block text-xs text-rose-600 dark:text-rose-400" role="alert">{error}</span>}
    </div>
  )
}

// Etiqueta libre y opcional, con las ya usadas como chips (primero las del bloque elegido).
export function TagField({ finance, block, value, onChange }) {
  const id = useId()
  const options = suggestTags(finance, { query: value, block })
  const isNew = value.trim() && !finance.tags.some((t) => tagKey(t.name) === tagKey(value))
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs muted">Etiqueta (opcional)</label>
      <input id={id} className={fieldCls} value={value} maxLength={MAX_TAG} autoComplete="off" placeholder="Ej. Comida, Taxi, Salud" onChange={(e) => onChange(e.target.value)} />
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Etiquetas que ya usas">
          {options.map((t) => (
            <button type="button" key={t} onClick={() => onChange(t)} className={`${chip} border-stone-200 muted hover:border-stone-400 hover:text-stone-900 dark:border-ink-600 dark:hover:border-stone-500 dark:hover:text-stone-100`}>{t}</button>
          ))}
        </div>
      )}
      {isNew && <span className="block text-xs muted">Etiqueta nueva: se guardará para la próxima vez.</span>}
    </div>
  )
}
