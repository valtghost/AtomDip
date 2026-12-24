// Resumen anual (lógica pura). Se calcula al momento con los datos del año, que siguen guardados aunque ya no se muestren
// (yearArchive.js). Solo al BORRAR un año a mano (purge.js) se guarda aquí una copia, que ya no cambia.
//
// CALENDARIO (fecha local). 31 dic: se activa y se abre solo una vez. 31 dic a 5 ene: aviso para descargarlo. Desde el
// 6 ene: el detalle del año queda archivado, y se avisa una vez. Todo sale de la fecha de hoy: abrir la app semanas
// después da lo mismo, y un reloj adelantado se corrige solo al volver a su hora.
import { improvementPlan, moneyStep } from './plans.js'
import { balances, isValidCurrency, MAX_CENTS } from './fx.js'
import { DEBT_STEPS, debtVerdict, wantsDebtSpent } from './debts.js'
import { cycleStats, own, weakBlocks } from './financeStats.js'
import { goalStats, isFail, OUTCOMES, resolveGoals, REWARD } from './goals.js'
import { fromKey, isValidKey } from './dates.js'
import { isMonth, periodAt, periodOf } from './periods.js'
import { failedDays, isQuitKind, penaltyOf } from './quit.js'
import { periodStats, streaks } from './stats.js'
import { m, tr, trn, quoted } from './i18n.js'

export const MAX_ITEMS = 30
const MAX_TAGS = 12
const MAX_GOALS = 200
const MAX_SUMMARIES = 50
const BLOCK_IDS = ['needs', 'wants', 'savings']

export const isYear = (y) => Number.isInteger(y) && y >= 2000 && y <= 2200
export const defaultYears = () => ({ summaries: {} })

export const summaryFrom = (year) => `${year}-12-31`
export const archiveFrom = (year) => `${year + 1}-01-06`
export const purgeFrom = archiveFrom // borrar para siempre, a mano, desde el mismo día
// Año del que toca hablar hoy: el que termina (31 dic) o el anterior.
export const dueYear = (today) => { const y = Number(today.slice(0, 4)); return today >= summaryFrom(y) ? y : y - 1 }

const inYear = (year) => (x) => x.date.slice(0, 4) === String(year)
const avgOf = (list) => (list.length ? Math.round(list.reduce((a, m) => a + m.pct, 0) / list.length) : null)

// CERCANÍA (0 a 100): qué tan cerca estuvo de la persona que quiere ser. 60 % el promedio de Hábitos, 20 % las metas
// cumplidas a tiempo de las que acabaron, 20 % el promedio de Finanzas. Lo que no tenga datos no cuenta y el resto se
// reparte su peso. Sin ninguno, null.
const WEIGHTS = { habits: 60, goals: 20, finance: 20 }
function closenessOf(parts) {
  const on = Object.keys(WEIGHTS).filter((k) => parts[k] != null)
  const total = on.reduce((a, k) => a + WEIGHTS[k], 0)
  return total ? Math.round(on.reduce((a, k) => a + parts[k] * WEIGHTS[k], 0) / total) : null
}

// La nota de cada mes del año: la del cierre o, si no se cerró, la calculada ahora (live).
function monthsOf(year, stats, today, pctOf) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((month) => {
    const c = stats.closings[month]
    if (c) return { month, pct: c.pct }
    const p = periodOf(month, stats)
    const pct = p.start <= today ? pctOf(p) : null
    return pct == null ? null : { month, pct, live: true }
  }).filter(Boolean)
}

// doc: { habits: { habits, completions, archive?, slips?, purged? }, finance, stats, goals }
export function buildSummary({ habits: h, finance, stats, goals: saved }, year, today, now = Date.now()) {
  const period = { start: `${year}-01-01`, end: `${year}-12-31` }
  const [archive, slips] = [h.archive || [], h.slips || {}]
  const goals = resolveGoals(saved, finance, today)
  const s = periodStats(h.habits, h.completions, period, today, archive, slips, { purged: h.purged })
  const until = period.end < today ? period.end : today
  const run = streaks(h.habits, h.completions, until, today, archive, failedDays(h.habits, slips, (d) => periodAt(d, stats), until, archive), h.purged, period.start)
  const [incomes, expenses] = [[...finance.incomes, ...finance.extras].filter(inYear(year)), finance.expenses.filter(inYear(year))]
  const sum = (list) => list.reduce((a, x) => a + x.amount, 0)
  const tags = new Map()
  for (const e of expenses) if (e.tag) tags.set(e.tag, (tags.get(e.tag) || 0) + e.amount)
  const by = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    .map((month) => ({ month, income: sum(incomes.filter((x) => x.date.startsWith(month))), spent: sum(expenses.filter((x) => x.date.startsWith(month))) })).filter((m) => m.income || m.spent)
  const mine = own(stats)
  const cycle = (p) => cycleStats(finance, p, today, goals)
  const grades = monthsOf(year, mine, today, (p) => cycle(p).pct)
  const weak = new Map()
  for (const g of grades) for (const b of weakBlocks(mine.closings[g.month] || cycle(periodOf(g.month, mine)))) weak.set(b.id, (weak.get(b.id) || 0) + 1)
  const g = goalStats(goals, period, today)
  return validateSummary(year, {
    at: now,
    habits: {
      done: s.done, total: s.total, best: run.best, items: s.items.slice(0, MAX_ITEMS), events: s.events, quits: s.quits.slice(0, MAX_ITEMS),
      months: monthsOf(year, stats, today, (p) => periodStats(h.habits, h.completions, p, today, archive, slips, { goals, purged: h.purged }).pct),
    },
    finance: {
      currency: finance.currency, income: sum(incomes), spent: sum(expenses), months: by, grades,
      weak: [...weak].map(([id, months]) => ({ id, months })).sort((a, b) => b.months - a.months),
      blocks: Object.fromEntries(BLOCK_IDS.map((b) => [b, sum(expenses.filter((e) => e.block === b))])),
      tags: [...tags].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MAX_TAGS).map(([tag, amount]) => ({ tag, amount })),
      currencies: balances(finance, period).filter((c) => c.in || c.out),
      debt: { paid: sum(expenses.filter((e) => e.debtId)), wants: wantsDebtSpent(expenses) }, // ya incluido en los bloques
    },
    goals: { rows: g.rows },
  })
}

// ---------- Veredicto ----------

const LEVELS = [
  [85, m('Fuiste la persona que dijiste que serías'), m('Tus actos y tu palabra coincidieron casi todo el año. No lo celebres de más: repítelo.')],
  [70, m('Estuviste cerca'), m('La mayor parte del año cumpliste lo que te prometiste. Lo que falta ya no es saber qué hacer, es hacerlo también los días malos.')],
  [50, m('Vas a medias'), m('La mitad del año fuiste quien quieres ser; la otra mitad ganaron las excusas. Ya sabes que puedes. Ahora hazlo seguido.')],
  [0, m('Todavía no'), m('Este año dijiste más de lo que hiciste. No es una condena, es un punto de partida: el próximo empieza con una sola promesa que sí cumplas.')],
]

// Veredicto y consejos para el año que entra, en el tono de Dipas. Determinista: sale solo del resumen, sin IA.
// -> { score, title, text, tips: [texto] }
export function yearVerdict(s) {
  const { closeness: score, habits: h, finance: f, goals: g, year } = s
  if (score == null) return { score, title: tr('Un año sin registro'), text: tr('En {year} no quedó nada que medir. Lo que no se registra no se corrige.', { year }), tips: [tr('Empieza con un hábito pequeño y márcalo cada día. En un mes ya habrá algo que decir.')] }
  const [title, text] = LEVELS.find(([min]) => score >= min).slice(1).map((x) => tr(x))
  const plan = improvementPlan('habits', { items: h.items.filter((i) => i.total), quits: h.quits }).areas
  const [met, failed] = [g.met, g.failed]
  const tips = [
    ...plan.slice(0, 2).map((a) => (a.kind === 'build' ? a.steps[0] : `${quoted(a.name)}: ${a.steps[0]}`)),
    ...(f.debt?.wants ? [`${debtVerdict(f.debt.wants, f.currency, tr('este año'))} ${tr(DEBT_STEPS[1])}`] : []),
    ...(f.weak[0] ? [tr('Dinero: el bloque que más se te fue fue {label} ({months}). {id}', { label: tr(f.weak[0].label), months: trn(f.weak[0].months, '{n} mes', '{n} meses'), id: moneyStep(f.weak[0].id) })] : []),
    ...(failed > met ? [tr('Pon menos metas y con fechas que puedas mirar de frente. Una cumplida vale más que tres vencidas.')] : met ? [tr('Cumpliste {met} a tiempo. Pon la siguiente antes de que acabe enero.', { met: trn(met, '{n} meta', '{n} metas') })] : [tr('Elige una meta con fecha para el año que entra y átala a un hábito que ya tengas.')]),
  ]
  if (!plan.length && h.avg != null) tips.unshift(tr('Sostén los mismos hábitos un trimestre más antes de sumar otro. La base se cuida primero.'))
  const health = plan.map((a) => a.health).find(Boolean)
  return { score, title, text, tips: [...tips, ...(health ? [health] : [])] }
}

// ---------- Qué mostrar hoy ----------

const NOTICE_DAYS = 90 // después de este plazo ya no se abre nada solo; el año sigue en Estadísticas › Año
const daysTo = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5)

// ¿Hay algo de ese año?
export function hasYear({ habits: h, finance: f, stats, years }, year) {
  const mine = (k) => k.startsWith(`${year}-`)
  return !!years.summaries[year] || Object.keys(h.completions).some(mine) || Object.keys(h.slips || {}).some(mine) || Object.keys(stats.closings).some(mine) || Object.keys(stats.financeClosings || {}).some(mine) || [f.expenses, f.extras, f.incomes].some((l) => l.some((x) => mine(x.date)))
}

// -> null | { year, show (abrir ya el resumen, una sola vez), notice: 'download' | 'archived' | '', daysLeft (hasta que se
// archive; 1 = mañana), archiveOn }. Lo marcado con fecha futura (reloj adelantado) no cuenta.
export function yearPrompt(doc, today) {
  const year = dueYear(today)
  if (daysTo(archiveFrom(year), today) > NOTICE_DAYS || !hasYear(doc, year)) return null
  const seen = doc.years.seen?.[year] || {}
  const did = (k) => !!seen[k] && seen[k] <= today
  const archiveOn = archiveFrom(year)
  const notice = today < archiveOn ? (did('saved') ? '' : 'download') : did('archived') ? '' : 'archived'
  return { year, show: !did('summary'), notice, daysLeft: Math.max(0, daysTo(today, archiveOn)), archiveOn }
}

// what: 'summary' (ya se abrió) | 'saved' (ya se descargó) | 'archived' (ya leyó el aviso)
export const SEEN = ['summary', 'saved', 'archived']
export function markSeen(years, year, what, today) {
  if (!isYear(year) || !SEEN.includes(what)) throw new Error(tr('Aviso no válido.'))
  const mine = years.seen?.[year] || {}
  if (mine[what] && mine[what] <= today) return years
  return validateYears({ ...years, seen: { ...years.seen, [year]: { ...mine, [what]: today } } })
}
// Volver a ver el detalle de un año archivado (on: true) o archivarlo otra vez.
export function setYearOpen(years, year, on, today, now = Date.now()) {
  if (!isYear(year)) throw new Error(tr('Ese año no es válido.'))
  if (on && today < archiveFrom(year)) throw new Error(tr('El detalle de {year} aún no se archiva.', { year }))
  return validateYears({ ...years, open: { ...years.open, [year]: { on: !!on, at: Math.max(now, (years.open?.[year]?.at || 0) + 1) } } })
}

// ---------- Validación y unión ----------

const count = (n, max = 1e7) => (Number.isInteger(n) && n >= 0 && n <= max ? n : 0)
const cents = (n) => count(n, MAX_CENTS * 1000)
const text = (s, max = 120) => (typeof s === 'string' ? s.trim().slice(0, max) : '')
const list = (x, max, fn) => (Array.isArray(x) ? x : []).slice(0, max).map((i) => (i && typeof i === 'object' ? fn(i) : null)).filter(Boolean)
const tally = (x) => { const total = count(x?.total); return { done: Math.min(count(x?.done), total), total } }
const BLOCK_LABEL = { needs: m('Necesidades'), wants: m('Gustos'), savings: m('Ahorro / Inversión') } // se guarda en español; se traduce al enseñarla

// Promedios, puntos, balance y cercanía salen siempre de lo guardado: no pueden contradecirse.
function validateSummary(year, s) {
  if (!isYear(year) || !s || typeof s !== 'object') return null
  const [h, f, g] = [s.habits || {}, s.finance || {}, s.goals || {}]
  const month = (m) => isMonth(m) && m.startsWith(`${year}-`)
  const grade = (m) => (month(m.month) && Number.isInteger(m.pct) && m.pct >= 0 && m.pct <= 100 ? { month: m.month, pct: m.pct, ...(m.live === true ? { live: true } : {}) } : null)
  const [months, grades] = [list(h.months, 12, grade), list(f.grades, 12, grade)]
  const rows = list(g.rows, MAX_GOALS, (r) => (text(r.title) && OUTCOMES.includes(r.state) ? { title: text(r.title), state: r.state } : null))
  const met = rows.filter((r) => r.state === 'met').length
  const failed = rows.filter((r) => isFail(r.state)).length
  const [income, spent] = [cents(f.income), cents(f.spent)]
  const parts = { habits: avgOf(months), goals: met + failed ? Math.round((met / (met + failed)) * 100) : null, finance: avgOf(grades) }
  return {
    year, at: count(s.at, Number.MAX_SAFE_INTEGER), closeness: closenessOf(parts), parts,
    habits: {
      ...tally(h), months, avg: parts.habits, best: count(h.best),
      items: list(h.items, MAX_ITEMS, (i) => { const t = tally(i); return text(i.name) ? { name: text(i.name), kind: i.kind === 'carpeta' ? 'carpeta' : 'hábito', ...t, pct: t.total ? Math.min(t.done === t.total ? 100 : 99, Math.round((t.done / t.total) * 100)) : 0 } : null }),
      quits: list(h.quits, MAX_ITEMS, (q) => {
        if (!text(q.name) || !isQuitKind(q.kind)) return null
        const x = { name: text(q.name), kind: q.kind, used: count(q.used), ...(q.kind === 'quit_limit' ? { limit: count(q.limit) } : {}) }
        return { ...x, penalty: penaltyOf(x) }
      }),
      events: tally(h.events),
    },
    finance: {
      currency: isValidCurrency(f.currency) ? f.currency : 'PEN', income, spent, net: income - spent, avg: parts.finance, grades,
      weak: list(f.weak, 3, (b) => (BLOCK_IDS.includes(b.id) && count(b.months, 12) ? { id: b.id, label: BLOCK_LABEL[b.id], months: b.months } : null)),
      blocks: Object.fromEntries(BLOCK_IDS.map((b) => [b, cents(f.blocks?.[b])])),
      months: list(f.months, 12, (m) => (month(m.month) ? { month: m.month, income: cents(m.income), spent: cents(m.spent) } : null)),
      tags: list(f.tags, MAX_TAGS, (t) => (text(t.tag, 40) ? { tag: text(t.tag, 40), amount: cents(t.amount) } : null)),
      currencies: list(f.currencies, MAX_TAGS, (c) => {
        if (!isValidCurrency(c.currency)) return null
        const x = { currency: c.currency, in: cents(c.in), out: cents(c.out), baseIn: cents(c.baseIn), baseOut: cents(c.baseOut) }
        return { ...x, net: x.in - x.out, baseNet: x.baseIn - x.baseOut }
      }),
      ...(cents(f.debt?.paid) ? { debt: { paid: cents(f.debt.paid), wants: Math.min(cents(f.debt.wants), cents(f.debt.paid)) } } : {}),
    },
    goals: { met, failed, points: met * REWARD, rows },
  }
}

// { summaries: { 'YYYY': resumen de un año borrado }, open?: { 'YYYY': { on, at } }, seen?: { 'YYYY': { summary?, saved?, archived? } } }
export function validateYears(raw) {
  if (raw === undefined || raw === null) return defaultYears()
  const ok = (x) => x && typeof x === 'object' && !Array.isArray(x)
  if (!ok(raw) || ['summaries', 'open', 'seen'].some((k) => raw[k] != null && !ok(raw[k]))) throw new Error(tr('Los resúmenes anuales no tienen un formato válido.'))
  const map = (src, fn) => Object.fromEntries(Object.keys(src || {}).sort().filter((y) => isYear(Number(y))).map((y) => [y, fn(src[y], Number(y))]).filter(([, x]) => x).slice(-MAX_SUMMARIES))
  const open = map(raw.open, (o) => (ok(o) && typeof o.on === 'boolean' ? { on: o.on, at: count(o.at, Number.MAX_SAFE_INTEGER) } : null))
  const seen = map(raw.seen, (x) => { const e = SEEN.filter((k) => isValidKey(x?.[k])).map((k) => [k, x[k]]); return e.length ? Object.fromEntries(e) : null })
  return { summaries: map(raw.summaries, (s, y) => validateSummary(y, s)), ...(Object.keys(open).length ? { open } : {}), ...(Object.keys(seen).length ? { seen } : {}) }
}

// Resumen: el más reciente. Reabierto o no: la última acción. Avisos: visto en uno es visto en los dos. Da igual el orden.
export function mergeYears(a, b) {
  const join = (x = {}, y = {}, pick) => Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((k) => [k, x[k] && y[k] ? pick(x[k], y[k]) : x[k] || y[k]]))
  const latest = (x, y) => (x.at !== y.at ? (x.at > y.at ? x : y) : JSON.stringify(x) > JSON.stringify(y) ? x : y)
  const first = (x, y) => Object.fromEntries(SEEN.filter((k) => x[k] || y[k]).map((k) => [k, x[k] && y[k] ? (x[k] < y[k] ? x[k] : y[k]) : x[k] || y[k]]))
  return validateYears({ summaries: join(a.summaries, b.summaries, latest), open: join(a.open, b.open, latest), seen: join(a.seen, b.seen, first) })
}
