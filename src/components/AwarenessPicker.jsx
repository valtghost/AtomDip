import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { FOOD_LINE, NOTICE, TRIGGERS, triggerOf } from '../awareness/triggers.js'
import { dailyOn } from '../lib/look.js'
import { useLook } from '../lib/useLook.js'
import { tr } from '../lib/i18n.js'

export const chipCls = (on) => `relative inline-flex min-h-8 cursor-pointer items-center rounded-full px-2.5 text-xs ring-1 ring-inset ${on ? 'bg-accent/10 font-medium text-accent ring-accent/60' : 'muted ring-slate-300 hover:bg-slate-100 dark:ring-ink-600 dark:hover:bg-ink-700'}`

// Detonante opcional, plegado para no alargar el formulario. Volver a pulsar el elegido lo quita. Con el interruptor de Hoy apagado no sale.
// food: sin pregunta ni sugerencia (triggers.js). children: lo que propone quien lo usa (la pausa).
export default function AwarenessPicker({ value, onChange, food = false, className = '', children }) {
  const on = dailyOn(useLook())
  const [open] = useState(!!value)
  if (!on) return null
  const t = triggerOf(value)
  return (
    <details open={open} className={`group text-xs ${className}`}>
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-details-marker]:hidden">
        <ChevronDown size={14} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
        <span className="min-w-0 break-words">{t ? tr('Detonante: {name}', { name: tr(t.label) }) : tr('¿Qué hay detrás? (opcional)')}</span>
      </summary>
      <div className="space-y-2 pt-1">
        <div role="group" aria-label={tr('Detonante')} className="flex flex-wrap gap-1.5">
          {TRIGGERS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(value === id ? '' : id)} className={`${chipCls(value === id)} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}>{tr(label)}</button>
          ))}
        </div>
        <div role="status" className="space-y-1 leading-relaxed">
          {t && (food ? <p>{tr(FOOD_LINE)}</p> : <><p>{tr(t.question)}</p><p className="muted">{tr(t.actionHint)}</p></>)}
        </div>
        {children}
        <p className="text-[.6875rem] muted">{tr(NOTICE)}. {tr('Solo se guarda en este navegador.')}</p>
      </div>
    </details>
  )
}
