// Sonidos de Enfoque: pistas, preferencia y relación con los temporizadores (lógica pura). La síntesis, en focusSoundEngine.js.
// Textos: solo enmascarar ruido y, en los binaurales, una nota honesta. Nada de frecuencias «sanadoras» (tests/focus-sound.test.js).
import { m } from '../lib/i18n.js'

// Solo de este navegador: no va en la cuenta, los respaldos, el perfil público ni Dipas.
export const FOCUS_KEY = 'atomdip:focus-sound' // { track, volume: 0-100, endPause }

const EARS = m('Requiere audífonos. Efecto moderado y variable según la persona')
export const TRACKS = [
  { id: 'brown', name: m('Ruido marrón'), text: m('Enmascara distracciones para lectura y foco profundo') },
  { id: 'pink', name: m('Ruido rosa'), text: m('Espectro cálido para reducir fatiga auditiva') },
  { id: 'white', name: m('Ruido blanco'), text: m('Enmascara ruidos bruscos del entorno') },
  { id: 'rain', name: m('Lluvia suave'), text: m('Lluvia sintética que sube y baja despacio') },
  { id: 'beat40', name: m('Binaural 40 Hz (foco)'), text: EARS, ears: true },
  { id: 'beat6', name: m('Binaural 6 Hz (calma)'), text: EARS, ears: true },
]
export const trackOf = (id) => TRACKS.find((t) => t.id === id) || TRACKS[0]

export function cleanFocus(x) {
  const volume = Number.isFinite(x?.volume) ? Math.round(Math.min(100, Math.max(0, x.volume))) : 50
  return { track: trackOf(x?.track).id, volume, endPause: x?.endPause !== false }
}
export function readFocus(store = globalThis.localStorage) {
  try { return cleanFocus(JSON.parse(store.getItem(FOCUS_KEY))) } catch { return cleanFocus() }
}
export function saveFocus(prefs, store = globalThis.localStorage) {
  try { store.setItem(FOCUS_KEY, JSON.stringify(cleanFocus(prefs))) } catch {}
}

// ¿Acaba de terminar el bloque? Una cuenta llegó a cero y no queda otra en marcha. Pausarla, reiniciarla o borrarla no es terminarla.
// Compara estados (lib/timers.js), así que vale también si la dio por terminada otra pestaña.
export const blockEnded = (before, after) =>
  Object.entries(after).some(([id, r]) => r.status === 'done' && before[id]?.status === 'running' && before[id].endsAt === r.endedAt)
  && !Object.values(after).some((r) => r.status === 'running')
