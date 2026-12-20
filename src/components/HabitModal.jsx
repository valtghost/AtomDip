import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { COLORS } from '../lib/habits.js'
import { DAY_LABELS, DAY_NAMES, isValidKey, toKey } from '../lib/dates.js'
import { SHARED_NAME } from '../lib/motion.js'
import PillGroup from './SlidingPill.jsx'

const FREQS = [['daily', 'Diario'], ['weekly', 'Días específicos'], ['once', 'Un solo día']]

export default function HabitModal({ habit, onSave, onClose }) {
  const [name, setName] = useState(habit?.name || '')
  const [goal, setGoal] = useState(habit?.goal || '')
  const [color, setColor] = useState(habit?.color || 'emerald')
  const [type, setType] = useState(habit?.freq.type || 'daily')
  const [days, setDays] = useState(habit?.freq.days || [])
  const [date, setDate] = useState(habit?.freq.date || toKey(new Date()))
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggleDay = (i) => setDays((d) => (d.includes(i) ? d.filter((x) => x !== i) : [...d, i]))

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Ponle un nombre al hábito.')
    if (type === 'weekly' && !days.length) return setError('Elige al menos un día.')
    if (type === 'once' && !isValidKey(date)) return setError('Elige una fecha válida.')
    onSave({
      ...(habit?.id ? { id: habit.id } : {}),
      name: name.trim(),
      goal: goal.trim(),
      color,
      freq: type === 'daily' ? { type: 'daily' } : type === 'once' ? { type: 'once', date } : { type: 'weekly', days: [...days].sort((a, b) => a - b) },
    })
    onClose()
  }

  // shared element: destino del título que viaja desde la lista (editar → campo Nombre;
  // nuevo → cabecera "Nuevo hábito", desde el botón del mismo nombre).
  const shared = { viewTransitionName: SHARED_NAME }

  const field = 'w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm placeholder:text-stone-400 dark:border-ink-600'

  return (
    <div data-overlay className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="fade-up max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold" style={habit ? undefined : shared}>{habit ? 'Editar hábito' : 'Nuevo hábito'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs muted">Nombre</span>
          <input autoFocus className={field} style={habit ? shared : undefined} value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="Ej. Dibujar" maxLength={60} />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs muted">Meta o nota (opcional)</span>
          <input className={field} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ej. 1 hora" maxLength={40} />
        </label>

        <div className="space-y-1.5">
          <span className="text-xs muted">Color</span>
          <div className="flex flex-wrap gap-2">
            {Object.entries(COLORS).map(([k, c]) => (
              <button type="button" key={k} onClick={() => setColor(k)} aria-label={k} aria-pressed={color === k}
                className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-ink-900 ${color === k ? 'ring-2 ring-stone-500 dark:ring-stone-300' : ''}`}
                style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs muted">Frecuencia</span>
          {/* pastilla deslizante (SlidingPill) */}
          <PillGroup index={FREQS.findIndex(([k]) => k === type)} pillClassName="rounded-md bg-stone-200 dark:bg-ink-700" className="flex rounded-lg border border-stone-200 p-0.5 text-sm dark:border-ink-700">
            {FREQS.map(([k, l]) => (
              <button type="button" key={k} onClick={() => { setType(k); setError('') }} className={`relative flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 sm:px-3 ${type === k ? 'font-medium' : 'muted'}`}>{l}</button>
            ))}
          </PillGroup>
          {type === 'once' && (
            <label className="block space-y-1.5 pt-1">
              <span className="text-xs muted">Fecha</span>
              <input type="date" className={`${field} dark:[color-scheme:dark]`} value={date} onChange={(e) => { setDate(e.target.value); setError('') }} required />
            </label>
          )}
          {type === 'weekly' && (
            <div className="flex justify-between gap-1.5 pt-1">
              {DAY_LABELS.map((l, i) => (
                <button type="button" key={i} title={DAY_NAMES[i]} aria-pressed={days.includes(i)} onClick={() => { toggleDay(i); setError('') }}
                  className={`h-10 flex-1 rounded-lg border text-sm font-medium ${days.includes(i) ? 'border-emerald-500 bg-emerald-500 text-ink-950' : 'border-stone-300 muted hover:border-stone-400 dark:border-ink-600'}`}>
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="text-sm text-rose-500">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">Cancelar</button>
          <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400">Guardar</button>
        </div>
      </form>
    </div>
  )
}
