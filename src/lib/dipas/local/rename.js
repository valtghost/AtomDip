// Modo Local: «cámbiale el nombre a solo 'correr' al hábito 'Crea un hábito para salir a…'» -> qué
// renombrar y cómo. Solo interpreta: la búsqueda es de match.js y la tarjeta de rename_habit.
//
// parseRename(text) -> null
//   | { candidates: [{ query, newName }], pronoun: newName|'', query, missing: 'name'|'target'|'' }
//  - candidates: lecturas posibles de «de X a Y» (el «a» también puede ser parte del nombre: «salir a
//    correr a trotar»); quien llama se queda con la que coincide con un hábito guardado.
//  - pronoun: nombre nuevo cuando no se dice de cuál («cámbiale el nombre a correr»): es el último.
import { findDate } from './dates.js'
import { makeTitle, maskQuotes } from './titles.js'
import { collapse, fold } from './text.js'

const HEAD = /^\s*(?:(?:oye|dipas|porfa(?:vor)?|por\s+favor|no|mejor|puedes|podrias|quiero|quisiera|necesito|hay\s+que|y|pero|ok|bueno)\b[\s,:.]*)*/
const CHANGE = /^(?:cambi|modific|edit|corrig|correg|actualiz|pon)[a-z]*\s+(?:(?:el|de|como|su|un|al|solo)\s+)*(?:(?:nuevo|otro)\s+)?(?:nombre|titulo)\b/
const RENAME = /^(?:renombra|rebautiza)[a-z]*\b/
const CALL_IT = /^(?:que\s+(?:solo\s+)?se\s+llame|(?:llama|pon|cambia)(?:l[aeo]|rl[aeo])\s+(?:a\s+|por\s+)?(?:solo\s+)?(?=[\ue000-\ue0ff]))\s*/
const NOW_CALLED = /^(?:que\s+)?(?:el|la|mi)\s+(?:habito|evento)\s+(?:de\s+)?(.+?)\s+(?:ahora\s+|solo\s+)?se\s+(?:llame|llamara|llama)\s+(?:ahora\s+|solo\s+)?(.+)$/
const KIND = '(?:habito|evento|actividad|tarea|cita|recordatorio)'
const TARGET = new RegExp(`(?:^|\\s)(?:al?|del?)\\s+(?:(?:el|la|mi|este|ese)\\s+)?${KIND}\\b`)
const BE = '(?:(?:solo|solamente|simplemente|nomas|que\\s+(?:solo\\s+)?(?:sea|diga|se\\s+llame))\\s+)*'
const NEW_START = new RegExp(`^\\s*(?:a|por|como|para)\\s+${BE}`)
const SEP = new RegExp(`\\s+(?:a|por|como|para)\\s+${BE}|\\s*(?:→|->)\\s*`, 'g')
const PRE_TARGET = /^\s*(?:(?:de(?:l)?|al?|llamad[oa]|que\s+se\s+llama|que\s+dice|:)(?:\s+|$)|(?:el|la|mi)\s+)*/

export function parseRename(rawText) {
  const q = maskQuotes(String(rawText || '').normalize('NFC'))
  const all = collapse(q.text.replace(/[¿?¡!]+/g, ' '))
  const text = all.slice(HEAD.exec(fold(all))[0].length)
  const f = fold(text)

  const nameOf = (raw) => {
    const s = raw.replace(new RegExp(`^\\s*${BE}`, 'i'), '').replace(/[\s,.;:]*(?:por\s+favor|porfa)?[\s,.;:]*$/i, '').trim()
    if (!s) return ''
    return /[\ue000-\ue0ff]/.test(s) ? q.title(s) : makeTitle(s).title
  }
  const queryOf = (raw) => collapse(q.restore(raw.slice(PRE_TARGET.exec(fold(raw))[0].length)).replace(/[.…]+\s*$/g, ' ').replace(/^['"«“‘]+|['"»”’]+$/g, ''))
  // «X a Y» -> todas las lecturas.
  const splits = (raw) => [...fold(raw).matchAll(SEP)]
    .map((m) => ({ query: queryOf(raw.slice(0, m.index)), newName: nameOf(raw.slice(m.index + m[0].length)) }))
    .filter((c) => c.query && c.newName)
  const result = (candidates, pronoun = '', query = '') => ({ candidates, pronoun, query, missing: candidates.length || pronoun ? '' : query ? 'name' : 'target' })

  let m = NOW_CALLED.exec(f)
  if (m) {
    const nameAt = text.length - m[2].length
    const qAt = f.indexOf(m[1])
    return result([{ query: queryOf(text.slice(qAt, qAt + m[1].length)), newName: nameOf(text.slice(nameAt)) }])
  }
  if ((m = CALL_IT.exec(f))) {
    // «cámbialo al 28» o «llámalo mañana» no son nombres: aquí solo se llega con comillas o «que se llame».
    const name = nameOf(text.slice(m[0].length))
    return name && !findDate(name, new Date(2026, 0, 1))?.error ? result([], name) : null
  }
  m = CHANGE.exec(f) || RENAME.exec(f)
  if (!m) return null
  const rest = text.slice(m[0].length)
  const fr = fold(rest)
  if (/^\s+(?:de\s+(?:la|una|mi)\s+)?(?:categoria|gasto|ingreso|cuenta)\b/.test(fr)) return null
  const t = TARGET.exec(fr)
  if (t) {
    const before = rest.slice(0, t.index)
    const after = rest.slice(t.index + t[0].length)
    const ns = NEW_START.exec(fold(before))
    const newName = nameOf(ns ? before.slice(ns[0].length) : before)
    if (newName) return queryOf(after) ? result([{ query: queryOf(after), newName }]) : result([], newName)
    const list = splits(after)
    if (list.length) return result(list)
    const pr = NEW_START.exec(fold(after))
    if (pr && nameOf(after.slice(pr[0].length)) && !queryOf(after.slice(0, pr.index))) return result([], nameOf(after.slice(pr[0].length)))
    return result([], '', queryOf(after))
  }
  if (!fr.trim()) return result([])
  const list = splits(` ${rest.trim()}`.replace(/^\s+(?:a|al|de|del)\s+/i, ' ')).filter((c) => c.query)
  const pr = NEW_START.exec(fr)
  if (pr) return result(list, nameOf(rest.slice(pr[0].length)))
  // «ponle de nombre 'correr'», «ponle nombre correr»
  if (/^pon/.test(f)) return result([], nameOf(rest))
  return list.length ? result(list) : result([], '', queryOf(rest))
}
