// Rutinas: primero se presentan y luego se pregunta si agregarlas como carpetas. En modo Local no hay
// búsqueda ni IA: solo una plantilla general de gimnasio, y se dice.
//
// wantsRoutine(text): ¿pide que LE DEN una rutina? (la usan también el chat con IA y su salvaguarda)
import { DAY_NAMES } from '../../dates.js'
import { reply, tool } from './edit.js'
import { findDays } from './schedule.js'
import { fold, toInt } from './text.js'

const ROUTINE = /\b(?:rutinas?|plan(?:es)?\s+de\s+(?:entrenamiento|entreno|ejercicios?|gym|gimnasio))\b/
const REQUEST = /\b(?:dame|dime|hazme|haz|hacer(?:me)?|crea(?:me)?|crear(?:me)?|arma(?:me)?|armar(?:me)?|busca(?:me)?|recomienda(?:me)?|recomiendas|sugiere(?:me)?|sugieres|propon(?:me)?|quiero|quisiera|necesito|prepara(?:me)?|disena(?:me)?|genera(?:me)?|planifica(?:me)?|pasame|muestrame|ponme|agrega(?:me)?|ayudame|podrias|puedes|que|cual)\b[^.:;]*$/
const OTHER = /\b(?:mi|mis|esta|esa|la)\s+rutina\b|\bestudios?\b|\b(?:elimina|borra|quita|mueve|pasa|cambia|renombra|agenda|recuerda|tengo|toca|cancela)\w*\b/

export function wantsRoutine(text) {
  const raw = String(text || '').trim()
  if (!raw || raw.length > 400) return false
  const f = fold(raw)
  const m = ROUTINE.exec(f)
  if (!m || OTHER.test(f) || /:\s*\S/.test(raw) || /\n\s*\S/.test(raw) || /\bcarpetas?\b.*\bcon\s+[^,]+,/.test(f)) return false
  return REQUEST.test(f.slice(0, m.index)) || /^\s*[¿¡]?\s*(?:una\s+)?$/.test(f.slice(0, m.index))
}
export const ROUTINE_ASK = '¿La agrego como carpetas, una por día? Responde «sí» o «no».'

// ---------- Plantilla de gimnasio ----------

const GYM = /\b(?:gym|gimnasio|pesas|musculacion|muscul\w*|fuerza|entren\w*|ejercicios?|hipertrofia|brazos?|piernas?|pecho|espalda|gluteos?|fitness|volumen|definicion)\b/
const D = {
  pecho: ['Pecho', ['Press de banca 4×8', 'Press inclinado con mancuernas 3×10', 'Aperturas 3×12', 'Fondos 3×10']],
  espalda: ['Espalda', ['Jalón al pecho 4×10', 'Remo con barra 3×10', 'Remo en polea 3×12', 'Face pull 3×15']],
  pierna: ['Pierna', ['Sentadilla 4×8', 'Prensa 3×10', 'Peso muerto rumano 3×10', 'Elevación de talones 4×15']],
  hombro: ['Hombro', ['Press militar 4×8', 'Elevaciones laterales 3×12', 'Pájaros 3×12', 'Plancha 3×40 s']],
  brazo: ['Brazo', ['Curl con barra 3×10', 'Curl martillo 3×12', 'Extensión de tríceps en polea 3×12', 'Press francés 3×10']],
  cardio: ['Cardio y abdomen', ['Cardio suave 25 min', 'Plancha 3×40 s', 'Crunch 3×15']],
  movilidad: ['Movilidad', ['Caminata 20 min', 'Estiramientos 10 min']],
  superior: ['Tren superior', ['Press de banca 4×8', 'Remo con barra 4×10', 'Press militar 3×10', 'Curl con barra 3×12']],
  inferior: ['Tren inferior', ['Sentadilla 4×8', 'Peso muerto rumano 3×10', 'Zancadas 3×12', 'Elevación de talones 4×15']],
  completo: ['Cuerpo completo', ['Sentadilla 3×10', 'Press de banca 3×10', 'Remo con barra 3×10', 'Plancha 3×40 s']],
  empuje: ['Empuje', ['Press de banca 4×8', 'Press militar 3×10', 'Elevaciones laterales 3×12', 'Extensión de tríceps en polea 3×12']],
  tiron: ['Tirón', ['Jalón al pecho 4×10', 'Remo con barra 3×10', 'Face pull 3×15', 'Curl con barra 3×12']],
}
const FIVE = ['pecho', 'espalda', 'pierna', 'hombro', 'brazo']
const SPLIT = { 1: ['completo'], 2: ['superior', 'inferior'], 3: ['empuje', 'tiron', 'pierna'], 4: ['pecho', 'espalda', 'pierna', 'hombro'], 5: FIVE, 6: [...FIVE, 'cardio'], 7: [...FIVE, 'cardio', 'movilidad'] }
const SPREAD = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] }

export function gymTemplate(text) {
  const f = fold(text)
  const n = /\b(\d|dos|tres|cuatro|cinco|seis|siete)\s+(?:dias|veces)\b/.exec(f)
  const said = findDays(text).days
  const days = said.length ? said : SPREAD[n && toInt(n[1])] || SPREAD[5]
  return days.map((d, i) => { const [name, items] = D[SPLIT[days.length][i]]; return { name, days: [d], items } })
}

const present = (folders) => `En modo Local no busco en la web: esta es una plantilla general de gimnasio, no un plan a tu medida. Ajusta series y pesos a tu nivel.\n${folders.map((f) => `- **${DAY_NAMES[f.days[0]]} · ${f.name}**: ${f.items.join(', ')}`).join('\n')}\n${ROUTINE_ASK}`

export function handleRoutine(text) {
  if (!GYM.test(fold(text))) return reply('En modo Local no busco en la web y solo tengo una plantilla general de gimnasio («rutina de gym de lunes a viernes»). Si ya tienes la tuya, escríbela así: «crea una carpeta Skincare todos los días con limpiar, hidratar y protector solar».')
  const folders = gymTemplate(text)
  return { ask: { kind: 'routine', need: 'confirm', folders }, text: present(folders) }
}

const YES = /^(?:si|sip|claro|dale|ok|okay|vale|ya|bueno|hazlo|perfecto|de\s+acuerdo|por\s+favor|agregal[oa]s?|creal[oa]s?|guardal[oa]s?|si\s+(?:por\s+favor|quiero|dale|claro|agregal[oa]s?|creal[oa]s?|hazlo))$/
export const fillRoutine = (p, c) => (YES.test(c) ? tool('propose_folders', { folders: p.folders }, {}, 'Revisa la tarjeta: desmarca las carpetas o ejercicios que no quieras y confirma.') : null)

// «sí» sin nada pendiente (se recargó o respondió otro motor): solo se retoma la plantilla propia.
export function recentRoutine(messages, c) {
  if (!YES.test(c)) return null
  const list = (messages || []).filter((m) => m.role !== 'notice').slice(-4)
  const last = list.at(-1)
  if (last?.role !== 'assistant' || !/como carpetas[^?]*\?/.test(last.text)) return null
  const asked = list.findLast((m) => m.role === 'user' && wantsRoutine(m.text))
  const folders = asked && gymTemplate(asked.text)
  if (folders && present(folders) === last.text) return fillRoutine({ folders }, c)
  return reply('En modo Local no puedo pasar a carpetas una rutina que no es mía. Pégala con un día por línea, p. ej. «Crea carpetas: Lunes Pecho: press de banca, fondos».')
}
