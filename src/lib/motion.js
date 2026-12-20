import { useEffect } from 'react'
import { flushSync } from 'react-dom'

// Utilidades de movimiento. Velocidad e intensidad se ajustan en las variables CSS
// de la sección "Animaciones" de src/index.css (:root), no aquí.

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- shared element ----------
// El título del hábito (o el botón "Nuevo hábito") "viaja" hasta el modal con la
// View Transitions API. Solo un elemento puede llevar el nombre a la vez: la fila lo
// lleva antes de abrir, el modal mientras está abierto y la fila otra vez al cerrar.
export const SHARED_NAME = 'habito'

const canViewTransition = () => typeof document.startViewTransition === 'function' && !reducedMotion()

const quiet = (t) => {
  t.ready.catch(() => {})
  t.updateCallbackDone.catch(() => {})
  return t
}

// Abre: `update` debe montar el modal (que lleva SHARED_NAME en su elemento equivalente).
export function openShared(sourceEl, update) {
  if (!sourceEl || !canViewTransition()) return update() // fallback: sin animación
  sourceEl.style.viewTransitionName = SHARED_NAME
  quiet(document.startViewTransition(() => {
    sourceEl.style.viewTransitionName = ''
    flushSync(update)
  })).finished.catch(() => {}).finally(() => { sourceEl.style.viewTransitionName = '' })
}

// Cierra: `update` desmonta el modal y el nombre vuelve al elemento de origen.
export function closeShared(sourceEl, update) {
  if (!sourceEl?.isConnected || !canViewTransition()) return update()
  const t = quiet(document.startViewTransition(() => {
    flushSync(update)
    if (sourceEl.isConnected) sourceEl.style.viewTransitionName = SHARED_NAME
  }))
  t.finished.catch(() => {}).finally(() => { sourceEl.style.viewTransitionName = '' })
}

// ---------- magnification ----------
// Efecto lupa tipo dock en la barra de pestañas de escritorio. Escala solo las
// etiquetas [data-mag] (transform), así el layout y la "píldora" activa no cambian.
// Sin re-render de React: todo va por refs y estilos inline, a 1 cálculo por frame.
export function useMagnification(ref) {
  useEffect(() => {
    const bar = ref.current
    if (!bar) return
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)')
    let items = []
    let max = 0.2
    let sigma = 60
    let x = 0
    let frame = 0

    const measure = () => {
      const cs = getComputedStyle(bar)
      const m = parseFloat(cs.getPropertyValue('--mag-max'))
      const s = parseFloat(cs.getPropertyValue('--mag-sigma'))
      max = Number.isFinite(m) ? m : 0.2
      sigma = Number.isFinite(s) && s > 0 ? s : 60
      // Centro del botón (no cambia al escalar la etiqueta).
      items = [...bar.querySelectorAll('[data-mag]')].map((label) => {
        const r = label.parentElement.getBoundingClientRect()
        return { label, center: r.left + r.width / 2 }
      })
    }
    const apply = () => {
      frame = 0
      for (const { label, center } of items) {
        const d = x - center
        const cerca = Math.exp(-(d * d) / (2 * sigma * sigma))
        label.style.transform = `scale(${1 + cerca * max})`
      }
    }
    const onMove = (e) => {
      if (!canHover.matches || reducedMotion()) return
      if (!items.length) measure()
      x = e.clientX
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const onLeave = () => {
      cancelAnimationFrame(frame)
      frame = 0
      for (const { label } of items) label.style.transform = '' // vuelve a scale(1) con transición
      items = []
    }

    bar.addEventListener('mousemove', onMove)
    bar.addEventListener('mouseleave', onLeave)
    window.addEventListener('resize', onLeave)
    return () => {
      bar.removeEventListener('mousemove', onMove)
      bar.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('resize', onLeave)
      onLeave()
    }
  }, [ref])
}
