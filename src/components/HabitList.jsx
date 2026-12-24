import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Clock, Folder, Lock, Pencil } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import HabitTimer from './HabitTimer.jsx'
import { colorOf, freqLabel } from '../lib/habits.js'
import { dayState, isToday, toKey } from '../lib/dates.js'
import { isFolder } from '../lib/folders.js'
import { LOCK_TEXT } from '../lib/timeline.js'
import { useToday } from '../lib/useToday.js'
import { isQuit, limitText } from '../lib/quit.js'
import { fmtDuration } from '../lib/timers.js'
import { noteOf, sortByTime, sortItems, timeOf } from '../lib/times.js'
import { useFmtTime } from '../lib/useTime.js'

// mode="day": checkboxes para una fecha (las carpetas muestran sus subtareas). mode="manage": editar / eliminar.
// Orden: con hora, de más temprano a más tarde; al final, sin hora (sortByTime).
// Solo se marca hoy: en otro día los botones quedan con aria-disabled (no `disabled`, para que se puedan
// enfocar y expliquen por qué al pulsarlos con ratón, dedo o teclado) y arriba se ve si está cerrado.
// foco: la clase .habit-list atenúa las demás filas al pasar el cursor o enfocar con teclado (src/index.css).
// selection (solo manage): { ids: Set | null (cerrada), toggle(id), start(id) }, ver HabitManager.
// shared element: [data-habit-title] es el título que viaja al modal de editar (App.jsx / lib/motion.js).
// hold-to-delete: la papelera se mantiene pulsada para eliminar (HoldToDeleteButton).
// `className`: clases extra (colocación en la rejilla de escritorio), en la lista o en el aviso vacío.
export default function HabitList({ habits, mode = 'day', date, isDone, onToggle, timers, onEdit, onDelete, empty, selection, className = '' }) {
  const today = toKey(useToday())
  const [hint, setHint] = useState(null) // { id, key, n }: dónde se intentó marcar un día cerrado
  useEffect(() => {
    if (!hint) return
    const t = setTimeout(() => setHint(null), 4000)
    return () => clearTimeout(t)
  }, [hint])
  if (!habits.length) {
    return <div className={`empty${className ? ` ${className}` : ''}`}>{empty || 'Nada por aquí.'}</div>
  }
  const key = mode === 'day' ? toKey(date) : today
  const state = dayState(key, today)
  const lock = LOCK_TEXT[state]
  const press = (id) => {
    if (isToday(key) && onToggle(id, date) !== false) return setHint(null)
    setHint((h) => ({ id, key, n: (h?.n || 0) + 1 }))
  }
  const day = { press, lock, hintFor: (id) => hint?.id === id && hint.key === key && <LockHint key={hint.n} text={lock || LOCK_TEXT.past} /> }
  const list = (
    // escritorio (lg+): la gestión de hábitos va en cuadrícula de 2 columnas.
    <ul className={`habit-list ${mode === 'manage' ? 'lg:grid lg:grid-cols-2 lg:gap-x-10' : 'rows'}${className && !lock ? ` ${className}` : ''}`}>
      {sortByTime(habits).map((h, i) => (
        <li key={h.id} className="fade-up" style={{ animationDelay: `${Math.min(i, 6) * 25}ms` }}>
          {mode === 'manage' ? <ManageRow h={h} onEdit={onEdit} onDelete={onDelete} selection={selection} />
            : isFolder(h) ? <FolderRow h={h} date={date} isDone={isDone} day={day} />
            : <DayRow h={h} date={date} done={isDone(h.id, date)} day={day} timers={timers} />}
        </li>
      ))}
    </ul>
  )
  if (!lock) return list
  return (
    <div className={`space-y-2${className ? ` ${className}` : ''}`}>
      <p className="flex items-center gap-1.5 text-xs muted">
        <Lock size={12} className="shrink-0" aria-hidden="true" />
        <span>{lock}{state === 'past' && ` · ${habits.filter((h) => isDone(h.id, date)).length} de ${habits.length} cumplidos`}</span>
      </p>
      {list}
    </div>
  )
}

// role="alert" y una `key` nueva en cada intento: el lector de pantalla lo anuncia también si se repite.
function LockHint({ text }) {
  return <p role="alert" className="flex items-center gap-1.5 px-4 pb-3 text-xs text-warn"><Lock size={12} className="shrink-0" aria-hidden="true" />{text}</p>
}
const lockProps = (lock) => (lock ? { 'aria-disabled': true, title: lock } : {})
const lockCls = (lock) => (lock ? 'cursor-not-allowed' : '')

const doneText = (done) => (done ? 'text-slate-500 line-through dark:text-slate-400' : '')

function Tick({ color, done, small, lock }) {
  return (
    <span className={`flex shrink-0 items-center justify-center border-2 ${done ? 'border-ok bg-ok' : ''} ${lock ? 'opacity-50' : ''} ${small ? 'h-5 w-5 rounded-md' : 'h-6 w-6 rounded-full'}`} style={done ? undefined : { borderColor: color }}>
      <Check size={small ? 12 : 14} strokeWidth={3} className={`text-on-ok tick ${done ? 'opacity-100' : 'opacity-0'}`} />
    </span>
  )
}

// Hora y nota de una fila. La hora manda: va primero y con más peso.
function When({ time, note, inline }) {
  const show = useFmtTime()
  if (!time && !note) return null
  return (
    <span className={`text-xs muted ${inline ? 'shrink-0' : 'block truncate'}`}>
      {time && <span className="font-medium tabular-nums text-slate-700 dark:text-slate-300">{show(time)}</span>}{time && note && ' · '}{note}
    </span>
  )
}

function DayRow({ h, date, done, day, timers }) {
  const timed = h.timer && timers
  return (
    <div>
    <div className="flex items-center">
      <button onClick={() => day.press(h.id)} aria-pressed={done} {...lockProps(day.lock)} className={`${lockCls(day.lock)} flex min-w-0 flex-1 items-center gap-4 rounded-2xl py-3.5 pl-4 text-left ${timed ? 'pr-2' : 'pr-4'}`}>
        <Tick color={colorOf(h.color)} done={done} lock={day.lock} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium ${doneText(done)}`}>{h.name}</span>
          <When time={timeOf(h)} note={noteOf(h)} />
        </span>
      </button>
      {timed && <HabitTimer habit={h} date={date} timers={timers} />}
    </div>
    {day.hintFor(h.id)}
    </div>
  )
}

// El círculo marca o desmarca todas; el resto de la cabecera pliega la lista.
function FolderRow({ h, date, isDone, day }) {
  const [open, setOpen] = useState(true)
  const c = colorOf(h.color)
  const done = isDone(h.id, date)
  const n = h.items.filter((i) => isDone(i.id, date)).length
  return (
    <div>
      <div className="flex items-center">
        <button type="button" onClick={() => day.press(h.id)} aria-pressed={done} {...lockProps(day.lock)} aria-label={day.lock ? `Todo en ${h.name}` : `${done ? 'Desmarcar' : 'Marcar'} todo en ${h.name}`} className={`${lockCls(day.lock)} rounded-2xl py-3.5 pl-4 pr-2`}>
          <Tick color={c} done={done} lock={day.lock} />
        </button>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl py-3.5 pl-2 pr-4 text-left">
          <Folder size={16} className="shrink-0" style={{ color: c }} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-medium ${doneText(done)}`}>{h.name}</span>
            <When time={timeOf(h)} />
          </span>
          <span className="shrink-0 text-xs tabular-nums muted">{n} de {h.items.length}</span>
          <ChevronDown size={16} className={`shrink-0 muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {day.hintFor(h.id)}
      {open && (
        <ul className="pb-2 pl-10 pr-2" aria-label={`Subtareas de ${h.name}`}>
          {sortItems(h.items).map((i) => {
            const on = isDone(i.id, date)
            return (
              <li key={i.id}>
                <button type="button" onClick={() => day.press(i.id)} aria-pressed={on} {...lockProps(day.lock)} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm ${day.lock ? 'cursor-not-allowed' : 'hover:bg-slate-100 dark:hover:bg-ink-800'}`}>
                  <Tick color={c} done={on} small lock={day.lock} />
                  <span className={`min-w-0 flex-1 break-words ${doneText(on)}`}>{i.name}</span>
                  <When time={i.time} inline />
                </button>
                {day.hintFor(i.id)}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// Mantener pulsada una fila abre la selección con ella marcada. Solo dedo o lápiz: con ratón está el botón. Mover el dedo (desplazar la
// página) lo cancela, y lo que nace en un botón de la fila no cuenta. El toque que sigue a la pulsación larga se ignora.
const LONG_PRESS = 500
function useLongPress(run) {
  const t = useRef({ timer: 0, x: 0, y: 0, fired: false })
  const stop = () => clearTimeout(t.current.timer)
  useEffect(() => stop, [])
  if (!run) return {}
  return {
    onPointerDown: (e) => {
      t.current.fired = false
      stop()
      if (e.pointerType === 'mouse' || e.target.closest('button')) return
      Object.assign(t.current, { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
        t.current.fired = true
        // Al levantar el dedo solo se descarta el toque de esa pulsación, no el siguiente. En window: la fila cambia de elemento.
        const up = () => { for (const ev of ['pointerup', 'pointercancel']) window.removeEventListener(ev, up, true); setTimeout(() => { t.current.fired = false }, 60) }
        for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, up, true)
        run()
      }, LONG_PRESS) })
    },
    onPointerMove: (e) => { if (Math.hypot(e.clientX - t.current.x, e.clientY - t.current.y) > 10) stop() },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e) => { if (!e.target.closest('button') && t.current.fired) e.preventDefault() },
    onClickCapture: (e) => { if (t.current.fired) { t.current.fired = false; e.preventDefault(); e.stopPropagation() } },
  }
}

function ManageRow({ h, onEdit, onDelete, selection }) {
  const picking = !!selection?.ids
  const press = useLongPress(selection && (() => { if (!picking) selection.start(h.id) }))
  const Row = picking ? 'label' : 'div'
  const show = useFmtTime()
  const time = timeOf(h)
  const note = noteOf(h)
  const c = colorOf(h.color)
  const folder = isFolder(h)
  return (
    <Row {...press} className={`flex h-full items-center gap-3 border-b border-slate-200/80 py-3 dark:border-ink-700/70 ${picking ? 'cursor-pointer select-none' : selection ? 'press-row' : ''} ${picking && selection.ids.has(h.id) ? 'bg-accent/10' : ''}`}>
      {picking && <input type="checkbox" checked={selection.ids.has(h.id)} onChange={() => selection.toggle(h.id)} aria-label={`Seleccionar ${h.name}`} className="ml-2 h-5 w-5 shrink-0 accent-[rgb(var(--accent))]" />}
      {folder ? <Folder size={16} className="shrink-0" style={{ color: c }} aria-hidden="true" /> : <span className={`h-3 w-3 shrink-0 ${isQuit(h) ? 'rounded-sm' : 'rounded-full'}`} style={{ backgroundColor: c }} />}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          <span data-habit-title>{h.name}</span>
          {note && <span className="ml-2 text-xs font-normal muted">{note}</span>}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs muted">
          {isQuit(h) ? limitText(h) : freqLabel(h.freq)}
          {time && <span className="font-medium tabular-nums text-slate-700 dark:text-slate-300">{show(time)}</span>}
          {h.timer && <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" />{fmtDuration(h.timer)}</span>}
        </p>
        {folder && <p className="truncate text-xs muted">{h.items.length === 1 ? '1 subtarea' : `${h.items.length} subtareas`}: {sortItems(h.items).map((i) => (i.time ? `${show(i.time)} ${i.name}` : i.name)).join(', ')}</p>}
      </div>
      {!picking && <><button className="icon-btn" onClick={(e) => onEdit(h, e)} aria-label={`Editar ${h.name}`}><Pencil size={16} /></button>
      <HoldToDeleteButton className="icon-btn hover:!text-danger" iconSize={16} onConfirm={() => onDelete(h)} label={`Eliminar ${h.name}`}
        hint="Mantén pulsado para eliminar (lo que ya pasó se conserva)" confirmText={`¿Eliminar "${h.name}"? Desaparece desde hoy${folder ? ', con sus subtareas' : ''}; los días pasados se conservan en el Calendario y en tu nota.`} /></>}
    </Row>
  )
}
