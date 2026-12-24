import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { moveIndex, placeList, typeahead } from '../lib/listbox.js'
import { FieldContext, fieldCls } from './finance/Modal.jsx'

const TYPING = 700 // ms entre letras de una misma búsqueda

// Selector de la app: sustituye al <select> del sistema en todas partes (lo vigila tests/select.test.js). Patrón «select-only
// combobox» de ARIA: el foco se queda siempre en el botón y aria-activedescendant dice qué opción está resaltada.
//   options: [[valor, etiqueta]] · onChange(valor) · label: nombre accesible si no está dentro de un Field · className: del contenedor
// La lista usa la capa superior del navegador (popover): no la recorta ningún modal con scroll. Escape cierra solo la lista.
export default function Select({ value, onChange, options, label, id, className = '', disabled, invalid, autoFocus }) {
  const listId = useId()
  const field = useContext(FieldContext)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [box, setBox] = useState(null)
  const button = useRef(null)
  const list = useRef(null)
  const typed = useRef({ text: '', at: 0 })
  const chosen = options.findIndex(([v]) => v === value)
  const shown = open && !disabled

  const show = (i = Math.max(0, chosen)) => { button.current.focus(); setActive(i); setOpen(true) } // Safari no enfoca un botón al pulsarlo
  const close = () => { setOpen(false); setBox(null) }
  const pick = (i) => { close(); const o = options[i]; if (o && o[0] !== value) onChange(o[0]) }

  useLayoutEffect(() => {
    if (!shown) return
    const el = list.current
    try { el.showPopover?.() } catch { /* ya abierta */ }
    const natural = { width: el.offsetWidth, height: el.scrollHeight + 2 }
    const place = () => {
      const r = button.current.getBoundingClientRect()
      const view = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
      if (r.bottom < 0 || r.top > view.height) return close()
      setBox(placeList(r, natural, view))
    }
    const onScroll = (e) => { if (!el.contains(e.target)) place() }
    const out = (e) => {
      if (el.contains(e.target) || button.current.contains(e.target)) return
      close()
      // Pulsar el fondo oscuro con la lista abierta cierra la lista, no el formulario.
      if (!e.target.matches?.('[data-overlay]')) return
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault() }
      document.addEventListener('mousedown', stop, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('mousedown', stop, true), 700)
    }
    const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close() } }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('keydown', escape, true)
    document.addEventListener('pointerdown', out, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('keydown', escape, true); document.removeEventListener('pointerdown', out, true) }
  }, [shown])

  // La resaltada, siempre a la vista. Solo se mueve la lista, nunca la página.
  useEffect(() => {
    const el = shown && box && list.current?.children[active]
    if (!el) return
    const l = list.current
    if (el.offsetTop < l.scrollTop) l.scrollTop = el.offsetTop - 4
    else if (el.offsetTop + el.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = el.offsetTop + el.offsetHeight - l.clientHeight + 4
  }, [shown, active, box])

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey) return
    const { key } = e
    const typing = Date.now() - typed.current.at < TYPING && typed.current.text
    if (key.length === 1 && !e.altKey && (key !== ' ' || typing)) {
      e.preventDefault()
      const text = (typing || '') + key
      typed.current = { text, at: Date.now() }
      const i = typeahead(options.map(([, l]) => l), text, shown ? active : chosen)
      if (i >= 0) { if (shown) setActive(i); else show(i) } else if (!shown) show()
      return
    }
    if (!shown) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) { e.preventDefault(); show() }
      else if (key === 'Home' || key === 'End') { e.preventDefault(); show(key === 'Home' ? 0 : options.length - 1) }
      return
    }
    if (key === 'Enter' || key === ' ' || (key === 'ArrowUp' && e.altKey)) { e.preventDefault(); return pick(active) }
    if (key === 'Tab') return pick(active) // elige y deja que el foco siga su camino
    const to = moveIndex(key, active, options.length)
    if (to != null) { e.preventDefault(); setActive(to) }
  }

  const name = label ? { 'aria-label': label } : field ? { 'aria-labelledby': field.labelId, 'aria-describedby': field.noteId } : {}
  return (
    <span className={`relative block ${className}`}>
      <button ref={button} id={id} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={shown} aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown ? `${listId}-${active}` : undefined} aria-invalid={invalid || undefined} {...name} disabled={disabled} autoFocus={autoFocus}
        onClick={() => (shown ? close() : show())} onKeyDown={onKeyDown} onBlur={close}
        className={`${fieldCls} flex items-center gap-2 text-left tabular-nums dark:bg-ink-900 ${disabled ? 'opacity-60' : 'hover:border-slate-400 dark:hover:border-slate-500'} ${shown ? '!border-accent' : ''}`}>
        <span className={`min-w-0 flex-1 truncate ${value === '' ? 'text-slate-500 dark:text-slate-400' : ''}`}>{options[chosen]?.[1] ?? ''}</span>
        <ChevronDown size={16} aria-hidden="true" className={`-mr-0.5 shrink-0 muted transition-transform duration-200 ${shown ? 'rotate-180' : ''}`} />
      </button>
      {shown && (
        <span ref={list} id={listId} role="listbox" popover="manual" data-menu {...(label ? { 'aria-label': label } : field ? { 'aria-labelledby': field.labelId } : {})}
          // Está dentro de un <label>: sin esto, pulsar una opción volvería a abrir la lista. Y el foco no sale del botón.
          onClick={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          style={box ? { ...box, right: 'auto', bottom: box.bottom ?? 'auto', top: box.top ?? 'auto' } : { left: 0, top: 0, right: 'auto', bottom: 'auto', maxWidth: 'calc(100vw - 1rem)' }}
          className={`fixed z-[60] m-0 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 text-sm text-slate-800 shadow-xl dark:border-ink-600 dark:bg-ink-900 dark:text-frost ${box ? 'fade-up' : 'opacity-0'}`}>
          {options.map(([v, l], i) => (
            <span key={v} id={`${listId}-${i}`} role="option" aria-selected={i === chosen} onClick={() => pick(i)} onPointerMove={() => i !== active && setActive(i)}
              className={`flex min-h-10 cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 tabular-nums ${i === active ? 'bg-slate-100 dark:bg-ink-700' : ''} ${i === chosen ? 'font-medium' : ''}`}>
              <span className="min-w-0 flex-1 break-words">{l}</span>
              <Check size={16} aria-hidden="true" className={`shrink-0 text-accent ${i === chosen ? '' : 'invisible'}`} />
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
