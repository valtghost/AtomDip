import { colorOf } from '../lib/habits.js'
import { fmtSpan, nextUp, timeline, minutesOf } from '../lib/times.js'
import { useFmtTime, useNow } from '../lib/useTime.js'
import { tr } from '../lib/i18n.js'

const leftText = (r) => (r.done ? tr('hecho') : r.past ? tr('ya pasó') : r.left === 0 ? tr('ahora') : tr('en {left}', { left: fmtSpan(r.left) }))

// Línea de tiempo de hoy: qué tiene hora, dónde va el día y cuánto falta para cada bloque. Solo orienta: no avisa.
export default function DayTimeline({ habits, date, isDone }) {
  const now = useNow()
  const show = useFmtTime()
  const rows = timeline(habits, (id) => isDone(id, date), now)
  if (!rows.length) return null
  const next = nextUp(rows)
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const at = rows.findIndex((r) => minutesOf(r.time) >= minutesOf(clock))
  const cut = at < 0 ? rows.length : at
  const mark = (
    <li key="now" className="relative flex items-center gap-3 py-1 text-xs font-medium text-accent" aria-current="time">
      <span className="w-[4.5rem] shrink-0 text-right tabular-nums">{show(clock)}</span>
      <span className="relative z-10 h-2.5 w-2.5 shrink-0 rounded-full bg-accent ring-4 ring-accent/20" aria-hidden="true" />
      <span>{tr('Ahora')}</span><span className="h-px flex-1 bg-accent/40" aria-hidden="true" />
    </li>
  )
  const row = (r) => (
    <li key={r.id} className={`relative flex items-baseline gap-3 py-1 text-sm ${r.past || r.done ? 'muted' : ''}`}>
      <span className="w-[4.5rem] shrink-0 text-right text-xs tabular-nums">{show(r.time)}</span>
      <span className="relative z-10 h-2.5 w-2.5 shrink-0 rounded-full border-2 bg-white dark:bg-ink-900" style={{ borderColor: colorOf(r.color), ...(r.done ? { backgroundColor: colorOf(r.color) } : {}) }} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">{r.name}{r.folder && <span className="block text-xs muted">{r.folder}</span>}</span>
      <span className={`shrink-0 text-xs tabular-nums ${r === next ? 'font-medium text-accent' : 'muted'}`}>{leftText(r)}</span>
    </li>
  )
  return (
    <section className="card px-3 py-3" aria-label={tr('Línea de tiempo de hoy')}>
      <p className="mb-2 px-1 text-sm">{next
        ? <><span className="muted">{next.left === 0 ? tr('Ahora') : tr('En {left}', { left: fmtSpan(next.left) })}:</span> <span className="font-medium">{next.name}</span></>
        : <span className="muted">{tr('No queda nada con hora por hoy.')}</span>}</p>
      {/* La vertical pasa por el centro de los puntos: 4.5rem de la hora + .75rem de hueco + medio punto. */}
      <ol className="relative before:absolute before:bottom-2 before:left-[5.5625rem] before:top-2 before:w-px before:-translate-x-1/2 before:bg-slate-200 dark:before:bg-ink-700">
        {rows.slice(0, cut).map(row)}{mark}{rows.slice(cut).map(row)}
      </ol>
    </section>
  )
}
