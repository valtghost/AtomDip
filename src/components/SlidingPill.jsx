import { useLayoutEffect, useRef } from 'react'

// ---------- pastilla deslizante ----------
// Fondo activo compartido de pestañas y controles segmentados: un solo elemento absoluto
// (.sliding-pill) detrás de los botones que se desliza al cambiar de opción. Se anima `left` y
// `right` por separado (index.css): el borde delantero se mueve primero y el trasero le alcanza
// un poco después, así la pastilla se estira y vuelve a su tamaño. Mismo color y radio que el
// fondo que antes llevaba el propio botón, así que en reposo se ve igual.
// - Primera carga, redimensionado, cambio de fuente o reflow: se recoloca sin animar (ResizeObserver).
// - Contenedor oculto (display: none): se coloca al hacerse visible.
// - prefers-reduced-motion: --dur casi 0 → cambio instantáneo.

const sameBox = (a, b) => a && b && ['left', 'right', 'top', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.1)

// `index`: posición del elemento activo entre los hijos del contenedor (sin contar la pastilla).
export function useSlidingPill(ref, index) {
  const state = useRef({ index: null, box: null })

  // Mide el elemento activo respecto al borde de relleno del contenedor (rects: admite subpíxeles
  // y no le afecta un translate común, como el del imán).
  const place = (animate, dir) => {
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
      right: b.right - r.right - parseFloat(cs.borderRightWidth),
      top: r.top - b.top - parseFloat(cs.borderTopWidth),
      height: r.height,
    }
    if (sameBox(next, state.current.box) && pill.style.visibility !== 'hidden') return
    if (animate) pill.dataset.dir = dir
    else delete pill.dataset.dir
    pill.style.left = `${next.left}px`
    pill.style.right = `${next.right}px`
    pill.style.top = `${next.top}px`
    pill.style.height = `${next.height}px`
    pill.style.visibility = ''
    state.current.box = next
  }

  // Cambio de opción: anima en la dirección del movimiento (sin animar la primera vez).
  useLayoutEffect(() => {
    const prev = state.current.index
    state.current.index = index
    place(prev != null && prev >= 0 && prev !== index, prev != null && index < prev ? 'back' : 'fwd')
  })

  // Cambios de tamaño del contenedor o de cualquier botón: recoloca sin animar. Si la pastilla se
  // está deslizando (p. ej. el font-weight de la pestaña nueva aún está en transición y cambia su
  // ancho), no se corta el deslizamiento: se recoloca al terminar.
  useLayoutEffect(() => {
    const box = ref.current
    const pill = box?.querySelector(':scope > [data-pill]')
    if (!pill || typeof ResizeObserver !== 'function') return
    let pending = false
    const sliding = () => pill.getAnimations().some((a) => a.playState === 'running')
    const ro = new ResizeObserver(() => {
      if (sliding()) pending = true
      else place(false)
    })
    const onEnd = () => {
      if (pending && !sliding()) { pending = false; place(false) }
    }
    ro.observe(box)
    for (const c of box.children) ro.observe(c)
    pill.addEventListener('transitionend', onEnd)
    pill.addEventListener('transitioncancel', onEnd)
    return () => {
      ro.disconnect()
      pill.removeEventListener('transitionend', onEnd)
      pill.removeEventListener('transitioncancel', onEnd)
    }
  })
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
