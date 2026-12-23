import { useRef, useState } from 'react'
import { FolderPlus, Plus, X } from 'lucide-react'
import { MAX_SUBTASK_NAME, MAX_SUBTASKS, normalizeItems } from '../lib/folders.js'
import { toKey } from '../lib/dates.js'
import { closedError } from '../lib/timeline.js'
import { SHARED_NAME } from '../lib/motion.js'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { ColorField, draftFreq, fieldInput, FreqField, readFreq } from './HabitFields.jsx'
import Modal, { ModalFooter } from './finance/Modal.jsx'

export function NewFolderButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:border-emerald-500/60 dark:border-ink-600">
      <FolderPlus size={16} className="text-emerald-500" />Nueva carpeta
    </button>
  )
}

const HINT = 'max-[374px]:placeholder:text-xs' // para que quepan enteros en móviles de 320 px
// Una por campo, en orden; desde el cuarto se repiten.
const SUBTASK_HINTS = ['¿Qué pasos pequeños te acercan hoy?', '¿Siguiente ficha del dominó?', '¿Primer movimiento de hoy?']

let seq = 0
const row = (item) => ({ key: `r${seq++}`, id: item?.id, name: item?.name || '' })

// Crear o editar una carpeta: nombre, color, días y subtareas. Las que quedan vacías se ignoran.
export default function FolderModal({ folder, onSave, onClose }) {
  const [name, setName] = useState(folder?.name || '')
  const [color, setColor] = useState(folder?.color || 'sky')
  const [freq, setFreq] = useState(() => draftFreq(folder?.freq || { type: 'weekly' }))
  const [rows, setRows] = useState(() => (folder ? folder.items.map(row) : [row(), row(), row()]))
  const [error, setError] = useState('')
  const listRef = useRef(null)
  const change = (fn) => { setError(''); fn() }
  const focusRow = (i) => requestAnimationFrame(() => listRef.current?.querySelectorAll('input')[i]?.focus())

  const insert = (at, names = ['']) => {
    const room = MAX_SUBTASKS - rows.length
    if (room <= 0) return setError(`Máximo ${MAX_SUBTASKS} subtareas por carpeta.`)
    const add = names.slice(0, room).map((n) => row({ name: n.slice(0, MAX_SUBTASK_NAME) }))
    change(() => setRows([...rows.slice(0, at), ...add, ...rows.slice(at)]))
    focusRow(at + add.length - 1)
  }
  // Pegar una lista: una subtarea por línea.
  const onPaste = (e, i) => {
    const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').trim()).filter(Boolean)
    if (lines.length < 2) return
    e.preventDefault()
    insert(i + 1, lines)
  }

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Ponle un nombre a la carpeta.')
    const f = readFreq(freq)
    if (f.error) return setError(f.error)
    const items = normalizeItems(rows)
    if (!items.length) return setError('Agrega al menos una subtarea.')
    const next = { ...(folder ? { id: folder.id } : { goal: '' }), name: name.trim(), color, freq: f.freq, items }
    const closed = closedError(folder, { ...folder, ...next }, toKey(new Date()))
    if (closed) return setError(closed)
    onSave(next)
    onClose()
  }

  const shared = { viewTransitionName: SHARED_NAME }
  return (
    <Modal title={<span style={folder ? undefined : shared}>{folder ? 'Editar carpeta' : 'Nueva carpeta'}</span>} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <label className="block space-y-1.5">
        <span className="text-xs muted">Nombre</span>
        <input autoFocus className={`${fieldInput} ${HINT}`} style={folder ? shared : undefined} value={name} onChange={(e) => change(() => setName(e.target.value))} placeholder="¿Qué bloque de progreso armamos hoy?" maxLength={60} />
      </label>
      <ColorField value={color} onChange={setColor} />
      <FreqField value={freq} onChange={(f) => change(() => setFreq(f))} />

      <div className="space-y-1.5">
        <span className="text-xs muted">Subtareas</span>
        <ul ref={listRef} className="space-y-2">
          {rows.map((r, i) => {
            const remove = () => change(() => setRows((list) => list.filter((x) => x.key !== r.key)))
            return (
              <li key={r.key} className="flex items-center gap-1">
                <input className={`${fieldInput} ${HINT}`} aria-label={`Subtarea ${i + 1}`} value={r.name} maxLength={MAX_SUBTASK_NAME} placeholder={SUBTASK_HINTS[i % SUBTASK_HINTS.length]}
                  onChange={(e) => change(() => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x))))}
                  onPaste={(e) => onPaste(e, i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && r.name.trim() && !e.nativeEvent.isComposing) { e.preventDefault(); if (rows[i + 1]) focusRow(i + 1); else insert(i + 1) } }} />
                {/* Las guardadas pueden tener marcas: se eliminan manteniendo pulsado, como el resto. */}
                {r.id
                  ? <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-rose-500" onConfirm={remove} label={`Eliminar ${r.name}`} hint="Mantén pulsado para eliminar" confirmText={`¿Eliminar "${r.name}"? Al guardar desaparece desde hoy; los días pasados la conservan.`} />
                  : <button type="button" className="icon-btn shrink-0" onClick={remove} aria-label={`Quitar subtarea ${i + 1}`}><X size={15} /></button>}
              </li>
            )
          })}
        </ul>
        <button type="button" onClick={() => insert(rows.length)} className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-sm text-emerald-600 hover:underline dark:text-emerald-400"><Plus size={15} />Agregar subtarea</button>
      </div>

      {error && <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
    </Modal>
  )
}
