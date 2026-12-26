import { useLayoutEffect, useRef } from 'react'
import { slideFrames } from './slide.js'

// ---------- pastilla deslizante ----------
// Fondo activo compartido de pestañas y controles segmentados: un solo elemento absoluto
// (.sliding-pill) detrás de los botones que se desliza al cambiar de opción. Se coloca de golpe en su
// destino y el recorrido se anima solo con transform (translate3d + scaleX): sale de la caja anterior, a
// mitad de camino se estira para cubrir las dos y acaba en la nueva. Cambiar left/right en cada
// fotograma obligaría a recolocar.
// - Primera carga, redimensionado, cambio de fuente o reflow: se recoloca sin animar (ResizeObserver).
// - Contenedor oculto (display: none): se coloca al hacerse visible.
// - prefers-reduced-motion: cambio instantáneo.
const SLIDE = { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }

const sameBox = (a, b) => a && b && ['left', 'width', 'top', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.1)

// `index`: posición del elemento activo entre los hijos del contenedor (sin contar la pastilla).
export function useSlidingPill(ref, index) {
  const state = useRef({ index: null, box: null })

  // Mide el elemento activo respecto al borde de relleno del contenedor (rects: admite subpíxeles
  // y no le afecta un translate común, como el del imán).
  const place = (animate) => {
    const box = ref.current
    const pill = box?.querySelector(':scope > [data-pill]')
    if (!pill) return
    const items = [...box.children].filter((c) => c !== pill)
    const el = items[index]
    if (!el) { // ninguna opción activa (p. ej. Estadísticas, que no está en la barra)
      pill.style.visibility = 'hidden'
      state.current.box = null
      return
    }
    if (!box.offsetWidth) return // oculto: el ResizeObserver lo colocará al mostrarse
    const b = box.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    // bordes con decimales (clientLeft redondea; con zoom un borde de 1px puede medir 0,8px)
    const cs = getComputedStyle(box)
    const next = {
      left: r.left - b.left - parseFloat(cs.borderLeftWidth),
      width: r.width,
      top: r.top - b.top - parseFloat(cs.borderTopWidth),
      height: r.height,
    }
    if (sameBox(next, state.current.box) && pill.style.visibility !== 'hidden') return
    let from = state.current.box
    if (animate && pill.getAnimations().length) { const p = pill.getBoundingClientRect(); from = { left: p.left - b.left - parseFloat(cs.borderLeftWidth), width: p.width } } // a medio camino: sigue desde ahí
    pill.getAnimations().forEach((a) => a.cancel())
    pill.style.left = `${next.left}px`
    pill.style.width = `${next.width}px`
    pill.style.top = `${next.top}px`
    pill.style.height = `${next.height}px`
    pill.style.visibility = ''
    state.current.box = next
    if (animate && from && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) pill.animate(slideFrames(from, next), SLIDE).onfinish = () => state.current.settle?.()
  }

  state.current.place = place

  // Cambio de opción: anima (sin animar la primera vez). Se mide en el fotograma siguiente: aquí obligaría a recolocar ya toda la página,
  // con el panel nuevo recién montado. Volver a pintar sin cambiar de opción no mide nada: los cambios de tamaño los ve el ResizeObserver.
  useLayoutEffect(() => {
    const prev = state.current.index
    state.current.index = index
    if (prev == null) { place(false); return }
    const frame = requestAnimationFrame(() => place(prev >= 0 && prev !== index))
    return () => cancelAnimationFrame(frame)
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cambios de tamaño del contenedor o de cualquier botón: recoloca sin animar. Si la pastilla se
  // está deslizando, no se corta el deslizamiento: se recoloca al terminar.
  useLayoutEffect(() => {
    const box = ref.current
    const pill = box?.querySelector(':scope > [data-pill]')
    const seen = state.current.seen
    if (seen && box && seen.length === box.children.length && seen.every((c, i) => c === box.children[i])) return // ya se observan estos
    state.current.stop?.()
    state.current.seen = null
    if (!pill || typeof ResizeObserver !== 'function') return
    let pending = false
    const sliding = () => pill.getAnimations().some((a) => a.playState === 'running')
    const ro = new ResizeObserver(() => {
      if (sliding()) pending = true
      else state.current.place(false)
    })
    state.current.settle = () => {
      if (pending && !sliding()) { pending = false; state.current.place(false) }
    }
    ro.observe(box)
    for (const c of box.children) ro.observe(c)
    state.current.seen = [...box.children]
    state.current.stop = () => ro.disconnect()
  })
  useLayoutEffect(() => () => { state.current.stop?.(); state.current.seen = null }, [])
}

// La pastilla sola (primer hijo del contenedor, que debe ser `relative`), para usar con el hook.
// Oculta hasta la primera medida, así nunca aparece en un sitio equivocado.
export function Pill({ className = '' }) {
  return <span data-pill aria-hidden="true" className={`sliding-pill ${className}`} style={{ visibility: 'hidden' }} />
}

// Contenedor + pastilla. `pillClassName`: color y radio del fondo activo (los mismos de antes).
// Los hijos deben ser los botones, en orden; reciben `relative` para quedar sobre la pastilla.
export default function PillGroup({ index, pillClassName, className = '', children, ref, ...rest }) {
  const inner = useRef(null)
  useSlidingPill(inner, index)
  const setRef = (node) => {
    inner.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }
  return (
    <div ref={setRef} className={`relative ${className}`} {...rest}>
      <Pill className={pillClassName} />
      {children}
    </div>
  )
}
