import { useState } from 'react'
import { Pencil, Pin, Plus } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, Segmented, Switch, fieldCls } from './finance/Modal.jsx'
import { linkBtn, primaryBtn } from './cloud/status.js'
import { MAX_ENTRY, MAX_NOTE, MAX_NOTE_TITLE, PRIVACY, sortedNotes, usage } from '../lib/notes.js'
import { fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

const MOODS = [[1, 'Muy mal'], [2, 'Mal'], [3, 'Regular'], [4, 'Bien'], [5, 'Muy bien']]
const moodText = (m) => MOODS.find(([n]) => n === m)?.[1]
const longDay = (k) => fromKey(k).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const PAGE = 14

const Privacy = () => <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">{PRIVACY}</p>

function Space({ used }) {
  return used > 0.8 ? <p className="text-xs text-warn">Espacio usado: {Math.min(100, Math.round(used * 100))}%.</p> : null
}

// Solo se escribe la entrada de hoy. `draft` recuerda para qué día se empezó: si cambia la fecha con texto sin
// guardar, no se pierde ni se guarda en otro día sin que lo pidas.
function Journal({ api, today }) {
  const [draft, setDraft] = useState(null) // { day, text, mood, base }
  const [msg, setMsg] = useState(null) // { ok, text }
  const [shown, setShown] = useState(PAGE)
  const entry = api.notes.journal[today]
  const value = draft || { day: today, text: entry?.text || '', mood: entry?.mood, base: entry?.text || '' }
  const stale = draft && draft.day !== today
  const other = draft && !stale && (entry?.text || '') !== draft.base
  const change = (patch) => { setDraft({ ...value, ...patch }); setMsg(null) }
  const submit = (e) => {
    e.preventDefault()
    const r = api.saveEntry(value.day, { text: value.text, mood: value.mood })
    if (!r.ok) return setMsg({ ok: false, text: r.error })
    setDraft(null)
    setMsg({ ok: true, text: value.text.trim() ? 'Entrada guardada.' : 'Entrada de hoy vacía: se quitó.' })
  }
  const past = Object.keys(api.notes.journal).filter((k) => k < today).sort().reverse()
  return (
    <div className="space-y-5">
      <form onSubmit={submit} noValidate className="card space-y-3 px-4 py-4">
        <h2 className="section-title">Hoy <span className="text-sm font-normal muted">· {longDay(today)}</span></h2>
        <fieldset>
          <legend className="mb-1.5 text-xs muted">Cómo te fue (opcional)</legend>
          <div className="flex flex-wrap gap-1.5">
            {MOODS.map(([n, label]) => (
              <button key={n} type="button" aria-pressed={value.mood === n} onClick={() => change({ mood: value.mood === n ? undefined : n })}
                className={`min-h-9 rounded-full border px-3 text-xs ${value.mood === n ? 'border-accent/70 bg-accent/10 font-medium' : 'border-slate-300 muted dark:border-ink-600'}`}>{label}</button>
            ))}
          </div>
        </fieldset>
        <textarea className={`${fieldCls} min-h-32`} value={value.text} maxLength={Math.max(MAX_ENTRY, value.base.length)} aria-label="Entrada de hoy" placeholder="Unas líneas sobre hoy" onChange={(e) => change({ text: e.target.value })} />
        {stale && <p className="text-xs text-warn" role="alert">Cambió el día: lo escrito era del {longDay(draft.day)} y ese día ya es de solo lectura. <button type="button" className="underline" onClick={() => setDraft({ ...draft, day: today, base: entry?.text || '' })}>Pasarlo a la entrada de hoy</button></p>}
        {other && <p className="whitespace-pre-wrap break-words text-xs text-warn" role="alert">La entrada de hoy cambió en otra pestaña o dispositivo; guardar la reemplaza. Lo guardado ahora: {entry?.text || '(vacía)'}</p>}
        {msg && <p className={`text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <button type="submit" className={primaryBtn}>Guardar entrada</button>
        <Space used={usage(api.notes).journal} />
      </form>
      <div className="space-y-3">
        <h2 className="section-title">Días anteriores <span className="text-sm font-normal muted">· solo lectura</span></h2>
        {past.length ? (
          <ul className="rows">
            {past.slice(0, shown).map((k) => {
              const e = api.notes.journal[k]
              return (
                <li key={k} className="px-4 py-3">
                  <p className="text-xs muted">{longDay(k)}{e.mood && ` · ${moodText(e.mood)}`}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{e.text}</p>
                </li>
              )
            })}
          </ul>
        ) : <div className="empty">Aquí quedarán tus entradas de otros días.</div>}
        {past.length > shown && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setShown(shown + PAGE)}>Ver más</button>}
      </div>
    </div>
  )
}

function NoteModal({ note, onSave, onClose }) {
  const [title, setTitle] = useState(note?.title || '')
  const [body, setBody] = useState(note?.body || '')
  const [pinned, setPinned] = useState(!!note?.pinned)
  const [error, setError] = useState('')
  const dirty = title !== (note?.title || '') || body !== (note?.body || '') || pinned !== !!note?.pinned
  // Escape o un toque fuera no tiran lo escrito sin preguntar.
  const close = () => { if (!dirty || window.confirm('¿Descartar los cambios de esta nota?')) onClose() }
  const submit = (e) => {
    e.preventDefault()
    const r = onSave({ ...(note ? { id: note.id } : {}), title, body, pinned })
    if (!r.ok) return setError(r.error)
    onClose()
  }
  const edit = (fn) => (e) => { fn(e.target.value); setError('') }
  return (
    <Modal title={note ? 'Editar nota' : 'Nueva nota'} onClose={close} onSubmit={submit} footer={<ModalFooter onClose={close} />}>
      <Field label="Título">
        <input autoFocus className={fieldCls} value={title} maxLength={MAX_NOTE_TITLE} onChange={edit(setTitle)} />
      </Field>
      <Field label="Texto">
        <textarea className={`${fieldCls} min-h-48`} value={body} maxLength={Math.max(MAX_NOTE, note?.body.length || 0)} onChange={edit(setBody)} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">Fijar arriba</span>
        <Switch checked={pinned} onChange={setPinned} label="Fijar arriba" />
      </div>
      <Privacy />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}

function Notes({ api }) {
  const [editing, setEditing] = useState(null) // null | { note? }
  const [error, setError] = useState('')
  const list = sortedNotes(api.notes)
  const remove = (id) => { const r = api.deleteNote(id); setError(r.ok ? '' : r.error) }
  return (
    <div className="space-y-3">
      <button type="button" className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={() => setEditing({})}><Plus size={16} aria-hidden="true" />Nueva nota</button>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <Space used={usage(api.notes).notes} />
      {list.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((n) => {
            const name = n.title || 'Sin título'
            return (
              <li key={n.id} className="card min-w-0 px-4 py-3">
                <div className="flex items-start gap-1">
                  <h3 className="min-w-0 flex-1 break-words pt-2 text-sm font-medium">{n.pinned && <Pin size={13} className="mr-1 inline muted" aria-label="Fijada" />}{name}</h3>
                  <button type="button" className="icon-btn shrink-0" onClick={() => setEditing({ note: n })} aria-label={`Editar ${name}`}><Pencil size={15} /></button>
                  <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={() => remove(n.id)} label={`Eliminar ${name}`} confirmText={`¿Eliminar la nota "${name}"?`} />
                </div>
                {n.body && <p className="line-clamp-6 whitespace-pre-wrap break-words text-sm muted">{n.body}</p>}
              </li>
            )
          })}
        </ul>
      ) : <div className="empty">Todavía no tienes notas.</div>}
      {editing && <NoteModal note={editing.note} onSave={api.saveNote} onClose={() => setEditing(null)} />}
    </div>
  )
}

// api: useNotes. Nunca se pasan a Dipas.
export default function NotesView({ api }) {
  const today = toKey(useToday())
  const [view, setView] = useState('journal')
  return (
    <div className="space-y-4">
      <Segmented label="Notas o diario" className="sm:max-w-xs" options={[['journal', 'Diario'], ['notes', 'Notas']]} value={view} onChange={setView} />
      <Privacy />
      {view === 'journal' ? <Journal api={api} today={today} /> : <Notes api={api} />}
    </div>
  )
}
