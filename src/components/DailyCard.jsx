import { useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { linkBtn } from './cloud/status.js'
import { cardOf, readDaily, saveDaily, wisdomFor } from '../lib/wisdom.js'
import { dailyOn } from '../lib/look.js'
import { useLook } from '../lib/useLook.js'
import { langOf, tr } from '../lib/i18n.js'

// Reflexión del día, al inicio de Hoy. Se apaga en Ajustes. Leída queda en una línea, para no quitar sitio a los hábitos.
export default function DailyCard({ today }) {
  const on = dailyOn(useLook())
  return on ? <Card key={today} today={today} /> : null
}

function Card({ today }) {
  const [state, setState] = useState(() => readDaily(today))
  const [ref, setRef] = useState(false)
  const change = (patch) => { const next = { ...state, ...patch }; setState(next); saveDaily(next) }
  const c = cardOf(wisdomFor(today, state.skip), langOf())
  if (state.read) return (
    <div className="flex min-h-9 items-center justify-between gap-3 text-xs">
      <p className="flex items-center gap-1.5 muted" role="status"><Check size={14} className="shrink-0 text-ok" aria-hidden="true" />{tr('Reflexión de hoy leída')}</p>
      <button type="button" className={`${linkBtn} min-h-9`} onClick={() => change({ read: false })}>{tr('Volver a verla')}</button>
    </div>
  )
  return (
    <section aria-label={tr('Reflexión del día')} className="card px-4 py-3">
      <figure key={state.skip} className="fade-up">
        <blockquote className="break-words text-sm leading-relaxed">{c.text}</blockquote>
        <figcaption className="mt-1 break-words text-xs muted">{c.source}</figcaption>
        {c.act && <p className="mt-2 break-words text-xs leading-relaxed">{c.act}</p>}
        {ref && <p className="mt-2 break-words text-xs muted">{c.ref}</p>}
      </figure>
      <div className="-mb-1.5 mt-1 flex flex-wrap items-center gap-x-4">
        <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} onClick={() => { change({ skip: state.skip + 1 }) }}><RefreshCw size={13} aria-hidden="true" />{tr('Ver otra')}</button>
        <button type="button" className={`${linkBtn} min-h-9`} aria-expanded={ref} onClick={() => setRef(!ref)}>{tr('Fuente')}</button>
        <button type="button" className={`${linkBtn} ml-auto inline-flex min-h-9 items-center gap-1`} onClick={() => change({ read: true })}><Check size={13} aria-hidden="true" />{tr('Marcar como leída')}</button>
      </div>
    </section>
  )
}
