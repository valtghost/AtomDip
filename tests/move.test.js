import test from 'node:test'
import assert from 'node:assert/strict'
import { moveOps } from '../src/lib/dipas/tools.js'
import { amendProposal } from '../src/lib/dipas/local/amend.js'
import { chat, daily, habit, once, runner, TODAY, weekly } from './helpers.js'

const habits = [habit('cv', 'Actualizar CV', once(TODAY), '10:30'), habit('b', 'Dibujar', weekly(4)), habit('m', 'Yoga', weekly(0, 2)), habit('w', 'Tomar agua', daily)]
const card = (items, status = 'confirmed', kind = 'events') => ({ role: 'proposal', id: 'p', kind, status, items: items.map((i, n) => ({ key: `k${n}`, include: true, color: 'amber', ...i })) })
const CV = card([{ title: 'Actualizar CV', date: TODAY }])
const PHRASES = ['pásalo para mañana', 'pasalo para mañana mejor', 'muévelo al viernes', 'mejor el sábado', 'cámbialo al 28']

test('«pasalo para mañana mejor» mueve lo último, nunca crea un evento', () => {
  const want = ['2026-12-22', '2026-12-22', '2026-12-25', '2026-12-26', '2026-12-28']
  PHRASES.forEach((t, i) => {
    const { call, proposal } = chat(habits, [CV]).say(t)
    assert.equal(call.name, 'propose_move', t)
    assert.deepEqual([proposal.items[0].id, proposal.items[0].newFreq], ['cv', once(want[i])], t)
  })
})

test('sin contexto claro pregunta cuál y acepta el nombre', () => {
  for (const t of PHRASES) {
    const r = chat(habits).say(t)
    assert.equal(r.call, undefined, t)
    assert.match(r.text, /¿Qué hábito o evento muevo/)
  }
  const c = chat(habits)
  c.say('pasalo para mañana mejor')
  assert.deepEqual(c.say('actualizar cv').call.input.items, [{ id: 'cv', date: '2026-12-22' }])
})

test('lote de varios: pregunta cuál', () => {
  const two = card([{ title: 'Actualizar CV', date: TODAY }, { title: 'Pagar luz', date: TODAY }])
  const c = chat([...habits, habit('luz', 'Pagar luz', once(TODAY))], [two])
  assert.match(c.say('pásalo para mañana').text, /¿Cuál muevo para mañana\?\n1\. Actualizar CV.*\n2\. Pagar luz/)
  assert.equal(c.say('el segundo').call.input.items[0].id, 'luz')
})

test('tras Cancelar vuelve a proponer el evento con la fecha nueva', () => {
  const { proposal } = chat([], [card([{ title: 'Comprar pintura', date: TODAY, note: '9:00' }], 'cancelled')]).say('pasalo para mañana mejor')
  assert.equal(proposal.kind, 'events')
  assert.deepEqual([proposal.items[0].title, proposal.items[0].date, proposal.items[0].time], ['Comprar pintura', '2026-12-22', '09:00'])
})

test('por nombre, y tareas que solo parecen una orden', () => {
  assert.deepEqual(chat(habits).say('mueve actualizar cv al viernes a las 4pm').call.input.items, [{ id: 'cv', date: '2026-12-25', note: '16:00' }])
  assert.match(chat(habits).say('mueve el dentista al viernes').text, /No encuentro/)
  assert.equal(chat(habits).say('mover los muebles el sábado').proposal.items[0].title, 'Mover los muebles')
})

test('hábito semanal: cambia días solo si está claro; una fecha suelta pregunta', () => {
  const last = (name) => [{ role: 'assistant', text: `Hoy: ${name}` }]
  assert.deepEqual(chat(habits, last('Dibujar')).say('muévelo al sábado').call.input.items, [{ id: 'b', days: [5] }])
  const c = chat(habits, last('Dibujar'))
  assert.match(c.say('pásalo para mañana').text, /se repite.*\n1\. Solo esta vez/s)
  const one = c.say('1').proposal
  assert.deepEqual([one.kind, one.items[0].title, one.items[0].date], ['events', 'Dibujar', '2026-12-22'])
  const y = chat(habits, last('Yoga'))
  assert.match(y.say('muévelo al viernes').text, /¿Qué días/)
  assert.deepEqual(y.say('lunes y viernes').call.input.items, [{ id: 'm', days: [0, 4] }])
  assert.deepEqual(chat(habits).say('mueve yoga del lunes al viernes').proposal.items[0].newFreq.days, [2, 4])
  assert.match(chat(habits, last('Tomar agua')).say('pásalo para mañana').text, /es diario/)
})

test('fecha pasada: no se mueve nada a un día cerrado', () => {
  assert.throws(() => chat(habits, [CV]).say('muévelo a ayer'), /un día cerrado no se reescribe/)
})

test('propose_move: valida ids, tipo y fecha; al confirmar solo cambia fecha o días', () => {
  const run = runner(habits)
  const bad = [{ id: 'x', date: '2026-12-22' }, { id: 'cv', date: '2026-02-30' }, { id: 'cv', days: [1] }, { id: 'b', date: '2026-12-22' }, { id: 'cv' }, { id: 'b', days: [9] }]
  for (const it of bad) assert.equal(run('propose_move', { items: [it] }).isError, true, JSON.stringify(it))
  const { proposal } = run('propose_move', { items: [{ id: 'cv', date: '2026-12-22' }] })
  assert.deepEqual(moveOps(proposal, habits, TODAY).ops, [{ id: 'cv', freq: once('2026-12-22'), goal: '', time: '10:30' }])
  assert.throws(() => moveOps(proposal, [], TODAY), /ya no existe/)
})

test('corregir una tarjeta pendiente escribiendo', () => {
  const pend = { ...CV, status: 'pending' }
  const opts = { today: TODAY, habits: [] }
  assert.equal(amendProposal(pend, 'pasalo para mañana mejor', opts).items[0].date, '2026-12-22')
  assert.equal(amendProposal(pend, 'que se llame "Mi CV"', opts).items[0].title, 'Mi CV')
  assert.equal(amendProposal(pend, 'mañana dentista', opts), null)
  const two = { ...pend, items: [...pend.items, { key: 'z', title: 'Pagar luz', date: TODAY, include: true }] }
  assert.equal(amendProposal(two, 'pásalo para mañana', opts).items, undefined)
  assert.deepEqual(amendProposal(two, 'pasa pagar luz para mañana', opts).items.map((i) => i.date), [TODAY, '2026-12-22'])
  assert.deepEqual(amendProposal(two, 'pásalos para mañana', opts).items.map((i) => i.date), ['2026-12-22', '2026-12-22'])
  assert.equal(amendProposal({ ...pend, kind: 'delete' }, 'pásalo para mañana', opts), null)
})
