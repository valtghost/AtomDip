import { useEffect, useState } from 'react'

// Quién puede moverse. Una animación continua (fuego de una racha, alas de un escudo, un GIF) solo corre si su elemento está en pantalla, la
// pestaña está visible y no hay un modal encima; lo demás se ve quieto. Un único observador para todos, sin medir nada en cada fotograma.
//   - CSS: el elemento lleva data-live mientras puede moverse, y las reglas de index.css solo animan dentro de [data-live].
//   - Presupuesto: MAX_LIVE elementos a la vez, los primeros de la página. Cada uno anima 3 capas como mucho.
export const MAX_LIVE = 6

const items = new Map() // elemento -> { seen, free, tell }
let io = null
let mo = null

// list: [{ seen, covered, free }] en orden de página -> [¿se mueve?]. free: no gasta presupuesto (imágenes y la esfera de Dipas, que es una).
export function budget(list, hidden, max = MAX_LIVE) {
  let used = 0
  return list.map((x) => !hidden && x.seen && !x.covered && (x.free || used++ < max))
}

function update() {
  const top = [...document.querySelectorAll('[data-overlay]')].at(-1)
  // En el móvil el panel de Dipas va junto a su fondo, no dentro.
  const inside = (el) => top.contains(el) || (top.matches('[data-dipas-overlay]') && !!top.nextElementSibling?.contains(el))
  const list = [...items].sort(([a], [b]) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))
  const on = budget(list.map(([el, x]) => ({ ...x, covered: !!top && !inside(el) })), document.hidden)
  list.forEach(([el, x], i) => {
    if (x.on === on[i]) return
    x.on = on[i]
    el.toggleAttribute('data-live', on[i])
    x.tell?.(on[i])
  })
}

export function watch(el, { free = false, tell } = {}) {
  if (typeof IntersectionObserver !== 'function') return () => {}
  if (!items.size) {
    io = new IntersectionObserver((entries) => { for (const e of entries) { const x = items.get(e.target); if (x) x.seen = e.isIntersecting } update() })
    mo = new MutationObserver((records) => { if (records.some((r) => [...r.addedNodes, ...r.removedNodes].some((n) => n.matches?.('[data-overlay]') || n.querySelector?.('[data-overlay]')))) update() })
    mo.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('visibilitychange', update)
  }
  items.set(el, { seen: false, free, tell, on: false })
  io.observe(el)
  return () => {
    items.delete(el)
    io.unobserve(el)
    el.removeAttribute('data-live')
    if (items.size) return update()
    io.disconnect()
    mo.disconnect()
    document.removeEventListener('visibilitychange', update)
  }
}

// Para lo que se anima con CSS: no vuelve a pintar el componente, solo cambia data-live.
export function useLive(ref, on = true, { free = false } = {}) {
  useEffect(() => (on && ref.current ? watch(ref.current, { free }) : undefined), [ref, on, free])
}

// Para los GIF: true mientras se ven. -> [ref, visible]
export function useOnStage() {
  const [el, setEl] = useState(null)
  const [live, setLive] = useState(false)
  useEffect(() => (el ? watch(el, { free: true, tell: setLive }) : undefined), [el])
  return [setEl, live]
}
