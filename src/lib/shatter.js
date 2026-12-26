// Desintegración al eliminar: unos pocos fragmentos salen de donde estaba la fila. Es solo adorno y va DESPUÉS de borrar: primero se elimina el dato y
// luego se dibuja, en una capa aparte de <body> que React no conoce. Cambiar de pestaña a mitad no puede dejar nada a medio borrar ni devolverlo.
//
// Coste: SHARDS fragmentos por borrado (repartidos si son varias filas), dos capas vivas como mucho, solo transform y opacity (index.css, .shard), y
// la capa se quita al acabar. Con movimiento reducido, la pestaña oculta o la fila fuera de la pantalla no se crea nada.
import { flushSync } from 'react-dom'

export const SHARDS = 24
export const MAX_ROWS = 6
export const LIFE = 640 // ms: la animación (.46s) más el mayor retraso (.12s) y un margen
const TONES = ['bg-danger', 'bg-accent', 'bg-slate-400', 'bg-slate-300 dark:bg-ink-600']

const calm = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Fragmentos de una caja: dónde nace cada uno, hacia dónde va y cuándo sale (de izquierda a derecha).
export function shardsOf({ left, top, width, height }, n, rand = Math.random) {
  const cols = Math.max(1, Math.ceil(n / 3))
  return Array.from({ length: n }, (_, i) => {
    const col = Math.floor(i / 3)
    const size = 4 + rand() * 7
    return {
      left: left + ((col + rand()) / cols) * Math.max(0, width - size), top: top + ((i % 3 + rand()) / 3) * Math.max(0, height - size), size,
      x: 10 + rand() * 46, y: -34 + rand() * 60, turn: -160 + rand() * 320, delay: (col / cols) * 0.12, tone: TONES[i % TONES.length],
    }
  })
}

const live = []
function burst(rects) {
  while (live.length >= 2) live[0]()
  const layer = document.createElement('div')
  layer.className = 'shards'
  layer.setAttribute('aria-hidden', 'true')
  const each = Math.floor(SHARDS / rects.length)
  for (const r of rects) for (const s of shardsOf(r, each)) {
    const el = document.createElement('i')
    el.className = s.tone
    el.classList.add('shard')
    el.style.cssText = `left:${s.left.toFixed(1)}px;top:${s.top.toFixed(1)}px;width:${s.size.toFixed(1)}px;height:${s.size.toFixed(1)}px;--x:${s.x.toFixed(1)}px;--y:${s.y.toFixed(1)}px;--turn:${s.turn.toFixed(0)}deg;animation-delay:${s.delay.toFixed(3)}s`
    layer.append(el)
  }
  document.body.append(layer)
  const gone = () => { clearTimeout(t); layer.remove(); const i = live.indexOf(gone); if (i >= 0) live.splice(i, 1) }
  const t = setTimeout(gone, LIFE)
  live.push(gone)
}

// rows: las filas que van a desaparecer · remove(): la acción que borra. Solo se desintegra lo que de verdad se fue: si algo no se pudo borrar, su fila sigue.
export function shatter(rows, remove) {
  const list = calm() ? [] : rows.filter((el) => el?.isConnected && !el.closest('[inert]')).map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width && r.bottom > 0 && r.top < window.innerHeight).slice(0, MAX_ROWS)
  flushSync(remove)
  const rects = list.filter(({ el }) => !el.isConnected).map(({ r }) => r)
  if (rects.length) burst(rects)
}
