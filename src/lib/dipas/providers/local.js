// "Proveedor" Local (sin IA): misma interfaz que los adaptadores de red, pero no hace ninguna
// petición. Interpreta el texto con reglas (../local/router.js) y devuelve llamadas a las mismas
// herramientas; cuando recibe sus resultados, los convierte en texto.
//
// SOLO ENTIENDE Y HABLA ESPAÑOL, también con la interfaz en otro idioma (lo dicen Ajustes de Dipas y el propio chat). Un mensaje en inglés
// no se intenta interpretar: se contesta que no lo entiende y qué se puede hacer.
import { asIn, langOf, tr } from '../../i18n.js'
import { looksEnglish } from '../english.js'
import { finish, route } from '../local/router.js'

export async function call({ messages, env, signal }) {
  const raw = { provider: 'local' }
  if (signal?.aborted) return { text: '', toolCalls: [], stop: 'end', raw }
  const last = messages[messages.length - 1]
  const said = env?.userText ?? last?.text ?? ''
  if (last?.role !== 'tool' && langOf() !== 'es' && looksEnglish(said)) return { text: tr('El modo Local solo entiende español: no interpreté tu mensaje y no cambié nada. Escríbelo en español o elige un proveedor de IA en Ajustes de Dipas.'), toolCalls: [], stop: 'end', raw }
  return { ...asIn('es', () => (last?.role === 'tool' ? finish(messages) : route(said, env || {}))), raw }
}
