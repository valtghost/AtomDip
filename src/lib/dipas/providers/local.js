// "Proveedor" Local (sin IA): misma interfaz que los adaptadores de red, pero no hace ninguna
// petición. Interpreta el texto con reglas (../local/router.js) y devuelve llamadas a las mismas
// herramientas; cuando recibe sus resultados, los convierte en texto.
import { finish, route } from '../local/router.js'

export async function call({ messages, env, signal }) {
  if (signal?.aborted) return { text: '', toolCalls: [], stop: 'end', raw: { provider: 'local' } }
  const last = messages[messages.length - 1]
  const out = last?.role === 'tool' ? finish(messages) : route(env?.userText ?? last?.text ?? '', env || {})
  return { ...out, raw: { provider: 'local' } }
}
