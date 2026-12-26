import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { cleanCursor, CURSOR_KEY, effectiveCursor, mountCursor, QUERIES } from '../lib/cursor.js'
import { createPref } from '../lib/pref.js'

export const cursorPref = createPref(CURSOR_KEY, cleanCursor)

const watch = (fn) => {
  const list = Object.values(QUERIES).map((q) => window.matchMedia(q))
  list.forEach((l) => l.addEventListener('change', fn))
  return () => list.forEach((l) => l.removeEventListener('change', fn))
}
const bits = () => Object.values(QUERIES).map((q) => (window.matchMedia(q).matches ? '1' : '0')).join('')
// -> { fine, reduced, forced }, al día si cambia (p. ej. al conectar un ratón)
export function usePointerEnv() {
  const s = useSyncExternalStore(watch, bits, () => '000')
  return Object.fromEntries(Object.keys(QUERIES).map((k, i) => [k, s[i] === '1']))
}

const Ring = () => <span className="cur-ring" />
const Dot = () => <span className="cur-dot" />
const Ticks = () => <span className="cur-ticks"><i /><i /><i /><i /></span>
const LEAD = { ring: Ring, 'dot-halo': Dot, reticle: Ticks, 'pill-magnet': Dot }
const TRAIL = { 'dot-halo': Ring, 'pill-magnet': Ring }
export function CursorMarks({ style }) {
  const [A, B] = [LEAD[style], TRAIL[style]]
  return <>{B && <B />}{A && <A />}</>
}

// Va al final de <body>, por encima de los modales. En táctil, con movimiento reducido o contraste forzado no existe.
export default function CustomCursor() {
  const style = effectiveCursor(cursorPref.use().style, usePointerEnv())
  return style === 'system' ? null : createPortal(<Follower key={style} style={style} />, document.body)
}

function Follower({ style }) {
  const [root, lead, trail] = [useRef(null), useRef(null), useRef(null)]
  useEffect(() => mountCursor({ root: root.current, lead: lead.current, trail: trail.current }, style), [style])
  const [A, B] = [LEAD[style], TRAIL[style]]
  return (
    <div ref={root} className="cur" data-style={style} aria-hidden="true">
      <span ref={trail} className="cur-at">{B && <B />}</span>
      <span ref={lead} className="cur-at"><A /></span>
    </div>
  )
}
