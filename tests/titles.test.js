import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanTitle, isInstructionTitle, makeTitle } from '../src/lib/dipas/local/titles.js'
import { chat, runner } from './helpers.js'

test('quita prefijos de instrucción, relleno y momentos', () => {
  const cases = {
    'crea un hábito para salir a correr': 'Salir a correr',
    'hoy tengo que actualizar mi cv': 'Actualizar CV',
    'hacer videos de publicidad sobre esta app': 'Videos de publicidad de AtomDip',
    'pásalo para': '',
    'pasalo para mejor': '',
    'recuérdame llamar a mi mamá por favor': 'Llamar a mi mamá',
    'necesito que me recuerdes pagar la luz': 'Pagar la luz',
    'enviar el pdf al cliente': 'Enviar el PDF al cliente',
    'ACTUALIZAR MI CV': 'Actualizar CV',
  }
  for (const [raw, want] of Object.entries(cases)) assert.equal(cleanTitle(raw), want, raw)
  assert.deepEqual(makeTitle('crea un hábito para salir a correr durante las mañanas'), { title: 'Salir a correr', note: 'por las mañanas' })
  assert.deepEqual(makeTitle('estudiar inglés a las 7 de la tarde'), { title: 'Estudiar inglés', note: '19:00' })
})

test('no vacía ni recorta títulos legítimos', () => {
  for (const t of ['Dentista', 'Mover los muebles', 'Cambiar el aceite', 'Crear presupuesto', 'Hacer ejercicio', 'Hacer la tarea', 'Reunión con Ana y Luis', 'Pasar por mamá', 'Llamar a Juan', 'Mejores prácticas', 'Comprar pan y leche', 'DNI']) assert.equal(cleanTitle(t), t)
  assert.equal(cleanTitle('tengo que programar la web'), 'Programar la web')
})

test('entre comillas se conserva tal cual', () => {
  const p = chat().say('agenda "pásalo bien con mi CV" mañana').proposal
  assert.equal(p.items[0].title, 'pásalo bien con mi CV')
  assert.equal(chat().say('crea el hábito "Crea un hábito para leer" los lunes').proposal.items[0].name, 'Crea un hábito para leer')
})

test('reconoce títulos que son una orden, sin falsos positivos', () => {
  for (const t of ['Pasalo para mejor', 'Pasalo para mañana', 'Muévelo al viernes', 'Mejor el sábado', 'Crea un hábito para salir a correr', 'Hoy tengo que actualizar mi cv']) assert.ok(isInstructionTitle(t), t)
  for (const t of ['Mover los muebles', 'Pasar la aspiradora', 'Pasa por mamá', 'Cambiar el aceite', 'Crear presupuesto', 'Mejor amigo: cumpleaños', 'Poner gasolina', 'Dejar el auto en el taller']) assert.equal(isInstructionTitle(t), null, t)
})

test('defensa en código: el modelo no puede proponer una orden como título', () => {
  const run = runner([])
  const r = run('propose_events', { events: [{ title: 'Pasalo para mejor', date: '2026-12-22' }] })
  assert.equal(r.isError, true)
  assert.match(r.content.error, /propose_move/)
  assert.equal(run('propose_habits', { habits: [{ name: 'Crea un hábito para salir a correr', daily: true }] }).isError, true)
  // El usuario lo puso entre comillas: se respeta.
  assert.equal(runner([], 'agenda «Pásalo bien» mañana')('propose_events', { events: [{ title: 'Pásalo bien', date: '2026-12-22' }] }).type, 'proposal')
})

test('crear hábito: título limpio, momento en la nota y pregunta los días si faltan', () => {
  const c = chat()
  assert.match(c.say('crea un hábito para salir a correr durante las mañanas').text, /Qué días.*«Salir a correr»/)
  const [i] = c.say('lunes y miércoles').proposal.items
  assert.deepEqual([i.name, i.goal, i.freq.days], ['Salir a correr', 'por las mañanas', [0, 2]])
  assert.equal(chat().say('crea un hábito para salir a correr todos los días durante las mañanas').proposal.items[0].name, 'Salir a correr')
})
