import { useEffect, useRef, useState } from 'react'
import { ListChecks, Trash2 } from 'lucide-react'
import HabitList from './HabitList.jsx'
import Modal from './finance/Modal.jsx'
import { dangerBtn, linkBtn, plainBtn } from './cloud/status.js'
import { NO_HABITS } from '../lib/habits.js'
import { allSelected, deletionSummary, prune, toggleAll, toggleId } from '../lib/selection.js'
import { shatter } from '../lib/shatter.js'
import { tr, trn } from '../lib/i18n.js'
import { trx } from './trx.js'

// Lista de Hábitos con selección múltiple. Se entra con «Seleccionar» o manteniendo pulsada una fila (no la papelera, que tiene su propio
// gesto); con la selección abierta, las filas son casillas y no hay lápiz ni papelera. `onSelecting` avisa para esconder lo que taparía
// la barra. Eliminar usa la misma vía que uno solo: cuenta desde hoy y los días pasados se conservan.
export default function HabitManager({ habits, alarms, goals, today, onEdit, onDelete, onDeleteMany, onSelecting }) {
  const [picked, setPicked] = useState(null) // null = sin selección abierta | Set de ids
  const [asking, setAsking] = useState(false)
  const [done, setDone] = useState('')
  const opener = useRef(null)
  const box = useRef(null)
  const selecting = picked !== null
  const selected = selecting ? prune(picked, habits) : null
  const count = selected?.size || 0

  const open = (id) => { setDone(''); setPicked(new Set(id ? [id] : [])) }
  const close = () => { setPicked(null); setAsking(false) }
  // Al salir, el foco vuelve a «Seleccionar».
  const was = useRef(false)
  useEffect(() => { if (was.current && !selecting) opener.current?.focus({ preventScroll: true }); was.current = selecting }, [selecting])

  useEffect(() => { onSelecting?.(selecting); return () => onSelecting?.(false) }, [selecting, onSelecting])
  useEffect(() => { if (selecting && !habits.length) setPicked(null) }, [selecting, habits.length])
  // Escape cierra una sola cosa: en captura, antes que los demás, y solo si no hay un modal o un menú abierto encima.
  useEffect(() => {
    if (!selecting) return
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[data-overlay], [data-menu]')) return
      e.stopImmediatePropagation()
      close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selecting])

  const what = asking ? deletionSummary(selected, habits, goals, today) : null
  const confirm = () => {
    const ids = what.list.map((h) => h.id)
    shatter([...box.current.querySelectorAll('input:checked')].map((x) => x.closest('li')), () => onDeleteMany(ids))
    setDone(ids.length === 1 ? tr('Se eliminó 1 elemento.') : tr('Se eliminaron {length} elementos.', { length: ids.length }))
    close()
  }
  return (
    <>
      {habits.length > 0 && (
        <div className="flex min-h-9 items-center justify-between gap-3">
          <p className="text-sm muted" role="status">{selecting ? tr('Toca los que quieras eliminar.') : done}</p>
          {!selecting && <button ref={opener} type="button" onClick={() => open()} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm text-accent hover:bg-accent/10"><ListChecks size={16} aria-hidden="true" />{tr('Seleccionar')}</button>}
        </div>
      )}
      <div ref={box} className={selecting ? 'pb-16' : ''}>
        <HabitList habits={habits} mode="manage" alarms={alarms} onEdit={onEdit} onDelete={onDelete} empty={tr(NO_HABITS)} selection={{ ids: selected, toggle: (id) => setPicked((p) => toggleId(prune(p || new Set(), habits), id)), start: open }} />
      </div>
      {selecting && (
        <div role="toolbar" aria-label={tr('Selección de hábitos')} className="fixed inset-x-0 bottom-0 z-[42] border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-ink-700 dark:bg-ink-900">
          <div className="fade-up mx-auto flex min-h-16 max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 lg:max-w-6xl lg:px-8">
            <span className="text-sm font-medium tabular-nums" role="status">{count === 1 ? tr('1 seleccionado') : tr('{count} seleccionados', { count })}</span>
            <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setPicked(toggleAll(selected, habits))}>{allSelected(selected, habits) ? tr('Deseleccionar todo') : tr('Seleccionar todo')}</button>
            <span className="ml-auto flex items-center gap-2">
              <button type="button" className={`${plainBtn} !px-3`} onClick={close}>{tr('Cancelar')}</button>
              <button type="button" disabled={!count} className={`${dangerBtn} inline-flex items-center gap-1.5 !px-3`} onClick={() => setAsking(true)} aria-label={tr('Eliminar seleccionados')}><Trash2 size={16} aria-hidden="true" />{trx('Eliminar<1> seleccionados</1>', { 1: (c) => <span className="hidden sm:inline">{c}</span> })}</button>
            </span>
          </div>
        </div>
      )}
      {asking && what.list.length > 0 && (
        <Modal title={what.list.length === 1 ? tr('¿Eliminar 1 elemento?') : tr('¿Eliminar {length} elementos?', { length: what.list.length })} onClose={() => setAsking(false)}
          footer={<div className="flex justify-end gap-2"><button type="button" autoFocus className={plainBtn} onClick={() => setAsking(false)}>{tr('Cancelar')}</button><button type="button" className={`${dangerBtn}`} onClick={confirm}>{tr('Eliminar')}</button></div>}>
          <div className="space-y-3 text-sm">
            <p>{tr('{text}. Desaparecen desde hoy; los días pasados, tu nota y lo ganado en el perfil se conservan. No se puede deshacer.', { text: what.text })}</p>
            <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5">{what.list.map((h) => <li key={h.id} className="break-words">{h.name}</li>)}</ul>
            {what.goals.length > 0 && <p className="text-warn">{trn(what.goals.length, 'La meta «{x}» depende de alguno. Su fecha límite sigue igual y, si vence sin cumplirse, resta puntos.', 'Estas metas dependen de alguno: {x}. Su fecha límite sigue igual y, si vence sin cumplirse, resta puntos.', { x: what.goals.join(', ') })}</p>}
          </div>
        </Modal>
      )}
    </>
  )
}
