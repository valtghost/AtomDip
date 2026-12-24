import { useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import Modal, { Field, ModalFooter, Segmented, fieldCls } from './finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'
import { canRemove, canReopen, goalError, linkable, MAX_TITLE, PENALTY, REWARD, TITLE_HINT } from '../lib/goals.js'
import { CONSTANCY_RULE, goalAlerts, goalProgress, profile } from '../lib/goalLinks.js'
import { formatMoney, parseAmount } from '../lib/finance.js'
import { addDays, fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

const day = (k) => fromKey(k).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })
const SHOWN = 10

// Lo común del alta de una meta, en la página o en un modal. type: con qué empieza. onDone(id): ya creada.
function useNewGoal({ type, goals, habits, today, onCreate, onDone }) {
  const empty = { title: '', type, habitIds: [], amount: '', tag: '', targetDate: '' }
  const [d, setD] = useState(empty)
  const [error, setError] = useState('')
  const change = (patch) => { setD({ ...d, ...patch }); setError('') }
  const submit = (e) => {
    e.preventDefault()
    const draft = { ...d, amount: parseAmount(d.amount) }
    const problem = goalError(draft, goals, { habits, today })
    if (problem) return setError(problem)
    const r = onCreate(draft, habits)
    if (!r.ok) return setError(r.error)
    setD(empty)
    onDone?.(r.id)
  }
  return { d, change, submit, error }
}

function NewGoal({ goals, habits, currency, today, onCreate }) {
  const form = useNewGoal({ type: 'habits', goals, habits, today, onCreate })
  return (
    <form onSubmit={form.submit} noValidate className="card space-y-3 px-4 py-4">
      <h2 className="section-title">Nueva meta</h2>
      <GoalFields {...form} habits={habits} currency={currency} today={today} />
      <button type="submit" className={primaryBtn}>Crear meta</button>
    </form>
  )
}

// Nueva meta de ahorro, abierta desde un gasto. api: useGoals. onCreated(id).
const NO_HABITS = []
export function NewGoalModal({ api, currency, today, onCreated, onClose }) {
  const form = useNewGoal({ type: 'saving', goals: api.goals, habits: NO_HABITS, today, onCreate: api.create, onDone: (id) => { onCreated?.(id); onClose() } })
  return (
    <Modal title="Nueva meta de ahorro" onClose={onClose} onSubmit={form.submit} footer={<ModalFooter onClose={onClose} submitLabel="Crear meta" />}>
      <GoalFields {...form} onlySaving habits={NO_HABITS} currency={currency} today={today} />
    </Modal>
  )
}

function GoalFields({ d, change, error, onlySaving = false, habits, currency, today }) {
  const toggle = (id) => change({ habitIds: d.habitIds.includes(id) ? d.habitIds.filter((x) => x !== id) : [...d.habitIds, id] })
  const options = linkable(habits)
  return (
    <>
      <Field label="Qué quieres lograr">
        <input autoFocus={onlySaving} className={fieldCls} value={d.title} maxLength={MAX_TITLE} placeholder={TITLE_HINT[d.type]} onChange={(e) => change({ title: e.target.value })} />
      </Field>
      {!onlySaving && <Segmented label="Depende de" options={[['habits', 'Hábitos'], ['saving', 'Ahorro']]} value={d.type} onChange={(type) => change({ type })} />}
      {d.type === 'habits' ? (
        <fieldset className="max-h-48 space-y-1 overflow-y-auto">
          <legend className="mb-1 text-xs muted">Hábitos que la sostienen</legend>
          {options.length ? options.map((h) => (
            <label key={h.id} className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" className="check" checked={d.habitIds.includes(h.id)} onChange={() => toggle(h.id)} /><span className="min-w-0 break-words">{h.name}</span>
            </label>
          )) : <p className="text-sm muted">Primero crea un hábito.</p>}
        </fieldset>
      ) : (
        <>
          <Field label={`Cuánto ahorrar (${currency})`} hint="Se cumple sola con lo que registres en Ahorro / Inversión desde hoy. Lo marcado como Inversión o vinculado a otra meta no suma.">
            <input inputMode="decimal" className={`${fieldCls} tabular-nums`} value={d.amount} placeholder="0.00" onChange={(e) => change({ amount: e.target.value })} />
          </Field>
          <Field label="Solo con esta etiqueta (opcional)" hint={onlySaving ? 'Lo que vincules a esta meta suma igual, con cualquier etiqueta.' : ''}>
            <input className={fieldCls} value={d.tag} maxLength={40} onChange={(e) => change({ tag: e.target.value })} />
          </Field>
        </>
      )}
      <Field label="Fecha límite">
        <input type="date" className={fieldCls} value={d.targetDate} min={toKey(addDays(fromKey(today), 1))} onChange={(e) => change({ targetDate: e.target.value })} />
      </Field>
      <p className="text-xs muted">Al crearla ya no se puede cambiar ni posponer. A tiempo: +{REWARD} puntos. Si vence sin cumplirse: −{PENALTY} en la nota de ese mes. Solo hoy se puede eliminar.</p>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </>
  )
}

function Goal({ g, progress: p, alert, currency, today, api, onError }) {
  const [asking, setAsking] = useState(false)
  const overdue = g.state === 'open' && g.targetDate < today
  const act = (fn) => { setAsking(false); const r = fn(g.id); onError(r.ok ? '' : r.error) }
  const state = g.state === 'done' ? (g.on <= g.targetDate ? `Cumplida el ${day(g.on)} · +${REWARD}` : `Cumplida tarde el ${day(g.on)} · no suma`)
    : g.state === 'dropped' ? `Abandonada el ${day(g.on)} · su fecha límite, ${day(g.targetDate)}, resta igual`
      : overdue ? `Venció el ${day(g.targetDate)} · −${PENALTY} en la nota de ese mes` : g.targetDate === today ? 'Vence hoy' : `Hasta el ${day(g.targetDate)}`
  const from = p.type === 'saving' ? `${formatMoney(p.saved, currency)} de ${formatMoney(p.amount, currency)}${g.saving.tag ? ` · ${g.saving.tag}` : ''}` : p.links.map((l) => `${l.name}${l.gone ? ' (eliminado)' : ''}`).join(', ')
  return (
    <li className="px-4 py-3">
      <p className={`break-words text-sm font-medium ${g.state !== 'open' ? 'muted' : ''}`}>{g.title}</p>
      <p className={`text-xs tabular-nums ${overdue ? 'text-warn' : 'muted'}`}>{state}</p>
      <p className="break-words text-xs tabular-nums muted">{from}{p.pct != null && ` · ${p.pct}%`}</p>
      {alert && <p className="mt-1 text-xs text-warn">{alert.text}</p>}
      {asking ? (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-100 px-3 py-2.5 dark:bg-ink-800" role="alertdialog" aria-label={`Abandonar ${g.title}`}>
          <p className="text-xs">Abandonarla no evita la penalización: {overdue ? 'ya contó en el mes de su fecha límite' : `restará ${PENALTY} puntos en el mes de su fecha límite`}. Solo quita los avisos y se puede deshacer hoy.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={plainBtn} onClick={() => act(api.abandon)}>Abandonar</button>
            <button type="button" className={linkBtn} onClick={() => setAsking(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {g.state === 'open' && g.type === 'habits' && <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5 !py-1.5`} aria-label={`Cumplida: ${g.title}`} onClick={() => act(api.complete)}><Check size={14} aria-hidden="true" />Cumplida</button>}
          {g.state === 'open' && <button type="button" className={`${linkBtn} min-h-9`} aria-label={`Abandonar ${g.title}`} onClick={() => setAsking(true)}>Abandonar</button>}
          {canReopen(g, today) && <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} aria-label={`Deshacer: ${g.title}`} onClick={() => act(api.reopen)}><RotateCcw size={13} aria-hidden="true" />Deshacer</button>}
          {canRemove(g, today) && <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => act(api.remove)} label={`Eliminar ${g.title}`} confirmText={`¿Eliminar la meta "${g.title}"?`} />}
        </div>
      )}
    </li>
  )
}

// api: useGoals. stats: useStats (sus `goals` ya vienen resueltas con Finanzas). habits: los actuales, para vincular.
export default function GoalsView({ api, stats, habits }) {
  const today = toKey(useToday())
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  const { items } = stats.goals
  const ctx = stats.current()
  const p = profile(ctx, stats.metrics.pct)
  const alerts = goalAlerts(ctx)
  const open = items.filter((g) => g.state === 'open')
  const closed = items.filter((g) => g.state !== 'open').sort((a, b) => (a.on < b.on ? 1 : -1))
  const row = (g) => <Goal key={g.id} g={g} progress={goalProgress(g, ctx)} alert={alerts.find((a) => a.id === g.id)} currency={ctx.finance.currency} today={today} api={api} onError={setError} />
  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-5">
        <section className="card px-4 py-4" aria-label="Perfil de metas">
          <h2 className="text-sm muted">Puntos</h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{p.points}</p>
          <p className="text-xs muted">{p.met} a tiempo · {p.failed} falladas</p>
          {p.constancy && <p className="mt-3 text-sm"><span className="font-medium tabular-nums">{p.constancy.score} de 100</span> en constancia<span className="block text-xs muted">{CONSTANCY_RULE}</span></p>}
        </section>
        <NewGoal goals={api.goals} habits={habits} currency={ctx.finance.currency} today={today} onCreate={api.create} />
      </div>
      <div className="space-y-5">
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="space-y-3">
          <h2 className="section-title">Abiertas</h2>
          {open.length ? <ul className="rows">{open.map(row)}</ul> : <div className="empty">Sin metas abiertas. Una meta es algo concreto con fecha límite.</div>}
        </div>
        {closed.length > 0 && (
          <div className="space-y-3">
            <h2 className="section-title">Cerradas</h2>
            <ul className="rows">{closed.slice(0, all ? closed.length : SHOWN).map(row)}</ul>
            {closed.length > SHOWN && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver las ${closed.length}`}</button>}
          </div>
        )}
      </div>
    </div>
  )
}
