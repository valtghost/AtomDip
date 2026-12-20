import { Sparkles } from 'lucide-react'

// Botón flotante discreto que abre Dipas. Abajo a la derecha, por encima de la barra inferior del
// móvil (y, en Finanzas en móvil, también por encima del selector flotante Quincenal/Mensual), con
// el área segura. Desde sm no hay barra inferior: va a 1.5rem del borde. Queda por debajo de los
// modales (z-50) y del panel de Dipas. `attention`: punto si Dipas trabaja o espera confirmación.
export default function DipasLauncher({ ref, onOpen, hidden, raised, attention }) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      aria-label="Abrir Dipas, asistente"
      aria-haspopup="dialog"
      className={`fixed right-4 z-30 flex items-center gap-1.5 rounded-full border border-stone-200 bg-white/90 p-3 text-sm font-medium shadow-lg backdrop-blur hover:border-emerald-500/50 hover:text-stone-900 dark:border-ink-700 dark:bg-ink-900/90 dark:hover:text-stone-100 sm:bottom-6 sm:right-6 sm:px-4 sm:py-2.5 ${
        raised ? 'bottom-[calc(8.25rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
      } ${hidden ? 'pointer-events-none opacity-0' : ''}`}
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
    >
      <Sparkles size={18} className="text-emerald-500" />
      <span className="hidden sm:inline">Dipas</span>
      {attention && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-ink-900" />}
    </button>
  )
}
