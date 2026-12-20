import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// ---------- crossfade ----------
// Al cambiar de pestaña, el panel nuevo aparece MIENTRAS el viejo se desvanece.
// Ambos se apilan en la misma celda de grid (grid-area: 1 / 1), así no hay saltos de
// posición. El panel saliente sigue montado solo hasta que termina su transición y
// luego se desmonta (igual que antes: cada pestaña se monta al entrar), con `inert`
// + aria-hidden para que no se pueda enfocar ni lo lean los lectores de pantalla.
// Solo se anima opacity (transform/filter en el panel romperían la barra `fixed` de Finanzas).
export default function CrossfadePanels({ active, order, render }) {
  const [shown, setShown] = useState([active])
  const activeRef = useRef(active)
  const mountedRef = useRef(false)
  activeRef.current = active

  // Estado derivado: la pestaña nueva se monta en este mismo render.
  if (!shown.includes(active)) setShown([...shown, active])

  useEffect(() => { mountedRef.current = true }, [])

  const onExited = useCallback((id) => {
    setShown((s) => (id === activeRef.current ? s : s.filter((x) => x !== id)))
  }, [])

  return (
    <div className="panels">
      {order.filter((id) => shown.includes(id)).map((id) => (
        <Panel key={id} id={id} active={id === active} appear={mountedRef.current} onExited={onExited}>
          {render(id)}
        </Panel>
      ))}
    </div>
  )
}

function Panel({ id, active, appear, onExited, children }) {
  const ref = useRef(null)
  // El primer panel (carga inicial) aparece sin fundido.
  const [on, setOn] = useState(active && !appear)

  useLayoutEffect(() => {
    if (active) {
      void ref.current.offsetWidth // fija opacity:0 antes de activar, para que la transición arranque
      setOn(true)
    } else {
      setOn(false)
    }
  }, [active])

  // Respaldo por si no llega `transitionend` (pestaña del navegador oculta, cambio muy rápido…).
  useEffect(() => {
    if (active) return
    const ms = parseFloat(getComputedStyle(ref.current).transitionDuration) * 1000 || 0
    const t = setTimeout(() => onExited(id), ms + 100)
    return () => clearTimeout(t)
  }, [active, id, onExited])

  const onTransitionEnd = (e) => {
    if (e.target === e.currentTarget && e.propertyName === 'opacity' && !active) onExited(id)
  }

  return (
    <div
      ref={ref}
      className={`panel${on ? ' activo' : ''}`}
      inert={!active}
      aria-hidden={active ? undefined : true}
      onTransitionEnd={onTransitionEnd}
    >
      {children}
    </div>
  )
}
