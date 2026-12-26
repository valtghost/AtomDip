// Dipas y Alimentación: solo propone, no inventa peso ni cantidades, respeta los límites y nada se guarda sin confirmar. Y la foto de comida.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addItems, defaultFood, setBase, validateFood } from '../src/lib/food.js'
import { foodCard, foodOps, foodToday } from '../src/lib/dipas/feeding.js'
import { TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { defaultSettings, sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { MEAL_TOOL, readMeal } from '../src/lib/dipas/media/meal.js'
import { estimateMeal } from '../src/lib/dipas/media/turns.js'
import { finish, route } from '../src/lib/dipas/local/router.js'
import { buildSystemPrompt } from '../src/lib/dipas/prompt.js'
import { cleanBody } from '../proxy/rules.js'
import { finance, runner, TODAY } from './helpers.js'

const FOOD = setBase(defaultFood(), { goal: 'keep', weight: 75, activity: 'light' }, TODAY, 1)
const call = (text, name, input, food = FOOD, before = '') => runner([], `${before}\n${text}`, finance, text, undefined, undefined, '', undefined, food)(name, input)
const eat = (over) => ({ items: [{ name: 'Arroz con pollo', amount: 'un plato', kcal: 650, protein: 40, carbs: 70, fat: 20, ...over }] })
const refused = (r, re) => { assert.equal(r.type, 'result'); assert.match(r.content.error, re) }

test('insumo: sale una tarjeta con las cifras y nada cambia hasta confirmarla', () => {
  const r = call('comí un plato de arroz con pollo', 'propose_food', eat())
  assert.deepEqual([r.type, r.proposal.kind, r.proposal.items[0].est, r.proposal.items[0].date], ['proposal', 'food', true, TODAY])
  assert.deepEqual(FOOD.days, {})
  const card = foodCard(r.proposal.items, 'food', FOOD, TODAY)
  assert.deepEqual([card.error, card.after.kcal, card.left.protein], ['', 650, 35])
  const saved = addItems(FOOD, TODAY, foodOps(r.proposal, FOOD, TODAY), TODAY)
  assert.deepEqual(saved.days[TODAY].items.map((i) => [i.name, i.kcal, i.est]), [['Arroz con pollo', 650, true]])
  // Lo corregido en la tarjeta es lo que se guarda, y vuelve a pasar por las reglas.
  assert.equal(foodOps({ ...r.proposal, items: [{ ...r.proposal.items[0], kcal: 500 }] }, FOOD, TODAY)[0].kcal, 500)
  assert.throws(() => foodOps({ ...r.proposal, items: [{ ...r.proposal.items[0], kcal: 99999 }] }, FOOD, TODAY), /calorías/)
  assert.throws(() => foodOps(r.proposal, FOOD, '2026-12-22'), /otro día/) // pasó la medianoche
})

test('no inventa: sin cantidad pregunta, solo lo que contó, sus cifras mandan y ayer no se toca', () => {
  refused(call('comí arroz con pollo', 'propose_food', eat({ amount: '200 g' })), /no dijo esa cantidad/)
  refused(call('comí arroz con pollo', 'propose_food', eat({ amount: '' })), /cuánto comió/)
  refused(call('comí un plato de lentejas', 'propose_food', eat()), /no dijo que comiera/)
  refused(call('comí arroz con pollo, 500 kcal', 'propose_food', eat()), /cifras que dijo el usuario|no dijo esa cantidad/)
  refused(call('comí un plato de arroz con pollo con 55 g de proteína', 'propose_food', eat()), /55/)
  refused(call('ayer comí un plato de arroz con pollo', 'propose_food', eat()), /solo lectura/)
  assert.equal(call('comí arroz con pollo, 650 kcal', 'propose_food', eat({ amount: '' })).proposal.items[0].est, false)
  assert.equal(call('un plato', 'propose_food', eat(), FOOD, 'comí arroz con pollo').type, 'proposal') // la cantidad puede venir después
})

test('peso y objetivo: solo lo que dijo, en kilos, con los mismos límites y con lo que cambia a la vista', () => {
  const r = call('mi peso ahora es 73,5 kg', 'propose_food_profile', { weight_kg: 73.5 })
  assert.equal(r.proposal.kind, 'foodbase')
  assert.deepEqual(foodOps(r.proposal, FOOD, TODAY), { weight: 73.5 })
  const c = foodCard(r.proposal.items, 'foodbase', FOOD, TODAY)
  assert.ok(c.after.kcal < c.before.kcal && !c.jump)
  assert.equal(foodCard([{ ...r.proposal.items[0], weight: 45 }], 'foodbase', FOOD, TODAY).jump, true)
  refused(call('actualiza mi peso', 'propose_food_profile', { weight_kg: 70 }), /pregúntaselo/)
  refused(call('peso 160 libras', 'propose_food_profile', { weight_kg: 72.6 }), /kilos/)
  refused(call('peso 20 kg', 'propose_food_profile', { weight_kg: 20 }), /entre 30 y 300/)
  refused(call('quiero comer mejor', 'propose_food_profile', { goal: 'cut' }), /no pidió ese objetivo/)
  refused(call('peso 73 kg', 'propose_food_profile', { weight_kg: 73 }, defaultFood()), /Aún no configuró/)
  const thin = setBase(FOOD, { weight: 50, height: 175 }, TODAY)
  refused(call('ponme en déficit', 'propose_food_profile', { goal: 'cut' }, thin), /no propongo un déficit/)
  const teen = setBase(FOOD, { age: 16 }, TODAY)
  refused(call('ponme en déficit', 'propose_food_profile', { goal: 'cut' }, teen), /menor de 18/)
  assert.throws(() => foodOps({ kind: 'foodbase', items: [{ type: 'base', goal: 'cut' }] }, thin, TODAY), /no propongo/) // también al confirmar
})

test('lectura: lo de hoy con lo que falta; sin datos o en solo registro, sin metas', () => {
  const eaten = addItems(FOOD, TODAY, [{ name: 'Pollo', kcal: 330, protein: 60 }], TODAY)
  const c = call('¿cuántas proteínas me faltan?', 'get_food_today', {}, eaten).content
  assert.deepEqual([c.faltan_proteinas_g, c.meta.proteinas_g, c.total.kcal], [15, 75, 330])
  assert.match(c.nota, /no consejo médico/)
  assert.ok(foodToday(defaultFood(), TODAY).sin_configurar)
  assert.ok(!('meta' in foodToday(setBase(FOOD, { plain: true }, TODAY), TODAY)))
})

test('confirmación obligatoria: ninguna herramienta escribe, y el hook solo guarda al aplicar una tarjeta', () => {
  const own = TOOL_DEFS.filter((t) => /food/.test(t.name))
  assert.deepEqual(own.map((t) => t.name), ['get_food_today', 'propose_food', 'propose_food_profile'])
  for (const t of own.slice(1)) assert.match(t.description, /NO guarda nada/)
  const hook = readFileSync(new URL('../src/lib/dipas/turns.js', import.meta.url), 'utf8')
  const at = [...hook.matchAll(/food\.(?:addItems|setBase|saveItem|removeItem)\(/g)].map((x) => x.index)
  assert.equal(at.length, 2)
  assert.ok(at.every((i) => i > hook.indexOf('const applyCard') && i < hook.indexOf('const resolveProposal') && i > hook.indexOf("msg.kind === 'foodbase'")))
  assert.match(buildSystemPrompt(new Date(2026, 11, 21)), /propose_food[\s\S]*No inventes su peso/)
})

test('tarjetas guardadas: se validan al leerlas, y el aviso de privacidad se pide otra vez', () => {
  const item = call('comí un plato de arroz con pollo', 'propose_food', eat()).proposal.items[0]
  const msg = (kind, items) => ({ id: 'p', role: 'proposal', ts: 1, kind, status: 'pending', toolUseId: 't', items })
  const read = (m) => sanitizeDipas({ settings: defaultSettings(), messages: [m] }).messages
  assert.equal(read(msg('food', [item]))[0].items[0].kcal, 650)
  assert.equal(read(msg('food', [{ ...item, kcal: 'mucho' }])).length, 0)
  const base = { key: 'a', type: 'base', prevWeight: 75, prevGoal: 'keep', weight: 73 }
  assert.equal(read(msg('foodbase', [base]))[0].items[0].weight, 73)
  assert.equal(read(msg('foodbase', [{ ...base, weight: 5 }])).length, 0)
  assert.match(summarizeProposal(msg('food', [item])), /registrar lo que comió: Arroz con pollo \(un plato\), 650 kcal/)
  assert.match(summarizeProposal(msg('foodbase', [base])), /peso 75 → 73 kg/)
  const old = sanitizeDipas({ settings: { ...defaultSettings(), notice: 5, proxyOk: true, imageOk: true }, messages: [] }).settings
  assert.deepEqual([old.proxyOk, old.foodOk], [false, false])
})

test('modo Local: registra con cifras, y sin ellas lo dice en vez de inventarlas', () => {
  const say = (text) => route(text, { today: TODAY, habits: [], dialog: { state: null }, tags: [], currency: 'PEN', recent: [] })
  const one = say('comí arroz con pollo, 650 kcal y 40 g de proteína').toolCalls[0]
  assert.deepEqual([one.name, one.input.items], ['propose_food', [{ name: 'Arroz con pollo', kcal: 650, protein: 40, carbs: 0, fat: 0 }]])
  assert.equal(call('comí arroz con pollo, 650 kcal y 40 g de proteína', one.name, one.input).type, 'proposal')
  assert.match(say('almorcé un plato de lentejas').text, /no puedo calcular calorías/)
  assert.match(say('ayer comí pizza, 900 kcal').text, /Solo se registra lo de hoy/)
  for (const t of ['peso 72,5 kg', 'actualiza mi peso a 72,5', 'Mi peso es 72.5 kg.']) assert.deepEqual(say(t).toolCalls[0].input, { weight_kg: 72.5 }, t)
  assert.match(say('peso 160 libras').text, /kilos/)
  assert.deepEqual(say('cambia mi objetivo a déficit').toolCalls[0].input, { goal: 'cut' })
  const ask = say('¿Cuántas proteínas me faltan hoy?')
  assert.equal(ask.toolCalls[0].name, 'get_food_today')
  // No se mete en lo que no es suyo.
  for (const t of ['gasté 20 en comida', 'mañana almuerzo con Ana a las 2pm', '¿qué tengo hoy?']) assert.ok(!/food/.test(say(t).toolCalls[0]?.name || ''), t)
  assert.equal(typeof finish, 'function')
})

const JPG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' })
function gemini(...calls) {
  const seen = []
  const parts = calls.map(([name, args]) => ({ functionCall: { name, args } }))
  return { seen, apiKey: 'k', model: 'gemini-3.5-flash-lite', fetchImpl: async (_u, init) => { seen.push(JSON.parse(init.body)); return Response.json({ candidates: [{ content: { parts }, finishReason: 'STOP' }] }) } }
}
const meal = (more) => ({ es_comida: true, que_es: 'un plato', tipo: 'plato', nombre: 'Lomo saltado', porcion: 'el plato entero', kcal: 720.4, proteinas: 38, carbohidratos: 75, grasas: 28, ...more })

test('foto: solo la imagen y la nota, una herramienta que no escribe, y el proxy ya desplegado la acepta', async () => {
  const g = gemini(['leer_comida', meal()])
  assert.deepEqual(await estimateMeal(g, JPG, 'medio plato'), { name: 'Lomo saltado', kcal: 720, protein: 38, carbs: 75, fat: 28, portion: 'el plato entero', label: false, doubt: false })
  const [body] = g.seen
  assert.deepEqual(body.tools[0].functionDeclarations.map((f) => f.name), [MEAL_TOOL.name])
  assert.equal(body.contents.length, 1)
  assert.match(JSON.stringify(body.contents), /medio plato/)
  assert.doesNotMatch(JSON.stringify(body), /"weight|75 kg|metas_activas/)
  assert.doesNotThrow(() => cleanBody(body)) // proxy/rules.js no cambia: no hay que volver a desplegarlo
  await assert.rejects(estimateMeal(gemini(['propose_food', eat()]), JPG))
})

test('foto: lo que no es comida se rechaza y lo que no es creíble queda vacío, nunca en cero', () => {
  for (const bad of [null, {}, meal({ es_comida: false, que_es: 'un gato' }), meal({ es_comida: 'true' })]) assert.equal(readMeal(bad).ok, false)
  assert.match(readMeal(meal({ es_comida: false, que_es: 'un gato' })).error, /Veo un gato/)
  assert.equal(readMeal(meal({ kcal: undefined, proteinas: undefined, carbohidratos: undefined, grasas: undefined })).ok, false)
  const v = readMeal(meal({ kcal: 99999, proteinas: -3, carbohidratos: '75' })).value
  assert.deepEqual([v.kcal, v.protein, v.carbs, v.fat], [null, null, null, 28])
  assert.equal(validateFood({ days: {} }).base, null)
})
