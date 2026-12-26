// Insignias por mérito (lógica pura). Se ganan solas con el historial: no hay ninguna acción que las dé. Cada evaluador devuelve
// { on, value, goal, text }: el día en que se cumplió ('' si aún no) y el avance.
//
// SOLO CON DÍAS TERMINADOS. `on` es siempre anterior a hoy: lo de hoy aún se puede deshacer. Una vez ganada queda guardada con su
// fecha (profile.js) y no se pierde por eliminar hábitos, borrar un año o corregir un movimiento.
//
// «1 MES» es un ciclo de cierre completo y terminado (con el día de cierre del usuario), no 30 días sueltos.
//   Deportes, hobbys y estudio (activities.js dice cuál es cada hábito): el mismo hábito existió todo el ciclo con ese nombre, tocó un
//   mínimo de veces y se cumplió el 85 %. Lo que se hace a diario, 8 veces; lo que suele ser semanal, 4, que al 85 % son todas (minTimes).
//   Renombrar un hábito viejo no sirve: cada día cuenta con el nombre que tenía entonces.
//
// XP. Las insignias de actividad añadidas después valen 50 y no 250: se conceden también por lo ya hecho, y muchas de golpe no deben
// disparar el nivel de nadie. Las que cuentan algo que YA da XP por su cuenta (rachas, días limpios, metas, ciclos con varias actividades)
// valen 0: son un reconocimiento, no XP por partida doble.
//
// NADA QUE SE PUEDA FALSEAR HACIA ATRÁS. Las nuevas salen de lo que solo se puede marcar el mismo día (hábitos, recaídas, temporizadores), de metas
// con fecha de creación inmutable, o de movimientos anotados a mano el mismo día de su fecha: poner gastos viejos no suma.
//   Economista: 50/30/20 literal sobre lo que entró (no los porcentajes del usuario, que se pueden cambiar después), con gastos
//   anotados a mano en al menos MIN_SPEND_DAYS días distintos.
import { ACTIVITY_IDS, activityOf, examplesOf, minTimes, MIN_TIMES, wordOf } from './activities.js'
import { addDays, fromKey, toKey, weekdayIndex } from './dates.js'
import { allocate, DEFAULT_SPLIT } from './budgetSplit.js'
import { own } from './financeStats.js'
import { fallsOn } from './habits.js'
import { GOOD, goodDays } from './food.js'
import { isFolder } from './folders.js'
import { outcomeOf as goalOutcome } from './goals.js'
import { costOf, returnsOf } from './investments.js'
import { GOAL_DAYS } from './level.js'
import { BALANCED, DEFAULT_MONTHS, monthsOf, pyramid } from './pyramid.js'
import { periodAt, periodOf, shiftDay, shiftMonth } from './periods.js'
import { failedDays, strictRuns } from './quit.js'
import { spans, walkDays } from './stats.js'
import { noteOf } from './times.js'
import { m, opts, tr } from './i18n.js'

export const RATE = 85
export { MIN_TIMES }
export const MIN_SPEND_DAYS = 8
export const STRICT_DAYS = 30
export const FOCUS_DAYS = 14
export const MIN_FOCUS = 600 // segundos: un temporizador más corto no cuenta
export const GOALS_NEEDED = 3
export const YEAR_AVG = 80
const MAX_CYCLES = 120
export const GLOBAL_DAYS = { spark: 7, tide: 30, century: 100 }
export const COMEBACK = { lost: 7, back: 14 }
export const ROOT_TIMES = 60
export const FREE_DAYS = 90
export const DEEP_DAYS = 30
export const BALANCE_ACTS = 3
export const NOTED_DAYS = { ledger: 30, auditor: 120 }
export const NOURISH_DAYS = 20
export const BEDROCK_DAYS = 3

export const CATEGORIES = opts([['steady', m('Constancia')], ['habit', m('Hábitos y bienestar')], ['money', m('Finanzas')], ['study', m('Estudios')], ['sport', m('Deportes')], ['hobby', m('Hobbys')]])
const activity = (cat, id, name) => ({
  id, cat, get name() { return tr(name) }, xp: 50,
  get how() {
    const x = { word: wordOf(id), rate: RATE, times: minTimes(id), examples: examplesOf(id) }
    return x.times < MIN_TIMES
      ? tr('Un ciclo completo con un hábito de {word} al {rate} % o más y al menos {times} días programados (basta uno por semana). Nómbralo, por ejemplo: {examples}.', x)
      : tr('Un ciclo completo con un hábito de {word} al {rate} % o más y al menos {times} días programados. Nómbralo, por ejemplo: {examples}.', x)
  },
})
export const BADGES = [
  { id: 'economist', cat: 'money', get name() { return tr('Economista disciplinado') }, xp: 250, get how() { return tr('Un ciclo de Finanzas completo dentro del 50/30/20: Necesidades y Gustos sin excederse, 20 % apartado en Ahorro / Inversión y gastos anotados en al menos {days} días.', { days: MIN_SPEND_DAYS }) } },
  { id: 'reader', cat: 'study', get name() { return tr('Lector habitual') }, xp: 250, get how() { return tr('Un ciclo completo con un hábito de lectura cumplido al {rate} % o más, con al menos {times} días programados.', { rate: RATE, times: MIN_TIMES }) } },
  { id: 'gym', cat: 'sport', get name() { return tr('Gym bro') }, xp: 250, get how() { return tr('Un ciclo completo con un hábito de gym o entrenamiento cumplido al {rate} % o más, con al menos {times} días programados.', { rate: RATE, times: MIN_TIMES }) } },
  { id: 'investor', cat: 'money', get name() { return tr('Inversor frío') }, xp: 250, get how() { return tr('Recuperar el 100 % de lo que costó una inversión y terminarla con ganancia. Se confirma al día siguiente.') } },
  { id: 'unbreakable', cat: 'steady', get name() { return tr('Inquebrantable') }, xp: 250, get how() { return tr('{days} días seguidos sin recaída en un hábito que quieres dejar del todo.', { days: STRICT_DAYS }) } },
  { id: 'architect', cat: 'steady', get name() { return tr('Arquitecto del tiempo') }, xp: 250, get how() { return tr('{days} días seguidos con al menos un temporizador de {minutes} minutos o más terminado hasta el final. Cuenta desde que existe esta insignia: antes no se guardaban.', { days: FOCUS_DAYS, minutes: MIN_FOCUS / 60 }) } },
  { id: 'sniper', cat: 'steady', get name() { return tr('Francotirador de metas') }, xp: 250, get how() { return tr('{goals} metas cumplidas a tiempo, cada una al menos {days} días después de crearla. Se confirma al día siguiente.', { goals: GOALS_NEEDED, days: GOAL_DAYS }) } },
  { id: 'iron', cat: 'steady', get name() { return tr('Año de hierro') }, xp: 500, get how() { return tr('Los 12 meses de un año cerrados en Hábitos, con un promedio de {avg} % o más.', { avg: YEAR_AVG }) } },
  activity('sport', 'swim', m('Nadador constante')),
  activity('sport', 'tennis', m('Tenista de fondo')),
  activity('sport', 'football', m('Cancha maestra')),
  activity('sport', 'golf', m('Precisión en green')),
  activity('sport', 'climb', m('Muro firme')),
  activity('sport', 'fronton', m('Reflejo de frontón')),
  activity('sport', 'basket', m('Tiro en suspensión')),
  activity('sport', 'volley', m('Remate en la red')),
  activity('sport', 'athletics', m('Zancada firme')),
  activity('sport', 'cycling', m('Cadencia constante')),
  activity('sport', 'martial', m('Guardia alta')),
  activity('hobby', 'art', m('Trazo vivo')),
  activity('hobby', 'photo', m('Mirada de autor')),
  activity('hobby', 'cooking', m('Fogón constante')),
  activity('study', 'class', m('Aula al día')),
  // Desde aquí, las del segundo catálogo. Al final: BASE_IDS son las que ya admitía el SQL anterior.
  activity('sport', 'pingpong', m('Reflejos de mesa')),
  activity('sport', 'yoga', m('Cuerpo en calma')),
  activity('sport', 'dance', m('Pulso propio')),
  activity('sport', 'hike', m('Paso largo')),
  activity('sport', 'skate', m('Equilibrio rodante')),
  activity('study', 'language', m('Segunda voz')),
  activity('study', 'code', m('Lógica limpia')),
  activity('study', 'writing', m('Tinta diaria')),
  activity('study', 'study', m('Mente en forma')),
  activity('hobby', 'music', m('Oído fino')),
  activity('habit', 'meditate', m('Aire quieto')),
  activity('habit', 'hydrate', m('Fuente propia')),
  activity('habit', 'sleep', m('Noche cumplida')),
  { id: 'rooted', cat: 'habit', get name() { return tr('Raíz firme') }, xp: 0, get how() { return tr('El mismo hábito cumplido {times} veces seguidas, contando solo los días en que tocaba.', { times: ROOT_TIMES }) } },
  { id: 'balance', cat: 'habit', get name() { return tr('Vida en equilibrio') }, xp: 0, get how() { return tr('{acts} actividades distintas de estas insignias al {rate} % o más en un mismo ciclo completo.', { acts: BALANCE_ACTS, rate: RATE }) } },
  { id: 'spark', cat: 'steady', get name() { return tr('Primera semana') }, xp: 0, get how() { return tr('Racha global de {days} días.', { days: GLOBAL_DAYS.spark }) } },
  { id: 'tide', cat: 'steady', get name() { return tr('Marea constante') }, xp: 0, get how() { return tr('Racha global de {days} días.', { days: GLOBAL_DAYS.tide }) } },
  { id: 'century', cat: 'steady', get name() { return tr('Cien al hilo') }, xp: 0, get how() { return tr('Racha global de {days} días.', { days: GLOBAL_DAYS.century }) } },
  { id: 'comeback', cat: 'steady', get name() { return tr('De vuelta') }, xp: 0, get how() { return tr('Perder una racha global de {lost} días o más y volver a sumar {back} seguidos.', { lost: COMEBACK.lost, back: COMEBACK.back }) } },
  { id: 'freedom', cat: 'steady', get name() { return tr('Página nueva') }, xp: 0, get how() { return tr('{days} días seguidos sin recaída en un hábito que quieres dejar del todo.', { days: FREE_DAYS }) } },
  { id: 'deep', cat: 'steady', get name() { return tr('Foco profundo') }, xp: 0, get how() { return tr('{days} días seguidos con al menos un temporizador de {minutes} minutos o más terminado hasta el final.', { days: DEEP_DAYS, minutes: MIN_FOCUS / 60 }) } },
  { id: 'nest', cat: 'money', get name() { return tr('Nido propio') }, xp: 0, get how() { return tr('Una meta de ahorro cumplida a tiempo, al menos {days} días después de crearla.', { days: GOAL_DAYS }) } },
  { id: 'ledger', cat: 'money', get name() { return tr('Cuentas claras') }, xp: 50, get how() { return tr('{days} días distintos con un movimiento anotado a mano ese mismo día. Los de fechas pasadas no cuentan.', { days: NOTED_DAYS.ledger }) } },
  { id: 'auditor', cat: 'money', get name() { return tr('Libro mayor') }, xp: 50, get how() { return tr('{days} días distintos con un movimiento anotado a mano ese mismo día. Los de fechas pasadas no cuentan.', { days: NOTED_DAYS.auditor }) } },
  // Tercer catálogo (SQL_TIERS).
  { id: 'nourish', cat: 'habit', get name() { return tr('Buen combustible') }, xp: 50, get how() { return tr('{days} días distintos, sin que tengan que ser seguidos, con {good} puntos o más en Alimentación: energía cerca de tu meta y proteína suficiente. Quedarse muy por debajo no cuenta.', { days: NOURISH_DAYS, good: GOOD }) } },
  // Cuarto catálogo.
  { id: 'bedrock', cat: 'money', get name() { return tr('Cimiento firme') }, xp: 50, get how() { return tr('Completar la Base de tu pirámide con al menos {months} meses, o llevar sus tres pisos al {pct} % o más, con aportes anotados el mismo día en {days} días distintos.', { months: DEFAULT_MONTHS, pct: BALANCED, days: BEDROCK_DAYS }) } },
]
export const BADGE_IDS = BADGES.map((b) => b.id)
// Las que admite una base de datos según el último schema.sql que se ejecutó en ella, de más a menos (social/remote.js).
export const BASE_IDS = BADGE_IDS.slice(0, 23)
export const SQL_TIERS = [BADGE_IDS, BADGE_IDS.slice(0, 48), BADGE_IDS.slice(0, 47), BASE_IDS]

// Orden para enseñarlas en poco sitio: primero las que más valen; igual en el perfil propio que en el público.
const RANKED = [...BADGES].sort((a, b) => b.xp - a.xp)
export const showcase = (ids) => RANKED.filter((b) => ids.includes(b.id))

export const isReading = (text) => activityOf(text) === 'reader'
export const isGym = (text) => activityOf(text) === 'gym'

// ---------- Evaluadores ----------

export const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5)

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

// Todas las actividades en un solo recorrido del historial: { id: { on, value, goal, text } }.
function activities({ habits, completions, archive, stats, today }) {
  // Manda el nombre; si no dice nada, la nota. Las subtareas de una carpeta cuentan aparte, cada una por la suya.
  // -> [[id del hábito, carpeta o subtarea, actividad]]
  const known = new Map()
  const parts = (h) => {
    if (known.has(h)) return known.get(h)
    const mine = h.freq.type === 'once' ? '' : activityOf(h.name) || activityOf(noteOf(h))
    const inside = h.freq.type !== 'once' && isFolder(h) ? h.items.map((i) => [i.id, activityOf(i.name)]).filter(([, a]) => a && a !== mine) : []
    const out = [...(mine ? [[h.id, mine]] : []), ...inside]
    known.set(h, out)
    return out
  }
  const matches = (h, id, act) => parts(h).some(([i, a]) => i === id && a === act)
  const spanOf = {}
  const key = (id, act) => `${act}|${id}`
  for (const h of [...habits, ...archive]) for (const [id, act] of parts(h)) if (!spanOf[key(id, act)]) for (const s of Object.values(spans(habits, completions, archive, (x) => matches(x, id, act)))) spanOf[key(id, act)] = s
  const count = {} // mes -> actividad|id -> { done, total }
  const first = Object.values(spanOf).reduce((a, s) => (!a || s.from < a ? s.from : a), '')
  const periods = finished(first, stats, today)
  const now = periodAt(today, stats)
  let i = 0
  if (first) walkDays(habits, completions, archive, periods[0]?.start > first ? periods[0].start : first, today, (k, due, has) => {
    while (periods[i] && k > periods[i].end) i++
    const m = (periods[i] || now).month
    for (const h of due) for (const [id, act] of parts(h)) {
      const ok = has(id)
      if (!ok && k === today) continue
      const row = ((count[m] ||= {})[key(id, act)] ||= { done: 0, total: 0 })
      row.total++
      if (ok) row.done++
    }
  })
  const result = {}
  let best3 = 0
  let balanced = ''
  const whole = (k, p) => spanOf[k] && spanOf[k].from <= p.start && (!spanOf[k].to || spanOf[k].to >= p.end)
  for (const p of periods) {
    const met = new Set()
    for (const [k, r] of Object.entries(count[p.month] || {})) {
      const act = k.slice(0, k.indexOf('|'))
      if (r.total < minTimes(act) || (r.done / r.total) * 100 < RATE || !whole(k, p)) continue
      met.add(act)
      result[act] ||= { on: p.end, value: r.done, goal: Math.ceil((r.total * RATE) / 100), text: tr('{done} de {goal} días', { done: r.done, goal: r.total }) }
    }
    best3 = Math.max(best3, met.size)
    if (met.size >= BALANCE_ACTS) balanced ||= p.end
  }
  // Avance del ciclo en curso: lo que toca hasta que acabe.
  const best = {}
  for (const h of habits) for (const [id, act] of parts(h)) {
    if (result[act]) continue
    const seen = count[now.month]?.[key(id, act)] || { done: 0, total: 0 }
    let { total } = seen
    const { done } = seen
    const marked = (completions[today] || []).includes(id)
    for (let d = fromKey(marked ? shiftDay(today, 1) : today), k = toKey(d); k <= now.end; d = addDays(d, 1), k = toKey(d)) if (fallsOn(h.freq, k, weekdayIndex(d))) total++
    const goal = Math.max(minTimes(act), Math.ceil((total * RATE) / 100))
    const row = { done, goal, total, late: spanOf[key(id, act)]?.from > now.start || total < minTimes(act), over: total - (seen.total - done) < goal }
    const b = best[act]
    if (!b || Number(b.late || b.over) > Number(row.late || row.over) || (b.late === row.late && b.over === row.over && done / goal > b.done / b.goal)) best[act] = row
  }
  for (const act of ACTIVITY_IDS) {
    const b = best[act]
    if (result[act]) continue
    const text = !b ? tr('Aún no tienes un hábito de {word}.', { word: wordOf(act) }) : b.late ? tr('Contará desde el próximo ciclo completo.') : b.over ? tr('Este ciclo ya no llega al {rate} %; el próximo empieza de cero.', { rate: RATE }) : tr('{done} de {goal} días este ciclo.', { done: b.done, goal: b.goal })
    result[act] = { on: '', value: !b || b.late || b.over ? 0 : b.done, goal: b?.goal || 1, text }
  }
  result.balance = { on: balanced, value: Math.min(BALANCE_ACTS, best3), goal: BALANCE_ACTS, text: tr('Tu mejor ciclo: {best} de {acts} actividades.', { best: best3, acts: BALANCE_ACTS }) }
  return result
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
  if (!c.income) return { on: '', value: 0, goal: 100, text: tr('Registra tus ingresos de este ciclo.') }
  if (c.over) return { on: '', value: 0, goal: 100, text: tr('Este ciclo ya se pasó del 50/30/20; el próximo empieza de cero.') }
  return { on: '', value: Math.floor(100 * Math.min(c.saved, c.days / MIN_SPEND_DAYS)), goal: 100, text: tr('Este ciclo: {pct} % del ahorro y gastos en {noted} de {days} días.', { pct: Math.floor(c.saved * 100), noted: Math.min(c.days, MIN_SPEND_DAYS), days: MIN_SPEND_DAYS }) }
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
  return { on, value: best, goal: 100, text: investments.items.length ? tr('Lo más cerca: {best} % recuperado.', { best }) : tr('Aún no registras inversiones.') }
}

// Rachas al terminar cada día, hasta ayer. La global es la misma que da XP (habitHistory en progress.js).
function steady({ habits, completions, archive, slips, purged, stats, today }) {
  const breaks = failedDays(habits, slips, (d) => periodAt(d, stats), today, archive)
  const on = {}
  let run = purged?.streak || 0
  let lost = 0
  let f = 0
  const stop = () => { lost = Math.max(lost, run); run = 0 }
  const runs = Object.fromEntries(Object.entries(purged?.runs || {}).map(([id, r]) => [id, r.streak || 0]))
  walkDays(habits, completions, archive, '', shiftDay(today, -1), (k, due, has) => {
    for (; breaks[f] < k; f++) stop()
    if (due.every((h) => has(h.id)) && breaks[f] !== k) run++
    else stop()
    for (const [id, n] of Object.entries(GLOBAL_DAYS)) if (run >= n) on[id] ||= k
    if (lost >= COMEBACK.lost && run >= COMEBACK.back) on.comeback ||= k
    for (const h of due) if (h.freq.type !== 'once') {
      runs[h.id] = has(h.id) ? (runs[h.id] || 0) + 1 : 0
      if (runs[h.id] >= ROOT_TIMES) on.rooted ||= k
    }
  })
  if (breaks[f] < today) stop()
  const root = Math.max(0, ...habits.map((h) => runs[h.id] || 0))
  const global = (n) => ({ value: Math.min(n, run), goal: n, text: tr('Racha global hasta ayer: {done} de {goal} días.', { done: Math.min(n, run), goal: n }) })
  return {
    ...Object.fromEntries(Object.entries(GLOBAL_DAYS).map(([id, n]) => [id, { on: on[id] || '', ...global(n) }])),
    comeback: { on: on.comeback || '', ...(lost >= COMEBACK.lost ? global(COMEBACK.back) : { value: 0, goal: COMEBACK.back, text: tr('Solo cuenta después de perder una racha de {lost} días o más.', { lost: COMEBACK.lost }) }) },
    rooted: { on: on.rooted || '', value: Math.min(ROOT_TIMES, root), goal: ROOT_TIMES, text: tr('Tu hábito más firme: {value} de {times} veces.', { value: Math.min(ROOT_TIMES, root), times: ROOT_TIMES }) },
  }
}

function unbreakable({ habits, archive, slips, purged, today }, days = STRICT_DAYS) {
  const runs = strictRuns(habits, archive, slips, today, days, purged?.quits)
  const on = runs.map((r) => r.reached).filter(Boolean).sort()[0] || ''
  const top = runs.reduce((a, r) => (r.current > (a?.current ?? -1) ? r : a), null)
  return { on, value: Math.min(days, top?.current || 0), goal: days, text: top ? tr('«{name}»: {done} de {goal} días.', { name: top.name, done: top.current, goal: days }) : tr('Aún no tienes un hábito que dejar del todo.') }
}

// La racha de días con un temporizador terminado. days: fechas en orden.
export function focusRun(days, today, need = FOCUS_DAYS) {
  let run = 0
  let last = ''
  let on = ''
  for (const d of days) {
    if (d > today) break
    run = last && daysBetween(last, d) === 1 ? run + 1 : 1
    if (run >= need && !on && d < today) on = d
    last = d
  }
  return { on, current: last && daysBetween(last, today) <= 1 ? run : 0 }
}
function focused({ timers, today }, need) {
  const { on, current } = focusRun(timers, today, need)
  return { on, value: Math.min(need, current), goal: need, text: tr('{done} de {goal} días seguidos.', { done: Math.min(need, current), goal: need }) }
}

// Metas que cuentan: a tiempo, con GOAL_DAYS días o más de trabajo y en un día ya terminado. -> [{ id, on }] por fecha
export const solidGoals = (goals, today) => goals.items.filter((g) => goalOutcome(g, today) === 'met' && g.on < today && daysBetween(g.createdAt, g.on) >= GOAL_DAYS).map(({ id, on }) => ({ id, on })).sort((a, b) => (a.on + a.id < b.on + b.id ? -1 : 1))
function sniper({ goals, today }) {
  const met = solidGoals(goals, today)
  return { on: met[GOALS_NEEDED - 1]?.on || '', value: Math.min(GOALS_NEEDED, met.length), goal: GOALS_NEEDED, text: tr('{done} de {goal} metas.', { done: met.length, goal: GOALS_NEEDED }) }
}

function nest({ goals, today }) {
  const saving = goals.items.filter((g) => g.type === 'saving')
  const [met] = solidGoals({ items: saving }, today)
  return { on: met?.on || '', value: met ? 1 : 0, goal: 1, text: saving.some((g) => g.state === 'open') ? tr('Tienes una meta de ahorro en marcha.') : tr('Crea una meta de ahorro para empezar.') }
}

// Días terminados con algo anotado a mano ese mismo día: `createdAt` lo pone la app y editar el movimiento no lo cambia.
export const notedDays = (finance, today) => [...new Set([...finance.extras, ...finance.expenses].filter((m) => !m.ruleId && m.date < today && m.createdAt && toKey(new Date(m.createdAt)) === m.date).map((m) => m.date))].sort()
function noted({ finance, today }) {
  const days = notedDays(finance, today)
  return Object.fromEntries(Object.entries(NOTED_DAYS).map(([id, n]) => [id, { on: days[n - 1] || '', value: Math.min(n, days.length), goal: n, text: tr('{done} de {goal} días.', { done: Math.min(n, days.length), goal: n }) }]))
}

// La pirámide tal como quedó ayer: ni lo de hoy ni lo escrito hoy con fecha pasada cuentan todavía.
export function bedrock({ finance, investments, goals, today }) {
  const end = shiftDay(today, -1)
  const known = finance.expenses.filter((e) => !e.createdAt || toKey(new Date(e.createdAt)) <= end)
  const p = pyramid({ finance: { ...finance, expenses: known, pyramid: { ...finance.pyramid, months: Math.max(DEFAULT_MONTHS, monthsOf(finance)) } }, investments, goals, today: end })
  const days = notedDays({ extras: [], expenses: known.filter((e) => e.block === 'savings' && (e.fund || e.goalId || e.subtype === 'investment')) }, today).length
  const ok = days >= BEDROCK_DAYS && (p.base.done || p.balanced)
  return { on: ok ? end : '', value: Math.min(99, Math.floor((p.base.pct || 0) * 0.7 + (Math.min(days, BEDROCK_DAYS) / BEDROCK_DAYS) * 30)), goal: 100, text: tr('Base al {pct} %; {done} de {goal} días con aportes.', { pct: p.base.pct || 0, done: Math.min(days, BEDROCK_DAYS), goal: BEDROCK_DAYS }) }
}

function iron({ stats, today }) {
  const by = {}
  for (const [m, c] of Object.entries(stats.closings)) (by[m.slice(0, 4)] ||= []).push(c.pct)
  const avg = (l) => l.reduce((a, n) => a + n, 0) / l.length
  const year = today.slice(0, 4)
  const on = Object.keys(by).sort().find((y) => y < year && by[y].length === 12 && avg(by[y]) >= YEAR_AVG)
  const mine = by[year] || []
  return { on: on ? `${on}-12-31` : '', value: mine.length, goal: 12, text: mine.length ? tr('{year}: {closed} de 12 meses cerrados, promedio {avg} %.', { year, closed: mine.length, avg: Math.floor(avg(mine)) }) : tr('{year}: ningún mes cerrado todavía.', { year }) }
}

// Por partes, para recalcular solo lo que cambió: { id: { on, value, goal, text } }.
export const habitBadges = (x) => ({ ...activities(x), ...steady(x), unbreakable: unbreakable(x), freedom: unbreakable(x, FREE_DAYS), iron: iron(x) })
export const moneyBadges = (x) => ({ economist: economist(x), investor: investor(x), sniper: sniper(x), nest: nest(x), bedrock: bedrock(x), ...noted(x) })
// Días DISTINTOS, no seguidos: descansar de registrar no quita nada, y un día muy por debajo de la meta no cuenta (food.js).
export function foodBadges({ food, today }) {
  const days = goodDays(food, today)
  const value = Math.min(NOURISH_DAYS, days.length)
  return { nourish: { on: days[NOURISH_DAYS - 1] || '', value, goal: NOURISH_DAYS, text: tr('{done} de {goal} días.', { done: value, goal: NOURISH_DAYS }) } }
}
export const focusBadges = (x) => ({ architect: focused(x, FOCUS_DAYS), deep: focused(x, DEEP_DAYS) })
