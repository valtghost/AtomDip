import { NotebookPen, Target } from 'lucide-react'
import { tr } from '../lib/i18n.js'

// Accesos directos a Metas y Notas, siempre a la vista: en la cabecera desde lg y, por debajo, en una fila bajo ella (App.jsx pinta las dos y
// cada una se esconde donde no toca). `current`: 'goals' | 'notes' | otra cosa. Cambiar de apartado no suena (data-sound).
export default function QuickLinks({ current, onGoals, onNotes, className = '' }) {
  const links = [['goals', tr('Metas'), Target, onGoals], ['notes', tr('Notas'), NotebookPen, onNotes]]
  return (
    <nav aria-label={tr('Accesos rápidos')} data-sound="off" className={`items-center gap-2 ${className}`}>
      {links.map(([id, label, Icon, go]) => (
        <button key={id} type="button" onClick={go} aria-current={current === id ? 'page' : undefined}
          className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm ring-1 ring-inset ${current === id ? 'bg-accent/10 font-medium text-accent ring-accent/60' : 'muted ring-slate-300 hover:bg-slate-100 dark:ring-ink-600 dark:hover:bg-ink-800'}`}>
          <Icon size={15} aria-hidden="true" className="shrink-0" />{label}
        </button>
      ))}
    </nav>
  )
}

// Botón flotante de Notas, a la izquierda de la esfera de Dipas y a su misma altura: así comparten la franja que ya queda libre abajo. Por debajo de
// los modales (z-50), los avisos (z-40) y la barra inferior. Quien lo usa decide qué abre (onOpen) y cuándo sobra (hidden).
export function NotesButton({ onOpen, hidden = false }) {
  if (hidden) return null
  return (
    <button type="button" onClick={onOpen} data-sound="off" aria-label={tr('Abrir Notas')} title={tr('Notas')}
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-[4.375rem] z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-accent shadow-lg hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-ink-600 dark:bg-ink-900 dark:hover:bg-ink-700 sm:bottom-[1.625rem] sm:right-[5.25rem]">
      <NotebookPen size={18} aria-hidden="true" />
    </button>
  )
}
