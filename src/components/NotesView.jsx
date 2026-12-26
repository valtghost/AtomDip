import { useMemo, useState } from 'react'
import { Pencil, Pin, Plus } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { Segmented, fieldCls } from './finance/Modal.jsx'
import { primaryBtn } from './cloud/status.js'
import { DIARY_AI, NOTES_AI, noteTags, searchNotes, usage } from '../lib/notes.js'
import { fmtShort, fromKey, toKey } from '../lib/dates.js'
import { useDebounced } from '../lib/useDebounced.js'
import { useToday } from '../lib/useToday.js'
import { tr } from '../lib/i18n.js'
import { Journal, NoteModal, Privacy, Space } from './Journal.jsx'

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
                {n.day && <p className="mt-2 text-xs text-accent">{tr('Nota del {day}', { day: fmtShort(fromKey(n.day)) })}</p>}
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
      <Segmented sound="off" label={tr('Notas o diario')} className="sm:max-w-xs" options={[['journal', tr('Diario')], ['notes', tr('Notas')]]} value={view} onChange={setView} />
      <Privacy>{view === 'journal' ? tr(DIARY_AI) : tr(NOTES_AI)}</Privacy>
      {view === 'journal' ? <Journal api={api} today={today} /> : <Notes api={api} />}
    </div>
  )
}
