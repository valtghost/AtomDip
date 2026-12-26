import { Ellipsis, Pencil, TrendingUp, Wallet } from 'lucide-react'
import { AutoBadge } from './Modal.jsx'
import { rowAction, useRowMenu } from '../Menu.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { blockOf, expenseTitle, formatMoney } from '../../lib/finance.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { Original } from './MoneyFields.jsx'
import { settlementId } from '../../lib/investments.js'
import { tr } from '../../lib/i18n.js'

// Lista de movimientos. Cada elemento: { kind: 'expense'|'extra'|'income', item }.
// Los generados por una regla recurrente (item.ruleId) llevan la etiqueta "Automático".
export default function MovementList({ rows, currency, investments = [], debts = [], goals = [], onEdit, onDelete, empty }) {
  if (!rows.length) return <div className="empty">{empty}</div>
  return (
    <ul className="rows">
      {rows.map(({ kind, item }, i) => <Row key={`${kind}-${item.id}`} kind={kind} item={item} index={i} currency={currency} investment={item.investmentId && investments.find((x) => x.id === item.investmentId)} debt={item.debtId && debts.find((x) => x.id === item.debtId)} goal={item.goalId && goals.find((x) => x.id === item.goalId)} onEdit={onEdit} onDelete={onDelete} />)}
    </ul>
  )
}

const ENTER = 24 // solo se animan las primeras filas: las demás quedan fuera de la vista

// Tocar la fila la edita; «⋯» abre debajo Editar y Eliminar.
function Row({ kind, item, index, currency, investment, debt, goal, onEdit, onDelete }) {
  const isIncome = kind === 'income'
  const isExtra = kind === 'extra' || isIncome
  const kindLabel = isIncome ? tr('Ingreso fijo') : tr('Ingreso extra')
  const title = isExtra ? item.description || kindLabel : expenseTitle(item)
  const link = investment && (item.id === settlementId(investment.id) ? tr('Venta de «{name}»', { name: investment.name }) : tr('Retorno de «{name}»', { name: investment.name }))
  // En Ahorro / Inversión, con subtipo se dice cuál de los dos fue y para qué; el punto de color es el del bloque.
  const block = item.subtype === 'investment' ? (investment ? tr('Inversión en «{name}»', { name: investment.name }) : tr('Inversión')) : item.subtype === 'savings' ? (goal ? tr('Ahorro para «{title}»', { title: goal.title }) : item.fund ? tr('Fondo de emergencia') : tr('Ahorro')) : blockOf(item.block).label
  const meta = [...(isExtra ? [link || kindLabel] : [block, debt ? tr('Abono a «{name}»', { name: debt.name }) : item.description && item.tag]), fmtShort(fromKey(item.date))].filter(Boolean).join(' · ')
  const menu = useRowMenu(title)
  return (
    <li data-fin-id={item.id} className={index < ENTER ? 'fade-up' : undefined} style={index < ENTER ? { animationDelay: `${Math.min(index, 10) * 25}ms` } : undefined}>
      <div className="flex items-center gap-3 py-2 pl-4 pr-2">
        {isIncome
          ? <Wallet size={14} className="shrink-0 text-ok" aria-hidden="true" />
          : isExtra
          ? <TrendingUp size={14} className="shrink-0 text-ok" aria-hidden="true" />
          : <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: blockOf(item.block).color }} aria-hidden="true" />}
        <button type="button" onClick={() => onEdit(kind, item)} className="min-w-0 flex-1 rounded-md text-left">
          <span className="block truncate text-sm font-medium">{title}{item.ruleId && <AutoBadge />}</span>
          <span className="block truncate text-xs muted">{meta}</span>
        </button>
        <span className={`shrink-0 text-right text-sm font-medium tabular-nums ${isExtra ? 'text-ok' : ''}`}>
          {isExtra ? '+' : '−'}{formatMoney(item.amount, currency)}
          <Original x={item} base={currency} />
        </span>
        <button {...menu.button}><Ellipsis size={16} /></button>
      </div>
      {menu.open && (
        <div id={menu.id} className="flex items-center gap-1 px-2 pb-2">
          <button type="button" className={rowAction} onClick={() => onEdit(kind, item)} aria-label={tr('Editar {title}', { title })}><Pencil size={14} />{tr('Editar')}</button>
          <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => onDelete(kind, item)} label={tr('Eliminar {title}', { title })}
            hint={item.ruleId ? tr('Mantén pulsado para eliminar (automático: no se volverá a generar)') : undefined}
            confirmText={item.ruleId ? tr('¿Eliminar "{title}" ({amount})?\nEs un movimiento automático: no se volverá a generar.', { title, amount: formatMoney(item.amount, currency) }) : tr('¿Eliminar "{title}" ({amount})?', { title, amount: formatMoney(item.amount, currency) })} />
        </div>
      )}
    </li>
  )
}
