// Turnos con un archivo, siempre con Gemini (clave propia o proxy). Cada uno es UNA petición aparte: sin historial, sin
// datos de la app y con una sola herramienta que no cambia nada.
//  - Voz: solo se transcribe. El texto entra después en el chat como si se hubiera escrito, con sus mismas reglas y tarjetas.
//  - Foto: se clasifica y, si es un horario, se lee; schedule.js decide qué se hace con eso.
//  - Foto de comida (Hábitos › Alimentación): se estima y rellena un formulario editable; meal.js la valida.
import { cleanText } from '../schemas.js'
import { MAX_INPUT } from '../history.js'
import { AUDIO_PROMPT, buildImagePrompt, buildMealPrompt } from '../prompt.js'
import { call } from '../providers/gemini.js'
import { DipasError } from '../providers/errors.js'
import { AUDIO_TYPES, MediaError, SENT_IMAGE, toInline } from './files.js'
import { SCHEDULE_TOOL } from './schedule.js'
import { MEAL_TOOL, readMeal } from './meal.js'
import { tr } from '../../i18n.js'

export const VOICE_TOOL = {
  name: 'transcribir',
  description: 'Entrega la transcripción del audio.',
  input_schema: {
    type: 'object',
    properties: {
      hay_voz: { type: 'boolean', description: 'false si solo hay silencio, ruido o música.' },
      texto: { type: 'string', maxLength: MAX_INPUT, description: 'Lo que dice la persona, palabra por palabra. Vacío si no hay voz.' },
    },
    required: ['hay_voz', 'texto'],
  },
}

// opts: { apiKey, proxyUrl, model, signal, fetchImpl }. Devuelve los datos de la única herramienta admitida.
async function ask(opts, { system, tool, text, media }) {
  const r = await call({ ...opts, system, messages: [{ role: 'user', text, media }], tools: [tool], only: tool.name })
  const calls = r.toolCalls.filter((c) => c.name === tool.name)
  if (r.toolCalls.length !== 1 || calls.length !== 1) throw new DipasError('bad_response', tr('Gemini no devolvió un resultado que pueda usar.'))
  return calls[0].input
}

export async function transcribe(opts, blob) {
  const out = await ask(opts, { system: AUDIO_PROMPT, tool: VOICE_TOOL, text: 'Transcribe este audio.', media: await toInline(blob, AUDIO_TYPES) })
  const text = out?.hay_voz === true ? cleanText(out.texto, MAX_INPUT) : ''
  if (!text) throw new MediaError(tr('No escuché ninguna orden. Repite la grabación más cerca del micrófono.'))
  return text
}

// caption: lo que escribió el usuario junto a la foto (p. ej. cómo llamar a la carpeta).
export async function readPhoto(opts, blob, caption = '', today = new Date()) {
  const note = cleanText(caption, 500)
  return ask(opts, { system: buildImagePrompt(today), tool: SCHEDULE_TOOL, text: note ? `Clasifica la imagen y, si es un horario, léelo. Nota del usuario: ${note}` : 'Clasifica la imagen y, si es un horario, léelo.', media: await toInline(blob, [SENT_IMAGE]) })
}

// note: lo que la persona añadió («medio plato»). Devuelve el borrador ya validado (meal.js) o lanza MediaError.
export async function estimateMeal(opts, blob, note = '') {
  const said = cleanText(note, 200)
  const out = readMeal(await ask(opts, { system: buildMealPrompt(), tool: MEAL_TOOL, text: said ? `Mira la foto. Nota del usuario: ${said}` : 'Mira la foto.', media: await toInline(blob, [SENT_IMAGE]) }))
  if (!out.ok) throw new MediaError(out.error)
  return out.value
}

// Por qué falló, sin fingir que se leyó. No se pasa a Local: no puede oír ni ver.
export function mediaFailLine(err, kind, via) {
  const end = kind === 'audio' ? ` ${tr('No se transcribió tu audio.')}` : ` ${tr('No se leyó la foto y no se agregó nada.')}`
  if (err instanceof MediaError) return err.message
  if (via === 'proxy' && ['invalid', 'too_large'].includes(err?.kind)) return `${tr('El Gemini compartido no aceptó el archivo: puede que su servidor aún no admita voz ni fotos.')}${end} ${tr('Escríbelo, o guarda tu propia clave en Ajustes.')}`
  if (err?.kind === 'too_large') return `${tr('Gemini no aceptó el archivo por su tamaño.')}${end}`
  return `${err instanceof DipasError ? err.message : tr('Ocurrió un error inesperado con Dipas.')}${end}`
}
