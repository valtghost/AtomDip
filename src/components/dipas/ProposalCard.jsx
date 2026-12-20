import { useState } from 'react'
import { CalendarPlus, Check, ListPlus, X } from 'lucide-react'
import { colorOf, fmtOnceLong, freqLabel } from '../../lib/habits.js'

// Tarjeta de confirmación de una propuesta de Dipas. Nada se guarda hasta pulsar Confirmar.
// En lotes (2+ elementos) cada fila tiene una casilla para quitarla antes de confirmar.
export default function ProposalCard({ msg, onResolve }) {
  const [items, setItems] = useState(msg.items)
  const [error, setError] = useState('')
  const pending = msg.status === 'pending'
  const isEvents = msg.kind === 'events'
  const batch = items.length > 1
  const chosen = items.filter((i) => i.include).length
  const Icon = isEvents ? CalendarPlus : ListPlus

  const toggle = (key) => { setError(''); setItems((list) => list.map((i) => (i.key === key ? { ...i, include: !i.include } : i))) }
  const resolve = (confirm) => {
    const r = onResolve(msg.id, confirm, items)
    if (r && !r.ok && r.error) setError(r.error)
  }

  const shown = pending ? items : msg.items
  return (
    <div className={`rounded-2xl border p-3.5 text-sm ${pending ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-stone-200 dark:border-ink-700'}`}>
      <div className="mb-2 flex items-center gap-2 font-medium">
        <Icon size={16} className="text-emerald-500" />
        {isEvents ? (batch ? `Agendar ${items.length} actividades` : 'Agendar') : `Agregar a Hábitos${batch ? ` (${items.length})` : ''}`}
      </div>

      <ul className="space-y-1.5">
        {shown.map((i) => {
          const off = !i.include
          const body = (
            <>
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(i.color) }} />
              <span className="min-w-0 flex-1">
                <span className={`block break-words font-medium ${off ? 'line-through opacity-60' : ''}`}>{isEvents ? i.title : i.name}</span>
                <span className="block text-xs muted">
                  {isEvents ? fmtOnceLong(i.date) : freqLabel(i.freq)}
                  {(isEvents ? i.note : i.goal) ? ` · ${isEvents ? i.note : i.goal}` : ''}
                </span>
                {i.warning && <span className="block text-xs text-amber-600 dark:text-amber-400">{i.warning}</span>}
              </span>
            </>
          )
          return (
            <li key={i.key}>
              {pending && batch ? (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-stone-100 dark:hover:bg-ink-800">
                  <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-emerald-500" checked={i.include} onChange={() => toggle(i.key)} aria-label={`Incluir ${isEvents ? i.title : i.name}`} />
                  {body}
                </label>
              ) : (
                <div className="flex items-start gap-2.5 px-1 py-1">{body}</div>
              )}
            </li>
          )
        })}
      </ul>

      {error && <p className="mt-2 text-xs text-rose-500">{error}</p>}

      {pending ? (
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => resolve(false)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm muted hover:bg-stone-100 dark:hover:bg-ink-700">
            <X size={14} />Cancelar
          </button>
          <button type="button" onClick={() => resolve(true)} disabled={!chosen}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-medium text-ink-950 hover:bg-emerald-400 disabled:opacity-40">
            <Check size={14} strokeWidth={2.5} />Confirmar{batch ? ` (${chosen})` : ''}
          </button>
        </div>
      ) : (
        <p className={`mt-2 flex items-center gap-1.5 text-xs ${msg.status === 'confirmed' ? 'text-emerald-600 dark:text-emerald-400' : 'muted'}`}>
          {msg.status === 'confirmed' ? <Check size={14} /> : <X size={14} />}{msg.resultText || (msg.status === 'confirmed' ? 'Confirmado.' : 'Cancelado.')}
        </p>
      )}
    </div>
  )
}
