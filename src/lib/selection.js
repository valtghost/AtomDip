// Selección múltiple de hábitos (lógica pura). Una selección es un Set de ids.
import { isFolder } from './folders.js'
import { isQuit } from './quit.js'
import { tr, listAnd, trn } from './i18n.js'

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

// Qué se va a eliminar: { list, text: «2 hábitos, 1 carpeta (4 subtareas) y 1 por dejar o moderar», goals: metas abiertas que los usan }
export function deletionSummary(selected, habits, goals, today) {
  const list = habits.filter((h) => selected.has(h.id))
  const [folders, quits] = [list.filter(isFolder), list.filter(isQuit)]
  const events = list.filter((h) => !isFolder(h) && h.freq.type === 'once').length
  const subs = folders.reduce((a, f) => a + f.items.length, 0)
  const parts = [
    (list.length - folders.length - quits.length - events) > 0 && trn(list.length - folders.length - quits.length - events, '{n} hábito', '{n} hábitos'), folders.length > 0 && `${trn(folders.length, '{n} carpeta', '{n} carpetas')} (${trn(subs, '{n} subtarea', '{n} subtareas')})`,
    quits.length > 0 && trn(quits.length, '{n} hábito a dejar o moderar', '{n} hábitos a dejar o moderar'), events > 0 && trn(events, '{n} evento de un día', '{n} eventos de un día'),
  ].filter(Boolean)
  return {
    list, text: listAnd(parts),
    goals: goals.items.filter((g) => g.type === 'habits' && g.state === 'open' && g.targetDate >= today && g.links.some((l) => selected.has(l.id))).map((g) => g.title),
  }
}
