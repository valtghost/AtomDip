import { Check, TriangleAlert, X } from 'lucide-react'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { useFmtTime } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

// Aviso de lo programado, con «Deshacer» para cada bloque recién creado. Arriba en el teléfono, donde no lo tapan el bloc ni la barra inferior.
export default function PlanToast({ toast, onUndo, onClose }) {
  const show = useFmtTime()
  const last = toast?.made.at(-1)
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(.75rem+env(safe-area-inset-top))] z-[46] flex justify-center px-3 sm:bottom-20 sm:top-auto">
      {toast && (
        <div className="fade-up pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-3 pr-1.5 text-sm shadow-xl dark:border-ink-600 dark:bg-ink-900">
          {toast.error ? <TriangleAlert size={16} aria-hidden="true" className="shrink-0 text-warn" /> : <Check size={16} aria-hidden="true" className="shrink-0 text-ok" />}
          <span className="min-w-0 break-words py-1">{toast.error || toast.text || tr('«{name}» programado: {day}, {time}.', { name: last.name, day: fmtShort(fromKey(last.date)), time: show(last.time) })}</span>
          {last && <button type="button" className="min-h-9 shrink-0 rounded-lg px-2 font-medium text-accent hover:bg-accent/10" onClick={onUndo} aria-label={tr('Deshacer: quitar «{name}» de las {time}', { name: last.name, time: show(last.time) })}>{tr('Deshacer')}</button>}
          <button type="button" className="icon-btn shrink-0" onClick={onClose} aria-label={tr('Cerrar aviso')}><X size={15} /></button>
        </div>
      )}
    </div>
  )
}
