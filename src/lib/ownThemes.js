// Temas del usuario, dentro de la apariencia: look.themes = [{ id, name, colors, at } | { id, gone: true, at }]. Lógica pura.
// Un borrado deja su marca (gone) y siempre gana, aunque otro dispositivo lo editara después: nunca vuelve solo.
import { cleanColors } from './palette.js'
import { stable } from './digest.js'

export const MAX_THEMES = 20 // al crear; al unir dos dispositivos pueden quedar más y no se pierde ninguno
export const MAX_NAME = 30
const KEEP = 60
const KEEP_GONE = 200
const ID = /^my-[a-z0-9]{6,24}$/
export const isOwnId = (id) => typeof id === 'string' && ID.test(id)
export const newId = (now = Date.now(), random = Math.random) => `my-${now.toString(36)}${Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0')}`

const time = (t) => (Number.isFinite(t) && t > 0 ? Math.floor(t) : 0)
export const cleanThemeName = (x) => (typeof x === 'string' ? [...x.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim() : '')

function better(a, b) {
  if (!a) return b
  if (!!a.gone !== !!b.gone) return a.gone ? a : b
  if (a.at !== b.at) return a.at > b.at ? a : b
  return stable(a) >= stable(b) ? a : b
}
const newest = (list, max) => (list.length > max ? [...list].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)).slice(0, max) : list)

// Orden por id, que empieza por la fecha de creación: igual en todos los dispositivos.
export function cleanThemes(raw) {
  const map = new Map()
  for (const x of Array.isArray(raw) ? raw.slice(0, 2000) : []) {
    if (!x || typeof x !== 'object' || !isOwnId(x.id)) continue
    const colors = x.gone === true ? null : cleanColors(x.colors)
    const name = cleanThemeName(x.name)
    if (x.gone !== true && (!colors || !name)) continue
    map.set(x.id, better(map.get(x.id), x.gone === true ? { id: x.id, gone: true, at: time(x.at) } : { id: x.id, name, colors, at: time(x.at) }))
  }
  const all = [...map.values()]
  return [...newest(all.filter((x) => !x.gone), KEEP), ...newest(all.filter((x) => x.gone), KEEP_GONE)].sort((a, b) => (a.id < b.id ? -1 : 1))
}
export const mergeThemes = (a, b) => cleanThemes([...(a || []), ...(b || [])])
export const ownThemes = (look) => (look.themes || []).filter((x) => !x.gone)
export const ownTheme = (look, id) => ownThemes(look).find((x) => x.id === id)

const put = (list, x) => cleanThemes([...(list || []).filter((o) => o.id !== x.id), x])
// -> { themes, id } o { error: 'name' | 'colors' | 'full' }. Con id, edita o renombra ese; sin él (o si ya no existe), crea.
export function saveTheme(look, { id, name, colors }, now = Date.now()) {
  const was = id && ownTheme(look, id)
  const [n, c] = [cleanThemeName(name), cleanColors(colors)]
  if (!n) return { error: 'name' }
  if (!c) return { error: 'colors' }
  if (!was && ownThemes(look).length >= MAX_THEMES) return { error: 'full' }
  const key = was ? id : newId(now)
  return { id: key, themes: put(look.themes, { id: key, name: n, colors: c, at: Math.max(now, (was?.at || 0) + 1) }) }
}
export const dropTheme = (look, id, now = Date.now()) => put(look.themes, { id, gone: true, at: Math.max(now, (ownTheme(look, id)?.at || 0) + 1) })

// Los de un respaldo se añaden. Uno borrado aquí vuelve con otro id, porque se pidió a propósito; uno idéntico no se repite.
export function addThemes(look, raw, now = Date.now()) {
  let next = look
  let added = 0
  for (const t of cleanThemes(raw).filter((x) => !x.gone)) {
    const mine = ownThemes(next)
    if (mine.length >= MAX_THEMES || mine.some((x) => x.id === t.id || (x.name === t.name && stable(x.colors) === stable(t.colors)))) continue
    const gone = (next.themes || []).some((x) => x.id === t.id)
    next = { ...next, themes: put(next.themes, { ...t, id: gone ? newId(now + added) : t.id, at: now }) }
    added++
  }
  return { themes: next.themes, added }
}
