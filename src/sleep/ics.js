// Alarmas en un archivo de calendario (.ics, RFC 5545), con aviso a la hora. Es la vía para que las tenga el teléfono, que sí suena bloqueado.
// Las horas van «flotantes» (sin zona, sección 3.3.5): la misma hora de reloj esté donde esté el teléfono, como un despertador.
import { labelOf, nextRing } from './alarms.js'

const BY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const text = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')
// Líneas de hasta 75 octetos; lo que sigue empieza con un espacio. Sin partir un carácter.
function fold(line) {
  const out = []
  let [part, size] = ['', 0]
  for (const c of line) {
    const n = new TextEncoder().encode(c).length
    if (size + n > 74) { out.push(part); part = ' '; size = 1 }
    part += c
    size += n
  }
  return [...out, part].join('\r\n')
}

// list: activeAlarms(...). Las de una sola vez que ya pasaron no se incluyen. -> texto, o '' si no hay ninguna
export function calendarFile(list, now, zone) {
  const stamp = `${new Date(now).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
  const events = list.flatMap((a) => {
    const next = nextRing(a, now, zone)
    if (!next) return []
    const start = `${next.key.replaceAll('-', '')}T${a.time.replace(':', '')}00`
    const name = text(labelOf(a))
    return ['BEGIN:VEVENT', `UID:${text(a.id)}@atomdip`, `DTSTAMP:${stamp}`, `DTSTART:${start}`, 'DURATION:PT5M', ...(a.days ? [`RRULE:FREQ=WEEKLY;BYDAY=${a.days.map((d) => BY[d]).join(',')}`] : []),
      `SUMMARY:${name}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', `DESCRIPTION:${name}`, 'END:VALARM', 'END:VEVENT']
  })
  return events.length ? `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AtomDip//ES', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n` : ''
}
