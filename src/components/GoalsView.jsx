import { useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { Field, fieldCls, selectCls } from './finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'
import { canRemove, canReopen, goalError, goalScore, MAX_POINTS, MAX_TITLE } from '../lib/goals.js'
import { addDays, fromKey, toKey } from '../lib/dates.js'
import { useToday } from '../lib/useToday.js'

const POINTS = Array.from({ length: MAX_POINTS }, (_, i) => i + 1)
const day = (k) => fromKey(k).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })
const points = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`
const SHOWN = 10

function NewGoal({ goals, today, onCreate }) {
  const [title, setTitle] = useState('')
  const [value, setValue] = useState(5)
  const [targetDate, setTargetDate] = useState('')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const goal = { title, points: value, targetDate }
    const problem = goalError(goal, goals, today)
    if (problem) return setError(problem)
    const r = onCreate(goal)
    if (!r.ok) return setError(r.error)
    setTitle(''); setTargetDate(''); setValue(5); setError('')
  }
  const edit = (fn) => (e) => { fn(e.target.value); setError('') }
  return (
    <form onSubmit={submit} noValidate className="card space-y-3 px-4 py-4">
      <h2 className="section-title">Nueva meta</h2>
      <Field label="Qué quieres lograr">
        <input className={fieldCls} value={title} maxLength={MAX_TITLE} placeholder="Ej. Terminar el curso de inglés" onChange={edit(setTitle)} />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
        <Field label="Fecha límite">
          <input type="date" className={fieldCls} value={targetDate} min={toKey(addDays(fromKey(today), 1))} onChange={edit(setTargetDate)} />
        </Field>
        <Field label="Puntos">
          <select className={selectCls} value={value} onChange={(e) => { setValue(Number(e.target.value)); setError('') }}>
            {POINTS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
      </div>
      <p className="text-xs muted">Al crearla, el título, la fecha límite y los puntos ya no se pueden cambiar. Solo hoy se puede eliminar; después, cumplirla o abandonarla.</p>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <button type="submit" className={primaryBtn}>Crear meta</button>
    </form>
  )
}

function Goal({ g, today, api, onError }) {
  const [asking, setAsking] = useState(false)
  const overdue = g.state === 'open' && g.targetDate < today
  const act = (fn) => { setAsking(false); const r = fn(g.id); onError(r.ok ? '' : r.error) }
  const state = g.state === 'done' ? (g.on <= g.targetDate ? `Cumplida el ${day(g.on)} · +${points(g.points)}` : `Cumplida tarde el ${day(g.on)} · no suma`)
    : g.state === 'dropped' ? `Abandonada el ${day(g.on)} · −${points(g.points)} en ese ciclo`
      : overdue ? `Venció el ${day(g.targetDate)}: resta ${points(g.points)} en cada ciclo` : g.targetDate === today ? 'Vence hoy' : `Hasta el ${day(g.targetDate)}`
  return (
    <li className="px-4 py-3">
      <p className={`break-words text-sm font-medium ${g.state !== 'open' ? 'muted' : ''}`}>{g.title}</p>
      <p className={`text-xs tabular-nums ${overdue ? 'text-warn' : 'muted'}`}>{state}{g.state === 'open' && !overdue && ` · ${points(g.points)}`}</p>
      {asking ? (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-100 px-3 py-2.5 dark:bg-ink-800" role="alertdialog" aria-label={`Abandonar ${g.title}`}>
          <p className="text-xs">Abandonarla resta {points(g.points)} de la nota de este ciclo, {overdue ? 'por última vez' : 'aunque aún no venza'}. Solo se puede deshacer hoy.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={plainBtn} onClick={() => act(api.abandon)}>Abandonar y restar {g.points}</button>
            <button type="button" className={linkBtn} onClick={() => setAsking(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {g.state === 'open' && <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5 !py-1.5`} aria-label={`Cumplida: ${g.title}`} onClick={() => act(api.complete)}><Check size={14} aria-hidden="true" />Cumplida</button>}
          {g.state === 'open' && <button type="button" className={`${linkBtn} min-h-9`} aria-label={`Abandonar ${g.title}`} onClick={() => setAsking(true)}>Abandonar</button>}
          {canReopen(g, today) && <button type="button" className={`${linkBtn} inline-flex min-h-9 items-center gap-1`} aria-label={`Deshacer: ${g.title}`} onClick={() => act(api.reopen)}><RotateCcw size={13} aria-hidden="true" />Deshacer</button>}
          {canRemove(g, today) && <HoldToDeleteButton className="icon-btn ml-auto h-9 w-9 hover:!text-danger" onConfirm={() => act(api.remove)} label={`Eliminar ${g.title}`} confirmText={`¿Eliminar la meta "${g.title}"?`} />}
        </div>
      )}
    </li>
  )
}

// api: useGoals. stats: ajustes de cierre (para el marcador por ciclo).
export default function GoalsView({ api, stats }) {
  const today = toKey(useToday())
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  const items = api.goals.items
  const score = goalScore(api.goals, stats, today)
  const open = items.filter((g) => g.state === 'open')
  const closed = items.filter((g) => g.state !== 'open').sort((a, b) => (a.on < b.on ? 1 : -1))
  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-5">
        <section className="card px-4 py-4" aria-label="Marcador de metas">
          <h2 className="text-sm muted">Marcador de metas</h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{score.total > 0 ? '+' : score.total < 0 ? '−' : ''}{Math.abs(score.total)}</p>
          <p className="text-xs muted">{score.earned} ganados · {score.lost} restados. Lo ganado no sube la nota; lo vencido o abandonado sí la baja (hasta 30 por ciclo).</p>
        </section>
        <NewGoal goals={api.goals} today={today} onCreate={api.create} />
      </div>
      <div className="space-y-5">
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <div className="space-y-3">
          <h2 className="section-title">Abiertas</h2>
          {open.length ? <ul className="rows">{open.map((g) => <Goal key={g.id} g={g} today={today} api={api} onError={setError} />)}</ul>
            : <div className="empty">Sin metas abiertas. Una meta es algo concreto con fecha límite.</div>}
        </div>
        {closed.length > 0 && (
          <div className="space-y-3">
            <h2 className="section-title">Cerradas</h2>
            <ul className="rows">{closed.slice(0, all ? closed.length : SHOWN).map((g) => <Goal key={g.id} g={g} today={today} api={api} onError={setError} />)}</ul>
            {closed.length > SHOWN && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver las ${closed.length}`}</button>}
          </div>
        )}
      </div>
    </div>
  )
}
