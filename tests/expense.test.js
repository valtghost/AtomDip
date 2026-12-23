// Gastos puntuales y borrado de gastos fijos desde Dipas (modo Local, tarjetas y salvaguardas de los modelos).
import test from 'node:test'
import assert from 'node:assert/strict'
import { route } from '../src/lib/dipas/local/router.js'
import { parseExpense } from '../src/lib/dipas/local/spend.js'
import { runToolLoop, resumeState } from '../src/lib/dipas/client.js'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { LINES } from '../src/lib/dipas/local/dialog.js'
import { RULES } from '../src/lib/dipas/prompt.js'
import { expensePreview, fixedDeletePreview, placeExpense, recentIncome } from '../src/lib/dipas/spending.js'
import { createToolRunner, deleteFixedOps, expenseOps, financeSnapshot } from '../src/lib/dipas/tools.js'
import { validateFinance } from '../src/lib/finance.js'
import { fromKey } from '../src/lib/dates.js'
import { daily, finance, habit, TODAY } from './helpers.js'

const cat = (id, name, block) => ({ id, name, color: 'sky', block })
const CATS = [cat('casa', 'Renta / Servicios', 'needs'), cat('com', 'Comida', 'needs'), cat('tra', 'Transporte', 'needs'), cat('ant', 'Antojos', 'wants'), cat('sal', 'Salidas', 'wants'), cat('aho', 'Ahorro', 'savings')]
const rule = (id, name, categoryId, day = 5) => ({ id, name, amount: 8000, categoryId, day, active: true, startDate: '2026-01-01', lastProcessed: TODAY, createdAt: 0 })
const sale = { amount: 2000, description: 'Venta', date: TODAY }
const TAGS = CATS.map(({ name, block }) => ({ name, block }))
// Datos de una versión con categorías: al cargarlos quedan como bloque + etiqueta.
const FIN = validateFinance({
  ...finance, categories: CATS.map((c) => ({ ...c, color: 'orange' })), extras: [{ id: 'e', ...sale }],
  fixedExpenses: [rule('g', 'Gym', 'sal'), rule('n', 'Netflix', 'sal', 9), rule('l', 'Luz', 'casa')],
  expenses: [{ id: 'm1', amount: 8000, date: '2026-12-05', description: 'Gym', categoryId: 'sal', ruleId: 'g', occurrence: '2026-12-05' }],
}, TODAY)
const income = { role: 'proposal', kind: 'income', status: 'confirmed', items: [{ include: true, ...sale }] }

const tools = (turn, { fin = FIN, log = [], habits = [], user = turn } = {}) => createToolRunner({
  getHabits: () => habits, getCompletions: () => ({}), isDone: () => false, getFinance: () => fin, getToday: () => TODAY,
  getTurnText: () => turn, getUserText: () => user, getRecentIncome: () => recentIncome(log, fin),
})
function chat({ fin = FIN, log = [], habits = [] } = {}) {
  const dialog = { state: null }
  return (text) => {
    const out = route(text, { today: TODAY, habits, dialog, tags: fin.tags, currency: 'PEN', last: [], fixedIncomes: [], fixedExpenses: fin.fixedExpenses, recentIncome: recentIncome(log, fin), recent: [...log] })
    log.push({ role: 'user', text })
    const cards = out.toolCalls.map((c) => tools(text, { fin, log, habits })(c.name, c.input))
    for (const r of cards) assert.equal(r.type, 'proposal', JSON.stringify(r.content))
    return { text: out.text, names: out.toolCalls.map((c) => c.name), items: cards.flatMap((r) => r.proposal.items), proposal: cards[0]?.proposal }
  }
}

test('cerveza va a Gustos y accidente a Necesidades', () => {
  const beer = chat({ log: [income] })('lo gasté en cerveza')
  assert.deepEqual(beer.names, ['propose_expense'])
  assert.equal(beer.items[0].amount, 2000)
  assert.equal(beer.items[0].block, 'wants')
  assert.match(beer.items[0].suggested, /sugerido/)
  assert.match(beer.text, /te sugiero/)

  const crash = chat()('tuve un accidente y gasté 300')
  assert.equal(crash.items[0].amount, 30000)
  assert.equal(crash.items[0].description, 'Accidente')
  assert.equal(crash.items[0].block, 'needs')
  assert.equal(crash.items[0].suggested, undefined)
})

test('la cerveza nunca acaba en Necesidades, aunque lo pida un modelo', () => {
  const r = tools('gasté 20 en cerveza')('propose_expense', { amount: 20, description: 'Cerveza', tag: 'Comida', block: 'needs' })
  assert.deepEqual([r.proposal.items[0].block, r.proposal.items[0].tag], ['wants', 'Comida'])
  assert.deepEqual(placeExpense({ description: 'Cerveza', block: 'needs' }, []), { block: 'wants', tag: 'Bebidas', note: '' }) // sin etiquetas previas propone una
  assert.equal(placeExpense({ description: 'Cerveza y comida' }, TAGS).block, '')
  assert.equal(tools('gasté 300 en la clínica')('propose_expense', { amount: 300, description: 'Clínica', block: 'wants' }).proposal.items[0].block, 'needs')
})

test('etiquetas del usuario, elección expresa y casos ambiguos', () => {
  const mine = [...CATS, cat('salud', 'Salud', 'needs'), cat('chela', 'Bebidas', 'wants')]
  const at = (x, tags = TAGS) => { const { block, tag } = placeExpense(x, tags); return `${block}|${tag}` }
  assert.equal(at({ description: 'Accidente' }, mine), 'needs|Salud')
  assert.equal(at({ description: 'Cerveza' }, mine), 'wants|Bebidas')
  assert.equal(at({ description: 'Ropa', text: 'gasté 80 en ropa, ponlo en Salidas' }), 'wants|Salidas')
  assert.equal(at({ description: 'Galleta', tag: 'comida', block: 'wants' }), 'wants|Comida') // la etiqueta no manda sobre el bloque
  assert.equal(at({ description: 'Regalo', tag: 'Familia', block: 'wants' }), 'wants|Familia')
  assert.equal(at({ description: 'Taxi', text: 'gasté 20 en taxi, ponlo en gustos' }), 'wants|Transporte')
  const unsure = chat()('gasté 80 en ropa')
  assert.equal(unsure.items[0].block, '')
  assert.throws(() => expenseOps(unsure.proposal, FIN, TODAY), /Elige un bloque/)
  const ok = expenseOps({ items: [{ ...unsure.items[0], block: 'wants', tag: ' Ropa ' }] }, FIN, TODAY)
  assert.deepEqual(ok.expense, { amount: 8000, date: TODAY, description: 'Ropa', block: 'wants', tag: 'Ropa' })
  assert.throws(() => expenseOps({ items: [{ ...unsure.items[0], block: 'x' }] }, FIN, TODAY), /Elige un bloque/)
})

test('sin monto ni ingreso reciente pregunta; se puede cancelar', () => {
  const say = chat()
  assert.match(say('gasté en cerveza').text, /Cuánto gastaste/)
  assert.equal(say('20').items[0].amount, 2000)
  const no = chat()
  no('gasté en cerveza')
  assert.match(no('no').text, /no registro/)
  assert.match(chat()('gasté 50').text, /En qué/)
  assert.match(chat()('compré 3 cervezas a 5 cada una').text, /total/)
})

test('el ingreso sugerido es real, reciente y descuenta lo ya gastado', () => {
  assert.equal(recentIncome([income], FIN).amount, 2000)
  assert.equal(recentIncome([{ ...income, status: 'cancelled' }], FIN), null)
  assert.equal(recentIncome([income], { ...FIN, extras: [] }), null)
  assert.equal(recentIncome([{ ...income, ts: Date.now() - 3 * 86400000 }], FIN), null)
  const spent = (amount) => ({ role: 'proposal', kind: 'expense', status: 'confirmed', items: [{ include: true, amount }] })
  assert.equal(recentIncome([income, spent(500)], FIN).amount, 1500)
  assert.equal(recentIncome([income, spent(2000)], FIN), null)
  assert.equal(chat({ log: [income] })('me gasté la mitad en cerveza').items[0].amount, 1000)
})

test('montos, fechas y varios gastos', () => {
  assert.deepEqual(chat()('gasté 20 en cerveza y 15 en taxi').items.map((i) => [i.amount, i.block, i.tag]), [[2000, 'wants', 'Antojos'], [1500, 'needs', 'Transporte']])
  assert.equal(chat()('gasté veinte soles en cerveza').items[0].amount, 2000)
  assert.equal(chat()('hace 3 días gasté 30 en el cine').items[0].date, '2026-12-18')
  assert.equal(chat()('el lunes 14 gasté 25 en taxi').items[0].date, '2026-12-14')
  assert.match(chat()('gasté 50 mañana en taxi').text, /no ha llegado/)
})

test('no confunde gastos con préstamos, fijos, borrados, ingresos ni agenda', () => {
  const parse = (t) => parseExpense(t, fromKey(TODAY))
  for (const t of ['borra el gasto de 50', '¿cuánto gasté este mes?', 'no gasté nada', 'gané 150 extra', '¿me alcanza para 400?', 'recuérdame que pague la luz mañana', 'tengo que pagar 50 de luz el viernes']) assert.equal(parse(t), null, t)
  assert.match(parse('pago el gym cada mes 80').line, /gastos fijos/)
  assert.deepEqual(chat()('le presté 50 a Juan').names, [])
  assert.deepEqual(chat()('gané 30 de una propina y lo gasté en cerveza').names, ['propose_extra_income'])
})

test('la tarjeta avisa si no alcanza, sin bloquear', () => {
  const p = expensePreview({ ...FIN, expenses: [] }, TODAY, { amount: 5000, date: TODAY, description: 'Cerveza', block: 'wants' })
  assert.deepEqual([p.available_before, p.available_after, p.block.label, p.block.pct], [2000, -3000, 'Gustos', 30])
  assert.match(p.warnings.join(' '), /Supera tu disponible.*Te pasas de Gustos/)
  assert.match(expensePreview(FIN, TODAY, { amount: 100, date: TODAY, description: 'Gym', block: 'wants' }).warnings.join(' '), /gasto fijo «Gym»/)
})

test('eliminar un gasto fijo: busca, propone y conserva el historial', () => {
  for (const t of ['me salí del gym, elimina ese gasto fijo', 'elimina el gasto fijo del gimnasio', 'ya no voy al gym']) {
    const r = chat()(t)
    assert.deepEqual([r.names, r.items.map((i) => i.id)], [['propose_delete_fixed_expense'], ['g']], t)
  }
  const { proposal } = chat()('me salí del gym, elimina ese gasto fijo')
  assert.deepEqual(fixedDeletePreview(FIN, TODAY, proposal.items[0]), { registered: 1, next: '2027-01-05' })
  assert.deepEqual(deleteFixedOps(proposal, FIN, TODAY).ids, ['g'])
  // Se borró o cambió entre la propuesta y la confirmación: no se toca nada.
  const gone = deleteFixedOps(proposal, { ...FIN, fixedExpenses: [] }, TODAY)
  assert.deepEqual([gone.ids, gone.summary.ya_no_existian], [[], ['Gym']])
  const changed = deleteFixedOps(proposal, { ...FIN, fixedExpenses: [{ ...rule('g', 'Gym', 'sal'), amount: 9000 }] }, TODAY)
  assert.deepEqual([changed.ids, changed.summary.cambiaron.length], [[], 1])
})

test('gasto fijo con dudas: pregunta y nunca borra todos de golpe', () => {
  const say = chat()
  assert.match(say('elimina el gasto fijo de salidas').text, /1\. Gym[^]*2\. Netflix/)
  assert.deepEqual(say('2').items.map((i) => i.id), ['n'])
  const mass = chat()
  assert.match(mass('elimina todos mis gastos fijos').text, /de golpe/)
  assert.deepEqual(mass('todos').names, [])
  assert.match(chat()('elimina el gasto fijo de spotify').text, /No encuentro/)
  assert.match(chat({ fin: { ...FIN, fixedExpenses: [] } })('elimina el gasto fijo del gym').text, /No tienes/)
  const both = chat({ habits: [habit('h', 'Gym', daily)] })
  assert.match(both('elimina gym').text, /Gasto fijo: Gym[^]*hábito/)
  assert.deepEqual(both('2').names, ['propose_delete'])
  assert.deepEqual(chat()('elimina mi sueldo').names, [])
})

test('salvaguardas de los modelos', () => {
  const err = (turn, name, input, opts) => tools(turn, opts)(name, input).content?.error
  assert.match(err('gasté en cerveza', 'propose_expense', { amount: 50, description: 'Cerveza' }), /no dijo ese monto/)
  assert.match(err('lo gasté en cerveza', 'propose_expense', { use_recent_income: 'all', description: 'Cerveza' }), /pregunta/)
  assert.equal(tools('lo gasté en cerveza', { log: [income] })('propose_expense', { use_recent_income: 'all', description: 'Cerveza' }).proposal.items[0].amount, 2000)
  assert.match(err('gasté 20 en taxi', 'propose_extra_income', { amount: 20 }), /propose_expense/)
  assert.match(err('gané 150 extra', 'propose_expense', { amount: 150, description: 'x' }), /propose_extra_income/)
  assert.match(err('le presté 50 a Juan', 'propose_expense', { amount: 50, description: 'Juan' }), /prestó/)
  assert.match(err('gasté 20 en taxi', 'propose_expense', { amount: 20, description: 'Taxi', date: '2026-12-25' }), /futura/)
  assert.match(err('gasté 20 en taxi', 'propose_expense', { amount: 20, description: 'Taxi', block: 'otro' }), /"block" debe ser/)
  assert.match(err('¿me alcanza para 400?', 'check_purchase', { amount: 400, tag: 'Inventada' }), /no tiene la etiqueta/)
  assert.match(err('elimina el gasto fijo de salidas', 'propose_delete_fixed_expense', { ids: ['g'] }), /varios/)
  assert.match(err('elimina todos mis gastos fijos', 'propose_delete_fixed_expense', { ids: ['g', 'n', 'l'] }), /de golpe/)
  assert.match(err('elimina el gym', 'propose_delete_fixed_expense', { ids: ['zzz'] }), /No existe/)
})

test('modelo simulado: consulta los fijos, propone y sigue tras confirmar', async () => {
  const steps = [
    () => ({ text: '', toolCalls: [{ id: '1', name: 'get_finance_snapshot', input: {} }] }),
    (m) => ({ text: 'Revisa la tarjeta.', toolCalls: [{ id: '2', name: 'propose_delete_fixed_expense', input: { ids: [m.at(-1).results[0].content.fixed_expenses.find((x) => x.name === 'Gym').id] } }] }),
    (m) => ({ text: m.at(-1).results[0].content.estado, toolCalls: [] }),
  ]
  const call = async (m) => steps.shift()(m)
  const execute = tools('me salí del gym, elimina ese gasto fijo')
  const out = await runToolLoop({ state: { messages: [{ role: 'user', text: 'x' }], iterations: 0 }, call, execute })
  assert.equal(out.proposals[0].proposal.kind, 'delete_fixed')
  const end = await runToolLoop({ state: resumeState(out, [{ toolUseId: '2', content: { estado: 'confirmado' } }]), call, execute })
  assert.equal(end.state.messages.at(-1).text, 'confirmado')
  assert.deepEqual(financeSnapshot(FIN, TODAY).tags[0], { name: 'Renta / Servicios', block: 'needs' })
})

test('las tarjetas sobreviven a recargar y se validan', () => {
  const items = [chat({ log: [income] })('lo gasté en cerveza').items[0]]
  const load = (kind, list) => sanitizeDipas({ messages: [{ id: 'm', role: 'proposal', kind, status: 'pending', toolUseId: 't', items: list }] }).messages
  const [m] = load('expense', items)
  assert.deepEqual(m.items[0], JSON.parse(JSON.stringify(items[0])))
  assert.match(summarizeProposal(m), /registrar gasto: 20\.00 PEN \[monto sugerido\] · Cerveza · Gustos · Antojos/)
  const [old] = load('expense', [{ ...items[0], block: undefined, tag: undefined, categoryId: 'ant', category: 'Antojos' }])
  assert.deepEqual([old.items[0].block, old.items[0].tag], ['', 'Antojos']) // tarjeta de una versión con categorías
  const fixed = chat()('elimina el gasto fijo del gym').items
  assert.deepEqual(load('delete_fixed', fixed)[0].items, fixed)
  assert.equal(load('expense', [{ ...items[0], amount: -1 }]).length, 0)
  assert.equal(load('delete_fixed', [{ ...fixed[0], day: 40 }]).length, 0)
})

test('ya no hay rechazos: textos y prompt', () => {
  assert.match(LINES.caps, /registro gastos.*elimino gastos fijos/)
  for (const re of [/propose_expense/, /propose_delete_fixed_expense/, /No existe la respuesta "no puedo eliminar gastos fijos/]) assert.match(RULES, re)
  assert.doesNotMatch(RULES, /no registres gastos/)
})
