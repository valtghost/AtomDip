import { useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { BlockPicker, TagField } from './ExpenseFields.jsx'
import Modal, { Field, ModalFooter, fieldCls } from './Modal.jsx'
import DatePicker from '../DatePicker.jsx'
import { PAST_DATES } from '../../lib/datepick.js'
import { DATE_RE } from '../../lib/finance.js'
import { MoneyFields, useMoneyInput } from './MoneyFields.jsx'
import ReturnLink from './ReturnLink.jsx'
import DebtLink from './DebtLink.jsx'
import SavingLink from './SavingLink.jsx'
import AwarenessPicker from '../AwarenessPicker.jsx'
import { PauseModal, PauseOffer } from './ImpulsePause.jsx'
import { markOf, setMark } from '../../awareness/marks.js'
import { suggestsPause } from '../../awareness/triggers.js'
import { goalsUndone } from '../../lib/goals.js'
import { savingLink } from '../../lib/marks.js'
import { purchaseId } from '../../lib/investments.js'
import { toKey } from '../../lib/dates.js'
import { tr, trn, quoted } from '../../lib/i18n.js'

// Crear / editar un gasto (kind="expense"), un ingreso extra (kind="extra") o editar un abono de
// ingreso fijo ya registrado (kind="income"). Editar un movimiento automático no lo duplica:
// conserva su ruleId y su fecha de ocurrencia.
// goals: metas ya resueltas. addForms: { goal, investment }, cada uno (props) => modal de alta; se abre encima y este queda
// montado debajo, con lo que ya se había escrito. Una inversión creada desde un gasto NUEVO ya lo registra ella (id fijo buy.<id>): se cierran los
// dos a la vez y se avisa con onRegistered({ name, amount }). Al editar un gasto ya registrado solo se vincula, para no contarlo dos veces.
// preset: { block, subtype, goalId?, fund?, investmentId? } para un gasto nuevo que ya sabe a dónde va (la pirámide).
export default function MovementModal({ kind, item, preset, defaultDate, finance, investments = [], debts = [], goals = [], addForms = {}, linkTo, onSave, onDelete, onRegistered, onClose }) {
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
  const [block, setBlock] = useState((item || preset)?.block || '')
  const [tag, setTag] = useState(item?.tag || '')
  // Ahorro o Inversión, dentro de ese bloque. La compra que creó una inversión ya dice cuál es: no se cambia desde aquí.
  const [saving, setSaving] = useState(() => { const x = item || preset; return { subtype: x?.subtype || '', goalId: x?.goalId || '', fund: !!x?.fund, investmentId: isExpense ? x?.investmentId || '' : '' } })
  const purchaseOf = isExpense && item ? investments.find((x) => purchaseId(x.id) === item.id) : undefined
  const asksSaving = isExpense && block === 'savings' && !isPayment && !purchaseOf
  const [adding, setAdding] = useState('') // '' | 'goal' | 'investment'
  const savingBox = useRef(null)
  const doneAdding = () => { setAdding(''); requestAnimationFrame(() => savingBox.current?.focus({ preventScroll: true })) }
  const linkCreated = (id) => setSaving((s) => ({ ...s, ...(adding === 'goal' ? { goalId: id, fund: false } : { investmentId: id }) }))
  const buying = adding === 'investment' && !item
  const bought = (id, purchase) => {
    if (trigger) setMark('expense', purchaseId(id), trigger, finance.expenses.map((x) => x.id))
    onRegistered?.(purchase)
    onClose()
  }
  // Detonante: no va en el gasto (marks.js). La pausa solo se sugiere; el botón de guardar sigue igual.
  const [marked] = useState(() => (isExpense ? markOf('expense', item?.id) : ''))
  const [trigger, setTrigger] = useState(marked)
  const [pause, setPause] = useState('') // '' | 'offer' | 'open'
  const [errors, setErrors] = useState({})

  // Editar un ahorro puede dejar sin cumplir una meta que ya lo estaba: se avisa antes.
  const undone = isExpense && item && money.baseCents > 0 && DATE_RE.test(date)
    ? goalsUndone({ items: goals }, finance, { id: item.id, date, amount: money.baseCents, block, tag, ...(paymentOf ? { debtId: paymentOf.id } : {}), ...(asksSaving ? savingLink({ block, ...saving }) : purchaseOf ? savingLink({ ...item, block }) : {}) }, toKey(new Date())) : []

  const submit = (e) => {
    e?.preventDefault()
    const errs = money.errors(tr('250 o 250.50'))
    if (!DATE_RE.test(date)) errs.date = tr('Elige una fecha válida.')
    if (isExpense && !block) errs.block = tr('Elige a qué bloque pertenece.')
    if (asksSaving && !saving.subtype && (!item || item.block !== 'savings')) errs.subtype = tr('Elige si es ahorro o inversión.')
    if (isReturn && !locked && !returnOf) errs.investment = tr('Elige la inversión.')
    if (isPayment && !paymentOf) errs.debt = tr('Elige la deuda.')
    if (kind === 'extra' && !description.trim() && !returnOf) errs.description = tr('Describe de dónde viene este ingreso.')
    setErrors(errs)
    if (Object.keys(errs).length) return
    const r = onSave({
      ...(item?.id ? { id: item.id } : {}),
      ...money.payload(),
      date,
      description: description.trim() || (returnOf ? tr('Retorno: {name}', { name: returnOf.name }) : paymentOf ? tr('Abono: {name}', { name: paymentOf.name }) : ''),
      ...(paymentOf ? { debtId: paymentOf.id } : owed ? { debtId: null } : {}),
      ...(returnOf ? { investmentId: returnOf.id } : linked && !locked ? { investmentId: null } : {}),
      ...(isExpense ? { block, tag } : {}),
      ...(asksSaving ? { subtype: saving.subtype || null, goalId: saving.goalId || null, fund: saving.fund || null, investmentId: saving.investmentId || null } : {}),
    })
    if (!r.ok) return setErrors({ form: r.error })
    if (trigger !== marked) setMark('expense', r.id, trigger, finance.expenses.map((x) => x.id))
    onClose()
  }
  const clear = (k) => setErrors((x) => ({ ...x, [k]: '', form: '' }))

  const title = isIncome ? tr('Abono de ingreso fijo') : isExpense ? (item ? tr('Editar gasto') : tr('Nuevo gasto')) : (item ? tr('Editar ingreso extra') : tr('Nuevo ingreso extra'))

  return (
    <>
    <Modal
      behind={!!adding}
      title={title}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <ModalFooter
          onClose={onClose}
          left={item && onDelete && (
            <HoldToDeleteButton variant="label" exitTarget={null} onConfirm={() => { const r = onDelete(item.id); if (r.ok) onClose(); else setErrors({ form: r.error }) }} label={tr('Eliminar este movimiento')}
              hint={item.ruleId ? tr('Mantén pulsado para eliminar (automático: no se volverá a generar)') : undefined}
              confirmText={tr('¿Eliminar este movimiento?')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
              <Trash2 size={15} />{tr('Eliminar')}</HoldToDeleteButton>
          )}
        />
      }
    >
      {item?.ruleId && (
        <p className="rounded-lg bg-slate-100 px-3 py-2.5 text-xs leading-relaxed muted dark:bg-ink-800">{isIncome ? tr('Registrado automáticamente por un ingreso fijo. Puedes ajustarlo o eliminarlo; no se volverá a generar.') : tr('Registrado automáticamente por un gasto fijo. Puedes ajustarlo o eliminarlo; no se volverá a generar.')}</p>
      )}

      <MoneyFields money={money} finance={finance} errors={errors} clear={clear} autoFocus amountClass="!text-base" />
      {item?.fx?.est && <p className="text-xs text-warn">{tr('Tipo por confirmar: si cambias el monto o el tipo queda confirmado; o confírmalo en «Tipos por confirmar».')}</p>}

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
      {asksSaving && (
        <SavingLink box={savingBox} value={saving} linked={item} date={date} goals={goals} investments={investments} expenses={finance.expenses} error={errors.subtype}
          onChange={(x) => { setSaving((s) => ({ ...s, ...x })); clear('subtype') }} onAdd={setAdding} />
      )}
      {purchaseOf && block === 'savings' && <p className="text-xs muted">{tr('Es la compra de «{name}». Para corregir su costo, edita la inversión: este gasto se corrige con ella.', { name: purchaseOf.name })}</p>}
      {isExpense && <TagField finance={finance} block={block} value={tag} onChange={setTag} />}

      <Field label={tr('Fecha')} error={errors.date}>
        <DatePicker value={date} quick={PAST_DATES} invalid={!!errors.date} onChange={setDate} />
      </Field>

      {/* Un gasto nuevo no lleva detalle; los que ya lo tienen (antiguos, automáticos o de Dipas) lo conservan. */}
      {(!isExpense || item?.description) && (
        <Field label={kind === 'extra' ? tr('Descripción') : isExpense ? tr('Detalle') : tr('Descripción (opcional)')} error={errors.description}>
          <input className={fieldCls} value={description} maxLength={120} aria-invalid={!!errors.description}
            placeholder={isExpense ? '' : isIncome ? tr('Ingreso fijo') : returnOf ? tr('Retorno: {name}', { name: returnOf.name }) : tr('Ej. Proyecto freelance')}
            onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} />
        </Field>
      )}
      {isExpense && (
        <AwarenessPicker value={trigger} onChange={(id) => { setTrigger(id); setPause(suggestsPause({ trigger: id, kind, editing: !!item }) ? 'offer' : '') }}>
          {pause && <PauseOffer onStart={() => setPause('open')} onSkip={() => setPause('')} />}
        </AwarenessPicker>
      )}
      {undone.length > 0 && <p className="text-xs text-warn" role="status">{trn(undone.length, 'Al guardar, {names} dejaría de estar cumplida.', 'Al guardar, {names} dejarían de estar cumplidas.', { names: undone.map((t) => quoted(t)).join(tr(' y ')) })}</p>}
      {errors.form && <p className="text-sm text-danger" role="alert">{errors.form}</p>}
    </Modal>
    {pause === 'open' && <PauseModal onClose={() => setPause('')} onConfirm={() => { setPause(''); submit() }} />}
    {adding && addForms[adding]?.({
      money: money.baseCents > 0 ? { amount: money.baseCents, ...(money.foreign ? { fx: { amount: money.cents, currency: money.currency, rate: money.rateValue } } : {}) } : undefined, date,
      ...(buying ? { record: true, tag } : {}), onCreated: buying ? bought : linkCreated, onClose: doneAdding,
    })}
    </>
  )
}
