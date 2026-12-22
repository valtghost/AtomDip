// Títulos cortos y limpios para hábitos y eventos (lógica pura, determinista). Es el ÚNICO sitio que
// decide cómo queda un nombre: lo usan agendar, crear hábitos y renombrar en modo Local, y la
// defensa que rechaza títulos que son una orden también para los modelos (isInstructionTitle).
//
//  - Quita prefijos de instrucción y relleno: «crea un hábito para», «hoy tengo que», «pásalo para»…
//  - Los momentos («durante las mañanas», «a las 7») van a la nota (makeTitle), no al título.
//  - «mi/mis» tras el verbo, «hacer» + plural o «un/una…», y «esta app» -> AtomDip.
//  - Siglas en mayúsculas (CV, PDF, UI) y marcas conocidas; el resto respeta lo que escribió el usuario.
//  - Texto entre comillas: se conserva TAL CUAL (maskQuotes lo protege de cualquier limpieza).
import { cleanText, MAX_NOTE, MAX_TITLE } from '../schemas.js'
import { findDayPart, findTime } from './dates.js'
import { capFirst, collapse, fold, removeSpans } from './text.js'

// ---------- Comillas ----------

const QUOTE_RE = /«([^»\n]+)»|“([^”\n]+)”|"([^"\n]+)"|(?<![\p{L}\d])‘([^’\n]+)’(?!\p{L})|(?<![\p{L}\d])'([^'\n]+)'(?!\p{L})/gu
const MARK = 0xe000 // zona de uso privado: un carácter por cita, imposible de confundir con texto
const MARK_RE = /[\ue000-\ue0ff]/g
export const isMark = (s) => /^[\ue000-\ue0ff]$/.test(s)

// Sustituye cada texto entre comillas por una marca de un carácter. restore() lo devuelve.
export function maskQuotes(raw) {
  const quotes = []
  const text = String(raw || '').replace(MARK_RE, ' ').replace(QUOTE_RE, (all, ...g) => {
    const inner = collapse(g.slice(0, 5).find((x) => x != null) || '')
    if (!inner || quotes.length >= 200) return all
    quotes.push(inner)
    return ` ${String.fromCharCode(MARK + quotes.length - 1)} `
  })
  const get = (ch) => quotes[ch.charCodeAt(0) - MARK] ?? ''
  return {
    text,
    quotes,
    restore: (s) => s.replace(MARK_RE, get),
    // Título final: si es solo una cita, literal; si la cita es parte de la frase, entre «».
    title: (s) => cleanText(isMark(s.trim()) ? get(s.trim()) : s.replace(MARK_RE, (ch) => `«${get(ch)}»`), MAX_TITLE),
  }
}
export const quotedTexts = (raw) => maskQuotes(raw).quotes

// ---------- Prefijos ----------

const CHAT = /^(?:oye|dipas|hola|porfa(?:vor)?|por\s+favor|ok|okay|bueno|pues|entonces|ah|mira|y|pero|tambien|ademas|luego|despues)\b[\s,:.]*/
const DATE_LEAD = /^(?:para\s+)?(?:hoy|pasado\s+manana|manana)\b[\s,:]*(?=(?:tengo|tenemos|hay|debo|voy|necesito|quiero|me\s+toca|toca)\b)/
const MOVE_LEAD = /^(?:pasa|mueve|cambia|reprograma|reagenda|pospon|aplaza|posterga|traslada|corre|deja|pon)(?:me)?l[oa]s?\b[\s,:]*/
const OBLIGATION = /^(?:tengo\s+que|tenemos\s+que|hay\s+que|debo(?:\s+de)?|debemos|voy\s+a|vamos\s+a|me\s+toca|he\s+de|me\s+falta)\b[\s,:]*/
const WISH = /^(?:tengo|hay|necesito|quiero|quisiera|me\s+gustaria|toca)\b[\s,:]*/
const ASSIST = /^(?:puedes|podrias|ayudame\s+a|que\s+me\s+(?:recuerdes|agendes|anotes)|agenda(?:me|lo|la)?|anota(?:me|lo|la)?|apunta(?:me|lo|la)?|recuerda(?:me)?|recordarme|pon(?:me|le)?|programa(?:me)?|anade(?:me)?|agrega(?:me)?|crea(?:me)?|genera(?:me)?|registra(?:me)?|guarda(?:me)?)\b[\s,:]*/
const ASSIST_INF = /^(?:agendar|anotar|apuntar|programar|poner|agregar|anadir|registrar)\b[\s,:]*/
const AGENDAR = /^(?:agendar(?:me)?|anotar(?:me)?|apuntar(?:me)?)\b[\s,:]*/
const DET = '(?:(?:un|una|el|la|mi|este|esta|nuevo|nueva|otro|otra)\\s+)*'
const LINK = '(?:para(?:\\s+que)?|de(?:l)?|que\\s+(?:sea|diga|se\\s+llame)|llamad[oa]|titulad[oa]|con\\s+(?:el\\s+)?nombre(?:\\s+de)?|sobre)'
const CREATE_WITH = new RegExp(`^(?:crear|agregar|anadir|poner|registrar|hacer|haz(?:me)?|tener|empezar)\\s+${DET}(?:habitos?|eventos?|recordatorios?)\\b[\\s,:]*(?:${LINK}(?![a-z])[\\s,:]*)?`)
const CONTAINER = new RegExp(`^${DET}(?:(?:habitos?|eventos?|recordatorios?)\\b[\\s,:]*(?:${LINK}(?![a-z])[\\s,:]*)?|(?:tareas?|actividad(?:es)?|rutinas?)\\s*(?:para\\b|llamad[oa]\\b|:)[\\s,:]*)`)
const HABIT_OF = new RegExp(`^${DET}habitos?\\s+${LINK}(?![a-z])[\\s,:]*`)
const EDGE_WORDS = /^(?:el|la|los|las|para|de|del|a|al|en|que|un|una|y|e|con|por|sobre)$/
const TAIL = /[\s,.]+(?:mejor|porfa(?:vor)?|por\s+favor|nomas|tambien|si\s+puedes)$/

// Quita lo que es orden o relleno del principio. -> { text, stripped } (stripped: había una orden).
export function stripLead(raw) {
  let s = collapse(raw)
  let stripped = false
  let obligation = false
  let assist = false
  for (let i = 0; i < 14; i++) {
    const f = fold(s)
    const cut = (re) => {
      const m = re.exec(f)
      if (!m || !m[0]) return false
      s = s.slice(m[0].length)
      return true
    }
    if (cut(CHAT) || cut(DATE_LEAD)) continue
    if (/^mejor\s+(?!amig|vecin)/.test(f) || f === 'mejor') { s = s.slice(5).trim(); continue }
    if (cut(MOVE_LEAD) || cut(CREATE_WITH) || cut(HABIT_OF)) { stripped = true; assist = true; continue }
    if (assist && cut(CONTAINER)) continue
    // Tras «tengo que», el infinitivo ES la tarea: «tengo que programar la web» no pierde su verbo.
    if (!obligation && cut(ASSIST)) { stripped = true; assist = true; continue }
    if (!stripped && cut(ASSIST_INF)) { stripped = true; assist = true; continue }
    if (!obligation && cut(AGENDAR)) { stripped = true; assist = true; continue }
    if (cut(OBLIGATION)) { stripped = true; obligation = true; continue }
    if (cut(WISH)) { stripped = true; assist = true; continue }
    const words = s.split(/\s+/)
    if (words.length > 1 && EDGE_WORDS.test(fold(words[0]).replace(/[,.;:-]+$/, ''))) { s = words.slice(1).join(' '); continue }
    break
  }
  return { text: s, stripped }
}

// ---------- Mayúsculas ----------

const ACRONYMS = new Set('cv pdf ui ux dni ruc ia ai api usb tv pc html css sql js seo crm erp kpi rrhh ong tfg tfm toefl ielts sunat reniec igv bcp bbva qr url faq sat afp'.split(' '))
const BRANDS = { atomdip: 'AtomDip', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', github: 'GitHub', netflix: 'Netflix', excel: 'Excel', google: 'Google' }

function naturalCase(s) {
  // TODO EN MAYÚSCULAS -> frase normal (una sola palabra corta puede ser una sigla: se respeta).
  const letters = s.replace(/[^\p{L}]/gu, '')
  let out = letters.length > 5 && letters === letters.toLocaleUpperCase('es') ? s.toLocaleLowerCase('es') : s
  out = out.replace(/[\p{L}\d]+/gu, (w) => {
    const f = fold(w)
    if (ACRONYMS.has(f)) return w.toLocaleUpperCase('es')
    if (f.endsWith('s') && f.length > 2 && ['cvs', 'pdfs', 'apis', 'kpis'].includes(f)) return `${w.slice(0, -1).toLocaleUpperCase('es')}s`
    return BRANDS[f] || w
  })
  return capFirst(out)
}

// ---------- Título ----------

const INF = '[a-z]*(?:ar|er|ir)(?:me|se|lo|la|le)?'
const CLAUSE = new RegExp(`\\s+(?:para\\s+(?:que|poder|${INF})|porque|ya\\s+que|con\\s+el\\s+fin\\s+de|asi\\s+que)\\b`)

// Título limpio de un texto SIN fecha ni hora. '' si no queda nada que nombrar.
export function cleanTitle(raw) {
  let s = collapse(String(raw || '').replace(/[¿?¡!]+/g, ' ').replace(/\.{2,}|…/g, ' ').replace(/\s+([,.;:])/g, '$1'))
  s = stripLead(s).text.replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
  for (let i = 0; i < 6; i++) {
    const t = TAIL.exec(fold(s))
    if (t) { s = s.slice(0, t.index); continue }
    const words = s.split(/\s+/)
    if (words.length > 1 && EDGE_WORDS.test(fold(words[words.length - 1]).replace(/^[,.;:-]+|[,.;:-]+$/g, ''))) { s = words.slice(0, -1).join(' '); continue }
    break
  }
  s = s.replace(/[\s,.;:\-–—]+$/g, '')
  if (/^(?:mejor|solo|solamente)$/.test(fold(s)) || EDGE_WORDS.test(fold(s))) return ''
  const swap = (re, to) => {
    const m = re.exec(fold(s))
    if (m) s = `${s.slice(0, m.index)}${to(m)}${s.slice(m.index + m[0].length)}`
  }
  swap(/\bsobre\s+esta\s+(?:misma\s+)?(?:app|aplicacion)\b/, () => 'de AtomDip')
  swap(/\besta\s+(?:misma\s+)?(?:app|aplicacion)\b/, () => 'AtomDip')
  swap(/^(?:mi|mis)\s+(?=\S)/, () => '')
  swap(/^([a-z]+(?:ar|er|ir))\s+(?:mi|mis)\s+(?=\S)/, (m) => `${s.slice(0, m[1].length)} `)
  // «hacer una presentación», «hacer videos»: sobra «hacer»; «hacer ejercicio», «hacer la tarea» se quedan.
  swap(/^(?:hacer|realizar)\s+(?:(?:un|una|unos|unas)\s+(?=\S)|(?=[a-z]{4,}s\b))/, () => '')
  // Frases muy largas: se corta en la explicación («para…», «porque…»), nunca un título corto.
  if (s.split(/\s+/).length > 8) {
    const c = CLAUSE.exec(fold(s))
    if (c && s.slice(0, c.index).split(/\s+/).length >= 2) s = s.slice(0, c.index)
  }
  s = naturalCase(collapse(s))
  if (s.length > MAX_TITLE) s = s.slice(0, MAX_TITLE + 1).replace(/\s+\S*$/, '')
  return cleanText(s, MAX_TITLE)
}

// Texto -> { title, note }: separa hora y momento del día (a la nota) y limpia el resto.
export function makeTitle(raw) {
  let s = String(raw || '')
  const t = findTime(s)
  if (t) s = removeSpans(s, [[t.start, t.end]])
  const part = findDayPart(s)
  if (part) s = removeSpans(s, [[part.start, part.end]])
  return { title: cleanTitle(s), note: cleanText([t?.time, part?.label].filter(Boolean).join(' · '), MAX_NOTE) }
}

// ---------- Defensa: ¿este «título» es en realidad una orden? ----------

const RESCHEDULE_TITLE = new RegExp([
  '^(?:pasa|pasar|mueve|mover|cambia|cambiar|reprograma|reprogramar|reagenda|reagendar|pospon|posponer|aplaza|aplazar|posterga|postergar|traslada|deja|dejar|pon|poner)(?:me)?l[oa]s?\\b',
  '^(?:mueve|reprograma|reagenda|pospon|aplaza|posterga)\\s',
  '^pasa\\s+(?!por\\b)',
  '^cambia(?:le)?\\s',
  '^(?:mejor|mas\\s+bien)(?:\\s+(?:para|el|al|la|a|otro|manana|hoy|en)\\b.*)?$',
].join('|'))
const COMMAND_TITLE = new RegExp(`^(?:(?:puedes|podrias|quiero|necesito|por\\s+favor|porfa)\\s+)?(?:crea(?:me|r)?|agrega(?:me|r)?|anade(?:me)?|anadir|pon(?:me|er)?|haz(?:me)?|agenda(?:me|r)?|registra(?:me|r)?)\\s+${DET}(?:habitos?|eventos?|recordatorios?|carpetas?|temporizador(?:es)?)\\b|^(?:(?:hoy|manana)\\s+)?(?:tengo|hay)\\s+que\\b|^(?:recuerdame|agendame|anotame|apuntame|renombra(?:r|lo|la)?)\\b`)

// -> null | 'reschedule' | 'command'
export function isInstructionTitle(title) {
  const f = collapse(fold(String(title || '')).replace(/[¿?¡!«»"'“”.,;:]+/g, ' '))
  if (RESCHEDULE_TITLE.test(f)) return 'reschedule'
  return COMMAND_TITLE.test(f) ? 'command' : null
}
