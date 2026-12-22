import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { fmtClock, isDuration, splitTime } from '../lib/timers.js'
import { selectCls } from './finance/Modal.jsx'

const UNITS = [['h', 'Horas', 24], ['m', 'Minutos', 60], ['s', 'Segundos', 60]]

// Selector de duración. Ocupa el recuadro del modal de hábito (mismo ancho y, con minHeight, mismo alto).
export default function TimerPicker({ value, minHeight, onBack, onApply }) {
  const [t, setT] = useState(() => splitTime(value))
  const total = t.h * 3600 + t.m * 60 + t.s
  const submit = (e) => { e.preventDefault(); if (isDuration(total)) onApply(total) }
  return (
    <form onSubmit={submit} style={{ minHeight }} aria-labelledby="timer-title"
      className="fade-up flex max-h-[92vh] w-full max-w-md flex-col overflow-y-auto rounded-t-2xl border border-stone-200 bg-white p-5 shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl">
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn -ml-2" onClick={onBack} aria-label="Volver al hábito"><ChevronLeft size={18} /></button>
        <h2 id="timer-title" className="text-lg font-semibold">Temporizador</h2>
      </div>

      <div className="my-auto space-y-8 py-6">
        <p className={`text-center text-5xl font-semibold tabular-nums tracking-tight ${total ? '' : 'muted'}`} aria-live="polite">{fmtClock(total)}</p>
        <div className="grid grid-cols-3 gap-3">
          {UNITS.map(([k, label, n], i) => (
            <label key={k} className="block space-y-1.5">
              <span className="text-xs muted">{label}</span>
              <select autoFocus={i === 0} className={`${selectCls} tabular-nums`} value={t[k]} onChange={(e) => setT({ ...t, [k]: Number(e.target.value) })}>
                {Array.from({ length: n }, (_, v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p className="text-xs muted">Al terminar suena una alarma si AtomDip sigue abierta. Con la app cerrada no suena, y con el móvil bloqueado puede no sonar.</p>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onBack} className="rounded-lg px-4 py-2 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">Volver</button>
        <button type="submit" disabled={!total} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400 disabled:opacity-40">Aplicar</button>
      </div>
    </form>
  )
}
