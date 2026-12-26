// Diario de hoy y formulario de una nota: los usan Hoy y Hábitos › Notas (NotesView.jsx).
import { useState } from 'react'
import Modal, { Field, ModalFooter, Switch, fieldCls } from './finance/Modal.jsx'
import { linkBtn, primaryBtn } from './cloud/status.js'
import { MAX_LINE, MAX_NOTE, MAX_NOTE_TAG, MAX_NOTE_TAGS, MAX_NOTE_TITLE, NOTES_AI, PRIVACY, QUESTIONS, usage } from '../lib/notes.js'
import { fromKey } from '../lib/dates.js'
import { fmtDate, tr } from '../lib/i18n.js'
import { trx } from './trx.js'

export const longDay = (k) => fmtDate(fromKey(k), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const PAGE = 14

export const Privacy = ({ children }) => <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">{tr(PRIVACY)} {children}</p>
const same = (a, b) => (a?.good || '') === (b?.good || '') && (a?.adjust || '') === (b?.adjust || '')

export function Space({ used }) {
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
