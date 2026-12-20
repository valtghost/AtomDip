// Registro de proveedores: todos implementan
//   call({ apiKey, model, system, messages, tools, signal, fetchImpl, env })
//     -> { text, toolCalls: [{ id, name, input }], stop: 'end'|'tool_use'|'max_tokens'|'refusal', raw }
// sobre mensajes canónicos (ver ../client.js). Así hay UNA sola definición de herramientas y UN
// solo bucle; cada adaptador traduce mensajes, herramientas y errores al formato de su API.
import * as anthropic from './anthropic.js'
import * as gemini from './gemini.js'
import * as groq from './groq.js'
import * as local from './local.js'

export const ADAPTERS = { local, gemini, groq, anthropic }
export const adapterFor = (provider) => ADAPTERS[provider] || null
export { PROVIDERS, PROVIDER_IDS, AI_PROVIDERS, DEFAULT_PROVIDER, defaultModel, validateModel, isProvider } from './config.js'
export { DipasError, RETRY_LOCAL_KINDS } from './errors.js'
