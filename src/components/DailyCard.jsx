import { useEffect, useId, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { Switch } from './finance/Modal.jsx'
import { linkBtn } from './cloud/status.js'
import { cardOf, entryOf, MODES, nextDaily, openDaily, readDaily, saveDaily, slotOf, WHY } from '../lib/wisdom.js'
import { signalsOf } from '../lib/signals.js'
import { dailyOn } from '../lib/look.js'
import { setLook, useLook } from '../lib/useLook.js'
import { useNow } from '../lib/useTime.js'
import { langOf, tr } from '../lib/i18n.js'

// El mismo interruptor en la cabecera de Hoy y en Ajustes: los dos leen y escriben look.daily. En Hoy sigue ahí al apagarlo, sin ocupar una línea.
export function DailySwitch({ className }) {
  return <Switch checked={dailyOn(useLook())} onChange={(v) => setLook({ daily: v })} label={tr('Modos de conciencia y sabiduría diaria')} className={className} />
}

// Selector de modo y sabiduría diaria, al inicio de Hoy. Leída queda en una línea, para no quitar sitio a los hábitos.
// data: lo que necesita signalsOf (signals.js).
export default function DailyCard({ today, data }) {
  const on = dailyOn(useLook())
  const slot = slotOf(useNow())
  return on ? <Card key={`${today}|${slot}`} today={today} slot={slot} data={data} /> : null
}

function Card({ today, slot, data }) {
  const name = useId()
  const ctx = { day: today, slot, signals: () => signalsOf(data, today, slot) }
  const [state, setState] = useState(() => openDaily(readDaily(), ctx))
  const [ref, setRef] = useState(false)
  useEffect(() => { if (readDaily().pick?.key !== state.pick.key) saveDaily(state) }, []) // la elección queda fijada hasta la próxima franja
  // Parte de lo guardado: «Empezar de 0» puede haber borrado el historial con la tarjeta abierta.
  const change = (fn) => { const next = fn({ ...readDaily(), pick: state.pick }); setState(next); saveDaily(next) }
  if (state.read === today) return (
    <div className="flex min-h-9 items-center justify-between gap-3 text-xs">
      <p className="flex items-center gap-1.5 muted" role="status"><Check size={14} className="shrink-0 text-ok" aria-hidden="true" />{tr('Reflexión de hoy leída')}</p>
      <button type="button" className={`${linkBtn} min-h-9`} onClick={() => change((s) => ({ ...s, read: '' }))}>{tr('Volver a verla')}</button>
    </div>
  )
  const c = cardOf(entryOf(state.pick.id), langOf())
  const why = WHY[state.pick.why]
  return (
    <section aria-label={tr('Reflexión del día')} className="card px-4 py-3">
      <div role="radiogroup" aria-label={tr('Modo de conciencia')} className="mb-3 flex flex-wrap gap-1.5">
        {MODES.map(([id, label]) => (
          <label key={id} className={`relative inline-flex min-h-8 cursor-pointer items-center rounded-full px-2.5 text-xs ring-1 ring-inset focus-within:ring-2 focus-within:ring-accent ${state.mode === id ? 'bg-accent/10 font-medium text-accent ring-accent/60' : 'muted ring-slate-300 hover:bg-slate-100 dark:ring-ink-600 dark:hover:bg-ink-700'}`}>
            <input type="radio" name={name} value={id} checked={state.mode === id} onChange={() => { setRef(false); change((s) => openDaily({ ...s, mode: id }, ctx)) }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
            {label}
          </label>
        ))}
      </div>
      <div aria-live="polite">
        <figure key={state.pick.id} className="fade-up">
          <blockquote className="break-words text-sm leading-relaxed">{c.text}</blockquote>
          <figcaption className="mt-1 break-words text-xs muted">{c.source}</figcaption>
          {c.act && <p className="mt-2 break-words text-xs leading-relaxed">{c.act}</p>}
          {why && <p className="mt-2 break-words text-xs muted">{tr(why)}</p>}
          {ref && <p className="mt-2 break-words text-xs muted">{c.ref}</p>}
        </figure>
      </div>
      <div className="-mb-1.5 mt-1 flex flex-wrap items-center gap-x-4">
        <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} onClick={() => change((s) => nextDaily(s, ctx))}><RefreshCw size={13} aria-hidden="true" />{tr('Ver otra')}</button>
        <button type="button" className={`${linkBtn} min-h-9`} aria-expanded={ref} onClick={() => setRef(!ref)}>{tr('Fuente')}</button>
        <button type="button" className={`${linkBtn} ml-auto inline-flex min-h-9 items-center gap-1`} onClick={() => change((s) => ({ ...s, read: today }))}><Check size={13} aria-hidden="true" />{tr('Marcar como leída')}</button>
      </div>
    </section>
  )
}
