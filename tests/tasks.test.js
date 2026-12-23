import test from 'node:test'
import assert from 'node:assert/strict'
import { chat, TODAY } from './helpers.js'

const events = (text) => (chat().say(text).proposal?.items || []).map((i) => [i.title, i.date])

test('dos tareas unidas por «y» (ejemplo del usuario)', () => {
  assert.deepEqual(events('hoy tengo que actualizar mi cv y hacer videos de publicidad sobre esta app'), [
    ['Actualizar CV', TODAY], ['Videos de publicidad de AtomDip', TODAY],
  ])
})

test('comas, saltos de línea y viñetas; la fecha inicial vale para todas', () => {
  assert.deepEqual(events('mañana dentista, gimnasio y llamar a Juan'), [['Dentista', '2026-12-22'], ['Gimnasio', '2026-12-22'], ['Llamar a Juan', '2026-12-22']])
  assert.deepEqual(events('Hoy tengo que:\n- actualizar mi cv\n- lavar la ropa'), [['Actualizar CV', TODAY], ['Lavar la ropa', TODAY]])
})

test('si una parte trae su fecha, la suya manda', () => {
  assert.deepEqual(events('hoy correr, mañana estudiar y el viernes ir al banco'), [['Correr', TODAY], ['Estudiar', '2026-12-22'], ['Ir al banco', '2026-12-25']])
  assert.deepEqual(events('el lunes y el martes gimnasio'), [['Gimnasio', '2026-12-28'], ['Gimnasio', '2026-12-22']])
})

test('no parte lo que es una sola tarea', () => {
  for (const t of ['jugar básquet con Juan y Pedro', 'comprar pan y leche', 'comprar pan, leche y huevos', 'aprender a leer y escribir', 'leer y responder correos', 'cena con Ana y Luis']) assert.equal(events(`mañana ${t}`).length, 1, t)
  assert.equal(events('mañana ver "correr y nadar"').length, 1)
})

test('sin fecha: una sola pregunta para todas', () => {
  const c = chat()
  assert.match(c.say('tengo que actualizar mi cv y lavar la ropa').text, /«Actualizar CV» y «Lavar la ropa»/)
  assert.deepEqual(c.say('mejor para mañana').proposal.items.map((i) => [i.title, i.date]), [['Actualizar CV', '2026-12-22'], ['Lavar la ropa', '2026-12-22']])
})

test('no rompe horarios, ingresos, compras, consultas ni borrados', () => {
  const s = chat().say('Lunes: Matemáticas 18:00-20:00, Física 20:00-21:00').proposal
  assert.deepEqual(s.items.map((i) => [i.name, i.time, i.goal]), [['Matemáticas', '18:00', 'hasta las 20:00'], ['Física', '20:00', 'hasta las 21:00']])
  assert.deepEqual(chat().say('inglés de lunes a viernes a las 7').proposal.items[0].freq.days, [0, 1, 2, 3, 4])
  assert.match(chat().say('gané 150 y 50').text, /en total/)
  assert.equal(chat().say('gané 150 extra').proposal.items[0].amount, 15000)
  assert.equal(chat().say('¿me alcanza para 400 en gustos?').call.name, 'check_purchase')
  assert.equal(chat().say('¿qué tengo mañana?').call.name, 'get_schedule')
  assert.match(chat().say('borra todo').text, /No borro en bloque/)
})
