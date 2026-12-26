import { useMemo, useRef, useState } from 'react'
import { ChevronRight, TriangleAlert } from 'lucide-react'
import BadgeModal from '../BadgeModal.jsx'
import { BadgeIcon } from '../BadgeMedal.jsx'
import Fill from '../Fill.jsx'
import Select from '../Select.jsx'
import Modal, { Field, Segmented, fieldCls } from './Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import { BADGES, bedrock } from '../../lib/badges.js'
import { fmtOnceLong } from '../../lib/habits.js'
import { fmtShort, fromKey } from '../../lib/dates.js'
import { moneySince } from '../../lib/epoch.js'
import { expenseTitle, formatMoney, parseAmount } from '../../lib/finance.js'
import { FLOORS, goalPlan, HIGH_RATE, MONTHS, openingFor, pyramid } from '../../lib/pyramid.js'
import { splitOf } from '../../lib/budgetSplit.js'
import { useLive } from '../../lib/stage.js'
import { langOf, locale, pct, tr, trn } from '../../lib/i18n.js'

const NAME = { get base() { return tr('Base: fondo de emergencia') }, get goals() { return tr('Metas y patrimonio') }, get growth() { return tr('Inversión y crecimiento') } }
const HUE = { base: '--hue-emerald', goals: '--hue-violet', growth: '--hue-amber' }

// ---------- Dibujo: tres bloques isométricos, cada uno en su propio SVG para moverlo entero ----------

const CX = 120
// Rombo de semiancho w a la altura h: izquierda, frente, derecha, fondo.
const ring = (w, h) => [[CX - w, 196 - h], [CX, 196 - h + w / 2], [CX + w, 196 - h], [CX, 196 - h - w / 2]]
const pts = (...list) => list.map((p) => p.map((n) => Math.round(n * 10) / 10).join(',')).join(' ')
const SHAPE = { base: [100, 72, 0, 44], goals: [66, 40, 52, 94], growth: [34, 0, 102, 156] } // ancho abajo, ancho arriba, altura abajo, altura arriba

function Block({ floor, value, dim, active, heavy, onPick, order }) {
  const [w0, w1, h0, h1] = SHAPE[floor]
  const t = (value || 0) / 100
  const [low, mid, top] = [ring(w0, h0), ring(w0 + (w1 - w0) * t, h0 + (h1 - h0) * t), ring(w1, h1)]
  const hue = `rgb(var(${HUE[floor]}))`
  return (
    <div className="pyr-block fade-up absolute inset-0" style={{ animationDelay: `${order * 60}ms`, zIndex: order }}>
      <svg viewBox="0 0 240 250" className="pyr-lift block h-full w-full" data-active={active || undefined} style={{ opacity: dim ? 0.5 : 1 }}>
        <g className="pointer-events-auto cursor-pointer" onClick={onPick}>
          <polygon points={pts(low[0], low[1], top[1], top[0])} fill="rgb(var(--slate-400))" fillOpacity=".28" />
          <polygon points={pts(low[1], low[2], top[2], top[1])} fill="rgb(var(--slate-400))" fillOpacity=".16" />
          {w1 > 0 && <polygon points={pts(...top)} fill="rgb(var(--slate-400))" fillOpacity=".1" />}
          {t > 0 && (
            <>
              <polygon points={pts(low[0], low[1], mid[1], mid[0])} fill={hue} fillOpacity=".95" />
              <polygon points={pts(low[1], low[2], mid[2], mid[1])} fill={hue} fillOpacity=".62" />
              <polygon points={pts(...mid)} fill={hue} fillOpacity=".38" />
            </>
          )}
          <path d={`M${pts(low[0], low[1], low[2], top[2], top[1], top[0])} Z M${pts(low[1], top[1])}${w1 > 0 ? ` M${pts(top[0], top[3], top[2])}` : ''}`} fill="none" stroke={hue} strokeOpacity=".8" strokeWidth="1.2" strokeLinejoin="round" />
          {heavy && <path d="M88 236 L96 218 L84 210 L94 194 M150 232 L144 216 L156 208 L150 192" fill="none" stroke="rgb(var(--warn))" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
        </g>
      </svg>
    </div>
  )
}

// Adorno: todo lo que dice está también en los botones de al lado.
export function Drawing({ p, active, onPick }) {
  const box = useRef(null)
  useLive(box)
  return (
    <div ref={box} aria-hidden="true" className="pyr relative mx-auto aspect-[240/250] w-48 shrink-0 sm:w-52">
      <div className="pyr-glow absolute inset-x-4 bottom-2 top-10 rounded-full" />
      {FLOORS.map((f, i) => <Block key={f} floor={f} order={i} value={p[f].pct} dim={i > 0 && !p.base.done} heavy={f === 'base' && p.heavy.length > 0} active={active === f} onPick={() => onPick(f)} />)}
    </div>
  )
}

// ---------- Tarjeta ----------

const SHORT = { get base() { return tr('Base') }, get goals() { return tr('Metas') }, get growth() { return tr('Inversión') } }
// Lo mismo en una tira, arriba del Resumen: los tres pisos de un vistazo. Tocar uno abre su panel sin bajar; el enlace lleva a la pirámide entera.
export function PyramidPeek({ p, onPick }) {
  const see = () => {
    const title = document.getElementById('pyramid-title')
    title?.closest('section').scrollIntoView({ block: 'start' })
    title?.focus({ preventScroll: true })
  }
  return (
    <section aria-labelledby="pyramid-peek" className="card px-4 pb-3 pt-1.5">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 id="pyramid-peek" className="min-w-0 truncate text-sm font-medium">{tr('Pirámide de resiliencia')}</h2>
        <button type="button" className={`${linkBtn} min-h-9 shrink-0`} onClick={see}>{tr('Ver completa')}</button>
      </div>
      <div className="-mx-1 grid grid-cols-3 gap-1">
        {FLOORS.map((f) => (
          <button key={f} type="button" aria-haspopup="dialog" onClick={() => onPick(f)} className="min-h-11 min-w-0 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-ink-800">
            <span className="flex items-baseline justify-between gap-1 text-xs"><span className="truncate muted">{SHORT[f]}</span><span className="font-medium tabular-nums">{p[f].pct == null ? '—' : pct(p[f].pct)}</span></span>
            <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={p[f].pct || 0} color={`rgb(var(${HUE[f]}))`} /></span>
          </button>
        ))}
      </div>
    </section>
  )
}

// Pirámide de Resiliencia Financiera, en Finanzas › Resumen. Los cálculos y sus reglas: lib/pyramid.js. No depende del periodo que se mira.
//   profile: lo guardado del perfil · locked(fecha): borrado o archivado, no se puede editar · onContribute(preset) · onAsk(texto)
//   given: la pirámide ya calculada (la comparte con PyramidPeek) · floor, onFloor: el piso abierto, si lo lleva quien la usa
export default function Pyramid({ given, floor, onFloor, finance, investments, debts, goals, today, profile, locked, onSettings, onContribute, onAssign, onIncome, onDebts, onAsk }) {
  const [mine, setMine] = useState('')
  const [open, setOpen] = onFloor ? [floor, onFloor] : [mine, setMine]
  const [hover, setHover] = useState('')
  const [medal, setMedal] = useState(false)
  const day = profile.reset?.day || ''
  const p = useMemo(() => given || pyramid({ finance, investments, goals, debts, today, day }), [given, finance, investments, goals, debts, today, day, langOf()])
  const badge = useMemo(() => {
    const on = profile.badges.bedrock < today ? profile.badges.bedrock : ''
    const x = bedrock(moneySince({ finance, investments, goals, stats: {}, today }, day))
    return { ...BADGES.find((b) => b.id === 'bedrock'), ...x, on, pct: on ? 100 : x.value }
  }, [finance, investments, goals, today, day, profile.badges, langOf()])
  const money = (c) => formatMoney(c, finance.currency)
  const go = (fn) => (...a) => { setOpen(''); fn(...a) }
  return (
    <section className="card scroll-mt-4 space-y-4 px-5 py-4" aria-labelledby="pyramid-title">
      <div>
        <h2 id="pyramid-title" tabIndex={-1} className="section-title focus:outline-none">{tr('Pirámide de resiliencia')}</h2>
        <p className="mt-1 text-xs muted">{tr('Qué tan firme está tu dinero, piso a piso. Es una guía, no asesoría financiera.')}</p>
      </div>
      <Drawing p={p} active={hover || open} onPick={setOpen} />
      <ul className="space-y-1">
        {[...FLOORS].reverse().map((f) => (
          <li key={f}>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen(f)} onPointerEnter={() => setHover(f)} onPointerLeave={() => setHover('')} onFocus={() => setHover(f)} onBlur={() => setHover('')}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-ink-800">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: `rgb(var(${HUE[f]}))` }} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{NAME[f]}</span>
                <span className="block text-xs muted">{lineOf(p, f, money)}</span>
              </span>
              <span className="shrink-0 text-sm font-medium tabular-nums">{p[f].pct == null ? '—' : pct(p[f].pct)}</span>
              <ChevronRight size={16} className="shrink-0 muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {p.base.target > 0 && !p.base.done && <p className="text-xs">{tr('Tu Base aún no está completa. Puedes seguir aportando donde quieras; completar primero el colchón suele dar más tranquilidad ante un imprevisto.')}</p>}
      {p.heavy.length > 0 && (
        <p className="flex items-start gap-2 text-xs"><TriangleAlert size={14} className="mt-px shrink-0 text-warn" aria-hidden="true" /><span>{trn(p.heavy.length, 'Una deuda de alto interés pesa sobre tu cimiento.', '{n} deudas de alto interés pesan sobre tu cimiento.')} <button type="button" className={linkBtn} onClick={() => setOpen('base')}>{tr('Ver detalle')}</button></span></p>
      )}
      <Loose p={p} money={money} locked={locked} onAssign={onAssign} />
      <button type="button" aria-haspopup="dialog" onClick={() => setMedal(true)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-ink-800">
        <span className={badge.on ? '' : 'opacity-60'}><BadgeIcon id="bedrock" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{badge.name}</span><span className="block text-xs muted">{badge.on ? tr('Desbloqueada') : tr('Bloqueada · {text}', { text: badge.text })}</span></span>
        <ChevronRight size={16} className="shrink-0 muted" aria-hidden="true" />
      </button>
      {day && <p className="text-xs muted">{tr('Cuenta desde el {day}, cuando empezaste de 0.', { day: fmtOnceLong(day) })}</p>}
      {open && <Detail floor={open} p={p} finance={finance} today={today} money={money} onClose={() => setOpen('')} onSettings={onSettings} onContribute={go(onContribute)} onIncome={go(onIncome)} onDebts={go(onDebts)} onAsk={go(onAsk)} />}
      {medal && <BadgeModal id="bedrock" own={badge} onClose={() => setMedal(false)} />}
    </section>
  )
}

function lineOf(p, f, money) {
  const x = p[f]
  if (x.pct == null) return f === 'goals' ? (x.extra ? tr('{have} apartados, sin metas abiertas', { have: money(x.extra) }) : tr('Aún sin metas de ahorro')) : f === 'growth' && x.have ? tr('{have} aportados', { have: money(x.have) }) : tr('Falta saber cuánto gastas al mes')
  return x.done ? tr('Completo: {have}', { have: money(x.have) }) : tr('{have} de {target}', { have: money(x.have), target: money(x.target) })
}

// Lo que no se sabe a qué piso va: se dice y se deja asignar, nunca se adivina.
const SHOWN = 4
function Loose({ p, money, locked, onAssign }) {
  const { total, items } = p.loose
  if (!total) return null
  const rows = items.filter((x) => !locked(x.date))
  return (
    <details className="group rounded-lg border border-slate-200 px-3 dark:border-ink-700">
      <summary className="flex min-h-11 cursor-pointer items-center text-xs">{tr('{total} de Ahorro / Inversión sin destino: no llenan ningún piso.', { total: money(total) })}</summary>
      <ul className="space-y-1 pb-2">
        {rows.slice(0, SHOWN).map((x) => (
          <li key={x.id} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{expenseTitle(x)} · {fmtShort(fromKey(x.date))}</span>
            <span className="tabular-nums">{money(x.amount)}</span>
            <button type="button" className={`${linkBtn} min-h-9`} onClick={() => onAssign(x)} aria-label={tr('Asignar {title}', { title: expenseTitle(x) })}>{tr('Asignar')}</button>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && <p className="pb-2 text-xs muted">{tr('Y {n} más: al asignar uno aparece el siguiente.', { n: rows.length - SHOWN })}</p>}
      {rows.length < items.length && <p className="pb-2 text-xs muted">{tr('Los de años archivados no se pueden cambiar sin reabrir el año.')}</p>}
    </details>
  )
}

// ---------- Panel de un piso ----------

function Detail({ floor, p, finance, today, money, onClose, onSettings, onContribute, onIncome, onDebts, onAsk }) {
  const x = p[floor]
  const plan = goalPlan(p, floor, finance, today)
  const units = plan && (plan.amount / 100).toFixed(2).replace(/\.00$/, '')
  const date = plan && fromKey(plan.date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) // sin día de la semana: lo lee también Dipas
  const hasFundGoal = floor === 'base' && p.fundGoal?.state === 'open'
  const ask = floor === 'goals' ? tr('Quiero crear una meta de ahorro') : plan && (floor === 'base' ? tr('Quiero ahorrar {units} para mi fondo de emergencia antes del {date}', { units, date }) : tr('Quiero ahorrar {units} para invertir antes del {date}', { units, date }))
  const open = floor === 'goals' ? x.items.filter((g) => g.have < g.target) : []
  const preset = { block: 'savings', ...(floor === 'growth' ? { subtype: 'investment' } : { subtype: 'savings', ...(floor === 'base' ? { fund: true } : open.length === 1 ? { goalId: open[0].id } : {}) }) }
  return (
    <Modal title={NAME[floor]} onClose={onClose}>
      <div className="space-y-2">
        <p className="text-3xl font-semibold tabular-nums">{x.pct == null ? '—' : pct(x.pct)}</p>
        {x.pct != null && <div role="progressbar" aria-label={NAME[floor]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={x.pct} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={x.pct} color={`rgb(var(${HUE[floor]}))`} /></div>}
        <p className="text-sm tabular-nums">{x.pct == null ? lineOf(p, floor, money) : x.done ? tr('Completo: {have} de {target}.', { have: money(x.have), target: money(x.target) }) : tr('Llevas {have} de {target}. Faltan {missing}.', { have: money(x.have), target: money(x.target), missing: money(x.missing) })}</p>
        {floor !== 'base' && p.base.target > 0 && !p.base.done && <p className="text-xs muted">{tr('Tu Base va al {pct}. Este piso está abierto; solo se ve más tenue mientras completas el colchón.', { pct: pct(p.base.pct) })}</p>}
      </div>

      {floor === 'base' && <BaseDetail p={p} finance={finance} today={today} money={money} onSettings={onSettings} onIncome={onIncome} onDebts={onDebts} />}
      {floor === 'goals' && (
        <div className="space-y-2 text-xs">
          <p className="muted">{tr('Suma lo que apartas como Ahorro y vinculas a una meta. El objetivo es el total de tus metas de ahorro, sin las abandonadas.')}</p>
          <Rows list={x.items.map((g) => [g.id, g.title, tr('{have} de {target}', { have: money(g.have), target: money(g.target) })])} />
          {x.extra > 0 && <p className="muted">{tr('{extra} aparte: pasan del monto de su meta, o la meta se abandonó o eliminó.', { extra: money(x.extra) })}</p>}
        </div>
      )}
      {floor === 'growth' && (
        <div className="space-y-2 text-xs">
          <p className="muted">{tr('Suma los gastos que registras como Inversión. La referencia es el mismo monto que tu Base: sirve para ver el equilibrio, no es una recomendación de cuánto invertir. Aquí cuenta lo aportado, no lo que vale hoy.')}</p>
          <Rows list={x.items.map((i) => [i.id, i.title, money(i.have)])} />
          {x.back > 0 && <p className="muted">{tr('{back} de inversiones terminadas ya no cuentan: ese dinero volvió.', { back: money(x.back) })}</p>}
          {x.unrecorded.length > 0 && <p>{tr('Sin aporte registrado, no suman: {names}. Si ese dinero salió de tus finanzas, regístralo como gasto de Inversión vinculado.', { names: x.unrecorded.slice(0, 5).join(', ') })}</p>}
        </div>
      )}

      <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-ink-700">
        <button type="button" className={`${primaryBtn} w-full`} onClick={() => onContribute(preset)}>{tr('Registrar un aporte')}</button>
        {ask && !hasFundGoal && (
          <>
            <button type="button" className={`${plainBtn} w-full`} onClick={() => onAsk(ask)}>{tr('Preparar la meta con Dipas')}</button>
            <p className="text-xs muted">{plan ? (plan.monthly > 0 ? tr('Propuesta: {amount} hasta el {date}, al ritmo de tu parte de Ahorro / Inversión ({monthly} al mes). Puedes cambiar el mensaje antes de enviarlo.', { amount: money(plan.amount), date, monthly: money(plan.monthly) }) : tr('Propuesta: {amount} hasta el {date}. Puedes cambiar el mensaje antes de enviarlo.', { amount: money(plan.amount), date })) : tr('Dipas te preguntará cuánto y para cuándo.')} {tr('No se crea nada hasta que confirmes la tarjeta.')}{floor === 'growth' ? ` ${tr('La meta junta el dinero; este piso sube cuando lo registres como Inversión.')}` : floor === 'base' ? ` ${tr('Después, elígela arriba como la meta de este fondo.')}` : ''}</p>
          </>
        )}
      </div>
    </Modal>
  )
}

const Rows = ({ list }) => list.length > 0 && <ul className="space-y-1">{list.map(([id, a, b]) => <li key={id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{a}</span><span className="shrink-0 tabular-nums">{b}</span></li>)}</ul>

function BaseDetail({ p, finance, today, money, onSettings, onIncome, onDebts }) {
  const { monthly, fixed, share, months, opening } = p.base
  const part = pct(splitOf(finance).needs)
  const choices = p.saving.filter((g) => g.state === 'open' || g.id === p.fundGoal?.id)
  return (
    <>
      {monthly > 0 ? (
        <div className="space-y-2">
          <Segmented compact label={tr('Meses del fondo de emergencia')} options={[...new Set([...MONTHS, months])].sort((a, b) => a - b).map((n) => [n, trn(n, '{n} mes', '{n} meses')])} value={months} onChange={(n) => onSettings({ months: n })} />
          <p className="text-xs muted">{tr('{monthly} al mes × {months}. Se usa lo mayor entre tus gastos fijos de Necesidades ({fixed}) y el {part} de tus ingresos fijos ({share}).', { monthly: money(monthly), months, fixed: money(fixed), part, share: money(share) })}</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm">{tr('Sin gastos fijos de Necesidades ni ingresos fijos no se puede calcular un objetivo. Registra uno de los dos.')}</p>
          <button type="button" className={plainBtn} onClick={onIncome}>{tr('Agregar ingreso fijo')}</button>
        </div>
      )}
      <Balance p={p} finance={finance} today={today} money={money} opening={opening} onSettings={onSettings} />
      {choices.length > 0 && (
        <Field label={tr('Meta de ahorro que representa este fondo (opcional)')} hint={tr('Lo que le aportes llena la Base y no se cuenta otra vez en el piso de Metas.')}>
          <Select value={p.fundGoal?.id || ''} onChange={(goalId) => onSettings({ goalId })} options={[['', tr('Ninguna')], ...choices.map((g) => [g.id, g.title])]} />
        </Field>
      )}
      {p.heavy.length > 0 && (
        <div className="space-y-2 rounded-lg bg-warn/10 px-3 py-2.5 text-xs">
          <p className="flex items-start gap-2 font-medium"><TriangleAlert size={14} className="mt-px shrink-0 text-warn" aria-hidden="true" />{tr('Peso sobre el cimiento')}</p>
          <Rows list={p.heavy.map((d) => [d.id, d.name, `${tr('{rate} al año', { rate: pct(Math.round(d.rate)) })}${d.left ? ` · ${money(d.left)}` : ''}`])} />
          <p>{tr('Aquí llamamos alto interés a {rate} efectivo anual o más. No cambia tu porcentaje, pero su costo crece mientras dura.', { rate: pct(HIGH_RATE) })}</p>
          <button type="button" className={`${linkBtn} min-h-9`} onClick={onDebts}>{tr('Ver deudas')}</button>
        </div>
      )}
    </>
  )
}

// Saldo real del fondo: se declara el total o lo que se usó. Se guarda como saldo de partida de hoy (openingFor).
function Balance({ p, finance, today, money, opening, onSettings }) {
  const [mode, setMode] = useState('') // '' | 'total' | 'used'
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const start = (m) => { setMode(m); setText(''); setError('') }
  const save = () => {
    const n = String(text).trim() === '0' ? 0 : parseAmount(text)
    if (n == null || (mode === 'used' && !n)) return setError(tr('Escribe un monto válido, ej. 250 o 250.50.'))
    if (mode === 'used' && n > p.base.have) return setError(tr('El fondo tiene {have}. Si no cuadra, corrige el total.', { have: money(p.base.have) }))
    onSettings({ opening: openingFor(p, mode === 'used' ? p.base.have - n : n, today, finance) })
    start('')
  }
  return (
    <div className="space-y-2">
      <p className="text-xs muted">{opening ? tr('Saldo declarado el {date}, más tus aportes al Fondo de emergencia desde ese día.', { date: fmtOnceLong(opening.date) }) : tr('Suma tus aportes con destino Fondo de emergencia. Si ya tenías algo guardado, decláralo.')}</p>
      {mode ? (
        <div className="space-y-2">
          <Field label={mode === 'total' ? tr('¿Cuánto hay ahora en el fondo? ({currency})', { currency: finance.currency }) : tr('¿Cuánto usaste del fondo? ({currency})', { currency: finance.currency })} error={error} hint={mode === 'used' ? tr('Solo ajusta la pirámide: el gasto en sí regístralo como siempre, en su bloque.') : ''}>
            <input className={fieldCls} inputMode="decimal" autoFocus value={text} aria-invalid={!!error} onChange={(e) => { setText(e.target.value); setError('') }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }} />
          </Field>
          <div className="flex gap-2"><button type="button" className={plainBtn} onClick={save}>{tr('Guardar')}</button><button type="button" className={`${linkBtn} px-2`} onClick={() => start('')}>{tr('Cancelar')}</button></div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4">
          <button type="button" className={`${linkBtn} min-h-9`} onClick={() => start('total')}>{tr('Ajustar el saldo')}</button>
          {p.base.have > 0 && <button type="button" className={`${linkBtn} min-h-9`} onClick={() => start('used')}>{tr('Usé parte del fondo')}</button>}
        </div>
      )}
    </div>
  )
}
