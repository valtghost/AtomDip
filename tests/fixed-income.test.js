// Ingresos fijos desde Dipas: interpretar, preguntar, validar, efecto en el mes y confirmar.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedPreview } from '../src/lib/dipas/fixedIncome.js'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { RULES } from '../src/lib/dipas/prompt.js'
import { financeOps, TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { buildRequest } from '../src/lib/dipas/providers/gemini.js'
import { buildSystemPrompt } from '../src/lib/dipas/prompt.js'
import { cleanBody, MAX_BODY_BYTES } from '../proxy/rules.js'
import { editRule, processRecurring } from '../src/lib/recurrence.js'
import { chat, finance, habit, once, runner, TODAY } from './helpers.js'

const rule = (id, name, day, amount = 200000, extra = {}) => ({ id, name, amount, day, active: true, startDate: '2026-01-01', lastProcessed: TODAY, createdAt: 0, ...extra })
const paid = (ruleId, date) => ({ id: `m${date}`, ruleId, occurrence: date, date, amount: 200000, description: 'Sueldo' })
const fin = (fixedIncomes, incomes = []) => ({ ...finance, fixedIncomes, incomes })
const SUELDO = fin([rule('s', 'Sueldo', 5)], [paid('s', '2026-12-05')])
const say = (f, ...msgs) => { const c = chat([], [], f); return msgs.map((m) => c.say(m)).at(-1) }

test('cambiar el día de pago del sueldo (frase del usuario) y confirmarlo', () => {
  const r = say(SUELDO, 'cambia mi sueldo a los días 2 de cada mes')
  assert.deepEqual(r.call.input, { id: 's', day: 2 })
  const [item] = r.proposal.items
  assert.deepEqual([r.proposal.kind, item.type, item.prevDay, item.day, item.amount], ['finance', 'fixed', 5, 2, 200000])
  assert.equal(SUELDO.fixedIncomes[0].day, 5) // proponer no cambia nada
  const ops = financeOps(r.proposal, SUELDO, [], TODAY)
  assert.deepEqual(ops.rule, { id: 's', name: 'Sueldo', amount: 200000, day: 2 })
  // Guardar con la función de Finanzas: ni duplica diciembre ni registra nada hacia atrás.
  const saved = { ...SUELDO, fixedIncomes: SUELDO.fixedIncomes.map((x) => editRule(x, ops.rule, TODAY)) }
  assert.equal(processRecurring(saved, TODAY).incomes.length, 1)
  assert.deepEqual(processRecurring(saved, '2027-01-02').incomes.map((x) => x.date), ['2026-12-05', '2027-01-02'])
})

test('«el lunes me pagan mi sueldo, me van a empezar a pagar los 20»', () => {
  const msg = 'el lunes me pagan mi sueldo, me van a empezar a pagar los 20'
  const r = say(SUELDO, msg)
  assert.match(r.text, /lunes 28 de diciembre no es día 20/)
  assert.deepEqual(r.proposal.items.map((i) => [i.type, i.day || i.date, i.include]), [['fixed', 20, true], ['event', '2026-12-28', true]])
  // Solo el recordatorio marcado: el sueldo no cambia; y nunca se registra dinero que no ha llegado.
  r.proposal.items[0].include = false
  const ops = financeOps(r.proposal, SUELDO, [], TODAY)
  assert.deepEqual([ops.rule, ops.extra, ops.events[0].freq], [null, null, once('2026-12-28')])
  // Si el lunes ya es el día nuevo, un solo elemento.
  const same = say(SUELDO, 'el lunes me pagan mi sueldo, me van a empezar a pagar los 28')
  assert.equal(same.proposal.items.length, 1)
  assert.match(same.text, /primer abono/)
  // Sin ingreso fijo: pide el monto y lo crea.
  const c = chat([], [], fin([]))
  const q = c.say(msg)
  assert.equal(q.call, undefined)
  assert.match(q.text, /de cuánto es/)
  assert.deepEqual(c.say('2000').call.input, { name: 'Sueldo', day: 20, amount: 2000, payment_date: '2026-12-28' })
})

test('varios parecidos, sin coincidencia, fechas sueltas y casos no admitidos', () => {
  const two = fin([rule('s', 'Sueldo', 5), rule('u', 'Sueldo UPC', 10)])
  assert.match(say(two, 'cambia mi sueldo a los 15').text, /1\. Sueldo.*\n2\. Sueldo UPC/)
  assert.equal(say(two, 'cambia mi sueldo a los 15', 'el segundo').call.input.id, 'u')
  assert.equal(say(two, 'cambia mi sueldo UPC a los 15').call.input.id, 'u')
  assert.match(say(fin([rule('d', 'Depa 2B', 10)]), 'cambia mi sueldo a los 15').text, /Crear uno nuevo: Sueldo/)
  assert.deepEqual(say(SUELDO, 'cambia mi sueldo del 5 al 20').call.input, { id: 's', day: 20 })
  assert.deepEqual(say(SUELDO, 'cambia mi sueldo', '20').call.input, { id: 's', day: 20 })
  assert.deepEqual(say(SUELDO, 'cambia mi sueldo a 2500').call.input, { id: 's', amount: 2500 })
  assert.equal(say(SUELDO, 'el lunes me pagan mi sueldo').call.name, 'propose_events')
  assert.match(say(SUELDO, 'me pagan el sueldo el 28').text, /solo esta vez/)
  assert.equal(say(SUELDO, 'me pagan el sueldo el 28', 'siempre').call.input.day, 28)
  for (const [m, re] of [['cambia mi sueldo a los 32', /no existe/], ['me pagan mi sueldo los 5 y 20', /un solo día/], ['me pagan el sueldo los viernes', /por día del mes/], ['elimina mi sueldo', /desde Finanzas/], ['pausa mi sueldo', /en Finanzas/], ['cambia mi sueldo a los 5', /nada que cambiar/]]) {
    const r = say(SUELDO, m)
    assert.equal(r.call, undefined, m)
    assert.match(r.text, re)
  }
  // No se confunde con mover un evento ni con un cobro ya recibido.
  assert.equal(chat([habit('d', 'Dentista', once('2026-12-22'))], [], SUELDO).say('mueve el dentista al 28').call.name, 'propose_move')
  assert.match(say(SUELDO, 'me pagaron el sueldo').text, /ingreso extra/)
})

test('efecto en el mes: ya abonado, segundo abono, ninguno y pausado', () => {
  const p = (f, item) => fixedPreview(f, TODAY, { id: 's', name: 'Sueldo', amount: 200000, startDate: '', ...item })
  assert.equal(p(SUELDO, { day: 2 }).next, '2027-01-02')
  const second = p(SUELDO, { day: 28 })
  assert.deepEqual([second.second, second.next, second.nextMonth], [true, '2026-12-28', '2027-01-01'])
  assert.deepEqual([p(SUELDO, { day: 28, startDate: second.nextMonth }).second, p(SUELDO, { day: 28, startDate: second.nextMonth }).next], [false, '2027-01-28'])
  assert.match(p(fin([rule('s', 'Sueldo', 30)]), { day: 20 }).notes[0], /no habrá abono automático/)
  assert.match(p(fin([rule('s', 'Sueldo', 5, 200000, { active: false })]), { day: 20 }).notes[0], /pausado/)
  assert.match(p(fin([]), { id: '', day: 21 }).notes[0], /se registrará al confirmar/)
  assert.equal(p(fin([]), { day: 2 }), null)
})

test('validación con un modelo: ids, duplicados y fechas pasadas', () => {
  const run = runner([], '', SUELDO)
  const bad = (input, re) => { const r = run('propose_fixed_income', input); assert.equal(r.type, 'result'); assert.match(r.content.error, re) }
  bad({ id: 'inventado', day: 3 }, /No existe/)
  bad({ name: 'sueldo', amount: 10, day: 3 }, /Ya existe/)
  bad({ id: 's', day: 0 }, /1 al 31/)
  bad({ id: 's', day: 2.5 }, /1 al 31/)
  bad({ name: 'Bono', day: 3 }, /amount/)
  bad({ id: 's', day: 5 }, /nada que cambiar/)
  bad({ id: 's', day: 6, payment_date: '2026-12-01' }, /ya pasó/)
  bad({ id: 's', day: 6, payment_date: '2026-12-29', stated_weekday: 0 }, /martes/)
  assert.equal(run('get_finance_snapshot', {}).content.fixed_incomes[0].id, 's')
  const card = run('propose_fixed_income', { id: 's', day: 6 }).proposal
  assert.throws(() => financeOps(card, fin([]), [], TODAY), /ya no existe/)
})

test('la tarjeta sobrevive a recargar y el prompt ya no lo prohíbe; el proxy admite las herramientas', () => {
  const card = say(SUELDO, 'el lunes me pagan mi sueldo, me van a empezar a pagar los 20').proposal
  const load = (items) => sanitizeDipas(JSON.parse(JSON.stringify({ messages: [{ id: 'm', role: 'proposal', toolUseId: 't', status: 'pending', ts: 1, kind: 'finance', items }] }))).messages
  const [m] = load(card.items)
  assert.deepEqual(m.items, card.items)
  assert.match(summarizeProposal(m), /«Sueldo» día 5 → 20.*recordatorio Cobro de Sueldo/)
  assert.equal(load([{ ...card.items[0], day: 40 }, { ...card.items[1], type: 'otro' }]).length, 0)
  assert.doesNotMatch(RULES, /ingresos o gastos fijos ni categorías/)
  const { body } = buildRequest({ proxyUrl: 'https://p.example', model: 'm', system: buildSystemPrompt(), messages: [{ role: 'user', text: 'x' }], tools: TOOL_DEFS })
  assert.equal(cleanBody(body).tools[0].functionDeclarations.length, TOOL_DEFS.length)
  assert.ok(JSON.stringify(body).length < MAX_BODY_BYTES / 4)
})
