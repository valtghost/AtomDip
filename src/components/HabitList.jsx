import { useState } from 'react'
import { Check, ChevronDown, Clock, Folder, Pencil } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import HabitTimer from './HabitTimer.jsx'
import { colorOf, freqLabel } from '../lib/habits.js'
import { isFolder } from '../lib/folders.js'
import { fmtDuration } from '../lib/timers.js'

// mode="day": checkboxes para una fecha (las carpetas muestran sus subtareas). mode="manage": editar / eliminar.
// blur: la clase .habit-list desenfoca las demás filas al pasar el cursor o enfocar con teclado (src/index.css).
// shared element: [data-habit-title] es el título que viaja al modal de editar (App.jsx / lib/motion.js).
// hold-to-delete: la papelera se mantiene pulsada para eliminar (HoldToDeleteButton).
// `className`: clases extra (colocación en la rejilla de escritorio), en la lista o en el aviso vacío.
export default function HabitList({ habits, mode = 'day', date, isDone, onToggle, timers, onEdit, onDelete, empty, className = '' }) {
  if (!habits.length) {
    return <div className={`card px-5 py-10 text-center text-sm muted${className ? ` ${className}` : ''}`}>{empty || 'Nada por aquí.'}</div>
  }
  return (
    // escritorio (lg+): la gestión de hábitos va en cuadrícula de 2 columnas.
    <ul className={`habit-list space-y-2${mode === 'manage' ? ' lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0' : ''}${className ? ` ${className}` : ''}`}>
      {habits.map((h, i) => (
        <li key={h.id} className="fade-up" style={{ animationDelay: `${i * 30}ms` }}>
          {mode === 'manage' ? <ManageRow h={h} onEdit={onEdit} onDelete={onDelete} />
            : isFolder(h) ? <FolderRow h={h} date={date} isDone={isDone} onToggle={onToggle} />
            : <DayRow h={h} date={date} done={isDone(h.id, date)} onToggle={onToggle} timers={timers} />}
        </li>
      ))}
    </ul>
  )
}

const doneText = (done) => (done ? 'text-stone-400 line-through dark:text-stone-500' : '')

function Tick({ color, done, small }) {
  return (
    <span className={`flex shrink-0 items-center justify-center border-2 ${small ? 'h-5 w-5 rounded-md' : 'h-6 w-6 rounded-full'}`} style={{ borderColor: color, backgroundColor: done ? color : 'transparent' }}>
      <Check size={small ? 12 : 14} strokeWidth={3} className={`text-ink-950 transition-opacity ${done ? 'opacity-100' : 'opacity-0'}`} />
    </span>
  )
}

function DayRow({ h, date, done, onToggle, timers }) {
  const timed = h.timer && timers
  return (
    <div className="card flex items-center hover:border-stone-300 dark:hover:border-ink-600">
      <button onClick={() => onToggle(h.id, date)} aria-pressed={done} className={`flex min-w-0 flex-1 items-center gap-4 rounded-2xl py-3.5 pl-4 text-left ${timed ? 'pr-2' : 'pr-4'}`}>
        <Tick color={colorOf(h.color)} done={done} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-medium transition-colors ${doneText(done)}`}>{h.name}</span>
          {h.goal && <span className="block truncate text-xs muted">{h.goal}</span>}
        </span>
      </button>
      {timed && <HabitTimer habit={h} date={date} timers={timers} />}
    </div>
  )
}

// El círculo marca o desmarca todas; el resto de la cabecera pliega la lista.
function FolderRow({ h, date, isDone, onToggle }) {
  const [open, setOpen] = useState(true)
  const c = colorOf(h.color)
  const done = isDone(h.id, date)
  const n = h.items.filter((i) => isDone(i.id, date)).length
  return (
    <div className="card hover:border-stone-300 dark:hover:border-ink-600">
      <div className="flex items-center">
        <button type="button" onClick={() => onToggle(h.id, date)} aria-pressed={done} aria-label={`${done ? 'Desmarcar' : 'Marcar'} todo en ${h.name}`} className="rounded-2xl py-3.5 pl-4 pr-2">
          <Tick color={c} done={done} />
        </button>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl py-3.5 pl-2 pr-4 text-left">
          <Folder size={16} className="shrink-0" style={{ color: c }} aria-hidden="true" />
          <span className={`min-w-0 flex-1 truncate font-medium transition-colors ${doneText(done)}`}>{h.name}</span>
          <span className="shrink-0 text-xs tabular-nums muted">{n} de {h.items.length}</span>
          <ChevronDown size={16} className={`shrink-0 muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <ul className="pb-2 pl-10 pr-2" aria-label={`Subtareas de ${h.name}`}>
          {h.items.map((i) => {
            const on = isDone(i.id, date)
            return (
              <li key={i.id}>
                <button type="button" onClick={() => onToggle(i.id, date)} aria-pressed={on} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-stone-100 dark:hover:bg-ink-800">
                  <Tick color={c} done={on} small />
                  <span className={`min-w-0 flex-1 break-words transition-colors ${doneText(on)}`}>{i.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function ManageRow({ h, onEdit, onDelete }) {
  const c = colorOf(h.color)
  const folder = isFolder(h)
  return (
    <div className="card flex items-center gap-3 px-4 py-3">
      {folder ? <Folder size={16} className="shrink-0" style={{ color: c }} aria-hidden="true" /> : <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c }} />}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          <span data-habit-title>{h.name}</span>
          {h.goal && <span className="ml-2 text-xs font-normal muted">{h.goal}</span>}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs muted">
          {freqLabel(h.freq)}
          {h.timer && <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" />{fmtDuration(h.timer)}</span>}
        </p>
        {folder && <p className="truncate text-xs muted">{h.items.length === 1 ? '1 subtarea' : `${h.items.length} subtareas`}: {h.items.map((i) => i.name).join(', ')}</p>}
      </div>
      <button className="icon-btn" onClick={(e) => onEdit(h, e)} aria-label={`Editar ${h.name}`}><Pencil size={16} /></button>
      <HoldToDeleteButton className="icon-btn hover:!text-rose-500" iconSize={16} onConfirm={() => onDelete(h)} label={`Eliminar ${h.name}`}
        hint="Mantén pulsado para eliminar (borra también su historial)" confirmText={`¿Eliminar "${h.name}"? Se borrará también su historial${folder ? ' y sus subtareas' : ''}.`} />
    </div>
  )
}
