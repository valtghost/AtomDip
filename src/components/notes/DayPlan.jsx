import { useEffect, useRef, useState } from 'react'
import { CalendarClock, ChevronDown, Plus } from 'lucide-react'
import Grip from './Grip.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { linkBtn } from '../cloud/status.js'
import { useDragging } from '../../lib/drag.js'
import { colorOf, colorText } from '../../lib/habits.js'
import { newKey } from '../../lib/notepad.js'
import { noteText } from '../../lib/schedule.js'
import { timeline } from '../../lib/times.js'
import { useFmtTime } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

// Notas del día elegido. Un día que ya cerró solo se lee aquí; hoy y los futuros admiten notas nuevas, que se escriben en el bloc flotante.
export function DayNotes({ list, day, past, plan, onOpen, onDelete }) {
  const [error, setError] = useState('')
  const remove = (id) => { const r = onDelete(id); setError(r.ok ? '' : r.error) }
  if (past && !list.length) return null
  return (
    <section aria-label={tr('Notas del día')} className="space-y-2">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="text-xs font-medium muted">{tr('Notas del día')}</h3>
        {!past && <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} onClick={() => onOpen(newKey(day))}><Plus size={14} aria-hidden="true" />{tr('Nueva nota')}</button>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {list.length > 0 && (
        <ul className="rows">
          {list.map((n) => {
            const name = n.title || tr('Sin título')
            const body = <>{n.title && <span className="block truncate text-sm font-medium">{n.title}</span>}{n.body && <span className="line-clamp-2 whitespace-pre-wrap break-words text-xs muted">{n.body}</span>}</>
            return (
              <li key={n.id} className="flex items-center gap-0.5 py-1 pr-1">
                {past ? <div className="min-w-0 flex-1 px-3 py-1.5">{body}</div> : (
                  <>
                    <Grip plan={plan} text={() => noteText(n)} />
                    <button type="button" className="min-h-11 min-w-0 flex-1 rounded-lg py-1 text-left" onClick={() => onOpen(n.id)}><span className="sr-only">{tr('Abrir')} </span>{body}</button>
                    <button type="button" className="icon-btn shrink-0" onClick={() => plan.ask({ text: noteText(n), date: day })} aria-label={tr('Programar «{name}» a una hora', { name })} title={tr('Programar a las…')}><CalendarClock size={16} /></button>
                    <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={() => remove(n.id)} label={tr('Eliminar {name}', { name })} confirmText={tr('¿Eliminar la nota "{name}"?', { name })} />
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const DAWN = 6 // antes de esta hora, plegado
const HOURS = Array.from({ length: 24 }, (_, i) => i)

// Horario del día: una fila por hora donde soltar una nota. Cada fila son dos medias horas. En el teléfono empieza plegado y se abre al arrastrar.
// hidden: con el filtro Finanzas no se ve, salvo mientras se arrastra.
export function DayPlan({ habits, date, day, past, isDone, hidden }) {
  const dragging = useDragging()
  const show = useFmtTime()
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const [dawn, setDawn] = useState(false)
  const box = useRef(null)
  // Al empezar a arrastrar, si del horario se ve poco se trae a la vista. Una sola medida.
  useEffect(() => {
    if (!dragging || !box.current) return
    const r = box.current.getBoundingClientRect()
    if (Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) < Math.min(320, r.height)) box.current.scrollIntoView({ block: 'start' })
  }, [dragging])
  if (past) return dragging ? <p ref={box} className="empty">{tr('Ese día ya cerró. Elige hoy o una fecha futura.')}</p> : null
  if (hidden && !dragging) return null
  const rows = open || dragging ? timeline(habits, (id) => isDone(id, date), date) : []
  const by = Map.groupBy ? Map.groupBy(rows, (r) => Number(r.time.slice(0, 2))) : rows.reduce((map, r) => { const h = Number(r.time.slice(0, 2)); return map.set(h, [...(map.get(h) || []), r]) }, new Map())
  const early = dawn || rows.some((r) => Number(r.time.slice(0, 2)) < DAWN)
  return (
    <section ref={box} aria-label={tr('Horario del día')} className="scroll-mt-4 space-y-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-9 w-full items-center justify-between gap-2 text-left text-xs font-medium muted">
        {tr('Horario')}<ChevronDown size={16} aria-hidden="true" className={`shrink-0 transition-transform ${open || dragging ? 'rotate-180' : ''}`} />
      </button>
      {(open || dragging) && (
        <div className="card px-2 py-2">
          <p className="px-1 pb-1 text-xs muted">{tr('Arrastra una nota por su asa hasta una hora: la mitad de arriba es en punto; la de abajo, 30 minutos después.')}</p>
          {!early && <button type="button" className={`${linkBtn} min-h-9 px-1`} onClick={() => setDawn(true)}>{tr('Ver desde las {time}', { time: show('00:00') })}</button>}
          <ol>
            {HOURS.slice(early ? 0 : DAWN).map((h) => (
              <li key={h} data-slot={h} data-day={day} className="slot relative flex min-h-11 gap-2 border-t border-slate-200/70 px-1 py-1 dark:border-ink-700/60">
                <span className="w-14 shrink-0 text-right text-xs tabular-nums muted">{show(`${String(h).padStart(2, '0')}:00`)}</span>
                <span className="min-w-0 flex-1 space-y-1">
                  {by.get(h)?.map((r) => (
                    <span key={r.id} className={`block break-words rounded px-1.5 py-0.5 text-xs ${r.done ? 'line-through' : ''}`} style={{ backgroundColor: colorOf(r.color, 0.12), color: colorText(r.color), borderLeft: `2px solid ${colorOf(r.color)}` }}>
                      <span className="tabular-nums">{show(r.time)}</span> {r.name}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}
