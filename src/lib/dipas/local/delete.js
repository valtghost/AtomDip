// Modo Local: «elimina el hábito de correr», «borra el dentista del lunes 21» -> qué borrar.
// Solo interpreta el texto; la búsqueda la hace match.js y la propuesta (con su tarjeta
// Confirmar/Cancelar y la revalidación) la herramienta propose_delete, igual que con un modelo.
//
// parseDelete(text, today) -> null                                no es una orden de borrar
//                           | { target: 'chat' }                  borrar la conversación (no aquí)
//                           | { target: 'mass' }                  "borra todo", "todos mis hábitos"
//                           | { query, date, error?, finance }    qué buscar (date '' si no hay)
import { fromKey, weekdayIndex } from '../../dates.js'
import { findDate } from './dates.js'
import { queryTokens } from './match.js'
import { collapse, fold, removeSpans } from './text.js'

const VERBS = '(?:eliminar?|elimina(?:me|lo|la|los|las)|elimines|borrar?|borra(?:me|lo|la|los|las)|borres|quitar?|quita(?:me|lo|la|los|las)|quites|sacar?|saca(?:me|lo|la)|saques|cancelar?|cancela(?:me|lo|la)|canceles|suprime|suprimir|remueve|remover)'
const VERB = new RegExp(`^(?:(?:oye|dipas|porfa(?:vor)?|por\\s+favor)[\\s,]+)*(?:(?:puedes|podrias|quiero|quisiera|necesito|me\\s+ayudas\\s+a|quiero\\s+que)\\s+)?${VERBS}\\b`)
// En mitad de la frase solo si es una petición a Dipas («me puedes borrar el hábito de correr»):
// «mañana tengo que borrar fotos» o «sacar la basura» siguen siendo cosas que agendar.
const VERB_ANY = new RegExp(`\\b(?:puedes|podrias|quiero\\s+que|necesito\\s+que|ayudame\\s+a|me\\s+ayudas\\s+a)\\s+${VERBS}\\b`)
const YA_NO = /^ya\s+no\s+(?:quiero|voy\s+a\s+hacer|hare)\s+(?=(?:el|la|mi)\s+(?:habito|evento)\b)/
const NOTHING = /^\s*(?:nada|ninguno|ninguna)\b/
const CHAT = /\b(?:conversacion|chat|mensajes?|historial\s+del?\s+chat)\b/
// Palabras de Finanzas: si además no hay ningún hábito parecido, se explica que eso va en Finanzas.
export const FINANCE_TARGET = /\b(?:gastos?|ingresos?|movimientos?|categorias?|etiquetas?|pagos?|sueldo|salario|finanzas|presupuesto|deudas?|ahorros?|extras?)\b/
const MASS = /\b(?:todo|todos|todas|toda)\b/
const FILLER = /\b(?:de\s+(?:mi|la|las|los|mis)\s+(?:agenda|lista|calendario|habitos|eventos|app)|del\s+calendario|por\s+favor|porfa|que\s+(?:tengo|tenia|tenia\s+agendado|agende|programe|hay)|agendad[oa]s?|programad[oa]s?|lo\s+de|lo\s+que)\b/g

export function parseDelete(rawText, today) {
  const text = String(rawText || '').normalize('NFC').trim()
  const f = fold(text)
  if (/^\s*no\s+(?:borres|elimines|quites|saques|canceles)\b/.test(f)) return { target: 'none' }
  const m = VERB.exec(f) || YA_NO.exec(f) || VERB_ANY.exec(f)
  if (!m) return null
  // Infinitivo suelto al inicio («cancelar la suscripción el viernes», «sacar la basura»): puede ser
  // algo que agendar. El diálogo solo lo trata como borrado si hay un hábito/evento que coincida.
  const infinitive = m.index === 0 && /^(?:(?:oye|dipas|porfa(?:vor)?|por\s+favor)[\s,]+)*(?:eliminar|borrar|quitar|sacar|cancelar|suprimir|remover)\b/.test(f)
  let rest = text.slice(m.index + m[0].length)
  const fr = fold(rest)
  if (NOTHING.test(fr)) return { target: 'none' }
  if (CHAT.test(fr) && !/\b(?:habito|evento)\b/.test(fr)) return { target: 'chat' }
  if (MASS.test(fr.replace(/\btodos\s+los\s+dias\b/g, ' '))) return { target: 'mass' }
  // «elimina mis hábitos», «borra los eventos» (plural sin nombre) también es un borrado en bloque.
  if (/^\s*(?:mis|los|las|tus)\s+(?:habitos|eventos|actividades|recordatorios|pendientes|tareas)\s*[.!]*\s*$/.test(fr)) return { target: 'mass' }

  // Fecha (se quita del texto). Si el día de la semana dicho no coincide, no se filtra por fecha.
  let date = ''
  const d = findDate(rest, today)
  if (d?.error) return { query: '', date: '', error: d.error }
  if (d) {
    const mismatch = d.statedWeekday != null && weekdayIndex(fromKey(d.date)) !== d.statedWeekday
    if (!mismatch) date = d.date
    rest = removeSpans(rest, [[d.start, d.end]])
  }
  const spans = [...fold(rest).matchAll(FILLER)].map((x) => [x.index, x.index + x[0].length])
  rest = collapse(removeSpans(rest, spans).replace(/[¿?¡!.,;:«»"'()]+/g, ' '))
  return { query: rest, shown: displayQuery(rest), date, finance: FINANCE_TARGET.test(fr), infinitive, explicit: /\b(?:habitos?|eventos?)\b/.test(fr) }
}

// Texto de la búsqueda para mostrarlo («el hábito de correr» -> «correr»).
export function displayQuery(q) {
  const f = fold(q)
  const m = /^(?:(?:el|la|los|las|mi|mis|un|una)\s+)?(?:(?:habitos?|eventos?|recordatorios?|actividad(?:es)?|tareas?)\s+)?(?:(?:de|del|llamad[oa]|que\s+se\s+llama)\s+)?/.exec(f)
  return collapse(q.slice(m ? m[0].length : 0)) || collapse(q)
}

// ¿La búsqueda solo tiene palabras genéricas («mis hábitos», «el evento»)?
export const genericOnly = (q) => {
  const t = queryTokens(q)
  return !t.length || t.every((w) => /^(?:habitos?|eventos?|actividad(?:es)?|recordatorios?|tareas?|pendientes?|citas?|clases?|cursos?|sesion|algo|uno|una)$/.test(w))
}
