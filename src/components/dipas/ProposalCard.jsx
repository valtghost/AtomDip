import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { CalendarClock, CalendarPlus, ChartNoAxesColumn, Repeat, TrendingUp, Undo2, Check, Clock, FolderPlus, ListPlus, Pencil, PencilLine, Receipt, Target, Trash2, Utensils, Wallet, X } from 'lucide-react'
import { colorOf, fmtOnceLong, freqLabel } from '../../lib/habits.js'
import { blockOf, centsToInput, formatMoney, parseAmount } from '../../lib/finance.js'
import { convert, parseRate, rateText } from '../../lib/fx.js'
import { toKey } from '../../lib/dates.js'
import { fmtDuration } from '../../lib/timers.js'
import { splitText } from '../../lib/budgetSplit.js'
import { paydayText } from '../../lib/dipas/fixedIncome.js'
import { DEFAULT_LIMIT, limitText } from '../../lib/quit.js'
import { closingDayText, dayText, monthName, rangeOf } from '../../lib/stats.js'
import { fmtTime, readFormat } from '../../lib/times.js'
import { TimeChip } from '../TimeField.jsx'
import { BlockPicker, TagField } from '../finance/ExpenseFields.jsx'
import { Segmented } from '../finance/Modal.jsx'
import { DEBT_TYPES } from '../../lib/debts.js'
import Outcome from '../finance/Outcome.jsx'
import { goalName, itemError, numOf } from '../../lib/food.js'
import { grams, kcal, macrosText } from '../food/FoodParts.jsx'
import { askSound } from '../../lib/useUiSound.js'
import { fmtDec, tr, trn } from '../../lib/i18n.js'

const MAX_CONCEPT = 60
const MAX_NAME = 60
// Campo con el nombre editable de cada tipo de tarjeta (las de mover y borrar no cambian nombres).
const NAME_FIELD = { events: 'title', habits: 'name', rename: 'newName', folders: 'name' }

// Tarjeta de una propuesta de Dipas. Si está pendiente, nada se guarda ni se borra hasta pulsar
// Confirmar. En lotes (2+ elementos) cada fila tiene una casilla para quitarla antes de confirmar.
//  - events / habits: agendar o crear hábitos.
//  - rename: nombre actual → nuevo nombre. move: fecha o días actuales → nuevos.
//  - delete: eliminar hábitos o eventos (estilo destructivo; avisa de que lo pasado se conserva).
//  - income: registrar un ingreso adicional (editable; muestra el efecto previsto en Finanzas).
//  - expense: registrar un gasto (monto, concepto, bloque y etiqueta editables; avisa si no alcanza).
//  - delete_fixed: eliminar gastos fijos (destructiva; lo ya registrado se conserva).
//  - folders: carpetas con sus subtareas, cada una con su casilla. timer: temporizador de una actividad.
//  - stats: cerrar o recalcular un mes, o cambiar el día de cierre.
//  - investment: terminar una inversión, con el resultado calculado.
//  - food: insumos de hoy, con cifras editables y cómo queda el día. foodbase: peso u objetivo, y la meta que resulta.
//  - goal: meta nueva, con tipo, monto o hábitos y fecha límite.
//  - debt: abono a una deuda, con cuotas, saldo y próxima fecha antes y después.
//  - invest / sub / goalset: crear, cambiar, pausar o eliminar una inversión, una suscripción o una meta (operating.js).
//  - finance: ingreso fijo nuevo o cambiado, y préstamo con su recordatorio (elementos independientes).
// Lo que se edita en la tarjeta (casillas, nombres, monto) se guarda en el mensaje con onEdit, así una
// corrección escrita en el chat («pásalo para mañana») parte de lo que se ve.
// preview(item, kind): efecto previsto en Finanzas (calculado en código con los datos actuales).
// Las que Dipas hizo sin confirmar (msg.direct) llegan resueltas y ofrecen «Deshacer» ese mismo día. msg.why: por qué esta sí espera (policy.js).
// finance: para sugerir las etiquetas ya usadas en un gasto.
export default function ProposalCard({ msg, onResolve, onEdit, preview, finance, limit = 0, onUndo, undoable, busy = false }) {
  const items = msg.items
  const setItems = (fn) => onEdit(msg.id, fn(items))
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false) // true (ingreso) o la clave de la fila en edición
  const titleId = useId()
  const noteId = useId()
  const cancelRef = useRef(null)
  const pending = msg.status === 'pending'
  const kind = msg.kind
  const destructive = kind === 'delete' || kind === 'delete_fixed' || items.some((i) => i.type === 'remove' || i.type === 'abandon')
  const canUndo = useMemo(() => msg.direct && msg.status === 'confirmed' && !!undoable?.(msg.id), [msg.direct, msg.status, msg.id, undoable])
  const batch = items.length > 1
  const chosen = items.filter((i) => i.include).length

  // Borrado recién propuesto: el foco va a Cancelar (la opción segura), no a Confirmar.
  useEffect(() => {
    if (destructive && pending && Date.now() - (msg.ts || 0) < 10000) cancelRef.current?.focus({ preventScroll: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (key) => { setError(''); setItems((list) => list.map((i) => (i.key === key ? { ...i, include: !i.include } : i))) }
  const patch = (key, fn) => { setError(''); setItems((list) => list.map((i) => (i.key === key ? { ...i, ...fn(i) } : i))) }
  const undo = () => { const r = onUndo(msg.id); setError(r.ok ? '' : r.error || '') }
  const resolve = (confirm) => {
    const r = onResolve(msg.id, confirm, items)
    if (r && !r.ok && r.error) setError(r.error)
    else if (confirm) askSound('confirm')
  }

  // Cambiar una hora la confirma: deja de ser una suposición.
  const settle = ({ assumed: _a, ...i }, field, v) => ({ ...i, [field]: v })
  const retime = (key, v, sub) => {
    setError('')
    setItems((list) => list.map((i) => (i.key !== key ? i : sub ? { ...i, subs: i.subs.map((s) => (s.key === sub ? settle(s, 'time', v) : s)) } : settle(i, kind === 'move' ? 'newTime' : 'time', v))))
  }

  const shown = items
  const money = (c) => formatMoney(c, finance?.currency)
  const Icon = kind === 'invest' && !destructive ? TrendingUp : kind === 'sub' ? Repeat : kind === 'goalset' && !destructive ? Target : kind === 'events' ? CalendarPlus : kind === 'habits' ? ListPlus : kind === 'rename' ? PencilLine : kind === 'move' ? CalendarClock : destructive ? Trash2 : kind === 'expense' ? Receipt : kind === 'folders' ? FolderPlus : kind === 'timer' ? Clock : kind === 'stats' ? ChartNoAxesColumn : kind === 'goal' ? Target : kind === 'food' || kind === 'foodbase' ? Utensils : Wallet
  const title = {
    events: batch ? tr('Agendar {length} actividades', { length: items.length }) : tr('Agendar'),
    habits: tr('Agregar a Hábitos{x}', { x: batch ? ` (${items.length})` : '' }),
    folders: items.every((i) => i.action === 'update') ? tr('Agregar a la carpeta{x}', { x: batch ? ` (${items.length})` : '' }) : batch ? tr('Crear carpetas{x}', { x: batch ? ` (${items.length})` : '' }) : tr('Crear carpeta{x}', { x: batch ? ` (${items.length})` : '' }),
    timer: tr('Poner temporizador'),
    rename: items[0]?.folder ? tr('Renombrar carpeta') : items[0]?.freq?.type === 'once' ? tr('Renombrar evento') : tr('Renombrar hábito'),
    move: batch ? tr('Mover {length} elementos', { length: items.length }) : items[0]?.freq?.type === 'once' ? tr('Mover evento') : tr('Cambiar días del hábito'),
    delete: batch ? tr('Eliminar {length} elementos', { length: items.length }) : items[0]?.freq?.type === 'once' && !items[0].folder ? tr('Eliminar evento') : items[0]?.folder ? tr('Eliminar carpeta') : tr('Eliminar hábito'),
    income: items[0]?.loan ? tr('Agregar dinero prestado') : items[0]?.investmentId ? tr('Registrar retorno de inversión') : tr('Registrar ingreso adicional'),
    expense: tr('Registrar gasto'),
    investment: tr('Terminar inversión'),
    debt: tr('Registrar abono a una deuda'),
    goal: tr('Crear meta'),
    food: batch ? tr('Registrar {length} insumos', { length: items.length }) : tr('Registrar insumo'),
    foodbase: tr('Actualizar Alimentación'),
    invest: { create: tr('Nueva inversión'), edit: tr('Editar inversión'), remove: tr('Eliminar inversión') }[items[0]?.type],
    sub: { create: tr('Nueva suscripción'), edit: tr('Editar pago recurrente'), pause: tr('Pausar pago recurrente'), resume: tr('Reanudar pago recurrente') }[items[0]?.type],
    goalset: { complete: tr('Meta cumplida'), reopen: tr('Reabrir meta'), abandon: tr('Abandonar meta'), remove: tr('Eliminar meta'), edit: tr('Corregir meta') }[items[0]?.type],
    delete_fixed: batch ? tr('Eliminar {length} gastos fijos', { length: items.length }) : tr('Eliminar gasto fijo'),
    finance: financeTitle(items),
    stats: items[0]?.type === 'day' ? tr('Cambiar día de cierre') : (items[0]?.recalc ? items[0]?.scope ? tr('Recalcular {x} · Finanzas', { x: items[0]?.month ? monthName(items[0].month) : '' }) : tr('Recalcular {x}', { x: items[0]?.month ? monthName(items[0].month) : '' }) : items[0]?.scope ? tr('Cerrar {x} · Finanzas', { x: items[0]?.month ? monthName(items[0].month) : '' }) : tr('Cerrar {x}', { x: items[0]?.month ? monthName(items[0].month) : '' })),
  }[kind]
  const tone = destructive ? 'border-danger/40 bg-danger/5' : 'border-dipas/50 bg-dipas/5'

  return (
    <div role="group" aria-labelledby={titleId} aria-describedby={destructive && pending ? noteId : undefined}
      className={`rounded-2xl border p-3.5 text-sm ${pending ? tone : 'border-slate-200 dark:border-ink-700'}`}>
      <div id={titleId} className="mb-2 flex items-center gap-2 font-medium">
        <Icon size={16} className={destructive ? 'text-danger' : 'text-dipas-text'} aria-hidden="true" />
        {title}
      </div>

      {kind === 'income' ? (
        <IncomeBody item={shown[0]} pending={pending} editing={editing} setEditing={setEditing} preview={preview}
          onChange={(patch) => { setError(''); setItems((list) => [{ ...list[0], ...patch }, ...list.slice(1)]) }} />
      ) : kind === 'expense' ? (
        <ExpenseBody item={shown[0]} pending={pending} editing={editing} setEditing={setEditing} preview={preview} finance={finance}
          onChange={(patch) => { setError(''); setItems((list) => [{ ...list[0], ...patch }, ...list.slice(1)]) }} />
      ) : kind === 'investment' ? (
        <InvestmentBody item={items[0]} preview={pending && preview ? preview(items[0], 'investment') : null} pending={pending} />
      ) : kind === 'food' ? (
        <FoodBody items={items} preview={pending && preview ? preview(items, 'food') : null} pending={pending} editing={editing} setEditing={setEditing} onToggle={toggle} onChange={(key, v) => patch(key, () => v)} />
      ) : kind === 'foodbase' ? (
        <FoodBaseBody item={items[0]} preview={pending && preview ? preview(items, 'foodbase') : null} />
      ) : kind === 'goal' ? (
        <GoalBody item={items[0]} preview={pending && preview ? preview(items[0], 'goal') : null} />
      ) : ['invest', 'sub', 'goalset'].includes(kind) ? (
        <OperationBody kind={kind} item={items[0]} preview={preview ? preview(items[0], kind) : null} pending={pending} onChange={(v) => patch(items[0].key, () => v)} />
      ) : kind === 'debt' ? (
        <DebtBody item={items[0]} preview={pending && preview ? preview(items[0], 'debt') : null} />
      ) : kind === 'stats' ? (
        <StatsBody item={items[0]} pending={pending} preview={preview} />
      ) : kind === 'delete_fixed' ? (
        <ul className="space-y-1.5">
          {items.map((i) => <FixedExpenseRow key={i.key} item={i} pending={pending} batch={batch} preview={preview} onToggle={() => toggle(i.key)} />)}
        </ul>
      ) : kind === 'finance' ? (
        <ul className="space-y-1.5">
          {items.map((i) => (
            <FinanceRow key={i.key} item={i} pending={pending} batch={batch} preview={preview} onToggle={() => toggle(i.key)}
              onChange={(patch) => { setError(''); setItems((list) => list.map((x) => (x.key === i.key ? { ...x, ...patch } : x))) }} />
          ))}
        </ul>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((i) => {
            const off = !i.include
            const name = kind === 'events' ? i.title : i.name
            const field = NAME_FIELD[kind]
            if (pending && editing === i.key) {
              return (
                <li key={i.key}>
                  <NameEditor value={i[field]} onCancel={() => setEditing(false)}
                    onApply={(v) => { setError(''); setItems((list) => list.map((x) => (x.key === i.key ? { ...x, [field]: v } : x))); setEditing(false) }} />
                </li>
              )
            }
            const body = (
              <>
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(i.color) }} />
                <span className="min-w-0 flex-1">
                  <span className={`block break-words font-medium ${off ? 'line-through opacity-60' : ''} ${kind === 'rename' ? 'muted !font-normal' : ''}`}>{name}</span>
                  {kind === 'rename' && <Change to={i.newName} strong />}
                  <span className="block text-xs muted">{rowDetail(kind, i, pending)}</span>
                  {kind === 'move' && <Change to={moveTarget(i, pending)} />}
                  {kind === 'timer' && <span className="block text-base font-semibold tabular-nums text-accent">{fmtDuration(i.seconds)}</span>}
                  {i.warning && pending && <span className="block text-xs text-warn">{i.warning}</span>}
                </span>
              </>
            )
            return (
              <li key={i.key}>
                <div className="flex items-start gap-1">
                {pending && batch ? (
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
                    <input type="checkbox" className={`check mt-0.5 ${destructive ? 'check-danger' : ''}`} checked={i.include} onChange={() => toggle(i.key)}
                      aria-label={destructive ? tr('Eliminar {name}', { name }) : tr('Incluir {name}', { name })} />
                    {body}
                  </label>
                ) : (
                  <div className="flex min-w-0 flex-1 items-start gap-2.5 px-1 py-1">{body}</div>
                )}
                {pending && field && (
                  <button type="button" onClick={() => setEditing(i.key)} className="icon-btn !h-8 !w-8 shrink-0" aria-label={tr('Editar nombre: {x}', { x: i[field] })} title={tr('Editar nombre')}>
                    <Pencil size={14} />
                  </button>
                )}
                </div>
                {pending && timeIn(kind, i) !== undefined && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6 pt-1">
                    <TimeChip value={timeIn(kind, i)} assumed={i.assumed} label={tr('Hora de {name}', { name })} onChange={(v) => retime(i.key, v)} />
                    {i.assumed && <span className={`text-xs ${amber}`}>{tr('Supuse esta hora: tócala si no es.')}</span>}
                  </div>
                )}
                {kind === 'folders' && (
                  <SubtaskPicks item={i} pending={pending} onTime={(k, v) => retime(i.key, v, k)} onToggle={(k) => patch(i.key, (x) => ({ subs: x.subs.map((s) => (s.key === k ? { ...s, include: !s.include } : s)) }))} />
                )}
                {kind === 'timer' && pending && i.now && (
                  <label className="flex cursor-pointer items-center gap-2 px-1 pt-1 text-xs">
                    <input type="checkbox" className="check" checked={i.start} onChange={() => patch(i.key, (x) => ({ start: !x.start }))} />{tr('Empezar la cuenta atrás al confirmar')}</label>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {pending && whyText(msg.why, money(limit)) && <p className="mt-2 text-xs muted">{whyText(msg.why, money(limit))}</p>}
      {destructive && pending && <p id={noteId} className="mt-2 text-xs muted">{tr('Esta acción no se puede deshacer.')}</p>}
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}

      {pending ? (
        <div className="mt-3 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={() => resolve(false)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">
            <X size={14} />{tr('Cancelar')}</button>
          <button type="button" onClick={() => resolve(true)} disabled={!chosen || !!editing}
            aria-label={destructive ? (batch ? tr('Confirmar eliminación de {chosen}', { chosen }) : tr('Confirmar eliminación')) : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${destructive ? 'btn-danger' : 'btn-primary'}`}>
            {destructive ? <Trash2 size={14} strokeWidth={2.25} /> : <Check size={14} strokeWidth={2.5} />}{tr('Confirmar{x}', { x: batch ? ` (${chosen})` : '' })}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className={`flex min-w-0 items-center gap-1.5 text-xs ${msg.status === 'confirmed' ? 'text-ok' : 'muted'}`}>
            {msg.status === 'confirmed' ? <Check size={14} className="shrink-0" /> : msg.status === 'undone' ? <Undo2 size={14} className="shrink-0" /> : <X size={14} className="shrink-0" />}<span className="min-w-0 break-words">{msg.resultText || (msg.status === 'confirmed' ? tr('Confirmado.') : tr('Cancelado.'))}</span>
          </p>
          {canUndo && (
            <button type="button" onClick={undo} disabled={busy} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-ink-700">
              <Undo2 size={14} aria-hidden="true" />{tr('Deshacer')}</button>
          )}
        </div>
      )}
    </div>
  )
}

const clock = (t) => fmtTime(t, readFormat())
const at = (t) => (t ? ` · ${clock(t)}` : '')
// Hora editable de una fila: undefined si no lleva. Al mover, solo si cambia.
const timeIn = (kind, i) => (kind === 'move' ? (i.newTime !== undefined && (i.newTime !== i.time || i.assumed) ? i.newTime : undefined) : ['events', 'habits', 'folders'].includes(kind) ? i.time : undefined)
const timerText = (i) => (i.timer ? tr(' · temporizador de {timer}', { timer: fmtDuration(i.timer) }) : '')

// Pendiente, la hora va aparte y se puede tocar (TimeChip); resuelta, va en el texto.
function rowDetail(kind, i, pending) {
  if (kind === 'events') return `${fmtOnceLong(i.date)}${pending ? '' : at(i.time)}${timerText(i)}${i.note ? ` · ${i.note}` : ''}`
  if (kind === 'habits') return i.habitKind ? i.monthlyLimit === DEFAULT_LIMIT ? tr('{i} · referencia editable, no es consejo médico{x}{x2}{i2}', { i: limitText(i), x: pending ? '' : at(i.time), x2: i.goal ? ` · ${i.goal}` : '', i2: timerText(i) }) : `${limitText(i)}${pending ? '' : at(i.time)}${i.goal ? ` · ${i.goal}` : ''}${timerText(i)}` : `${freqLabel(i.freq)}${pending ? '' : at(i.time)}${i.goal ? ` · ${i.goal}` : ''}${timerText(i)}`
  if (kind === 'folders') return `${whenText(i.freq)}${pending ? '' : at(i.time)}`
  if (kind === 'timer') return i.id ? i.prev && i.prev !== i.seconds ? tr('Ya está en tu lista · {freq} · ahora: {prev}', { freq: whenText(i.freq), prev: fmtDuration(i.prev) }) : tr('Ya está en tu lista · {freq}', { freq: whenText(i.freq) }) : i.prev && i.prev !== i.seconds ? tr('Evento nuevo · {freq} · ahora: {prev}', { freq: whenText(i.freq), prev: fmtDuration(i.prev) }) : tr('Evento nuevo · {freq}', { freq: whenText(i.freq) })
  if (kind === 'move') return tr('Ahora: {freq}{time}{x}', { freq: whenText(i.freq), time: at(i.time), x: i.newGoal !== i.goal && i.goal ? ` · ${i.goal}` : '' })
  // rename y delete
  const what = i.folder ? tr('Carpeta · {freq}', { freq: whenText(i.freq) }) : i.freq.type === 'once' ? tr('Evento · {date}', { date: fmtOnceLong(i.freq.date) }) : tr('Hábito · {freq}', { freq: freqLabel(i.freq) })
  return `${what}${i.goal ? ` · ${i.goal}` : ''}`
}

const whenText = (freq) => (freq.type === 'once' ? fmtOnceLong(freq.date) : freqLabel(freq))
const moveTarget = (i, pending) => pending && timeIn('move', i) !== undefined ? `${whenText(i.newFreq)}${i.newGoal && i.newGoal !== i.goal ? ` · ${i.newGoal}` : ''}` : i.newTime ? `${whenText(i.newFreq)}${at(i.newTime)}${i.newGoal && i.newGoal !== i.goal ? ` · ${i.newGoal}` : ''}` : i.time && i.newTime === '' ? tr('{newFreq} · sin hora{x}', { newFreq: whenText(i.newFreq), x: i.newGoal && i.newGoal !== i.goal ? ` · ${i.newGoal}` : '' }) : `${whenText(i.newFreq)}${i.newGoal && i.newGoal !== i.goal ? ` · ${i.newGoal}` : ''}`

// «→ nuevo valor» de las tarjetas de renombrar y mover.
function Change({ to, strong = false }) {
  return (
    <span className={`block break-words text-accent ${strong ? 'font-medium' : 'text-xs font-medium'}`}>
      <span aria-hidden="true">→ </span><span className="sr-only">{tr('Nuevo:')}{' '}</span>{to}
    </span>
  )
}

// Subtareas de una carpeta propuesta: desmarcables mientras está pendiente.
function SubtaskPicks({ item, pending, onToggle, onTime }) {
  if (!pending) return <p className="break-words pl-6 text-xs muted">{item.subs.filter((s) => s.include).map((s) => (s.time ? `${clock(s.time)} ${s.name}` : s.name)).join(', ')}</p>
  return (
    <ul className={`pl-6 ${item.include ? '' : 'opacity-50'}`} aria-label={tr('Subtareas de {name}', { name: item.name })}>
      {item.subs.map((s) => (
        <li key={s.key} className="flex items-start gap-1">
          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-lg px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-ink-800">
            <input type="checkbox" className="mt-0.5 check" checked={s.include && item.include} disabled={!item.include} onChange={() => onToggle(s.key)} />
            <span className={`min-w-0 break-words text-xs leading-5 ${s.include ? '' : 'line-through opacity-60'}`}>{s.name}{s.doubt && <span className={amber}>{' '}{tr('· no se lee bien, revísalo')}</span>}</span>
          </label>
          {s.time !== undefined && <TimeChip value={s.time} assumed={s.assumed} label={tr('Hora de {name}', { name: s.name })} onChange={(v) => onTime(s.key, v)} />}
        </li>
      ))}
      {item.subs.some((s) => s.assumed) && <li className={`px-1 pt-1 text-xs ${amber}`}>{tr('Supuse las horas con «?»: tócalas si no son.')}</li>}
    </ul>
  )
}

function NameEditor({ value, onApply, onCancel }) {
  const [name, setName] = useState(value)
  const [err, setErr] = useState('')
  const apply = () => {
    const text = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
    if (!text) return setErr(tr('Escribe un nombre.'))
    onApply(text)
  }
  return (
    <div className="space-y-2 px-1 py-1">
      <input aria-label={tr('Nombre')} autoFocus maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); apply() }
          if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onCancel() }
        }}
        className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600" />
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-2.5 py-1 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onCancel}>{tr('Descartar')}</button>
        <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1 text-xs font-medium hover:bg-accent/10" onClick={apply}>{tr('Aplicar')}</button>
      </div>
    </div>
  )
}

// ---------- Ingresos fijos y préstamos ----------

function financeTitle(items) {
  const fixed = items.find((i) => i.type === 'fixed')
  return fixed ? (fixed.id ? tr('Cambiar ingreso fijo') : tr('Nuevo ingreso fijo')) : tr('Préstamo recibido')
}

function FinanceRow({ item: i, pending, batch, preview, onToggle, onChange }) {
  const p = pending && i.include && i.type !== 'event' && preview ? preview(i) : null
  const name = i.title || i.name || i.description
  const money = (c) => formatMoney(c, i.currency)
  const text = (
    <span className="min-w-0 flex-1">
      <span className={`block break-words font-medium ${i.include ? '' : 'line-through opacity-60'}`}>{name}</span>
      {i.type === 'fixed' && (
        <>
          <span className="block text-xs muted">{i.id ? tr('Ahora: {prevDay} · {prevAmount}', { prevDay: paydayText(i.prevDay), prevAmount: money(i.prevAmount) }) : `${money(i.amount)} · ${paydayText(i.day)}`}</span>
          {i.id && <Change to={`${paydayText(i.day)} · ${money(i.amount)}`} />}
        </>
      )}
      {i.type === 'event' && <span className="block text-xs muted">{tr('Recordatorio en el Calendario · {date}{x}', { date: fmtOnceLong(i.date), x: i.note ? ` · ${i.note}` : '' })}</span>}
      {i.type === 'extra' && <span className="block text-xs muted"><span className="font-medium tabular-nums text-ok">+{money(i.amount)}</span>{' '}{tr('· Ingreso extra · {date}', { date: dateText(i.date) })}</span>}
      {i.type === 'debt' && <span className="block text-xs muted"><span className="font-medium tabular-nums">{money(i.amount)}</span>{' '}{pending ? tr('· Deuda en un solo pago, sin interés · vence {date}', { date: fmtOnceLong(i.date) }) : i.debtType === 'good' ? tr('· Deuda en un solo pago, sin interés · vence {date} · buena', { date: fmtOnceLong(i.date) }) : tr('· Deuda en un solo pago, sin interés · vence {date} · mala', { date: fmtOnceLong(i.date) })}</span>}
      {i.warning && pending && <span className="block text-xs text-warn">{i.warning}</span>}
    </span>
  )
  return (
    <li>
      {pending && batch ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
          <input type="checkbox" className="mt-1 check" checked={i.include} onChange={onToggle} aria-label={tr('Incluir {name}', { name })} />
          {text}
        </label>
      ) : <div className="flex items-start px-1 py-1">{text}</div>}
      {pending && i.include && i.type === 'debt' && (
        <div className="space-y-1.5 px-1 pb-1">
          <Segmented label={tr('Tipo de deuda')} options={DEBT_TYPES} value={i.debtType} onChange={(debtType) => onChange({ debtType })} />
          <p className="text-xs muted">{i.debtType === 'good' ? tr('Buena: financia algo que te devolverá dinero. Sus abonos cuentan en Ahorro / Inversión. Tasa, cuotas o inversión: edítala en Finanzas › Deudas.') : tr('Mala: consumo que no devuelve dinero. Sus abonos cuentan en Gustos. Tasa, cuotas o inversión: edítala en Finanzas › Deudas.')}</p>
        </div>
      )}
      {p && i.type === 'extra' && <IncomeEffect p={p} item={i} money={money} />}
      {p && i.type === 'fixed' && (
        <div className="mt-1 space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs dark:bg-ink-800">
          {p.next && <p>{tr('Próximo abono:')}{' '}<span className="font-medium">{dateText(p.next)}</span></p>}
          {p.notes.map((n) => <p key={n} className="text-warn">{n}</p>)}
          {(p.second || i.skipSecond) && (
            <label className="flex cursor-pointer items-center gap-2 pt-0.5">
              <input type="checkbox" className="check" checked={i.skipSecond}
                onChange={() => onChange(i.skipSecond ? { skipSecond: false, startDate: '' } : { skipSecond: true, startDate: p.nextMonth })} />{tr('Empezar el próximo mes')}</label>
          )}
        </div>
      )}
    </li>
  )
}

// Efecto de un ingreso extra en el disponible y en la base del presupuesto.
function IncomeEffect({ p, item, money }) {
  return (
    <div className="rounded-lg bg-slate-100 px-2.5 py-2 text-xs dark:bg-ink-800">
      <p className="tabular-nums">
        {p.current_period ? tr('Disponible') : tr('Disponible de {periodlabel}', { periodlabel: p.period_label })}: {money(p.available_before)} → <span className="font-medium">{money(p.available_after)}</span>
      </p>
      <p className="mt-0.5 muted">
        {p.budget_method} ({p.period_label}): {p.blocks.map((b) => `${b.label} +${money(b.delta)}`).join(' · ')}
      </p>
      {item.loan && <p className="mt-1 text-warn">{tr('Es dinero que devolverás, pero suma a la base del {budgetmethod} como cualquier ingreso extra.', { budgetmethod: p.budget_method })}</p>}
      {p.duplicate && !item.warning && <p className="mt-1 text-warn">{tr('Ya registraste uno igual ese día (mismo monto y concepto).')}</p>}
    </div>
  )
}

const dateText = (k) => (k === toKey(new Date()) ? tr('hoy, {k}', { k: fmtOnceLong(k) }) : fmtOnceLong(k))

// Monto y concepto editables de un ingreso o un gasto.
function MoneyEditor({ item, example, onApply, onCancel }) {
  const [amount, setAmount] = useState(centsToInput(item.amount))
  const [concept, setConcept] = useState(item.description)
  const [err, setErr] = useState('')
  const apply = () => {
    const cents = parseAmount(amount)
    if (cents == null || cents <= 0) return setErr(tr('Escribe un monto mayor a 0 (ej. 150 o 150.50).'))
    const text = concept.replace(/\s+/g, ' ').trim().slice(0, MAX_CONCEPT)
    if (!text) return setErr(tr('Escribe un concepto, p. ej. «{example}».', { example }))
    onApply({ amount: cents, description: text })
  }
  const input = 'w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600'

  return (
    <div className="space-y-2">
      <label className="block text-xs muted">{tr('Monto')}<input className={`${input} mt-1 tabular-nums`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
      </label>
      <label className="block text-xs muted">{tr('Concepto')}<input className={`${input} mt-1`} maxLength={MAX_CONCEPT} value={concept} onChange={(e) => setConcept(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply() } }} />
      </label>
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-2.5 py-1 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onCancel}>{tr('Descartar cambios')}</button>
        <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1 text-xs font-medium hover:bg-accent/10" onClick={apply}>{tr('Aplicar')}</button>
      </div>
    </div>
  )
}

function IncomeBody({ item, pending, editing, setEditing, preview, onChange }) {
  const money = (c) => formatMoney(c, item.currency)
  const p = pending && preview ? preview(item) : null
  if (editing) return <MoneyEditor item={item} example={tr('Venta')} onCancel={() => setEditing(false)} onApply={(v) => { onChange(v); setEditing(false) }} />

  return (
    <div className="space-y-1.5">
      <div className="flex items-start gap-2.5 px-1">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tabular-nums text-ok">+{money(item.amount)}</span>
          <span className="block break-words font-medium">{item.description}</span>
          <span className="block text-xs muted">{tr('Ingreso extra · {date}', { date: dateText(item.date) })}</span>
          {item.investmentId && <span className="block break-words text-xs muted">{tr('Retorno de «{investment}»{x}', { investment: item.investment, x: p?.investment ? `. ${p.investment.text}.` : '' })}</span>}
        </span>
        {pending && (
          <button type="button" onClick={() => setEditing(true)} className="icon-btn !h-8 !w-8" aria-label={tr('Editar monto y concepto')} title={tr('Editar monto y concepto')}>
            <Pencil size={14} />
          </button>
        )}
      </div>
      {p && <IncomeEffect p={p} item={{ loan: item.loan }} money={money} />}
    </div>
  )
}

const amber = 'text-warn'

// Por qué esta tarjeta espera. Las que borran ya lo dicen solas.
const whyText = (why, limit) => ({
  amount: tr('Llega a tu monto alto ({limit}): por eso te pido confirmar.', { limit }),
  source: tr('Hay una foto, voz, web o texto pegado de por medio: por eso te pido confirmar.'),
  rate: tr('Falta el tipo de cambio: escríbelo para confirmar.'),
}[why] || '')

function OperationBody({ kind, item: i, preview: p, pending, onChange }) {
  const [rate, setRate] = useState(i.rate ? rateText(i.rate) : '')
  const needsRate = pending && p && i.amount > 0 && i.currency !== p.base && !['remove', 'pause', 'resume'].includes(i.type)
  const change = (text) => { setRate(text); const r = parseRate(text) || 0; onChange({ rate: r, base: (r && convert(i.amount, r)) || 0 }) }
  return (
    <div className="space-y-2 px-1">
      <p className="break-words text-base font-semibold">{i.name}</p>
      {p?.rows.length > 0 && (
        <dl className="space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs tabular-nums dark:bg-ink-800">
          {p.rows.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="shrink-0 muted">{l}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>)}
        </dl>
      )}
      {needsRate && <label className="block text-xs muted">{tr('Tipo de cambio (1 {currency} en {base})', { currency: i.currency, base: p.base })}<input className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm tabular-nums dark:border-ink-600" inputMode="decimal" placeholder="3.75" value={rate} onChange={(e) => change(e.target.value)} /></label>}
      {pending && kind === 'sub' && ['create', 'edit'].includes(i.type) && <BlockPicker value={i.block} onChange={(block) => onChange({ block, warning: undefined })} />}
      {pending && kind === 'invest' && i.type === 'create' && (
        <label className="flex cursor-pointer items-start gap-2 text-xs"><input type="checkbox" className="check" checked={!!i.expense} onChange={() => onChange({ expense: !i.expense })} />{tr('Anotar también la compra como gasto')}</label>
      )}
      {pending && kind === 'invest' && i.type === 'remove' && <p className="text-xs muted">{tr('Sus ingresos y el gasto de la compra se quedan en Finanzas.')}</p>}
      {pending && i.warning && <p className={`text-xs ${amber}`}>{i.warning}</p>}
    </div>
  )
}

function GoalBody({ item: i, preview: p }) {
  const rows = [
    [tr('Tipo'), i.type === 'saving' ? tr('Ahorro') : tr('Objetivo con hábitos')],
    i.type === 'saving' ? [tr('Monto'), formatMoney(i.amount, i.currency)] : [i.habits.length === 1 ? tr('Hábito') : tr('Hábitos'), i.habits.map((h) => h.name).join(', ')],
    ...(i.tag ? [[tr('Solo con la etiqueta'), i.tag]] : []),
    [tr('Fecha límite'), p ? trn(p.days, '{targetDate} · queda 1 día', '{targetDate} · quedan {n} días', { targetDate: fmtOnceLong(i.targetDate) }) : `${fmtOnceLong(i.targetDate)}`],
  ]
  return (
    <div className="space-y-1.5 px-1">
      <p className="break-words text-base font-semibold">{i.title}</p>
      <dl className="space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs tabular-nums dark:bg-ink-800">
        {rows.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="shrink-0 muted">{l}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>)}
      </dl>
      {p?.error && <p className={`text-xs ${amber}`}>{p.error}</p>}
      {p && <p className="text-xs muted">{p.rule}</p>}
    </div>
  )
}

// p: foodCard (lib/dipas/feeding.js)
function FoodBody({ items, preview: p, pending, editing, setEditing, onToggle, onChange }) {
  return (
    <div className="space-y-2 px-1">
      <ul className="space-y-1.5">
        {items.map((i) => editing === i.key && pending ? (
          <li key={i.key}><FoodEditor item={i} onCancel={() => setEditing(false)} onApply={(v) => { onChange(i.key, v); setEditing(false) }} /></li>
        ) : (
          <li key={i.key} className="flex items-start gap-2">
            <label className={`flex min-w-0 flex-1 items-start gap-2.5 ${pending && items.length > 1 ? 'cursor-pointer' : ''}`}>
              {pending && items.length > 1 && <input type="checkbox" className="mt-0.5 check" checked={i.include} onChange={() => onToggle(i.key)} />}
              <span className={`min-w-0 flex-1 ${i.include ? '' : 'line-through opacity-60'}`}>
                <span className="block break-words font-medium">{i.name}{i.amount && <span className="font-normal muted"> · {i.amount}</span>}</span>
                <span className="block text-xs tabular-nums muted">{macrosText(i)}</span>
              </span>
            </label>
            {pending && <button type="button" onClick={() => setEditing(i.key)} className="icon-btn !h-8 !w-8 shrink-0" aria-label={tr('Corregir {name}', { name: i.name })} title={tr('Corregir')}><Pencil size={14} /></button>}
          </li>
        ))}
      </ul>
      {pending && items.some((i) => i.est && i.include) && <p className={`text-xs ${amber}`}>{tr('Las cifras son una estimación: corrígelas si las conoces.')}</p>}
      {p?.error ? <p className={`text-xs ${amber}`}>{p.error}</p> : p && (
        <p className="rounded-lg bg-slate-100 px-2.5 py-2 text-xs tabular-nums dark:bg-ink-800">
          {tr('Hoy quedaría en {kcal} y {protein} de proteína.', { kcal: kcal(p.after.kcal), protein: grams(p.after.protein) })}
          {p.left && ` ${p.left.protein > 0 ? tr('Te faltarían {left} de proteína.', { left: grams(p.left.protein) }) : tr('Llegarías a tu meta de proteína.')}`}
        </p>
      )}
    </div>
  )
}

const FOOD_NUMS = [['kcal', () => tr('Calorías (kcal)')], ['protein', () => tr('Proteínas (g)')], ['carbs', () => tr('Carbohidratos (g)')], ['fat', () => tr('Grasas (g)')]]
function FoodEditor({ item, onApply, onCancel }) {
  const [f, setF] = useState(() => ({ name: item.name, ...Object.fromEntries(FOOD_NUMS.map(([k]) => [k, fmtDec(item[k])])) }))
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const apply = () => {
    const v = { name: f.name.replace(/\s+/g, ' ').trim(), ...Object.fromEntries(FOOD_NUMS.map(([k]) => [k, numOf(f[k])])) }
    const bad = itemError(v)
    if (bad) return setErr(bad)
    onApply({ ...v, kcal: Math.round(v.kcal), protein: v.protein || 0, carbs: v.carbs || 0, fat: v.fat || 0 })
  }
  const input = 'mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600'
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); apply() } }
  return (
    <div className="space-y-2">
      <label className="block text-xs muted">{tr('Qué comiste')}<input autoFocus className={input} maxLength={MAX_NAME} value={f.name} onChange={set('name')} onKeyDown={enter} /></label>
      <div className="grid grid-cols-2 gap-2">
        {FOOD_NUMS.map(([k, label]) => <label key={k} className="block text-xs muted">{label()}<input className={`${input} tabular-nums`} inputMode="decimal" maxLength={6} value={f[k]} onChange={set(k)} onKeyDown={enter} /></label>)}
      </div>
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-2.5 py-1 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onCancel}>{tr('Descartar cambios')}</button>
        <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1 text-xs font-medium hover:bg-accent/10" onClick={apply}>{tr('Aplicar')}</button>
      </div>
    </div>
  )
}

function FoodBaseBody({ item: i, preview: p }) {
  const kg = (n) => tr('{weight} kg', { weight: fmtDec(n) })
  const rows = [
    ...(i.weight != null ? [[tr('Peso'), `${kg(i.prevWeight)} → ${kg(i.weight)}`]] : []),
    ...(i.goal ? [[tr('Objetivo'), `${goalName(i.prevGoal)} → ${goalName(i.goal)}`]] : []),
    ...(p?.after ? [[tr('Meta diaria estimada'), `${p.before ? `${kcal(p.before.kcal)} → ` : ''}${kcal(p.after.kcal)}`], [tr('Proteínas al día'), `${p.before ? `${grams(p.before.protein)} → ` : ''}${grams(p.after.protein)}`]] : []),
  ]
  return (
    <div className="space-y-1.5 px-1">
      <dl className="space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs tabular-nums dark:bg-ink-800">
        {rows.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="shrink-0 muted">{l}</dt><dd className="min-w-0 text-right">{v}</dd></div>)}
      </dl>
      {p?.error && <p className={`text-xs ${amber}`}>{p.error}</p>}
      {p?.jump && <p className={`text-xs ${amber}`}>{tr('Cambia mucho respecto al último peso: comprueba que esté bien escrito.')}</p>}
      {p && !p.error && <p className="text-xs muted">{tr('Cambia la meta de hoy en adelante. Los días pasados no cambian.')}</p>}
    </div>
  )
}

function DebtBody({ item, preview: p }) {
  return (
    <div className="space-y-1 px-1">
      <p className="text-base font-semibold tabular-nums">−{formatMoney(item.amount, item.currency)}</p>
      <p className="break-words font-medium">{item.name}</p>
      <p className="text-xs muted">{p?.block ? tr('Abono · {date} · se registra como gasto en {block}', { date: dateText(item.date), block: p.block }) : tr('Abono · {date}', { date: dateText(item.date) })}</p>
      {p?.error && <p className={`text-xs ${amber}`}>{p.error}</p>}
      {p?.baseText && <p className="text-xs muted">{tr('Equivale a {baseText}', { baseText: p.baseText })}</p>}
      {p?.rows && (
        <dl className="space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs tabular-nums dark:bg-ink-800">
          {p.rows.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="muted">{l}</dt><dd className="text-right">{v}</dd></div>)}
        </dl>
      )}
    </div>
  )
}

function InvestmentBody({ item, preview: p, pending }) {
  const money = (c) => formatMoney(c, item.currency)
  return (
    <div className="space-y-1 px-1">
      <p className="break-words font-medium">{item.name}</p>
      <p className="text-xs muted">{tr('Cobrado al terminar: {proceeds} · {date}', { proceeds: money(item.proceeds), date: dateText(item.date) })}</p>
      {p && <p className="text-xs muted tabular-nums">{tr('Costo {cost} · devuelto antes {returned}', { cost: money(p.cost), returned: money(p.returned) })}</p>}
      {p && <Outcome result={p.result} text={p.text} className="text-sm" />}
      {pending && !p && <p className={`text-xs ${amber}`}>{tr('Esa inversión ya no está activa.')}</p>}
      {pending && p && item.proceeds > 0 && <p className="text-xs muted">{tr('Lo cobrado se registra también como ingreso extra.')}</p>}
    </div>
  )
}

function ExpenseBody({ item, pending, editing, setEditing, preview, finance, onChange }) {
  const money = (c) => formatMoney(c, item.currency)
  const p = pending && preview ? preview(item, 'expense') : null
  // Lo que toca el usuario deja de ser una sugerencia.
  const apply = (v) => {
    const { suggested, ...rest } = item
    onChange({ ...rest, ...v, suggested: v.amount === item.amount ? suggested : undefined })
    setEditing(false)
  }
  if (editing) return <MoneyEditor item={item} example={tr('Taxi')} onCancel={() => setEditing(false)} onApply={apply} />
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2.5 px-1">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tabular-nums">−{money(item.amount)}</span>
          <span className="block break-words font-medium">{item.description}</span>
          <span className="block text-xs muted">{tr('Gasto · {date}{x}', { date: dateText(item.date), x: !pending && item.block ? ` · ${[blockOf(item.block).label, item.tag].filter(Boolean).join(' · ')}` : '' })}</span>
          {item.suggested && pending && <span className={`block text-xs ${amber}`}>{tr('{suggested} Edítalo si no fue eso.', { suggested: item.suggested })}</span>}
        </span>
        {pending && (
          <button type="button" onClick={() => setEditing(true)} className="icon-btn !h-8 !w-8" aria-label={tr('Editar monto y concepto')} title={tr('Editar monto y concepto')}>
            <Pencil size={14} />
          </button>
        )}
      </div>
      {pending && (
        <div className="space-y-3 px-1">
          <BlockPicker value={item.block} onChange={(block) => onChange({ block, warning: undefined })} />
          {item.warning && <p className={`text-xs ${amber}`}>{item.warning}</p>}
          <TagField finance={finance} block={item.block} value={item.tag} onChange={(tag) => onChange({ tag })} />
        </div>
      )}
      {p && (
        <div className="space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs dark:bg-ink-800">
          <p className="tabular-nums">{p.current_period ? tr('Disponible') : tr('Disponible de {periodlabel}', { periodlabel: p.period_label })}: {money(p.available_before)} → <span className="font-medium">{money(p.available_after)}</span></p>
          {p.block && <p className="tabular-nums muted">{tr('{label} ({pct} %), libre: {freebefore} → {freeafter}', { label: p.block.label, pct: p.block.pct, freebefore: money(p.block.free_before), freeafter: money(p.block.free_after) })}</p>}
          {p.warnings.map((w) => <p key={w} className={amber}>{w}</p>)}
        </div>
      )}
    </div>
  )
}

// Cierre de un mes o cambio del día de cierre, con las cifras de ahora.
function StatsBody({ item: i, pending, preview }) {
  const p = pending && preview ? preview(i, 'stats') : null
  if (p?.error) return <p className={`px-1 text-xs ${amber}`}>{p.error}</p>
  if (i.type === 'day') {
    return (
      <div className="space-y-1 px-1">
        <p className="text-xs muted">{tr('Ahora: {prevDay}', { prevDay: closingDayText(i.prevDay) })}</p>
        <Change to={closingDayText(i.day)} strong />
        {p && <p className="text-xs muted">{tr('El periodo en curso pasa a ir del {start} al {end}. Los meses ya cerrados no cambian.', { start: dayText(p.period.start), end: dayText(p.period.end) })}</p>}
        {p?.due && <p className={`text-xs ${amber}`}>{tr('Quedará {month} por cerrar.', { month: monthName(p.due.month) })}</p>}
      </div>
    )
  }
  const pct = p ? p.closing.pct : i.pct
  return (
    <div className="space-y-1 px-1">
      <p className="text-base font-semibold tabular-nums">{i.recalc && p?.old ? `${p.old.pct} % → ` : ''}{pct} %</p>
      <p className="text-xs">{rangeOf(pct).phrase}</p>
      {p && <p className="text-xs muted">{i.scope ? tr('Plan {split}, del {start} al {end}.', { split: splitText(p.closing.split), start: dayText(p.closing.start), end: dayText(p.closing.end) }) : tr('{done} de {total} cumplidos, del {start} al {end}.', { done: p.closing.done, total: p.closing.total, start: dayText(p.closing.start), end: dayText(p.closing.end) })}</p>}
      {pending && <p className={`text-xs ${i.recalc ? amber : 'muted'}`}>{i.recalc ? tr('Vuelve a calcular la nota con los datos de ahora y reemplaza la anterior.') : tr('Guarda la nota tal como está: lo que cambies después no la altera.')}</p>}
    </div>
  )
}

function FixedExpenseRow({ item: i, pending, batch, preview, onToggle }) {
  const p = pending && preview ? preview(i, 'delete_fixed') : null
  const text = (
    <span className="min-w-0 flex-1">
      <span className={`block break-words font-medium ${i.include ? '' : 'line-through opacity-60'}`}>{i.name}</span>
      <span className="block text-xs muted">{formatMoney(i.amount, i.currency)} · {paydayText(i.day)}{i.place ? ` · ${i.place}` : ''}{i.active ? '' : tr(' · pausado')}</span>
      {p?.missing && <span className={`block text-xs ${amber}`}>{tr('Ya no existe: no se borrará nada.')}</span>}
      {p?.changed && <span className={`block text-xs ${amber}`}>{tr('Cambió desde la propuesta (ahora: {changed}): no se borrará.', { changed: p.changed })}</span>}
      {p && !p.missing && !p.changed && (
        <span className="block text-xs">
          {p.next ? tr('El próximo cargo ({next}) y los siguientes ya no se harán.', { next: fmtOnceLong(p.next) }) : tr('No tiene próximos cargos.')}
          {p.registered > 0 && trn(p.registered, ' El cargo ya registrado se conserva en el historial.', ' Los {n} cargos ya registrados se conservan en el historial.')}
        </span>
      )}
    </span>
  )
  return (
    <li>
      {pending && batch ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
          <input type="checkbox" className="mt-1 check check-danger" checked={i.include} onChange={onToggle} aria-label={tr('Eliminar {name}', { name: i.name })} />
          {text}
        </label>
      ) : <div className="flex items-start px-1 py-1">{text}</div>}
    </li>
  )
}
