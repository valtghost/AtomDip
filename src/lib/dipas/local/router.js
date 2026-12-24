// Modo Local (sin IA): decide qué quiere el usuario con reglas deterministas y produce LLAMADAS A
// LAS MISMAS HERRAMIENTAS que usaría un modelo (propose_events, propose_habits, get_schedule,
// get_finance_snapshot, check_purchase). Las llamadas pasan por la misma validación, las mismas
// tarjetas de Confirmar/Cancelar y el mismo cálculo en código. Si no entiende, no inventa.
//
// Antes de este parser va la capa de diálogo (dialog.js): saludos, dudas, preguntas de seguimiento
// con memoria del dato que falta, fuera de alcance. Aquí queda routeCore():
//
// routeCore(text, env, opts) -> { text, toolCalls, stop }      entendido (herramienta o respuesta)
//                             | { ask: 'title', date, note }   hay fecha pero falta qué agendar
//                             | null                           no reconoce nada
// route(text, env)  -> { text, toolCalls, stop }        primer paso de un turno (diálogo + parser)
// finish(messages)  -> { text, toolCalls: [], stop }     tras recibir los resultados de herramientas
// env: { today:'YYYY-MM-DD', tags:[{ name, block }], habits:[hábitos del store], currency, dialog,
//        last:[lo último mencionado en el chat, ver context.js], fixedIncomes:[los de Finanzas],
//        fixedExpenses:[los de Finanzas], investments y debts:[{ id, name } activas], recentIncome:{ amount, total, description }|null (spending.js),
//        recent:[mensajes anteriores del chat], month: periodo en curso de Estadísticas,
//        monthDue: mes terminado sin cerrar o '' }
import { addDays, fromKey, startOfWeek, toKey, weekdayIndex, DAY_NAMES } from '../../dates.js'
import { validateEvents, validateHabits } from '../schemas.js'
import { findDate } from './dates.js'
import { parseEvents } from './events.js'
import { parseSchedule } from './schedule.js'
import { parsePurchase } from './purchase.js'
import { formatDebts, formatFinanceMonth, formatInvestments, formatMonth, formatPlan, formatProposalResult, formatPurchase, formatSchedule, formatSnapshot } from './format.js'
import { formatFood } from './food.js'
import { fold } from './text.js'
import { isInstructionTitle, quotedTexts } from './titles.js'
import { findTime, findDayPart } from './dates.js'
import { converse } from './dialog.js'

let seq = 0
const callId = () => `loc_${Date.now().toString(36)}_${(seq++).toString(36)}`
export const tool = (name, input, meta = {}) => ({ id: callId(), name, input, meta })
export const reply = (text) => ({ text, toolCalls: [], stop: 'end' })

export const SCHEDULE_KW = /\b(?:horario|cronograma|plan\s+de\s+estudio|calendario\s+de\s+estudio|rutina\s+de\s+estudio)\b/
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

// Títulos que no dicen qué agendar ("agenda algo para mañana").
export const GENERIC_TITLE = /^(?:algo|alguna\s+cosa|una\s+cosa|cosas?|un\s+pendiente|pendientes?|un\s+evento|eventos?|una\s+actividad|actividad(?:es)?|un\s+recordatorio|recordatorio)$/
const HABIT_WORD = /\bhabitos?\b/
const NO_BLOCK = /\b(?:disponible|en\s+total|en\s+general|en\s+mano|efectivo|saldo)\b/

export function route(rawText, env) {
  return converse(String(rawText || ''), env, routeCore)
}

export function routeCore(rawText, env, opts = {}) {
  const text = String(rawText || '').normalize('NFC').trim()
  if (!text) return null
  const f = fold(text)
  const today = fromKey(env.today)

  // 0) Respuesta a «¿para qué día?»: los títulos ya se conocen, aquí solo llega la fecha.
  if (opts.tasks) {
    const note = [findTime(text)?.time, findDayPart(text)?.label].filter(Boolean).join(' · ')
    return proposeEvents({ events: opts.tasks.map((t) => ({ title: t.title, date: opts.date.date, note: t.note || note, ...(opts.date.statedWeekday != null ? { stated_weekday: opts.date.statedWeekday } : {}) })), errors: [], ignored: [] }, env)
  }

  // 1) Dinero
  const money = parsePurchase(text, { tags: env.tags || [], today })
  if (money?.kind === 'check') {
    const { kind: _k, otherAmounts, unknownTag, ...input } = money
    // Sin bloque ni etiqueta: se asume Gustos (y se dice), salvo que pida el disponible general.
    const assumedBlock = !input.block && !input.tag && !unknownTag && !NO_BLOCK.test(f)
    if (assumedBlock) input.block = 'wants'
    return { text: '', toolCalls: [tool('check_purchase', input, { otherAmounts, unknownTag, assumedBlock })], stop: 'tool_use' }
  }
  if (money?.kind === 'snapshot') return { text: '', toolCalls: [tool('get_finance_snapshot', {}, money)], stop: 'tool_use' }
  // "cómo voy (este mes)": resumen de finanzas; "cómo voy con los hábitos": lo de hoy.
  if (/\bcomo\s+(?:voy|vamos|va\s+el\s+mes|van\s+(?:mis\s+)?(?:cuentas|gastos))\b/.test(f)) {
    if (HABIT_WORD.test(f)) return { text: '', toolCalls: [tool('get_schedule', { from: env.today, to: env.today }, { label: 'hoy' })], stop: 'tool_use' }
    return { text: '', toolCalls: [tool('get_finance_snapshot', {}, { kind: 'snapshot', focus: 'summary' })], stop: 'tool_use' }
  }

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
    if (opts.forceSchedule || SCHEDULE_KW.test(f) || (strong && !hasSpecificDate(text, today))) {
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
  // Red de seguridad: una orden («Pásalo para mejor») nunca se agenda como si fuera un título.
  if (ev.events.some((e) => isInstructionTitle(e.title) && !quotedTexts(text).includes(e.title))) return null
  // Títulos genéricos ("algo") cuentan como "falta qué agendar".
  for (const e of [...ev.events]) {
    if (GENERIC_TITLE.test(fold(e.title))) { ev.events.splice(ev.events.indexOf(e), 1); ev.missing.push({ date: e.date, note: e.note }); ev.errors.push('generic') }
  }
  if (!ev.events.length && ev.missing.length && ev.errors.length === ev.missing.length) return { ask: 'title', date: ev.missing[0].date, note: ev.missing[0].note || '' }
  ev.errors = ev.errors.filter((x) => x !== 'generic')
  if (ev.events.length || ev.errors.length) {
    if (ev.errors.length && !ev.events.length) return reply(`${ev.errors.join(' ')} Escribe la fecha de nuevo, p. ej. «jueves 21 de enero dentista».`)
    return proposeEvents(ev, env)
  }

  return null
}

function proposeEvents(ev, env) {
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
  const lines = [ev.events.length === 1 ? 'Revisa la tarjeta y confirma para agendarlo.' : `Separé ${ev.events.length} actividades: desmarca o edita las que quieras y confirma.`]
  if (ev.errors.length) lines.push(`No agregué: ${ev.errors.join(' ')}`)
  if (ev.ignored.length) lines.push(`Sin fecha (no agregué): ${ev.ignored.slice(0, 5).map((l) => `«${l.slice(0, 60)}»`).join(', ')}`)
  return { text: lines.join('\n'), toolCalls: [tool('propose_events', { events: ev.events })], stop: 'tool_use' }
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
    else if (r.name === 'get_month_stats') out.push(r.content.alcance === 'finanzas' ? formatFinanceMonth(r.content) : formatMonth(r.content, meta))
    else if (r.name === 'get_investments') out.push(formatInvestments(r.content, meta))
    else if (r.name === 'get_debts') out.push(formatDebts(r.content, meta))
    else if (r.name === 'get_food_today') out.push(formatFood(r.content))
    else if (r.name === 'get_improvement_plan') out.push(formatPlan(r.content))
    else if (/^(?:propose_|rename_)/.test(r.name)) out.push(formatProposalResult(r.content))
  }
  return { text: out.join('\n\n') || 'Listo.', toolCalls: [], stop: 'end' }
}
