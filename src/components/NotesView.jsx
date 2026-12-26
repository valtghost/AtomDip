import { useMemo, useState } from 'react'
import { Pencil, Pin, Plus } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, Segmented, Switch, fieldCls } from './finance/Modal.jsx'
import { linkBtn, primaryBtn } from './cloud/status.js'
import { DIARY_AI, MAX_LINE, MAX_NOTE, MAX_NOTE_TAG, MAX_NOTE_TAGS, MAX_NOTE_TITLE, NOTES_AI, noteTags, PRIVACY, QUESTIONS, searchNotes, usage } from '../lib/notes.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useDebounced } from '../lib/useDebounced.js'
import { useToday } from '../lib/useToday.js'
import { tr, locale } from '../lib/i18n.js'
import { trx } from './trx.js'

const longDay = (k) => fromKey(k).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const PAGE = 14

export const Privacy = ({ children }) => <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">{tr(PRIVACY)} {children}</p>
const same = (a, b) => (a?.good || '') === (b?.good || '') && (a?.adjust || '') === (b?.adjust || '')

function Space({ used }) {
  return used > 0.8 ? <p className="text-xs text-warn">{tr('Espacio usado: {pct}%.', { pct: Math.min(100, Math.round(used * 100)) })}</p> : null
}

// Solo se escribe la entrada de hoy. `draft` recuerda para qué día se empezó: si cambia la fecha con texto sin
// guardar, no se pierde ni se guarda en otro día sin que lo pidas.
export function Journal({ api, today, compact = false }) {
  const [draft, setDraft] = useState(null) // { day, good, adjust, base: entrada guardada al empezar }
  const [msg, setMsg] = useState(null) // { ok, text }
  const [shown, setShown] = useState(PAGE)
  const entry = api.notes.journal[today]
  const value = draft || { day: today, good: entry?.good || '', adjust: entry?.adjust || '', base: entry }
  const stale = draft && draft.day !== today
  const other = draft && !stale && !same(entry, draft.base)
  const change = (patch) => { setDraft({ ...value, ...patch }); setMsg(null) }
  const submit = (e) => {
    e.preventDefault()
    const r = api.saveEntry(value.day, { good: value.good, adjust: value.adjust })
    if (!r.ok) return setMsg({ ok: false, text: r.error })
    setDraft(null)
    setMsg({ ok: true, text: value.good.trim() || value.adjust.trim() ? tr('Entrada guardada.') : tr('Entrada de hoy vacía: se quitó.') })
  }
  const past = Object.keys(api.notes.journal).filter((k) => k < today).sort().reverse()
  return (
    <div className="space-y-5">
      <form onSubmit={submit} noValidate className={compact ? 'space-y-3' : 'card space-y-3 px-4 py-4'}>
        {compact ? <h3 className="text-sm font-medium">{tr('Diario de cierre de hoy')}</h3> : <h2 className="section-title">{tr('Hoy')}{' '}<span className="text-sm font-normal muted">· {longDay(today)}</span></h2>}
        {Object.entries(QUESTIONS).map(([f, q]) => (
          <Field key={f} label={q}>
            <input className={fieldCls} value={value[f]} maxLength={Math.max(MAX_LINE, value.base?.[f]?.length || 0)} onChange={(e) => change({ [f]: e.target.value })} />
          </Field>
        ))}
        {stale && <p className="text-xs text-warn" role="alert">{tr('Cambió el día: lo escrito era del {day} y ese día ya es de solo lectura.', { day: longDay(draft.day) })}{' '}<button type="button" className="underline" onClick={() => setDraft({ ...draft, day: today, base: entry })}>{tr('Pasarlo a la entrada de hoy')}</button></p>}
        {other && <p className="whitespace-pre-wrap break-words text-xs text-warn" role="alert">{tr('La entrada de hoy cambió en otra pestaña o dispositivo; guardar la reemplaza. Lo guardado ahora: {x}', { x: [entry?.good, entry?.adjust].filter(Boolean).join(' / ') || tr('(vacía)') })}</p>}
        {msg && <p className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <button type="submit" className={primaryBtn}>{tr('Guardar entrada')}</button>
        <Space used={usage(api.notes).journal} />
      </form>
      {!compact && <div className="space-y-3">
        <h2 className="section-title">{trx('Días anteriores <1>· solo lectura</1>', { 1: (c) => <span className="text-sm font-normal muted">{c}</span> })}</h2>
        {past.length ? (
          <ul className="rows">
            {past.slice(0, shown).map((k) => {
              const e = api.notes.journal[k]
              return (
                <li key={k} className="px-4 py-3">
                  <p className="text-xs muted">{longDay(k)}</p>
                  {Object.entries(QUESTIONS).map(([f, q]) => e[f] && <p key={f} className="mt-1 break-words text-sm"><span className="text-xs muted">{q}</span> {e[f]}</p>)}
                </li>
              )
            })}
          </ul>
        ) : <div className="empty">{tr('Aquí quedarán tus entradas de otros días.')}</div>}
        {past.length > shown && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setShown(shown + PAGE)}>{tr('Ver más')}</button>}
      </div>}
    </div>
  )
}

const splitTags = (s) => s.split(',').map((t) => t.trim()).filter(Boolean)

export function NoteModal({ note, onSave, onClose }) {
  const [title, setTitle] = useState(note?.title || '')
  const [body, setBody] = useState(note?.body || '')
  const [tags, setTags] = useState((note?.tags || []).join(', '))
  const [pinned, setPinned] = useState(!!note?.pinned)
  const [error, setError] = useState('')
  const dirty = tags !== (note?.tags || []).join(', ') || title !== (note?.title || '') || body !== (note?.body || '') || pinned !== !!note?.pinned
  // Escape o un toque fuera no tiran lo escrito sin preguntar.
  const close = () => { if (!dirty || window.confirm(tr('¿Descartar los cambios de esta nota?'))) onClose() }
  const submit = (e) => {
    e.preventDefault()
    const r = onSave({ ...(note ? { id: note.id } : {}), title, body, pinned, tags: splitTags(tags) })
    if (!r.ok) return setError(r.error)
    onClose()
  }
  const edit = (fn) => (e) => { fn(e.target.value); setError('') }
  return (
    <Modal title={note ? tr('Editar nota') : tr('Nueva nota')} onClose={close} onSubmit={submit} footer={<ModalFooter onClose={close} />}>
      <Field label={tr('Título')}>
        <input autoFocus className={fieldCls} value={title} maxLength={MAX_NOTE_TITLE} onChange={edit(setTitle)} />
      </Field>
      <Field label={tr('Texto')}>
        <textarea className={`${fieldCls} min-h-48`} value={body} maxLength={Math.max(MAX_NOTE, note?.body.length || 0)} onChange={edit(setBody)} />
      </Field>
      <Field label={tr('Etiquetas')} hint={tr('Hasta {maxNoteTags}, separadas por comas; {maxNoteTag} caracteres cada una.', { maxNoteTags: MAX_NOTE_TAGS, maxNoteTag: MAX_NOTE_TAG })}>
        <input className={fieldCls} value={tags} placeholder={tr('Ej. trabajo, ideas')} autoCapitalize="off" onChange={edit(setTags)} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{tr('Fijar arriba')}</span>
        <Switch checked={pinned} onChange={setPinned} label={tr('Fijar arriba')} />
      </div>
      <Privacy>{tr(NOTES_AI)}</Privacy>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}

function Notes({ api }) {
  const [editing, setEditing] = useState(null) // null | { note? }
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState('')
  const tags = noteTags(api.notes)
  const tag = tags.some((t) => t.name === picked) ? picked : '' // si la etiqueta elegida desaparece, se quita el filtro
  const search = useDebounced(query)
  const list = useMemo(() => searchNotes(api.notes, { query: search, tag }), [api.notes, search, tag])
  const remove = (id) => { const r = api.deleteNote(id); setError(r.ok ? '' : r.error) }
  return (
    <div className="space-y-3">
      <button type="button" className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={() => setEditing({})}><Plus size={16} aria-hidden="true" />{tr('Nueva nota')}</button>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <Space used={usage(api.notes).notes} />
      {api.notes.notes.length > 0 && (
        <div className="space-y-2">
          <input type="search" className={`${fieldCls} sm:max-w-xs`} value={query} placeholder={tr('Buscar en tus notas')} aria-label={tr('Buscar en tus notas')} onChange={(e) => setQuery(e.target.value)} />
          {tags.length > 0 && (
            <div role="group" aria-label={tr('Filtrar por etiqueta')} className="flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <button key={t.name} type="button" aria-pressed={tag === t.name} onClick={() => setPicked(tag === t.name ? '' : t.name)}
                  className={`min-h-9 max-w-full truncate rounded-full border px-3 text-xs ${tag === t.name ? 'border-accent text-accent' : 'border-slate-300 muted dark:border-ink-600'}`}>#{t.name} · {t.count}</button>
              ))}
            </div>
          )}
          <p className="sr-only" role="status">{query || tag ? tr('{length} nota(s) encontradas', { length: list.length }) : ''}</p>
        </div>
      )}
      {list.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((n) => {
            const name = n.title || tr('Sin título')
            return (
              <li key={n.id} className="card min-w-0 px-4 py-3">
                <div className="flex items-start gap-1">
                  <h3 className="min-w-0 flex-1 break-words pt-2 text-sm font-medium">{n.pinned && <Pin size={13} className="mr-1 inline muted" aria-label={tr('Fijada')} />}{name}</h3>
                  <button type="button" className="icon-btn shrink-0" onClick={() => setEditing({ note: n })} aria-label={tr('Editar {name}', { name })}><Pencil size={15} /></button>
                  <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={() => remove(n.id)} label={tr('Eliminar {name}', { name })} confirmText={tr('¿Eliminar la nota "{name}"?', { name })} />
                </div>
                {n.body && <p className="line-clamp-6 whitespace-pre-wrap break-words text-sm muted">{n.body}</p>}
                {n.tags?.length > 0 && <p className="mt-2 break-words text-xs text-accent">{n.tags.map((t) => `#${t}`).join(' ')}</p>}
              </li>
            )
          })}
        </ul>
      ) : <div className="empty">{api.notes.notes.length ? tr('Ninguna nota coincide con la búsqueda.') : tr('Todavía no tienes notas.')}</div>}
      {editing && <NoteModal note={editing.note} onSave={api.saveNote} onClose={() => setEditing(null)} />}
    </div>
  )
}

// api: useNotes. Las notas nunca se pasan a Dipas; del diario, solo recentDiary (App).
export default function NotesView({ api }) {
  const today = toKey(useToday())
  const [view, setView] = useState('journal')
  return (
    <div className="space-y-4">
      <Segmented sound="nav" label={tr('Notas o diario')} className="sm:max-w-xs" options={[['journal', tr('Diario')], ['notes', tr('Notas')]]} value={view} onChange={setView} />
      <Privacy>{view === 'journal' ? tr(DIARY_AI) : tr(NOTES_AI)}</Privacy>
      {view === 'journal' ? <Journal api={api} today={today} /> : <Notes api={api} />}
    </div>
  )
}
