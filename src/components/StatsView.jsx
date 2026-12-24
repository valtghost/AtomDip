import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, MessageCircle, Pause, Play } from 'lucide-react'
import { advice, financeAdvice, rotate } from '../lib/advice.js'
import { blockLabel, score } from '../lib/financeStats.js'
import { formatMoney } from '../lib/finance.js'
import { needsAdvice } from '../lib/plans.js'
import { CLEAN_NOTE, COST, slipWord } from '../lib/quit.js'
import { splitText } from '../lib/budgetSplit.js'
import PillGroup from './SlidingPill.jsx'
import { closingDayText, dayText, isClosingDay, LAST, monthName, pctOf, RANGES, rangeOf } from '../lib/stats.js'
import { Field, selectCls } from './finance/Modal.jsx'
import YearView from './YearView.jsx'
import { isFail, PENALTY, PENALTY_CAP, REWARD } from '../lib/goals.js'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'

const TONE = { low: 'text-danger', mid: 'text-warn', high: 'text-ok' }
const FILL = { low: 'bg-danger-text', mid: 'bg-warn', high: 'bg-ok' }
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1)
const EVERY = 9000 // ms entre frases
const cycles = (n) => `${n} ${n === 1 ? 'ciclo' : 'ciclos'}`
const points = (n) => `${n} ${n === 1 ? 'punto' : 'puntos'}`
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const days = (n) => `${n} ${n === 1 ? 'día' : 'días'}`
const spanText = (p) => `${dayText(p.start)} – ${dayText(p.end)}`

function Bar({ pct }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700" aria-hidden="true">
      <div className={`h-full rounded-full transition-all duration-500 motion-reduce:transition-none ${FILL[rangeOf(pct).id]}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

// Frases ligadas a los hábitos más flojos. Avanza sola salvo que se pause, se use, tenga el foco o el
// cursor encima, o el sistema pida menos movimiento; con los botones se recorre siempre.
function Rotator({ phrases, seed }) {
  const [index, setIndex] = useState(() => rotate(0, seed, phrases.length))
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [held, setHeld] = useState(false)
  const n = phrases.length
  const i = index % n
  useEffect(() => {
    if (!playing || held || n < 2) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') setIndex((x) => rotate(x, 1, n)) }, EVERY)
    return () => clearInterval(t)
  }, [playing, held, n])
  const go = (step) => { setPlaying(false); setIndex((x) => rotate(x, step, n)) }
  return (
    <section className="card flex flex-col px-5 py-4" aria-label="Siguiente paso" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false) }}>
      <h2 className="text-sm muted">Siguiente paso</h2>
      {/* Todas ocupan la misma celda: la altura no salta al cambiar de frase. */}
      <div className="my-3 grid flex-1 items-center" aria-live={playing ? 'off' : 'polite'}>
        {phrases.map((p, k) => <p key={p} aria-hidden={k !== i} className={`col-start-1 row-start-1 leading-relaxed ${k === i ? '' : 'invisible'}`}>{p}</p>)}
      </div>
      {n > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" className="icon-btn -ml-2" onClick={() => go(-1)} aria-label="Frase anterior"><ChevronLeft size={18} /></button>
          <span className="min-w-10 text-center text-xs tabular-nums muted">{i + 1} de {n}</span>
          <button type="button" className="icon-btn" onClick={() => go(1)} aria-label="Frase siguiente"><ChevronRight size={18} /></button>
          <button type="button" className="icon-btn ml-auto -mr-2" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pausar las frases' : 'Rotar las frases'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        </div>
      )}
    </section>
  )
}

function Items({ items, events }) {
  const rows = [...items, ...(events.total ? [{ name: 'Eventos de un día', ...events }] : [])]
  return (
    <ul className="space-y-3">
      {rows.map((i, k) => {
        const pct = pctOf(i.done, i.total)
        return (
          <li key={i.id || k}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{i.name}{i.gone && <span className="text-xs muted"> · eliminado</span>}</span>
              <span className="shrink-0 text-xs tabular-nums muted">{i.partial > 0 && `${days(i.partial)} a medias · `}{i.done} de {i.total} · <span className="font-medium text-slate-900 dark:text-frost">{pct}%</span></span>
            </div>
            <Bar pct={pct} />
          </li>
        )
      })}
    </ul>
  )
}

// Hábitos a dejar o moderar en un ciclo: lo registrado, cuánto resta y su propia racha.
function Quits({ rows }) {
  return (
    <ul className="space-y-3">
      {rows.map((q, k) => {
        const limit = q.kind === 'quit_limit'
        return (
          <li key={q.id || k} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{q.name}{q.gone && <span className="text-xs muted"> · eliminado</span>}</span>
              <span className={`shrink-0 text-xs tabular-nums ${q.penalty ? 'font-medium text-warn' : 'muted'}`}>{q.penalty ? `−${points(q.penalty)}` : 'Sin puntos en contra'}</span>
            </div>
            <p className="text-xs tabular-nums muted">
              {limit ? `${q.used} de ${q.limit} en el ciclo` : `${q.used} ${slipWord(q.kind, q.used)}`}
              {q.clean != null && ` · ${days(q.clean)} sin registro de ${q.days}`}
              {q.streak != null && ` · racha: ${days(q.streak)}`}
            </p>
            {q.next != null && <p className="text-xs muted">{q.next === 'quit_strict' ? 'Desde el próximo ciclo: dejar del todo.' : `Desde el próximo ciclo: hasta ${q.next} al mes.`}</p>}
          </li>
        )
      })}
    </ul>
  )
}

const GOAL_STATE = { met: 'Cumplida a tiempo', late: 'Cumplida tarde', overdue: 'Vencida', dropped: 'Abandonada' }

function goalTotals(rows) {
  const met = rows.filter((g) => g.state === 'met')
  const failed = rows.filter((g) => isFail(g.state)).length
  return `${met.length} ${met.length === 1 ? 'cumplida' : 'cumplidas'} a tiempo · ${failed} ${failed === 1 ? 'fallada' : 'falladas'} · +${points(met.reduce((a, g) => a + (g.points || 0), 0))}`
}

// Metas que acabaron en el ciclo: cumplidas a tiempo o falladas (también en un cierre guardado).
function Goals({ rows }) {
  return (
    <ul className="space-y-1.5">
      {rows.map((g, k) => {
        const minus = isFail(g.state)
        return (
          <li key={g.id || k} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{g.title}<span className="block text-xs muted">{GOAL_STATE[g.state]}</span></span>
            <span className={`shrink-0 text-xs tabular-nums ${minus ? 'font-medium text-warn' : 'muted'}`}>{minus ? `−${PENALTY} en la nota` : `+${points(g.points)}`}</span>
          </li>
        )
      })}
    </ul>
  )
}

// Bloques del presupuesto: lo gastado frente a lo asignado.
function Blocks({ blocks, currency, finished }) {
  return (
    <ul className="space-y-3">
      {blocks.map((b) => {
        const saving = b.id === 'savings'
        const diff = b.spent - b.assigned
        const bad = saving ? finished && diff < 0 : diff > 0
        const state = saving ? (diff < 0 ? `${finished ? 'faltó' : 'falta'} ${formatMoney(-diff, currency)}` : 'completo') : diff > 0 ? `${formatMoney(diff, currency)} por encima` : `${finished ? 'quedó' : 'queda'} ${formatMoney(-diff, currency)}`
        return (
          <li key={b.id}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span>{blockLabel(b.id)}</span>
              <span className="text-xs tabular-nums muted">{formatMoney(b.spent, currency)} de {formatMoney(b.assigned, currency)} · <span className={bad ? 'font-medium text-danger' : ''}>{state}</span></span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700" aria-hidden="true">
              <div className={`h-full rounded-full ${bad ? 'bg-danger-text' : 'bg-accent'}`} style={{ width: `${b.assigned ? Math.min(100, (b.spent / b.assigned) * 100) : b.spent ? 100 : 0}%` }} />
            </div>
            {b.tags?.length > 0 && <p className="mt-1 truncate text-xs muted">Lo que más pesa: {b.tags.map((t) => `${t.tag} ${formatMoney(t.amount, currency)}`).join(' · ')}</p>}
          </li>
        )
      })}
    </ul>
  )
}

// Un cierre por debajo de la meta invita a pedir un plan. Abre el chat con la frase escrita, sin enviarla.
function AskDipas({ onAsk, scope, month }) {
  return (
    <div className="space-y-2 rounded-xl bg-slate-100 px-4 py-3 dark:bg-ink-800">
      <p className="text-sm">Quedó por debajo del 85%. Dipas puede ayudarte a ajustar una o dos cosas para el próximo ciclo.</p>
      <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => onAsk(`Dame un plan para mi cierre de ${scope === 'finance' ? 'finanzas' : 'hábitos'} de ${monthName(month)}`)}><MessageCircle size={16} aria-hidden="true" />Pedir consejo a Dipas</button>
    </div>
  )
}

const when = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })

// Un mes cerrado: la nota y, al abrirlo, su detalle tal como se guardó.
function Closing({ c, money, open, onToggle, onRecalc }) {
  const [asking, setAsking] = useState(false)
  const id = useId()
  return (
    <li className="border-t border-slate-200 first:border-t-0 dark:border-ink-700">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { setAsking(false); onToggle() }} className="flex w-full items-center gap-3 rounded-lg py-3 text-left text-sm">
        <span className="min-w-0 flex-1">{cap(monthName(c.month))}{c.recalculatedAt && <span className="muted"> · recalculado</span>}</span>
        <span className={`font-medium tabular-nums ${TONE[c.range]}`}>{c.pct}%</span>
        <ChevronRight size={16} className={`shrink-0 muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="space-y-4 pb-4">
          <div className="space-y-1 text-sm">
            <p>{rangeOf(c.pct).phrase}</p>
            <p className="text-xs muted">{spanText(c)} · {money ? `ingresos ${formatMoney(c.income, c.currency)} · plan ${splitText(c.split)} · racha al terminar: ${cycles(c.streak)}` : `${c.done} de ${c.total} cumplidos · racha al terminar: ${days(c.streak)} · máxima: ${days(c.best)}`}</p>
            <p className="text-xs muted">Cerrado{c.closedAt ? ` el ${when(c.closedAt)}` : ''}{c.recalculatedAt ? `. Recalculado el ${when(c.recalculatedAt)}; la nota original fue ${c.was}%` : ''}.</p>
          </div>
          {money ? <Blocks blocks={c.blocks} currency={c.currency} finished /> : <Items items={c.items} events={c.events} />}
          {c.quits && <Quits rows={c.quits} />}
          {c.goals && <div className="space-y-1.5"><h4 className="text-sm font-medium">Metas y puntos</h4>{c.goals.length ? <><p className="text-xs tabular-nums muted">{goalTotals(c.goals)}</p><Goals rows={c.goals} /></> : <p className="text-sm muted">Ninguna acabó en este ciclo.</p>}</div>}
          {c.advice && !c.advice.length && <p className="text-sm muted">Nada quedó flojo ese mes.</p>}
          {c.advice?.length > 0 && <div className="space-y-1.5"><h4 className="text-sm font-medium">Qué fue mal y qué ajustar</h4><ul className="space-y-2 text-sm">{c.advice.map((a) => <li key={a.name}><span className="font-medium">{a.name}</span>{a.reason && <span className="muted"> · {a.reason}</span>}{a.steps.map((s) => <span key={s} className="block muted">{s}</span>)}{a.health && <span className="block text-xs text-warn">{a.health}</span>}</li>)}</ul></div>}
          {asking ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="basis-full text-warn">Vuelve a calcular la nota con {money ? 'los movimientos y porcentajes de ahora' : 'el historial guardado'}. Quedará anotado que se recalculó.</span>
              <button type="button" className={linkBtn} onClick={() => { setAsking(false); onRecalc() }}>Recalcular</button>
              <button type="button" className={linkBtn} onClick={() => setAsking(false)}>Cancelar</button>
            </div>
          ) : <button type="button" className={linkBtn} onClick={() => setAsking(true)}>Recalcular este mes</button>}
        </div>
      )}
    </li>
  )
}

// La nota del periodo: número, barra y frase del tramo.
function Score({ pct, empty, children }) {
  const range = rangeOf(pct)
  return (
    <section className="card px-5 py-4" aria-label="Cumplimiento del periodo">
      <h2 className="text-sm muted">Cumplimiento</h2>
      {pct == null ? (
        <>
          <p className="mt-2 text-lg font-medium">Aún sin nota</p>
          <p className="mt-1 text-sm muted">{empty}</p>
        </>
      ) : (
        <>
          <p className={`mb-3 mt-1 text-5xl font-semibold tracking-tight tabular-nums ${TONE[range.id]}`}>{pct}<span className="text-2xl">%</span></p>
          <Bar pct={pct} />
          <p className="mt-3 font-medium">{range.phrase}</p>
          <p className="mt-1 text-xs muted">{children}</p>
        </>
      )}
    </section>
  )
}

function Ranges({ pct, children }) {
  const range = rangeOf(pct)
  return (
    <section className="card px-5 py-4">
      <h2 className="section-title">Rangos</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {RANGES.map((r) => (
          <li key={r.id} aria-current={r === range ? 'true' : undefined} className={`flex items-baseline gap-3 ${r === range ? 'font-medium' : 'muted'}`}>
            <span className={`w-20 shrink-0 tabular-nums ${TONE[r.id]}`}>{r.min}–{r.max}%</span><span>{r.phrase}</span>
          </li>
        ))}
      </ul>
      <details className="mt-4 text-xs muted">
        <summary className="cursor-pointer">Cómo se calcula</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">{children}</ul>
      </details>
    </section>
  )
}

// Cierre mensual: igual para Hábitos y para Finanzas. m: monthStats o financeStats.
function Closings({ scope, m, closings, closingDay, onClose, onDay, onAsk }) {
  const money = scope === 'finance'
  const [open, setOpen] = useState(null) // mes cerrado desplegado
  const [msg, setMsg] = useState(null) // { ok, text }
  const historyId = useId()
  const older = m.pending.filter((p) => p !== m.due)
  const close = (month, force = false) => {
    const r = onClose(month, { force })
    setMsg(r.ok ? { ok: true, text: `${cap(monthName(month))} ${force ? 'recalculado' : 'cerrado'}: ${r.closing.pct}%.` } : { ok: false, text: r.error })
    if (r.ok) setOpen(month)
  }
  const showLast = () => {
    setOpen(m.last.month)
    requestAnimationFrame(() => document.getElementById(historyId)?.scrollIntoView({ block: 'start' })) // en el celular queda más abajo
  }
  const changeDay = (v) => {
    const day = v === LAST ? LAST : Number(v)
    const r = isClosingDay(day) ? onDay(day) : { ok: false, error: 'Ese día no es válido.' }
    setMsg(r.ok ? { ok: true, text: `Tu mes cierra el ${closingDayText(day)}.` } : { ok: false, text: r.error })
  }
  return (
    <section className="card space-y-4 px-5 py-4">
      <h2 className="section-title">Cierre mensual</h2>
      {m.due ? (
        <div className="space-y-3">
          <p className="text-sm">{cap(monthName(m.due.month))} terminó con <span className="font-medium tabular-nums">{m.due.pct}%</span>. Al cerrarlo se guarda tal como está.</p>
          <button type="button" className={primaryBtn} onClick={() => close(m.due.month)}>Cerrar mes</button>
          {needsAdvice(m.due.pct) && <AskDipas onAsk={onAsk} scope={scope} month={m.due.month} />}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm muted">El periodo en curso termina el {dayText(m.period.end)}; podrás cerrarlo al día siguiente.</p>
          {m.last && <button type="button" className={plainBtn} aria-controls={historyId} onClick={showLast}>Resumen mensual</button>}
          {m.last && needsAdvice(m.last.pct) && <AskDipas onAsk={onAsk} scope={scope} month={m.last.month} />}
        </div>
      )}
      <p role="status" className={`text-sm ${msg ? '' : 'hidden'} ${msg?.ok ? 'text-ok' : 'text-danger'}`}>{msg?.text}</p>
      <Field label="Día de cierre" hint="Vale para Hábitos y Finanzas. Cambia los periodos sin cerrar; los meses cerrados se quedan como están.">
        <select className={selectCls} value={String(closingDay)} onChange={(e) => changeDay(e.target.value)}>
          <option value={LAST}>Último día del mes</option>
          {DAYS.map((d) => <option key={d} value={d}>Día {d}</option>)}
        </select>
      </Field>
      {older.length > 0 && (
        <div>
          <h3 className="text-sm font-medium">Meses sin cerrar</h3>
          <ul className="mt-1 text-sm">
            {older.map((p) => (
              <li key={p.month} className="flex items-center gap-3 py-1.5">
                <span className="min-w-0 flex-1">{cap(monthName(p.month))}</span>
                <span className="tabular-nums muted">{p.pct}%</span>
                <button type="button" className={linkBtn} onClick={() => close(p.month)} aria-label={`Cerrar ${monthName(p.month)}`}>Cerrar</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div id={historyId} className="scroll-mt-24">
        <h3 className="text-sm font-medium">Historial de resúmenes mensuales</h3>
        {closings.length ? (
          <ul className="mt-1">
            {closings.map((c) => <Closing key={c.month} c={c} money={money} open={open === c.month} onToggle={() => setOpen(open === c.month ? null : c.month)} onRecalc={() => close(c.month, true)} />)}
          </ul>
        ) : <p className="mt-1 text-sm muted">Aquí quedará cada mes que cierres.</p>}
      </div>
    </section>
  )
}

const TOP = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)_minmax(0,1.2fr)]'
const BOTTOM = 'grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]'
const seedOf = (today) => Number(today.slice(8))

function HabitStats({ m, stats, api, onAsk, onGoals }) {
  const phrases = useMemo(() => advice(m), [m])
  return (
    <div className="space-y-6">
      <div className={TOP}>
        <Score pct={m.pct} empty="Aparecerá cuando termine el primer día con algo programado, o al marcar lo de hoy.">
          {m.total > 0 ? `${m.done} de ${m.total} cumplidos hasta hoy` : 'Solo tienes hábitos a dejar o moderar: se parte de 100'}{m.penalty > 0 && ` · −${points(m.penalty)} por recaídas o excesos`}{m.goalPenalty > 0 && ` · −${points(m.goalPenalty)} por metas`}
        </Score>
        <section className="card px-5 py-4" aria-label="Racha">
          <h2 className="text-sm muted">Racha</h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{days(m.streak)}</p>
          <p className="mt-1 text-sm muted">Máxima: {days(m.best)}</p>
          <p className="mt-3 text-xs muted">Días con todo lo programado cumplido{m.quits.length > 0 && ', sin recaídas ni excesos'}.</p>
        </section>
        <div className="grid sm:col-span-2 lg:col-span-1"><Rotator phrases={phrases} seed={seedOf(m.today)} /></div>
      </div>
      <div className={BOTTOM}>
        <div className="space-y-6">
          <section className="card space-y-4 px-5 py-4">
            <h2 className="section-title">Por hábito</h2>
            {m.total ? <Items items={m.items} events={m.events} /> : <p className="text-sm muted">Todavía no hay días que contar en este periodo.</p>}
          </section>
          {m.quits.length > 0 && (
            <section className="card space-y-4 px-5 py-4">
              <h2 className="section-title">Dejar y moderar</h2>
              <Quits rows={m.quits} />
              <p className="text-xs muted">{CLEAN_NOTE}</p>
            </section>
          )}
          <section className="card space-y-3 px-5 py-4">
            <h2 className="section-title">Metas</h2>
            {m.goals.length ? <Goals rows={m.goals} /> : <p className="text-sm muted">Ninguna meta de hábitos se cumplió ni venció en este ciclo.</p>}
            {m.goalPenalty > 0 && <p className="text-xs muted">Restan {points(m.goalPenalty)} de la nota de este ciclo{m.pct == null && ' (no hay nota de hábitos de la que restar)'}.</p>}
            <button type="button" className={`${linkBtn} min-h-9`} onClick={onGoals}>Ver metas</button>
          </section>
          <Ranges pct={m.pct}>
            <li>Una meta de hábitos que vence sin cumplirse resta {PENALTY} puntos en el ciclo de su fecha límite (hasta {PENALTY_CAP} entre todas). Cumplirla da +{REWARD} a tu perfil, pero no sube esta nota.</li>
            <li>Cada actividad programada un día cuenta como una. Una carpeta cuenta cuando completas todas sus subtareas, igual que en Hoy.</li>
            <li>Solo cuentan los días transcurridos desde que creaste cada hábito. Hoy suma lo que marques y no resta lo pendiente.</li>
            <li>Los hábitos a dejar o moderar no suman: restan {COST.quit_strict} puntos por día con recaída y {COST.quit_limit} por cada ocurrencia sobre el límite (hasta {COST.cap} por hábito), y ese día rompe la racha.</li>
            <li>El límite de un ciclo es el que había al empezarlo. Si creaste el hábito a mitad de ciclo, es proporcional.</li>
            <li>Los días sin nada programado no suman ni rompen la racha.</li>
            <li>Solo se marca hoy; los días pasados no se reescriben. Editar o eliminar un hábito cuenta desde hoy: antes sigue contando como era.</li>
          </Ranges>
        </div>
        <Closings scope="habits" m={m} closings={Object.values(stats.closings).reverse()} closingDay={stats.closingDay} onClose={api.close} onDay={api.setDay} onAsk={onAsk} />
      </div>
    </div>
  )
}

function MoneyStats({ m, api, onAsk }) {
  const phrases = useMemo(() => financeAdvice(m), [m])
  const short = m.blocks.find((b) => b.id === 'savings').short
  const raw = score(m.income, m.split, Object.fromEntries(m.blocks.map((b) => [b.id, b.spent])), true).pct
  const projected = raw == null ? null : Math.max(0, raw - m.goalPenalty)
  return (
    <div className="space-y-6">
      <div className={TOP}>
        <Score pct={m.pct} empty="Hace falta al menos un ingreso y un gasto en este periodo.">
          {m.deviation ? `${formatMoney(m.deviation, m.currency)} fuera del plan ${splitText(m.split)}` : `Dentro del plan ${splitText(m.split)}`}
          {short > 0 && projected !== m.pct && ` · sin apartar ${formatMoney(short, m.currency)} más para ahorro, cerraría en ${projected}%`}
          {m.goalPenalty > 0 && ` · −${points(m.goalPenalty)} por metas de ahorro`}
        </Score>
        <section className="card px-5 py-4" aria-label="Racha">
          <h2 className="text-sm muted">Racha</h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{cycles(m.streak)}</p>
          <p className="mt-3 text-xs muted">Ciclos terminados sin pasarte en Necesidades ni Gustos y sin gastar más de lo que entró.</p>
        </section>
        <div className="grid sm:col-span-2 lg:col-span-1"><Rotator phrases={phrases} seed={seedOf(m.today)} /></div>
      </div>
      <div className={BOTTOM}>
        <div className="space-y-6">
          <section className="card space-y-4 px-5 py-4">
            <h2 className="section-title">Por bloque</h2>
            {m.income || m.blocks.some((b) => b.spent) ? <Blocks blocks={m.blocks} currency={m.currency} finished={m.finished} /> : <p className="text-sm muted">Todavía no hay movimientos en este periodo.</p>}
          </section>
          <Ranges pct={m.pct}>
            <li>Nota = (ingresos − desvío) ÷ ingresos. El desvío es lo que gastaste de más en Necesidades y Gustos, más lo que faltó en Ahorro / Inversión.</li>
            <li>Lo que falta en Ahorro solo resta al terminar el ciclo. Cuenta lo que registras en ese bloque.</li>
            <li>Los ingresos incluyen los pagos fijos que aún faltan en el ciclo. Sin ingresos o sin gastos no hay nota.</li>
            <li>Cada cierre guarda los porcentajes de ese momento. Editar un movimiento antiguo no cambia un mes cerrado, salvo que lo recalcules.</li>
          </Ranges>
        </div>
        <Closings scope="finance" m={m} closings={Object.values(m.closings).reverse()} closingDay={m.closingDay} onClose={api.closeFinance} onDay={api.setDay} onAsk={onAsk} />
      </div>
    </div>
  )
}

// onAsk(texto): abre Dipas con ese mensaje escrito.
// year: { actions, api (useYears), purged, years, signedIn, hasBackups, onOpenSettings } (YearView).
// request: { year, n } pide abrir en Año (resumen de fin de año); onRequestShown(year) avisa de que ya se muestra.
export default function StatsView({ stats: api, onAsk, onGoals, year, request, onRequestShown }) {
  const { metrics: m, money, stats } = api
  const [scope, setScope] = useState(request ? 'year' : 'habits')
  const [asked, setAsked] = useState(request || null)
  useEffect(() => {
    if (!request) return
    setScope('year')
    setAsked(request)
    window.scrollTo(0, 0)
    onRequestShown(request.year)
  }, [request, onRequestShown])
  const period = scope === 'finance' ? money.period : m.period
  const tabs = [['habits', 'Hábitos', m.due], ['finance', 'Finanzas', money.due], ['year', 'Año']]
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm muted">Estadísticas</p>
          <h1 className="page-title mt-1">{scope === 'year' ? 'Resumen anual' : cap(monthName(period.month))}</h1>
          {scope !== 'year' && <p className="mt-1 text-sm muted">{spanText(period)}</p>}
        </div>
        <PillGroup index={tabs.findIndex(([k]) => k === scope)} pillClassName="rounded-md pill-on" role="radiogroup" aria-label="Estadísticas de" className="flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-ink-700">
          {tabs.map(([k, l, due]) => (
            <button key={k} type="button" role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={`relative rounded-md px-3 py-1.5 ${scope === k ? 'font-medium text-accent' : 'muted'}`}>
              {l}{due && <><span aria-hidden="true" className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-warn align-middle" /><span className="sr-only">, falta cerrar {monthName(due.month)}</span></>}
            </button>
          ))}
        </PillGroup>
      </header>
      {scope === 'habits' && <HabitStats m={m} stats={stats} api={api} onAsk={onAsk} onGoals={onGoals} />}
      {scope === 'finance' && <MoneyStats m={money} api={api} onAsk={onAsk} />}
      {scope === 'year' && <YearView key={asked?.n || 0} initialYear={asked?.year} {...year} stats={stats} onClose={api.close} onCloseFinance={api.closeFinance} />}
    </section>
  )
}
