// Bucle de herramientas de Dipas, independiente del proveedor. Lógica pura (sin React ni
// localStorage). Cada proveedor (providers/*.js) traduce estos mensajes CANÓNICOS a su formato:
//
//   { role: 'user', text }
//   { role: 'assistant', text, toolCalls: [{ id, name, input, ... }], raw }   raw = respuesta original
//                                                         del proveedor (se reenvía sin tocar en el mismo turno)
//   { role: 'tool', results: [{ id, name, content, isError }] }               content = objeto JSON
import { tr } from '../i18n.js'
export { DipasError } from './providers/errors.js'

export const MAX_ITERATIONS = 6 // llamadas al proveedor por turno del usuario

// Bucle de herramientas (UNO para todos los motores, con o sin streaming).
//  state: { messages, iterations }
//  call(messages, { onToken }) -> Promise<{ text, toolCalls, stop, raw }>   (adaptador ya configurado;
//      si hace streaming, va emitiendo el texto visible con onToken(delta) mientras llega)
//  execute(name, input) -> { type:'result', content, isError } | { type:'proposal', proposal }
//  onToken(delta, iteration)   trozo de texto de la llamada número `iteration` (tiempo real)
//  onText(text, { iteration, streamed })   texto completo de esa llamada al terminarla
// Las llamadas a herramientas se acumulan durante el stream y solo se ejecutan cuando la llamada
// terminó entera: un stream cortado (Detener, error) lanza y no ejecuta nada.
// Devuelve:
//  { type: 'done', stopReason, state }                 el proveedor terminó el turno
//  { type: 'await', proposals, readResults, toolOrder, state }   hay propuestas: esperar al usuario
//  { type: 'limit', state }                            se alcanzó maxIterations
export async function runToolLoop({ state, call, execute, onToken = () => {}, onText = () => {}, maxIterations = MAX_ITERATIONS }) {
  let { messages, iterations } = state
  for (;;) {
    if (iterations >= maxIterations) return { type: 'limit', state: { messages, iterations } }
    const iteration = iterations
    let streamed = false
    const r = await call(messages, { onToken: (d) => { if (typeof d === 'string' && d) { streamed = true; onToken(d, iteration) } } })
    iterations += 1
    const toolCalls = Array.isArray(r.toolCalls) ? r.toolCalls : []
    messages = [...messages, { role: 'assistant', text: r.text || '', toolCalls, raw: r.raw }]
    if (r.text || streamed) onText(r.text || '', { iteration, streamed })
    if (!toolCalls.length) return { type: 'done', stopReason: r.stop, state: { messages, iterations } }

    const readResults = []
    const proposals = []
    for (const tc of toolCalls) {
      const out = execute(tc.name, tc.input)
      if (out.type === 'proposal') proposals.push({ toolUseId: tc.id, name: tc.name, proposal: out.proposal })
      else readResults.push(toolResult(tc.id, tc.name, out.content, out.isError))
    }
    if (proposals.length) return { type: 'await', proposals, readResults, toolOrder: toolCalls.map((t) => t.id), toolNames: Object.fromEntries(toolCalls.map((t) => [t.id, t.name])), state: { messages, iterations } }
    messages = [...messages, { role: 'tool', results: readResults }]
  }
}

export const toolResult = (id, name, content, isError = false) => ({ id, name, content, ...(isError ? { isError: true } : {}) })

// Reanuda tras resolver las propuestas: todos los resultados en UN mensaje 'tool', en el orden de
// las llamadas. proposalResults: [{ toolUseId, content }].
export function resumeState(awaiting, proposalResults) {
  const names = awaiting.toolNames || {}
  const all = [...awaiting.readResults, ...proposalResults.map((r) => toolResult(r.toolUseId, names[r.toolUseId] || '', r.content))]
  const order = awaiting.toolOrder || []
  all.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  return { messages: [...awaiting.state.messages, { role: 'tool', results: all }], iterations: awaiting.state.iterations }
}

// Llama al adaptador con streaming si lo tiene. Si el navegador no deja leer el stream
// (DipasError 'no_stream'), hace UN único reintento sin streaming, lo avisa con onNotice y recuerda
// la decisión en streamState (las siguientes llamadas van directas sin streaming). Cualquier otro
// error (red, abort, error a mitad de stream) se propaga sin reintentar.
export async function callStreaming({ adapter, opts, streamState = {}, onNotice = () => {} }) {
  if (typeof adapter.stream !== 'function' || streamState.disabled) return adapter.call(opts)
  try {
    return await adapter.stream(opts)
  } catch (e) {
    if (e?.kind !== 'no_stream') throw e
    streamState.disabled = true
    onNotice(tr('Sin respuesta en tiempo real en este navegador: se pidió la respuesta completa una vez.'))
    return adapter.call(opts)
  }
}

// Igual para la búsqueda web (los adaptadores aceptan noStream).
export async function webStreaming({ adapter, opts, streamState = {}, onNotice = () => {} }) {
  if (streamState.disabled) return adapter.webSearch({ ...opts, noStream: true })
  try {
    return await adapter.webSearch(opts)
  } catch (e) {
    if (e?.kind !== 'no_stream') throw e
    streamState.disabled = true
    onNotice(tr('Sin respuesta en tiempo real en este navegador: se pidió la respuesta completa una vez.'))
    return adapter.webSearch({ ...opts, noStream: true })
  }
}
