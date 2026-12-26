import { useLayoutEffect } from 'react'

// Panel de un campo (lista del selector, calendario) en la capa superior del navegador (popover): no lo recorta ningún modal con scroll.
//   button, panel: refs · place(campo, tamaño natural, ventana) -> caja · setBox(caja) · close(devolver): devolver el foco al campo
// Escape y pulsar fuera cierran solo el panel, nunca el formulario que hay debajo.
export function usePopover({ shown, button, panel, place, setBox, close }) {
  useLayoutEffect(() => {
    if (!shown) return
    const el = panel.current
    try { el.showPopover?.() } catch { /* ya abierto */ }
    const natural = { width: el.offsetWidth, height: el.scrollHeight + 2 }
    const put = () => {
      const r = button.current.getBoundingClientRect()
      const view = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
      if (r.bottom < 0 || r.top > view.height) return close(false)
      setBox(place(r, natural, view))
    }
    const onScroll = (e) => { if (!el.contains(e.target)) put() }
    const out = (e) => {
      if (el.contains(e.target) || button.current.contains(e.target)) return
      close(false)
      // Pulsar el fondo oscuro con el panel abierto cierra el panel, no el formulario.
      if (!e.target.matches?.('[data-overlay]')) return
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault() }
      document.addEventListener('mousedown', stop, { capture: true, once: true })
      setTimeout(() => document.removeEventListener('mousedown', stop, true), 700)
    }
    const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(true) } }
    put()
    window.addEventListener('resize', put)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('keydown', escape, true)
    document.addEventListener('pointerdown', out, true)
    return () => { window.removeEventListener('resize', put); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('keydown', escape, true); document.removeEventListener('pointerdown', out, true) }
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps
}
