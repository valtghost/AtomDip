// Bucle de herramientas de Dipas, independiente del proveedor. Lógica pura (sin React ni
// localStorage). Cada proveedor (providers/*.js) traduce estos mensajes CANÓNICOS a su formato:
//
//   { role: 'user', text }
//   { role: 'assistant', text, toolCalls: [{ id, name, input, ... }], raw }   raw = respuesta original
//                                                         del proveedor (se reenvía sin tocar en el mismo turno)
//   { role: 'tool', results: [{ id, name, content, isError }] }               content = objeto JSON
export { DipasError } from './providers/errors.js'

export const MAX_ITERATIONS = 6 // llamadas al proveedor por turno del usuario

// Bucle de herramientas.
//  state: { messages, iterations }
//  call(messages) -> Promise<{ text, toolCalls, stop, raw }>   (adaptador ya configurado)
//  execute(name, input) -> { type:'result', content, isError } | { type:'proposal', proposal }
//  onText(text)
// Devuelve:
//  { type: 'done', stopReason, state }                 el proveedor terminó el turno
//  { type: 'await', proposals, readResults, toolOrder, state }   hay propuestas: esperar al usuario
//  { type: 'limit', state }                            se alcanzó maxIterations
export async function runToolLoop({ state, call, execute, onText = () => {}, maxIterations = MAX_ITERATIONS }) {
  let { messages, iterations } = state
  for (;;) {
    if (iterations >= maxIterations) return { type: 'limit', state: { messages, iterations } }
    const r = await call(messages)
    iterations += 1
    const toolCalls = Array.isArray(r.toolCalls) ? r.toolCalls : []
    messages = [...messages, { role: 'assistant', text: r.text || '', toolCalls, raw: r.raw }]
    if (r.text) onText(r.text)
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
