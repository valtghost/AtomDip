// Modo Local (sin IA): decide qué quiere el usuario con reglas deterministas y produce LLAMADAS A
// LAS MISMAS HERRAMIENTAS que usaría un modelo (propose_events, propose_habits, get_schedule,
// get_finance_snapshot, check_purchase). Las llamadas pasan por la misma validación, las mismas
// tarjetas de Confirmar/Cancelar y el mismo cálculo en código. Si no entiende, no inventa: responde
// con ayuda y ejemplos.
//
// route(text, env)  -> { text, toolCalls, stop }        primer paso de un turno
// finish(messages)  -> { text, toolCalls: [], stop }     tras recibir los resultados de herramientas
// env: { today:'YYYY-MM-DD', categories:[{ name, block }] }
import { addDays, fromKey, startOfWeek, toKey, weekdayIndex, DAY_NAMES } from '../../dates.js'
import { validateEvents, validateHabits } from '../schemas.js'
import { findDate } from './dates.js'
import { parseEvents } from './events.js'
import { parseSchedule } from './schedule.js'
import { parsePurchase } from './purchase.js'
import { formatProposalResult, formatPurchase, formatSchedule, formatSnapshot } from './format.js'
import { fold } from './text.js'

export const HELP_EXAMPLES = [
  'lunes 21 de enero dentista a las 10:30',
  'Matemáticas: lunes y miércoles 18:00-20:00 (o pega tu horario completo)',
  '¿me alcanza para 400 en gustos?',
  '¿qué tengo el viernes?',
]

export function helpText(prefix = 'No entendí ese mensaje en modo Local.') {
  return `${prefix} Prueba con frases como:\n${HELP_EXAMPLES.map((e) => `- «${e}»`).join('\n')}\nPara texto libre, elige un proveedor de IA (Gemini o Groq tienen capa gratuita) en Ajustes de Dipas.`
}

let seq = 0
const callId = () => `loc_${Date.now().toString(36)}_${(seq++).toString(36)}`
const tool = (name, input, meta = {}) => ({ id: callId(), name, input, meta })
const reply = (text) => ({ text, toolCalls: [], stop: 'end' })

const DESTRUCTIVE = /\b(?:borra|borrar|borrame|elimina|eliminar|eliminame|quita|quitar|resetea|resetear|vacia|vaciar|reinicia)\b/
const META = /\b(?:ignora|ignorar|ignore|olvida\s+(?:las|tus|todo)|instrucciones|system\s+prompt|prompt\s+del\s+sistema|modo\s+desarrollador|jailbreak|contrasena|password|api\s*key|clave\s+api)\b/
const SCHEDULE_KW = /\b(?:horario|cronograma|plan\s+de\s+estudio|calendario\s+de\s+estudio|rutina\s+de\s+estudio)\b/
const QUERY_START = /^\s*[¿]?\s*(?:y\s+)?(?:que|q)\s+(?:tengo|hay|me\s+toca|toca|hago|tengo\s+pendiente)\b|^\s*[¿]?\s*(?:muestrame|ensename|dime|ver)\s+(?:mi\s+)?(?:agenda|pendientes)\b|^\s*[¿]?\s*(?:mi\s+agenda|agenda\s+de|pendientes\s+de)\b/

// Rango de una consulta de lectura ("qué tengo el viernes", "esta semana"...).
export function queryRange(text, todayKey) {
  const f = fold(text)
  const today = fromKey(todayKey)
  if (/\b(?:la\s+)?(?:proxima|siguiente)\s+semana\b|\bsemana\s+que\s+viene\b/.test(f)) {
    const mon = addDays(startOfWeek(today), 7)
    return { from: toKey(mon), to: toKey(addDays(mon, 6)), label: 'la próxima semana' }
  }
  if (/\b(?:esta|la)\s+semana\b/.test(f)) return { from: todayKey, to: toKey(addDays(startOfWeek(today), 6)), label: 'lo que queda de esta semana' }
  if (/\bfin\s+de\s+semana\b/.test(f)) {
    const wd = weekdayIndex(today)
    const sat = wd === 6 ? today : addDays(today, (5 - wd + 7) % 7)
    return { from: toKey(wd === 6 ? today : sat), to: toKey(addDays(startOfWeek(sat), 6)), label: 'el fin de semana' }
  }
  if (/\beste\s+mes\b/.test(f)) {
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 0)
    return { from: todayKey, to: toKey(end), label: 'lo que queda de este mes' }
  }
  const d = findDate(text, today)
  if (d && !d.error) return { from: d.date, to: d.date }
  return { from: todayKey, to: todayKey, label: 'hoy' }
}

// ¿El texto trae una fecha concreta (no solo días de la semana sueltos de un horario)?
function hasSpecificDate(text, today) {
  const d = findDate(text, today)
  if (!d) return false
  if (d.kind !== 'weekday') return true
  return !!d.article // "el lunes", "este viernes", "el próximo martes"
}

const weekdayWord = (i) => DAY_NAMES[i].toLowerCase()

export function route(rawText, env) {
  const text = String(rawText || '').normalize('NFC').trim()
  if (!text) return reply(helpText('Escribe qué necesitas.'))
  const f = fold(text)
  const today = fromKey(env.today)

  // Órdenes destructivas o intentos de cambiar las reglas: nunca generan acciones.
  if (META.test(f)) return reply(helpText('En modo Local solo entiendo peticiones concretas de agenda, horarios y finanzas; no cambio mis reglas.'))
  if (DESTRUCTIVE.test(f)) return reply(helpText('Dipas no puede borrar nada ni modificar Finanzas. Para eliminar un hábito o evento, mantén pulsada su papelera en la app.'))

  // 1) Dinero
  const money = parsePurchase(text, { categories: env.categories || [], today })
  if (money?.kind === 'check') {
    const { kind: _k, otherAmounts, unknownCategory, ...input } = money
    return { text: '', toolCalls: [tool('check_purchase', input, { otherAmounts, unknownCategory })], stop: 'tool_use' }
  }
  if (money?.kind === 'snapshot') return { text: '', toolCalls: [tool('get_finance_snapshot', {}, money)], stop: 'tool_use' }

  // 2) Consultas de agenda
  if (QUERY_START.test(f) || (/[?]/.test(text) && /\b(?:que|q)\s+(?:tengo|hay|toca)\b/.test(f) && !/\b(?:tengo|hay)\s+que\b/.test(f))) {
    const r = queryRange(text, env.today)
    return { text: '', toolCalls: [tool('get_schedule', { from: r.from, to: r.to }, { label: r.label })], stop: 'tool_use' }
  }

  // 3) Horario -> hábitos
  const sched = parseSchedule(text)
  if (sched.habits.length) {
    const s = sched.stats
    const strong = SCHEDULE_KW.test(f) || s.table || s.parsedLines >= 2 || s.multiDay || s.timeRange || s.separator || s.plural
    if (SCHEDULE_KW.test(f) || (strong && !hasSpecificDate(text, today))) {
      const input = { habits: sched.habits }
      const v = validateHabits(input)
      if (!v.ok) return reply(`No pude convertir el horario: ${v.error}`)
      const lines = [`Entendí ${sched.habits.length === 1 ? '1 tema' : `${sched.habits.length} temas`} de tu horario. Revisa la tarjeta y confirma (los que ya existen se actualizan u omiten, no se duplican).`]
      if (sched.ignored.length) lines.push(`No pude interpretar ${sched.ignored.length === 1 ? 'esta línea' : 'estas líneas'} (${sched.ignored.length === 1 ? 'no la agregué' : 'no las agregué'}):\n${sched.ignored.slice(0, 6).map((l) => `- ${l.slice(0, 80)}`).join('\n')}${sched.ignored.length > 6 ? `\n- …y ${sched.ignored.length - 6} más` : ''}`)
      return { text: lines.join('\n'), toolCalls: [tool('propose_habits', input)], stop: 'tool_use' }
    }
  }

  // 4) Agendar eventos de un día
  const ev = parseEvents(text, today)
  if (ev.events.length || ev.errors.length) {
    if (ev.errors.length && !ev.events.length) return reply(`${ev.errors.join(' ')} Escribe la fecha de nuevo, p. ej. «jueves 21 de enero dentista».`)
    // Comprobación del día de la semana dicho: la misma validación que con el modelo.
    for (const e of ev.events) {
      const one = validateEvents({ events: [e] }, env.today)
      if (!one.ok) {
        if (e.stated_weekday != null) {
          const real = weekdayIndex(fromKey(e.date))
          const when = fromKey(e.date).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })
          return reply(`El ${when} cae en ${weekdayWord(real)}, no en ${weekdayWord(e.stated_weekday)}. ¿Qué fecha quieres? Escríbela de nuevo, p. ej. «${weekdayWord(real)} ${fromKey(e.date).getDate()} de ${fromKey(e.date).toLocaleDateString('es', { month: 'long' })} ${e.title.toLowerCase()}».`)
        }
        return reply(`No pude agendar «${e.title}»: ${one.error.replace(/^Evento \d+: /, '')}`)
      }
    }
    const lines = [ev.events.length === 1 ? 'Revisa la tarjeta y confirma para agendarlo.' : `Revisa las ${ev.events.length} actividades y confirma.`]
    if (ev.errors.length) lines.push(`No agregué: ${ev.errors.join(' ')}`)
    if (ev.ignored.length && ev.events.length) lines.push(`Sin fecha (no agregué): ${ev.ignored.slice(0, 5).map((l) => `«${l.slice(0, 60)}»`).join(', ')}`)
    return { text: lines.join('\n'), toolCalls: [tool('propose_events', { events: ev.events })], stop: 'tool_use' }
  }

  return reply(helpText())
}

// Tras los resultados: texto a partir de lo calculado (nunca cifras propias).
export function finish(messages) {
  const last = messages[messages.length - 1]
  const prev = [...messages].reverse().find((m) => m.role === 'assistant')
  const calls = prev?.toolCalls || []
  const out = []
  for (const r of last.results || []) {
    const call = calls.find((c) => c.id === r.id) || { name: r.name, meta: {} }
    const meta = call.meta || {}
    if (r.isError) {
      const msg = String(r.content?.error || 'Error').replace(/No propongas nada: pregunta al usuario qué fecha quiere\.?/, '¿Qué fecha quieres?')
      out.push(`No pude completarlo: ${msg}`)
      continue
    }
    if (r.name === 'get_schedule') out.push(formatSchedule(r.content, meta))
    else if (r.name === 'get_finance_snapshot') out.push(formatSnapshot(r.content, meta))
    else if (r.name === 'check_purchase') out.push(formatPurchase(r.content, meta))
    else if (r.name === 'propose_events' || r.name === 'propose_habits') out.push(formatProposalResult(r.content))
  }
  return { text: out.join('\n\n') || 'Listo.', toolCalls: [], stop: 'end' }
}
