// Arrastrar un texto hasta una hora del Calendario, con ratón, dedo o lápiz. Eventos de puntero: los de arrastre de HTML5 no existen en el teléfono.
//
// - Solo se arrastra desde el asa ([data-grip], con touch-action: none). El resto de la nota desplaza la página como siempre.
// - Destinos: una hora ([data-slot] con [data-day]) o un día de la rejilla ([data-cell]). Detenerse sobre un día lo abre.
// - Por fotograma: una consulta de qué hay debajo y un transform. Sin puntero en marcha no corre nada, y no se vuelve a dibujar React: solo se avisa
//   al empezar y al acabar (useDragging).
// - Escape, un pointercancel u ocultar la pestaña lo anulan sin soltar nada.
import { useEffect, useSyncExternalStore } from 'react'
import { resetMagnet } from './motion.js'
import { halfHour } from './schedule.js'

const SLOP = 6 // px antes de que sea un arrastre y no un toque
const EDGE = 84 // px desde el borde en que la página se desplaza sola
const SPEED = 0.9 // px por ms, como mucho
const DWELL = 450 // ms sobre un día para abrirlo

let dragging = false
const subs = new Set()
const tell = (on) => { dragging = on; subs.forEach((fn) => fn()) }
export const useDragging = () => useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, () => dragging, () => false)

const openers = new Set()
// fn('AAAA-MM-DD'): el puntero se detuvo sobre ese día mientras arrastraba.
export function useDragDay(fn) {
  useEffect(() => { openers.add(fn); return () => openers.delete(fn) }, [fn])
}

// Qué hay bajo el puntero -> { date, time, el, half } (hora), { date, el } (día) o null.
export function targetAt(doc, x, y) {
  const under = doc.elementFromPoint(x, y)
  const el = under?.closest?.('[data-slot]')
  if (el) {
    const time = halfHour(el.dataset.slot, y, el.getBoundingClientRect())
    return { el, date: el.dataset.day, time, half: time.slice(3) }
  }
  const cell = under?.closest?.('[data-cell]')
  return cell ? { el: cell, date: cell.dataset.cell } : null
}

// Cuánto desplazar (px por ms) según lo cerca que esté de un borde.
export function edgeSpeed(y, top, bottom) {
  const edge = Math.min(EDGE, (bottom - top) / 4)
  if (y < top + edge) return -SPEED * Math.min(1, (top + edge - y) / edge)
  if (y > bottom - edge) return SPEED * Math.min(1, (y - bottom + edge) / edge)
  return 0
}

function ghostOf(doc, label) {
  const el = doc.createElement('div')
  el.className = 'drag-ghost'
  el.setAttribute('aria-hidden', 'true')
  const [name, time] = [doc.createElement('span'), doc.createElement('b')]
  name.textContent = label
  el.append(name, time)
  doc.body.append(el)
  return { el, time, width: el.offsetWidth, height: el.offsetHeight }
}

let active = null
let ended = -Infinity
export const justDragged = () => performance.now() - ended < 300

// e: pointerdown en el asa · text(): lo que se arrastra (se pide al empezar) · onStart() · onSlot(text, { date, time }) · onDay(text, date)
// show(hora): cómo se escribe
export function startDrag(e, { text, onStart, onSlot, onDay, show = (t) => t }, { win = window, doc = win.document } = {}) {
  if (active || e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return
  const id = e.pointerId
  const from = [e.clientX, e.clientY]
  let [x, y, frame, then, dwell] = [...from, 0, 0, 0]
  let [ghost, label, over, scrolling] = [null, '', null, false]

  const mark = (next) => {
    if (over?.el === next?.el && over?.half === next?.half) return
    if (over?.el !== next?.el) {
      over?.el.removeAttribute('data-over')
      win.clearTimeout(dwell)
      if (next && !next.time) dwell = win.setTimeout(() => openers.forEach((fn) => fn(next.date)), DWELL)
    }
    next?.el.setAttribute('data-over', next.half || 'day')
    ghost.time.textContent = next?.time ? show(next.time) : ''
    over = next
  }
  const tick = (now) => {
    frame = 0
    const dt = Math.min(40, now - then)
    then = now
    // Se desplaza el panel del día si el puntero está sobre él; si no, la página.
    const side = over?.el.closest?.('.calendar-side')
    const box = side && side.scrollHeight > side.clientHeight ? side : null
    const r = box?.getBoundingClientRect()
    const speed = edgeSpeed(y, Math.max(0, r?.top ?? 0), Math.min(win.innerHeight, r?.bottom ?? win.innerHeight))
    if (speed && scrolling) (box || win).scrollBy(0, speed * dt)
    ghost.el.style.transform = `translate3d(${Math.max(4, Math.min(x + 10, win.innerWidth - ghost.width - 4)).toFixed(1)}px, ${Math.max(4, y - ghost.height - 14).toFixed(1)}px, 0)`
    mark(targetAt(doc, x, y))
    scrolling = !!speed
    if (scrolling) frame = win.requestAnimationFrame(tick)
  }
  const move = (ev) => {
    if (ev.pointerId !== id) return
    ;[x, y] = [ev.clientX, ev.clientY]
    if (!ghost) {
      if (Math.hypot(x - from[0], y - from[1]) < SLOP) return
      label = text()
      if (!label) return end()
      ghost = ghostOf(doc, label)
      then = win.performance.now()
      resetMagnet(null, 6e5) // mientras se arrastra, el imán de la rejilla no se mueve ni mide
      tell(true)
      onStart?.()
    }
    if (!frame) frame = win.requestAnimationFrame(tick)
  }
  const up = (ev) => {
    if (ev.pointerId !== id) return
    const target = ghost && targetAt(doc, ev.clientX, ev.clientY)
    end()
    if (target?.time) onSlot(label, { date: target.date, time: target.time })
    else if (target) onDay?.(label, target.date)
  }
  const cancel = (ev) => { if (ev.pointerId === id) end() }
  const key = (ev) => { if (ev.key === 'Escape' && ghost) { ev.preventDefault(); ev.stopImmediatePropagation(); end() } }
  const stop = (ev) => ev.preventDefault() // ni menú del dedo largo ni selección de texto
  const hidden = () => { if (doc.hidden) end() }
  const left = (ev) => { if (ev.target === win) end() } // en captura también llega el blur de un campo: ese no cuenta
  const on = [[win, 'pointermove', move], [win, 'pointerup', up], [win, 'pointercancel', cancel], [win, 'keydown', key], [win, 'blur', left], [doc, 'visibilitychange', hidden], [doc, 'contextmenu', stop], [doc, 'selectstart', stop]]
  function end() {
    for (const [t, type, fn] of on) t.removeEventListener(type, fn, true)
    win.cancelAnimationFrame(frame)
    win.clearTimeout(dwell)
    over?.el.removeAttribute('data-over')
    active = null
    if (!ghost) return
    ghost.el.remove()
    resetMagnet(null, 0)
    ended = performance.now()
    tell(false)
  }
  active = end
  for (const [t, type, fn] of on) t.addEventListener(type, fn, true)
}
