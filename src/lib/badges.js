// Insignias por mérito (lógica pura). Se ganan solas con el historial: no hay ninguna acción que las dé. Cada evaluador devuelve
// { on, value, goal, text }: el día en que se cumplió ('' si aún no) y el avance.
//
// SOLO CON DÍAS TERMINADOS. `on` es siempre anterior a hoy: lo de hoy aún se puede deshacer. Una vez ganada queda guardada con su
// fecha (profile.js) y no se pierde por eliminar hábitos, borrar un año o corregir un movimiento.
//
// «1 MES» es un ciclo de cierre completo y terminado (con el día de cierre del usuario), no 30 días sueltos.
//   Lectura y entrenamiento: el mismo hábito existió todo el ciclo con ese nombre, tocó al menos MIN_TIMES veces y se cumplió el
//   85 %. Renombrar un hábito viejo no sirve: cada día cuenta con el nombre que tenía entonces.
//   Economista: 50/30/20 literal sobre lo que entró (no los porcentajes del usuario, que se pueden cambiar después), con gastos
//   anotados a mano en al menos MIN_SPEND_DAYS días distintos.
import { fold } from './advice.js'
import { addDays, fromKey, toKey, weekdayIndex } from './dates.js'
import { allocate, DEFAULT_SPLIT } from './budgetSplit.js'
import { own } from './financeStats.js'
import { fallsOn } from './habits.js'
import { isFolder } from './folders.js'
import { outcomeOf as goalOutcome } from './goals.js'
import { costOf, returnsOf } from './investments.js'
import { GOAL_DAYS } from './level.js'
import { periodAt, periodOf, shiftDay, shiftMonth } from './periods.js'
import { strictRuns } from './quit.js'
import { spans, walkDays } from './stats.js'
import { noteOf } from './times.js'

export const RATE = 85
export const MIN_TIMES = 8
export const MIN_SPEND_DAYS = 8
export const STRICT_DAYS = 30
export const FOCUS_DAYS = 14
export const MIN_FOCUS = 600 // segundos: un temporizador más corto no cuenta
export const GOALS_NEEDED = 3
export const YEAR_AVG = 80
const MAX_CYCLES = 120

export const BADGES = [
  { id: 'economist', name: 'Economista disciplinado', xp: 250, how: `Un ciclo de Finanzas completo dentro del 50/30/20: Necesidades y Gustos sin excederse, 20 % apartado en Ahorro / Inversión y gastos anotados en al menos ${MIN_SPEND_DAYS} días.` },
  { id: 'reader', name: 'Lector habitual', xp: 250, how: `Un ciclo completo con un hábito de lectura cumplido al ${RATE} % o más, con al menos ${MIN_TIMES} días programados.` },
  { id: 'gym', name: 'Gym bro', xp: 250, how: `Un ciclo completo con un hábito de gym o entrenamiento cumplido al ${RATE} % o más, con al menos ${MIN_TIMES} días programados.` },
  { id: 'investor', name: 'Inversor frío', xp: 250, how: 'Recuperar el 100 % de lo que costó una inversión y terminarla con ganancia. Se confirma al día siguiente.' },
  { id: 'unbreakable', name: 'Inquebrantable', xp: 250, how: `${STRICT_DAYS} días seguidos sin recaída en un hábito que quieres dejar del todo.` },
  { id: 'architect', name: 'Arquitecto del tiempo', xp: 250, how: `${FOCUS_DAYS} días seguidos con al menos un temporizador de ${MIN_FOCUS / 60} minutos o más terminado hasta el final. Cuenta desde que existe esta insignia: antes no se guardaban.` },
  { id: 'sniper', name: 'Francotirador de metas', xp: 250, how: `${GOALS_NEEDED} metas cumplidas a tiempo, cada una al menos ${GOAL_DAYS} días después de crearla. Se confirma al día siguiente.` },
  { id: 'iron', name: 'Año de hierro', xp: 500, how: `Los 12 meses de un año cerrados en Hábitos, con un promedio de ${YEAR_AVG} % o más.` },
]
export const BADGE_IDS = BADGES.map((b) => b.id)

// ---------- Reconocer un hábito por su nombre ----------

const READ = /\b(?:re)?(?:leer|leo|lee|leyendo)\b|\blecturas?\b|\blibros?\b|\bnovelas?\b|\bkindle\b|\bread(?:ing)?\b|\bpaginas\b/
const NOT_READ = /correo|e-?mails?\b|mensajes?|whatsapp|notificacion|chats?\b|paginas web/
const GYM = /\bgym\b|\bgi[mn]n?asio\b|\bentren\w*|\bpesas\b|\bmancuernas?\b|\bmusculacion\b|\bhipertrofia\b|\bcrossfit\b|\bcalistenia\b|\bworkout\b|\bejercicios?\b|\bejercitar\w*|\b(?:leg|push|pull) ?day\b/
const NOT_GYM = /perr[oa]|mascota|ingles|idioma|matematic|gramatic|fisica|respira|mental|escritura/
export const isReading = (text) => { const t = fold(String(text || '')); return READ.test(t) && !NOT_READ.test(t) }
export const isGym = (text) => { const t = fold(String(text || '')); return GYM.test(t) && !NOT_GYM.test(t) }

// ---------- Evaluadores ----------

const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5)

// Ciclos ya terminados desde `first`, del más antiguo al más reciente.
function finished(first, stats, today) {
  const out = []
  if (!first || first >= today) return out
  let m = periodAt(first, stats).month
  const min = shiftMonth(periodAt(today, stats).month, -MAX_CYCLES)
  if (m < min) m = min
  for (let p = periodOf(m, stats); p.end < today; m = shiftMonth(m, 1), p = periodOf(m, stats)) out.push(p)
  return out
}

// Un hábito (o carpeta, o subtarea) cuyo nombre o nota encaja, cumplido durante un ciclo entero.
function monthly(match, { habits, completions, archive, stats, today }, word) {
  // Cada carpeta que no encaja por sí misma se mira por dentro: sus subtareas cuentan aparte.
  const itself = (h) => match(h.name) || match(noteOf(h))
  const parts = (h) => (itself(h) ? [h.id] : isFolder(h) ? h.items.filter((i) => match(i.name)).map((i) => i.id) : [])
  const spanOf = {}
  const seen = new Set([...habits, ...archive].filter((h) => h.freq.type !== 'once').flatMap(parts))
  for (const id of seen) for (const s of Object.values(spans(habits, completions, archive, (h) => h.freq.type !== 'once' && parts(h).includes(id)))) spanOf[id] = s
  const count = {} // mes -> id -> { done, total }
  const first = Object.values(spanOf).reduce((a, s) => (!a || s.from < a ? s.from : a), '')
  const periods = finished(first, stats, today)
  const now = periodAt(today, stats)
  let i = 0
  if (first) walkDays(habits, completions, archive, periods[0]?.start > first ? periods[0].start : first, today, (k, due, has) => {
    while (periods[i] && k > periods[i].end) i++
    const m = (periods[i] || now).month
    for (const h of due) {
      if (h.freq.type === 'once') continue
      for (const id of parts(h)) {
        const ok = has(id)
        if (!ok && k === today) continue
        const row = ((count[m] ||= {})[id] ||= { done: 0, total: 0 })
        row.total++
        if (ok) row.done++
      }
    }
  })
  const whole = (id, p) => spanOf[id].from <= p.start && (!spanOf[id].to || spanOf[id].to >= p.end)
  for (const p of periods) for (const [id, r] of Object.entries(count[p.month] || {})) {
    if (r.total >= MIN_TIMES && (r.done / r.total) * 100 >= RATE && whole(id, p)) return { on: p.end, value: r.done, goal: Math.ceil((r.total * RATE) / 100), text: `${r.done} de ${r.total} días` }
  }
  // Avance del ciclo en curso: lo que toca hasta que acabe.
  let best = null
  for (const h of habits) for (const id of h.freq.type === 'once' ? [] : parts(h)) {
    let total = count[now.month]?.[id]?.total || 0
    const done = count[now.month]?.[id]?.done || 0
    const marked = (completions[today] || []).includes(id)
    for (let d = fromKey(marked ? shiftDay(today, 1) : today), k = toKey(d); k <= now.end; d = addDays(d, 1), k = toKey(d)) if (fallsOn(h.freq, k, weekdayIndex(d))) total++
    const goal = Math.max(MIN_TIMES, Math.ceil((total * RATE) / 100))
    const lost = (count[now.month]?.[id]?.total || 0) - done
    const row = { done, goal, total, late: spanOf[id]?.from > now.start || total < MIN_TIMES, over: total - lost < goal }
    if (!best || Number(best.late || best.over) > Number(row.late || row.over) || (best.late === row.late && best.over === row.over && done / goal > best.done / best.goal)) best = row
  }
  if (!best) return { on: '', value: 0, goal: 1, text: `Aún no tienes un hábito de ${word}.` }
  const text = best.late ? 'Contará desde el próximo ciclo completo.' : best.over ? `Este ciclo ya no llega al ${RATE} %; el próximo empieza de cero.` : `${best.done} de ${best.goal} días este ciclo.`
  return { on: '', value: best.late || best.over ? 0 : best.done, goal: best.goal, text }
}

function economist({ finance, stats, today }) {
  const o = own(stats)
  const all = [...finance.incomes, ...finance.extras, ...finance.expenses]
  const first = all.reduce((a, x) => (!a || x.date < a ? x.date : a), '')
  const look = (p) => {
    const on = (x) => x.date >= p.start && x.date <= p.end && x.date <= today
    const income = [...finance.incomes, ...finance.extras].filter(on).reduce((a, x) => a + x.amount, 0)
    const spent = { needs: 0, wants: 0, savings: 0 }
    const days = new Set()
    for (const e of finance.expenses) if (on(e)) { spent[e.block] += e.amount; if (!e.ruleId) days.add(e.date) }
    const alloc = allocate(income, DEFAULT_SPLIT)
    const over = spent.needs > alloc.needs || spent.wants > alloc.wants
    return { income, days: days.size, over, saved: income > 0 ? Math.min(1, spent.savings / Math.max(1, alloc.savings)) : 0, ok: income > 0 && !over && spent.savings >= alloc.savings && days.size >= MIN_SPEND_DAYS }
  }
  for (const p of finished(first, o, today)) if (look(p).ok) return { on: p.end, value: 1, goal: 1, text: '' }
  const c = look(periodAt(today, o))
  if (!c.income) return { on: '', value: 0, goal: 100, text: 'Registra tus ingresos de este ciclo.' }
  if (c.over) return { on: '', value: 0, goal: 100, text: 'Este ciclo ya se pasó del 50/30/20; el próximo empieza de cero.' }
  return { on: '', value: Math.floor(100 * Math.min(c.saved, c.days / MIN_SPEND_DAYS)), goal: 100, text: `Este ciclo: ${Math.floor(c.saved * 100)} % del ahorro y gastos en ${Math.min(c.days, MIN_SPEND_DAYS)} de ${MIN_SPEND_DAYS} días.` }
}

function investor({ investments, finance, today }) {
  let on = ''
  let best = 0
  for (const x of investments.items) {
    const f = x.finalSettlement
    if (x.status === 'closed') {
      const day = [x.closedAt, x.statusAt ? toKey(new Date(x.statusAt)) : ''].sort().at(-1)
      if (f.result > 0 && day < today && (!on || day < on)) on = day
      else if (f.result > 0) best = 99
    } else best = Math.max(best, Math.min(99, Math.floor((returnsOf(finance, x.id).reduce((a, r) => a + r.amount, 0) / costOf(x)) * 100)))
  }
  return { on, value: best, goal: 100, text: investments.items.length ? `Lo más cerca: ${best} % recuperado.` : 'Aún no registras inversiones.' }
}

function unbreakable({ habits, archive, slips, purged, today }) {
  const runs = strictRuns(habits, archive, slips, today, STRICT_DAYS, purged?.quits)
  const on = runs.map((r) => r.reached).filter(Boolean).sort()[0] || ''
  const top = runs.reduce((a, r) => (r.current > (a?.current ?? -1) ? r : a), null)
  return { on, value: Math.min(STRICT_DAYS, top?.current || 0), goal: STRICT_DAYS, text: top ? `«${top.name}»: ${top.current} de ${STRICT_DAYS} días.` : 'Aún no tienes un hábito que dejar del todo.' }
}

// La racha de días con un temporizador terminado. days: fechas en orden.
export function focusRun(days, today) {
  let run = 0
  let last = ''
  let on = ''
  for (const d of days) {
    if (d > today) break
    run = last && daysBetween(last, d) === 1 ? run + 1 : 1
    if (run >= FOCUS_DAYS && !on && d < today) on = d
    last = d
  }
  return { on, current: last && daysBetween(last, today) <= 1 ? run : 0 }
}
function architect({ timers, today }) {
  const { on, current } = focusRun(timers, today)
  return { on, value: Math.min(FOCUS_DAYS, current), goal: FOCUS_DAYS, text: `${current} de ${FOCUS_DAYS} días seguidos.` }
}

// Metas que cuentan: a tiempo, con GOAL_DAYS días o más de trabajo y en un día ya terminado. -> [{ id, on }] por fecha
export const solidGoals = (goals, today) => goals.items.filter((g) => goalOutcome(g, today) === 'met' && g.on < today && daysBetween(g.createdAt, g.on) >= GOAL_DAYS).map(({ id, on }) => ({ id, on })).sort((a, b) => (a.on + a.id < b.on + b.id ? -1 : 1))
function sniper({ goals, today }) {
  const met = solidGoals(goals, today)
  return { on: met[GOALS_NEEDED - 1]?.on || '', value: Math.min(GOALS_NEEDED, met.length), goal: GOALS_NEEDED, text: `${met.length} de ${GOALS_NEEDED} metas.` }
}

function iron({ stats, today }) {
  const by = {}
  for (const [m, c] of Object.entries(stats.closings)) (by[m.slice(0, 4)] ||= []).push(c.pct)
  const avg = (l) => l.reduce((a, n) => a + n, 0) / l.length
  const year = today.slice(0, 4)
  const on = Object.keys(by).sort().find((y) => y < year && by[y].length === 12 && avg(by[y]) >= YEAR_AVG)
  const mine = by[year] || []
  return { on: on ? `${on}-12-31` : '', value: mine.length, goal: 12, text: mine.length ? `${year}: ${mine.length} de 12 meses cerrados, promedio ${Math.floor(avg(mine))} %.` : `${year}: ningún mes cerrado todavía.` }
}

// Por partes, para recalcular solo lo que cambió: { id: { on, value, goal, text } }.
export const habitBadges = (x) => ({ reader: monthly(isReading, x, 'lectura'), gym: monthly(isGym, x, 'gym o entrenamiento'), unbreakable: unbreakable(x), iron: iron(x) })
export const moneyBadges = (x) => ({ economist: economist(x), investor: investor(x), sniper: sniper(x) })
export const focusBadges = (x) => ({ architect: architect(x) })
