import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, fieldCls, selectCls } from './Modal.jsx'
import { BLOCKS, DATE_RE, centsToInput, parseAmount } from '../../lib/finance.js'

// Crear / editar un gasto (kind="expense"), un ingreso extra (kind="extra") o editar un abono de
// ingreso fijo ya registrado (kind="income"). Editar un movimiento automático no lo duplica:
// conserva su ruleId y su fecha de ocurrencia.
export default function MovementModal({ kind, item, defaultDate, categories, currency, onSave, onDelete, onClose }) {
  const isExpense = kind === 'expense'
  const isIncome = kind === 'income'
  const [amount, setAmount] = useState(centsToInput(item?.amount))
  const [date, setDate] = useState(item?.date || defaultDate)
  const [description, setDescription] = useState(item?.description || '')
  const [categoryId, setCategoryId] = useState(item?.categoryId || categories?.[0]?.id || '')
  const [errors, setErrors] = useState({})

  const submit = (e) => {
    e.preventDefault()
    const cents = parseAmount(amount)
    const errs = {}
    if (cents == null || cents <= 0) errs.amount = 'Escribe un monto mayor a 0 (ej. 250 o 250.50).'
    if (!DATE_RE.test(date)) errs.date = 'Elige una fecha válida.'
    if (isExpense && !categories.some((c) => c.id === categoryId)) errs.category = 'Elige una categoría.'
    if (kind === 'extra' && !description.trim()) errs.description = 'Describe de dónde viene este ingreso.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    onSave({
      ...(item?.id ? { id: item.id } : {}),
      amount: cents,
      date,
      description: description.trim(),
      ...(isExpense ? { categoryId } : {}),
    })
    onClose()
  }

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
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(item.id); onClose() }} label="Eliminar este movimiento"
              hint={item.ruleId ? 'Mantén pulsado para eliminar (automático: no se volverá a generar)' : undefined}
              confirmText="¿Eliminar este movimiento?"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-rose-500 hover:bg-rose-500/10">
              <Trash2 size={15} />Eliminar
            </HoldToDeleteButton>
          )}
        />
      }
    >
      {item?.ruleId && (
        <p className="rounded-lg bg-stone-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">
          Registrado automáticamente{isIncome ? ' por un ingreso fijo' : ' por un gasto fijo'}. Puedes ajustarlo o eliminarlo; no se volverá a generar.
        </p>
      )}

      <Field label={`Monto (${currency})`} error={errors.amount}>
        <input autoFocus inputMode="decimal" className={`${fieldCls} text-base tabular-nums`} value={amount} placeholder="0.00"
          aria-invalid={!!errors.amount} onChange={(e) => { setAmount(e.target.value); setErrors((x) => ({ ...x, amount: '' })) }} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Fecha" error={errors.date}>
          <input type="date" required className={fieldCls} value={date} aria-invalid={!!errors.date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {isExpense && (
          <Field label="Categoría" error={errors.category}>
            <select className={selectCls} value={categoryId} aria-invalid={!!errors.category} onChange={(e) => setCategoryId(e.target.value)}>
              {BLOCKS.map((b) => {
                const list = categories.filter((c) => c.block === b.id)
                return list.length ? (
                  <optgroup key={b.id} label={b.label}>
                    {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </optgroup>
                ) : null
              })}
            </select>
          </Field>
        )}
      </div>

      <Field label={kind === 'extra' ? 'Descripción' : 'Descripción (opcional)'} error={errors.description}>
        <input className={fieldCls} value={description} maxLength={120} aria-invalid={!!errors.description}
          placeholder={isExpense ? 'Ej. Tacos con amigos' : isIncome ? 'Ingreso fijo' : 'Ej. Proyecto freelance'}
          onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} />
      </Field>
    </Modal>
  )
}
