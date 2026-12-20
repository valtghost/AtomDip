import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import HabitList from './HabitList.jsx'
import { DAY_LABELS, addDays, fmtLong, fmtMonth, fmtShort, isSameDay, monthGrid, weekDays } from '../lib/dates.js'
import { colorOf, isScheduled } from '../lib/habits.js'
import { useToday } from '../lib/useToday.js'
import PillGroup from './SlidingPill.jsx'

export default function CalendarView({ habits, isDone, onToggle }) {
  const [mode, setMode] = useState('month')
  const [cursor, setCursor] = useState(() => new Date())
  const [selected, setSelected] = useState(() => new Date())
  const today = useToday()

  const days = useMemo(
    () => (mode === 'month' ? monthGrid(cursor.getFullYear(), cursor.getMonth()) : weekDays(cursor)),
    [mode, cursor]
  )

  const move = (dir) =>
    setCursor((c) => (mode === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * 7)))

  const goToday = () => { setCursor(new Date()); setSelected(new Date()) }

  const title = mode === 'month' ? fmtMonth(cursor) : `${fmtShort(days[0])} – ${fmtShort(days[6])}`
  const selList = habits.filter((h) => isScheduled(h, selected))

  return (
    // escritorio (lg+): calendario ancho a la izquierda y detalle del día en un panel lateral (sticky).
    <section className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-x-8 lg:gap-y-5 xl:grid-cols-[minmax(0,1fr)_20rem] lg:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <div className="flex items-center gap-2">
          {/* pastilla deslizante (SlidingPill) */}
          <PillGroup index={mode === 'month' ? 0 : 1} pillClassName="rounded-md bg-stone-200 dark:bg-ink-700" className="flex rounded-lg border border-stone-200 p-0.5 text-sm dark:border-ink-700">
            {[['month', 'Mes'], ['week', 'Semana']].map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={`relative rounded-md px-3 py-1 ${mode === k ? 'font-medium' : 'muted'}`}>{l}</button>
            ))}
          </PillGroup>
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Anterior"><ChevronLeft size={18} /></button>
          <button className="rounded-lg px-2.5 py-1.5 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700" onClick={goToday}>Hoy</button>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Siguiente"><ChevronRight size={18} /></button>
        </div>
      </div>

      <div className="card p-2 sm:p-3 lg:col-start-1 lg:row-start-2">
        <div className="mb-1 grid grid-cols-7 text-center text-xs muted">
          {DAY_LABELS.map((l) => <div key={l} className="py-1.5">{l}</div>)}
        </div>
        {/* imán: en la rejilla (42 celdas juntas) se atenúa para que las celdas vecinas no se pisen */}
        <div className="grid grid-cols-7 gap-1" style={{ '--magnet-strength': 0.6 }}>
          {days.map((d) => {
            const list = habits.filter((h) => isScheduled(h, d))
            const outside = mode === 'month' && d.getMonth() !== cursor.getMonth()
            const isSel = isSameDay(d, selected)
            const isToday = isSameDay(d, today)
            return (
              // imán: la celda se acerca al cursor y su contenido (número, puntos, etiquetas) algo más
              <button
                key={d.toISOString()}
                data-magnet
                onClick={() => setSelected(d)}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-1 pb-2 pt-1.5 text-sm ${mode === 'week' ? 'min-h-[7.5rem] sm:min-h-[9rem] lg:min-h-[12rem]' : 'min-h-[3.75rem] sm:min-h-[5.5rem] lg:min-h-[7.5rem]'} ${
                  isSel ? 'border-emerald-500/70 bg-emerald-500/5' : 'border-transparent hover:bg-stone-100 dark:hover:bg-ink-800'
                } ${outside ? 'opacity-35' : ''}`}
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${isToday ? 'bg-emerald-500 font-semibold text-ink-950' : ''}`}>{d.getDate()}</span>

                {mode === 'month' ? (
                  <>
                    {/* móvil: puntos */}
                    <span className="flex flex-wrap justify-center gap-1 sm:hidden">
                      {list.slice(0, 6).map((h) => <Dot key={h.id} h={h} done={isDone(h.id, d)} />)}
                    </span>
                    {/* escritorio: etiquetas compactas (3; desde lg, celdas más altas con hasta 5) */}
                    <span className="hidden w-full flex-col gap-0.5 sm:flex">
                      {list.slice(0, 5).map((h, i) => <Chip key={h.id} h={h} done={isDone(h.id, d)} className={i >= 3 ? 'hidden lg:block' : ''} />)}
                      {list.length > 3 && <span className="text-[10px] muted lg:hidden">+{list.length - 3}</span>}
                      {list.length > 5 && <span className="hidden text-[10px] muted lg:block lg:text-[.625rem]">+{list.length - 5}</span>}
                    </span>
                  </>
                ) : (
                  <span className="flex w-full flex-col gap-1">
                    {list.map((h) => <Chip key={h.id} h={h} done={isDone(h.id, d)} />)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-3 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2">
        <h2 className="text-base font-medium">{fmtLong(selected)}</h2>
        <HabitList habits={selList} date={selected} isDone={isDone} onToggle={onToggle} empty="Sin hábitos programados este día." />
      </div>
    </section>
  )
}

function Dot({ h, done }) {
  const c = colorOf(h.color)
  return <span className="h-2 w-2 rounded-full border" style={{ borderColor: c, backgroundColor: done ? c : 'transparent' }} />
}

function Chip({ h, done, className = '' }) {
  const c = colorOf(h.color)
  return (
    <span
      className={`block w-full truncate rounded px-1 py-0.5 text-left text-[10px] leading-tight sm:text-[11px] lg:text-[.6875rem] ${done ? 'line-through opacity-60' : ''}${className ? ` ${className}` : ''}`}
      style={{ backgroundColor: done ? `${c}33` : `${c}1f`, color: c, borderLeft: `2px solid ${c}` }}
    >
      {h.name}
    </span>
  )
}
