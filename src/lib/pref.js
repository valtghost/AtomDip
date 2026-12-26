import { useSyncExternalStore } from 'react'

// Preferencia de este navegador (localStorage): no va en la cuenta ni en los respaldos. Se repinta al cambiarla, también en las otras pestañas.
// clean(x): valor válido a partir de lo guardado o de undefined (los valores por defecto).
export function createPref(key, clean) {
  let value = null
  const subs = new Set()
  const read = () => { try { return clean(JSON.parse(localStorage.getItem(key))) } catch { return clean() } }
  const get = () => (value ??= read())
  const emit = () => subs.forEach((fn) => fn())
  const outside = (e) => { if (e.key === key || e.key === null) { value = null; emit() } }
  const subscribe = (fn) => {
    if (!subs.size) globalThis.addEventListener?.('storage', outside)
    subs.add(fn)
    return () => { subs.delete(fn); if (!subs.size) globalThis.removeEventListener?.('storage', outside) }
  }
  return {
    get,
    subscribe,
    set(patch) {
      value = clean({ ...get(), ...patch })
      try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
      emit()
    },
    use: () => useSyncExternalStore(subscribe, get, get),
  }
}
