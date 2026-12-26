import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, ChevronLeft, Minus, NotebookPen, Plus, X } from 'lucide-react'
import Grip from './Grip.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { Privacy, Space } from '../Journal.jsx'
import { fieldCls } from '../finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import { fmtShort, fromKey, toKey } from '../../lib/dates.js'
import { useDragging } from '../../lib/drag.js'
import { MAX_NOTE, MAX_NOTE_TITLE, NOTES_AI, searchNotes, usage } from '../../lib/notes.js'
import { clash, dayOf, discard, edit, isNew, newKey, padStore, toSave, valueOf, wasAsked } from '../../lib/notepad.js'
import { noteText } from '../../lib/schedule.js'
import { useDebounced } from '../../lib/useDebounced.js'
import { useToday } from '../../lib/useToday.js'
import { tr } from '../../lib/i18n.js'

const PAGE = 30

// Con el teclado del móvil abierto, el bloc se apoya sobre él en vez de quedar debajo. Solo al aparecer o cambiar el teclado, no en cada pulsación.
function useKeyboard(ref) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    let frame = 0
    const place = () => {
      frame = 0
      const el = ref.current
      if (!el) return
      const covered = document.documentElement.clientHeight - vv.height - vv.offsetTop
      const up = covered > 120 && vv.scale < 1.05 && el.contains(document.activeElement)
      el.style.bottom = up ? `${Math.round(covered) + 8}px` : ''
      el.style.maxHeight = up ? `${Math.round(vv.height) - 16}px` : ''
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(place) }
    vv.addEventListener('resize', ask)
    vv.addEventListener('scroll', ask)
    return () => { cancelAnimationFrame(frame); vv.removeEventListener('resize', ask); vv.removeEventListener('scroll', ask) }
  }, [ref])
}

function Editor({ pad, api, plan, today, onSaved, onLost }) {
  const key = pad.view
  const notes = api.notes.notes
  const { title, body } = valueOf(pad, notes, key)
  const [error, setError] = useState('')
  const area = useRef(null)
  const change = (patch) => { setError(''); onLost(!padStore.set(edit(pad, notes, key, patch))) }
  const save = () => {
    const r = api.saveNote(toSave(pad, notes, key, today))
    if (!r.ok) return setError(r.error)
    padStore.set({ ...discard(padStore.get(), key), view: '' })
    onSaved()
  }
  const leave = () => padStore.set({ ...discard(pad, key), view: '' })
  // Lo seleccionado en el texto; si no hay nada, la nota (su primera línea).
  const picked = () => { const a = area.current; return (a && a.value.slice(a.selectionStart, a.selectionEnd).trim()) || noteText({ title, body }) }
  const trouble = clash(pad, notes, key)
  const day = dayOf(key) || notes.find((n) => n.id === key)?.day
  const draft = pad.drafts[key]
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save() }} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3">
        {day && <p className="text-xs muted">{isNew(key) && day < today ? tr('El {day} ya cerró: la nota se guardará sin día.', { day: fmtShort(fromKey(day)) }) : tr('Nota del {day}', { day: fmtShort(fromKey(day)) })}</p>}
        <input className={`${fieldCls} max-sm:text-base`} value={title} maxLength={MAX_NOTE_TITLE} placeholder={tr('Título')} aria-label={tr('Título')} onChange={(e) => change({ title: e.target.value })} />
        <textarea ref={area} className={`${fieldCls} min-h-36 resize-none max-sm:text-base`} rows={7} value={body} maxLength={Math.max(MAX_NOTE, body.length)} placeholder={tr('Escribe aquí')} aria-label={tr('Texto')} onChange={(e) => change({ body: e.target.value })} />
        {trouble && <p role="alert" className="text-xs text-warn">{trouble === 'gone' ? tr('Esta nota se eliminó en otra pestaña o dispositivo. Si guardas, se crea de nuevo con lo que escribiste.') : tr('Esta nota cambió en otra pestaña o dispositivo. Al guardar, lo tuyo queda como nota aparte: no se pierde ninguna versión.')}</p>}
        <Privacy>{tr(NOTES_AI)} {tr('Si programas una, su nombre pasa al Calendario.')}</Privacy>
      </div>
      <div className="space-y-2 border-t border-slate-200 px-2 py-2 dark:border-ink-700">
        {error && <p role="alert" className="px-1 text-xs text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-1">
          <Grip plan={plan} text={picked} />
          <button type="button" className={`${linkBtn} mr-auto min-h-9`} onClick={() => plan.ask({ text: picked(), ...(day && day >= today ? { date: day } : {}) })}>{tr('Programar a las…')}</button>
          {draft && <button type="button" className={`${plainBtn} !px-2.5`} onClick={leave}>{tr('Descartar')}</button>}
          <button type="submit" disabled={!draft} className={`${primaryBtn} !px-3`}>{tr('Guardar')}</button>
        </div>
        <p className="px-1 text-xs muted" role="status">{draft ? tr('Borrador guardado en este navegador.') : ''}</p>
      </div>
    </form>
  )
}

function List({ pad, api, plan, today, onAll, saved, onOpen }) {
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [error, setError] = useState('')
  const search = useDebounced(query)
  const list = useMemo(() => searchNotes(api.notes, { query: search }), [api.notes, search])
  const loose = Object.keys(pad.drafts).filter((k) => isNew(k) || !api.notes.notes.some((n) => n.id === k)) // borradores que aún no son una nota
  const remove = (id) => { const r = api.deleteNote(id); setError(r.ok ? '' : r.error) }
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
      <button type="button" className={`${primaryBtn} inline-flex w-full items-center justify-center gap-1.5`} onClick={() => onOpen(newKey())}><Plus size={16} aria-hidden="true" />{tr('Nueva nota')}</button>
      <p role="status" className="text-xs text-ok empty:hidden">{saved ? tr('Nota guardada.') : ''}</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Space used={usage(api.notes).notes} />
      {loose.length > 0 && (
        <ul className="rows" aria-label={tr('Borradores sin guardar')}>
          {loose.map((k) => (
            <li key={k}><button type="button" className="min-h-11 w-full rounded-2xl px-3 py-1.5 text-left" onClick={() => onOpen(k)}>
              <span className="block truncate text-sm font-medium">{noteText(pad.drafts[k]).trim().split('\n')[0] || tr('Sin título')}</span>
              <span className="text-xs text-warn">{tr('Sin guardar')}{dayOf(k) && ` · ${fmtShort(fromKey(dayOf(k)))}`}</span>
            </button></li>
          ))}
        </ul>
      )}
      {api.notes.notes.length > 5 && <input type="search" className={`${fieldCls} max-sm:text-base`} value={query} placeholder={tr('Buscar en tus notas')} aria-label={tr('Buscar en tus notas')} onChange={(e) => { setQuery(e.target.value); setShown(PAGE) }} />}
      {list.length > 0 ? (
        <ul className="rows">
          {list.slice(0, shown).map((n) => {
            const name = n.title || tr('Sin título')
            return (
              <li key={n.id} className="flex items-center py-0.5 pr-1">
                <Grip plan={plan} text={() => noteText(n)} />
                <button type="button" className="min-h-11 min-w-0 flex-1 rounded-lg py-1 text-left" onClick={() => onOpen(n.id)}>
                  <span className="block truncate text-sm font-medium">{n.title || n.body.trim().split('\n')[0]}</span>
                  {n.title && n.body && <span className="block truncate text-xs muted">{n.body}</span>}
                  {(n.day || pad.drafts[n.id]) && <span className="block text-xs text-accent">{n.day && fmtShort(fromKey(n.day))}{pad.drafts[n.id] && <span className="text-warn">{n.day && ' · '}{tr('Sin guardar')}</span>}</span>}
                </button>
                <button type="button" className="icon-btn shrink-0" onClick={() => plan.ask({ text: noteText(n), ...(n.day >= today ? { date: n.day } : {}) })} aria-label={tr('Programar «{name}» a una hora', { name })} title={tr('Programar a las…')}><CalendarClock size={16} /></button>
                <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={() => remove(n.id)} label={tr('Eliminar {name}', { name })} confirmText={tr('¿Eliminar la nota "{name}"?', { name })} />
              </li>
            )
          })}
        </ul>
      ) : <p className="py-2 text-center text-sm muted">{api.notes.notes.length ? tr('Ninguna nota coincide con la búsqueda.') : tr('Todavía no tienes notas.')}</p>}
      <div className="flex flex-wrap gap-x-4">
        {list.length > shown && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setShown(shown + PAGE)}>{tr('Ver más')}</button>}
        <button type="button" className={`${linkBtn} min-h-9`} onClick={onAll}>{tr('Ver diario y notas')}</button>
      </div>
    </div>
  )
}

// Bloc de notas flotante: abajo a la izquierda (Dipas está a la derecha); en el teléfono, sobre la esfera de Dipas y la barra inferior, que siguen a mano. No es un modal: la app sigue
// usándose detrás y cambia de pestaña sin cerrarlo. Se cierra solo con su botón. Queda bajo Dipas (z-45), los avisos y los modales.
// folded: se pliega a una pestaña aunque esté desplegado (con Dipas abierto y poco ancho). api: useNotes · plan: usePlan más toCalendar
export default function NotePad({ api, plan, onAll, folded = false }) {
  const pad = padStore.use()
  const today = toKey(useToday())
  const dragging = useDragging()
  const box = useRef(null)
  const [saved, setSaved] = useState(false)
  const [lost, setLost] = useState(false) // el navegador no dejó guardar el borrador
  useKeyboard(box)
  useEffect(() => { if (wasAsked()) box.current?.focus({ preventScroll: true }) }, [])
  const open = (view) => { setSaved(false); padStore.set({ view }) }
  const close = () => {
    padStore.set({ open: false })
    requestAnimationFrame(() => document.querySelector('[data-notes-button]')?.focus({ preventScroll: true }))
  }
  // Al arrastrar, por debajo de lg se aparta para dejar ver el día. Sigue montado: el gesto nació en él.
  const away = dragging ? 'max-lg:pointer-events-none max-lg:translate-y-4 max-lg:opacity-0' : ''
  const shape = `fixed z-[44] sm:bottom-6 sm:left-6 border border-slate-200 bg-white shadow-2xl transition dark:border-ink-600 dark:bg-ink-900 ${away}`
  const shut = <button type="button" className="icon-btn shrink-0" onClick={close} aria-label={tr('Cerrar el bloc de notas')} title={tr('Cerrar')}><X size={17} /></button>
  if (pad.min || folded) return (
    <aside ref={box} tabIndex={-1} aria-label={tr('Bloc de notas')} data-sound="off" className={`${shape} bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 flex h-11 items-center rounded-full pl-1 pr-1 focus:outline-none`}>
      <button type="button" disabled={folded && !pad.min} aria-expanded={false} onClick={() => padStore.set({ min: false })} className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium"><NotebookPen size={16} aria-hidden="true" className="text-accent" />{tr('Notas')}{Object.keys(pad.drafts).length > 0 && <><span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn" /><span className="sr-only">{tr('Sin guardar')}</span></>}</button>
      {shut}
    </aside>
  )
  return (
    <aside ref={box} tabIndex={-1} aria-label={tr('Bloc de notas')} className={`${shape} inset-x-2 bottom-[calc(8rem+env(safe-area-inset-bottom))] flex h-[min(26rem,62dvh)] min-h-[13rem] flex-col overflow-hidden rounded-2xl focus:outline-none sm:right-auto sm:h-[min(30rem,calc(100dvh-3rem))] sm:w-[21rem]`}>
      <header className="flex items-center gap-1 border-b border-slate-200 px-2 py-1.5 dark:border-ink-700">
        {pad.view ? <button type="button" className="icon-btn" onClick={() => open('')} aria-label={tr('Volver a la lista de notas')}><ChevronLeft size={18} /></button> : <span className="grid h-9 w-9 place-items-center text-accent"><NotebookPen size={17} aria-hidden="true" /></span>}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{!pad.view ? tr('Notas') : isNew(pad.view) ? tr('Nueva nota') : tr('Editar nota')}</h2>
        <button type="button" className="icon-btn" onClick={() => padStore.set({ min: true })} aria-label={tr('Plegar el bloc de notas')} title={tr('Plegar')}><Minus size={17} /></button>
        {shut}
      </header>
      {lost && <p role="alert" className="border-b border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">{tr('Este navegador no pudo guardar el borrador. Pulsa Guardar antes de cerrar la página.')}</p>}
      {pad.view ? <Editor key={pad.view} pad={pad} api={api} plan={plan} today={today} onSaved={() => setSaved(true)} onLost={setLost} />
        : <List pad={pad} api={api} plan={plan} today={today} onAll={onAll} saved={saved} onOpen={open} />}
    </aside>
  )
}
