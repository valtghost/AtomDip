// Dipas e Inversiones: qué entiende en modo Local, qué propone y qué se le impide a un modelo. Nada se guarda sin confirmar.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chat, finance, runner, TODAY } from './helpers.js'
import { closeInvestment, createInvestment, defaultInvestments } from '../src/lib/investments.js'
import { closeCardPreview, closeOps, MAX_ACTIVE, returnPreview } from '../src/lib/dipas/investing.js'
import { parseInvest } from '../src/lib/dipas/local/invest.js'
import { incomeOps } from '../src/lib/dipas/tools.js'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'

const add = (state, id, name, over = {}) => createInvestment(state, { name, assetType: 'custom', buyDate: '2026-11-01', costBasis: 10000, ...over }, { finance, today: TODAY, now: 1, id })
const one = add(defaultInvestments(), 'oro', 'Oro')
const two = add(one, 'taller', 'Taller de café')
const say = (text, inv = one, fin = finance) => chat([], [], fin, inv).say(text)
const flat = (s) => s.replace(/\u00a0/g, ' ')

test('«mi inversión Oro me generó 20»: tarjeta de ingreso extra vinculado', () => {
  for (const t of ["mi inversión 'Oro' me generó 20", 'mi inversión Oro me generó 20', 'la inversión en oro me devolvió 20 soles', 'recibí 20 de mi inversión Oro']) {
    const r = say(t)
    assert.equal(r.call?.name, 'propose_investment_return', t)
    const i = r.proposal.items[0]
    assert.deepEqual([r.proposal.kind, i.amount, i.investmentId, i.investment, i.date], ['income', 2000, 'oro', 'Oro', TODAY], t)
  }
  assert.equal(say('mi inversión Oro me generó 20 ayer').proposal.items[0].date, '2026-12-20')
})

test('confirmar: el ingreso lleva el vínculo, y si la inversión ya no está activa no se guarda', () => {
  const { proposal } = say('mi inversión Oro me generó 20')
  const { extra, summary } = incomeOps(proposal, finance, TODAY, one)
  assert.deepEqual([extra.investmentId, extra.amount], ['oro', 2000])
  assert.equal(summary.registrado.inversion, 'Oro')
  assert.match(flat(returnPreview(proposal.items[0], one, finance, TODAY).text), /Te faltan S\/ 80\.00/)
  const closed = closeInvestment(one, 'oro', { date: TODAY, proceeds: 0 }, { finance, today: TODAY, now: 5 })
  assert.throws(() => incomeOps(proposal, finance, TODAY, closed), /terminada/)
  assert.throws(() => incomeOps(proposal, finance, TODAY, defaultInvestments()), /ya no existe/)
})

test('varias o sin monto: pregunta y continúa con la respuesta', () => {
  const c = chat([], [], finance, two)
  assert.match(c.say('mi inversión me generó 20').text, /¿De qué inversión/)
  const { input } = c.say('la del taller').call
  assert.deepEqual([input.id, input.amount], ['taller', 20])
  const d = chat([], [], finance, one)
  assert.match(d.say('mi inversión Oro me dio un retorno').text, /Cuánto te devolvió/)
  assert.equal(d.say('35').proposal.items[0].amount, 3500)
})

test('terminar: pide lo cobrado, muestra el resultado y revalida al confirmar', () => {
  const c = chat([], [], finance, one)
  assert.match(c.say('termina mi inversión Oro').text, /Cuánto recibiste/)
  const { proposal } = c.say('150')
  assert.deepEqual([proposal.kind, proposal.items[0].id, proposal.items[0].proceeds], ['investment', 'oro', 15000])
  assert.equal(flat(closeCardPreview(proposal.items[0], one, finance).text), 'Profit: ganaste S/ 50.00')
  assert.deepEqual(closeOps(proposal, one, finance, TODAY), { id: 'oro', date: TODAY, proceeds: 15000 })
  assert.throws(() => closeOps(proposal, defaultInvestments(), finance, TODAY))
  assert.equal(say('cierra mi inversión Oro, la vendí por 90').proposal.items[0].proceeds, 9000)
  const z = chat([], [], finance, one)
  z.say('termina mi inversión Oro')
  assert.equal(z.say('nada').proposal.items[0].proceeds, 0)
})

test('consultar: cifras calculadas; sin precio no opina', () => {
  const r = say('¿cómo va mi inversión Oro?')
  assert.equal(r.call.name, 'get_investments')
  const report = runner([], '', { ...finance, extras: [{ id: 'a', amount: 2000, date: '2026-12-01', description: 'x', investmentId: 'oro' }] }, '', one)('get_investments', {}).content
  assert.match(flat(report.activas[0].recuperacion), /Te faltan S\/ 80\.00/)
  assert.deepEqual([report.activas[0].valor_actual, report.activas[0].resultado_estimado, report.activas[0].precio], [null, null, 'Sin precio'])
  let many = defaultInvestments()
  for (let i = 0; i < 40; i++) many = add(many, `n${i}`, `Inversión ${i}`)
  assert.equal(runner([], '', finance, '', many)('get_investments', {}).content.activas.length, MAX_ACTIVE)
})

test('lo que no es una inversión sigue su camino', () => {
  for (const t of ['gasté 50 en inversión', '¿cuánto me queda en ahorro e inversión?', '¿me alcanza para una inversión de 200?', 'gané 20 vendiendo pulseras', 'agenda reunión de inversión mañana']) {
    assert.ok(!/invest/.test(chat([], [], finance, one).say(t).call?.name || ''), t)
  }
  assert.equal(parseInvest('cierra el mes', new Date(2026, 11, 21), one.items), null)
  assert.ok(!/invest/.test(chat([], [], finance).say('mi inversión me generó 20').call?.name || ''))
})

test('a un modelo se le impide inventar el monto, elegir la inversión o duplicar el ingreso', () => {
  const run = (text, name, input, inv = one) => runner([], text, finance, text, inv)(name, input)
  assert.equal(run('mi inversión Oro me generó 20', 'propose_investment_return', { id: 'oro', amount: 20 }).type, 'proposal')
  for (const [text, name, input, inv, re] of [
    ['mi inversión Oro me generó algo', 'propose_investment_return', { id: 'oro', amount: 20 }, one, /no dijo ese monto/],
    ['mi inversión me generó 20', 'propose_investment_return', { id: 'oro', amount: 20 }, two, /pregunta cuál/],
    ['mi inversión Oro me generó 20', 'propose_extra_income', { amount: 20, description: 'Oro' }, one, /propose_investment_return/],
    ['mi inversión Oro me generó 20', 'propose_investment_return', { id: 'zzz', amount: 20 }, one, /ningun/],
    ['cierra mi inversión Oro', 'propose_close_investment', { id: 'oro', sale_amount: 0 }, one, /no cobró nada/],
    ['cierra mi inversión Oro', 'propose_close_investment', { id: 'oro' }, one, /sale_amount/],
  ]) {
    const r = run(text, name, input, inv)
    assert.equal(r.type, 'result', text)
    assert.match(r.content.error, re)
  }
})

test('historial: las tarjetas guardadas conservan el vínculo y las dañadas se descartan', () => {
  const card = (kind, item) => ({ id: 'p', role: 'proposal', ts: 1, status: 'pending', kind, items: [{ key: 'k', include: true, ...item }] })
  const close = { type: 'close', id: 'oro', name: 'Oro', proceeds: 0, date: TODAY, currency: 'PEN' }
  const back = (m) => sanitizeDipas({ messages: [m] }).messages[0]?.items?.[0]
  assert.equal(back(card('investment', close)).proceeds, 0)
  assert.equal(back(card('investment', { ...close, proceeds: -1 })), undefined)
  const inc = { amount: 2000, description: 'x', date: TODAY, currency: 'PEN' }
  assert.equal(back(card('income', { ...inc, investmentId: 'oro', investment: 'Oro' })).investmentId, 'oro')
  assert.equal(back(card('income', { ...inc, investmentId: '<x>' })).investmentId, undefined)
  assert.match(summarizeProposal(card('investment', close)), /Oro/)
})

test('varias: responder con el número de la lista que mostró Local elige esa, también si después falta el monto', () => {
  const pick = (...texts) => { const c = chat([], [], finance, two); let r; for (const t of texts) r = c.say(t); return r.proposal?.items[0] }
  assert.deepEqual(['1', '2', 'la 2', 'la segunda'].map((t) => pick('mi inversión me generó 20', t)?.investmentId), ['oro', 'taller', 'taller', 'taller'])
  const later = pick('mi inversión me dio un retorno', '2', '35')
  assert.deepEqual([later?.investmentId, later?.amount], ['taller', 3500])
  const sold = pick('termina mi inversión', '2', '150')
  assert.deepEqual([sold?.id, sold?.proceeds], ['taller', 15000])
})

test('varias: un número suelto no autoriza a un modelo, ni sirve la elección para otra inversión', () => {
  const said = 'mi inversión me generó 20\n2'
  const run = (id, picked) => runner([], said, finance, '2', two, undefined, picked)('propose_investment_return', { id, amount: 20 })
  for (const id of ['oro', 'taller']) assert.match(run(id).content.error, /varias inversiones/)
  assert.equal(run('taller', 'taller').type, 'proposal')
  assert.match(run('oro', 'taller').content.error, /varias inversiones/)
})
