import test from 'node:test'
import assert from 'node:assert/strict'
import { renameOps } from '../src/lib/dipas/tools.js'
import { chat, daily, habit, LONG_NAME, once, runner, weekly } from './helpers.js'

const habits = [habit('L', LONG_NAME, daily), habit('a', 'Salir a correr con Ana', weekly(5)), habit('b', 'Dibujar', weekly(4)), habit('c', 'Dibujo libre', weekly(5)), habit('d', 'Dentista', once('2026-12-23'))]

test('nombre larguísimo citado cortado (ejemplo del usuario)', () => {
  for (const cut of ['Crea un hábito para salir a correr...', 'Crea un hábito para salir a corr…', 'crea un habito para salir a correr']) {
    const { proposal } = chat(habits).say(`cámbiale el nombre a solo 'correr' al hábito '${cut}'`)
    assert.equal(proposal.kind, 'rename')
    assert.deepEqual([proposal.items[0].id, proposal.items[0].name, proposal.items[0].newName], ['L', LONG_NAME, 'correr'])
  }
})

test('solo cambia el nombre: id, frecuencia, color, meta e historial se conservan', () => {
  const { proposal } = chat(habits).say('renombra el dentista a Limpieza dental')
  assert.deepEqual(renameOps(proposal, habits).ops, [{ id: 'd', name: 'Limpieza dental' }])
  assert.throws(() => renameOps(proposal, []), /ya no existe/)
})

test('formas de pedirlo', () => {
  for (const t of ['renombra dentista a control dental', 'cambia el nombre del evento dentista por control dental', 'el evento dentista ahora se llama control dental', 'cámbiale el nombre al evento dentista por control dental']) {
    assert.deepEqual(chat(habits).say(t).call.input, { id: 'd', new_name: 'Control dental' }, t)
  }
})

test('varias coincidencias: pregunta cuál y acepta número o nombre', () => {
  for (const answer of ['2', 'dibujo libre']) {
    const c = chat(habits)
    const q = c.say('cambia el nombre de dibujo a pintar')
    assert.equal(q.call, undefined)
    assert.match(q.text, /1\. .*\n2\. /)
    const picked = q.text.split('\n').find((l) => (answer === '2' ? l.startsWith('2.') : l.includes('Dibujo libre')))
    assert.equal(c.say(answer).proposal.items[0].name, picked.replace(/^\d\. | \(.*$/g, ''))
  }
})

test('sin coincidencias lo dice, sin inventar ni «No lo capté»', () => {
  const r = chat(habits).say('renombra el hábito de natación a nadar')
  assert.equal(r.call, undefined)
  assert.match(r.text, /No encuentro .*natación/)
})

test('sin decir cuál: el último mencionado, y si no hay, pregunta', () => {
  assert.match(chat(habits).say('cámbiale el nombre a trotar').text, /¿A qué hábito o evento/)
  const c = chat(habits, [{ role: 'assistant', text: 'Esto tienes hoy:\n- Dentista · evento' }])
  assert.equal(c.say('cámbiale el nombre a control').call.input.id, 'd')
})

test('herramienta rename_habit: valida id y nombre', () => {
  const run = runner(habits)
  assert.equal(run('rename_habit', { id: 'inventado', new_name: 'X' }).isError, true)
  assert.equal(run('rename_habit', { id: 'b', new_name: '  ' }).isError, true)
  assert.equal(run('rename_habit', { id: 'b', new_name: 'x'.repeat(61) }).isError, true)
  assert.equal(run('rename_habit', { id: 'b', new_name: 'Pasalo para mañana' }).isError, true)
  assert.match(run('rename_habit', { id: 'b', new_name: 'Dibujo libre' }).proposal.items[0].warning, /otro con ese nombre/)
})
