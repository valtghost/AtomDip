// Dipas opera: cuándo actúa directo, cuándo pide confirmar, cómo se deshace y que nada se haga dos veces.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { amountOf, decide, newMeter, trustedTurn } from '../src/lib/dipas/policy.js'
import { createTurns } from '../src/lib/dipas/turns.js'
import { DEFAULT_LIMIT, defaultSettings, sanitizeDipas, sanitizeSettings, UNDO_KEY } from '../src/lib/dipas/history.js'
import { createToolRunner, TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { FINANCE_KEY } from '../src/lib/financeStorage.js'
import { convert } from '../src/lib/fx.js'
import { createGoal, editGoal, settleGoal, validateGoals } from '../src/lib/goals.js'
import { validateInvestments } from '../src/lib/investments.js'
import { editRule } from '../src/lib/recurrence.js'
import { GOALS_KEY, INVESTMENTS_KEY, readSection, updateSection } from '../src/lib/section.js'
import { saveTagged } from '../src/lib/tags.js'
import { createInvestmentActions } from '../src/lib/useInvestments.js'
import { applySave, applyToggle, HABITS_KEY, validateData } from '../src/lib/useStore.js'
import { toKey } from '../src/lib/dates.js'
import { snapshot, undo } from '../src/lib/undo.js'
import { runner } from './helpers.js'

const today = toKey(new Date())
const data = new Map()
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) }
globalThis.window ??= { dispatchEvent() {} }
globalThis.StorageEvent ??= class { constructor(type, x) { Object.assign(this, x) } }
beforeEach(() => data.clear())

// ---------- La regla ----------

const spend = (amount, more = {}) => ({ kind: 'expense', items: [{ key: 'a', include: true, amount, description: 'Taxi', date: today, block: 'needs', tag: '', ...more }] })
const ask = (list, opts = {}) => decide(list.map((proposal, n) => ({ toolUseId: `t${n}`, proposal })), { trusted: true, limit: DEFAULT_LIMIT, ...opts })
const why = (p, opts) => ask([p], opts)[0].why

test('monto alto: por debajo, directo; desde el límite, confirma; 0 confirma todo; lo de un mismo mensaje se suma', () => {
  assert.equal(DEFAULT_LIMIT, 50000)
  assert.equal(ask([spend(49999)])[0].direct, true)
  assert.equal(why(spend(50000)), 'amount')
  assert.equal(why(spend(50000), { limit: 50001 }), '')
  assert.equal(why({ kind: 'rename', items: [{ key: 'a', id: 'h', newName: 'X' }] }, { limit: 0 }), 'all')
  assert.deepEqual(ask([spend(30000), spend(30000, { description: 'Cena' })]).map((x) => x.why), ['amount', 'amount'])
  // Y entre vueltas del mismo mensaje.
  const meter = newMeter()
  assert.equal(ask([spend(30000)], { meter })[0].direct, true)
  assert.equal(ask([spend(20000, { description: 'Cena' })], { meter })[0].why, 'amount')
  assert.deepEqual([12, 0, -1, 1.5, '5', null].map((limit) => sanitizeSettings({ ...defaultSettings(), limit }).limit), [12, 0, 50000, 50000, 50000, 50000])
})

test('lo que borra, quita, abandona o cierra confirma siempre, también un tipo desconocido', () => {
  const one = (kind, item) => why({ kind, items: [{ key: 'a', include: true, id: 'x', name: 'X', ...item }] }, { limit: 1e8 })
  for (const [kind, item] of [['delete', {}], ['delete_fixed', { amount: 1 }], ['invest', { type: 'remove' }], ['goalset', { type: 'remove' }], ['goalset', { type: 'abandon' }], ['investment', { type: 'close', proceeds: 1 }], ['stats', { type: 'close' }], ['otra', {}], ['sub', { type: 'delete', block: 'wants' }]]) assert.equal(one(kind, item), 'danger', kind)
  assert.equal(one('goalset', { type: 'complete' }), '')
  assert.equal(one('sub', { type: 'pause', amount: 9e7, base: 9e7, block: 'wants' }), '')
})

test('otra moneda: cuenta lo convertido y, sin tipo de cambio, confirma', () => {
  const inv = (base) => ({ kind: 'invest', items: [{ key: 'a', type: 'create', name: 'BTC', amount: 20000, currency: 'USD', base }] })
  assert.equal(amountOf(inv(75000)), 75000)
  assert.equal(why(inv(75000)), 'amount')
  assert.equal(why(inv(40000)), '')
  assert.equal(why(inv(0)), 'rate')
})

test('algo que no escribió el usuario: foto, voz, web o pegado, en este mensaje o en lo que el modelo aún ve', () => {
  const user = (x = {}) => ({ role: 'user', text: 'hola', ...x })
  for (const x of [{ web: true }, { attach: 'audio' }, { attach: 'image' }, { pasted: true }]) {
    assert.equal(trustedTurn([], user(x)), false)
    assert.equal(trustedTurn([user(x), { role: 'assistant', text: 'ok' }], user()), false)
  }
  assert.equal(trustedTurn([user(), { role: 'assistant', text: 'ok' }], user()), true)
  assert.equal(trustedTurn([{ role: 'proposal', toolUseId: 'foto', items: [] }], user()), false)
  const talk = Array.from({ length: 22 }, (_, i) => (i % 2 ? { role: 'assistant', text: 'a' } : user()))
  assert.equal(trustedTurn([user({ web: true }), { role: 'assistant', text: 'x', web: true }, ...talk], user()), true, 'ya no se envía')
  assert.equal(trustedTurn([user({ attach: 'image' }), { role: 'assistant', text: 'a' }, ...talk.slice(0, 19).map(() => ({ role: 'assistant', text: 'b' }))], user()), false, 'el corte no separa una respuesta de su foto')
  assert.equal(why(spend(100), { trusted: false }), 'source')
  assert.equal(decide([{ toolUseId: 't', proposal: spend(100) }])[0].why, 'source', 'por defecto, no es de fiar')
})

test('dudas y repetidos: confirma; la misma llamada dos veces no se repite', () => {
  for (const x of [{ block: '' }, { warning: 'ojo' }, { suggested: 's' }, { assumed: true }, { include: false }]) assert.equal(why(spend(100, x)), 'doubt')
  assert.equal(why(spend(100), { doubtful: () => true }), 'doubt')
  const meter = newMeter()
  const call = [{ toolUseId: 't', proposal: spend(100) }]
  const opts = { trusted: true, limit: DEFAULT_LIMIT, meter }
  assert.equal(decide(call, opts)[0].direct, true)
  assert.deepEqual(decide(call, opts)[0], { direct: false, repeated: true, why: '' })
  assert.equal(decide([{ toolUseId: 'otro', proposal: spend(100) }], opts)[0].why, 'doubt')
})

// ---------- El chat, con guardado de verdad ----------

function app({ finance = {}, goals, investments, habits = [], settings = {}, messages = [] } = {}) {
  const put = (k, v) => data.set(k, JSON.stringify(v))
  put(FINANCE_KEY, validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, ...finance }))
  put(HABITS_KEY, validateData({ habits, completions: {} }))
  if (goals) put(GOALS_KEY, goals)
  if (investments) put(INVESTMENTS_KEY, investments)
  const get = (k) => JSON.parse(data.get(k))
  const fin = {
    get finance() { return get(FINANCE_KEY) },
    edit: (fn) => put(FINANCE_KEY, fn(get(FINANCE_KEY))),
    saveLinked: (list, x) => { fin.edit((s) => ({ ...s, [list]: [...s[list].filter((y) => y.id !== x.id), { createdAt: 1, ...x }] })); return { ok: true } },
    removeLinked: (list, id) => { fin.edit((s) => ({ ...s, [list]: s[list].filter((y) => y.id !== id) })); return { ok: true } },
  }
  const inv = createInvestmentActions({ fin: () => fin, read: () => readSection(INVESTMENTS_KEY, validateInvestments).value, update: (fn) => updateSection(INVESTMENTS_KEY, validateInvestments, fn) })
  const goal = (fn) => updateSection(GOALS_KEY, validateGoals, fn)
  let n = 0
  const state = { messages, busy: false }
  const ref = (current) => ({ current })
  const store = {
    isDone: () => false, get habits() { return get(HABITS_KEY).habits }, get finance() { return fin.finance },
    saveHabits: (list) => put(HABITS_KEY, applySave(get(HABITS_KEY), list, today)),
    saveExpense: (x) => { fin.edit((s) => saveTagged(s, x, null, (st, it) => ({ ...st, expenses: [...st.expenses, { ...it, id: `e${++n}`, createdAt: Date.now() }] }))); return { ok: true } },
    saveFixedExpense: (r) => {
      fin.edit((s) => {
        const prev = s.fixedExpenses.find((x) => x.id === r.id)
        const { fx, ...rest } = r
        const item = fx ? { ...rest, fx, amount: convert(fx.amount, fx.rate) } : rest
        return saveTagged(s, item, prev, (st, it) => (prev ? { ...st, fixedExpenses: st.fixedExpenses.map((x) => (x.id === it.id ? editRule(x, it, today) : x)) } : { ...st, fixedExpenses: [...st.fixedExpenses, { ...it, id: `r${++n}`, lastProcessed: '', createdAt: Date.now() }] }))
      })
      return { ok: true }
    },
    setFixedExpenseActive: (id, active) => fin.edit((s) => ({ ...s, fixedExpenses: s.fixedExpenses.map((x) => (x.id === id ? editRule(x, { active }, today) : x)) })),
    investments: { get investments() { return readSection(INVESTMENTS_KEY, validateInvestments).value }, ...inv },
    goals: { get goals() { return readSection(GOALS_KEY, validateGoals).value }, complete: (id) => goal((s) => settleGoal(s, id, 'done', today)), abandon: (id) => goal((s) => settleGoal(s, id, 'dropped', today)), edit: (id, next, finance) => goal((s) => editGoal(s, id, next, { finance, today })) },
    stats: { current: () => ({}), metrics: { period: { month: today.slice(0, 7) }, due: null } },
  }
  const messagesRef = { get current() { return state.messages } }
  const setMessages = (fn) => { state.messages = fn(state.messages) }
  const turns = createTurns({
    storeRef: ref(store), settingsRef: ref({ ...defaultSettings(), provider: 'local', ...settings }), messagesRef, controllerRef: ref(null), loopRef: ref(null), resolvedRef: ref(new Set()), dialogRef: ref({ state: null }), liveRef: ref(null),
    setMessages, setBusy: (b) => { state.busy = b }, push: (...m) => setMessages((l) => [...l, ...m]), patchMsg: (id, p) => setMessages((l) => l.map((m) => (m.id === id ? { ...m, ...p } : m))),
  })
  const say = async (text, opts) => {
    const r = turns.send(text, opts)
    assert.ok(r.ok, r.error)
    for (let i = 0; i < 400 && (i < 2 || state.busy); i++) await new Promise((r) => setTimeout(r, 5))
    return state.messages.findLast((m) => m.role === 'proposal')
  }
  const cancel = async (id) => { turns.resolveProposal(id, false); for (let i = 0; i < 400 && (i < 2 || state.busy); i++) await new Promise((r) => setTimeout(r, 5)) }
  return { state, turns, say, cancel, store, get }
}

test('un gasto pequeño se registra al momento, se ve en el chat y «Deshacer» lo deja todo como estaba', async () => {
  const a = app()
  const before = snapshot()
  const card = await a.say('gasté 20 en taxi')
  assert.deepEqual([card.status, card.direct], ['confirmed', true])
  assert.match(card.resultText, /20/)
  assert.equal(a.store.finance.expenses.length, 1)
  const said = a.state.messages.filter((m) => m.role === 'assistant').map((m) => m.text).join('\n')
  assert.match(said, /Listo/)
  assert.doesNotMatch(said, /tarjeta|onfirma/)
  assert.ok(a.turns.undoable(card.id))
  assert.ok(a.turns.undo(card.id).ok)
  assert.deepEqual(snapshot(), before)
  assert.equal(a.state.messages.find((m) => m.id === card.id).status, 'undone')
  assert.equal(a.turns.undo(card.id).ok, false, 'una sola vez')
  assert.deepEqual(snapshot(), before)
})

test('desde el monto alto, con texto pegado o con todo por confirmar, la tarjeta espera y no se guarda nada', async () => {
  for (const [text, opts, settings, reason] of [['gasté 500 en taxi', {}, {}, 'amount'], ['gasté 20 en taxi', { pasted: true }, {}, 'source'], ['gasté 20 en taxi', { attach: 'audio' }, {}, 'source'], ['gasté 20 en taxi', {}, { limit: 0 }, 'all']]) {
    const a = app({ settings })
    const card = await a.say(text, opts)
    assert.deepEqual([card.status, card.why, a.store.finance.expenses.length], ['pending', reason, 0])
    assert.ok(a.turns.resolveProposal(card.id, true, card.items).ok)
    assert.equal(a.store.finance.expenses.length, 1)
    assert.equal(a.turns.resolveProposal(card.id, true, card.items).ok, false, 'no dos veces')
    assert.equal(a.store.finance.expenses.length, 1)
  }
})

const RULE = { id: 'net', name: 'Netflix', amount: 4500, day: 10, block: 'wants', tag: '', active: true, startDate: today, sub: { cycle: 'monthly' }, lastProcessed: '', createdAt: 1 }
test('suscripciones: registrar, pausar y deshacer; quitarla pide confirmar; con dos parecidas, pregunta', async () => {
  const a = app({ finance: { fixedExpenses: [RULE] } })
  const start = a.store.finance
  let card = await a.say('pausa Netflix')
  assert.deepEqual([card.kind, card.direct, a.store.finance.fixedExpenses[0].active], ['sub', true, false])
  assert.ok(a.turns.undo(card.id).ok)
  assert.deepEqual(a.store.finance, start)
  card = await a.say('registra la suscripción a Spotify de 20 el día 5')
  assert.deepEqual([card.direct, a.store.finance.fixedExpenses.length, a.store.finance.fixedExpenses[1].day, a.store.finance.fixedExpenses[1].amount], [true, 2, 5, 2000])
  card = await a.say('elimina la suscripción a Netflix')
  assert.deepEqual([card.kind, card.status, a.store.finance.fixedExpenses.length], ['delete_fixed', 'pending', 2])

  const b = app({ finance: { fixedExpenses: [RULE, { ...RULE, id: 'net2', name: 'Netflix familiar' }] } })
  assert.equal(await b.say('pausa Netflix'), undefined)
  assert.match(b.state.messages.at(-1).text, /¿Cuál\?\n1\. Netflix\n2\. Netflix familiar/)
  assert.ok(b.store.finance.fixedExpenses.every((r) => r.active))
  card = await b.say('2')
  assert.deepEqual([card.direct, card.items[0].id, b.store.finance.fixedExpenses.map((r) => r.active)], [true, 'net2', [true, false]])
})

test('inversiones: crear directo, eliminar con confirmación; con id fijo no se duplica', async () => {
  const a = app()
  const before = snapshot()
  let card = await a.say('crea una inversión de 300 en Bitcoin')
  const [inv] = a.store.investments.investments.items
  assert.deepEqual([card.direct, inv.name, inv.assetType, inv.costBasis, inv.id], [true, 'Bitcoin', 'crypto', 30000, card.id])
  card = await a.say('elimina la inversión Bitcoin')
  assert.deepEqual([card.status, card.why, a.store.investments.investments.items.length], ['pending', 'danger', 1])
  await a.cancel(card.id)
  assert.deepEqual(a.turns.undo(inv.id), { ok: true })
  assert.deepEqual(a.store.investments.investments.items, [])
  assert.deepEqual(a.store.finance, before[FINANCE_KEY])
})

test('metas: cumplir es directo; abandonar confirma', async () => {
  const goals = createGoal(validateGoals(null), { title: 'Curso de inglés', type: 'habits', targetDate: '2030-12-01', habitIds: ['h'] }, { today, habits: [{ id: 'h', name: 'Inglés', freq: { type: 'daily' } }] })
  const a = app({ goals })
  let card = await a.say('abandona la meta Curso de inglés')
  assert.deepEqual([card.status, a.store.goals.goals.items[0].state], ['pending', 'open'])
  await a.cancel(card.id)
  card = await a.say('cumplí la meta Curso de inglés')
  assert.deepEqual([card.direct, a.store.goals.goals.items[0].state], [true, 'done'])
  const stamp = a.store.goals.goals.items[0].at
  assert.ok(a.turns.undo(card.id).ok)
  const g = a.store.goals.goals.items[0]
  assert.equal(g.state, 'open')
  assert.ok(g.at > stamp, 'marca nueva: al sincronizar no vuelve lo deshecho')
})

const year = Number(today.slice(0, 4)) + 1
const saver = (title, amount = 30000, day = today) => (s) => createGoal(s, { title, type: 'saving', amount, targetDate: `${year}-12-01` }, { today: day })
const goalsOf = (...list) => list.reduce((s, fn) => fn(s), validateGoals(null))
test('corregir una meta el día en que se creó: monto, título y fecha límite, con la misma política y Deshacer', async () => {
  const a = app({ goals: goalsOf(saver('Viaje')) })
  const before = a.store.goals.goals.items[0]
  const same = () => { const [g] = a.store.goals.goals.items; assert.deepEqual({ ...g, at: 0 }, { ...before, at: 0 }) }
  let card = await a.say('cambia la meta Viaje a 400')
  assert.deepEqual([card.kind, card.direct, a.store.goals.goals.items[0].saving.amount, a.store.goals.goals.items[0].id], ['goalset', true, 40000, before.id])
  assert.ok(a.turns.undo(card.id).ok)
  same()
  card = await a.say('cambia la meta Viaje que se llame Viaje a Cusco')
  assert.deepEqual([card.direct, a.store.goals.goals.items[0].title], [true, 'Viaje a Cusco'])
  assert.ok(a.turns.undo(card.id).ok)
  card = await a.say(`cambia la fecha de la meta Viaje al 30 de junio de ${year}`)
  assert.deepEqual([card.direct, a.store.goals.goals.items.map((g) => g.targetDate)], [true, [`${year}-06-30`]])
  assert.ok(a.turns.undo(card.id).ok)
  same()
  for (const [text, opts, why] of [['cambia la meta Viaje a 500', {}, 'amount'], ['cambia la meta Viaje a 400', { pasted: true }, 'source']]) {
    card = await a.say(text, opts)
    assert.deepEqual([card.status, card.why], ['pending', why])
    same()
    await a.cancel(card.id)
  }
})

test('corregir una meta: nunca al pasado, con varias pregunta y desde el día siguiente queda fija', async () => {
  const a = app({ goals: goalsOf(saver('Viaje norte'), saver('Viaje sur')) })
  const start = JSON.stringify(a.store.goals.goals)
  assert.equal(await a.say('cambia la meta Viaje a 400'), undefined)
  assert.match(a.state.messages.at(-1).text, /¿Cuál\?/)
  assert.equal(JSON.stringify(a.store.goals.goals), start)
  const card = await a.say('2')
  assert.deepEqual([card.direct, a.store.goals.goals.items.find((g) => g.id === card.items[0].id).saving.amount], [true, 40000])

  const fin = validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true })
  const one = goalsOf(saver('Viaje'))
  const { id } = one.items[0]
  const env = { finance: fin, today }
  for (const targetDate of ['2020-01-01', today]) assert.throws(() => editGoal(one, id, { targetDate }, env), /desde mañana/)
  for (const next of [{ title: 'Otro' }, { amount: 100 }, { amount: 90000 }, { targetDate: `${year}-12-31` }]) assert.throws(() => editGoal(one, id, next, { ...env, today: `${year}-01-02` }), /solo se corrige el día/)
  assert.throws(() => editGoal(one, id, { targetDate: `${year}-12-31` }, { ...env, finance: { ...fin, expenses: [{ goalId: id, block: 'savings', amount: 1, date: today }] } }), /ahorros vinculados/)
  assert.throws(() => editGoal(one, id, { amount: 90000 }, { ...env, finance: { ...fin, expenses: [{ goalId: id, block: 'savings', amount: 30000, date: today }] } }), /cerrada/)

  // Una meta de ayer: Local lo explica y no toca nada.
  const ayer = toKey(new Date(Date.now() - 864e5))
  const b = app({ goals: goalsOf(saver('Viaje', 30000, ayer)) })
  assert.equal(await b.say('cambia la meta Viaje a 100'), undefined)
  assert.match(b.state.messages.at(-1).text, /solo se corrige el día en que se creó/)
  assert.equal(b.store.goals.goals.items[0].saving.amount, 30000)
})

test('corregir una meta: ni monto ni fecha que el usuario no dijo', () => {
  const [g] = goalsOf(saver('Viaje')).items
  const fin = validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true })
  const change = (text, input) => createToolRunner({ getToday: () => today, getHabits: () => [], getFinance: () => fin, getGoals: () => ({ items: [g] }), getTurnText: () => text, getUserText: () => text })('propose_goal_change', { action: 'edit', target: g.id, ...input })
  assert.equal(change('cambia la meta Viaje a 400', { amount: 400 }).type, 'proposal')
  assert.match(change('cambia la meta Viaje', { amount: 400 }).content.error, /no dijo ese monto/)
  assert.match(change('cambia la meta Viaje', { deadline: `${year}-06-30` }).content.error, /no dijo esa fecha/)
  assert.match(change('cambia la meta Viaje a 400 dólares', { amount: 400 }).content.error, /no lo conviertas/)
})

test('agendar es directo; deshacer se niega si cambió después, y nunca toca otro día', async () => {
  const a = app()
  const before = snapshot()
  let card = await a.say('mañana dentista a las 10 de la mañana')
  assert.deepEqual([card.kind, card.direct, a.store.habits.length], ['events', true, 1])
  assert.ok(a.turns.undo(card.id).ok)
  assert.deepEqual(snapshot(), before)
  card = await a.say('mañana peluquería a las 9 de la mañana')
  const [h] = a.store.habits
  a.store.saveHabits([{ ...h, name: 'Otro nombre' }])
  const now = snapshot()
  assert.match(a.turns.undo(card.id).error, /cambió después/)
  assert.deepEqual(snapshot(), now)
  assert.match(undo(card.id, { today: '2099-01-01' }).error, /mismo día/)
  assert.ok(card.turn && JSON.parse(data.get(UNDO_KEY))[card.id])
})

test('deshacer un hábito quita su marca de hoy; si una meta ya depende de él, no', async () => {
  const a = app()
  const card = await a.say('crea el hábito leer todos los días')
  assert.equal(card.direct, true)
  const [h] = a.store.habits
  data.set(HABITS_KEY, JSON.stringify(applyToggle(a.get(HABITS_KEY), h.id, today, today)))
  data.set(GOALS_KEY, JSON.stringify(createGoal(validateGoals(null), { title: 'Leer más', type: 'habits', targetDate: '2030-12-01', habitIds: [h.id] }, { today, habits: a.store.habits })))
  assert.match(a.turns.undo(card.id).error, /depende/)
  data.delete(GOALS_KEY)
  assert.ok(a.turns.undo(card.id).ok)
  assert.deepEqual([a.store.habits, a.get(HABITS_KEY).completions], [[], {}])
})

test('la misma respuesta otra vez (reintento o recarga) no se ejecuta de nuevo', async () => {
  const a = app()
  const card = await a.say('gasté 20 en taxi')
  // Al recargar, la tarjeta ya está resuelta y no hay turno que siga.
  const saved = sanitizeDipas(JSON.parse(JSON.stringify({ settings: defaultSettings(), messages: a.state.messages })))
  const back = saved.messages.find((m) => m.id === card.id)
  assert.deepEqual([back.status, back.direct, back.turn], ['confirmed', true, card.turn])
  a.turns.resolveProposal(card.id, true, card.items)
  assert.equal(a.store.finance.expenses.length, 1)
  // Reintento del mismo mensaje: lo igual ya registrado vuelve a pedir permiso.
  const again = await a.say('gasté 20 en taxi')
  assert.deepEqual([again.status, again.why, a.store.finance.expenses.length], ['pending', 'doubt', 1])
})

// ---------- Las herramientas no se fían del modelo ----------

test('monto, día, moneda y elemento salen del usuario; lo ambiguo se pregunta y lo futuro se rechaza', () => {
  const fin = { currency: 'PEN', currencySet: true, extras: [], incomes: [], expenses: [{ id: 'x', amount: 1, date: today, createdAt: 1 }], tags: [], fixedIncomes: [], fixedExpenses: [RULE, { ...RULE, id: 'net2', name: 'Netflix familiar' }], period: 'monthly' }
  const call = (text, name, input, f = fin) => runner([], text, f)(name, input)
  const sub = (text, input) => call(text, 'propose_subscription', { action: 'create', name: 'Spotify', ...input })
  assert.equal(sub('registra spotify de 20 el día 5', { amount: 20, day: 5 }).type, 'proposal')
  assert.match(sub('registra spotify el día 5', { amount: 20, day: 5 }).content.error, /no dijo ese monto/)
  assert.match(sub('registra spotify de 20', { amount: 20, day: 5 }).content.error, /no dijo ese día/)
  assert.match(sub('registra spotify de 20 el día 5', { amount: 20, day: 5, currency: 'USD' }).content.error, /no dijo que fuera en USD/)
  assert.match(call('pausa netflix', 'propose_subscription', { action: 'pause', target: 'net' }).content.error, /pregunta cuál/)
  assert.match(call('pausa el gym', 'propose_subscription', { action: 'pause', target: 'net' }).content.error, /Hay varias/)
  assert.match(call('invertí 300 en oro', 'propose_investment', { action: 'create', name: 'Oro', asset_type: 'gold', amount: 300, date: '2099-01-01' }).content.error, /futura/)
  const usd = call('crea una inversión de 100 dólares en oro', 'propose_investment', { action: 'create', name: 'Oro', asset_type: 'gold', amount: 100 })
  assert.deepEqual([usd.proposal.items[0].currency, usd.proposal.items[0].base], ['USD', 0])
  const rated = call('crea una inversión de 100 dólares en oro', 'propose_investment', { action: 'create', name: 'Oro', asset_type: 'gold', amount: 100 }, { ...fin, rates: { USD: { rate: 375000000, at: 1 } } })
  assert.equal(rated.proposal.items[0].base, 37500)
  for (const t of ['propose_investment', 'propose_subscription', 'propose_goal_change']) assert.match(TOOL_DEFS.find((x) => x.name === t).description, /La app decide/)
})

test('tarjetas guardadas de los tipos nuevos: se validan al leerlas', () => {
  const read = (kind, item, more = {}) => sanitizeDipas({ settings: defaultSettings(), messages: [{ id: 'p', role: 'proposal', kind, status: 'undone', toolUseId: 't', items: [{ key: 'a', ...item }], ...more }] }).messages[0]
  assert.equal(read('goalset', { type: 'complete', id: 'g', name: 'X' }).status, 'undone')
  assert.equal(read('goalset', { type: 'borrar', id: 'g', name: 'X' }), undefined)
  assert.equal(read('sub', { type: 'create', name: 'X', amount: 100, day: 40 }), undefined)
  assert.equal(read('invest', { type: 'create', name: 'X', amount: 100, assetType: 'nft', date: today }), undefined)
  assert.equal(read('goalset', { type: 'complete', id: 'g', name: 'X' }, { why: 'porque sí', direct: 'x' }).why, undefined)
})
