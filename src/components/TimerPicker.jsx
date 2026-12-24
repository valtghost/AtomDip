import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { fmtClock, isDuration, splitTime } from '../lib/timers.js'
import { Field } from './finance/Modal.jsx'
import Select from './Select.jsx'
import { tr, m, opts } from '../lib/i18n.js'

const UNITS = opts([['h', m('Horas'), 24], ['m', m('Minutos'), 60], ['s', m('Segundos'), 60]])

// Selector de duración. Ocupa el recuadro del modal de hábito (mismo ancho y, con minHeight, mismo alto).
export default function TimerPicker({ value, minHeight, onBack, onApply }) {
  const [t, setT] = useState(() => splitTime(value))
  const total = t.h * 3600 + t.m * 60 + t.s
  const submit = (e) => { e.preventDefault(); if (isDuration(total)) onApply(total) }
  return (
    <form onSubmit={submit} style={{ minHeight }} aria-labelledby="timer-title"
      className="fade-up flex max-h-[92vh] w-full max-w-md flex-col overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:rounded-2xl">
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn -ml-2" onClick={onBack} aria-label={tr('Volver al hábito')}><ChevronLeft size={18} /></button>
        <h2 id="timer-title" className="text-lg font-semibold">{tr('Temporizador')}</h2>
      </div>

      <div className="my-auto space-y-8 py-6">
        <p className={`text-center text-5xl font-semibold tabular-nums tracking-tight ${total ? '' : 'muted'}`} aria-live="polite">{fmtClock(total)}</p>
        <div className="grid grid-cols-3 gap-3">
          {UNITS.map(([k, label, n], i) => (
            <Field key={k} label={label}>
              <Select autoFocus={i === 0} value={t[k]} onChange={(v) => setT({ ...t, [k]: v })} options={Array.from({ length: n }, (_, v) => [v, String(v)])} />
            </Field>
          ))}
        </div>
        <p className="text-xs muted">{tr('Al terminar suena una alarma si AtomDip sigue abierta. Con la app cerrada no suena, y con el móvil bloqueado puede no sonar.')}</p>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onBack} className="rounded-lg px-4 py-2 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">{tr('Volver')}</button>
        <button type="submit" disabled={!total} className="rounded-lg btn-primary px-4 py-2 text-sm font-medium disabled:opacity-40">{tr('Aplicar')}</button>
      </div>
    </form>
  )
}
