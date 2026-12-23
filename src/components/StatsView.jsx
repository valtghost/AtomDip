import { useEffect, useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { advice, rotate } from '../lib/advice.js'
import { closingDayText, dayText, isClosingDay, LAST, monthName, pctOf, RANGES, rangeOf } from '../lib/stats.js'
import { Field, selectCls } from './finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'

const TONE = { low: 'text-rose-600 dark:text-rose-400', mid: 'text-amber-700 dark:text-amber-400', high: 'text-emerald-700 dark:text-emerald-400' }
const FILL = { low: 'bg-rose-500', mid: 'bg-amber-500', high: 'bg-emerald-500' }
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1)
const EVERY = 9000 // ms entre frases
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const days = (n) => `${n} ${n === 1 ? 'día' : 'días'}`
const spanText = (p) => `${dayText(p.start)} – ${dayText(p.end)}`

function Bar({ pct }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-ink-700" aria-hidden="true">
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
              <span className="shrink-0 text-xs tabular-nums muted">{i.partial > 0 && `${days(i.partial)} a medias · `}{i.done} de {i.total} · <span className="font-medium text-stone-900 dark:text-stone-100">{pct}%</span></span>
            </div>
            <Bar pct={pct} />
          </li>
        )
      })}
    </ul>
  )
}

const when = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })

// Un mes cerrado: la nota y, al abrirlo, su detalle tal como se guardó.
function Closing({ c, open, onToggle, onRecalc }) {
  const [asking, setAsking] = useState(false)
  const id = useId()
  return (
    <li className="border-t border-stone-200 first:border-t-0 dark:border-ink-700">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { setAsking(false); onToggle() }} className="flex w-full items-center gap-3 rounded-lg py-3 text-left text-sm">
        <span className="min-w-0 flex-1">{cap(monthName(c.month))}{c.recalculatedAt && <span className="muted"> · recalculado</span>}</span>
        <span className={`font-medium tabular-nums ${TONE[c.range]}`}>{c.pct}%</span>
        <ChevronRight size={16} className={`shrink-0 muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="space-y-4 pb-4">
          <div className="space-y-1 text-sm">
            <p>{rangeOf(c.pct).phrase}</p>
            <p className="text-xs muted">{spanText(c)} · {c.done} de {c.total} cumplidos · racha al terminar: {days(c.streak)} · máxima: {days(c.best)}</p>
            <p className="text-xs muted">Cerrado{c.closedAt ? ` el ${when(c.closedAt)}` : ''}{c.recalculatedAt ? `. Recalculado el ${when(c.recalculatedAt)}; la nota original fue ${c.was}%` : ''}.</p>
          </div>
          <Items items={c.items} events={c.events} />
          {asking ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="basis-full text-amber-700 dark:text-amber-400">Vuelve a calcular la nota con el historial guardado. Quedará anotado que se recalculó.</span>
              <button type="button" className={linkBtn} onClick={() => { setAsking(false); onRecalc() }}>Recalcular</button>
              <button type="button" className={linkBtn} onClick={() => setAsking(false)}>Cancelar</button>
            </div>
          ) : <button type="button" className={linkBtn} onClick={() => setAsking(true)}>Recalcular este mes</button>}
        </div>
      )}
    </li>
  )
}

export default function StatsView({ stats: api }) {
  const { metrics: m, stats } = api
  const [open, setOpen] = useState(null) // mes cerrado desplegado
  const [msg, setMsg] = useState(null) // { ok, text }
  const historyId = useId()
  const phrases = useMemo(() => advice(m), [m])
  const range = rangeOf(m.pct)
  const closings = Object.values(stats.closings).reverse()
  const older = m.pending.filter((p) => p !== m.due)

  const close = (month, force = false) => {
    const r = api.close(month, { force })
    setMsg(r.ok ? { ok: true, text: `${cap(monthName(month))} ${force ? 'recalculado' : 'cerrado'}: ${r.closing.pct}%.` } : { ok: false, text: r.error })
    if (r.ok) setOpen(month)
  }
  const showLast = () => {
    setOpen(m.last.month)
    requestAnimationFrame(() => document.getElementById(historyId)?.scrollIntoView({ block: 'start' })) // en el celular queda más abajo
  }
  const changeDay = (v) => {
    const day = v === LAST ? LAST : Number(v)
    const r = isClosingDay(day) ? api.setDay(day) : { ok: false, error: 'Ese día no es válido.' }
    setMsg(r.ok ? { ok: true, text: `Tu mes cierra el ${closingDayText(day)}.` } : { ok: false, text: r.error })
  }

  return (
    <section className="space-y-6">
      <header>
        <p className="text-sm muted">Estadísticas</p>
        <h1 className="page-title mt-1">{cap(monthName(m.period.month))}</h1>
        <p className="mt-1 text-sm muted">{spanText(m.period)}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)_minmax(0,1.2fr)]">
        <section className="card px-5 py-4" aria-label="Cumplimiento del mes">
          <h2 className="text-sm muted">Cumplimiento</h2>
          {m.pct == null ? (
            <>
              <p className="mt-2 text-lg font-medium">Aún sin nota</p>
              <p className="mt-1 text-sm muted">Aparecerá cuando termine el primer día con algo programado, o al marcar lo de hoy.</p>
            </>
          ) : (
            <>
              <p className={`mb-3 mt-1 text-5xl font-semibold tracking-tight tabular-nums ${TONE[range.id]}`}>{m.pct}<span className="text-2xl">%</span></p>
              <Bar pct={m.pct} />
              <p className="mt-3 font-medium">{range.phrase}</p>
              <p className="mt-1 text-xs muted">{m.done} de {m.total} cumplidos hasta hoy</p>
            </>
          )}
        </section>
        <section className="card px-5 py-4" aria-label="Racha">
          <h2 className="text-sm muted">Racha</h2>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{days(m.streak)}</p>
          <p className="mt-1 text-sm muted">Máxima: {days(m.best)}</p>
          <p className="mt-3 text-xs muted">Días con todo lo programado cumplido.</p>
        </section>
        <div className="grid sm:col-span-2 lg:col-span-1"><Rotator phrases={phrases} seed={Number(m.today.slice(8))} /></div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <section className="card space-y-4 px-5 py-4">
            <h2 className="section-title">Por hábito</h2>
            {m.total ? <Items items={m.items} events={m.events} /> : <p className="text-sm muted">Todavía no hay días que contar en este periodo.</p>}
          </section>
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
              <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
                <li>Cada actividad programada un día cuenta como una. Una carpeta cuenta cuando completas todas sus subtareas, igual que en Hoy.</li>
                <li>Solo cuentan los días transcurridos desde que creaste cada hábito. Hoy suma lo que marques y no resta lo pendiente.</li>
                <li>Los días sin nada programado no suman ni rompen la racha.</li>
                <li>Solo se marca hoy; los días pasados no se reescriben. Editar o eliminar un hábito cuenta desde hoy: antes sigue contando como era.</li>
              </ul>
            </details>
          </section>
        </div>

        <section className="card space-y-4 px-5 py-4">
          <h2 className="section-title">Cierre mensual</h2>
          {m.due ? (
            <div className="space-y-3">
              <p className="text-sm">{cap(monthName(m.due.month))} terminó con <span className="font-medium tabular-nums">{m.due.pct}%</span>. Al cerrarlo se guarda tal como está.</p>
              <button type="button" className={primaryBtn} onClick={() => close(m.due.month)}>Cerrar mes</button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm muted">El periodo en curso termina el {dayText(m.period.end)}; podrás cerrarlo al día siguiente.</p>
              {m.last && <button type="button" className={plainBtn} aria-controls={historyId} onClick={showLast}>Resumen mensual</button>}
            </div>
          )}
          <p role="status" className={`text-sm ${msg ? '' : 'hidden'} ${msg?.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{msg?.text}</p>
          <Field label="Día de cierre" hint="Cambia los periodos sin cerrar; los meses cerrados se quedan como están.">
            <select className={selectCls} value={String(stats.closingDay)} onChange={(e) => changeDay(e.target.value)}>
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
            <h3 className="text-sm font-medium">Cierres anteriores</h3>
            {closings.length ? (
              <ul className="mt-1">
                {closings.map((c) => <Closing key={c.month} c={c} open={open === c.month} onToggle={() => setOpen(open === c.month ? null : c.month)} onRecalc={() => close(c.month, true)} />)}
              </ul>
            ) : <p className="mt-1 text-sm muted">Aquí quedará cada mes que cierres.</p>}
          </div>
        </section>
      </div>
    </section>
  )
}
