import { useRef } from 'react'
import { useLive } from '../../lib/stage.js'
import { m } from '../../lib/i18n.js'

// Dipas como esfera viva: un núcleo con dos órbitas (las del logotipo de AtomDip). Es adorno: el nombre y el estado los dice quien la usa.
//   rest      respira despacio                      centro: punto
//   thinking  las órbitas giran deprisa             centro: tres puntos
//   alert     espera tu confirmación o hubo un error: el halo llama y las órbitas se paran  centro: signo de exclamación
// El dibujo del centro cambia con el estado, así que se entiende quieta y sin distinguir colores. Animación: index.css, solo dentro de [data-live]
// (lib/stage.js: a la vista, con la pestaña visible y sin modal encima). `on`: false si está oculta.
export const orbState = ({ busy, hasPending, failed }) => (busy ? 'thinking' : hasPending || failed ? 'alert' : 'rest')
export const ORB_TEXT = { rest: '', thinking: m('Dipas está pensando…'), alert: m('Dipas espera tu confirmación.'), failed: m('Dipas tuvo un problema: abre el chat para verlo.') }
export const orbText = (dipas) => ORB_TEXT[dipas.failed && !dipas.busy && !dipas.hasPending ? 'failed' : orbState(dipas)]

export default function DipasOrb({ state, on = true, className = '' }) {
  const ref = useRef(null)
  useLive(ref, on, { free: true })
  return (
    <span ref={ref} className={`orb ${className}`} data-state={state} aria-hidden="true">
      <span className="orb-halo" />
      <span className="orb-core" />
      <span className="orb-ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22.5" strokeDasharray="38 12 16 75.4" /></svg></span>
      <span className="orb-orbit"><svg viewBox="0 0 48 48"><ellipse cx="24" cy="24" rx="17.5" ry="7" transform="rotate(-28 24 24)" /></svg></span>
      <svg viewBox="0 0 48 48" className="orb-eye">
        <circle cx="24" cy="24" r="10" fill="rgb(8 10 18 / .86)" />
        {state === 'thinking' ? [19, 24, 29].map((x) => <circle key={x} cx={x} cy="24" r="1.9" fill="#fff" />)
          : state === 'alert' ? <path d="M24 18.4v6.4M24 29v.1" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
            : <circle cx="24" cy="24" r="3.2" fill="#fff" />}
      </svg>
    </span>
  )
}
