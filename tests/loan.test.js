// Préstamos: detectar, preguntar qué hacer y proponer solo lo elegido (Local y modelos).
import test from 'node:test'
import assert from 'node:assert/strict'
import { runToolLoop } from '../src/lib/dipas/client.js'
import { loanChoice, parseLoan } from '../src/lib/dipas/local/loan.js'
import { financeOps, incomeOps } from '../src/lib/dipas/tools.js'
import { fromKey } from '../src/lib/dates.js'
import { chat, finance, runner, TODAY } from './helpers.js'

const today = fromKey(TODAY)
const MSG = 'me han prestado 135 y los tengo que devolver el 22 de enero'

test('detecta un préstamo de 135 con devolución el 22 de enero', () => {
  const l = parseLoan(MSG, today)
  assert.deepEqual([l.dir, l.amount, l.due, l.received, l.choice], ['in', 13500, '2027-01-22', TODAY, null])
  const r = chat().say(MSG)
  assert.equal(r.call, undefined) // pregunta: no propone nada
  assert.match(r.text, /S\/\s135\.00[\s\S]*1\. Agregar[\s\S]*2\. Agendar.*22 de enero/)
  const p = (t) => { const x = parseLoan(t, today); return x && [x.dir, x.amount, x.due, x.lender] }
  assert.deepEqual(p('mi hermano me prestó 200 soles hasta fin de mes'), ['in', 20000, '2026-12-31', 'mi hermano'])
  assert.deepEqual(p('el 5 de enero tengo que devolver 80 que me prestaron'), ['in', 8000, '2027-01-05', ''])
  assert.deepEqual(p('le presté 100 a Juan, me paga el viernes'), ['out', 10000, '2026-12-25', 'Juan'])
  assert.equal(parseLoan('ayer me prestaron 50', today).received, '2026-12-20')
  assert.equal(parseLoan('me prestaron 100 y devuelvo 120 el 5 de enero', today).repay, 12000)
  for (const t of ['me prestaron un libro, lo devuelvo el viernes', 'me prestaron 2 libros', 'gané 150 extra', '¿cuánto me prestaron?']) assert.equal(p(t), null, t)
})

test('«solo agenda la deuda»: solo el recordatorio, sin dinero', () => {
  const c = chat()
  c.say(MSG)
  const { proposal } = c.say('solo agenda la deuda')
  assert.equal(proposal.kind, 'events')
  assert.deepEqual(proposal.items.map((i) => [i.title, i.date, i.note.replace(/\s/g, ' ')]), [['Devolver préstamo', '2027-01-22', 'S/ 135.00']])
})

test('«solo agrega el dinero» y «ambas»', () => {
  const one = chat()
  one.say(MSG)
  const money = one.say('solo agrega el dinero').proposal
  assert.equal(money.kind, 'income')
  assert.deepEqual(incomeOps(money, finance, TODAY).extra, { amount: 13500, date: TODAY, description: 'Préstamo' })
  const two = chat()
  two.say(MSG)
  const { proposal } = two.say('ambas')
  assert.deepEqual(proposal.items.map((i) => i.type), ['extra', 'event'])
  const all = financeOps(proposal, finance, [], TODAY)
  assert.deepEqual([all.extra.amount, all.events.length], [13500, 1])
  proposal.items[0].include = false
  const only = financeOps(proposal, finance, [], TODAY)
  assert.deepEqual([only.extra, only.events.length], [null, 1])
})

test('otras formas de elegir', () => {
  const pick = (t) => { const r = loanChoice(t, today); return r && `${r.money ? 'M' : ''}${r.reminder ? 'R' : ''}` }
  for (const [t, want] of [
    ['solo la deuda', 'R'], ['la 2', 'R'], ['la segunda', 'R'], ['nomás el recordatorio', 'R'], ['las dos', 'MR'], ['1 y 2', 'MR'], ['el dinero', 'M'], ['1', 'M'],
    ['no agregues el dinero, solo la deuda', 'R'], ['todo menos la deuda', 'M'], ['agrega el dinero y agéndalo', 'MR'], ['agrégalo al calendario', 'R'],
    ['agenda dentista mañana', null], ['¿cuánto dinero tengo?', null], ['sí', null],
  ]) assert.equal(pick(t), want, t)
  assert.equal(loanChoice('agenda la deuda para el 25', today).due, '2026-12-25')
})

test('pide lo que falta, cancela, caduca y no estorba a otra petición', () => {
  const c = chat()
  assert.match(c.say('me prestaron plata').text, /De cuánto/)
  c.say('135')
  assert.match(c.say('la 2').text, /Qué día/)
  assert.equal(c.say('el 22 de enero').call.input.due_date, '2027-01-22')
  const no = chat()
  no.say(MSG)
  assert.match(no.say('olvídalo').text, /no registro ni agendo nada/)
  const other = chat()
  other.say(MSG)
  assert.equal(other.say('mañana dentista a las 10').call.name, 'propose_events')
  // La pregunta la hizo otro motor (o se recargó): se retoma desde el historial.
  assert.equal(chat([], [{ role: 'user', text: MSG }, { role: 'assistant', text: '¿Qué hago?' }]).say('solo agenda la deuda').call.input.add_money, false)
})

test('si presto yo, o el dinero aún no llega, no es un ingreso', () => {
  const c = chat()
  const r = c.say('le presté 100 a Juan')
  assert.equal(r.call, undefined)
  assert.match(r.text, /salida/)
  assert.deepEqual(c.say('el viernes').proposal.items.map((i) => [i.title, i.date]), [['Cobrar préstamo a Juan', '2026-12-25']])
  assert.equal(chat().say('me van a prestar 200 mañana').call, undefined)
})

test('salvaguarda: un modelo no puede proponer antes de la elección ni más de lo elegido', async () => {
  const loan = { amount: 135, add_money: true, add_reminder: true, due_date: '2027-01-22' }
  const early = runner([], MSG)
  for (const [name, input] of [['propose_loan', loan], ['propose_extra_income', { amount: 135 }], ['propose_events', { events: [{ title: 'Devolver', date: '2027-01-22' }] }]]) assert.match(early(name, input).content.error, /pregunta/, name)
  const after = runner([], `${MSG}\nsolo agenda la deuda`, finance, 'solo agenda la deuda')
  assert.match(after('propose_loan', loan).content.error, /solo agendar/)
  assert.match(after('propose_extra_income', { amount: 135 }).content.error, /solo agendar/)
  assert.equal(after('propose_loan', { ...loan, add_money: false }).proposal.kind, 'events')
  assert.match(runner([], 'le presté 100 a Juan')('propose_extra_income', { amount: 100 }).content.error, /salida/)
  assert.equal(runner([], 'gané 150 extra')('propose_extra_income', { amount: 150 }).type, 'proposal')
  // Bucle con un modelo impaciente: recibe el error y acaba preguntando, sin tarjeta.
  const steps = [{ text: '', toolCalls: [{ id: '1', name: 'propose_loan', input: loan }] }, { text: '¿Dinero, recordatorio o ambas?', toolCalls: [] }]
  const out = await runToolLoop({ state: { messages: [{ role: 'user', text: MSG }], iterations: 0 }, call: async () => steps.shift(), execute: early })
  assert.equal(out.type, 'done')
})
