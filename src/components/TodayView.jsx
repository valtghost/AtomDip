import { useMemo } from 'react'
import HabitList from './HabitList.jsx'
import { NewFolderButton } from './FolderModal.jsx'
import { fmtLong } from '../lib/dates.js'
import { isScheduled, NO_HABITS } from '../lib/habits.js'
import { useToday } from '../lib/useToday.js'

export default function TodayView({ habits, isDone, onToggle, timers, onNewFolder }) {
  const today = useToday()
  const list = useMemo(() => habits.filter((h) => isScheduled(h, today)), [habits, today])
  const done = list.filter((h) => isDone(h.id, today)).length
  const pct = list.length ? Math.round((done / list.length) * 100) : 0

  return (
    // escritorio (lg+): lista de hábitos a la izquierda y progreso del día a la derecha (sticky).
    <section className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-8 lg:gap-y-6 lg:space-y-0">
      <header className="flex items-start justify-between gap-3 lg:col-span-2">
        <div className="min-w-0">
          <p className="text-sm muted">Hoy</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{fmtLong(today)}</h1>
        </div>
        <NewFolderButton onClick={onNewFolder} />
      </header>

      <div className="card px-5 py-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="muted">{list.length ? `${done} de ${list.length} completados` : 'Sin hábitos hoy'}</span>
          <span className="font-medium tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-ink-700">
          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        {list.length > 0 && done === list.length && <p className="mt-3 text-sm text-emerald-600 dark:text-emerald-400">Día completo. Buen trabajo.</p>}
      </div>

      <HabitList className="lg:col-start-1 lg:row-start-2" habits={list} date={today} isDone={isDone} onToggle={onToggle} timers={timers} empty={habits.length ? 'No tienes nada programado para hoy. Disfruta el día.' : NO_HABITS} />
    </section>
  )
}
