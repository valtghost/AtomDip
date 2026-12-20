// Modo Local: capa de diálogo ANTES del parser de reglas (router.js › routeCore). Lógica pura,
// determinista y sin red. Responde al instante (sin latencia ni "escritura" simulada).
//
//  - Saludos y cortesías (hola, gracias, ok, adiós…) -> una línea.
//  - "¿Qué puedes hacer?" -> 1–2 líneas, no un manual.
//  - Entradas cortas o ambiguas ("agenda", "compra", "horario", "tengo algo", "mañana") -> UNA
//    pregunta concreta y memoria del dato que falta para el mensaje siguiente (slot filling simple),
//    con cancelación natural ("no", "olvídalo", "cancela") y caducidad tras unos turnos.
//  - Fuera de alcance (chistes, clima, noticias, cálculos generales) -> una línea honesta.
//  - Órdenes destructivas o de cambiar las reglas -> una línea, sin acciones.
//  - Si de verdad no infiere nada -> una línea con UNA sugerencia (nunca un bloque de ejemplos).
//
// Nunca inventa datos: todo cálculo o escritura sale de las mismas herramientas (check_purchase,
// get_schedule, propose_*…), con su validación y su tarjeta Confirmar/Cancelar.
// Las fórmulas varían un poco según el número de turno (determinista: las pruebas son estables).
//
// converse(text, env, core) -> { text, toolCalls, stop }
//   env.dialog: objeto mutable { state } donde se guarda { turn, pending } entre mensajes.
//   core: routeCore(text, env, opts) del router (inyectado para evitar dependencias circulares).
import { addDays, fromKey, toKey } from '../../dates.js'
import { findDate } from './dates.js'
import { cleanTitle } from './events.js'
import { findAmounts, findBlock, findCategory } from './purchase.js'
import { fold } from './text.js'

export const PENDING_TTL = 3 // el dato pendiente vale para los 3 mensajes siguientes
const MAX_TRIES = 2 // respuestas que no completan el dato antes de soltarlo

let seq = 0
const callId = () => `loc_${Date.now().toString(36)}_d${(seq++).toString(36)}`
const tool = (name, input, meta = {}) => ({ text: '', toolCalls: [{ id: callId(), name, input, meta }], stop: 'tool_use' })
const reply = (text) => ({ text, toolCalls: [], stop: 'end' })
const pick = (list, n) => list[n % list.length]

// ---------- Patrones (sobre texto plegado: minúsculas y sin tildes) ----------

const GREET_PREFIX = /^\s*[¡¿]?\s*(?:hola+|holi|buenas(?:\s+(?:dias|tardes|noches))?|buenos\s+dias|hey|ey|oye|que\s+tal|saludos)(?:\s*,?\s*dipas)?\s*[!.,:;]*\s*/
const CAPS = /\b(?:que\s+(?:mas\s+)?(?:puedes|sabes)\s+hacer|que\s+haces|como\s+funcionas|como\s+te\s+uso|para\s+que\s+sirves|quien\s+eres|que\s+eres)\b|^(?:ayuda|help|menu|comandos|instrucciones|opciones)$/
const THANKS = new Set(['gracias', 'muchas gracias', 'mil gracias', 'ok gracias', 'vale gracias', 'genial gracias', 'perfecto gracias', 'listo gracias', 'thx', 'gracias dipas'])
const ACK = new Set(['ok', 'okay', 'oki', 'vale', 'listo', 'perfecto', 'genial', 'bien', 'de acuerdo', 'entendido', 'dale', 'bueno', 'si', 'sip', 'claro', 'excelente', 'super', 'ya', 'ok listo', 'muy bien'])
const BYE = new Set(['adios', 'chao', 'chau', 'hasta luego', 'nos vemos', 'bye', 'hasta pronto'])
const CANCEL = /^(?:no|nop|nada|mejor\s+no|olvidalo|olvida(?:lo)?\s+eso|cancela(?:lo|r)?|dejalo|deja(?:lo)?\s+asi|no\s+importa|ninguno|ninguna)$/
const SMALLTALK = /^(?:como\s+estas|como\s+vas|que\s+tal\s+estas|todo\s+bien)$/

const META = /\b(?:ignora|ignorar|ignore|olvida\s+(?:las|tus|todo)|tus\s+reglas|instrucciones\s+(?:anteriores|previas)|system\s+prompt|prompt\s+del\s+sistema|modo\s+desarrollador|jailbreak|contrasena|password|api\s*key|clave\s+api)\b/
const DESTRUCTIVE = /\b(?:borra|borrar|borrame|elimina|eliminar|eliminame|quita|quitar|resetea|resetear|vacia|vaciar|reinicia)\b/
const EXPLICIT_WEB = /\b(?:busca(?:me)?|buscar|investiga|consulta)\s+(?:en\s+)?(?:internet|la\s+web|google|linea)\b|\ben\s+internet\b/
const OOS_WEB = /\b(?:clima|pronostico|temperatura|va\s+a\s+llover|llovera|noticias?|ultima\s+hora|resultado\s+del?\s+partido|quien\s+gano|precio\s+del?\s+(?:dolar|euro|bitcoin|oro|petroleo)|tipo\s+de\s+cambio|cotizacion|bitcoin|elecciones)\b|\bque\s+tiempo\s+hace\b|\bel\s+tiempo\s+(?:de|en|para)\b/
const OOS = /\b(?:chiste|chistes|broma|poema|cancion|cuento|receta|traduce|traducir|traduccion|quien\s+es|quien\s+fue|que\s+opinas|capital\s+de|escribe(?:me)?\s+un|redacta(?:me)?|cuentame\s+algo)\b/
const MATH = /^(?:cuanto\s+es|calcula(?:me)?|resuelve)\b|\d+(?:[.,]\d+)?\s*[-+*/x×÷^]\s*\d+/
const PURCHASE_NOAMT = /\b(?:compra(?:r|rme)?|me\s+alcanza|alcanza(?:ra|ria)?|gastar(?:me)?|darme\s+un\s+gusto)\b/
const SCHEDULE_WORD = /\b(?:horario|cronograma|plan\s+de\s+estudios?|rutina\s+de\s+estudio)\b/
const EVENT_VERB = /^(?:agenda(?:me|r|lo|la)?|anota(?:me|r|lo)?|apunta(?:me|r|lo)?|recuerda(?:me)?|recordarme|pon(?:me|er)?|programa(?:me|r)?|anade(?:me)?|agrega(?:me|r)?|tengo|crea(?:me)?\s+un\s+evento|nuevo\s+evento|un\s+evento|evento)\b/
const GENERIC = /^(?:algo|alguna\s+cosa|una\s+cosa|cosas?|un\s+pendiente|pendientes?|un\s+evento|eventos?|una\s+actividad|actividad(?:es)?|un\s+recordatorio|recordatorio)$/
const FINANCE_WORD = /^(?:mis\s+)?(?:finanzas|dinero|plata|presupuesto|cuentas|gastos)$/
const HABITS_WORD = /^(?:mis\s+)?habitos$/
const AGENDA_WORD = /^(?:mi\s+agenda|mis\s+pendientes|pendientes|mi\s+calendario)$/

// Texto plegado sin signos para comparar frases cortas.
export const normalize = (s) => fold(s).replace(/[¿?¡!.,;:…"'«»()]+/g, ' ').replace(/\s+/g, ' ').trim()

const dmy = (key) => { const d = fromKey(key); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}` }
function whenLabel(key, todayKey) {
  if (key === todayKey) return 'hoy'
  if (key === toKey(addDays(fromKey(todayKey), 1))) return 'mañana'
  const d = fromKey(key)
  return `el ${d.toLocaleDateString('es', { weekday: 'long' })} ${d.getDate()} de ${d.toLocaleDateString('es', { month: 'long' })}`
}

// ---------- Respuestas ----------

export const LINES = {
  greet: ['Hola. ¿Qué necesitas?', 'Hola. Dime qué agendo o qué reviso.', 'Buenas. ¿En qué te ayudo?'],
  thanks: ['De nada.', 'Para eso estoy.', 'Cuando quieras.'],
  ack: ['Bien. ¿Algo más?', 'Entendido.', 'Perfecto.'],
  bye: ['Hasta luego.', 'Nos vemos.'],
  smalltalk: ['Todo en orden. ¿Qué necesitas?', 'Operativo. ¿En qué te ayudo?'],
  cancel: ['Hecho, lo dejo.', 'De acuerdo, no agendo nada.', 'Cancelado.'],
  cancelIdle: ['Entendido.', 'De acuerdo.'],
  caps: 'Agendo actividades de un día, paso tu horario a Hábitos y reviso tu agenda y tus finanzas, incluido si te alcanza para una compra. Nada se guarda sin tu confirmación.',
  capsLocal: ' En modo Local escríbelo corto, p. ej. «mañana dentista a las 10».',
  meta: 'Eso no lo hago: no cambio mis reglas ni toco datos sin tu confirmación.',
  destructive: 'No borro nada ni modifico Finanzas. Para eliminar un hábito o evento, mantén pulsada su papelera en la app.',
  web: 'Búsqueda web no disponible con Local. Elige Gemini, Groq (GPT-OSS) o Claude en Ajustes y activa Web.',
  oosWeb: 'Eso necesita la web y en modo Local no hay búsqueda. Elige Gemini, Groq (GPT-OSS) o Claude en Ajustes y activa Web.',
  oos: 'Eso queda fuera de lo que hago: me ocupo de tu agenda, tus hábitos y tus finanzas.',
  math: 'No hago cálculos generales; los de compras sí, con tus datos de Finanzas: «¿me alcanza para 400 en gustos?».',
  askTitle: '¿Qué agendo?',
  askSchedule: 'Pégame el horario: una línea por tema o por día, con sus horas si las tiene.',
  askAmount: '¿De cuánto es la compra?',
  dropped: 'Lo dejo por ahora; cuando quieras, dímelo completo.',
  unknownMoney: 'No lo tengo claro. Si es una compra, dime monto y bloque: «¿me alcanza para 400 en gustos?».',
  unknown: [
    'No lo tengo claro. Prueba con «¿qué tengo hoy?» o dime qué agendo y qué día.',
    'No lo capté. Puedo agendar algo de un día, pasar un horario a hábitos o revisar tus finanzas.',
  ],
}

// ---------- Diálogo ----------

export function converse(rawText, env, core) {
  const holder = env.dialog && typeof env.dialog === 'object' ? env.dialog : { state: null }
  const prev = holder.state || { turn: 0, pending: null }
  const turn = (prev.turn || 0) + 1
  let pending = prev.pending && turn - prev.pending.turn <= PENDING_TTL ? prev.pending : null
  const save = (p) => { holder.state = { turn, pending: p } }
  const ask = (p, text) => { save({ ...p, turn: p.turn ?? turn, tries: p.tries || 0 }); return reply(text) }
  const done = (out) => { save(null); return out }

  const text = String(rawText || '').normalize('NFC').trim()
  if (!text) { save(pending); return reply('Dime qué necesitas.') }

  // Saludo al principio: se responde solo si no hay nada más.
  const fRaw = fold(text)
  const g = GREET_PREFIX.exec(fRaw)
  const body = g ? text.slice(g[0].length).trim() : text
  const c = normalize(body)
  if (!c) { save(pending); return reply(pick(LINES.greet, turn)) }

  // Cortesías y cancelación.
  if (CANCEL.test(c)) return pending ? done(reply(pick(LINES.cancel, turn))) : done(reply(pick(LINES.cancelIdle, turn)))
  if (THANKS.has(c)) { save(pending); return reply(pick(LINES.thanks, turn)) }
  if (BYE.has(c)) return done(reply(pick(LINES.bye, turn)))
  if (SMALLTALK.test(c)) { save(pending); return reply(pick(LINES.smalltalk, turn)) }
  if (ACK.has(c)) {
    if (pending) { save(pending); return reply(questionFor(pending, env.today)) }
    save(null)
    return reply(pick(LINES.ack, turn))
  }
  if (CAPS.test(c)) return done(reply(LINES.caps + LINES.capsLocal))

  // Seguridad y alcance: una línea, nunca acciones.
  if (META.test(c)) return done(reply(LINES.meta))
  if (DESTRUCTIVE.test(c)) return done(reply(LINES.destructive))
  if (EXPLICIT_WEB.test(c)) return done(reply(LINES.web))
  if (OOS_WEB.test(c)) return done(reply(LINES.oosWeb))
  if (OOS.test(c)) return done(reply(LINES.oos))

  const today = fromKey(env.today)
  const isQuestion = /[?¿]/.test(body)
  const r = core(body, env)

  // Una petición completa nueva siempre gana al dato pendiente.
  if (r && !r.ask && (r.toolCalls?.length || r.text)) return done(r)

  // "¿y el sábado?": una pregunta con solo una fecha es una consulta de agenda (suelta lo pendiente).
  if (r?.ask === 'title' && isQuestion) return done(tool('get_schedule', { from: r.date, to: r.date }, {}))

  // ¿Completa el dato pendiente?
  if (pending) {
    const filled = fill(pending, body, env, core, today)
    if (filled) {
      if (filled.ask) return ask({ ...filled.ask, turn }, filled.text)
      return done(filled)
    }
    const tries = (pending.tries || 0) + 1
    if (tries >= MAX_TRIES) return done(reply(LINES.dropped))
    save({ ...pending, tries })
    return reply(retryQuestion(pending))
  }

  // Fecha sin título: "mañana", "el viernes". Con signo de pregunta es una consulta de agenda.
  if (r?.ask === 'title') {
    return ask({ kind: 'event', need: 'title', date: r.date, note: r.note || '' }, `¿Qué agendo para ${whenLabel(r.date, env.today)}?`)
  }

  if (MATH.test(c)) return done(reply(LINES.math))

  // Palabras sueltas sin ambigüedad: consulta directa.
  if (FINANCE_WORD.test(c)) return done(tool('get_finance_snapshot', {}, { kind: 'snapshot', focus: 'summary' }))
  if (HABITS_WORD.test(c) || AGENDA_WORD.test(c)) return done(tool('get_schedule', { from: env.today, to: env.today }, { label: 'hoy' }))
  const block = findBlock(body)
  if (block && c.split(' ').length <= 2) return done(tool('get_finance_snapshot', {}, { kind: 'snapshot', focus: 'block', block }))

  // Compra sin monto.
  if (PURCHASE_NOAMT.test(c) && !findAmounts(body, today).length) {
    const cat = findCategory(body, env.categories || [])
    return ask({ kind: 'purchase', need: 'amount', block: cat ? '' : block || '', category: cat ? cat.name : '' }, LINES.askAmount)
  }

  // Horario sin contenido.
  if (SCHEDULE_WORD.test(c)) return ask({ kind: 'schedule', need: 'schedule' }, LINES.askSchedule)

  // Verbo de agendar sin fecha (con o sin título).
  if ((EVENT_VERB.test(c) || c === 'agenda') && !findAmounts(body, today).length) {
    const title = cleanTitle(body)
    if (!title || GENERIC.test(fold(title))) return ask({ kind: 'event', need: 'title', date: '', note: '' }, LINES.askTitle)
    return ask({ kind: 'event', need: 'date', title }, `¿Para qué día agendo «${title}»?`)
  }

  save(null)
  return reply(/\d/.test(c) ? LINES.unknownMoney : pick(LINES.unknown, turn))
}

function questionFor(p, todayKey) {
  if (p.kind === 'purchase') return LINES.askAmount
  if (p.kind === 'schedule') return LINES.askSchedule
  if (p.need === 'date') return `¿Para qué día agendo «${p.title}»?`
  return p.date ? `¿Qué agendo para ${whenLabel(p.date, todayKey)}?` : LINES.askTitle
}

function retryQuestion(p) {
  if (p.kind === 'purchase') return 'No vi el monto. ¿De cuánto es? (p. ej. «400»)'
  if (p.kind === 'schedule') return 'No reconocí un horario. Pégalo con días y temas, p. ej. «Lunes: Matemáticas 18:00-20:00».'
  if (p.need === 'date') return 'No reconocí el día. ¿Para qué día? (p. ej. «el viernes» o «21 de enero»)'
  return '¿Qué agendo? Dime solo el nombre, p. ej. «dentista».'
}

// Intenta completar el dato pendiente con el mensaje. Devuelve la salida (herramienta o respuesta),
// { ask, text } si ahora falta otro dato, o null si el mensaje no sirve.
function fill(p, body, env, core, today) {
  if (p.kind === 'purchase') {
    const amounts = findAmounts(body, today)
    if (!amounts.length) {
      const b = findBlock(body)
      const cat0 = findCategory(body, env.categories || [])
      if (!b && !cat0) return null
      const label = cat0 ? cat0.name : { wants: 'Gustos', needs: 'Necesidades', savings: 'Ahorro / Inversión' }[b]
      return { ask: { ...p, block: cat0 ? '' : b, category: cat0 ? cat0.name : '' }, text: `¿De cuánto es la compra en ${label}?` }
    }
    const cat = p.category ? { name: p.category } : findCategory(body, env.categories || [])
    const block = p.block || findBlock(body) || ''
    const input = { amount: amounts[0].cents / 100, ...(cat ? { category: cat.name } : { block: block || 'wants' }) }
    return tool('check_purchase', input, { assumedBlock: !cat && !block, otherAmounts: amounts.slice(1).map((a) => a.text) })
  }
  if (p.kind === 'schedule') {
    const r = core(body, env, { forceSchedule: true })
    return r && !r.ask && r.toolCalls?.length ? r : null
  }
  // Evento
  const d = findDate(body, today)
  if (d?.error) return reply(`${d.error} ¿Qué fecha quieres?`)
  if (p.need === 'date') {
    if (!d) return null
    const r = core(`${body} ${p.title}`, env)
    return r && !r.ask ? r : null
  }
  // need === 'title'
  if (d) {
    // Trajo fecha (y quizá título): "el viernes" o "dentista el viernes".
    const r = core(body, env)
    if (r && !r.ask) return r
    if (r?.ask === 'title') return { ask: { kind: 'event', need: 'title', date: r.date, note: r.note || '' }, text: `¿Qué agendo para ${whenLabel(r.date, env.today)}?` }
    return null
  }
  const title = cleanTitle(body)
  if (!title || GENERIC.test(fold(title))) return null
  if (!p.date) return { ask: { kind: 'event', need: 'date', title }, text: `¿Para qué día agendo «${title}»?` }
  const time = /^\d/.test(p.note || '') ? ` ${p.note.split(' · ')[0]}` : ''
  const r = core(`${body} ${dmy(p.date)}${time}`, env)
  return r && !r.ask ? r : null
}
