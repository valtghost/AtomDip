// Temporizadores en el chat Local. «Voy a leer un libro hoy» (actividad sin duración) pregunta si quiere
// temporizador; con duración, o pidiéndolo («temporizador de una hora, voy a leer»), va directo a la
// tarjeta. Para no estorbar a lo demás, sin la palabra «temporizador» solo cuentan frases «voy a…» con
// verbos de actividades que duran un rato, para hoy, sin hora, sin días y de una sola tarea. Si la frase ya trae
// la duración («voy a meditar 15 minutos», «meditar 15 min», «15 minutos de lectura»), no hace falta más: es un
// temporizador. Con hora o para otro día es un evento o un hábito que lleva ese temporizador (schemas.js).
//
// parseTimer(text, today) -> null | { line }                      respuesta de una línea
//   | { title, seconds|null, error, explicit, date, dated, time? }  dated: dijo la fecha; time: con hora -> evento de hoy
import { fromKey, toKey } from '../../dates.js'
import { splitTime } from '../../timers.js'
import { padTime } from '../../times.js'
import { findDate, findDayPart, findTime } from './dates.js'
import { parseDuration, parseReply } from './duration.js'
import { reply, tool, whenLabel } from './edit.js'
import { findMatches } from './match.js'
import { findDays } from './schedule.js'
import { isInfinitive, splitTasks } from './tasks.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { collapse, fold, removeSpans } from './text.js'

const WORD = /\b(?:temporizador(?:es)?|timer|cronometro|cuenta\s+(?:atras|regresiva)|cronometra(?:me|r)?)\b/
const LEAD = /^\s*(?:(?:bueno|ok|ya|oye|dipas|hola|pues|ahora|hoy|mira|entonces|listo)\b[\s,:]*)*/
const GOING = /^(?:me\s+)?(?:voy|vamos)\s+a\s+(?:(?:empezar|ponerme|comenzar|sentarme)\s+a\s+)?|^(?:me\s+(?:pondre|pongo)|empiezo|empezare|comienzo)\s+a\s+/
const WANT = /^(?:(?:quiero|necesito|quisiera|debo|me\s+toca|tengo\s+que|toca)\s+)?(?=[a-z]+(?:ar|er|ir)(?:me|nos)?\b)/
const NOT_TIMED = /^(?:dormir|ayunar|viajar|volar|llegar|faltar|esperar|ir|salir|volver|regresar|adelantar|atrasar|retrasar|mover|pasar|cambiar|borrar|eliminar|agendar|crear)(?:me|nos)?\b/
const VERBS = /^(?:leer|releer|estudiar|repasar|escribir|dibujar|pintar|meditar|entrenar|ejercitar|correr|trotar|caminar|nadar|bailar|estirar|practicar|ensayar|programar|cocinar|limpiar|ordenar|trabajar|tocar|descansar|concentrar|investigar|avanzar|jugar|coser|tejer|orar|rezar|hacer\s+(?:un\s+poco\s+de\s+)?(?:ejercicios?|yoga|pilates|cardio|la\s+tarea|tareas?|deporte|pesas|estiramientos?|una\s+siesta))(?:me|nos)?\b/
const MONEYISH = /\b(?:soles?|lucas|dolares?|cobrar|pagar\w*|pagan|gastar|vender|comprar|extra|sueldo)\b|s\/|\$/
const RECUR = /\b(?:todos\s+los|todas\s+las|cada|diario|diariamente|siempre|a\s+partir|desde)\b/
const COMMAND = /\b(?:(?:establece|pon|crea|activa|inicia|programa|configura|agrega|anade|haz|arranca|empieza|usa|quiero|necesito|dame|puedes\s+poner|podrias\s+poner)(?:me|le|r|rme)?\s+)?(?:de\s+)?(?:(?:un|una|el|la|mi|con)\s+)*(?:temporizador(?:es)?|timer|cronometro|cuenta\s+(?:atras|regresiva)|cronometra(?:me|r)?)\b(?:\s+(?:de|por|para|con|durante|a|en))*/

export function parseTimer(rawText, today) {
  const text = collapse(String(rawText || '').normalize('NFC'))
  if (!text || text.length > 200 || /\n/.test(String(rawText).trim())) return null
  const f = fold(text)
  const dur = parseDuration(text, { anywhere: WORD.test(f) })
  const bare = dur ? removeSpans(text, [[dur.start, dur.end]]) : text

  if (WORD.test(f)) {
    if (/\b(?:habitos?|carpetas?)\b/.test(f)) return null // «crea un hábito de leer con temporizador…»
    if (/\b(?:quita|elimina|borra|apaga|desactiva|deten|pausa|reinicia|para(?=\s+(?:el|mi)\s)|sin)(?:r|me|lo)?\b/.test(f)) return { line: 'Pausa o reinicia la cuenta con los botones junto a la actividad, en Hoy. Para quitar el temporizador, edítala en Hábitos y apaga «Tiempo».' }
    if (/[?¿]/.test(text) && !dur && !/\b(?:pon|puedes|podrias)/.test(f)) return { line: 'Dime la actividad y cuánto dura, p. ej. «temporizador de 30 min para leer», y te muestro una tarjeta. Suena al terminar si AtomDip sigue abierta.' }
    const q = maskQuotes(bare)
    const m = COMMAND.exec(fold(q.text))
    let rest = m ? removeSpans(q.text, [[m.index, m.index + m[0].length]]) : q.text
    const d = findDate(rest, today)
    if (d?.error) return null
    if (d) rest = removeSpans(rest, [[d.start, d.end]])
    rest = rest.replace(/^[\s,.;:]*(?:(?:de|por|para|durante|con|y)\s+)*/i, '').replace(/[\s,.;:]*(?:\b(?:de|por|para|durante|con|y|un|una)\s*)*[\s,.;:]*$/i, '')
    return { title: q.title(cleanTitle(rest)), seconds: dur?.seconds || null, error: dur?.error || '', explicit: true, date: d?.date || toKey(today), dated: !!d }
  }

  if (/[?¿]/.test(text) || MONEYISH.test(f) || RECUR.test(f)) return null
  const lead = LEAD.exec(fold(bare))[0].length
  const said = fold(bare).slice(lead)
  const going = GOING.exec(said)
  const noun = dur && !dur.error && !fold(text).slice(lead, dur.start).trim() && /^\s*(?:de|para)\s+/.exec(said)
  const go = going || (dur && (noun || WANT.exec(said)))
  if (!go) return null
  const act = said.slice(go[0].length)
  if (dur ? NOT_TIMED.test(act) || !(noun || isInfinitive(act.split(/\s+/)[0]) || VERBS.test(act)) : !VERBS.test(act)) return null
  let rest = bare.slice(lead + go[0].length)
  const d = findDate(bare, today)
  if (d && (d.error || d.date !== toKey(today))) return null
  const d2 = d && findDate(rest, today)
  if (d2) rest = removeSpans(rest, [[d2.start, d2.end]])
  // «voy a meditar 15 minutos a las 7 de la noche»: hoy, a esa hora y con su temporizador.
  const t = dur && !dur.error && findTime(rest)
  if (t) rest = removeSpans(rest, [[t.start, t.end]])
  if (findTime(rest) || findDayPart(rest) || findDays(rest).days.length || splitTasks(rest, today).length > 1) return null
  const title = cleanTitle(rest.replace(/\s+(?:durante|por|unos|unas|como|ahora|un\s+rato)\s*$/i, '').replace(/\s+(?:durante|por|unos|unas|como)\s*$/i, ''))
  return title ? { title, seconds: dur?.seconds || null, error: dur?.error || '', explicit: false, date: toKey(today), dated: !!d, ...(t ? { time: padTime(t.time) } : {}) } : null
}

// ---------- Diálogo ----------

const YES = /^(?:si|sip|claro|dale|ok|okay|vale|ya|bueno|quiero|perfecto|de\s+acuerdo|por\s+favor|ponlo|ponle(?:\s+uno)?|si\s+(?:por\s+favor|quiero|ponlo|ponle(?:\s+uno)?|dale|claro|gracias))$/
const NO = /^(?:no|nop|nel|nada|no\s+(?:gracias|hace\s+falta|es\s+necesario|quiero|por\s+ahora)|sin\s+(?:temporizador|tiempo)|(?:no\s+)?(?:solo|solamente|nomas)\s+(?:agendal[oa]|anotal[oa]|agrega(?:l[oa])?|el\s+evento)|no\s+(?:agendal[oa]|anotal[oa]))$/
const QUIT = /^(?:olvidalo|cancela(?:lo|r)?|dejalo|mejor\s+no|no\s+importa)$/
const ASK_TIME = '¿Cuánto tiempo? P. ej. «45 min» o «una hora».'
const offer = (p) => `¿Quieres un temporizador para «${p.title}»? Responde «sí», «no» o la duración, p. ej. «45 min».`

const propose = (p, env) => {
  const { h, m, s } = splitTime(p.seconds)
  const now = p.date === env.today
  return tool('propose_timer', { name: p.title || 'Temporizador', ...(h ? { hours: h } : {}), ...(m ? { minutes: m } : {}), ...(s ? { seconds: s } : {}), date: p.date }, {},
    now ? 'Revisa la tarjeta: al confirmar empieza la cuenta atrás.' : `Revisa la tarjeta y confirma; quedará listo para ${whenLabel(p.date, env.today)}.`)
}

export function handleTimer(t, env) {
  if (t.line) return reply(t.line)
  const p = { kind: 'timer', ...t }
  if (t.error) return { ask: { ...p, need: 'duration' }, text: `${t.error} ${ASK_TIME}` }
  if (t.time) return tool('propose_events', { events: [{ title: t.title, date: t.date, time: t.time, timer_minutes: t.seconds / 60 }] }, {}, 'Revisa la tarjeta y confirma para agendarlo con su temporizador.')
  if (t.seconds) return propose(p, env)
  return t.explicit ? { ask: { ...p, need: 'duration' }, text: ASK_TIME } : { ask: { ...p, need: 'offer' }, text: offer(p) }
}

export function fillTimer(p, body, c, env) {
  if (QUIT.test(c)) return reply('De acuerdo, no agendo nada.')
  if (NO.test(c)) {
    if (p.need === 'duration' && p.explicit) return reply('De acuerdo, sin temporizador.')
    // Sin temporizador queda lo de siempre: si dijo «hoy», agendarlo (salvo que ya lo tenga).
    const have = findMatches(env.habits, p.title, { date: p.date })
    if (!p.dated || (have.exact && !have.dateMiss)) return reply('De acuerdo, sin temporizador.')
    return tool('propose_events', { events: [{ title: p.title, date: p.date }] }, {}, 'Sin temporizador. Si quieres agendarlo para hoy, confirma la tarjeta.')
  }
  if (p.need === 'offer' && YES.test(c)) return { ask: { ...p, need: 'duration' }, text: ASK_TIME }
  if (c.split(' ').length > 8) return null
  const d = parseReply(body.replace(/^\s*(?:s[ií]|claro|dale|ok|ya|vale|bueno)\b[\s,.]*/i, ''))
  if (d?.error) return { ask: { ...p, need: 'duration' }, text: `${d.error} ${ASK_TIME}` }
  return d ? propose({ ...p, seconds: d.seconds }, env) : null
}

export const timerPrompt = (p) => (p.need === 'offer' ? offer(p) : ASK_TIME)

// La pregunta la hizo otro motor (o se recargó): se retoma desde el historial.
export function recentTimer(messages, c, body, today) {
  if (!YES.test(c) && !NO.test(c) && !(parseReply(body) && c.split(' ').length <= 5)) return null
  const list = (messages || []).filter((m) => m.role !== 'notice').slice(-4)
  const last = list.at(-1)
  if (last?.role !== 'assistant' || !/\?/.test(last.text) || !/temporizador|cu[aá]nto\s+tiempo/i.test(last.text)) return null
  for (const m of [...list].reverse()) {
    const t = m.role === 'user' && parseTimer(m.text, fromKey(today))
    if (t && !t.line && !t.seconds) return { kind: 'timer', ...t, need: /cu[aá]nto\s+tiempo/i.test(last.text) ? 'duration' : 'offer' }
  }
  return null
}
