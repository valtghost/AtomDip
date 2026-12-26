// Cursor propio (sin React): estilos, cuándo se usa el del sistema y el seguimiento del puntero. El dibujo, en components/CustomCursor.jsx.
//
// El cursor nativo solo se oculta con <html data-cursor>, que se pone en el mismo fotograma en que el propio ya está pintado en su sitio y se quita al
// salir de la ventana, con un error o al desmontar. Sobre lo que tiene un cursor útil (NATIVE) index.css no lo oculta nunca.
export const CURSOR_KEY = 'atomdip:cursor' // { style, last? }: de este navegador, porque depende del equipo
export const CURSORS = ['ring', 'dot-halo', 'reticle', 'pill-magnet', 'system']
const own = (s) => s !== 'system' && CURSORS.includes(s)
// last: con el del sistema puesto, el propio que había antes, para volver a él.
export const cleanCursor = (x) => ({ style: CURSORS.includes(x?.style) ? x.style : 'ring', ...(x?.style === 'system' && own(x.last) ? { last: x.last } : {}) })
export const chooseCursor = (now, style) => ({ style, last: own(now.style) ? now.style : now.last })
// Un toque: del propio al del sistema, y de vuelta al mismo.
export const toggleCursor = (now) => chooseCursor(now, now.style === 'system' ? now.last || 'ring' : 'system')

export const QUERIES = { fine: '(hover: hover) and (pointer: fine)', reduced: '(prefers-reduced-motion: reduce)', forced: '(forced-colors: active)' }
// Por qué manda el del sistema: 'touch' | 'forced' | 'reduced' | ''
export const whySystem = ({ fine, reduced, forced }) => (!fine ? 'touch' : forced ? 'forced' : reduced ? 'reduced' : '')
export const effectiveCursor = (style, env) => (whySystem(env) ? 'system' : cleanCursor({ style }).style)

// La misma lista está en index.css (tests/cursor.test.js): texto, no permitido, redimensionar, arrastrar, marcos y listas en la capa superior.
export const NATIVE = 'input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, iframe, :disabled, [popover], [draggable="true"], .cursor-not-allowed, .cursor-ew-resize'
const OVER = 'a[href], button, label, summary, input, [role="slider"], .cursor-pointer'
// Muchas cosas pequeñas juntas: aquí un anillo que crece taparía lo de al lado, así que se encoge a un punto.
export const DENSE = '.rows, .habit-list, .calendar-scroll, .icon-btn, .check, nav, table, ul, [data-menu], [role="menu"], [role="radiogroup"], [role="group"], [role="toolbar"], [role="listbox"]'
const CTA = '[data-magnet], .btn-primary, .dipas-fab'
const LAG = { 'dot-halo': 60, 'pill-magnet': 45 } // ms: lo que tarda el anillo en alcanzar el punto
const PULL = 0.4 // cuánto se acerca el anillo al centro de un botón principal

// root: caja con los atributos de estado · lead: va clavado al puntero · trail: el anillo que lo sigue (o va clavado también)
export function mountCursor({ root, lead, trail }, style, win = window) {
  const doc = win.document
  const html = doc.documentElement
  const at = (el, x, y) => { el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)` }
  let [x, y, tx, ty, frame, then, shown, seen, native, center, over, picking] = [0, 0, 0, 0, 0, 0, false, null, false, null, false, false]

  const rest = () => {
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    shown = false
    root.removeAttribute('data-on')
  }
  const leave = () => { rest(); seen = null; html.removeAttribute('data-cursor') }

  // Solo al cambiar de elemento: ni medidas ni búsquedas en cada movimiento.
  const look = (el) => {
    if (el === seen) return
    seen = el
    native = !el?.closest || !!el.closest(NATIVE)
    const cta = !native && style === 'pill-magnet' ? el.closest(CTA) : null
    const r = cta?.getBoundingClientRect()
    center = r ? [r.left + r.width / 2, r.top + r.height / 2] : null
    over = !native && !!el.closest(OVER)
    // Sobre texto suelto o en zonas densas, pequeño: no tapa lo que se lee ni lo que se va a pulsar.
    const text = !native && !over && [...(el.childNodes || [])].some((n) => n.nodeType === 3 && n.data.trim())
    root.toggleAttribute('data-over', over)
    root.toggleAttribute('data-small', !cta && !native && (text || !!el.closest(DENSE)))
    root.toggleAttribute('data-cta', !!cta)
  }

  const tick = (now) => {
    frame = 0
    const [gx, gy] = center ? [x + (center[0] - x) * PULL, y + (center[1] - y) * PULL] : [x, y]
    const k = shown && LAG[style] ? 1 - Math.exp(-Math.min(50, Math.max(0, now - then)) / LAG[style]) : 1
    then = now
    tx += (gx - tx) * k
    ty += (gy - ty) * k
    const near = Math.abs(gx - tx) + Math.abs(gy - ty) < 0.3
    if (near) { tx = gx; ty = gy }
    at(lead, x, y)
    at(trail, tx, ty)
    if (!shown) {
      shown = true
      root.setAttribute('data-on', '')
      html.setAttribute('data-cursor', '')
    }
    if (!near) frame = win.requestAnimationFrame(safe(tick))
  }

  const move = (e) => {
    if (e.pointerType !== 'mouse') return leave()
    if (!e.buttons) picking = false
    if (picking) return leave() // seleccionando texto: el del sistema, con su barra
    x = e.clientX
    y = e.clientY
    look(e.target)
    if (native) return rest()
    if (frame) return
    then = win.performance.now()
    frame = win.requestAnimationFrame(safe(tick))
  }
  const press = (e) => {
    if (e.type === 'pointerdown') { picking = false; move(e); picking = !over && e.button === 0 } else picking = false
    root.toggleAttribute('data-down', e.type === 'pointerdown' && e.pointerType === 'mouse')
  }
  const out = (e) => { if (!e.relatedTarget) leave() }
  // Solo la ventana: capturando, aquí llega también el blur de cada campo o botón, y quitar data-cursor recalcula el estilo de toda la página.
  const blur = (e) => { if (e.target === win) leave() }

  // Ante cualquier error vuelve el cursor del sistema y este deja de escuchar.
  const safe = (fn) => (e) => { try { fn(e) } catch { stop() } }
  const on = [[doc, 'pointermove', safe(move)], [doc, 'pointerover', safe(move)], [doc, 'pointerdown', safe(press)], [doc, 'pointerup', safe(press)], [doc, 'pointerout', out], [doc, 'pointercancel', leave], [doc, 'dragstart', leave], [doc, 'visibilitychange', leave], [win, 'blur', blur]]
  function stop() {
    for (const [target, type, fn] of on) target.removeEventListener(type, fn, true)
    leave()
  }
  for (const [target, type, fn] of on) target.addEventListener(type, fn, { capture: true, passive: true })
  return stop
}
