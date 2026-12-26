// Metas creadas por Dipas: solo con lo que dijo el usuario, siempre con tarjeta y con las reglas de Hábitos › Metas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chat, daily, finance, habit, once, runner, TODAY } from './helpers.js'
import { goalCard, goalOps } from '../src/lib/dipas/goaling.js'
import { createGoal, defaultGoals, MAX_OPEN, validateGoals } from '../src/lib/goals.js'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { cleanBody } from '../proxy/rules.js'

const habits = [habit('ing', 'Estudiar inglés', daily), habit('leer', 'Leer', daily), habit('cita', 'Dentista', once('2026-12-28'))]
const run = (text, input, { goals = { items: [] }, fin = finance, list = habits } = {}) => runner(list, text, fin, text.split('\n').at(-1), undefined, undefined, '', goals)('propose_goal', input)
const saving = { type: 'saving', title: 'Viaje', amount: 500, deadline: '2027-06-30' }
const byHabits = { type: 'habits', title: 'Terminar el curso', habit_ids: ['ing'], deadline: '2027-03-31' }
const env = (x = {}) => ({ goals: defaultGoals(), habits, today: TODAY, finance, ...x })

test('tarjeta con título, tipo, monto u hábitos y fecha; nada se guarda sola', () => {
  const s = run('quiero ahorrar 500 para un viaje para el 30 de junio', saving)
  assert.deepEqual([s.type, s.proposal.kind], ['proposal', 'goal'])
  const { key, ...item } = s.proposal.items[0]
  assert.deepEqual(item, { include: true, title: 'Viaje', type: 'saving', targetDate: '2027-06-30', amount: 50000, currency: 'PEN' })
  const h = run('meta: terminar el curso el 31/03/2027', byHabits)
  assert.deepEqual(h.proposal.items[0].habits, [{ id: 'ing', name: 'Estudiar inglés' }])
  const card = goalCard(h.proposal.items[0], env())
  assert.deepEqual([card.days, card.error], [100, ''])
  assert.match(card.rule, /ya no se puede cambiar ni posponer/)
  assert.match(summarizeProposal({ ...h.proposal, status: 'pending' }), /crear meta: «Terminar el curso», con Estudiar inglés, hasta el 2027-03-31/)
})

test('ni montos ni fechas inventados', () => {
  const err = (text, input, x) => { const r = run(text, input, x); assert.equal(r.isError, true, text); return r.content.error }
  assert.match(err('quiero ahorrar para el 30 de junio', saving), /no dijo ese monto/)
  assert.match(err('quiero ahorrar 300 para el 30 de junio', saving), /no dijo ese monto/)
  assert.match(err('quiero ahorrar para el 30 de junio', { ...saving, amount: 30 }), /no dijo ese monto/) // el 30 es del día
  assert.match(err('quiero ahorrar 500 para un viaje', saving), /no dijo esa fecha/)
  assert.match(err('quiero ahorrar 500 para el 15 de junio', saving), /no dijo esa fecha/)
  assert.match(err('quiero ahorrar 500 dólares para el 30 de junio', saving), /PEN.*no lo conviertas/)
  assert.match(err('quiero ahorrar 500 para el 30 de junio', { ...saving, deadline: undefined }), /Falta la fecha/)
  // Lo dicho en mensajes anteriores vale, y un mes o «fin de año», también.
  assert.equal(run('quiero ahorrar 500\npara el 30 de junio', saving).type, 'proposal')
  assert.equal(run('quiero ahorrar 500 para junio', saving).type, 'proposal')
  assert.equal(run('quiero ahorrar 500 a fin de año', { ...saving, deadline: '2026-12-31' }).type, 'proposal')
  assert.match(err('quiero ahorrar 500 para junio', { ...saving, deadline: '2027-07-31' }), /no dijo esa fecha/)
})

test('las reglas de Metas: fecha desde mañana, hábitos que existen y se repiten, y tope de abiertas', () => {
  const err = (text, input, x) => run(text, input, x).content.error
  assert.match(err('ahorrar 500 para hoy', { ...saving, deadline: TODAY }), /desde mañana/)
  assert.match(err('para el 31/03/2027', { ...byHabits, habit_ids: ['nada'] }), /no existe/)
  assert.match(err('para el 31/03/2027', { ...byHabits, habit_ids: ['cita'] }), /un solo día/)
  assert.match(err('para el 31/03/2027', { ...byHabits, habit_ids: [] }), /qué hábito/)
  assert.match(err('para el 31/03/2027', byHabits, { list: [] }), /aún no tiene ninguno/)
  let goals = defaultGoals()
  for (let i = 0; i < MAX_OPEN; i++) goals = createGoal(goals, { title: `m${i}`, type: 'saving', amount: 1, targetDate: '2027-01-01' }, { today: TODAY })
  assert.match(err('para el 31/03/2027', byHabits, { goals }), /30 metas abiertas/)
  // La tarjeta pudo quedarse abierta: se revisa otra vez al confirmar.
  const { proposal } = run('para el 31/03/2027', byHabits)
  assert.throws(() => goalOps(proposal, env({ today: '2027-04-01' })), /desde mañana/)
  assert.throws(() => goalOps(proposal, env({ habits: [] })), /ya no existe/)
  assert.throws(() => goalOps(proposal, env({ goals })), /30 metas/)
  const money = run('quiero ahorrar 500 para el 30 de junio', saving).proposal
  assert.throws(() => goalOps(money, env({ finance: { ...finance, currency: 'USD' } })), /moneda principal cambió/)
  // Lo creado es una meta normal, con su fecha dentro del id.
  const made = createGoal(defaultGoals(), goalOps(proposal, env()), { habits, today: TODAY })
  assert.match(made.items[0].id, /^meta\.2027-03-31\.2026-12-21\./)
  assert.deepEqual(validateGoals(made), made)
})

test('historial: la tarjeta se guarda y lo dañado se descarta', () => {
  const card = (item) => sanitizeDipas({ messages: [{ id: 'p', role: 'proposal', kind: 'goal', toolUseId: 't', status: 'pending', items: [{ ...item, key: 'k' }] }] }).messages
  const ok = run('quiero ahorrar 500 para el 30 de junio', { ...saving, tag: 'viaje' }).proposal.items[0]
  assert.deepEqual(card(ok)[0].items[0], { ...ok, key: 'k' })
  assert.equal(card({ title: 'x', type: 'saving', targetDate: '2027-02-31', amount: 5 }).length, 0)
  assert.equal(card({ title: 'x', type: 'habits', targetDate: '2027-02-01', habits: [] }).length, 0)
})

test('Local: con todo, tarjeta; si falta algo, pregunta y sigue', () => {
  const c = chat(habits)
  const r = c.say('quiero ahorrar 500 para un viaje para el 30 de junio')
  assert.deepEqual(r.call.input, { type: 'saving', title: 'Viaje', amount: 500, deadline: '2027-06-30' })
  assert.equal(r.proposal.kind, 'goal')

  const d = chat(habits)
  assert.match(d.say('crea una meta').text, /ahorrar un monto o lograr algo/)
  assert.match(d.say('ahorro').text, /Cuánto quieres ahorrar/)
  assert.match(d.say('1200').text, /fecha límite/)
  assert.match(d.say('hoy').text, /desde mañana/)
  assert.deepEqual(d.say('31 de marzo').proposal.items[0].amount, 120000)

  const e = chat(habits)
  const q = e.say('crea una meta: terminar el curso de inglés para el 31 de marzo')
  assert.match(q.text, /1\. Estudiar inglés\n2\. Leer/)
  assert.ok(!/Dentista/.test(q.text))
  const done = e.say('1')
  assert.deepEqual([done.call.input.habit_ids, done.call.input.title, done.call.input.deadline], [['ing'], 'Terminar el curso de inglés', '2027-03-31'])

  const f = chat(habits)
  assert.match(f.say('quiero una meta de ahorro de 300').text, /fecha límite/)
  assert.match(f.say('olvídalo').text, /no creo la meta/)
  assert.match(chat([]).say('crea una meta: correr una maratón para el 1 de mayo').text, /aún no tienes ninguno/)
  assert.match(chat(habits).say('elimina mi meta').text, /No tienes metas/)
})

test('Local: lo de siempre no se confunde con una meta', () => {
  for (const t of ['¿me alcanza para 400 en gustos?', 'gasté 20 en pan', '¿qué tengo hoy?', 'mañana dentista a las 10', 'crea el hábito leer todos los días']) assert.notEqual(chat(habits).say(t).call?.name, 'propose_goal', t)
})

test('el proxy publicado acepta la herramienta nueva sin cambios', () => {
  const def = TOOL_DEFS.find((t) => t.name === 'propose_goal')
  assert.ok(cleanBody({ contents: [{ role: 'user', parts: [{ text: 'x' }] }], tools: [{ functionDeclarations: [{ name: def.name, description: def.description, parameters: def.input_schema }] }] }).tools)
})
