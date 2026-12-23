import { useEffect, useId } from 'react'
import { X } from 'lucide-react'
import PillGroup from '../SlidingPill.jsx'

// Contenedor de modal con el mismo estilo que HabitModal (hoja inferior en móvil).
// Si se pasa onSubmit, el contenido es un <form>.
export default function Modal({ title, onClose, onSubmit, children, footer }) {
  const titleId = useId()

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const Tag = onSubmit ? 'form' : 'div'
  return (
    <div data-overlay className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Tag
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={onSubmit}
        noValidate={onSubmit ? true : undefined}
        className="fade-up max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl sm:pb-5"
      >
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        {children}
        {footer}
      </Tag>
    </div>
  )
}

export const fieldCls = 'w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-sm placeholder:text-stone-400 dark:border-ink-600 dark:[color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60'
export const selectCls = `${fieldCls} dark:bg-ink-900`

export function Field({ label, error, hint, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs muted">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs muted">{hint}</span>}
      {error && <span className="block text-xs text-rose-600 dark:text-rose-400">{error}</span>}
    </label>
  )
}

export function ModalFooter({ onClose, submitLabel = 'Guardar', left }) {
  return (
    <div className="flex items-center justify-end gap-2 pt-1">
      {left && <div className="mr-auto">{left}</div>}
      <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">Cancelar</button>
      <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400">{submitLabel}</button>
    </div>
  )
}

// Interruptor accesible (role="switch").
export function Switch({ checked, onChange, label, className = '' }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={label} onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${checked ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-ink-600'} ${className}`}>
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-[18px] lg:translate-x-[1.125rem]' : 'translate-x-0.5'}`} />
    </button>
  )
}

// Etiqueta discreta para movimientos generados por una regla recurrente.
export function AutoBadge() {
  return <span className="ml-1.5 inline-block rounded border border-stone-300 px-1 py-px align-middle text-[10px] font-normal lg:text-[.625rem] leading-none muted dark:border-ink-600">Automático</span>
}

// Control segmentado con pastilla deslizante (SlidingPill). `magnet`: el grupo entero lleva imán y
// las etiquetas se desplazan algo más (data-magnet="group" + data-magnet-inner).
export function Segmented({ options, value, onChange, label, className = '', magnet = false }) {
  return (
    <PillGroup index={options.findIndex(([k]) => k === value)} pillClassName="rounded-md bg-stone-200 dark:bg-ink-700"
      role="radiogroup" aria-label={label} data-magnet={magnet ? 'group' : undefined}
      className={`flex rounded-lg border border-stone-200 p-0.5 text-sm dark:border-ink-700 ${className}`}>
      {options.map(([k, l]) => (
        <button type="button" role="radio" aria-checked={value === k} key={k} onClick={() => onChange(k)}
          className={`relative flex-1 rounded-md px-3 py-1.5 ${value === k ? 'font-medium' : 'muted'}`}>{magnet ? <span data-magnet-inner>{l}</span> : l}</button>
      ))}
    </PillGroup>
  )
}
