import { useSyncExternalStore } from 'react'
import { changeLook, defaultLook, LOOK_KEY, OLD_BASE_KEY, readLook } from './look.js'

// Apariencia elegida: al cambiarla se repinta al momento, también en las otras pestañas y al bajarla de la nube.
const subs = new Set()
const subscribe = (fn) => {
  subs.add(fn)
  window.addEventListener('storage', fn)
  window.addEventListener('atomdip:reload', fn)
  return () => { subs.delete(fn); window.removeEventListener('storage', fn); window.removeEventListener('atomdip:reload', fn) }
}
let unsaved = null // sin sitio en localStorage: vale mientras la app siga abierta
let last = { raw: undefined, look: null } // el mismo objeto mientras no cambie lo guardado
function current() {
  if (unsaved) return unsaved
  let raw = null
  try { raw = `${localStorage.getItem(LOOK_KEY)}|${localStorage.getItem(OLD_BASE_KEY)}` } catch {}
  if (raw !== last.raw) last = { raw, look: readLook() }
  return last.look
}
export const setLook = (patch) => editLook((look) => changeLook(look, patch))
// fn: apariencia -> la nueva (temas propios)
export function editLook(fn) {
  const next = fn(current())
  try { localStorage.setItem(LOOK_KEY, JSON.stringify(next)); unsaved = null } catch { unsaved = next }
  subs.forEach((fn) => fn())
}
const initial = defaultLook()
export const useLook = () => useSyncExternalStore(subscribe, current, () => initial)
