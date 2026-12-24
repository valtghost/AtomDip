// Selección múltiple de hábitos (lógica pura). Una selección es un Set de ids.
import { isFolder } from './folders.js'
import { isQuit } from './quit.js'

export function toggleId(selected, id) {
  const next = new Set(selected)
  if (!next.delete(id)) next.add(id)
  return next
}
export const allSelected = (selected, habits) => habits.length > 0 && habits.every((h) => selected.has(h.id))
// Todo o nada, según lo que falte.
export const toggleAll = (selected, habits) => new Set(allSelected(selected, habits) ? [] : habits.map((h) => h.id))
// Sin lo que ya no existe (otra pestaña o la sincronización lo quitaron). El mismo Set si no cambia nada.
export function prune(selected, habits) {
  const ids = new Set(habits.map((h) => h.id))
  return [...selected].every((id) => ids.has(id)) ? selected : new Set([...selected].filter((id) => ids.has(id)))
}

const n = (count, one, many) => count > 0 && `${count} ${count === 1 ? one : many}`
// Qué se va a eliminar: { list, text: «2 hábitos, 1 carpeta (4 subtareas) y 1 por dejar o moderar», goals: metas abiertas que los usan }
export function deletionSummary(selected, habits, goals, today) {
  const list = habits.filter((h) => selected.has(h.id))
  const [folders, quits] = [list.filter(isFolder), list.filter(isQuit)]
  const events = list.filter((h) => !isFolder(h) && h.freq.type === 'once').length
  const subs = folders.reduce((a, f) => a + f.items.length, 0)
  const parts = [
    n(list.length - folders.length - quits.length - events, 'hábito', 'hábitos'), folders.length > 0 && `${n(folders.length, 'carpeta', 'carpetas')} (${n(subs, 'subtarea', 'subtareas')})`,
    n(quits.length, 'hábito a dejar o moderar', 'hábitos a dejar o moderar'), n(events, 'evento de un día', 'eventos de un día'),
  ].filter(Boolean)
  return {
    list, text: parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0] || '',
    goals: goals.items.filter((g) => g.type === 'habits' && g.state === 'open' && g.targetDate >= today && g.links.some((l) => selected.has(l.id))).map((g) => g.title),
  }
}
