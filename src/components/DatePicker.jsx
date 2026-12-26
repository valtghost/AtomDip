import { useContext, useEffect, useId, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { addMonths, allowed, clampKey, monthCells, moveDay, placePanel, quickDates, startDay } from '../lib/datepick.js'
import { dayLetter, fmtMonth, fromKey, isValidKey, toKey } from '../lib/dates.js'
import { usePopover } from '../lib/usePopover.js'
import { dayName, fmtDate, tr } from '../lib/i18n.js'
import { FieldContext, fieldCls } from './finance/Modal.jsx'

const WEEK = [0, 1, 2, 3, 4, 5, 6]
const TODAY = ['today']
const long = (k) => fmtDate(fromKey(k), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const nav = 'grid h-9 w-8 shrink-0 place-items-center rounded-lg muted hover:bg-slate-100 aria-disabled:opacity-30 dark:hover:bg-ink-700'

// Selector de fecha de la app: sustituye al <input type="date"> del sistema en todas partes (lo vigila tests/datepicker.test.js).
//   value, onChange: 'YYYY-MM-DD' ('' = sin elegir) · min, max: límites, incluidos · quick: accesos rápidos (lib/datepick.js)
//   label: nombre accesible si no está dentro de un Field · clearable: se puede dejar sin fecha
// Teclado: flechas (día y semana), Inicio y Fin (semana), Re Pág y Av Pág (mes; con Mayús, año), Intro elige y Escape cierra. Al cerrar, el foco vuelve al campo.
export default function DatePicker({ value, onChange, min = '', max = '', quick = TODAY, label, invalid, clearable = false }) {
  const id = useId()
  const field = useContext(FieldContext)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState('') // día resaltado: decide el mes que se ve
  const [box, setBox] = useState(null)
  const button = useRef(null)
  const panel = useRef(null)
  const toGrid = useRef(false) // el foco sigue al día resaltado solo si se movió desde la cuadrícula
  const today = toKey(new Date())
  const chosen = isValidKey(value) ? value : ''

  const show = () => { setActive(startDay(chosen, today, min, max)); toGrid.current = true; setOpen(true) }
  const close = (back = true) => { setOpen(false); setBox(null); if (back) button.current?.focus({ preventScroll: true }) }
  const pick = (k) => { if (k && !allowed(k, min, max)) return; close(); if (k !== value) onChange(k) }
  usePopover({ shown: open, button, panel, place: placePanel, setBox, close })

  const placed = !!box
  useEffect(() => {
    // Al cambiar de mes con el ratón, el día que tenía el foco ya no está: también vuelve a la cuadrícula.
    if (!open || !placed || (!toGrid.current && panel.current.contains(document.activeElement))) return
    toGrid.current = false
    panel.current.querySelector('[data-day][tabindex="0"]')?.focus({ preventScroll: true })
  }, [open, placed, active])

  const onGridKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return pick(active) }
    const to = moveDay(active, e.key, { shift: e.shiftKey, min, max })
    if (!to) return
    e.preventDefault()
    toGrid.current = true
    setActive(to)
  }
  const turn = (n) => setActive((k) => clampKey(addMonths(k, n), min, max))
  const month = active.slice(0, 7)
  const reach = (n) => { const to = addMonths(`${month}-01`, n).slice(0, 7); return n < 0 ? !min || to >= min.slice(0, 7) : !max || to <= max.slice(0, 7) }
  const arrow = (n, text, Icon) => <button type="button" className={nav} aria-disabled={!reach(Math.sign(n)) || undefined} aria-label={text} title={text} onClick={() => reach(Math.sign(n)) && turn(n)}><Icon size={16} aria-hidden="true" /></button>

  const text = chosen ? fmtDate(fromKey(chosen), { day: 'numeric', month: 'short', year: 'numeric' }) : tr('Elige una fecha')
  const name = label ? { 'aria-label': `${label}: ${text}` } : { 'aria-labelledby': `${field ? `${field.labelId} ` : ''}${id}-v`, 'aria-describedby': field?.noteId }
  const cells = open ? monthCells(active) : []
  const chips = open ? quickDates(quick, today, min, max) : []
  return (
    <span className="relative block" onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close(false) }}>
      <button ref={button} type="button" value={chosen} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-invalid={invalid || undefined} {...name}
        onClick={() => (open ? close() : show())} onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show() } }}
        className={`${fieldCls} flex items-center gap-2 text-left tabular-nums hover:border-slate-400 dark:bg-ink-900 dark:hover:border-slate-500 ${open ? '!border-accent' : ''}`}>
        <span id={`${id}-v`} className={`min-w-0 flex-1 truncate ${chosen ? '' : 'text-slate-500 dark:text-slate-400'}`}>{text}</span>
        <CalendarDays size={16} aria-hidden="true" className="-mr-0.5 shrink-0 muted" />
      </button>
      {open && (
        <span ref={panel} id={id} role="dialog" aria-label={label || tr('Elegir fecha')} popover="manual" data-menu
          // Está dentro de un <label>: sin esto, pulsar el panel volvería a pulsar el campo. Y el foco no se pierde al pulsar un hueco.
          onClick={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
          style={box ? { ...box, right: 'auto', bottom: 'auto' } : { left: 0, top: 0, right: 'auto', bottom: 'auto' }}
          className={`fixed z-[60] m-0 w-[18.5rem] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-2 text-sm text-slate-800 shadow-xl dark:border-ink-600 dark:bg-ink-900 dark:text-frost ${box ? 'fade-up' : 'opacity-0'}`}>
          <span className="flex items-center">
            {arrow(-12, tr('Año anterior'), ChevronsLeft)}
            {arrow(-1, tr('Mes anterior'), ChevronLeft)}
            <span className="min-w-0 flex-1 truncate text-center font-medium" aria-live="polite">{fmtMonth(fromKey(active))}</span>
            {arrow(1, tr('Mes siguiente'), ChevronRight)}
            {arrow(12, tr('Año siguiente'), ChevronsRight)}
          </span>
          <span role="grid" aria-label={fmtMonth(fromKey(active))} className="mt-1 block" onKeyDown={onGridKey}>
            <span role="row" className="grid grid-cols-7">
              {WEEK.map((i) => <span key={i} role="columnheader" aria-label={dayName(i)} className="py-1 text-center text-xs muted">{dayLetter(i)}</span>)}
            </span>
            {[0, 1, 2, 3, 4, 5].map((w) => (
              <span key={w} role="row" className="grid grid-cols-7">
                {cells.slice(w * 7, w * 7 + 7).map((k) => {
                  const ok = allowed(k, min, max)
                  return (
                    <button key={k} type="button" role="gridcell" data-day={k} tabIndex={k === active ? 0 : -1} aria-label={long(k)} aria-selected={k === chosen} aria-current={k === today ? 'date' : undefined} aria-disabled={!ok || undefined}
                      onClick={() => pick(k)}
                      className={`h-9 rounded-lg border tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${k === chosen ? 'border-accent bg-accent font-medium text-on-accent' : `${k === today ? 'border-accent/60' : 'border-transparent'} ${ok ? 'hover:bg-slate-100 dark:hover:bg-ink-700' : 'cursor-not-allowed opacity-40'} ${k.startsWith(month) ? '' : 'muted'}`}`}>
                      {Number(k.slice(8))}
                    </button>
                  )
                })}
              </span>
            ))}
          </span>
          {(chips.length > 0 || (clearable && chosen)) && (
            <span className="mt-1 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2 dark:border-ink-700">
              {chips.map((q) => <button key={q.id} type="button" title={long(q.date)} className="min-h-9 flex-auto rounded-lg border border-slate-300 px-2.5 text-xs font-medium hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-700" onClick={() => pick(q.date)}>{tr(q.label)}</button>)}
              {clearable && chosen && <button type="button" className="min-h-9 flex-auto rounded-lg px-2.5 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={() => pick('')}>{tr('Quitar fecha')}</button>}
            </span>
          )}
        </span>
      )}
    </span>
  )
}
