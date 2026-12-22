// Campos comunes de los modales de hábito y de carpeta.
import { COLORS } from '../lib/habits.js'
import { DAY_LABELS, DAY_NAMES, isValidKey, toKey } from '../lib/dates.js'
import PillGroup from './SlidingPill.jsx'

const FREQS = [['daily', 'Diario'], ['weekly', 'Días específicos'], ['once', 'Un solo día']]
export const fieldInput = 'w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm placeholder:text-stone-400 dark:border-ink-600'

// La frecuencia en edición conserva días y fecha al cambiar de tipo.
export const draftFreq = (freq) => ({ type: freq?.type || 'daily', days: freq?.days || [], date: freq?.date || toKey(new Date()) })
// -> { freq } | { error }
export function readFreq({ type, days, date }) {
  if (type === 'weekly' && !days.length) return { error: 'Elige al menos un día.' }
  if (type === 'once' && !isValidKey(date)) return { error: 'Elige una fecha válida.' }
  return { freq: type === 'daily' ? { type } : type === 'once' ? { type, date } : { type, days: [...days].sort((a, b) => a - b) } }
}

export function ColorField({ value, onChange }) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs muted">Color</span>
      <div className="flex flex-wrap gap-2">
        {Object.entries(COLORS).map(([k, c]) => (
          <button type="button" key={k} onClick={() => onChange(k)} aria-label={k} aria-pressed={value === k}
            className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-ink-900 ${value === k ? 'ring-2 ring-stone-500 dark:ring-stone-300' : ''}`}
            style={{ backgroundColor: c }} />
        ))}
      </div>
    </div>
  )
}

export function FreqField({ value, onChange }) {
  const { type, days, date } = value
  const toggleDay = (i) => onChange({ ...value, days: days.includes(i) ? days.filter((x) => x !== i) : [...days, i] })
  return (
    <div className="space-y-2">
      <span className="text-xs muted">Frecuencia</span>
      {/* pastilla deslizante (SlidingPill) */}
      <PillGroup index={FREQS.findIndex(([k]) => k === type)} pillClassName="rounded-md bg-stone-200 dark:bg-ink-700" className="flex rounded-lg border border-stone-200 p-0.5 text-sm dark:border-ink-700">
        {FREQS.map(([k, l]) => (
          <button type="button" key={k} onClick={() => onChange({ ...value, type: k })} className={`relative flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 sm:px-3 ${type === k ? 'font-medium' : 'muted'}`}>{l}</button>
        ))}
      </PillGroup>
      {type === 'once' && (
        <label className="block space-y-1.5 pt-1">
          <span className="text-xs muted">Fecha</span>
          <input type="date" className={`${fieldInput} dark:[color-scheme:dark]`} value={date} onChange={(e) => onChange({ ...value, date: e.target.value })} required />
        </label>
      )}
      {type === 'weekly' && (
        <div className="flex justify-between gap-1.5 pt-1">
          {DAY_LABELS.map((l, i) => (
            <button type="button" key={i} title={DAY_NAMES[i]} aria-pressed={days.includes(i)} onClick={() => toggleDay(i)}
              className={`h-10 flex-1 rounded-lg border text-sm font-medium ${days.includes(i) ? 'border-emerald-500 bg-emerald-500 text-ink-950' : 'border-stone-300 muted hover:border-stone-400 dark:border-ink-600'}`}>
              {l}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
