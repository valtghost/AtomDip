import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { BlockPicker, TagField } from './ExpenseFields.jsx'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import { DATE_RE } from '../../lib/finance.js'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'

// Crear / editar un gasto (kind="expense"), un ingreso extra (kind="extra") o editar un abono de
// ingreso fijo ya registrado (kind="income"). Editar un movimiento automático no lo duplica:
// conserva su ruleId y su fecha de ocurrencia.
export default function MovementModal({ kind, item, defaultDate, finance, onSave, onDelete, onClose }) {
  const isExpense = kind === 'expense'
  const isIncome = kind === 'income'
  const money = useMoneyInput(item, finance, item)
  const [date, setDate] = useState(item?.date || defaultDate)
  const [description, setDescription] = useState(item?.description || '')
  const [block, setBlock] = useState(item?.block || '')
  const [tag, setTag] = useState(item?.tag || '')
  const [errors, setErrors] = useState({})

  const submit = (e) => {
    e.preventDefault()
    const errs = money.errors('250 o 250.50')
    if (!DATE_RE.test(date)) errs.date = 'Elige una fecha válida.'
    if (isExpense && !block) errs.block = 'Elige a qué bloque pertenece.'
    if (kind === 'extra' && !description.trim()) errs.description = 'Describe de dónde viene este ingreso.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({
      ...(item?.id ? { id: item.id } : {}),
      ...money.payload(),
      date,
      description: description.trim(),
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
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { onDelete(item.id); onClose() }} label="Eliminar este movimiento"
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

      {isExpense && <BlockPicker value={block} onChange={(b) => { setBlock(b); setErrors((x) => ({ ...x, block: '' })) }} error={errors.block} />}
      {isExpense && <TagField finance={finance} block={block} value={tag} onChange={setTag} />}

      <Field label="Fecha" error={errors.date}>
        <input type="date" required className={fieldCls} value={date} aria-invalid={!!errors.date} onChange={(e) => setDate(e.target.value)} />
      </Field>

      {/* Un gasto nuevo no lleva detalle; los que ya lo tienen (antiguos, automáticos o de Dipas) lo conservan. */}
      {(!isExpense || item?.description) && (
        <Field label={kind === 'extra' ? 'Descripción' : isExpense ? 'Detalle' : 'Descripción (opcional)'} error={errors.description}>
          <input className={fieldCls} value={description} maxLength={120} aria-invalid={!!errors.description}
            placeholder={isExpense ? '' : isIncome ? 'Ingreso fijo' : 'Ej. Proyecto freelance'}
            onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} />
        </Field>
      )}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
  )
}
