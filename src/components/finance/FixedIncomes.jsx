import { Copy, Pencil, Plus, Wallet } from 'lucide-react'
import { Switch } from './Modal.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { formatMoney } from '../../lib/finance.js'
import { incomeRule, nextOccurrence } from '../../lib/recurrence.js'
import { fmtShort, fromKey } from '../../lib/dates.js'

// Lista de ingresos fijos (sueldo, alquileres cobrados...): cada uno es un monto que se abona solo
// un día del mes. Gemela de la sección "Gastos fijos": interruptor, duplicar, editar y eliminar.
// `monthly` = suma de los activos; `incoming` = abonos que aún llegan en el periodo mostrado.
export default function FixedIncomes({ rules, currency, today, monthly, incoming, onNew, onEdit, onDuplicate, onDelete, onToggle }) {
  const money = (c) => formatMoney(c, currency)

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="shrink-0 text-base font-medium">Ingresos fijos</h2>
        {rules.length > 0 && (
          <span className="text-right text-xs tabular-nums muted">
            {money(monthly)}/mes{incoming > 0 && ` · por llegar en el periodo: ${money(incoming)}`}
          </span>
        )}
      </div>

      {rules.length === 0 ? (
        <div className="card px-5 py-6 text-center text-sm muted">
          <p>Agrega tus ingresos fijos: sueldo, alquileres, etc. Se suman solos a tu disponible el día que cobras.</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-emerald-600 hover:underline dark:text-emerald-400"><Plus size={15} />Agregar ingreso fijo</button>
        </div>
      ) : (
        <ul className="space-y-2">
          {rules.map((r) => {
            const next = nextOccurrence(incomeRule(r), today)
            const meta = [`Día ${r.day}`, r.active ? (next ? `próximo ${fmtShort(fromKey(next.date))}` : '') : 'Pausado'].filter(Boolean).join(' · ')
            return (
              <li key={r.id} data-fin-id={r.id}>
                <div className={`card flex items-center gap-3 py-2.5 pl-4 pr-2 transition-opacity ${r.active ? '' : 'opacity-60'}`}>
                  <Wallet size={14} className="shrink-0 text-emerald-500" aria-hidden="true" />
                  <button type="button" onClick={() => onEdit(r)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-medium">{r.name}</span>
                    <span className="block truncate text-xs muted">{meta}</span>
                  </button>
                  <span className="shrink-0 text-sm font-medium tabular-nums text-emerald-600 dark:text-emerald-400">+{money(r.amount)}</span>
                  <Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={`${r.active ? 'Pausar' : 'Activar'} ${r.name}`} className="mx-1" />
                  <button type="button" className="icon-btn hidden h-8 w-8 sm:inline-flex" onClick={() => onDuplicate(r)} aria-label={`Duplicar ${r.name}`} title="Duplicar"><Copy size={15} /></button>
                  <button type="button" className="icon-btn hidden h-8 w-8 sm:inline-flex" onClick={() => onEdit(r)} aria-label={`Editar ${r.name}`}><Pencil size={15} /></button>
                  <HoldToDeleteButton className="icon-btn h-8 w-8 hover:!text-rose-500" onConfirm={() => onDelete(r)} label={`Eliminar ${r.name}`}
                    hint="Mantén pulsado para eliminar (los abonos ya registrados se quedan)"
                    confirmText={`¿Eliminar el ingreso fijo "${r.name}"? Dejará de abonarse; los abonos ya registrados se quedan en el historial.`} />
                </div>
              </li>
            )
          })}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-stone-300 py-2.5 text-sm muted hover:border-stone-400 hover:text-stone-900 dark:border-ink-600 dark:hover:text-stone-100">
              <Plus size={16} />Nuevo ingreso fijo
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
