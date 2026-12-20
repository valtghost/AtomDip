import { Check, Pencil } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { colorOf, freqLabel } from '../lib/habits.js'

// mode="day": checkboxes para una fecha. mode="manage": editar / eliminar.
// blur: la clase .habit-list desenfoca las demás filas al pasar el cursor o enfocar con teclado (src/index.css).
// shared element: [data-habit-title] es el título que viaja al modal de editar (App.jsx / lib/motion.js).
// hold-to-delete: la papelera se mantiene pulsada para eliminar (HoldToDeleteButton).
// `className`: clases extra (colocación en la rejilla de escritorio), en la lista o en el aviso vacío.
export default function HabitList({ habits, mode = 'day', date, isDone, onToggle, onEdit, onDelete, empty, className = '' }) {
  if (!habits.length) {
    return <div className={`card px-5 py-10 text-center text-sm muted${className ? ` ${className}` : ''}`}>{empty || 'Nada por aquí.'}</div>
  }
  return (
    // escritorio (lg+): la gestión de hábitos va en cuadrícula de 2 columnas.
    <ul className={`habit-list space-y-2${mode === 'manage' ? ' lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0' : ''}${className ? ` ${className}` : ''}`}>
      {habits.map((h, i) => {
        const c = colorOf(h.color)
        const done = mode === 'day' && isDone(h.id, date)
        return (
          <li key={h.id} className="fade-up" style={{ animationDelay: `${i * 30}ms` }}>
            {mode === 'day' ? (
              <button
                onClick={() => onToggle(h.id, date)}
                aria-pressed={done}
                className="card group flex w-full items-center gap-4 px-4 py-3.5 text-left hover:border-stone-300 dark:hover:border-ink-600"
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2"
                  style={{ borderColor: c, backgroundColor: done ? c : 'transparent' }}
                >
                  <Check size={14} strokeWidth={3} className={`text-ink-950 transition-opacity ${done ? 'opacity-100' : 'opacity-0'}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium transition-colors ${done ? 'text-stone-400 line-through dark:text-stone-500' : ''}`}>{h.name}</span>
                  {h.goal && <span className="block truncate text-xs muted">{h.goal}</span>}
                </span>
              </button>
            ) : (
              <div className="card flex items-center gap-3 px-4 py-3">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: c }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    <span data-habit-title>{h.name}</span>
                    {h.goal && <span className="ml-2 text-xs font-normal muted">{h.goal}</span>}
                  </p>
                  <p className="text-xs muted">{freqLabel(h.freq)}</p>
                </div>
                <button className="icon-btn" onClick={(e) => onEdit(h, e)} aria-label={`Editar ${h.name}`}><Pencil size={16} /></button>
                <HoldToDeleteButton className="icon-btn hover:!text-rose-500" iconSize={16} onConfirm={() => onDelete(h)} label={`Eliminar ${h.name}`}
                  hint="Mantén pulsado para eliminar (borra también su historial)" confirmText={`¿Eliminar "${h.name}"? Se borrará también su historial.`} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
