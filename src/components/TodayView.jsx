import { useMemo } from 'react'
import HabitList from './HabitList.jsx'
import QuitList from './QuitList.jsx'
import { NewFolderButton } from './FolderModal.jsx'
import { fmtLong, toKey } from '../lib/dates.js'
import { NO_HABITS } from '../lib/habits.js'
import { scheduledOn } from '../lib/timeline.js'
import { quitsOn } from '../lib/quit.js'
import { useToday } from '../lib/useToday.js'

export default function TodayView({ habits, slips, quitRows, onSlip, isDone, onToggle, timers, onNewFolder }) {
  const today = useToday()
  const key = toKey(today)
  const list = useMemo(() => scheduledOn(habits, [], today, key), [habits, today, key])
  const quits = useMemo(() => quitsOn(habits, [], slips, key, key), [habits, slips, key])
  const done = list.filter((h) => isDone(h.id, today)).length
  const pct = list.length ? Math.round((done / list.length) * 100) : 0

  return (
    // escritorio (lg+): lista de hábitos a la izquierda y progreso del día a la derecha (sticky).
    <section className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-8 lg:gap-y-6 lg:space-y-0">
      <header className="flex items-start justify-between gap-3 lg:col-span-2">
        <div className="min-w-0">
          <p className="text-sm muted">Hoy</p>
          <h1 className="page-title mt-1">{fmtLong(today)}</h1>
        </div>
        <NewFolderButton onClick={onNewFolder} compact />
      </header>

      {list.length > 0 && (
        <div className="lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2">
          <div className="mb-2 flex items-baseline justify-between text-sm">
            <span className="muted">{done} de {list.length} completados</span>
            <span className="font-medium tabular-nums">{pct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
            <div className={`h-full rounded-full ${done === list.length ? 'bg-ok' : 'bg-accent'} transition-all duration-500`} style={{ width: `${pct}%` }} />
          </div>
          {done === list.length && <p className="mt-3 text-sm text-ok">Día completo. Así se construye la constancia.</p>}
        </div>
      )}

      <div className="space-y-6 lg:col-start-1 lg:row-start-2">
        {(list.length > 0 || !quits.length) && <HabitList habits={list} date={today} isDone={isDone} onToggle={onToggle} timers={timers} empty={habits.length ? 'Hoy no hay nada programado. Descansar también es parte de la constancia.' : NO_HABITS} />}
        <QuitList quits={quits} rows={quitRows} dayKey={key} today={key} date={today} onSlip={onSlip} />
      </div>
    </section>
  )
}
