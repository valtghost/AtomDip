import { Copy, Ellipsis, Pencil, Plus, Wallet } from 'lucide-react'
import { Switch } from './Modal.jsx'
import { rowAction, useRowMenu } from '../Menu.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { formatMoney } from '../../lib/finance.js'
import { incomeRule, nextOccurrence } from '../../lib/recurrence.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { Original } from './MoneyFields.jsx'
import { tr } from '../../lib/i18n.js'

// Lista de ingresos fijos (sueldo, alquileres cobrados...): cada uno es un monto que se abona solo
// un día del mes. Gemela de la sección "Gastos fijos": interruptor, duplicar, editar y eliminar.
// `monthly` = suma de los activos; `incoming` = abonos que aún llegan en el periodo mostrado.
export default function FixedIncomes({ rules, currency, today, monthly, incoming, onNew, onEdit, onDuplicate, onDelete, onToggle }) {
  const money = (c) => formatMoney(c, currency)

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="shrink-0 section-title">{tr('Ingresos fijos')}</h2>
        {rules.length > 0 && (
          <span className="text-right text-xs tabular-nums muted">
            {incoming > 0 ? tr('{monthly}/mes · por llegar en el periodo: {incoming}', { monthly: money(monthly), incoming: money(incoming) }) : tr('{monthly}/mes', { monthly: money(monthly) })}
          </span>
        )}
      </div>

      {rules.length === 0 ? (
        <div className="empty">
          <p>{tr('Sueldo, alquileres… Con tu ingreso claro, el resto del plan se ordena solo. Se suman el día que cobras.')}</p>
          <button type="button" onClick={onNew} className="mt-3 inline-flex items-center gap-1.5 text-accent hover:underline"><Plus size={15} />{tr('Agregar ingreso fijo')}</button>
        </div>
      ) : (
        <ul className="rows">
          {rules.map((r) => <Row key={r.id} r={r} base={currency} today={today} money={money} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onDelete} onToggle={onToggle} />)}
          <li>
            <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 rounded-b-2xl px-4 py-2.5 text-sm muted hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-ink-800 dark:hover:text-frost">
              <Plus size={16} />{tr('Nuevo ingreso fijo')}</button>
          </li>
        </ul>
      )}
    </div>
  )
}

function Row({ r, base, today, money, onEdit, onDuplicate, onDelete, onToggle }) {
  const menu = useRowMenu(r.name)
  const next = nextOccurrence(incomeRule(r), today)
  const meta = [tr('Día {day}', { day: r.day }), r.active ? (next ? tr('próximo {date}', { date: fmtShort(fromKey(next.date)) }) : '') : tr('Pausado')].filter(Boolean).join(' · ')
  return (
    <li data-fin-id={r.id}>
      <div className="flex items-center gap-3 py-2 pl-4 pr-2">
        <Wallet size={14} className={`shrink-0 text-ok ${r.active ? '' : 'opacity-50'}`} aria-hidden="true" />
        <button type="button" onClick={() => onEdit(r)} className={`min-w-0 flex-1 rounded-md text-left ${r.active ? '' : 'opacity-60'}`}>
          <span className="block truncate text-sm font-medium">{r.name}</span>
          <span className="block truncate text-xs muted">{meta}</span>
        </button>
        <span className={`shrink-0 text-right text-sm font-medium tabular-nums text-ok ${r.active ? '' : 'opacity-60'}`}>+{money(r.amount)}<Original x={r} base={base} /></span>
        <button {...menu.button}><Ellipsis size={16} /></button>
      </div>
      {menu.open && (
        <div id={menu.id} className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <span className="inline-flex items-center gap-2 px-2 text-xs"><Switch checked={r.active} onChange={(v) => onToggle(r.id, v)} label={r.active ? tr('Pausar {name}', { name: r.name }) : tr('Activar {name}', { name: r.name })} /><span className="max-[374px]:sr-only">{r.active ? tr('Activo') : tr('Pausado')}</span></span>
          <button type="button" className={rowAction} onClick={() => onEdit(r)} aria-label={tr('Editar {name}', { name: r.name })}><Pencil size={14} />{tr('Editar')}</button>
          <button type="button" className={rowAction} onClick={() => onDuplicate(r)} aria-label={tr('Duplicar {name}', { name: r.name })}><Copy size={14} />{tr('Duplicar')}</button>
          <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => onDelete(r)} label={tr('Eliminar {name}', { name: r.name })}
            hint={tr('Mantén pulsado para eliminar (los abonos ya registrados se quedan)')}
            confirmText={tr('¿Eliminar el ingreso fijo "{name}"? Dejará de abonarse; los abonos ya registrados se quedan en el historial.', { name: r.name })} />
        </div>
      )}
    </li>
  )
}
