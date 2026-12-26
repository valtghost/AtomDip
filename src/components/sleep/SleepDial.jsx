import { useEffect, useId, useRef } from 'react'
import { Moon, Sun } from 'lucide-react'
import './dial.css'
import { arc, cyclesOf, DAY, dragTo, minutesAt, minutesOf, moonOf, pointAt, spanOf, stepTo, timeOf } from '../../sleep/dial.js'
import { hoursText } from '../../sleep/insight.js'
import { askSound } from '../../lib/useUiSound.js'
import { useFmtTime } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

const SIZE = 320
const C = SIZE / 2
const R = 132 // centro de la pista
const W = 34 // ancho de la pista
const line = (m, a, b) => { const [x, y] = pointAt(m, a, C); const [X, Y] = pointAt(m, b, C); return `M${x.toFixed(1)} ${y.toFixed(1)}L${X.toFixed(1)} ${Y.toFixed(1)}` }
// Marcas cada 15 min; más largas las medias horas y las horas. Tres trazos fijos: no se recalculan nunca.
const marks = (every, skip, len) => Array.from({ length: DAY / every }, (_, i) => i * every).filter((m) => m % skip).map((m) => line(m, 110, 110 - len)).join('')
const QUARTERS = marks(15, 30, 3)
const HALVES = marks(30, 60, 5)
const HOURS = Array.from({ length: 24 }, (_, i) => line(i * 60, 110, i % 6 ? 101 : 98)).join('')
const NUMBERS = [0, 3, 6, 9, 12, 15, 18, 21]
const WARM = 18 // capas del degradado hacia el despertar: cada una empieza algo después y todas llegan al final, así no se ven juntas

const buzz = () => { try { if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(6) } catch {} }

// Reloj de 24 h para elegir una noche: arrastrar la luna, el sol o el arco entero, a saltos de 15 min. from, to: 'HH:MM' (vacías: se enseña `idle` y
// no se guarda nada hasta mover algo). hours: lo dormido de verdad (cambia con el horario de verano). now: hora actual 'HH:MM' en la zona elegida.
// Al arrastrar solo se dibuja cuando cambia el cuarto de hora: sin desenfoques ni medidas en cada movimiento.
export default function SleepDial({ from, to, hours, goal, now, idle, onChange }) {
  const svg = useRef(null)
  const drag = useRef(null)
  const frame = useRef(0)
  const id = useId()
  const show = useFmtTime()
  const set = !!(minutesOf(from) != null && minutesOf(to) != null)
  const at = set ? { from: minutesOf(from), to: minutesOf(to) } : { from: minutesOf(from) ?? idle.from, to: minutesOf(to) ?? idle.to }
  const live = useRef(at)
  live.current = at
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const move = (next) => {
    if (next.from === live.current.from && next.to === live.current.to) return false
    live.current = next
    askSound('tick', { within: 60000 })
    onChange({ from: timeOf(next.from), to: timeOf(next.to) })
    return true
  }
  const pointed = (e, box) => minutesAt(e.clientX - box.x, e.clientY - box.y)
  const down = (part) => (e) => {
    if (e.button || drag.current) return
    const r = svg.current.getBoundingClientRect() // una sola medida por arrastre
    const box = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    drag.current = { part, box, id: e.pointerId, start: live.current, grab: pointed(e, box) }
    svg.current.setPointerCapture(e.pointerId)
    if (part !== 'arc') e.currentTarget.focus({ preventScroll: true })
    e.preventDefault()
  }
  const apply = () => {
    frame.current = 0
    const d = drag.current
    if (d?.last != null && move(dragTo(d.part, d.start, d.last, d.grab, live.current))) buzz()
  }
  const onMove = (e) => {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    d.last = pointed(e, d.box)
    if (!frame.current) frame.current = requestAnimationFrame(apply)
  }
  const up = (e) => {
    if (drag.current?.id !== e.pointerId) return
    if (frame.current) { cancelAnimationFrame(frame.current); apply() }
    drag.current = null
  }
  const onKey = (part) => (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (!dir) return
    e.preventDefault()
    move(stepTo(part, live.current, dir))
  }

  const span = spanOf(at.from, at.to)
  const slept = set && hours != null ? hours : span / 60
  const phase = moonOf(slept, goal)
  const [nx, ny] = pointAt(minutesOf(now), R + W / 2 + 5, C)
  const handle = (part, Icon, label) => {
    const [x, y] = pointAt(at[part], R, C)
    return (
      <g role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={DAY - 1} aria-valuenow={at[part]} aria-valuetext={show(timeOf(at[part]))} aria-describedby={`${id}t`}
        className={`dial-end dial-${part}`} style={{ transform: `translate(${x}px, ${y}px)` }} onPointerDown={down(part)} onKeyDown={onKey(part)}>
        <circle r="24" fill="transparent" />
        <circle r="16" className="dial-knob" />
        <Icon x="-9" y="-9" width="18" height="18" aria-hidden="true" />
      </g>
    )
  }
  return (
    <div className="dial" data-set={set || undefined}>
      <svg ref={svg} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label={tr('Reloj de sueño')} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up}>
        <circle cx={C} cy={C} r={R} className="dial-track" strokeWidth={W} />
        <circle cx={C} cy={C} r={R + W / 2 - 1} className="dial-edge" />
        <circle cx={C} cy={C} r={R - W / 2 + 1} className="dial-edge" opacity=".5" />
        <g className="dial-marks" aria-hidden="true"><path d={QUARTERS} opacity=".45" /><path d={HALVES} opacity=".7" /><path d={HOURS} strokeWidth="1.8" /></g>
        <g className="dial-hours" aria-hidden="true">{NUMBERS.map((h) => { const [x, y] = pointAt(h * 60, 86, C); return <text key={h} x={x} y={y}>{h}</text> })}</g>
        <g className="dial-arc" onPointerDown={down('arc')}>
          <path d={arc(at.from, span, R, C)} strokeWidth={W - 4} strokeLinecap="round" className="dial-night" />
          <path d={arc(at.from, span, R, C)} strokeWidth={W - 4} strokeLinecap="round" className="dial-tint" />
          {Array.from({ length: WARM }, (_, i) => { const skip = span * (0.3 + 0.7 * Math.sqrt(i / WARM)); return <path key={i} d={arc(at.from + skip, span - skip, R, C)} strokeWidth={W - 4} className="dial-dawn" /> })}
          {cyclesOf(at.from, at.to).map((m, i) => { const [x, y] = pointAt(m, R, C); return <circle key={i} cx={x} cy={y} r="2.2" className="dial-cycle" /> })}
        </g>
        <g className="dial-now" aria-hidden="true"><circle cx={nx} cy={ny} r="7" opacity=".3" /><circle cx={nx} cy={ny} r="3.4" /></g>
        {handle('from', Moon, tr('Hora de dormirse'))}
        {handle('to', Sun, tr('Hora de despertar'))}
      </svg>
      <div className="dial-center">
        <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
          <mask id={`${id}m`}><rect width="40" height="40" fill="#fff" /><circle cx={20 + phase * 34} cy={20 - phase * 6} r="15" fill="#000" /></mask>
          <circle cx="20" cy="20" r="15" className="dial-moon-off" /><circle cx="20" cy="20" r="15" className="dial-moon" mask={`url(#${id}m)`} />
        </svg>
        <p id={`${id}t`} className="dial-text"><strong>{set ? hoursText(slept) : tr('Mueve la luna y el sol')}</strong><span>{show(timeOf(at.from))} → {show(timeOf(at.to))}</span></p>
      </div>
    </div>
  )
}
