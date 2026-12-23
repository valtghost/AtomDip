import { useEffect, useState } from 'react'
import { BellRing, Check, Clock, Pause, Play, RotateCcw, X } from 'lucide-react'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'
import { useFmtTime } from '../lib/useTime.js'
import { fmtClock, fmtDuration, leftMs } from '../lib/timers.js'

// Contador junto al hábito (iniciar / pausar / reiniciar). Solo se puede iniciar en el día de hoy; en
// otras fechas del Calendario se ve la duración. Lo que falta sale siempre de la hora de fin.
export default function HabitTimer({ habit, date, timers }) {
  const day = toKey(date)
  const saved = timers.runs[habit.id]
  const run = saved?.duration === habit.timer && (saved.day === day || (saved.status === 'done' && toKey(new Date(saved.endedAt)) === day)) ? saved : null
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
    <div className="flex shrink-0 items-center pr-2" role="group" aria-label={`Temporizador de ${habit.name}`}>
      <span role="timer" className={`px-1 text-sm font-medium tabular-nums ${running || ended ? 'text-emerald-600 dark:text-emerald-400' : run ? '' : 'muted'}`}>{ended ? 'Terminado' : run ? fmtClock(left) : fmtDuration(habit.timer)}</span>
      {!ended && (
        <button type="button" className="icon-btn h-8 w-8" onClick={running ? () => timers.pause(habit.id) : start} aria-label={`${running ? 'Pausar' : run ? 'Reanudar' : 'Iniciar'} temporizador de ${habit.name}`} title={running ? 'Pausar' : run ? 'Reanudar' : 'Iniciar'}>
          {running ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      {run && <button type="button" className="icon-btn h-8 w-8" onClick={() => timers.clear([habit.id])} aria-label={`Reiniciar temporizador de ${habit.name}`} title="Reiniciar"><RotateCcw size={15} /></button>}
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
        <div key={habit.id} role="alert" className="fade-up pointer-events-auto w-full max-w-md rounded-2xl border border-emerald-500/50 bg-white p-4 text-sm shadow-2xl dark:bg-ink-900">
          <p className="flex items-start gap-2.5">
            <BellRing size={18} className="mt-0.5 shrink-0 text-emerald-500" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">Terminó el tiempo de «{habit.name}»</span>
              <span className="block text-xs muted">{fmtDuration(run.duration)}{run.late ? ` · terminó a las ${show(clockOf(run.endedAt))}, sin alarma: AtomDip estaba cerrada o en pausa` : timers.muted ? ' · el navegador no dejó sonar la alarma' : ''}</span>
            </span>
          </p>
          {run.day < today && <p className="mt-2 pl-7 text-xs muted">Empezó un día que ya cerró: no se puede marcar.</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => timers.ack(habit.id)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 muted hover:bg-stone-100 dark:hover:bg-ink-700"><X size={14} />{run.late || timers.muted ? 'Cerrar' : 'Detener'}</button>
            {run.day === today && !isDone(habit.id, fromKey(run.day)) && (
              <button type="button" onClick={() => { onToggle(habit.id, fromKey(run.day)); timers.ack(habit.id) }} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 font-medium text-ink-950 hover:bg-emerald-400"><Check size={14} strokeWidth={2.5} />Marcar como hecho</button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
