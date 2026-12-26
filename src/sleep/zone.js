// Zonas horarias (lógica pura, con Intl). Aquí se pasa de una hora de reloj en una zona a su instante real, y al revés.
//
// REGLA: la zona elegida manda en las alarmas y en cómo se ven las horas de sueño. NUNCA en qué día es «hoy»: eso lo dice la fecha del
// dispositivo (lib/dates.js) en toda la app. Por eso cambiarla no reabre un día cerrado, no lo repite ni toca una racha.
//
// Las duraciones se calculan siempre con instantes (ms): así salen bien al cruzar la medianoche y al cambiar la hora por el horario de verano.
const formats = new Map()
function format(zone) {
  let f = formats.get(zone)
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })))
  return f
}

// Con forma de nombre IANA («America/Lima», «UTC»). Un nombre que este navegador no conozca se conserva: otro sí puede conocerlo.
export const isZoneName = (z) => typeof z === 'string' && z.length <= 40 && /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(z)
export const isZone = (z) => { if (!isZoneName(z)) return false; try { format(z); return true } catch { return false } }
export const deviceZone = () => { try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return isZone(z) ? z : 'UTC' } catch { return 'UTC' } }
// La zona que se usa: la elegida o, si falta o aquí no se conoce, la del dispositivo.
export const zoneOf = (region) => (isZone(region?.zone) ? region.zone : deviceZone())
export const canonical = (z) => { try { return new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone } catch { return z } }

const pad = (n) => String(n).padStart(2, '0')
const parts = (ms, zone) => Object.fromEntries(format(zone).formatToParts(new Date(ms)).map((p) => [p.type, Number(p.value)]))

// Un instante, en el reloj de esa zona. -> { key: 'YYYY-MM-DD', time: 'HH:MM', minutes }
export function wallOf(ms, zone) {
  const p = parts(ms, zone)
  return { key: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}`, minutes: p.hour * 60 + p.minute }
}
// Minutos de diferencia con UTC en ese instante (Lima: -300).
export function offsetAt(ms, zone) {
  const p = parts(ms, zone)
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000)
}

// Una hora de reloj de un día en esa zona -> su instante. Al adelantar el reloj hay una hora que no existe: vale la misma, corrida lo que se
// adelantó (las 2:30 son las 3:30). Al atrasarlo, una pasa dos veces: vale la primera.
export function instantOf(key, time, zone) {
  const [y, m, d] = key.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, h, min)
  const before = offsetAt(wall - 86400000, zone)
  const after = offsetAt(wall + 86400000, zone)
  const hit = [wall - before * 60000, wall - after * 60000].filter((t) => offsetAt(t, zone) === (wall - t) / 60000)
  return hit.length ? Math.min(...hit) : wall - before * 60000
}
export const shiftKey = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
export const weekdayOf = (key) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7 // 0 = lunes

// La última vez que ese reloj marcó `time`, sin pasar de `ms`.
export function lastAt(time, ms, zone) {
  const { key } = wallOf(ms, zone)
  for (const k of [key, shiftKey(key, -1), shiftKey(key, -2)]) { const t = instantOf(k, time, zone); if (t <= ms) return t }
  return null
}

// ¿Marcan ahora la misma hora las dos zonas?
export const sameClock = (a, b, ms) => offsetAt(ms, a) === offsetAt(ms, b)
// «UTC−5», «UTC+5:30»
export function offsetText(ms, zone) {
  const o = offsetAt(ms, zone)
  const n = Math.abs(o)
  return `UTC${o ? (o < 0 ? '\u2212' : '+') + Math.floor(n / 60) + (n % 60 ? `:${pad(n % 60)}` : '') : ''}`
}
export const cityOf = (zone) => zone.split('/').at(-1).replaceAll('_', ' ')
