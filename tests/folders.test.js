// Carpetas con subtareas: marcado por fecha, edición, persistencia y creación desde Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applySave, buildBackup, validateData } from '../src/lib/useStore.js'
import { toggleDone } from '../src/lib/folders.js'
import { folderOps } from '../src/lib/dipas/tools.js'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { validateFolders } from '../src/lib/dipas/schemas.js'
import { gymTemplate, wantsRoutine } from '../src/lib/dipas/local/routine.js'
import { chat, daily, habit, once, runner, TODAY, weekly } from './helpers.js'

const MON = TODAY
const NEXT = '2026-12-28'
const brazo = (over) => ({ ...habit('F', 'Brazo', weekly(0)), items: [{ id: 'a', name: 'Curl' }, { id: 'b', name: 'Fondos' }], ...over })
const sorted = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, [...v].sort()]))

test('subtareas: se marcan por fecha y la carpeta está hecha cuando lo están todas', () => {
  const hs = [brazo(), habit('L', 'Leer', daily)]
  let c = toggleDone({ [MON]: ['L'] }, hs, MON, 'a')
  assert.deepEqual(sorted(c), { [MON]: ['L', 'a'] })
  c = toggleDone(c, hs, MON, 'b')
  assert.deepEqual(sorted(c), { [MON]: ['F', 'L', 'a', 'b'] })
  assert.equal(c[NEXT], undefined) // el lunes que viene empieza sin marcar
  c = toggleDone(c, hs, MON, 'a')
  assert.deepEqual(sorted(c), { [MON]: ['L', 'b'] })
  // El círculo de la carpeta marca y desmarca todas.
  c = toggleDone(c, hs, MON, 'F')
  assert.deepEqual(sorted(c), { [MON]: ['F', 'L', 'a', 'b'] })
  assert.deepEqual(toggleDone(c, hs, MON, 'F'), { [MON]: ['L'] })
  assert.deepEqual(toggleDone({ [MON]: ['L'] }, hs, MON, 'L'), {}) // un hábito normal, como siempre
})

test('editar: desde hoy quita las marcas de lo borrado y recalcula; el pasado no cambia', () => {
  const state = { habits: [brazo()], completions: { '2026-12-14': ['a', 'b', 'F'], [MON]: ['a'] } }
  const added = applySave(state, [{ id: 'F', items: [...brazo().items, { name: 'Press' }] }], MON)
  assert.equal(added.habits[0].items.length, 3)
  assert.ok(added.habits[0].items[2].id)
  assert.deepEqual(sorted(added.completions), { '2026-12-14': ['F', 'a', 'b'], [MON]: ['a'] })
  const cut = applySave(state, [{ id: 'F', items: [{ id: 'a', name: 'Curl' }] }], MON)
  assert.deepEqual(sorted(cut.completions), { '2026-12-14': ['F', 'a', 'b'], [MON]: ['F', 'a'] })
})

test('persistencia: el respaldo conserva carpetas, subtareas y marcas; lo antiguo no cambia', () => {
  const data = { habits: [brazo(), habit('L', 'Leer', daily)], completions: { [MON]: ['a', 'L'] } }
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(buildBackup(data)))), data)
  const old = { habits: [habit('L', 'Leer', daily)], completions: {} }
  assert.deepEqual(validateData(old), old)
})

test('datos dañados: subtareas inválidas fuera, ids repetidos renovados, frecuencia obligatoria', () => {
  const { habits: [f, g], completions } = validateData({
    habits: [brazo({ items: [{ id: 'a', name: ' Curl ' }, null, { id: 'z' }, { id: 'c', name: 'curl' }] }), brazo({ id: 'G', items: [{ id: 'a', name: 'Remo' }, { id: 'F', name: 'X' }] })],
    completions: { [MON]: ['a', 'desconocido'] },
  })
  assert.deepEqual(f.items, [{ id: 'a', name: 'Curl' }])
  assert.equal(new Set(['F', 'G', 'a', ...g.items.map((i) => i.id)]).size, 5)
  assert.deepEqual(completions, { [MON]: ['a'] })
  assert.throws(() => validateData({ habits: [brazo({ freq: { type: 'weekly', days: [] } })], completions: {} }))
})

test('validación de la herramienta: día y subtareas obligatorios, límites', () => {
  const bad = (f) => assert.equal(validateFolders({ folders: [f] }, TODAY).ok, false, JSON.stringify(f).slice(0, 80))
  bad({ name: 'Brazo', items: ['Curl'] })
  bad({ name: 'Brazo', days: [0], items: [] })
  bad({ name: 'Brazo', days: [9], items: ['Curl'] })
  bad({ name: '', days: [0], items: ['Curl'] })
  bad({ name: 'Brazo', days: [0], items: Array.from({ length: 31 }, (_, i) => `x${i}`) })
  assert.equal(validateFolders({ folders: Array.from({ length: 15 }, (_, i) => ({ name: `C${i}`, days: [0], items: ['a'] })) }, TODAY).ok, false)
})

test('Local: rutina L–V en lote, con subtareas desmarcables', () => {
  const { call, proposal } = chat().say('Crea carpetas para mi gym:\nLunes Pecho: press banca, aperturas\nMartes - Espalda: remo, jalón\nMiércoles: Pierna: sentadilla\nJueves Hombro:\n- press militar\n- laterales\nViernes Brazo: curl y fondos')
  assert.equal(call.name, 'propose_folders')
  assert.deepEqual(proposal.items.map((i) => [i.name, i.freq.days, i.subs.map((s) => s.name)]), [
    ['Pecho', [0], ['Press banca', 'Aperturas']], ['Espalda', [1], ['Remo', 'Jalón']], ['Pierna', [2], ['Sentadilla']],
    ['Hombro', [3], ['Press militar', 'Laterales']], ['Brazo', [4], ['Curl', 'Fondos']],
  ])
  proposal.items[0].subs[1].include = false
  proposal.items[1].include = false
  const { ops, summary } = folderOps(proposal, [], TODAY)
  assert.deepEqual(ops[0].items, [{ name: 'Press banca' }])
  assert.equal(ops.length, 4)
  assert.deepEqual(summary.omitidas, ['Espalda'])
  proposal.items[0].subs[0].include = false
  assert.throws(() => folderOps(proposal, [], TODAY), /no tiene subtareas marcadas/)
})

test('Local: ingredientes para pasta, un solo día; pregunta lo que falta', () => {
  const c = chat()
  assert.match(c.say('crea una carpeta de ingredientes para cocinar pasta: pasta, tomate y queso').text, /¿Qué día/)
  const p = c.say('hoy').proposal
  assert.deepEqual([p.items[0].name, p.items[0].freq, p.items[0].subs.map((s) => s.name)], ['Ingredientes para cocinar pasta', once(TODAY), ['Pasta', 'Tomate', 'Queso']])
  const d = chat()
  for (const [say, expect] of [['nueva carpeta', /cómo se llama/i], ['Brazo', /dentro de «Brazo»/], ['curl, fondos', /¿Qué día/]]) assert.match(d.say(say).text, expect)
  assert.deepEqual(d.say('los lunes y jueves').proposal.items[0].freq, weekly(0, 3))
  // «los lunes» se repite; «para el lunes» es una vez.
  assert.deepEqual(chat().say('crea una carpeta Brazo para el lunes con curl y fondos').proposal.items[0].freq.type, 'once')
})

test('sin duplicados: a la carpeta existente solo se le añade lo que falta', () => {
  const p = chat([brazo()]).say('agrega curl y press francés a la carpeta brazo').proposal
  assert.deepEqual([p.items[0].action, p.items[0].subs.map((s) => s.name)], ['update', ['Press francés']])
  const { ops } = folderOps(p, [brazo()], TODAY)
  assert.deepEqual(ops, [{ id: 'F', items: [...brazo().items, { name: 'Press francés' }] }])
  assert.equal(chat([brazo()]).say('crea una carpeta Brazo los lunes con curl y fondos').proposal.items[0].action, 'skip')
})

test('las órdenes de siempre también valen para carpetas', () => {
  const c = () => chat([brazo()])
  assert.equal(c().say('elimina la carpeta brazo').call.name, 'propose_delete')
  assert.equal(c().say('cambia el nombre de la carpeta brazo a bíceps').call.input.new_name, 'Bíceps')
  assert.deepEqual(c().say('mueve la carpeta brazo al martes').call.input.items, [{ id: 'F', days: [1] }])
})

test('rutina: se presenta, lo dice con honestidad, y solo tras «sí» se propone', () => {
  const c = chat()
  const first = c.say('Dame una rutina de gym de lunes a viernes')
  assert.equal(first.call, undefined)
  assert.match(first.text, /no busco en la web.*plantilla general/s)
  assert.match(first.text, /¿La agrego como carpetas/)
  const messages = [...c.log]
  assert.deepEqual(c.say('sí').proposal.items.map((i) => i.name), ['Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo'])
  assert.equal(chat([], messages).say('sí').call.name, 'propose_folders') // tras recargar
  const no = chat(); no.say('dame una rutina de gym'); assert.equal(no.say('no').call, undefined)
  assert.match(chat().say('quiero una rutina de skincare').text, /no busco en la web/)
  // Una rutina que presentó otro motor no se puede convertir en Local: se dice.
  const other = chat([], [{ role: 'user', text: 'dame una rutina de gym' }, { role: 'assistant', text: 'Lunes: remo. ¿La agrego como carpetas?' }]).say('sí')
  assert.equal(other.call, undefined)
  assert.match(other.text, /no puedo pasar a carpetas/)
  assert.deepEqual(gymTemplate('rutina de 3 días').map((f) => f.days[0]), [0, 2, 4])
})

test('wantsRoutine: pocos falsos positivos; salvaguarda para los modelos', () => {
  for (const t of ['dame una rutina de gym', 'hazme un plan de entrenamiento', 'busca en internet una rutina de piernas', '¿me recomiendas una rutina de skincare?']) assert.equal(wantsRoutine(t), true, t)
  for (const t of ['mi rutina de gym: lunes pecho', 'rutina de estudio', 'agenda mi rutina de gym mañana', 'elimina la rutina de gym', 'agrega la rutina', '¿qué tengo hoy?']) assert.equal(wantsRoutine(t), false, t)
  const input = { folders: [{ name: 'Pecho', days: [0], items: ['Press'] }] }
  assert.match(runner([], 'dame una rutina de gym')('propose_folders', input).content.error, /primero preséntala/)
  assert.equal(runner([], 'dame una rutina de gym\nsí', undefined, 'sí')('propose_folders', input).type, 'proposal')
})

test('la tarjeta de carpetas sobrevive a recargar y se descarta si está dañada', () => {
  const { proposal } = chat().say('crea una carpeta Brazo los lunes con curl y fondos')
  const load = (p) => sanitizeDipas(JSON.parse(JSON.stringify({ messages: [{ id: 'm', role: 'proposal', status: 'pending', ...p }] }))).messages
  const [m] = load(proposal)
  assert.equal(folderOps(m, [], TODAY).ops[0].items.length, 2)
  assert.match(summarizeProposal(m), /Brazo .*Curl, Fondos/)
  assert.deepEqual(load({ kind: 'folders', items: [{ ...proposal.items[0], subs: [] }] }), [])
})
