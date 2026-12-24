import { Field } from './Modal.jsx'
import Select from '../Select.jsx'
import { toKey } from '../../lib/dates.js'
import { debtStatus, leftText } from '../../lib/debts.js'
import { tr } from '../../lib/i18n.js'

// Casilla «Es un abono a una deuda» de un gasto. Sin deudas activas ni vínculo, no aparece. draft: el gasto como quedaría, para ver el efecto.
export default function DebtLink({ debts, linked, finance, checked, value, draft, error, onToggle, onSelect }) {
  const today = toKey(new Date())
  const open = debts.filter((d) => d === linked || debtStatus(d, finance, today).active)
  if (!open.length) return null
  const chosen = open.find((d) => d.id === value)
  const after = chosen && draft && debtStatus(chosen, { ...finance, expenses: [...finance.expenses.filter((x) => x.id !== draft.id), { ...draft, debtId: chosen.id }] }, today)
  return (
    <div className="space-y-2">
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <input type="checkbox" className="check" checked={checked} onChange={(e) => onToggle(e.target.checked)} />{tr('Es un abono a una deuda')}</label>
      {checked && (
        <>
          <Field label={tr('Deuda')} error={error}>
            <Select value={value} invalid={!!error} onChange={onSelect} options={[['', tr('Elige…')], ...open.map((d) => [d.id, d.name])]} />
          </Field>
          {after && <p className="text-xs muted tabular-nums" aria-live="polite">{tr('Al guardar: {installmentsPaid} de {installmentsTotal} cuotas pagadas. {after}.', { installmentsPaid: after.installmentsPaid, installmentsTotal: after.installmentsTotal, after: leftText(after) })}</p>}
        </>
      )}
    </div>
  )
}
