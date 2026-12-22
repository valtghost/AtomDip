import { useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import Modal, { Field, Segmented, fieldCls, selectCls } from './Modal.jsx'
import { COLORS, colorOf } from '../../lib/habits.js'
import { BLOCKS } from '../../lib/finance.js'
import { splitText } from '../../lib/budgetSplit.js'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'

// Crear, renombrar, colorear, asignar bloque y eliminar categorías de gasto.
export default function CategoryManager({ split, categories, expenses, onSave, onDelete, onClose }) {
  const [editing, setEditing] = useState(null) // null | { id?, name, color, block }
  const [deleting, setDeleting] = useState(null) // categoría con gastos pendiente de reasignar
  const [error, setError] = useState('')

  const counts = useMemo(() => {
    const m = new Map()
    for (const e of expenses) m.set(e.categoryId, (m.get(e.categoryId) || 0) + 1)
    return m
  }, [expenses])

  const startNew = () => { setDeleting(null); setError(''); setEditing({ name: '', color: 'emerald', block: 'needs' }) }
  const startEdit = (c) => { setDeleting(null); setError(''); setEditing({ ...c }) }

  const save = (e) => {
    e.preventDefault()
    const name = editing.name.trim()
    if (!name) return setError('Ponle un nombre a la categoría.')
    if (categories.some((c) => c.id !== editing.id && c.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) return setError('Ya existe una categoría con ese nombre.')
    onSave({ ...(editing.id ? { id: editing.id } : {}), name, color: editing.color, block: editing.block })
    setEditing(null)
  }

  // Salvaguardas: la última categoría no se puede eliminar y una con gastos exige moverlos antes
  // (esas dos abren su aviso/diálogo con un clic). Sin gastos: se elimina manteniendo pulsada la
  // papelera (HoldToDeleteButton), que sustituye al window.confirm.
  const needsDialog = (c) => categories.length <= 1 || !!counts.get(c.id)
  const askDelete = (c) => {
    setEditing(null)
    if (categories.length <= 1) return window.alert('Debe existir al menos una categoría.')
    if (counts.get(c.id)) {
      // Sugiere por defecto otra categoría del mismo bloque, para no alterar el presupuesto.
      const others = categories.filter((x) => x.id !== c.id)
      setDeleting({ category: c, target: (others.find((x) => x.block === c.block) || others[0]).id })
    } else {
      onDelete(c.id)
    }
  }

  return (
    <Modal title="Categorías" onClose={onClose}>
      <p className="text-xs muted">Cada categoría pertenece a un bloque del método {splitText(split)}. Si cambias el bloque, sus gastos lo siguen.</p>

      <div className="space-y-4">
        {BLOCKS.map((b) => {
          const list = categories.filter((c) => c.block === b.id)
          return (
            <div key={b.id} className="space-y-1.5">
              <h3 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide muted">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: b.color }} />{b.label} · {split[b.id]}%
              </h3>
              {list.length === 0 && <p className="px-1 text-xs muted">Sin categorías.</p>}
              <ul className="space-y-1">
                {list.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-stone-100 dark:hover:bg-ink-800">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf(c.color) }} />
                    <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
                    <span className="text-xs tabular-nums muted">{counts.get(c.id) || 0} gasto(s)</span>
                    <button type="button" className="icon-btn h-8 w-8" onClick={() => startEdit(c)} aria-label={`Editar ${c.name}`}><Pencil size={15} /></button>
                    {needsDialog(c) ? (
                      <button type="button" className="icon-btn h-8 w-8 hover:!text-rose-500" onClick={() => askDelete(c)} aria-label={`Eliminar ${c.name}`}
                        title={categories.length <= 1 ? 'Debe existir al menos una categoría' : 'Eliminar (primero mueve sus gastos)'}><Trash2 size={15} /></button>
                    ) : (
                      <HoldToDeleteButton className="icon-btn h-8 w-8 hover:!text-rose-500" onConfirm={() => askDelete(c)} label={`Eliminar ${c.name}`}
                        confirmText={`¿Eliminar la categoría "${c.name}"?`} />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {deleting && (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
          <p className="text-amber-700 dark:text-amber-300">
            «{deleting.category.name}» tiene {counts.get(deleting.category.id)} gasto(s). Para eliminarla, muévelos a otra categoría:
          </p>
          <select className={selectCls} aria-label="Categoría destino" value={deleting.target} onChange={(e) => setDeleting((d) => ({ ...d, target: e.target.value }))}>
            {categories.filter((c) => c.id !== deleting.category.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleting(null)} className="rounded-lg px-3 py-1.5 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">Cancelar</button>
            <button type="button" onClick={() => { onDelete(deleting.category.id, deleting.target); setDeleting(null) }}
              className="rounded-lg bg-rose-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-400">Mover y eliminar</button>
          </div>
        </div>
      )}

      {editing ? (
        <form onSubmit={save} noValidate className="space-y-4 rounded-xl border border-stone-200 p-4 dark:border-ink-700">
          <h3 className="text-sm font-medium">{editing.id ? 'Editar categoría' : 'Nueva categoría'}</h3>
          <Field label="Nombre" error={error}>
            <input autoFocus className={fieldCls} value={editing.name} maxLength={40} placeholder="Ej. Antojos" aria-invalid={!!error}
              onChange={(e) => { setEditing((x) => ({ ...x, name: e.target.value })); setError('') }} />
          </Field>
          <div className="space-y-1.5">
            <span className="text-xs muted">Color</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(COLORS).map(([k, c]) => (
                <button type="button" key={k} onClick={() => setEditing((x) => ({ ...x, color: k }))} aria-label={k} aria-pressed={editing.color === k}
                  className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-white dark:ring-offset-ink-900 ${editing.color === k ? 'ring-2 ring-stone-500 dark:ring-stone-300' : ''}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs muted">Bloque</span>
            <Segmented label="Bloque" options={BLOCKS.map((b) => [b.id, b.id === 'savings' ? 'Ahorro' : b.label])} value={editing.block} onChange={(block) => setEditing((x) => ({ ...x, block }))} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">Cancelar</button>
            <button type="submit" className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-medium text-ink-950 hover:bg-emerald-400">Guardar</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={startNew} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 py-2.5 text-sm muted hover:border-stone-400 hover:text-stone-900 dark:border-ink-600 dark:hover:text-stone-100">
          <Plus size={16} />Nueva categoría
        </button>
      )}
    </Modal>
  )
}
