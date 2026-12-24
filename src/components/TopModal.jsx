import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './finance/Modal.jsx'

const top = () => [...document.querySelectorAll('[role="dialog"]')].at(-1)

// Un Modal por encima de todo, también de otro modal: va al final de <body>, y mientras está abierto lo demás no recibe foco ni clics.
// El foco entra en él (o en su campo con autoFocus) y al cerrar vuelve a donde estaba. Escape cierra solo este (Modal.jsx).
// step: si su contenido cambia por pasos, el foco vuelve a entrar en cada uno.
export default function TopModal({ step = '', ...props }) {
  const [from] = useState(() => document.activeElement) // antes de que un autoFocus lo mueva
  useLayoutEffect(() => {
    const root = document.getElementById('root')
    root.inert = true
    return () => {
      root.inert = false
      if (from?.isConnected) from.focus?.({ preventScroll: true })
    }
  }, [from])
  useLayoutEffect(() => {
    const box = top()
    if (!box || box.contains(document.activeElement)) return
    box.tabIndex = -1
    box.style.outline = 'none'
    box.focus({ preventScroll: true })
  }, [step])
  return createPortal(<Modal {...props} />, document.body)
}
