// Modo Local: separa varias tareas dichas en una frase («actualizar mi cv y hacer videos») en partes
// independientes. Solo corta en «y», «e» o comas cuando lo que sigue es una tarea por sí misma:
//  - empieza por un infinitivo («…y hacer videos») o por una orden («…y recuérdame llamar»), o
//  - trae su propia fecha y lo anterior también («el lunes dentista y el martes gimnasio»), o
//  - son citas o actividades sueltas a ambos lados («dentista y gimnasio»).
// Así «jugar básquet con Juan y Pedro» o «comprar pan y leche» siguen siendo una sola tarea.
import { findDate, findDayPart, findTime } from './dates.js'
import { cleanTitle, stripLead } from './titles.js'
import { fold, removeSpans } from './text.js'

const SEP = /\s*,(?!\d)\s*(?:(?:y|e)\s+)?(?:(?:tambien|ademas|luego|despues)\s+)?|\s+(?:y|e)\s+(?:(?:tambien|ademas|luego|despues)\s+)?/g
const SHORT_VERBS = new Set(['ir', 'dar', 'ver', 'oir', 'ser'])
const INFINITIVE = /^[a-z]{2,}(?:ar|er|ir)(?:me|se|lo|la|los|las|le|les|melo|selo)?$/
const NOT_VERB = new Set('ayer mujer taller lugar hogar celular alquiler cualquier primer tercer super azucar dolar solar escolar popular familiar militar particular regular altar collar pilar radar caviar bazar oscar cesar omar edgar javier vladimir alfiler cancer lider poster chofer charla charlas atardecer amanecer hamster cuartel placer quasar'.split(' '))
const TASK_NOUN = /^(?:dentista|doctor|doctora|medico|medica|psicologo|psicologa|terapia|cita|reunion|junta|gimnasio|gym|examen|clase|clases|cumpleanos|entrevista|almuerzo|desayuno|cena|videollamada|llamada|compras|supermercado|mercado|banco|partido|viaje|yoga|natacion|futbol|ensayo|entrega|veterinario|peluqueria|lavanderia)$/
// «leer y responder correos»: el primer verbo comparte objeto con el segundo.
const SHARED_OBJECT = /^(?:leer|revisar|buscar|limpiar|lavar|cortar|editar|preparar|imprimir|firmar|escribir|grabar|recoger|llevar|traer|enviar|corregir|descargar|ordenar)$/

export const isInfinitive = (w) => SHORT_VERBS.has(w) || (INFINITIVE.test(w) && !NOT_VERB.has(w))

const words = (s) => fold(s).split(/\s+/).map((w) => w.replace(/^[^a-z0-9\ue000-\ue0ff]+|[^a-z0-9\ue000-\ue0ff]+$/g, '')).filter(Boolean)

function info(piece, today) {
  const d = today ? findDate(piece, today) : null
  let rest = d ? removeSpans(piece, [[d.start, d.end]]) : piece
  const t = findTime(rest)
  if (t) rest = removeSpans(rest, [[t.start, t.end]])
  const p = findDayPart(rest)
  if (p) rest = removeSpans(rest, [[p.start, p.end]])
  const lead = stripLead(rest)
  const w = words(lead.text)
  return { hasDate: !!d, title: cleanTitle(rest), words: w, command: lead.stripped && w.length > 0, verb: isInfinitive(w[0] || ''), noun: TASK_NOUN.test(w[0] || '') }
}

// ¿El texto empieza como una tarea (infinitivo, orden o cita conocida)?
export function looksLikeTask(piece, today) {
  const i = info(piece, today)
  return !!i.title && (i.verb || i.command || i.noun)
}

function isBoundary(prev, next) {
  if (!next.title) return next.hasDate && prev.hasDate // «el lunes y el martes gimnasio»
  if (!prev.title && !(prev.hasDate && next.hasDate)) return false // «hoy, comprar pan»
  if (next.hasDate && prev.hasDate) return true
  if (next.command) return true
  if (next.verb) {
    const lastTwo = prev.words.slice(-2)
    // «aprender a leer y escribir», «videos para vender y promocionar»: segundo verbo del mismo grupo.
    if (next.words.length === 1 && lastTwo.length === 2 && /^(?:a|para|de|sin)$/.test(lastTwo[0]) && isInfinitive(lastTwo[1])) return false
    if (prev.words.length === 1 && SHARED_OBJECT.test(prev.words[0]) && next.words.length > 1) return false
    return true
  }
  return next.noun && prev.noun && prev.words.length <= 3
}

// Una línea -> lista de textos (cada uno, una tarea). today: Date local (para reconocer fechas).
export function splitTasks(line, today) {
  const f = fold(line)
  const cuts = [...f.matchAll(SEP)].map((m) => [m.index, m.index + m[0].length])
  const out = []
  let start = 0
  for (const [a, b] of cuts) {
    if (a <= start) continue
    const nextCut = cuts.find((c) => c[0] > a)
    const prev = line.slice(start, a)
    const next = line.slice(b, nextCut ? nextCut[0] : line.length)
    if (isBoundary(info(prev, today), info(next, today))) { out.push(prev); start = b }
  }
  out.push(line.slice(start))
  return out.map((s) => s.trim()).filter(Boolean)
}
