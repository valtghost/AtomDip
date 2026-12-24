// Campos comunes de los modales de hábito y de carpeta.
import { COLOR_LABELS, COLORS, colorOf } from '../lib/habits.js'
import { dayLetter, isValidKey, toKey } from '../lib/dates.js'
import { DEFAULT_LIMIT } from '../lib/quit.js'
import PillGroup from './SlidingPill.jsx'
import { fieldCls } from './finance/Modal.jsx'
import { m, opts, tr, dayName } from '../lib/i18n.js'

// Tipo de hábito. Uno por construir no se convierte en uno a dejar (ni al revés): su historial no significa lo mismo.
const KINDS = opts([['build', m('Construir')], ['quit_strict', m('Dejar')], ['quit_limit', m('Moderar')]])
const KIND_HINT = {
  get quit_strict() { return tr('Cada día sin recaída suma a tu racha limpia. Si ocurre, lo anotas ese mismo día.') },
  get quit_limit() { return tr('Anotas cada ocurrencia el día que pasa. Pasar del límite baja la nota del mes.') },
}
export function KindField({ value, onChange, options = KINDS.map(([k]) => k) }) {
  const list = KINDS.filter(([k]) => options.includes(k))
  return (
    <div className="space-y-2">
      <span className="text-xs muted">{tr('¿Qué quieres hacer?')}</span>
      <PillGroup index={list.findIndex(([k]) => k === value)} pillClassName="rounded-md pill-on" className="flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-ink-700" role="radiogroup" aria-label={tr('Tipo de hábito')}>
        {list.map(([k, l]) => <button type="button" role="radio" aria-checked={value === k} key={k} onClick={() => onChange(k)} className={`relative flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 sm:px-3 ${value === k ? 'font-medium text-accent' : 'muted'}`}>{l}</button>)}
      </PillGroup>
      {KIND_HINT[value] && <p className="text-xs muted">{KIND_HINT[value]}</p>}
    </div>
  )
}

const wholeNumber = (v) => v.replace(/\D/g, '').slice(0, 2)
export function LimitField({ limit, max, onChange, editing }) {
  const input = (label, value, key) => (
    <label className="block min-w-0 flex-1 space-y-1.5">
      <span className="text-xs muted">{label}</span>
      <input inputMode="numeric" className={fieldInput} value={value} onChange={(e) => onChange({ limit, max, [key]: wholeNumber(e.target.value) })} />
    </label>
  )
  return (
    <div className="space-y-2">
      <div className="flex gap-3">{input(tr('Límite al mes'), limit, 'limit')}{input(tr('Tope del límite'), max, 'max')}</div>
      <p className="text-xs muted">{tr('El {defaultLimit} inicial es solo una referencia que puedes cambiar: no es consejo médico ni una cantidad segura. El tope evita que subas el límite por impulso.', { defaultLimit: DEFAULT_LIMIT })}</p>
      {editing && <p className="text-xs muted">{tr('Un límite nuevo vale desde el próximo ciclo. Si subes el tope, podrás usarlo desde mañana.')}</p>}
    </div>
  )
}

const FREQS = opts([['daily', m('Diario§frecuencia')], ['weekly', m('Días específicos')], ['once', m('Un solo día')]])
export const fieldInput = fieldCls

// La frecuencia en edición conserva días y fecha al cambiar de tipo.
export const draftFreq = (freq) => ({ type: freq?.type || 'daily', days: freq?.days || [], date: freq?.date || toKey(new Date()) })
// -> { freq } | { error }
export function readFreq({ type, days, date }) {
  if (type === 'weekly' && !days.length) return { error: tr('Elige al menos un día.') }
  if (type === 'once' && !isValidKey(date)) return { error: tr('Elige una fecha válida.') }
  return { freq: type === 'daily' ? { type } : type === 'once' ? { type, date } : { type, days: [...days].sort((a, b) => a - b) } }
}

export function ColorField({ value, onChange }) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs muted">{tr('Color')}</span>
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        {Object.keys(COLORS).map((k) => (
          <button type="button" key={k} onClick={() => onChange(k)} aria-label={COLOR_LABELS[k]} title={COLOR_LABELS[k]} aria-pressed={value === k}
            className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-ink-900 ${value === k ? 'ring-2 ring-slate-700 dark:ring-frost' : ''}`}
            style={{ backgroundColor: colorOf(k), ...(value === k ? { '--tw-shadow': `var(--no-glow, 0 0 12px 3px ${colorOf(k, 0.45)})` } : {}) }} />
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
      <span className="text-xs muted">{tr('Frecuencia')}</span>
      {/* pastilla deslizante (SlidingPill) */}
      <PillGroup index={FREQS.findIndex(([k]) => k === type)} pillClassName="rounded-md pill-on" className="flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-ink-700">
        {FREQS.map(([k, l]) => (
          <button type="button" key={k} onClick={() => onChange({ ...value, type: k })} className={`relative flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 sm:px-3 ${type === k ? 'font-medium text-accent' : 'muted'}`}>{l}</button>
        ))}
      </PillGroup>
      {type === 'once' && (
        <label className="block space-y-1.5 pt-1">
          <span className="text-xs muted">{tr('Fecha')}</span>
          <input type="date" className={`${fieldInput} dark:[color-scheme:dark]`} value={date} onChange={(e) => onChange({ ...value, date: e.target.value })} required />
        </label>
      )}
      {type === 'weekly' && (
        <div className="flex justify-between gap-1.5 pt-1">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <button type="button" key={i} title={dayName(i)} aria-label={dayName(i)} aria-pressed={days.includes(i)} onClick={() => toggleDay(i)}
              className={`h-10 flex-1 rounded-lg border text-sm font-medium ${days.includes(i) ? 'border-accent bg-accent text-on-accent' : 'border-slate-300 muted hover:border-slate-400 dark:border-ink-600'}`}>
              {dayLetter(i)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
