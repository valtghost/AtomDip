import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { tr } from '../lib/i18n.js'

// ---------- búsqueda expandible ----------
// Cerrado: un botón con la lupa. Al pulsarlo (o con Ctrl/⌘+K) el campo se desenrolla hacia la
// izquierda hasta ocupar el espacio reservado (transform, sin mover el layout), la lupa viaja al
// borde izquierdo, aparece el texto de ayuda y, a la derecha, el atajo (⌘K en Mac, Ctrl K en el
// resto). El campo recibe el foco. Escape lo vacía y lo pliega; al perder el foco vacío, se pliega.
// El atajo global solo actúa mientras este componente está visible (no en un panel inerte que se
// está desvaneciendo) y sin un modal abierto. Estilos y tiempos: sección "búsqueda" de index.css.
const isMac = () => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)

export default function ExpandingSearch({ value, onChange, placeholder = tr('Buscar movimientos'), label = tr('Buscar movimientos'), className = '' }) {
  const [open, setOpen] = useState(() => value !== '')
  const wrap = useRef(null)
  const input = useRef(null)
  const toggle = useRef(null)
  const id = useId()
  const mac = isMac()

  const expand = () => {
    setOpen(true)
    input.current?.focus({ preventScroll: true })
  }
  const collapse = (refocus) => {
    setOpen(false)
    if (refocus) toggle.current?.focus({ preventScroll: true })
  }

  // Ctrl/⌘ + K: abre y enfoca (solo con el historial visible y sin modales).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key?.toLowerCase() !== 'k' || !(mac ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey) return
      const el = wrap.current
      if (!el || el.closest('[inert]') || document.querySelector('[data-overlay]')) return
      e.preventDefault()
      expand()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mac])

  // Si el filtro se limpia desde fuera ("Limpiar filtros") con el campo sin foco, se pliega.
  useEffect(() => {
    if (value === '' && document.activeElement !== input.current) setOpen(false)
  }, [value])

  return (
    <div ref={wrap} className={`xsearch h-9 ${className}`} data-open={open}>
      <div className="xsearch-box">
        <span className="xsearch-frame absolute inset-0 rounded-lg border border-slate-300 bg-white dark:border-ink-600 dark:bg-ink-900" aria-hidden="true" />
        <label htmlFor={id} className="sr-only">{label}</label>
        <input
          ref={input}
          id={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onChange(''); collapse(true) } }}
          onBlur={() => { if (!value) collapse(false) }}
          placeholder={placeholder}
          tabIndex={open ? 0 : -1}
          aria-hidden={open ? undefined : true}
          className="xsearch-input relative h-full w-full rounded-lg bg-transparent pl-9 pr-16 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60 dark:[color-scheme:dark]"
        />
        <kbd className="xsearch-kbd pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-slate-300 px-1.5 py-0.5 font-sans text-[10px] leading-none lg:text-[.625rem] muted dark:border-ink-600 [@media(hover:hover)]:inline-block" aria-hidden="true">
          {mac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </div>
      <button
        ref={toggle}
        type="button"
        onClick={expand}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
        title={mac ? `${label} (⌘K)` : tr('{label} (Ctrl K)', { label })}
        className="xsearch-toggle rounded-lg hover:bg-slate-100 dark:hover:bg-ink-700"
      />
      {/* la lupa va después del botón para que su fondo al pasar el cursor no la tape */}
      <span className="xsearch-lens text-slate-500 dark:text-slate-400" aria-hidden="true"><Search size={15} /></span>
    </div>
  )
}
