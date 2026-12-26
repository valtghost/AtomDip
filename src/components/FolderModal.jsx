import { useRef, useState } from 'react'
import { Clock, FolderPlus, Plus, X } from 'lucide-react'
import { MAX_SUBTASK_NAME, MAX_SUBTASKS, normalizeItems } from '../lib/folders.js'
import { toKey } from '../lib/dates.js'
import { closedError } from '../lib/timeline.js'
import { SHARED_NAME } from '../lib/motion.js'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { DEFAULT_COLOR } from '../lib/habits.js'
import { timeOf } from '../lib/times.js'
import TimeField, { halfTime } from './TimeField.jsx'
import { ColorField, draftFreq, fieldInput, FreqField, readFreq } from './HabitFields.jsx'
import { LIMIT } from '../sleep/alarms.js'
import Modal, { ModalFooter, Switch } from './finance/Modal.jsx'
import { tr, m } from '../lib/i18n.js'
import { trx } from './trx.js'

// Pareja de «Nuevo hábito» (App.jsx): misma altura, relleno, letra e imán; con contorno en vez de fondo, por ser la acción secundaria.
// compact: solo el icono en pantallas estrechas, como él.
export function NewFolderButton({ onClick, compact }) {
  return (
    <button type="button" data-magnet onClick={onClick} aria-label={tr('Nueva carpeta')} title={tr('Nueva carpeta')} className="btn-outline flex shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium">
      <span className="flex items-center gap-1.5"><FolderPlus size={16} strokeWidth={2.25} /><span className={compact ? 'hidden md:inline' : ''}>{tr('Nueva carpeta')}</span></span>
    </button>
  )
}

const HINT = 'max-[374px]:placeholder:text-xs' // para que quepan enteros en móviles de 320 px
// Una por campo, en orden; desde el cuarto se repiten.
const SUBTASK_HINTS = [m('¿Qué pasos pequeños te acercan hoy?'), m('¿Siguiente ficha del dominó?'), m('¿Primer movimiento de hoy?')]

let seq = 0
const row = (item) => ({ key: `r${seq++}`, id: item?.id, name: item?.name || '', time: item?.time || '' })

// Crear o editar una carpeta: nombre, color, días y subtareas. Las que quedan vacías se ignoran.
export default function FolderModal({ folder, alarm = false, onSave, onClose }) {
  const [name, setName] = useState(folder?.name || '')
  const [color, setColor] = useState(folder?.color || DEFAULT_COLOR)
  const [freq, setFreq] = useState(() => draftFreq(folder?.freq || { type: 'weekly' }))
  const [time, setTime] = useState(() => timeOf(folder))
  const [ring, setRing] = useState(alarm)
  const [clocks, setClocks] = useState([]) // subtareas con el campo de hora abierto
  const [rows, setRows] = useState(() => (folder ? folder.items.map(row) : [row(), row(), row()]))
  const [error, setError] = useState('')
  const listRef = useRef(null)
  const change = (fn) => { setError(''); fn() }
  const focusRow = (i) => requestAnimationFrame(() => listRef.current?.querySelectorAll('input:not([type="time"])')[i]?.focus())

  const insert = (at, names = ['']) => {
    const room = MAX_SUBTASKS - rows.length
    if (room <= 0) return setError(tr('Máximo {maxSubtasks} subtareas por carpeta.', { maxSubtasks: MAX_SUBTASKS }))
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
    if (!name.trim()) return setError(tr('Ponle un nombre a la carpeta.'))
    const f = readFreq(freq)
    if (f.error) return setError(f.error)
    const half = halfTime(e.currentTarget)
    if (half) return setError(half)
    const items = normalizeItems(rows)
    if (!items.length) return setError(tr('Agrega al menos una subtarea.'))
    const next = { ...(folder ? { id: folder.id } : { goal: '' }), name: name.trim(), color, freq: f.freq, time, items }
    const closed = closedError(folder, { ...folder, ...next }, toKey(new Date()))
    if (closed) return setError(closed)
    onSave(next, ring === alarm && (time || !alarm) ? undefined : ring)
    onClose()
  }

  const shared = { viewTransitionName: SHARED_NAME }
  return (
    <Modal title={<span style={folder ? undefined : shared}>{folder ? tr('Editar carpeta') : tr('Nueva carpeta')}</span>} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <label className="block space-y-1.5">
        <span className="text-xs muted">{tr('Nombre')}</span>
        <input autoFocus className={`${fieldInput} ${HINT}`} style={folder ? shared : undefined} value={name} onChange={(e) => change(() => setName(e.target.value))} placeholder={tr('¿Qué bloque de progreso armamos hoy?')} maxLength={60} />
      </label>
      <ColorField value={color} onChange={setColor} />
      <FreqField value={freq} onChange={(f) => change(() => setFreq(f))} />

      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className="text-sm">{trx('Hora <1>(opcional)</1>', { 1: (c) => <span className="muted">{c}</span> })}</span>
        <TimeField value={time} label={tr('Hora de la carpeta')} onChange={(v) => change(() => setTime(v))} />
      </div>
      {time && (
        <div className="space-y-1.5">
          <div className="flex min-h-9 items-center justify-between gap-3">
            <span className="text-sm">{tr('Alarma a esa hora')}</span>
            <Switch checked={ring} onChange={setRing} label={tr('Alarma a esa hora')} />
          </div>
          {ring && <p className="text-xs muted">{tr(LIMIT)}</p>}
        </div>
      )}

      <div className="space-y-1.5">
        <span className="text-xs muted">{tr('Subtareas')}</span>
        <ul ref={listRef} className="space-y-2">
          {rows.map((r, i) => {
            const remove = () => change(() => setRows((list) => list.filter((x) => x.key !== r.key)))
            const timed = !!r.time || clocks.includes(r.key)
            return (
              <li key={r.key} className="space-y-1">
                <div className="flex items-center gap-1">
                <input className={`${fieldInput} ${HINT}`} aria-label={tr('Subtarea {i}', { i: i + 1 })} value={r.name} maxLength={MAX_SUBTASK_NAME} placeholder={tr(SUBTASK_HINTS[i % SUBTASK_HINTS.length])}
                  onChange={(e) => change(() => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x))))}
                  onPaste={(e) => onPaste(e, i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && r.name.trim() && !e.nativeEvent.isComposing) { e.preventDefault(); if (rows[i + 1]) focusRow(i + 1); else insert(i + 1) } }} />
                {!timed && <button type="button" className="icon-btn shrink-0" onClick={() => setClocks([...clocks, r.key])} aria-label={tr('Poner hora a la subtarea {i}', { i: i + 1 })} title={tr('Poner hora')}><Clock size={15} /></button>}
                {/* Las guardadas pueden tener marcas: se eliminan manteniendo pulsado, como el resto. */}
                {r.id
                  ? <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={remove} label={tr('Eliminar {name}', { name: r.name })} hint={tr('Mantén pulsado para eliminar')} confirmText={tr('¿Eliminar "{name}"? Al guardar desaparece desde hoy; los días pasados la conservan.', { name: r.name })} />
                  : <button type="button" className="icon-btn shrink-0" onClick={remove} aria-label={tr('Quitar subtarea {i}', { i: i + 1 })}><X size={15} /></button>}
                </div>
                {timed && <TimeField autoFocus={clocks.includes(r.key)} value={r.time} label={tr('Hora de la subtarea {i}', { i: i + 1 })} onBlur={() => setClocks((c) => c.filter((k) => k !== r.key))}
                  onChange={(v) => change(() => setRows((list) => list.map((x) => (x.key === r.key ? { ...x, time: v } : x))))} />}
              </li>
            )
          })}
        </ul>
        <button type="button" onClick={() => insert(rows.length)} className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1.5 text-sm text-accent hover:underline"><Plus size={15} />{tr('Agregar subtarea')}</button>
      </div>

      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}
