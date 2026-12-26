// Lo poco de la tarjeta diaria que hace falta al abrir. El banco de frases y su lógica (wisdom.js) se descargan aparte.
export const DAILY_KEY = 'atomdip:daily' // { mode, trigger: { id, day } o null (solo vale ese día), read: día en que se leyó, pick: { key, id, why }, seen: [id], lo último primero }
export const held = { state: null } // sin sitio en localStorage: vale mientras la app siga abierta

// «Empezar de 0»: se va todo, también el modo, que ahora dice cómo estabas. Encendido o apagado (look.daily) y los versículos sí se conservan.
export function resetDaily(store) {
  held.state = null
  store.removeItem(DAILY_KEY)
}
// ¿Ya se leyó ese día? Para guardar el sitio justo mientras llega la tarjeta.
export function readOn(day, store = globalThis.localStorage) {
  try { return (held.state || JSON.parse(store.getItem(DAILY_KEY)))?.read === day } catch { return false }
}
