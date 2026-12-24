import { useEffect, useId, useRef, useState } from 'react'
import { CalendarClock, CalendarPlus, ChartNoAxesColumn, Check, Clock, FolderPlus, ListPlus, Pencil, PencilLine, Receipt, Target, Trash2, Wallet, X } from 'lucide-react'
import { colorOf, fmtOnceLong, freqLabel } from '../../lib/habits.js'
import { blockOf, centsToInput, formatMoney, parseAmount } from '../../lib/finance.js'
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

const MAX_CONCEPT = 60
const MAX_NAME = 60
// Campo con el nombre editable de cada tipo de tarjeta (las de mover y borrar no cambian nombres).
const NAME_FIELD = { events: 'title', habits: 'name', rename: 'newName', folders: 'name' }

// Tarjeta de confirmación de una propuesta de Dipas. Nada se guarda ni se borra hasta pulsar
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
//  - goal: meta nueva, con tipo, monto o hábitos y fecha límite.
//  - debt: abono a una deuda, con cuotas, saldo y próxima fecha antes y después.
//  - finance: ingreso fijo nuevo o cambiado, y préstamo con su recordatorio (elementos independientes).
// Lo que se edita en la tarjeta (casillas, nombres, monto) se guarda en el mensaje con onEdit, así una
// corrección escrita en el chat («pásalo para mañana») parte de lo que se ve.
// preview(item, kind): efecto previsto en Finanzas (calculado en código con los datos actuales).
// finance: para sugerir las etiquetas ya usadas en un gasto.
export default function ProposalCard({ msg, onResolve, onEdit, preview, finance }) {
  const items = msg.items
  const setItems = (fn) => onEdit(msg.id, fn(items))
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false) // true (ingreso) o la clave de la fila en edición
  const titleId = useId()
  const noteId = useId()
  const cancelRef = useRef(null)
  const pending = msg.status === 'pending'
  const kind = msg.kind
  const destructive = kind === 'delete' || kind === 'delete_fixed'
  const batch = items.length > 1
  const chosen = items.filter((i) => i.include).length

  // Borrado recién propuesto: el foco va a Cancelar (la opción segura), no a Confirmar.
  useEffect(() => {
    if (destructive && pending && Date.now() - (msg.ts || 0) < 10000) cancelRef.current?.focus({ preventScroll: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (key) => { setError(''); setItems((list) => list.map((i) => (i.key === key ? { ...i, include: !i.include } : i))) }
  const patch = (key, fn) => { setError(''); setItems((list) => list.map((i) => (i.key === key ? { ...i, ...fn(i) } : i))) }
  const resolve = (confirm) => {
    const r = onResolve(msg.id, confirm, items)
    if (r && !r.ok && r.error) setError(r.error)
  }

  // Cambiar una hora la confirma: deja de ser una suposición.
  const settle = ({ assumed: _a, ...i }, field, v) => ({ ...i, [field]: v })
  const retime = (key, v, sub) => {
    setError('')
    setItems((list) => list.map((i) => (i.key !== key ? i : sub ? { ...i, subs: i.subs.map((s) => (s.key === sub ? settle(s, 'time', v) : s)) } : settle(i, kind === 'move' ? 'newTime' : 'time', v))))
  }

  const shown = items
  const Icon = kind === 'events' ? CalendarPlus : kind === 'habits' ? ListPlus : kind === 'rename' ? PencilLine : kind === 'move' ? CalendarClock : destructive ? Trash2 : kind === 'expense' ? Receipt : kind === 'folders' ? FolderPlus : kind === 'timer' ? Clock : kind === 'stats' ? ChartNoAxesColumn : kind === 'goal' ? Target : Wallet
  const title = {
    events: batch ? `Agendar ${items.length} actividades` : 'Agendar',
    habits: `Agregar a Hábitos${batch ? ` (${items.length})` : ''}`,
    folders: `${items.every((i) => i.action === 'update') ? 'Agregar a la carpeta' : batch ? 'Crear carpetas' : 'Crear carpeta'}${batch ? ` (${items.length})` : ''}`,
    timer: 'Poner temporizador',
    rename: items[0]?.folder ? 'Renombrar carpeta' : items[0]?.freq?.type === 'once' ? 'Renombrar evento' : 'Renombrar hábito',
    move: batch ? `Mover ${items.length} elementos` : items[0]?.freq?.type === 'once' ? 'Mover evento' : 'Cambiar días del hábito',
    delete: batch ? `Eliminar ${items.length} elementos` : items[0]?.freq?.type === 'once' && !items[0].folder ? 'Eliminar evento' : items[0]?.folder ? 'Eliminar carpeta' : 'Eliminar hábito',
    income: items[0]?.loan ? 'Agregar dinero prestado' : items[0]?.investmentId ? 'Registrar retorno de inversión' : 'Registrar ingreso adicional',
    expense: 'Registrar gasto',
    investment: 'Terminar inversión',
    debt: 'Registrar abono a una deuda',
    goal: 'Crear meta',
    delete_fixed: batch ? `Eliminar ${items.length} gastos fijos` : 'Eliminar gasto fijo',
    finance: financeTitle(items),
    stats: items[0]?.type === 'day' ? 'Cambiar día de cierre' : `${items[0]?.recalc ? 'Recalcular' : 'Cerrar'} ${items[0]?.month ? monthName(items[0].month) : ''}${items[0]?.scope ? ' · Finanzas' : ''}`,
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
      ) : kind === 'goal' ? (
        <GoalBody item={items[0]} preview={pending && preview ? preview(items[0], 'goal') : null} />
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
                      aria-label={`${destructive ? 'Eliminar' : 'Incluir'} ${name}`} />
                    {body}
                  </label>
                ) : (
                  <div className="flex min-w-0 flex-1 items-start gap-2.5 px-1 py-1">{body}</div>
                )}
                {pending && field && (
                  <button type="button" onClick={() => setEditing(i.key)} className="icon-btn !h-8 !w-8 shrink-0" aria-label={`Editar nombre: ${i[field]}`} title="Editar nombre">
                    <Pencil size={14} />
                  </button>
                )}
                </div>
                {pending && timeIn(kind, i) !== undefined && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6 pt-1">
                    <TimeChip value={timeIn(kind, i)} assumed={i.assumed} label={`Hora de ${name}`} onChange={(v) => retime(i.key, v)} />
                    {i.assumed && <span className={`text-xs ${amber}`}>Supuse esta hora: tócala si no es.</span>}
                  </div>
                )}
                {kind === 'folders' && (
                  <SubtaskPicks item={i} pending={pending} onTime={(k, v) => retime(i.key, v, k)} onToggle={(k) => patch(i.key, (x) => ({ subs: x.subs.map((s) => (s.key === k ? { ...s, include: !s.include } : s)) }))} />
                )}
                {kind === 'timer' && pending && i.now && (
                  <label className="flex cursor-pointer items-center gap-2 px-1 pt-1 text-xs">
                    <input type="checkbox" className="check" checked={i.start} onChange={() => patch(i.key, (x) => ({ start: !x.start }))} />
                    Empezar la cuenta atrás al confirmar
                  </label>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {destructive && pending && <p id={noteId} className="mt-2 text-xs muted">Esta acción no se puede deshacer.</p>}
      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}

      {pending ? (
        <div className="mt-3 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={() => resolve(false)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700">
            <X size={14} />Cancelar
          </button>
          <button type="button" onClick={() => resolve(true)} disabled={!chosen || !!editing}
            aria-label={destructive ? `Confirmar eliminación${batch ? ` de ${chosen}` : ''}` : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${destructive ? 'btn-danger' : 'btn-primary'}`}>
            {destructive ? <Trash2 size={14} strokeWidth={2.25} /> : <Check size={14} strokeWidth={2.5} />}
            Confirmar{batch ? ` (${chosen})` : ''}
          </button>
        </div>
      ) : (
        <p className={`mt-2 flex items-center gap-1.5 text-xs ${msg.status === 'confirmed' ? 'text-ok' : 'muted'}`}>
          {msg.status === 'confirmed' ? <Check size={14} /> : <X size={14} />}{msg.resultText || (msg.status === 'confirmed' ? 'Confirmado.' : 'Cancelado.')}
        </p>
      )}
    </div>
  )
}

const clock = (t) => fmtTime(t, readFormat())
const at = (t) => (t ? ` · ${clock(t)}` : '')
// Hora editable de una fila: undefined si no lleva. Al mover, solo si cambia.
const timeIn = (kind, i) => (kind === 'move' ? (i.newTime !== undefined && (i.newTime !== i.time || i.assumed) ? i.newTime : undefined) : ['events', 'habits', 'folders'].includes(kind) ? i.time : undefined)
const timerText = (i) => (i.timer ? ` · temporizador de ${fmtDuration(i.timer)}` : '')

// Pendiente, la hora va aparte y se puede tocar (TimeChip); resuelta, va en el texto.
function rowDetail(kind, i, pending) {
  if (kind === 'events') return `${fmtOnceLong(i.date)}${pending ? '' : at(i.time)}${timerText(i)}${i.note ? ` · ${i.note}` : ''}`
  if (kind === 'habits') return `${i.habitKind ? `${limitText(i)}${i.monthlyLimit === DEFAULT_LIMIT ? ' · referencia editable, no es consejo médico' : ''}` : freqLabel(i.freq)}${pending ? '' : at(i.time)}${i.goal ? ` · ${i.goal}` : ''}${timerText(i)}`
  if (kind === 'folders') return `${whenText(i.freq)}${pending ? '' : at(i.time)}`
  if (kind === 'timer') return `${i.id ? `Ya está en tu lista · ${whenText(i.freq)}` : `Evento nuevo · ${whenText(i.freq)}`}${i.prev && i.prev !== i.seconds ? ` · ahora: ${fmtDuration(i.prev)}` : ''}`
  if (kind === 'move') return `Ahora: ${whenText(i.freq)}${at(i.time)}${i.newGoal !== i.goal && i.goal ? ` · ${i.goal}` : ''}`
  // rename y delete
  const what = i.folder ? `Carpeta · ${whenText(i.freq)}` : i.freq.type === 'once' ? `Evento · ${fmtOnceLong(i.freq.date)}` : `Hábito · ${freqLabel(i.freq)}`
  return `${what}${i.goal ? ` · ${i.goal}` : ''}`
}

const whenText = (freq) => (freq.type === 'once' ? fmtOnceLong(freq.date) : freqLabel(freq))
const moveTarget = (i, pending) => `${whenText(i.newFreq)}${pending && timeIn('move', i) !== undefined ? '' : i.newTime ? at(i.newTime) : i.time && i.newTime === '' ? ' · sin hora' : ''}${i.newGoal && i.newGoal !== i.goal ? ` · ${i.newGoal}` : ''}`

// «→ nuevo valor» de las tarjetas de renombrar y mover.
function Change({ to, strong = false }) {
  return (
    <span className={`block break-words text-accent ${strong ? 'font-medium' : 'text-xs font-medium'}`}>
      <span aria-hidden="true">→ </span><span className="sr-only">Nuevo: </span>{to}
    </span>
  )
}

// Subtareas de una carpeta propuesta: desmarcables mientras está pendiente.
function SubtaskPicks({ item, pending, onToggle, onTime }) {
  if (!pending) return <p className="break-words pl-6 text-xs muted">{item.subs.filter((s) => s.include).map((s) => (s.time ? `${clock(s.time)} ${s.name}` : s.name)).join(', ')}</p>
  return (
    <ul className={`pl-6 ${item.include ? '' : 'opacity-50'}`} aria-label={`Subtareas de ${item.name}`}>
      {item.subs.map((s) => (
        <li key={s.key} className="flex items-start gap-1">
          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-lg px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-ink-800">
            <input type="checkbox" className="mt-0.5 check" checked={s.include && item.include} disabled={!item.include} onChange={() => onToggle(s.key)} />
            <span className={`min-w-0 break-words text-xs leading-5 ${s.include ? '' : 'line-through opacity-60'}`}>{s.name}{s.doubt && <span className={amber}> · no se lee bien, revísalo</span>}</span>
          </label>
          {s.time !== undefined && <TimeChip value={s.time} assumed={s.assumed} label={`Hora de ${s.name}`} onChange={(v) => onTime(s.key, v)} />}
        </li>
      ))}
      {item.subs.some((s) => s.assumed) && <li className={`px-1 pt-1 text-xs ${amber}`}>Supuse las horas con «?»: tócalas si no son.</li>}
    </ul>
  )
}

function NameEditor({ value, onApply, onCancel }) {
  const [name, setName] = useState(value)
  const [err, setErr] = useState('')
  const apply = () => {
    const text = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
    if (!text) return setErr('Escribe un nombre.')
    onApply(text)
  }
  return (
    <div className="space-y-2 px-1 py-1">
      <input aria-label="Nombre" autoFocus maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); apply() }
          if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onCancel() }
        }}
        className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600" />
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-2.5 py-1 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onCancel}>Descartar</button>
        <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1 text-xs font-medium hover:bg-accent/10" onClick={apply}>Aplicar</button>
      </div>
    </div>
  )
}

// ---------- Ingresos fijos y préstamos ----------

function financeTitle(items) {
  const fixed = items.find((i) => i.type === 'fixed')
  return fixed ? (fixed.id ? 'Cambiar ingreso fijo' : 'Nuevo ingreso fijo') : 'Préstamo recibido'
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
          <span className="block text-xs muted">{i.id ? `Ahora: ${paydayText(i.prevDay)} · ${money(i.prevAmount)}` : `${money(i.amount)} · ${paydayText(i.day)}`}</span>
          {i.id && <Change to={`${paydayText(i.day)} · ${money(i.amount)}`} />}
        </>
      )}
      {i.type === 'event' && <span className="block text-xs muted">Recordatorio en el Calendario · {fmtOnceLong(i.date)}{i.note ? ` · ${i.note}` : ''}</span>}
      {i.type === 'extra' && <span className="block text-xs muted"><span className="font-medium tabular-nums text-ok">+{money(i.amount)}</span> · Ingreso extra · {dateText(i.date)}</span>}
      {i.type === 'debt' && <span className="block text-xs muted"><span className="font-medium tabular-nums">{money(i.amount)}</span> · Deuda en un solo pago, sin interés · vence {fmtOnceLong(i.date)}{pending ? '' : ` · ${i.debtType === 'good' ? 'buena' : 'mala'}`}</span>}
      {i.warning && pending && <span className="block text-xs text-warn">{i.warning}</span>}
    </span>
  )
  return (
    <li>
      {pending && batch ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
          <input type="checkbox" className="mt-1 check" checked={i.include} onChange={onToggle} aria-label={`Incluir ${name}`} />
          {text}
        </label>
      ) : <div className="flex items-start px-1 py-1">{text}</div>}
      {pending && i.include && i.type === 'debt' && (
        <div className="space-y-1.5 px-1 pb-1">
          <Segmented label="Tipo de deuda" options={DEBT_TYPES} value={i.debtType} onChange={(debtType) => onChange({ debtType })} />
          <p className="text-xs muted">{i.debtType === 'good' ? 'Buena: financia algo que te devolverá dinero. Sus abonos cuentan en Ahorro / Inversión.' : 'Mala: consumo que no devuelve dinero. Sus abonos cuentan en Gustos.'} Tasa, cuotas o inversión: edítala en Finanzas › Deudas.</p>
        </div>
      )}
      {p && i.type === 'extra' && <IncomeEffect p={p} item={i} money={money} />}
      {p && i.type === 'fixed' && (
        <div className="mt-1 space-y-0.5 rounded-lg bg-slate-100 px-2.5 py-2 text-xs dark:bg-ink-800">
          {p.next && <p>Próximo abono: <span className="font-medium">{dateText(p.next)}</span></p>}
          {p.notes.map((n) => <p key={n} className="text-warn">{n}</p>)}
          {(p.second || i.skipSecond) && (
            <label className="flex cursor-pointer items-center gap-2 pt-0.5">
              <input type="checkbox" className="check" checked={i.skipSecond}
                onChange={() => onChange(i.skipSecond ? { skipSecond: false, startDate: '' } : { skipSecond: true, startDate: p.nextMonth })} />
              Empezar el próximo mes
            </label>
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
        {p.current_period ? 'Disponible' : `Disponible de ${p.period_label}`}: {money(p.available_before)} → <span className="font-medium">{money(p.available_after)}</span>
      </p>
      <p className="mt-0.5 muted">
        {p.budget_method} ({p.period_label}): {p.blocks.map((b) => `${b.label} +${money(b.delta)}`).join(' · ')}
      </p>
      {item.loan && <p className="mt-1 text-warn">Es dinero que devolverás, pero suma a la base del {p.budget_method} como cualquier ingreso extra.</p>}
      {p.duplicate && !item.warning && <p className="mt-1 text-warn">Ya registraste uno igual ese día (mismo monto y concepto).</p>}
    </div>
  )
}

const dateText = (k) => (k === toKey(new Date()) ? `hoy, ${fmtOnceLong(k)}` : fmtOnceLong(k))

// Monto y concepto editables de un ingreso o un gasto.
function MoneyEditor({ item, example, onApply, onCancel }) {
  const [amount, setAmount] = useState(centsToInput(item.amount))
  const [concept, setConcept] = useState(item.description)
  const [err, setErr] = useState('')
  const apply = () => {
    const cents = parseAmount(amount)
    if (cents == null || cents <= 0) return setErr('Escribe un monto mayor a 0 (ej. 150 o 150.50).')
    const text = concept.replace(/\s+/g, ' ').trim().slice(0, MAX_CONCEPT)
    if (!text) return setErr(`Escribe un concepto, p. ej. «${example}».`)
    onApply({ amount: cents, description: text })
  }
  const input = 'w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600'

  return (
    <div className="space-y-2">
      <label className="block text-xs muted">Monto
        <input className={`${input} mt-1 tabular-nums`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
      </label>
      <label className="block text-xs muted">Concepto
        <input className={`${input} mt-1`} maxLength={MAX_CONCEPT} value={concept} onChange={(e) => setConcept(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply() } }} />
      </label>
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-2.5 py-1 text-xs muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={onCancel}>Descartar cambios</button>
        <button type="button" className="rounded-lg border border-accent/50 px-2.5 py-1 text-xs font-medium hover:bg-accent/10" onClick={apply}>Aplicar</button>
      </div>
    </div>
  )
}

function IncomeBody({ item, pending, editing, setEditing, preview, onChange }) {
  const money = (c) => formatMoney(c, item.currency)
  const p = pending && preview ? preview(item) : null
  if (editing) return <MoneyEditor item={item} example="Venta" onCancel={() => setEditing(false)} onApply={(v) => { onChange(v); setEditing(false) }} />

  return (
    <div className="space-y-1.5">
      <div className="flex items-start gap-2.5 px-1">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tabular-nums text-ok">+{money(item.amount)}</span>
          <span className="block break-words font-medium">{item.description}</span>
          <span className="block text-xs muted">Ingreso extra · {dateText(item.date)}</span>
          {item.investmentId && <span className="block break-words text-xs muted">Retorno de «{item.investment}»{p?.investment ? `. ${p.investment.text}.` : ''}</span>}
        </span>
        {pending && (
          <button type="button" onClick={() => setEditing(true)} className="icon-btn !h-8 !w-8" aria-label="Editar monto y concepto" title="Editar monto y concepto">
            <Pencil size={14} />
          </button>
        )}
      </div>
      {p && <IncomeEffect p={p} item={{ loan: item.loan }} money={money} />}
    </div>
  )
}

const amber = 'text-warn'

function GoalBody({ item: i, preview: p }) {
  const rows = [
    ['Tipo', i.type === 'saving' ? 'Ahorro' : 'Objetivo con hábitos'],
    i.type === 'saving' ? ['Monto', formatMoney(i.amount, i.currency)] : [i.habits.length === 1 ? 'Hábito' : 'Hábitos', i.habits.map((h) => h.name).join(', ')],
    ...(i.tag ? [['Solo con la etiqueta', i.tag]] : []),
    ['Fecha límite', `${fmtOnceLong(i.targetDate)}${p ? ` · ${p.days === 1 ? 'queda 1 día' : `quedan ${p.days} días`}` : ''}`],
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

function DebtBody({ item, preview: p }) {
  return (
    <div className="space-y-1 px-1">
      <p className="text-base font-semibold tabular-nums">−{formatMoney(item.amount, item.currency)}</p>
      <p className="break-words font-medium">{item.name}</p>
      <p className="text-xs muted">Abono · {dateText(item.date)}{p?.block ? ` · se registra como gasto en ${p.block}` : ''}</p>
      {p?.error && <p className={`text-xs ${amber}`}>{p.error}</p>}
      {p?.baseText && <p className="text-xs muted">Equivale a {p.baseText}</p>}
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
      <p className="text-xs muted">Cobrado al terminar: {money(item.proceeds)} · {dateText(item.date)}</p>
      {p && <p className="text-xs muted tabular-nums">Costo {money(p.cost)} · devuelto antes {money(p.returned)}</p>}
      {p && <Outcome result={p.result} text={p.text} className="text-sm" />}
      {pending && !p && <p className={`text-xs ${amber}`}>Esa inversión ya no está activa.</p>}
      {pending && p && item.proceeds > 0 && <p className="text-xs muted">Lo cobrado se registra también como ingreso extra.</p>}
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
  if (editing) return <MoneyEditor item={item} example="Taxi" onCancel={() => setEditing(false)} onApply={apply} />
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2.5 px-1">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold tabular-nums">−{money(item.amount)}</span>
          <span className="block break-words font-medium">{item.description}</span>
          <span className="block text-xs muted">Gasto · {dateText(item.date)}{!pending && item.block ? ` · ${[blockOf(item.block).label, item.tag].filter(Boolean).join(' · ')}` : ''}</span>
          {item.suggested && pending && <span className={`block text-xs ${amber}`}>{item.suggested} Edítalo si no fue eso.</span>}
        </span>
        {pending && (
          <button type="button" onClick={() => setEditing(true)} className="icon-btn !h-8 !w-8" aria-label="Editar monto y concepto" title="Editar monto y concepto">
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
          <p className="tabular-nums">{p.current_period ? 'Disponible' : `Disponible de ${p.period_label}`}: {money(p.available_before)} → <span className="font-medium">{money(p.available_after)}</span></p>
          {p.block && <p className="tabular-nums muted">{p.block.label} ({p.block.pct} %), libre: {money(p.block.free_before)} → {money(p.block.free_after)}</p>}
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
        <p className="text-xs muted">Ahora: {closingDayText(i.prevDay)}</p>
        <Change to={closingDayText(i.day)} strong />
        {p && <p className="text-xs muted">El periodo en curso pasa a ir del {dayText(p.period.start)} al {dayText(p.period.end)}. Los meses ya cerrados no cambian.</p>}
        {p?.due && <p className={`text-xs ${amber}`}>Quedará {monthName(p.due.month)} por cerrar.</p>}
      </div>
    )
  }
  const pct = p ? p.closing.pct : i.pct
  return (
    <div className="space-y-1 px-1">
      <p className="text-base font-semibold tabular-nums">{i.recalc && p?.old ? `${p.old.pct} % → ` : ''}{pct} %</p>
      <p className="text-xs">{rangeOf(pct).phrase}</p>
      {p && <p className="text-xs muted">{i.scope ? `Plan ${splitText(p.closing.split)}` : `${p.closing.done} de ${p.closing.total} cumplidos`}, del {dayText(p.closing.start)} al {dayText(p.closing.end)}.</p>}
      {pending && <p className={`text-xs ${i.recalc ? amber : 'muted'}`}>{i.recalc ? 'Vuelve a calcular la nota con los datos de ahora y reemplaza la anterior.' : 'Guarda la nota tal como está: lo que cambies después no la altera.'}</p>}
    </div>
  )
}

function FixedExpenseRow({ item: i, pending, batch, preview, onToggle }) {
  const p = pending && preview ? preview(i, 'delete_fixed') : null
  const text = (
    <span className="min-w-0 flex-1">
      <span className={`block break-words font-medium ${i.include ? '' : 'line-through opacity-60'}`}>{i.name}</span>
      <span className="block text-xs muted">{formatMoney(i.amount, i.currency)} · {paydayText(i.day)}{i.place ? ` · ${i.place}` : ''}{i.active ? '' : ' · pausado'}</span>
      {p?.missing && <span className={`block text-xs ${amber}`}>Ya no existe: no se borrará nada.</span>}
      {p?.changed && <span className={`block text-xs ${amber}`}>Cambió desde la propuesta (ahora: {p.changed}): no se borrará.</span>}
      {p && !p.missing && !p.changed && (
        <span className="block text-xs">
          {p.next ? `El próximo cargo (${fmtOnceLong(p.next)}) y los siguientes ya no se harán.` : 'No tiene próximos cargos.'}
          {p.registered > 0 && ` ${p.registered === 1 ? 'El cargo ya registrado se conserva' : `Los ${p.registered} cargos ya registrados se conservan`} en el historial.`}
        </span>
      )}
    </span>
  )
  return (
    <li>
      {pending && batch ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 hover:bg-slate-100 dark:hover:bg-ink-800">
          <input type="checkbox" className="mt-1 check check-danger" checked={i.include} onChange={onToggle} aria-label={`Eliminar ${i.name}`} />
          {text}
        </label>
      ) : <div className="flex items-start px-1 py-1">{text}</div>}
    </li>
  )
}
