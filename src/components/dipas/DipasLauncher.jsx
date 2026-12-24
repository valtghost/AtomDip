import { Sparkles } from 'lucide-react'
import { tr } from '../../lib/i18n.js'

// Botón flotante discreto que abre Dipas. Abajo a la derecha, por encima de la barra inferior del
// móvil (y, en Finanzas en móvil, también por encima del selector flotante Quincenal/Mensual), con
// el área segura. Desde sm no hay barra inferior: va a 1.5rem del borde. Queda por debajo de los
// modales (z-50) y del panel de Dipas. `attention`: punto si Dipas trabaja o espera confirmación.
export default function DipasLauncher({ ref, onOpen, hidden, attention }) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      aria-label={tr('Abrir Dipas, asistente')}
      aria-haspopup="dialog"
      className={`fixed right-4 z-30 flex items-center gap-1.5 rounded-full dipas-fab p-3 text-sm font-semibold sm:bottom-6 sm:right-6 sm:px-4 sm:py-2.5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] ${hidden ? 'pointer-events-none opacity-0' : ''}`}
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
    >
      <Sparkles size={18} />
      <span className="hidden sm:inline">{tr('Dipas')}</span>
      {attention && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-warn ring-2 ring-white dark:ring-ink-950" />}
    </button>
  )
}
