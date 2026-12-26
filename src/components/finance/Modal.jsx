import { createContext, useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import PillGroup from '../SlidingPill.jsx'
import { askSound } from '../../lib/useUiSound.js'
import { tr } from '../../lib/i18n.js'

// Contenedor de modal con el mismo estilo que HabitModal (hoja inferior en móvil).
// Si se pasa onSubmit, el contenido es un <form>. Con un modal encima de otro (van uno tras otro en el DOM, nunca anidados),
// Escape cierra solo el de arriba; el de abajo lleva `behind` y no recibe foco ni clics.
export default function Modal({ title, onClose, onSubmit, children, footer, behind = false }) {
  const titleId = useId()
  const box = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if ([...document.querySelectorAll('[data-overlay]:not([data-dipas-overlay])')].at(-1) !== box.current) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Cerrarse justo después de guardar es que se guardó: suena la confirmación.
  const sent = useRef(-Infinity)
  useEffect(() => () => { if (performance.now() - sent.current < 1000) askSound('confirm') }, [])

  const Tag = onSubmit ? 'form' : 'div'
  return (
    <div ref={box} data-overlay inert={behind} className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Tag
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={onSubmit && ((e) => { sent.current = performance.now(); return onSubmit(e) })}
        noValidate={onSubmit ? true : undefined}
        className="fade-up max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl sm:pb-5"
      >
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr('Cerrar')}><X size={18} /></button>
        </div>
        {children}
        {footer}
      </Tag>
    </div>
  )
}

export const fieldCls = 'w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 dark:border-ink-600 dark:[color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 aria-[invalid=true]:border-danger'

// Select no es un campo del sistema: toma de aquí su nombre y su ayuda.
export const FieldContext = createContext(null)

export function Field({ label, error, hint, children }) {
  const id = useId()
  const note = error || hint
  return (
    <FieldContext.Provider value={{ labelId: id, noteId: note ? `${id}-n` : undefined }}>
      <label className="block space-y-1.5">
        <span id={id} className="text-xs muted">{label}</span>
        {children}
        {note && <span id={`${id}-n`} className={`block text-xs ${error ? 'text-danger' : 'muted'}`}>{note}</span>}
      </label>
    </FieldContext.Provider>
  )
}

export function ModalFooter({ onClose, submitLabel = tr('Guardar'), left }) {
  return (
    <div className="flex items-center justify-end gap-2 pt-1">
      {left && <div className="mr-auto">{left}</div>}
      <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">{tr('Cancelar')}</button>
      <button type="submit" className="rounded-lg btn-primary px-4 py-2 text-sm font-medium">{submitLabel}</button>
    </div>
  )
}

// Interruptor accesible (role="switch").
export function Switch({ checked, onChange, label, className = '' }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${checked ? 'bg-accent' : 'bg-slate-300 dark:bg-ink-600'} ${className}`}>
      <span className={`inline-block h-4 w-4 rounded-full shadow transition-transform duration-200 ${checked ? 'bg-on-accent translate-x-[18px] lg:translate-x-[1.125rem]' : 'bg-white translate-x-0.5'}`} />
    </button>
  )
}

// Etiqueta discreta para movimientos generados por una regla recurrente.
export function AutoBadge() {
  return <span className="ml-1.5 inline-block rounded border border-slate-300 px-1 py-px align-middle text-[10px] font-normal lg:text-[.625rem] leading-none muted dark:border-ink-600">{tr('Automático')}</span>
}

// Control segmentado con pastilla deslizante (SlidingPill). `magnet`: el grupo entero lleva imán y
// las etiquetas se desplazan algo más (data-magnet="group" + data-magnet-inner). `compact`: cuatro opciones caben a 320 px. `sound`: 'off' si cambia de apartado (eso no suena).
export function Segmented({ options, value, onChange, label, className = '', magnet = false, compact = false, sound }) {
  return (
    <PillGroup index={options.findIndex(([k]) => k === value)} pillClassName="rounded-md pill-on"
      role="radiogroup" aria-label={label} data-sound={sound} data-magnet={magnet ? 'group' : undefined}
      className={`flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-ink-700 ${className}`}>
      {options.map(([k, l]) => (
        <button type="button" role="radio" aria-checked={value === k} key={k} onClick={() => onChange(k)}
          className={`relative rounded-md py-1.5 ${compact ? 'flex-auto px-1 max-[374px]:text-xs sm:px-3' : 'flex-1 px-3'} ${value === k ? 'font-medium text-accent' : 'muted'}`}>{magnet ? <span data-magnet-inner>{l}</span> : l}</button>
      ))}
    </PillGroup>
  )
}
