import { Lock, Undo2 } from 'lucide-react'
import { colorOf } from '../lib/habits.js'
import { dayState, isToday } from '../lib/dates.js'
import { CLEAN_NOTE, MAX_SLIPS, slipWord } from '../lib/quit.js'
import { LOCK_TEXT } from '../lib/timeline.js'
import { tr, trn } from '../lib/i18n.js'

const days = (n) => trn(n, '{n} día', '{n} días')
const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-800'
const slipBtn = 'inline-flex items-center rounded-lg border border-danger/60 bg-danger/5 px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10'

// Hábitos a dejar o moderar de un día. No llevan casilla a propósito: aquí se anota lo que NO se quería hacer,
// con su nombre, para que nadie lo pulse creyendo que cumple. Solo hoy se anota o se deshace.
// quits: [{ h, n }] (quitsOn) · rows: periodStats().quits del ciclo en curso · dayKey: 'YYYY-MM-DD'
export default function QuitList({ quits, rows = [], dayKey, date, today, onSlip }) {
  if (!quits.length) return null
  const state = dayState(dayKey, today)
  return (
    <section className="space-y-2" aria-label={tr('Dejar y moderar')}>
      <h3 className="text-xs font-medium muted">{tr('Dejar y moderar')}</h3>
      {state !== 'today' && <p className="flex items-center gap-1.5 text-xs muted"><Lock size={12} className="shrink-0" aria-hidden="true" />{state === 'past' ? LOCK_TEXT.past : tr('Aún no llega · se anota ese mismo día')}</p>}
      <ul className="rows">
        {quits.map(({ h, n }) => <Row key={h.id} h={h} n={n} row={rows.find((r) => r.id === h.id)} open={state === 'today'} future={state === 'future'} onSlip={(d) => isToday(dayKey) && onSlip(h.id, date, d)} />)}
      </ul>
      <p className="text-xs muted">{tr(CLEAN_NOTE)}</p>
    </section>
  )
}

function Row({ h, n, row, open, future, onSlip }) {
  const strict = h.habitKind === 'quit_strict'
  return (
    <li className="space-y-2.5 px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colorOf(h.color) }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{h.name}</p>
          {h.goal && <p className="truncate text-xs muted">{h.goal}</p>}
          {open && row ? <Status row={row} /> : !open && !future && <p className="text-xs muted">{n ? `${n} ${slipWord(h.habitKind, n)}` : tr('Sin registro')}</p>}
        </div>
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2">
          {strict && n > 0 ? <span className="py-2 text-sm">{tr('Recaída anotada hoy. Mañana empieza otro día limpio.')}</span> : (
            <button type="button" className={strict ? slipBtn : btn} disabled={n >= MAX_SLIPS} onClick={() => onSlip(1)} aria-label={strict ? tr('Registrar recaída: {name}', { name: h.name }) : tr('Registrar una ocurrencia: {name}', { name: h.name })}>{strict ? tr('Registrar recaída') : tr('Registrar una')}</button>
          )}
          {!strict && n > 0 && <span className="text-sm tabular-nums" role="status">{tr('Hoy: {n}', { n })}</span>}
          {n > 0 && <button type="button" className={`${btn} border-transparent dark:border-transparent`} onClick={() => onSlip(-1)} aria-label={tr('Deshacer: {name}', { name: h.name })}><Undo2 size={14} aria-hidden="true" />{tr('Deshacer')}</button>}
        </div>
      )}
    </li>
  )
}

function Status({ row: r }) {
  const clean = r.streak ? tr('{streak} sin registro', { streak: days(r.streak) }) : r.today || r.best ? tr('Empiezas de nuevo hoy') : tr('Primer día')
  return (
    <p className="text-xs tabular-nums muted">
      {r.kind === 'quit_limit' && <><span className={r.over ? 'font-medium text-danger' : ''}>{r.over ? tr('{used} de {limit} este ciclo · {over} por encima', { used: r.used, limit: r.limit, over: r.over }) : tr('{used} de {limit} este ciclo', { used: r.used, limit: r.limit })}</span> · </>}
      {clean}{r.best > r.streak && tr(' · mejor racha: {best}', { best: days(r.best) })}
    </p>
  )
}
