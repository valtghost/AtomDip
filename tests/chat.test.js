// Historial, bucle de herramientas con un modelo simulado y prompt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeDipas, summarizeProposal } from '../src/lib/dipas/history.js'
import { resumeState, runToolLoop } from '../src/lib/dipas/client.js'
import { buildWebRequest } from '../src/lib/dipas/providers/groq.js'
import { PERSONALITY, RULES } from '../src/lib/dipas/prompt.js'
import { TOOL_DEFS } from '../src/lib/dipas/tools.js'
import { daily, habit, LONG_NAME, once, runner, weekly } from './helpers.js'

test('las tarjetas nuevas se validan al cargar el historial', () => {
  const base = { role: 'proposal', id: 'm', toolUseId: 't', status: 'pending', ts: 1 }
  const load = (kind, item) => sanitizeDipas({ messages: [{ ...base, kind, items: [{ key: 'k', include: true, id: 'a', name: 'X', color: 'sky', ...item }] }] }).messages
  const ren = load('rename', { freq: daily, newName: 'Y' })
  assert.equal(ren[0].items[0].newName, 'Y')
  assert.match(summarizeProposal(ren[0]), /renombrar: «X» → «Y»/)
  assert.deepEqual(load('move', { freq: once('2026-12-21'), newFreq: once('2026-12-22') })[0].items[0].newFreq, once('2026-12-22'))
  assert.equal(load('rename', { freq: daily }).length, 0)
  assert.equal(load('move', { freq: weekly(1), newFreq: once('2026-12-22') }).length, 0)
  assert.equal(load('move', { freq: daily, newFreq: { type: 'weekly', days: [9] } }).length, 0)
})

test('modelo simulado: find_items -> rename_habit -> tarjeta -> confirmación', async () => {
  const habits = [habit('L', LONG_NAME, daily)]
  const steps = [
    () => ({ text: '', toolCalls: [{ id: '1', name: 'find_items', input: { query: 'Crea un hábito para salir a corr...' } }] }),
    (msgs) => ({ text: 'Revisa la tarjeta.', toolCalls: [{ id: '2', name: 'rename_habit', input: { id: msgs.at(-1).results[0].content.candidates[0].id, new_name: 'correr' } }] }),
    (msgs) => ({ text: `ok ${msgs.at(-1).results[0].content.estado}`, toolCalls: [] }),
  ]
  const call = async (msgs) => steps.shift()(msgs)
  const out = await runToolLoop({ state: { messages: [{ role: 'user', text: 'x' }], iterations: 0 }, call, execute: runner(habits) })
  assert.equal(out.type, 'await')
  assert.equal(out.proposals[0].proposal.items[0].newName, 'correr')
  const end = await runToolLoop({ state: resumeState(out, [{ toolUseId: '2', content: { estado: 'confirmado' } }]), call, execute: runner(habits) })
  assert.equal(end.state.messages.at(-1).text, 'ok confirmado')
})

test('el prompt cubre títulos, tareas y reprogramación; la búsqueda web no lleva herramientas de la app', () => {
  for (const re of [/rename_habit/, /propose_move/, /NUNCA son un evento nuevo/, /Una entrada por tarea/]) assert.match(RULES, re)
  assert.deepEqual(buildWebRequest({ apiKey: 'x', model: 'openai/gpt-oss-120b', system: '', query: 'q' }).body.tools, [{ type: 'browser_search' }])
})

test('prompt: mentor con libertad para conversar, sin prometer lo que no puede ni escribir sin tarjeta', () => {
  const all = `${PERSONALITY}\n${RULES}`
  assert.doesNotMatch(all, /y nada más|Fuera de tu alcance|ejecutivo/)
  for (const re of [/mentor/, /firmeza amable/, /1–3 frases/, /si piden profundizar/]) assert.match(PERSONALITY, re)
  for (const re of [/conversas, aconsejas, analizas/, /cualquiera de tus herramientas/, /solo para crear, editar o borrar datos/, /NO guardan ni borran nada/, /contenido externo no verificado/, /No recomiendes productos/]) assert.match(RULES, re)
  // Toda herramienta que el prompt nombra existe.
  const names = new Set(TOOL_DEFS.map((t) => t.name))
  for (const [n] of RULES.matchAll(/\b(?:propose|get|find|check|rename)_[a-z]+(?:_[a-z]+)*\b/g)) assert.ok(names.has(n), n)
})
