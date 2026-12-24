import { useEffect, useRef, useState } from 'react'
import { Clock, X } from 'lucide-react'
import { useFmtTime } from '../lib/useTime.js'
import { tr } from '../lib/i18n.js'

const input = 'rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm tabular-nums dark:border-ink-600 dark:[color-scheme:dark]'

// Hora opcional con el selector del dispositivo (que muestra 12 o 24 h según el sistema, no según Ajustes).
export default function TimeField({ value, onChange, label = tr('Hora'), autoFocus, onBlur, className = '' }) {
  const ref = useRef(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const clear = () => { if (ref.current) ref.current.value = ''; onChange('') } // también lo que quedó a medio escribir
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onBlur?.() }}>
      <input ref={ref} type="time" className={input} aria-label={label} value={value} onChange={(e) => onChange(e.target.value.slice(0, 5))} />
      {value && <button type="button" className="icon-btn !h-8 !w-8 shrink-0" onClick={clear} aria-label={tr('Quitar {label}', { label: label.charAt(0).toLowerCase() + label.slice(1) })} title={tr('Quitar hora')}><X size={14} /></button>}
    </span>
  )
}

// ¿Quedó alguna hora a medio escribir? El navegador la da por vacía y se perdería sin avisar.
export const halfTime = (form) => (form.querySelector('input[type="time"]:invalid') ? tr('Completa la hora o quítala.') : '')

// Hora de una tarjeta de Dipas: se ve como texto y al pulsarla se edita. assumed: la hora se supuso.
export function TimeChip({ value, assumed, label, onChange }) {
  const [open, setOpen] = useState(false)
  const show = useFmtTime()
  if (open) return <TimeField autoFocus value={value} label={label} onChange={onChange} onBlur={() => setOpen(false)} />
  return (
    <button type="button" onClick={() => setOpen(true)} aria-label={value ? assumed ? tr('{label}: {value}, supuesta. Cambiar', { label, value: show(value) }) : tr('{label}: {value}. Cambiar', { label, value: show(value) }) : assumed ? tr('{label}: sin hora, supuesta. Cambiar', { label }) : tr('{label}: sin hora. Cambiar', { label })} title={tr('Cambiar la hora')}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium tabular-nums ${assumed ? 'bg-warn/15 text-warn' : 'bg-slate-200/70 hover:bg-slate-200 dark:bg-ink-700 dark:hover:bg-ink-600'}`}>
      <Clock size={12} aria-hidden="true" />{value ? show(value) : tr('Sin hora')}{assumed && ' ?'}
    </button>
  )
}
