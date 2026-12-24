import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { tr } from '../lib/i18n.js'

// Menú desplegable de controles secundarios. Botones normales dentro de un panel (Tab los recorre); se cierra con
// Escape (el foco vuelve al botón), al pulsar fuera o al salir con el teclado.
// children: (cerrar) => contenido
export default function Menu({ label, title = label, icon, className = 'icon-btn relative', panelClassName = '', children }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef(null)
  const button = useRef(null)
  const panel = useRef(null)
  // Alineado a la derecha del botón; si por la izquierda se saldría de la pantalla, se corre lo justo.
  useLayoutEffect(() => {
    if (!open) return
    const { left } = panel.current.getBoundingClientRect()
    if (left < 8) panel.current.style.right = `${left - 8}px`
  }, [open])
  const close = () => { setOpen(false); button.current?.focus() }
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!root.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('pointerdown', out, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true) }
  }, [open])
  return (
    <div ref={root} className="relative" onBlur={(e) => { if (e.relatedTarget && !root.current.contains(e.relatedTarget)) setOpen(false) }}>
      <button ref={button} type="button" className={className} aria-label={label} title={title} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{icon}</button>
      {open && (
        <div ref={panel} id={id} data-menu role="group" aria-label={label} className={`fade-up absolute right-0 top-full z-40 mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 text-sm shadow-xl dark:border-ink-700 dark:bg-ink-900 ${panelClassName}`}>{children(close)}</div>
      )}
    </div>
  )
}

const item = 'flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-ink-700'

export function MenuItem({ icon, children, note, ...props }) {
  return <button type="button" className={item} {...props}>{icon && <span className="shrink-0 muted">{icon}</span>}<span className="min-w-0 flex-1">{children}</span>{note && <span className="shrink-0 text-xs muted">{note}</span>}</button>
}

// Una opción de varias, con la elegida marcada.
export function MenuChoice({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="px-2.5 pb-1 pt-1.5 text-xs muted" aria-hidden="true">{label}</p>
      {options.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className={`${item} ${value === k ? 'font-medium' : ''}`} onClick={() => onChange(k)}>
          <span className="flex-1">{l}</span>{value === k && <Check size={16} className="text-accent" aria-hidden="true" />}
        </button>
      ))}
    </div>
  )
}
export const MenuLine = () => <hr className="my-1.5 border-slate-200 dark:border-ink-700" />

// Acciones de una fila, plegadas tras «⋯»: se abren debajo, sin tapar nada ni salirse en pantallas estrechas.
export function useRowMenu(name) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return {
    open, id,
    button: { type: 'button', 'aria-expanded': open, 'aria-controls': open ? id : undefined, 'aria-label': tr('Opciones de {name}', { name }), title: tr('Opciones'), onClick: () => setOpen(!open), className: 'icon-btn h-9 w-9 shrink-0' },
  }
}
export const rowAction = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs muted hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-ink-700 dark:hover:text-frost'
