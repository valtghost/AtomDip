// Carpetas (lógica pura). Una carpeta es un hábito con `items`: [{ id, name, time? }] (sus subtareas). Así
// comparte frecuencia, calendario, respaldos, búsqueda, renombrar, mover y borrar con los hábitos.
//
// Marcado: es por fecha, en el mismo `completions` ({ 'YYYY-MM-DD': [ids] }), con el id de cada subtarea.
// La carpeta cuenta como UN elemento del progreso y está hecha cuando lo están todas sus subtareas:
// entonces su id también queda en `completions`. Al editar sus subtareas se recalcula de hoy en
// adelante; los días pasados no cambian de estado ni pierden marcas (ver timeline.js).
import { uid } from './habits.js'
import { padTime } from './times.js'

export const MAX_SUBTASKS = 30
export const MAX_SUBTASK_NAME = 60

export const isFolder = (h) => Array.isArray(h?.items)
export const kindOf = (h) => (isFolder(h) ? 'carpeta' : h.freq.type === 'once' ? 'evento' : 'hábito')

const nameKey = (s) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Subtareas válidas, sin nombres repetidos. `taken`: ids ya usados (los repetidos reciben otro).
export function normalizeItems(list, taken = new Set()) {
  const out = []
  const names = new Set()
  for (const x of Array.isArray(list) ? list : []) {
    const name = typeof x?.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, MAX_SUBTASK_NAME) : ''
    if (!name || names.has(nameKey(name)) || out.length >= MAX_SUBTASKS) continue
    const id = typeof x.id === 'string' && x.id.trim() && !taken.has(x.id) ? x.id : uid()
    taken.add(id)
    names.add(nameKey(name))
    const time = padTime(x.time)
    out.push({ id, name, ...(time ? { time } : {}) })
  }
  return out
}

export const allDone = (folder, ids) => folder.items.length > 0 && folder.items.every((i) => ids.includes(i.id))

const withDay = (completions, key, list) => {
  const next = { ...completions, [key]: list }
  if (!list.length) delete next[key]
  return next
}

// Marca o desmarca `id` ese día (que sea hoy lo comprueba applyToggle, en useStore): un hábito, una subtarea, o una carpeta entera.
export function toggleDone(completions, habits, key, id) {
  const cur = completions[key] || []
  const folder = habits.find((h) => isFolder(h) && (h.id === id || h.items.some((i) => i.id === id)))
  if (!folder) return withDay(completions, key, cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])
  const own = folder.items.map((i) => i.id)
  const rest = cur.filter((x) => x !== folder.id && !own.includes(x))
  let marked = own.filter((x) => cur.includes(x))
  if (id === folder.id) marked = cur.includes(folder.id) ? [] : own
  else marked = marked.includes(id) ? marked.filter((x) => x !== id) : [...marked, id]
  return withDay(completions, key, [...rest, ...marked, ...(marked.length === own.length ? [folder.id] : [])])
}

export const idsOf = (list) => list.flatMap((h) => [h.id, ...(isFolder(h) ? h.items.map((i) => i.id) : [])])

// Tras guardar o eliminar: desde hoy, quita las marcas de lo que ya no existe y recalcula las carpetas `ids`.
// Los días pasados se quedan como están.
export function syncFolders(completions, habits, ids, todayKey) {
  const known = new Set(idsOf(habits))
  const folders = habits.filter((h) => isFolder(h) && ids.includes(h.id))
  const out = {}
  for (const [key, list] of Object.entries(completions)) {
    if (key < todayKey) { out[key] = list; continue }
    let next = list.filter((x) => known.has(x))
    for (const f of folders) {
      next = next.filter((x) => x !== f.id)
      if (allDone(f, next)) next.push(f.id)
    }
    if (next.length) out[key] = next
  }
  return out
}
