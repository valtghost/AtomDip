import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import Modal from './Modal.jsx'
import { BLOCKS, formatMoney } from '../../lib/finance.js'
import { DEFAULT_SPLIT, allocate, fitTo100, isDefaultSplit, isValidSplit, moveBoundary, parsePct, splitText, splitTotal, stepPct } from '../../lib/budgetSplit.js'
import { tr, pct } from '../../lib/i18n.js'
import { trx } from '../trx.js'

const DEFAULT_TEXT = splitText(DEFAULT_SPLIT)
const NEAR = 28 // px: separadores más juntos que esto se eligen por la dirección del arrastre

// Barra de 3 colores con dos separadores. Arrastrar (ratón o dedo) o usar las flechas pasa puntos de un
// bloque a su vecino, sin cambiar el total. Si el borrador no llega a 100, el hueco se ve vacío.
function SplitBar({ draft, onChange }) {
  const bar = useRef(null)
  const handles = [useRef(null), useRef(null)]
  const drag = useRef(null) // { x, index | null }
  const total = splitTotal(draft)
  const scale = Math.max(100, total)
  const edges = [draft.needs, draft.needs + draft.wants]

  const posAt = (clientX) => {
    const r = bar.current.getBoundingClientRect()
    return ((clientX - r.left) / r.width) * scale
  }
  const grab = (index) => { drag.current.index = index; handles[index].current.focus() }
  const onPointerDown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    bar.current.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, index: null }
    const r = bar.current.getBoundingClientRect()
    const px = edges.map((v) => r.left + (v / scale) * r.width)
    // Muy juntos (Gustos ≈ 0 %): se espera a ver hacia dónde arrastra; si no, uno quedaría atrapado.
    if (px[1] - px[0] >= NEAR) grab(Math.abs(e.clientX - px[0]) <= Math.abs(e.clientX - px[1]) ? 0 : 1)
  }
  const onPointerMove = (e) => {
    if (!drag.current) return
    if (drag.current.index === null) {
      const dx = e.clientX - drag.current.x
      if (Math.abs(dx) < 3) return
      grab(dx < 0 ? 0 : 1)
    }
    onChange(moveBoundary(draft, drag.current.index, posAt(e.clientX)))
  }
  const end = () => { drag.current = null }

  const onKeyDown = (index) => (e) => {
    const [min, max] = index === 0 ? [0, edges[1]] : [edges[0], total]
    const pos = {
      ArrowLeft: edges[index] - 1, ArrowDown: edges[index] - 1, ArrowRight: edges[index] + 1, ArrowUp: edges[index] + 1,
      PageDown: edges[index] - 5, PageUp: edges[index] + 5, Home: min, End: max,
    }[e.key]
    if (pos === undefined) return
    e.preventDefault()
    onChange(moveBoundary(draft, index, pos))
  }

  return (
    <div ref={bar} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      className="relative flex h-11 cursor-ew-resize touch-pan-y select-none items-center">
      <div className="flex h-5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700" aria-hidden="true">
        {BLOCKS.map((b) => (
          <div key={b.id} className="h-full" style={{ width: `${(draft[b.id] / scale) * 100}%`, backgroundColor: b.color }} />
        ))}
      </div>
      {edges.map((v, i) => (
        <div key={i} ref={handles[i]} role="slider" tabIndex={0} onKeyDown={onKeyDown(i)} data-split-handle={i}
          aria-label={tr('Límite entre {label} y {label2}', { label: BLOCKS[i].label, label2: BLOCKS[i + 1].label })}
          aria-valuemin={i === 0 ? 0 : edges[0]} aria-valuemax={i === 0 ? edges[1] : total} aria-valuenow={v}
          aria-valuetext={`${BLOCKS[i].label} ${pct(draft[BLOCKS[i].id])}, ${BLOCKS[i + 1].label} ${pct(draft[BLOCKS[i + 1].id])}`}
          className={`absolute top-1/2 h-8 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-300 bg-white shadow outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-ink-950`}
          style={{ left: `${(v / scale) * 100}%` }} />
      ))}
    </div>
  )
}

const stepCls = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 dark:text-slate-400 dark:hover:bg-ink-700 dark:hover:text-frost'

// Editor de los porcentajes del método. Trabaja sobre un borrador: nada cambia hasta Guardar, que solo
// se habilita cuando la suma es 100. Cada número se edita sin mover los otros; el botón «Ajustar a…»
// anuncia el resultado antes de pulsarlo y conserva lo último que se tocó.
// `income`: ingreso esperado del mes actual en centavos (acreditado + por llegar + extras).
export default function BudgetSplitModal({ split, income, monthLabel, currency, onSave, onClose }) {
  const [draft, setDraft] = useState(split)
  const [last, setLast] = useState('needs')
  const [typing, setTyping] = useState(null) // { id, text }: permite dejar el campo vacío al escribir
  const [opener] = useState(() => document.activeElement)
  const content = useRef(null)

  const total = splitTotal(draft)
  const ok = isValidSplit(draft)
  const fitted = fitTo100(draft, last)
  const amounts = ok ? allocate(income, draft) : null
  const money = (c) => formatMoney(c, currency)

  // Foco: entra en la barra (no en un campo, para no abrir el teclado del móvil), no sale del diálogo
  // con Tab y al cerrar vuelve al botón que lo abrió.
  useEffect(() => {
    const dialog = content.current.closest('[role="dialog"]')
    dialog.querySelector('[data-split-handle="0"]').focus({ preventScroll: true })
    const onTab = (e) => {
      if (e.key !== 'Tab') return
      const items = [...dialog.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')]
      const edge = e.shiftKey ? items[0] : items[items.length - 1]
      if (document.activeElement !== edge && dialog.contains(document.activeElement)) return
      e.preventDefault()
      ;(e.shiftKey ? items[items.length - 1] : items[0]).focus()
    }
    window.addEventListener('keydown', onTab)
    return () => {
      window.removeEventListener('keydown', onTab)
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [opener])

  const setPct = (id, value) => { setDraft((d) => ({ ...d, [id]: value })); setLast(id) }
  const replace = (next) => { setTyping(null); setDraft(next) }

  const submit = (e) => {
    e.preventDefault()
    if (!ok) return
    onSave(draft)
    onClose()
  }

  return (
    <Modal
      title={tr('Ajustar método')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-4 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">{tr('Cancelar')}</button>
          <button type="submit" disabled={!ok} className="min-h-11 rounded-lg btn-primary px-5 text-sm font-medium disabled:pointer-events-none disabled:opacity-40">{tr('Guardar')}</button>
        </div>
      }
    >
      <div ref={content} className="space-y-3">
        <p className="text-xs muted">
          {income > 0
            ? <>{trx('Ingresos de {monthLabel}: {income} (acreditados, por llegar y extras).', { monthLabel, income: <span className="font-medium tabular-nums text-slate-800 dark:text-frost">{money(income)}</span> })}</>
            : <>{tr('Aún no hay ingresos en {monthLabel}: los montos aparecerán cuando los agregues.', { monthLabel })}</>}
        </p>

        <SplitBar draft={draft} onChange={replace} />

        <ul className="space-y-2">
          {BLOCKS.map((b) => (
            <li key={b.id} className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: b.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{b.label}</span>
                <span className="block truncate text-xs tabular-nums muted" data-split-amount={b.id}>{income > 0 ? money(amounts ? amounts[b.id] : Math.round((income * draft[b.id]) / 100)) : '—'}</span>
              </span>
              <span className="flex shrink-0 items-center">
                <button type="button" className={stepCls} disabled={draft[b.id] <= 0} onClick={() => { setTyping(null); setPct(b.id, stepPct(draft[b.id], -1)) }} aria-label={tr('Bajar {label}', { label: b.label })}><Minus size={18} /></button>
                <span className="relative">
                  <input
                    type="text" inputMode="numeric" autoComplete="off" maxLength={3} aria-label={tr('Porcentaje de {label}', { label: b.label })} aria-invalid={!ok}
                    className="h-11 w-[4.25rem] rounded-lg border border-slate-300 bg-transparent pl-2 pr-6 text-right text-base font-medium tabular-nums dark:border-ink-600"
                    value={typing?.id === b.id ? typing.text : draft[b.id]}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '')
                      const value = parsePct(digits)
                      setTyping({ id: b.id, text: digits === '' ? '' : String(value) })
                      setPct(b.id, value)
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                      e.preventDefault()
                      setTyping(null)
                      setPct(b.id, Math.max(0, Math.min(100, draft[b.id] + (e.key === 'ArrowUp' ? 1 : -1))))
                    }}
                    onBlur={() => setTyping(null)}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-sm muted" aria-hidden="true">%</span>
                </span>
                <button type="button" className={stepCls} disabled={draft[b.id] >= 100} onClick={() => { setTyping(null); setPct(b.id, stepPct(draft[b.id], 1)) }} aria-label={tr('Subir {label}', { label: b.label })}><Plus size={18} /></button>
              </span>
            </li>
          ))}
        </ul>

        <div className="flex min-h-[3.3125rem] flex-wrap items-center justify-between gap-x-3 border-t border-slate-200 pt-2 dark:border-ink-700">
          <p className="text-sm tabular-nums" role="status">
            <span className="font-medium">{tr('Total {total}%', { total })}</span>
            {!ok && <span className="text-warn"> · {total > 100 ? tr('sobran {total}', { total: total - 100 }) : tr('faltan {x}', { x: 100 - total })}</span>}
          </p>
          {!ok ? (
            <button type="button" onClick={() => replace(fitted)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm tabular-nums hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-800">{tr('Ajustar a {fitted}', { fitted: splitText(fitted, ' / ') })}</button>
          ) : !isDefaultSplit(draft) && (
            <button type="button" onClick={() => replace({ ...DEFAULT_SPLIT })} className="min-h-11 rounded-lg px-2 text-xs muted hover:text-slate-900 hover:underline dark:hover:text-frost">{tr('Restablecer {defaultText}', { defaultText: DEFAULT_TEXT })}</button>
          )}
        </div>

        <p className="text-xs muted">{tr('Se aplica a todos los periodos, también a los pasados.')}</p>
      </div>
    </Modal>
  )
}
