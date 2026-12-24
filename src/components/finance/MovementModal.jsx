import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { BlockPicker, TagField } from './ExpenseFields.jsx'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import { DATE_RE } from '../../lib/finance.js'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import ReturnLink from './ReturnLink.jsx'
import DebtLink from './DebtLink.jsx'

// Crear / editar un gasto (kind="expense"), un ingreso extra (kind="extra") o editar un abono de
// ingreso fijo ya registrado (kind="income"). Editar un movimiento automático no lo duplica:
// conserva su ruleId y su fecha de ocurrencia.
export default function MovementModal({ kind, item, defaultDate, finance, investments = [], debts = [], linkTo, onSave, onDelete, onClose }) {
  const isExpense = kind === 'expense'
  const isIncome = kind === 'income'
  const money = useMoneyInput(item, finance, item)
  const [date, setDate] = useState(item?.date || defaultDate)
  // Retorno de inversión (solo ingresos extra). Vinculado a una terminada no se cambia desde aquí.
  const linked = kind === 'extra' ? investments.find((x) => x.id === (item?.investmentId || linkTo)) : undefined
  const locked = linked?.status === 'closed'
  const [isReturn, setIsReturn] = useState(!!linked)
  const [investmentId, setInvestmentId] = useState(linked?.id || '')
  const returnOf = isReturn && !locked ? investments.find((x) => x.id === investmentId) : undefined
  // Abono a una deuda (solo gastos). El vínculo con una que ya no existe se conserva y no cambia nada.
  const owed = isExpense ? debts.find((x) => x.id === item?.debtId) : undefined
  const [isPayment, setIsPayment] = useState(!!owed)
  const [debtId, setDebtId] = useState(owed?.id || '')
  const paymentOf = isPayment ? debts.find((x) => x.id === debtId) : undefined
  const [description, setDescription] = useState(item?.description || '')
  const [block, setBlock] = useState(item?.block || '')
  const [tag, setTag] = useState(item?.tag || '')
  const [errors, setErrors] = useState({})

  const submit = (e) => {
    e.preventDefault()
    const errs = money.errors('250 o 250.50')
    if (!DATE_RE.test(date)) errs.date = 'Elige una fecha válida.'
    if (isExpense && !block) errs.block = 'Elige a qué bloque pertenece.'
    if (isReturn && !locked && !returnOf) errs.investment = 'Elige la inversión.'
    if (isPayment && !paymentOf) errs.debt = 'Elige la deuda.'
    if (kind === 'extra' && !description.trim() && !returnOf) errs.description = 'Describe de dónde viene este ingreso.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({
      ...(item?.id ? { id: item.id } : {}),
      ...money.payload(),
      date,
      description: description.trim() || (returnOf ? `Retorno: ${returnOf.name}` : paymentOf ? `Abono: ${paymentOf.name}` : ''),
      ...(paymentOf ? { debtId: paymentOf.id } : owed ? { debtId: null } : {}),
      ...(returnOf ? { investmentId: returnOf.id } : linked && !locked ? { investmentId: null } : {}),
      ...(isExpense ? { block, tag } : {}),
    })
    if (!r.ok) return setErrors({ form: r.error })
    onClose()
  }
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))

  const title = isIncome ? 'Abono de ingreso fijo' : isExpense ? (item ? 'Editar gasto' : 'Nuevo gasto') : (item ? 'Editar ingreso extra' : 'Nuevo ingreso extra')

  return (
    <Modal
      title={title}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={item && onDelete && (
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { const r = onDelete(item.id); if (r.ok) onClose(); else setErrors({ form: r.error }) }} label="Eliminar este movimiento"
              hint={item.ruleId ? 'Mantén pulsado para eliminar (automático: no se volverá a generar)' : undefined}
              confirmText="¿Eliminar este movimiento?"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
              <Trash2 size={15} />Eliminar
            </HoldToDeleteButton>
          )}
        />
      }
    >
      {item?.ruleId && (
        <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">
          Registrado automáticamente{isIncome ? ' por un ingreso fijo' : ' por un gasto fijo'}. Puedes ajustarlo o eliminarlo; no se volverá a generar.
        </p>
      )}

      <MoneyFields money={money} finance={finance} errors={errors} clear={clear} autoFocus amountClass="!text-base" />
      {item?.fx?.est && <p className="text-xs text-warn">Tipo por confirmar: si cambias el monto o el tipo queda confirmado; o confírmalo en «Tipos por confirmar».</p>}

      {kind === 'extra' && (
        <ReturnLink investments={investments} linked={linked} finance={finance} checked={isReturn} value={investmentId} error={errors.investment}
          onToggle={(v) => { setIsReturn(v); clear('investment') }} onSelect={(v) => { setInvestmentId(v); clear('investment') }} />
      )}

      {isExpense && (
        <DebtLink debts={debts} linked={owed} finance={finance} checked={isPayment} value={debtId} error={errors.debt}
          draft={money.baseCents > 0 && DATE_RE.test(date) ? { id: item?.id, amount: money.baseCents, date, ...(money.foreign ? { fx: { amount: money.cents, currency: money.currency, rate: money.rateValue } } : {}) } : null}
          onToggle={(v) => { setIsPayment(v); clear('debt') }} onSelect={(v) => { setDebtId(v); if (!block) setBlock(debts.find((x) => x.id === v)?.block || ''); clear('debt') }} />
      )}

      {isExpense && <BlockPicker value={block} onChange={(b) => { setBlock(b); setErrors((x) => ({ ...x, block: '' })) }} error={errors.block} />}
      {isExpense && <TagField finance={finance} block={block} value={tag} onChange={setTag} />}

      <Field label="Fecha" error={errors.date}>
        <input type="date" required className={fieldCls} value={date} aria-invalid={!!errors.date} onChange={(e) => setDate(e.target.value)} />
      </Field>

      {/* Un gasto nuevo no lleva detalle; los que ya lo tienen (antiguos, automáticos o de Dipas) lo conservan. */}
      {(!isExpense || item?.description) && (
        <Field label={kind === 'extra' ? 'Descripción' : isExpense ? 'Detalle' : 'Descripción (opcional)'} error={errors.description}>
          <input className={fieldCls} value={description} maxLength={120} aria-invalid={!!errors.description}
            placeholder={isExpense ? '' : isIncome ? 'Ingreso fijo' : returnOf ? `Retorno: ${returnOf.name}` : 'Ej. Proyecto freelance'}
            onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} />
        </Field>
      )}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}
