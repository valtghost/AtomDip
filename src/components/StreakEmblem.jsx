import { useRef } from 'react'
import { tierOf } from '../lib/level.js'
import { useLive } from '../lib/stage.js'

// Emblema de una racha. Dibujo propio: cada tipo tiene su silueta y su forma de moverse, y cada tramo (TIERS en lib/level.js) añade piezas.
//   global: hoguera sobre leños · habit: aro de fuego que gira sobre sí mismo · clean: gota con una hoja dentro · money: cristal en llamas
//   Inicio: silueta baja con una brasa · Constancia: el núcleo prende · Élite: lenguas a los lados y halo · Leyenda: chispas y filo claro
// Dentro de un tramo el fuego crece hasta el siguiente. Colores en --tier-* (index.css).
//
// Cada parte que se mueve es un <svg> suelto (una capa que el navegador compone): animar partes DENTRO de un SVG obligaría a repintarlo.
// Tres capas como mucho por emblema, y solo con data-live (lib/stage.js). `still`: quieto siempre, para listas.
const c = (a = 1) => `rgb(var(--tier) / ${a})`
const hi = (a = 1) => `rgb(var(--tier-hi) / ${a})`
const FLIP = 'matrix(-1 0 0 1 64 0)'

const KIND = {
  global: {
    base: <path d="M17 60 L47 53 M17 53 L47 60" strokeWidth="3" />,
    out: 'M31 4 C33 13 45 18 47 31 C48.5 43 41 52 32 52 C22 52 15.5 44 16.5 34 C17 28 20.5 25 21.5 19 C25 22 26.5 25 26.5 28.5 C29.5 22 31.5 13 31 4 Z',
    core: 'M33 25 C34.5 31 40 33.5 40 41 C40 47 36.5 50 32 50 C27.5 50 24 46.5 24 41.5 C24 37.5 27 35.5 28 32 C29.5 33.5 30 35 30 36.5 C32 33 33 29 33 25 Z',
    side: 'M12 47 C6 41 8 33 13 27 C13 34 17 37 17 43 C17 47 14 49 12 47 Z',
    spark: 'M0 -3.5 C1 -1.5 2.3 -.5 2.3 1.2 A2.3 2.3 0 0 1 -2.3 1.2 C-2.3 -.5 -1 -1.5 0 -3.5 Z',
  },
  habit: {
    base: <path d="M26 60 H38" strokeWidth="3" />,
    out: 'M39 3 C40 11 55 16 55 33 C55 46 45 55 32 55 C19 55 9 46 9 33 C9 23 15 16 23 12 C21 17 22 20 24 22 C19 25 17 29 17 33 C17 41 24 47 32 47 C40 47 47 41 47 33 C47 23 35 18 39 3 Z',
    core: 'M25 33.5 L28.5 30 L31.5 33 L38 25.5 L41.5 29 L31.8 40.5 Z',
    side: 'M5 44 C1 36 2 26 7 19 C6.5 27 7 34 10.5 41 C10.5 45 7 47 5 44 Z',
    spark: 'M0 -2.5 A2.5 2.5 0 1 1 0 2.5 A2.5 2.5 0 1 1 0 -2.5 Z',
  },
  clean: {
    base: <path d="M18 59.5 Q22.7 56 27.3 59.5 T36.6 59.5 T46 59.5" strokeWidth="2.5" />,
    out: 'M32 3 C38 15 49 23 49 36 C49 46 41.5 53 32 53 C22.5 53 15 46 15 36 C15 23 26 15 32 3 Z',
    core: 'M32 22 C41 29 42 38 32 48.5 C22 38 23 29 32 22 Z',
    side: 'M12 50 C4 46 2.5 36 5 27 C11 32 15 39 16 47 C16 50 14.5 51 12 50 Z',
    spark: 'M0 -3 C2.6 -1 2.6 1.4 0 3 C-2.6 1.4 -2.6 -1 0 -3 Z',
  },
  money: {
    base: <path d="M21 58 H43 M26 62 H38" strokeWidth="2.5" />,
    out: 'M32 3 L38 17 L46 10 L48 24 L56 23 L47 42 L32 55 L17 42 L8 23 L16 24 L18 10 L26 17 Z',
    core: 'M25 27 H39 L44 34 L32 48 L20 34 Z',
    side: 'M9 52 L3 41 L7.5 32 L13.5 45 Z',
    spark: 'M0 -3.4 L2.4 0 L0 3.4 L-2.4 0 Z',
  },
}
const SPARKS = [[11, 17], [53, 15], [20, 6], [45, 5]]
const Layer = ({ className = '', children }) => <svg viewBox="0 0 64 64" className={`fx ${className}`} fill="none" strokeLinejoin="round" strokeLinecap="round">{children}</svg>

export default function StreakEmblem({ days, kind = 'global', size = 64, still = false }) {
  const ref = useRef(null)
  const { id, grow } = tierOf(days)
  const k = KIND[kind]
  useLive(ref, id > 0 && !still)
  return (
    <span ref={ref} aria-hidden="true" data-tier={id} data-kind={kind} className="tier relative inline-block shrink-0 text-slate-500 dark:text-slate-400" style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
      {id >= 3 && <span className="tier-halo" />}
      {id === 0 ? <Layer><g stroke="currentColor" opacity=".55">{k.base}<path d={k.out} strokeWidth="1.75" strokeDasharray="4 4" /></g></Layer> : (
        <span className="absolute inset-0" style={{ transform: `scale(${(0.86 + 0.14 * grow).toFixed(3)})`, transformOrigin: '50% 92%' }}>
          <Layer><g stroke={c(id === 1 ? 0.7 : 1)}>{k.base}</g></Layer>
          <Layer className="fx-out">
            {id >= 3 && <><path d={k.side} fill={c(0.45)} stroke={c()} strokeWidth="1.25" /><path d={k.side} transform={FLIP} fill={c(0.45)} stroke={c()} strokeWidth="1.25" /></>}
            <path d={k.out} fill={c([0, 0.16, 0.24, 0.32, 0.5][id])} stroke={id === 4 ? hi() : c()} strokeWidth="2" />
          </Layer>
          <Layer className="fx-core"><path d={k.core} fill={hi(0.95)} transform={id === 1 ? 'translate(12.8 16) scale(.6)' : undefined} /></Layer>
          {id === 4 && <Layer className="fx-spark">{SPARKS.map(([x, y]) => <path key={x} d={k.spark} transform={`translate(${x} ${y})`} fill={hi()} />)}</Layer>}
        </span>
      )}
    </span>
  )
}
