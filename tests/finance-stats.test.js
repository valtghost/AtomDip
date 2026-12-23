// Estadísticas de Finanzas: nota frente al presupuesto, racha de ciclos, cierre con copia, invitación a Dipas y planes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { closeFinanceMonth, financeStats, score, validateFinanceClosing, weakBlocks } from '../src/lib/financeStats.js'
import { closeMonth, defaultStats, mergeStats, setClosingDay, validateStats } from '../src/lib/stats.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { financeAdvice } from '../src/lib/advice.js'
import { GENERAL_NOTE, improvementPlan, needsAdvice } from '../src/lib/plans.js'
import { baseOf, buildDoc, changedSections, checkedRow, parseRow } from '../src/lib/cloud/document.js'
import { planReport, statsPreview, statsSnapshot } from '../src/lib/dipas/monthly.js'
import { planQuery } from '../src/lib/dipas/useDipas.js'
import { parseMonthly } from '../src/lib/dipas/local/monthly.js'
import { parsePlan } from '../src/lib/dipas/local/plan.js'
import { formatPlan } from '../src/lib/dipas/local/format.js'
import { MARK_LINES, parseMark } from '../src/lib/dipas/local/mark.js'
import { createToolRunner, proposalOps, TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { keepKnownUrls } from '../src/lib/dipas/providers/stream.js'
import { webSearch } from '../src/lib/dipas/providers/groq.js'
import { buildSystemPrompt } from '../src/lib/dipas/prompt.js'
import { sanitizeDipas } from '../src/lib/dipas/history.js'
import { fromKey } from '../src/lib/dates.js'
import { chat, daily, habit, runner, TODAY } from './helpers.js'

const SPLIT = { needs: 50, wants: 30, savings: 20 }
let n = 0
const inc = (date, amount) => ({ id: `i${n++}`, date, amount: amount * 100, description: 'Venta', createdAt: 1 })
const exp = (date, amount, block, tag = '') => ({ id: `e${n++}`, date, amount: amount * 100, description: 'x', block, tag, createdAt: 1 })
const fin = (extras, expenses, more = {}) => validateFinance({ ...defaultFinance(), extras, expenses, ...more })
const cycle = (m, needs, wants, savings, income = 1000) => [[inc(`${m}-02`, income)], [exp(`${m}-03`, needs, 'needs'), exp(`${m}-04`, wants, 'wants'), savings && exp(`${m}-05`, savings, 'savings')].filter(Boolean)]
const join = (...cs) => fin(cs.flatMap((c) => c[0]), cs.flatMap((c) => c[1]))
const stat = (f, stats = defaultStats(), today = TODAY) => financeStats(f, stats, today)

test('fórmula: exceso en Necesidades y Gustos, más lo que faltó en Ahorro', () => {
  const g = (needs, wants, savings, done = true, income = 100000) => score(income, SPLIT, { needs, wants, savings }, done)
  assert.equal(g(50000, 30000, 20000).pct, 100)
  assert.equal(g(40000, 20000, 40000).pct, 100) // ahorrar de más no resta
  assert.equal(g(50000, 40000, 20000).pct, 90)
  assert.equal(g(60000, 40000, 0).pct, 60) // 100 + 100 + 200 de 1000
  assert.equal(g(60000, 40000, 0, false).pct, 80) // en curso, el ahorro aún no resta
  assert.equal(g(50000, 30001, 20000).pct, 99) // un céntimo fuera ya no es 100
  assert.equal(g(500000, 0, 0).pct, 0)
  assert.equal(g(0, 0, 0).pct, null)
  assert.equal(g(100, 0, 0, true, 0).pct, null)
  assert.equal(g(50000, 40000, 20000).clean, false)
  assert.equal(g(50000, 30000, 0).clean, true) // que falte ahorro baja la nota, no la racha
  assert.equal(g(50000, 30000, 30000).clean, false) // gastó más de lo que entró
})

test('sin ingresos o sin gastos no hay nota', () => {
  assert.equal(stat(defaultFinance()).pct, null)
  assert.equal(stat(fin([inc('2026-12-02', 100)], [])).pct, null)
  assert.equal(stat(fin([], [exp('2026-12-02', 100, 'needs')])).pct, null)
  assert.equal(stat(defaultFinance()).due, null)
  assert.throws(() => closeFinanceMonth(defaultStats(), { finance: defaultFinance(), today: TODAY }, '2026-11'), /faltan ingresos o gastos/)
})

test('el día de cierre decide a qué ciclo va cada movimiento', () => {
  const f = join(cycle('2026-12', 500, 400, 200))
  f.expenses[1].date = '2026-12-18'
  assert.equal(stat(f).pct, 90)
  const s = stat(f, setClosingDay(defaultStats(), 15))
  assert.deepEqual([s.period.start, s.period.end], ['2026-12-16', '2027-01-15'])
  assert.equal(s.due.month, '2026-12')
  assert.equal(s.due.pct, 100)
})

test('racha: ciclos terminados seguidos sin desbordes; uno sin nota ni suma ni rompe', () => {
  assert.equal(stat(join(cycle('2026-08', 600, 100, 200), cycle('2026-09', 500, 300, 200), cycle('2026-11', 400, 300, 0))).streak, 2)
  assert.equal(stat(join(cycle('2026-10', 500, 300, 200), cycle('2026-11', 500, 301, 199))).streak, 0)
})

test('cierre: copia con los porcentajes de entonces; editar después no la cambia, recalcular sí', () => {
  const f = join(cycle('2026-10', 500, 300, 200), cycle('2026-11', 500, 400, 100))
  const closed = closeFinanceMonth(defaultStats(), { finance: f, today: TODAY }, '2026-11', { now: 1 })
  const c = closed.financeClosings['2026-11']
  assert.deepEqual([c.pct, c.range, c.streak, c.split, c.currency], [80, 'mid', 0, SPLIT, 'PEN'])
  assert.deepEqual(validateStats(JSON.parse(JSON.stringify(closed))), closed)
  assert.deepEqual(closed.closings, {}) // no toca los de Hábitos
  const other = { ...f, budgetSplit: { needs: 50, wants: 40, savings: 10 } }
  assert.equal(stat(other, closed).last.pct, 80)
  assert.throws(() => closeFinanceMonth(closed, { finance: other, today: TODAY }, '2026-11'), /ya está cerrado/)
  const again = closeFinanceMonth(closed, { finance: other, today: TODAY }, '2026-11', { force: true, now: 2 }).financeClosings['2026-11']
  assert.deepEqual([again.pct, again.was, again.recalculatedAt], [100, 80, 2])
  assert.throws(() => closeFinanceMonth(defaultStats(), { finance: f, today: TODAY }, '2026-12'), /se puede cerrar desde/)
  assert.equal(validateFinanceClosing('2026-11', { ...c, pct: 100 }).pct, 80)
  assert.equal(validateFinanceClosing('2026-11', { ...c, split: { needs: 90, wants: 90, savings: 0 } }), null)
})

test('unión y nube: los cierres de Finanzas se unen sin pisar los de Hábitos', () => {
  const f = join(cycle('2026-10', 500, 300, 200), cycle('2026-11', 500, 400, 100))
  const at = (m, now) => closeFinanceMonth(defaultStats(), { finance: f, today: TODAY }, m, { now })
  const [a, b] = [at('2026-10', 1), at('2026-11', 2)]
  const both = mergeStats(a, b)
  assert.deepEqual(both, mergeStats(b, a))
  assert.deepEqual(Object.keys(both.financeClosings), ['2026-10', '2026-11'])
  assert.deepEqual(mergeStats(a, defaultStats()).financeClosings, a.financeClosings)
  const doc = buildDoc({ stats: a })
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(checkedRow(doc)))).stats, a)
  assert.deepEqual(changedSections(doc, baseOf(buildDoc({}))), ['stats'])
  assert.equal(validateStats({}).financeClosings, undefined) // sin cierres, la huella de siempre
})

// ---------- Cierre por debajo de la meta y consejo ----------

test('la invitación sale por debajo de 85, no en 85 ni sin nota', () => {
  assert.deepEqual([0, 59, 84, 85, 100, null].map(needsAdvice), [true, true, true, false, false, false])
})

test('las frases de Finanzas nombran el bloque que se desvió', () => {
  const c = stat(join(cycle('2026-11', 500, 450, 50))).due
  assert.deepEqual(weakBlocks(c).map((b) => [b.id, b.amount, b.over]), [['wants', 15000, true], ['savings', 15000, false]])
  assert.match(financeAdvice(c)[0], /^Gustos/)
  assert.ok(!financeAdvice(stat(join(cycle('2026-11', 500, 300, 200))).due).some((p) => /^(Gustos|Necesidades|Ahorro)/.test(p)))
})

const live = (habits, completions = {}, more = {}) => ({ habits, completions, archive: [], slips: {}, finance: defaultFinance(), stats: defaultStats(), today: TODAY, ...more })
const L = { ...habit('L', 'Leer', daily), createdAt: '2026-11-01' }
const S = { ...habit('S', 'Fumar', daily), habitKind: 'quit_strict', createdAt: '2026-11-01' }
const D = { ...habit('D', 'Cerveza', daily), habitKind: 'quit_limit', monthlyLimit: 4, maxMonthlyLimit: 8, createdAt: '2026-11-01' }
const tools = (ctx, turnText = '') => createToolRunner({ getHabits: () => ctx.habits, getCompletions: () => ctx.completions, isDone: () => false, getFinance: () => ctx.finance, getToday: () => ctx.today, getStats: () => ctx, getTurnText: () => turnText, getUserText: () => turnText })

test('plan: sale de lo más flojo, con pasos y principio, y dice que no tiene fuente web', () => {
  const ctx = live([L, D], {}, { slips: { '2026-11-10': { D: 7 } } })
  const r = tools(ctx)('get_improvement_plan', {})
  assert.equal(r.type, 'result')
  assert.deepEqual([r.content.mes, r.content.areas.map((a) => a.nombre)], ['2026-11', ['Cerveza', 'Leer']])
  assert.match(r.content.areas[0].apoyo, /profesional de salud/)
  assert.equal(r.content.nota, GENERAL_NOTE)
  assert.equal(r.content.temas, undefined)
  const text = formatPlan(r.content)
  assert.match(text, /sin fuente web verificada/)
  assert.doesNotMatch(text, /https?:|www\.|estudio de|según un/i)
  // El mismo plan desde un cierre guardado.
  const closed = { ...ctx, stats: closeMonth(ctx.stats, ctx, '2026-11', { now: 1 }) }
  assert.deepEqual(planReport(closed, { month: '2026-11' }).areas, planReport(ctx, { month: '2026-11' }).areas)
  assert.deepEqual(improvementPlan('habits', { pct: 100, items: [], quits: [] }).areas, [])
})

test('plan de Finanzas y de un hábito concreto', () => {
  const ctx = live([L, S], {}, { finance: join(cycle('2026-11', 500, 450, 50)) })
  assert.deepEqual(planReport(ctx, { scope: 'finance' }).areas.map((a) => a.nombre), ['Gustos', 'Ahorro / Inversión'])
  assert.deepEqual(planReport(ctx, { habit: 'leer' }).areas.map((a) => a.nombre), ['Leer'])
  assert.equal(planReport(ctx, { habit: 'fumar' }).areas[0].tipo, 'quit_strict')
  assert.ok(planReport(ctx, { habit: 'xyz' }).error)
})

test('se reconoce el pedido de plan y no se confunde con otros', () => {
  const p = (t) => parsePlan(t, fromKey(TODAY), { habits: [L, S], current: '2026-12' })
  assert.deepEqual(p('Dame un plan para mi cierre de hábitos de noviembre de 2026'), { scope: 'habits', month: '2026-11' })
  assert.deepEqual(p('Dame un plan para mi cierre de finanzas de noviembre de 2026'), { scope: 'finance', month: '2026-11' })
  assert.deepEqual(p('¿Cómo retomo leer el próximo mes?'), { scope: 'habits', habit: 'Leer' })
  assert.deepEqual(p('ayúdame a dejar de fumar'), { scope: 'habits', habit: 'Fumar' })
  assert.deepEqual(p('Dame un plan para mejorar mis hábitos de este mes'), { scope: 'habits' })
  for (const t of ['dame una rutina de gym', 'pagué el plan de datos', 'gasté 20 en cerveza', 'hola', 'mañana leer', 'crea un hábito para leer']) assert.equal(p(t), null, t)
})

test('Local: la frase del botón del cierre llega al plan', () => {
  const c = chat([L])
  const { name, input } = c.say('Dame un plan para mi cierre de finanzas de noviembre de 2026').call
  assert.deepEqual([name, input], ['get_improvement_plan', { scope: 'finance', month: '2026-11' }])
  assert.deepEqual(parseMonthly('cierra el mes de finanzas', fromKey(TODAY)), { kind: 'close', month: '', recalc: false, scope: 'finance' })
  assert.equal(c.say('estadísticas de finanzas').call.input.scope, 'finance')
  assert.equal(c.say('resumen de finanzas').call.name, 'get_finance_snapshot')
})

test('la consulta web de un plan es genérica: ni nombres, ni cifras, ni meses', () => {
  const secret = { ...L, name: 'Leer cartas de Mariana 734' }
  const r = planReport(live([secret, { ...D, name: 'Cerveza con Pepe' }], {}, { slips: { '2026-11-10': { D: 9 } } }), {})
  const q = planQuery(r.temas)
  assert.doesNotMatch(q, /Mariana|Pepe|\d|noviembre|Cerveza/i)
  assert.match(q, /alcohol/)
})

// ---------- Enlaces ----------

test('solo quedan los enlaces que vienen de fuentes reales', () => {
  const known = ['https://www.example.org/guia/']
  assert.equal(keepKnownUrls('Ver https://example.org/guia.', known), 'Ver https://example.org/guia.')
  assert.equal(keepKnownUrls('Según [Estudio](https://inventado.com/x), y www.otro.com/a.', known), 'Según Estudio, y [enlace no verificado]')
  assert.equal(keepKnownUrls('sin enlaces', []), 'sin enlaces')
})

test('Groq: un enlace escrito por el modelo no es fuente comprobada si la búsqueda no lo devolvió', async () => {
  const reply = (message) => webSearch({ apiKey: 'k', model: 'openai/gpt-oss-120b', system: 's', query: 'q', fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message }] }), { status: 200, headers: { 'content-type': 'application/json' } }) })
  const content = 'Consejo.\nFuentes: https://real.org/a https://falso.org/b'
  assert.deepEqual((await reply({ content })).verified, [])
  assert.deepEqual((await reply({ content, executed_tools: [{ output: 'https://real.org/a texto' }] })).verified.map((s) => s.url), ['https://real.org/a'])
})

// ---------- Dipas ----------

test('resumen para la IA: acotado, con lo registrado y sin montos', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ ...S, id: `S${i}`, name: `x${i}`.repeat(50) }))
  const snap = statsSnapshot(live([L, ...many], {}, { slips: { '2026-12-10': { S1: 1 } }, finance: join(cycle('2026-12', 500, 456, 0)) }))
  assert.equal(snap.dejar_o_moderar.length, 3)
  assert.equal(snap.puntos_restados, 10)
  assert.deepEqual([snap.finanzas.porcentaje, snap.finanzas.bloques_desviados], [84, ['Gustos']])
  assert.ok(JSON.stringify(snap).length < 1800)
  assert.doesNotMatch(JSON.stringify(snap), /456|S\//)
  assert.equal(statsSnapshot(live([L])).finanzas, undefined)
  assert.match(buildSystemPrompt(fromKey(TODAY), SPLIT, snap), /no digas que una cantidad es segura/)
})

test('Dipas no anota recaídas, menos de un día cerrado', () => {
  const p = (t) => parseMark(t, fromKey(TODAY), [L, S])
  assert.equal(p('anota una recaída de ayer'), 'past')
  assert.equal(p('quita la recaída de ayer'), 'past')
  assert.equal(p('ayer recaí'), 'past')
  assert.equal(p('registra una recaída'), 'slip')
  assert.equal(chat([S]).say('borra la recaída del lunes pasado').text, MARK_LINES.past)
  assert.equal(chat([S]).say('registra una recaída').call, undefined)
  assert.ok(tools(live([S]), 'anota una recaída de ayer')('propose_events', { events: [{ title: 'Recaída', date: TODAY }] }).isError)
  assert.ok(!TOOL_DEFS.some((t) => /slip|relapse|recaida/.test(t.name)))
  for (const [name, input] of [['propose_move', { items: [{ id: 'S', days: [1] }] }], ['propose_timer', { id: 'S', minutes: 10 }]]) assert.ok(tools(live([S]))(name, input).isError, name)
})

test('crear uno a dejar o moderar pasa por tarjeta, con límite y tope válidos', () => {
  const run = runner([S], 'quiero moderar la gaseosa')
  const ok = run('propose_habits', { habits: [{ name: 'Gaseosa', kind: 'quit_limit' }] })
  assert.equal(ok.type, 'proposal')
  assert.deepEqual([ok.proposal.items[0].monthlyLimit, ok.proposal.items[0].maxMonthlyLimit], [4, 8])
  const saved = sanitizeDipas({ messages: [{ id: 'p', role: 'proposal', kind: 'habits', items: ok.proposal.items, status: 'pending' }] }).messages[0]
  assert.equal(saved.items[0].habitKind, 'quit_limit')
  assert.deepEqual(proposalOps({ kind: 'habits', items: saved.items }, [], TODAY).ops[0].monthlyLimit, 4)
  assert.ok(run('propose_habits', { habits: [{ name: 'Gaseosa', kind: 'quit_limit', monthly_limit: 9, max_monthly_limit: 5 }] }).isError)
  assert.equal(run('propose_habits', { habits: [{ name: 'fumar', daily: true }] }).proposal.items[0].include, false)
})

test('cerrar Finanzas desde Dipas: tarjeta con la nota y vista previa', () => {
  const ctx = live([], {}, { finance: join(cycle('2026-11', 500, 400, 100)) })
  const p = tools(ctx)('propose_month_closing', { scope: 'finance' }).proposal
  assert.deepEqual([p.items[0].scope, p.items[0].month, p.items[0].pct], ['finance', '2026-11', 80])
  assert.equal(statsPreview(ctx, p.items[0]).closing.pct, 80)
  assert.equal(tools(ctx)('get_month_stats', { scope: 'finance', month: '2026-11' }).content.porcentaje, 80)
})
