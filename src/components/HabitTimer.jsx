import { useEffect, useState } from 'react'
import { BellRing, Check, Clock, Pause, Play, RotateCcw, X } from 'lucide-react'
import { FocusBar } from './FocusSound.jsx'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'
import { useFmtTime } from '../lib/useTime.js'
import { fmtClock, fmtDuration, leftMs } from '../lib/timers.js'
import { tr } from '../lib/i18n.js'

// La cuenta de este hábito que toca enseñar en esa fecha, o null.
function runOn(habit, date, timers) {
  const day = toKey(date)
  const saved = timers.runs[habit.id]
  return saved?.duration === habit.timer && (saved.day === day || (saved.status === 'done' && toKey(new Date(saved.endedAt)) === day)) ? saved : null
}

// Bajo la fila, mientras la cuenta corre o está en pausa: los sonidos de enfoque a mano.
export function TimerSound({ habit, date, timers }) {
  const run = runOn(habit, date, timers)
  return run && run.status !== 'done' ? <FocusBar compact className="-mt-2 pb-1 pl-2" /> : null
}

// Contador junto al hábito (iniciar / pausar / reiniciar). Solo se puede iniciar en el día de hoy; en
// otras fechas del Calendario se ve la duración. Lo que falta sale siempre de la hora de fin.
export default function HabitTimer({ habit, date, timers }) {
  const day = toKey(date)
  const run = runOn(habit, date, timers)
  const running = run?.status === 'running'
  const [, tick] = useState(0)
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(t)
  }, [running])

  if (day !== toKey(new Date()) && !run) return <span className="flex shrink-0 items-center gap-1 pr-4 text-xs tabular-nums muted"><Clock size={14} aria-hidden="true" />{fmtDuration(habit.timer)}</span>

  const left = run ? Math.ceil(leftMs(run, Date.now()) / 1000) : habit.timer
  const ended = run?.status === 'done'
  const start = () => timers.start(habit.id, habit.timer, day)
  return (
    <div className="flex shrink-0 items-center pr-2" role="group" aria-label={tr('Temporizador de {name}', { name: habit.name })}>
      <span role="timer" className={`px-1 text-sm font-medium tabular-nums ${running || ended ? 'text-accent' : run ? '' : 'muted'}`}>{ended ? tr('Terminado') : run ? fmtClock(left) : fmtDuration(habit.timer)}</span>
      {!ended && (
        <button type="button" className="icon-btn h-8 w-8" onClick={running ? () => timers.pause(habit.id) : start} aria-label={running ? tr('Pausar temporizador de {name}', { name: habit.name }) : run ? tr('Reanudar temporizador de {name}', { name: habit.name }) : tr('Iniciar temporizador de {name}', { name: habit.name })} title={running ? tr('Pausar') : run ? tr('Reanudar') : tr('Iniciar')}>
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      {run && <button type="button" className="icon-btn h-8 w-8" onClick={() => timers.clear([habit.id])} aria-label={tr('Reiniciar temporizador de {name}', { name: habit.name })} title={tr('Reiniciar')}><RotateCcw size={15} /></button>}
    </div>
  )
}

const clockOf = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

// Avisos de cuentas terminadas: por encima de todo y en cualquier sección. Terminar no marca el hábito:
// se ofrece con un botón, salvo que el día en que empezó ya haya cerrado (pasó la medianoche).
export function TimerAlerts({ timers, isDone, onToggle }) {
  const today = toKey(useToday())
  const show = useFmtTime()
  if (!timers.alerts.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[calc(1rem+env(safe-area-inset-top))]">
      {timers.alerts.map(({ habit, run }) => (
        <div key={habit.id} role="alert" className="fade-up pointer-events-auto w-full max-w-md rounded-2xl border border-accent/50 bg-white p-4 text-sm shadow-2xl dark:bg-ink-900">
          <p className="flex items-start gap-2.5">
            <BellRing size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{tr('Terminó el tiempo de «{name}»', { name: habit.name })}</span>
              <span className="block text-xs muted">{fmtDuration(run.duration)}{run.late ? tr(' · terminó a las {endedAt}, sin alarma: AtomDip estaba cerrada o en pausa', { endedAt: show(clockOf(run.endedAt)) }) : timers.muted ? tr(' · el navegador no dejó sonar la alarma') : ''}</span>
            </span>
          </p>
          {run.day < today && <p className="mt-2 pl-7 text-xs muted">{tr('Empezó un día que ya cerró: no se puede marcar.')}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => timers.ack(habit.id)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 muted hover:bg-slate-100 dark:hover:bg-ink-700"><X size={14} />{run.late || timers.muted ? tr('Cerrar') : tr('Detener')}</button>
            {run.day === today && !isDone(habit.id, fromKey(run.day)) && (
              <button type="button" onClick={() => { onToggle(habit.id, fromKey(run.day)); timers.ack(habit.id) }} className="inline-flex items-center gap-1.5 rounded-lg btn-primary px-3 py-1.5 font-medium"><Check size={14} strokeWidth={2.5} />{tr('Marcar como hecho')}</button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
