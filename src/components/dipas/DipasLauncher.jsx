import DipasOrb, { ORB_TEXT } from './DipasOrb.jsx'
import { tr } from '../../lib/i18n.js'

// Esfera flotante que abre Dipas. Abajo a la derecha, por encima de la barra inferior del
// móvil (y, en Finanzas en móvil, también por encima del selector flotante Quincenal/Mensual), con
// el área segura. Desde sm no hay barra inferior: va a 1.5rem del borde. Queda por debajo de los
// modales (z-50) y del panel de Dipas. `state`: rest | thinking | alert (DipasOrb.jsx); `note` lo dice (orbText): va en el nombre y se anuncia al cambiar.
export default function DipasLauncher({ ref, onOpen, hidden, state, note = ORB_TEXT[state] }) {
  const text = note && tr(note)
  const label = `${tr('Abrir Dipas, asistente')}${text ? `. ${text}` : ''}`
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={onOpen}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        className={`fixed right-4 z-30 rounded-full dipas-fab sm:bottom-6 sm:right-6 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] ${hidden ? 'pointer-events-none opacity-0' : ''}`}
        tabIndex={hidden ? -1 : undefined}
        aria-hidden={hidden || undefined}
      >
        <DipasOrb state={state} on={!hidden} className="h-11 w-11 sm:h-12 sm:w-12" />
      </button>
      {/* con el panel abierto lo anuncia el propio panel */}
      <span role="status" className="sr-only">{hidden ? '' : text}</span>
    </>
  )
}
