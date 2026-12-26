import { useSyncExternalStore } from 'react'

// Preferencia de este navegador (localStorage): no va en la cuenta ni en los respaldos. Se repinta al cambiarla, también en las otras pestañas.
// Devuelve de set si se pudo guardar.
// clean(x): valor válido a partir de lo guardado o de undefined (los valores por defecto).
export function createPref(key, clean) {
  let value = null
  let stuck = false // lo último no cupo en el navegador: lo que hay en memoria es lo bueno
  const subs = new Set()
  const read = () => { try { return clean(JSON.parse(localStorage.getItem(key))) } catch { return clean() } }
  const get = () => (value ??= read())
  const emit = () => subs.forEach((fn) => fn())
  const outside = (e) => { if (!stuck && (e.type === 'atomdip:reload' || e.key === key || e.key === null)) { value = null; emit() } }
  const listen = (how) => { for (const t of ['storage', 'atomdip:reload']) globalThis[how]?.(t, outside) }
  const subscribe = (fn) => {
    if (!subs.size) listen('addEventListener')
    subs.add(fn)
    return () => { subs.delete(fn); if (!subs.size) listen('removeEventListener') }
  }
  return {
    get,
    subscribe,
    set(patch) {
      value = clean({ ...get(), ...patch })
      try { localStorage.setItem(key, JSON.stringify(value)); stuck = false } catch { stuck = true }
      emit()
      return !stuck
    },
    use: () => useSyncExternalStore(subscribe, get, get),
  }
}
