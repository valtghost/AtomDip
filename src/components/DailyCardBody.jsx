import { useEffect, useId, useState } from 'react'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'
import AwarenessPicker, { chipCls } from './AwarenessPicker.jsx'
import { VersesSwitch, versesPref } from './DailyCard.jsx'
import { linkBtn } from './cloud/status.js'
import { cardOf, DAILY_KEY, entryOf, MODES, nextDaily, openDaily, readDaily, saveDaily, slotOf, triggerToday, WHY } from '../lib/wisdom.js'
import { signalsOf } from '../lib/signals.js'
import { useNow } from '../lib/useTime.js'
import { langOf, tr } from '../lib/i18n.js'

export default function DailyCardBody({ today, data }) {
  const slot = slotOf(useNow())
  return <Card key={`${today}|${slot}`} today={today} slot={slot} data={data} />
}

// Compacta: en móvil, plegada, dos líneas de la frase y su fuente; en escritorio va en la columna lateral con la frase entera. `open` despliega
// lo demás: la frase completa y sus acciones (solo hace falta en móvil), el modo, el detonante y los versículos.
function Card({ today, slot, data }) {
  const id = useId()
  const verses = versesPref.use().on
  const ctx = { day: today, slot, signals: () => signalsOf(data, today, slot), verses }
  const [state, setState] = useState(() => openDaily(readDaily(), ctx))
  const [open, setOpen] = useState(false)
  const [ref, setRef] = useState(false)
  // La elección queda fijada hasta la próxima franja; al quitar los versículos, si había uno a la vista se cambia.
  useEffect(() => {
    const next = openDaily(state, ctx)
    if (next !== state) setState(next)
    if (readDaily().pick?.id !== next.pick.id || readDaily().pick?.key !== next.pick.key) saveDaily(next)
  }, [verses]) // eslint-disable-line react-hooks/exhaustive-deps
  // «Empezar de 0» (aquí o en otro dispositivo) y otras pestañas cambian lo guardado con la tarjeta abierta.
  useEffect(() => {
    const reload = (e) => { if (e.type !== 'storage' || e.key === DAILY_KEY) setState(openDaily(readDaily(), ctx)) }
    for (const t of ['atomdip:reload', 'storage']) window.addEventListener(t, reload)
    return () => { for (const t of ['atomdip:reload', 'storage']) window.removeEventListener(t, reload) }
  })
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
  const extra = open ? '' : 'max-lg:hidden'
  return (
    <section aria-label={tr('Reflexión del día')} className="card px-4 py-3">
      <div aria-live="polite">
        <figure key={state.pick.id} className="fade-up">
          <blockquote className={`break-words text-sm leading-relaxed ${open ? '' : 'max-lg:line-clamp-2 max-lg:min-h-[2.875rem]'}`}>{c.text}</blockquote>
          <figcaption className={`mt-1 text-xs muted ${open ? 'break-words' : 'max-lg:truncate'}`}>{c.source}</figcaption>
          {ref && <p className={`mt-1 break-words text-xs muted ${extra}`}>{c.ref}</p>}
          {c.act && <p className={`mt-2 break-words text-xs leading-relaxed ${extra}`}>{c.act}</p>}
          {why && <p className={`mt-2 break-words text-xs muted ${extra}`}>{tr(why)}</p>}
        </figure>
      </div>
      <div className="-mb-1.5 flex flex-wrap items-center gap-x-4 lg:mt-1">
        <button type="button" aria-expanded={open} aria-controls={id} className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} onClick={() => setOpen(!open)}>
          <span className="lg:hidden">{open ? tr('Ver menos') : tr('Ver más')}</span>
          <span className="max-lg:hidden">{tr('Modo: {name}', { name: MODES.find(([k]) => k === state.mode)[1] })}</span>
          <ChevronDown size={14} aria-hidden="true" className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1 ${extra}`} onClick={() => change((s) => nextDaily(s, ctx))}><RefreshCw size={13} aria-hidden="true" />{tr('Ver otra')}</button>
        <button type="button" className={`${linkBtn} min-h-9 ${extra}`} aria-expanded={ref} onClick={() => setRef(!ref)}>{tr('Fuente')}</button>
        <button type="button" className={`${linkBtn} ml-auto inline-flex min-h-9 items-center gap-1`} onClick={() => change((s) => ({ ...s, read: today }))}><Check size={13} aria-hidden="true" />{tr('Marcar como leída')}</button>
      </div>
      <div id={id} hidden={!open} className="mt-2 border-t border-slate-200 pt-3 dark:border-ink-700">
        <div role="radiogroup" aria-label={tr('Modo de conciencia')} className="flex flex-wrap gap-1.5">
          {MODES.map(([k, label]) => (
            <label key={k} className={`${chipCls(state.mode === k)} focus-within:ring-2 focus-within:ring-accent`}>
              <input type="radio" name={`${id}-m`} value={k} checked={state.mode === k} onChange={() => { setRef(false); change((s) => openDaily({ ...s, mode: k }, ctx)) }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              {label}
            </label>
          ))}
        </div>
        <AwarenessPicker className="mt-1" value={triggerToday(state, today)} onChange={(t) => { setRef(false); change((s) => openDaily({ ...s, trigger: t ? { id: t, day: today } : null }, ctx)) }} />
        <div className="flex min-h-9 items-center justify-between gap-3 text-xs"><span className="muted">{tr('Versículos bíblicos')}</span><VersesSwitch /></div>
      </div>
    </section>
  )
}
