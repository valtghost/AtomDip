// De la foto de un horario a la tarjeta de carpetas (lógica pura).
//
// Lo que devuelve el modelo es DATO NO CONFIABLE, igual que lo escrito en la foto. La regla «si no es un horario, no se
// agrega nada» se cumple aquí y no solo en el prompt: el turno de la foto ofrece una única herramienta, que no propone
// nada, y solo con `es_horario: true` se arma una tarjeta. Como toda carpeta, se vuelve a validar al confirmar.
import { isValidKey } from '../../dates.js'
import { MAX_SUBTASK_NAME, MAX_SUBTASKS } from '../../folders.js'
import { padTime, untilText } from '../../times.js'
import { isInstructionTitle } from '../local/titles.js'
import { checkDate, cleanText, MAX_FOLDERS, MAX_TITLE, normName, validateFolders } from '../schemas.js'
import { buildFoldersProposal } from '../tools.js'
import { tr, trn, quoted } from '../../i18n.js'

export const MAX_BLOCKS = 60

export const SCHEDULE_TOOL = {
  name: 'leer_horario',
  description: 'Entrega el resultado de mirar la foto. Primero clasifica (es_horario). Solo si es true, rellena los bloques.',
  input_schema: {
    type: 'object',
    properties: {
      es_horario: { type: 'boolean', description: 'true solo si la imagen es un horario, un cronograma o una malla académica o de turnos. Ante la duda, false.' },
      que_es: { type: 'string', maxLength: 40, description: 'Qué muestra la imagen en 2-5 palabras, p. ej. "un recibo", "un horario de clases".' },
      nombre: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre corto para la carpeta, p. ej. "Horario ISIL". Nunca el nombre ni el código de una persona.' },
      bloques: {
        type: 'array',
        maxItems: MAX_BLOCKS,
        description: 'Una entrada por materia y hora. Si se repite a la misma hora en varios días, una sola con todos sus días; si cambia la hora, otra entrada.',
        items: {
          type: 'object',
          properties: {
            materia: { type: 'string', maxLength: MAX_SUBTASK_NAME, description: 'Materia, curso o actividad tal como se lee, sin el docente.' },
            dias: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: '0 = lunes … 6 = domingo. Vacío si no se ve el día.' },
            fecha: { type: 'string', description: 'YYYY-MM-DD, solo si es de una fecha concreta (cronograma) y no se repite cada semana.' },
            inicio: { type: 'string', description: 'HH:MM de 24 h. Omítelo si no se lee.' },
            fin: { type: 'string', description: 'HH:MM de 24 h. Omítelo si no se lee.' },
            lugar: { type: 'string', maxLength: 20, description: 'Aula, si aparece.' },
            hora_dudosa: { type: 'boolean', description: 'true si la hora no se lee bien o no queda claro si es a. m. o p. m.' },
            nombre_dudoso: { type: 'boolean', description: 'true si el nombre o el día no se leen con seguridad.' },
          },
          required: ['materia', 'dias'],
        },
      },
      incompleto: { type: 'boolean', description: 'true si hay partes cortadas, ilegibles o que no cupieron.' },
    },
    required: ['es_horario', 'que_es'],
  },
}

// Lo que dice el modelo que es la foto acaba en el chat: solo unas pocas palabras, sin enlaces ni signos.
export const what = (raw) => {
  const s = cleanText(raw, 60).replace(/[.!]+$/, '')
  return /^(?:un(?:a|os|as)?|an?) [\p{L}\d ,-]{2,40}$/iu.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : ''
}
export function rejectText(raw) {
  const w = what(raw)
  return w ? tr('Veo {what}, no un horario, así que no agrego nada. Mándame la foto de tus clases, turnos o cronograma y lo ordenamos.', { what: w }) : tr('Esto no es un horario, así que no agrego nada. Mándame la foto de tus clases, turnos o cronograma y lo ordenamos.')
}

const quote = (names, max) => { const u = [...new Set(names)]; return u.slice(0, max).map((n) => quoted(n)).join(', ') + (u.length > max ? tr(' y {n} más', { n: u.length - max }) : '') }

// Nombre de la subtarea con lo que quepa: «Cálculo · A301 (hasta las 10:00)».
function subName(name, place, end) {
  const tail = end ? ` (${untilText(end.replace(/^0/, ''))})` : ''
  const spot = place && name.length + place.length + 3 + tail.length <= MAX_SUBTASK_NAME ? ` · ${place}` : ''
  return `${name.slice(0, MAX_SUBTASK_NAME - tail.length - spot.length).trim()}${spot}${tail}`
}

// -> { type: 'reject' | 'ask', text } | { type: 'proposal', text, proposal }
export function readSchedule(input, habits, todayKey) {
  if (!input || typeof input !== 'object' || input.es_horario !== true) return { type: 'reject', text: rejectText(input?.que_es) }
  const all = Array.isArray(input.bloques) ? input.bloques : []
  const days = new Map() // '0'…'6' o una fecha -> subtareas
  const seen = new Set()
  const noDay = []
  const noTime = []
  let past = 0
  let cut = all.length > MAX_BLOCKS
  let sessions = 0
  for (const b of all.slice(0, MAX_BLOCKS)) {
    const name = cleanText(b?.materia, MAX_SUBTASK_NAME)
    if (!name) continue
    let when = []
    if (isValidKey(b.fecha)) {
      if (b.fecha < todayKey) { past++; continue } // un día cerrado no se reescribe
      if (!checkDate(b.fecha, todayKey)) when = [b.fecha]
    } else if (Array.isArray(b.dias)) when = [...new Set(b.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].map(String)
    if (!when.length) { noDay.push(name); continue }
    const time = padTime(b.inicio)
    const end = padTime(b.fin)
    // De madrugada casi nunca hay clase: suele ser una hora de la tarde mal leída.
    const assumed = !!time && (b.hora_dudosa === true || time < '05:00')
    const place = cleanText(b.lugar, 20)
    for (const day of when) {
      const id = `${day}|${normName(name)}|${time}`
      if (seen.has(id)) continue
      seen.add(id)
      const list = days.get(day) || []
      if (list.length >= MAX_SUBTASKS) { cut = true; continue }
      list.push({ name: subName(name, place, time && end > time ? end : ''), time, ...(assumed ? { assumed } : {}), ...(b.nombre_dudoso === true ? { doubt: true } : {}) })
      days.set(day, list)
      if (!time) noTime.push(name)
    }
  }
  const order = [...days.keys()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)) // los días de la semana y luego las fechas
  if (order.length > MAX_FOLDERS) cut = true
  const kept = order.slice(0, MAX_FOLDERS)

  if (!kept.length) {
    if (noDay.length) return { type: 'ask', text: tr('Reconozco el horario, pero no qué día va cada cosa: {names}. Dime los días y las horas, y te preparo la carpeta.', { names: quote(noDay, 20) }) }
    if (past) return { type: 'ask', text: tr('Todas las fechas de este cronograma ya pasaron, y un día cerrado no se reescribe. Si tienes el siguiente, mándamelo.') }
    return { type: 'ask', text: tr('Parece un horario, pero no logro leer lo que dice. Prueba con una foto más nítida, de frente y con buena luz.') }
  }
  const title = cleanText(input.nombre, MAX_TITLE)
  const v = validateFolders({
    folders: kept.map((d) => ({ name: title && !isInstructionTitle(title) ? title : tr('Horario'), items: days.get(d), ...(d.length === 1 ? { days: [Number(d)] } : { date: d }) })),
  }, todayKey)
  if (!v.ok) return { type: 'ask', text: tr('Leí el horario, pero algo no cuadra y prefiero no adivinar. Prueba con una foto más nítida o escríbemelo.') }
  const proposal = buildFoldersProposal(v.value, habits)
  // Sin hora legible: queda vacía y a la vista, para ponerla en la tarjeta.
  proposal.items = proposal.items.map((i) => ({ ...i, subs: i.subs.map((s) => ({ ...s, time: s.time || '' })) }))
  sessions = v.value.reduce((n, f) => n + f.items.length, 0)
  const text = [
    tr('Leí {sessions} en {days}. Revísalas en la tarjeta antes de confirmar: puedes desmarcar o cambiar la hora.', { sessions: trn(sessions, '{n} sesión', '{n} sesiones'), days: trn(kept.length, '{n} día', '{n} días') }),
    noTime.length && tr('Sin hora legible: {names}. Quedan sin hora si no la pones.', { names: quote(noTime, 5) }),
    noDay.length && tr('No vi el día de {names}: no va en la tarjeta. Dímelo después y lo agregamos.', { names: quote(noDay, 5) }),
    past > 0 && trn(past, 'Dejé fuera {n} fecha que ya pasó.', 'Dejé fuera {n} fechas que ya pasaron.'),
    cut && tr('La foto traía más de lo que cabe en una tarjeta: mándame el resto en otra foto.'),
    input.incompleto === true && !cut && tr('Hay partes que no se leen: compara con el original.'),
  ].filter(Boolean).join(' ')
  return { type: 'proposal', text, proposal }
}

