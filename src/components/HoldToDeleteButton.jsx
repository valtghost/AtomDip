import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Trash2 } from 'lucide-react'
import { cssMs } from '../lib/motion.js'
import { shatter } from '../lib/shatter.js'
import { askSound } from '../lib/useUiSound.js'
import { tr } from '../lib/i18n.js'

// ---------- hold-to-delete ----------
// Botón de borrar que se confirma manteniéndolo pulsado --hold-dur (1,5 s): un relleno rojo claro
// avanza de izquierda a derecha; si se suelta antes, se vacía hacia atrás con suavidad; al llegar
// al final el botón se vuelve rojo, muestra «Eliminado» y, tras --hold-done-pause, se ejecuta `onConfirm`
// y la fila se desintegra (lib/shatter.js). Sustituye a los window.confirm de borrado.
// Una vez dicho «Eliminado» se elimina siempre: si en esa pausa se cambia de pestaña o se cierra el modal, se ejecuta al desmontarse.
//
// - Ratón, táctil y lápiz (pointer events). Se cancela al soltar, al salir del botón (también
//   arrastrando el dedo fuera) o con pointercancel (p. ej. si el navegador empieza un scroll).
//   Sin menú contextual en long-press.
// - Teclado: mantener Espacio o Enter el mismo tiempo; Escape o perder el foco cancela.
// - Un clic sin pulsación previa (lectores de pantalla, control por voz) no puede "mantener":
//   se pide confirmación con un diálogo, como antes.
// - Un toque corto muestra la pista «Mantén pulsado para eliminar» (en táctil no hay tooltip).
//
// variant="icon" (papelera de las listas): el botón conserva su tamaño; la píldora con el relleno
//   y el texto se superpone (absoluta) y su fondo entra desde la derecha (transform), sin mover
//   nada del layout. Al terminar, la fila se desintegra (`exitTarget`, por defecto el <li>).
// variant="label" (botón «Eliminar» de los modales): el relleno va dentro del botón y «Eliminado»
//   se superpone centrado, así el ancho no cambia.
export default function HoldToDeleteButton({
  onConfirm,
  label, // aria-label, p. ej. "Eliminar Gym"
  hint = tr('Mantén pulsado para eliminar'),
  confirmText, // texto del diálogo de respaldo (clic sin pulsación)
  variant = 'icon',
  iconSize = 15,
  className = '',
  exitTarget = 'li',
  children,
}) {
  const ref = useRef(null)
  const [phase, setPhase] = useState('idle') // idle | holding | done
  const [tip, setTip] = useState(false)
  const [armed, setArmed] = useState(false) // la píldora y la pista se crean al pulsar: en una lista larga eran miles de elementos que nadie ve
  const t = useRef({ hold: 0, tip: 0, after: 0, run: null, start: 0, by: null, end: 0 })

  const clearHold = () => { clearTimeout(t.current.hold); t.current.hold = 0 }
  useEffect(() => () => {
    clearHold()
    clearTimeout(t.current.tip)
    clearTimeout(t.current.after)
    const run = t.current.run
    t.current.run = null
    run?.()
  }, [])

  // Al empezar a mantener pulsado: ancho real del botón, para que la píldora deje el icono exactamente sobre el original.
  // Si acaba de crearse, el navegador la calcula en reposo antes de moverla (si no, aparecería sin transición).
  const measure = () => {
    if (!armed) flushSync(() => setArmed(true))
    const el = ref.current
    if (!el) return
    el.style.setProperty('--hold-w', `${el.offsetWidth}px`)
    for (const x of el.querySelectorAll('.hold-pill, .hold-layers, .hold-fill, .hold-tip')) void getComputedStyle(x).transform
  }

  const finish = () => {
    const el = ref.current
    const pause = cssMs(el, '--hold-done-pause', 350)
    const row = exitTarget ? el?.closest(exitTarget) : null
    setPhase('done')
    askSound('confirm', { within: 5000 })
    t.current.by = null
    t.current.run = onConfirm
    t.current.after = setTimeout(() => {
      t.current.run = null
      if (row) shatter([row], onConfirm)
      else onConfirm()
      // si la fila o el botón siguen ahí (la acción no los quitó), vuelven a su estado normal
      setTimeout(() => { if (ref.current?.isConnected) setPhase('idle') }, 50)
    }, pause)
  }

  const start = (by) => {
    if (phase === 'done' || t.current.by) return
    measure()
    clearTimeout(t.current.tip)
    setTip(false)
    t.current.by = by
    t.current.start = performance.now()
    setPhase('holding')
    t.current.hold = setTimeout(finish, cssMs(ref.current, '--hold-dur', 1500))
  }

  const cancel = (by, showHint) => {
    if (t.current.by !== by) return
    clearHold()
    t.current.by = null
    t.current.end = performance.now()
    setPhase('idle')
    // toque corto: pista breve (además del tooltip `title` con ratón)
    if (showHint && performance.now() - t.current.start < 400) {
      setTip(true)
      clearTimeout(t.current.tip)
      t.current.tip = setTimeout(() => setTip(false), 1600)
    }
  }

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    start('pointer')
  }
  const onPointerMove = (e) => {
    if (t.current.by !== 'pointer') return
    const r = ref.current.getBoundingClientRect()
    const m = 8 // margen: un pequeño temblor del dedo no cancela
    if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) cancel('pointer')
  }
  const onKeyDown = (e) => {
    if (e.key === 'Escape') return cancel('key')
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault() // sin clic nativo por Enter ni scroll por Espacio
    if (!e.repeat) start('key')
  }
  const onKeyUp = (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); cancel('key', true) }
  }
  // Clic "suelto" (sin pulsación previa): tecnologías de asistencia → diálogo de respaldo.
  const onClick = (e) => {
    e.preventDefault()
    if (t.current.by || phase !== 'idle' || performance.now() - t.current.end < 500) return
    if (e.detail === 0 && window.confirm(confirmText || tr('¿{label}?', { label }))) { measure(); finish() }
  }

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: () => cancel('pointer', true),
    onPointerLeave: () => cancel('pointer'),
    onPointerCancel: () => cancel('pointer'),
    onKeyDown,
    onKeyUp,
    onBlur: () => cancel('key'),
    onClick,
    onContextMenu: (e) => e.preventDefault(),
  }

  const layers = (
    <span className="hold-layers" aria-hidden="true">
      {variant === 'icon' && <span className="bg-white ring-1 ring-inset ring-danger/25 dark:bg-ink-900" />}
      <span className="hold-fill bg-danger/20" />
      <span className="hold-done-bg bg-danger" />
    </span>
  )
  const status = (
    <span className="sr-only" role="status" aria-live="polite">{phase === 'done' ? tr('Eliminado') : tip ? hint : ''}</span>
  )
  const tipEl = armed && (
    <span className="hold-tip rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 shadow-lg dark:border-ink-700 dark:bg-ink-900 dark:text-frost" aria-hidden="true">{hint}</span>
  )

  if (variant === 'label') {
    return (
      <>
        <button ref={ref} type="button" aria-label={label} title={hint} data-hold={phase} data-tip={tip ? 'on' : undefined}
          className={`hold-btn hold-btn-label ${className}`} {...handlers}>
          {armed && layers}
          <span className="hold-face-std">{children}</span>
          {armed && <span className="hold-face-done text-on-danger" aria-hidden="true"><Trash2 size={iconSize} />{tr('Eliminado')}</span>}
          {tipEl}
        </button>
        {status}
      </>
    )
  }

  return (
    <>
      <button ref={ref} type="button" aria-label={label} title={hint} data-hold={phase} data-tip={tip ? 'on' : undefined}
        className={`hold-btn ${className}`} {...handlers}>
        <Trash2 size={iconSize} />
        {armed && <span className="hold-pill" aria-hidden="true">
          {layers}
          <span className="hold-face hold-face-hold text-slate-900 dark:text-frost">{tr('Mantén pulsado')}<span className="hold-face-icon"><Trash2 size={iconSize} /></span></span>
          <span className="hold-face hold-face-done text-on-danger">{tr('Eliminado')}<span className="hold-face-icon"><Trash2 size={iconSize} /></span></span>
        </span>}
        {tipEl}
      </button>
      {status}
    </>
  )
}
