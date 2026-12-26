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

// El viaje: solo `translate`, de la caja anterior a la nueva. La animación propia del navegador cambia ancho y alto (index.css la quita).
const boxOf = (el) => el?.getBoundingClientRect()
const travel = (from, to) => {
  if (!from?.width || !to?.width) return
  document.documentElement.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: '0px 0px' }],
    { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: `::view-transition-group(${SHARED_NAME})` })
}
const named = () => [...document.querySelectorAll('[style*="view-transition-name"]')].find((el) => el.style.viewTransitionName === SHARED_NAME)

// Abre: `update` debe montar el modal (que lleva SHARED_NAME en su elemento equivalente).
export function openShared(sourceEl, update) {
  resetMagnet(sourceEl) // el botón "Nuevo hábito" lleva imán: se captura en su sitio
  if (!sourceEl || !canViewTransition()) return update() // fallback: sin animación
  sourceEl.style.viewTransitionName = SHARED_NAME
  const from = boxOf(sourceEl)
  let to
  const t = quiet(document.startViewTransition(() => {
    sourceEl.style.viewTransitionName = ''
    flushSync(update)
    to = boxOf(named())
  }))
  t.ready.then(() => travel(from, to)).catch(() => {})
  t.finished.catch(() => {}).finally(() => { sourceEl.style.viewTransitionName = '' })
}

// Cierra: `update` desmonta el modal y el nombre vuelve al elemento de origen.
export function closeShared(sourceEl, update) {
  resetMagnet(sourceEl)
  if (!sourceEl?.isConnected || !canViewTransition()) return update()
  const from = boxOf(named())
  let to
  const t = quiet(document.startViewTransition(() => {
    flushSync(update)
    if (sourceEl.isConnected) { sourceEl.style.viewTransitionName = SHARED_NAME; to = boxOf(sourceEl) }
  }))
  t.ready.then(() => travel(from, to)).catch(() => {})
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

// ---------- imán (magnetic) ----------
// Los elementos con [data-magnet] se desplazan un poco hacia el cursor cuando está a menos de
// --magnet-radius px (distancia al borde del elemento; dentro = 0) y su contenido se desplaza
// todavía más. Intensidad proporcional a la cercanía con curva smoothstep. Un único listener
// global, 1 cálculo por frame (requestAnimationFrame), sin re-render de React: solo escribe las
// variables CSS --magnet-xy / --magnet-inner-xy (ver la sección "imán" de index.css).
// data-magnet="group": se mueve el grupo entero (p. ej. un control segmentado con su pastilla) y,
// más, los elementos [data-magnet-inner]. Sin efecto en táctil ni con prefers-reduced-motion.
// Las medidas se cachean y se invalidan con scroll, resize o cambios del DOM.
// El destino cambia como mucho cada MAGNET_STEP ms: entre uno y otro la transición CSS sigue sola en el compositor. Cambiarlo en cada fotograma
// reiniciaba decenas de transiciones a la vez y era lo más caro de mover el ratón por el Calendario.
const MAGNET_STEP = 32
let magnetPausedUntil = 0
let magnetReleaseAll = null

// Devuelve el elemento a su sitio al instante y pausa el imán un momento (p. ej. antes de que la
// View Transition del shared element capture el botón "Nuevo hábito").
export function resetMagnet(el, ms = 700) {
  magnetPausedUntil = performance.now() + ms
  magnetReleaseAll?.(true)
  if (!el) return
  el.style.setProperty('--magnet-t', '0s')
  el.style.removeProperty('--magnet-xy')
  el.style.removeProperty('--magnet-inner-xy')
  void getComputedStyle(el).translate // fija el estado de reposo antes de capturar
}

const parseXY = (v) => {
  if (!v || v === 'none') return [0, 0]
  const [x = 0, y = 0] = v.split(' ').map(parseFloat)
  return [x || 0, y || 0]
}

export function useMagnet() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
    let items = [] // { el, l, t, r, b } en coordenadas de viewport, sin el desplazamiento del imán
    const on = new Set() // elementos desplazados ahora mismo
    let dirty = true
    let measuredAt = 0
    let moved = -Infinity // último cambio de destino
    let frame = 0
    let scrolling = 0 // temporizador: hay un desplazamiento en curso
    let px = -1e5
    let py = -1e5
    let radius = 150
    let pull = 8
    let pullInner = 14
    let blocked = false

    const release = (el, instant) => {
      el.style.setProperty('--magnet-t', instant ? '0s' : 'var(--magnet-return)')
      el.style.removeProperty('--magnet-xy')
      el.style.removeProperty('--magnet-inner-xy')
      on.delete(el)
    }
    const releaseAll = (instant) => { for (const el of [...on]) release(el, instant) }
    magnetReleaseAll = releaseAll

    const num = (cs, name, fallback) => {
      const v = parseFloat(cs.getPropertyValue(name))
      return Number.isFinite(v) ? v : fallback
    }
    const measure = () => {
      const cs = getComputedStyle(document.documentElement)
      radius = Math.max(1, num(cs, '--magnet-radius', 150))
      pull = num(cs, '--magnet-pull', 8)
      pullInner = num(cs, '--magnet-pull-inner', 14)
      blocked = !!document.querySelector('[data-overlay]') // con un modal abierto no se mueve nada de fondo
      for (const el of on) if (!el.isConnected) on.delete(el)
      items = [...document.querySelectorAll('[data-magnet]')]
        .filter((el) => !el.closest('[inert]'))
        .map((el) => {
          const r = el.getBoundingClientRect()
          const ecs = getComputedStyle(el)
          // resta el desplazamiento actual (también si aún está volviendo a su sitio)
          const [tx, ty] = parseXY(ecs.translate)
          // --magnet-strength (heredable): atenúa zonas densas, p. ej. la rejilla del calendario
          const k = parseFloat(ecs.getPropertyValue('--magnet-strength'))
          return { el, k: Number.isFinite(k) ? k : 1, l: r.left - tx, t: r.top - ty, r: r.right - tx, b: r.bottom - ty }
        })
        .filter((it) => it.r > it.l)
      dirty = false
      measuredAt = performance.now()
    }

    const tick = () => {
      frame = 0
      const now = performance.now()
      if (now < magnetPausedUntil) return releaseAll(true)
      if (now - moved < MAGNET_STEP) { frame = requestAnimationFrame(tick); return }
      moved = now
      if (dirty || now - measuredAt > 1000) measure()
      for (const it of items) {
        const { el } = it
        if (blocked || el.disabled) { if (on.has(el)) release(el); continue }
        const ex = Math.max(it.l - px, 0, px - it.r)
        const ey = Math.max(it.t - py, 0, py - it.b)
        const d = Math.hypot(ex, ey)
        if (d >= radius) { if (on.has(el)) release(el); continue }
        let s = 1 - d / radius
        s = s * s * (3 - 2 * s) // smoothstep: entra y sale sin escalón
        const vx = px - (it.l + it.r) / 2
        const vy = py - (it.t + it.b) / 2
        const len = Math.hypot(vx, vy) || 1
        const k = (it.k * s * Math.min(1, len / 40)) / len // se atenúa al llegar al centro (sin temblor)
        if (!on.has(el)) { el.style.removeProperty('--magnet-t'); on.add(el) }
        el.style.setProperty('--magnet-xy', `${(vx * k * pull).toFixed(2)}px ${(vy * k * pull).toFixed(2)}px`)
        // el interior hereda el desplazamiento del elemento: solo se suma la diferencia
        const di = pullInner - pull
        el.style.setProperty('--magnet-inner-xy', `${(vx * k * di).toFixed(2)}px ${(vy * k * di).toFixed(2)}px`)
      }
    }
    const schedule = () => { if (!frame && !scrolling) frame = requestAnimationFrame(tick) }

    const onMove = (e) => {
      if (e.pointerType !== 'mouse' || !fine.matches || reducedMotion()) {
        if (on.size) releaseAll()
        return
      }
      px = e.clientX
      py = e.clientY
      schedule()
    }
    const invalidate = () => { dirty = true; if (on.size || px > -1e5) schedule() }
    // Al desplazarse no se mide en cada fotograma (obligaría a recolocar en plena rueda): vuelven a su sitio y se retoma al parar.
    const onScroll = () => {
      if (px <= -1e5) { dirty = true; return }
      if (!scrolling) { cancelAnimationFrame(frame); frame = 0; releaseAll() }
      clearTimeout(scrolling)
      scrolling = setTimeout(() => { scrolling = 0; invalidate() }, 120)
    }
    const onLeave = () => { px = -1e5; py = -1e5; releaseAll() }
    const onOut = (e) => { if (!e.relatedTarget) onLeave() }

    const mo = new MutationObserver(() => { dirty = true })
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'inert', 'disabled'] })
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    window.addEventListener('resize', invalidate)
    document.addEventListener('pointerout', onOut)
    window.addEventListener('blur', onLeave)
    return () => {
      mo.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', invalidate)
      document.removeEventListener('pointerout', onOut)
      window.removeEventListener('blur', onLeave)
      cancelAnimationFrame(frame)
      clearTimeout(scrolling)
      releaseAll(true)
      magnetReleaseAll = null
    }
  }, [])
}

// Lee una duración CSS (`1.5s`, `350ms`, `calc(...)` no) de una variable y la devuelve en ms.
export function cssMs(el, name, fallback) {
  const v = getComputedStyle(el || document.documentElement).getPropertyValue(name).trim()
  const n = parseFloat(v)
  if (!Number.isFinite(n)) return fallback
  return v.endsWith('ms') ? n : n * 1000
}
