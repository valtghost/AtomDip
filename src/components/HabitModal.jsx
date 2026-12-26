import { useEffect, useRef, useState } from 'react'
import { Clock, X } from 'lucide-react'
import { toKey } from '../lib/dates.js'
import { closedError } from '../lib/timeline.js'
import { SHARED_NAME } from '../lib/motion.js'
import { fmtDuration } from '../lib/timers.js'
import { DEFAULT_LIMIT, DEFAULT_MAX, habitKindOf, isQuitKind, limitError } from '../lib/quit.js'
import { ColorField, draftFreq, fieldInput as field, FreqField, KindField, LimitField, readFreq } from './HabitFields.jsx'
import { Switch } from './finance/Modal.jsx'
import { DEFAULT_COLOR } from '../lib/habits.js'
import { noteOf, timeOf } from '../lib/times.js'
import TimeField, { halfTime } from './TimeField.jsx'
import TimerPicker from './TimerPicker.jsx'
import { LIMIT } from '../sleep/alarms.js'
import { askSound } from '../lib/useUiSound.js'
import { tr } from '../lib/i18n.js'
import { trx } from './trx.js'

export default function HabitModal({ habit, alarm = false, check, onSave, onClose }) {
  const [name, setName] = useState(habit?.name || '')
  const [goal, setGoal] = useState(() => noteOf(habit)) // una hora escrita en la nota se muestra en su campo
  const [time, setTime] = useState(() => timeOf(habit))
  const [ring, setRing] = useState(alarm)
  const [color, setColor] = useState(habit?.color || DEFAULT_COLOR)
  const [freq, setFreq] = useState(() => draftFreq(habit?.freq))
  const [kind, setKind] = useState(() => habitKindOf(habit))
  const [limits, setLimits] = useState({ limit: String(habit?.monthlyLimit ?? DEFAULT_LIMIT), max: String(habit?.maxMonthlyLimit ?? DEFAULT_MAX) })
  const quit = isQuitKind(kind)
  const [timed, setTimed] = useState(!!habit?.timer)
  const [seconds, setSeconds] = useState(habit?.timer || 0)
  // Selector de temporizador: sustituye al formulario dentro del mismo recuadro, con su mismo alto.
  const [picker, setPicker] = useState(0) // alto del formulario en px; 0 = cerrado
  const formRef = useRef(null)
  const clockRef = useRef(null)
  const openPicker = () => setPicker(formRef.current.offsetHeight)
  const closePicker = () => { setPicker(0); requestAnimationFrame(() => clockRef.current?.focus()) }
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { if (picker) closePicker(); else onClose() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, picker])

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError(tr('Ponle un nombre al hábito.'))
    const f = quit ? { freq: { type: 'daily' } } : readFreq(freq)
    if (f.error) return setError(f.error)
    const [monthlyLimit, maxMonthlyLimit] = [limits.limit, limits.max].map((v) => (v === '' ? NaN : Number(v)))
    const bad = kind === 'quit_limit' && limitError(monthlyLimit, maxMonthlyLimit)
    if (bad) return setError(bad)
    const half = halfTime(e.currentTarget)
    if (half) return setError(half)
    if (!quit && timed && !seconds) return setError(tr('Elige la duración con el botón del reloj, o apaga «Tiempo».'))
    const next = {
      ...(habit?.id ? { id: habit.id } : {}),
      name: name.trim(),
      goal: goal.trim(),
      color,
      freq: f.freq,
      time: quit ? '' : time,
      timer: timed && !quit ? seconds : 0,
      ...(quit ? { habitKind: kind } : {}),
      ...(kind === 'quit_limit' ? { monthlyLimit, maxMonthlyLimit } : {}),
    }
    const closed = closedError(habit, next, toKey(new Date())) || check?.(next)
    if (closed) return setError(closed)
    onSave(next, ring === alarm && (time || !alarm) ? undefined : ring && !quit)
    askSound('confirm')
    onClose()
  }

  // shared element: destino del título que viaja desde la lista (editar → campo Nombre;
  // nuevo → cabecera "Nuevo hábito", desde el botón del mismo nombre).
  const shared = { viewTransitionName: SHARED_NAME }

  return (
    <div data-overlay className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {picker ? (
        <TimerPicker value={seconds} minHeight={picker} onBack={closePicker} onApply={(v) => { setSeconds(v); setError(''); closePicker() }} />
      ) : <form ref={formRef} onSubmit={submit} noValidate className="fade-up max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold" style={habit ? undefined : shared}>{habit ? tr('Editar hábito') : tr('Nuevo hábito')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr('Cerrar')}><X size={18} /></button>
        </div>

        {(!habit || quit) && <KindField value={kind} onChange={(k) => { setKind(k); setError('') }} options={habit ? ['quit_strict', 'quit_limit'] : undefined} />}

        <label className="block space-y-1.5">
          <span className="text-xs muted">{tr('Nombre')}</span>
          <input autoFocus className={field} style={habit ? shared : undefined} value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder={kind === 'quit_strict' ? tr('¿Qué quieres dejar?') : kind === 'quit_limit' ? tr('¿Qué quieres moderar?') : tr('¿Qué vas a construir hoy?')} maxLength={60} />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs muted">{quit ? tr('Motivo o nota (opcional)') : tr('Meta o nota (opcional)')}</span>
          <input className={field} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={quit ? tr('¿Por qué te importa?') : tr('¿Cuál es tu estándar mínimo hoy?')} maxLength={40} />
        </label>

        <ColorField value={color} onChange={setColor} />
        {kind === 'quit_limit' && <LimitField {...limits} editing={!!habit} onChange={(v) => { setLimits(v); setError('') }} />}
        {!quit && <FreqField value={freq} onChange={(f) => { setFreq(f); setError('') }} />}

        {!quit && <div className="flex min-h-9 items-center justify-between gap-3">
          <span className="text-sm">{trx('Hora <1>(opcional)</1>', { 1: (c) => <span className="muted">{c}</span> })}</span>
          <TimeField value={time} onChange={(v) => { setTime(v); setError('') }} />
        </div>}
        {!quit && time && (
          <div className="space-y-1.5">
            <div className="flex min-h-9 items-center justify-between gap-3">
              <span className="text-sm">{tr('Alarma a esa hora')}</span>
              <Switch checked={ring} onChange={setRing} label={tr('Alarma a esa hora')} />
            </div>
            {ring && <p className="text-xs muted">{tr(LIMIT)}</p>}
          </div>
        )}

        {!quit && <div className="flex min-h-9 items-center justify-between gap-3">
          <span className="text-sm">{tr('Tiempo')}</span>
          <span className="flex items-center gap-3">
            {timed && (
              <button ref={clockRef} type="button" onClick={openPicker} aria-label={seconds ? tr('Temporizador: {seconds}. Cambiar', { seconds: fmtDuration(seconds) }) : tr('Elegir la duración del temporizador')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm hover:border-accent/60 dark:border-ink-600">
                <Clock size={16} className="text-accent" />{seconds ? fmtDuration(seconds) : tr('Elegir')}
              </button>
            )}
            <Switch checked={timed} onChange={(v) => { setTimed(v); setError('') }} label={tr('Tiempo')} />
          </span>
        </div>}

        {error && <p role="alert" className="text-sm text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">{tr('Cancelar')}</button>
          <button type="submit" className="rounded-lg btn-primary px-4 py-2 text-sm font-medium">{tr('Guardar')}</button>
        </div>
      </form>}
    </div>
  )
}
