import { useRef, useState } from 'react'
import { UserRound } from 'lucide-react'
import { rankOf } from '../lib/level.js'
import { useLive } from '../lib/stage.js'

// Foto (o silueta) dentro del escudo de su rango. Dibujo propio: una semilla que germina, echa plumas y despega; cada rango añade piezas al
// anterior. Dos SVG: lo de atrás (alas, órbita, rayos) y lo de delante (aro, cresta, nivel). Colores en --rank-* (index.css).
//   level 0 u omitido: sin número · alive: las alas respiran cuando se ve (lib/stage.js); solo en la cabecera del perfil
// Por debajo de SMALL px se quitan nervaduras y filos: quedan la silueta y el color.
const SMALL = 56
const FLIP = 'matrix(-1 0 0 1 120 0)'
const main = (a = 1) => `rgb(var(--rank) / ${a})`
const hi = (a = 1) => `rgb(var(--rank-hi) / ${a})`
const Pair = ({ children }) => <>{children}<g transform={FLIP}>{children}</g></>

// Plumas del lado derecho, de arriba abajo: [contorno, nervadura]
const FEATHER = {
  top: ['M88 30 C100 27 110 16 115 3 C119 21 115 38 101 50 Z', 'M97 38 C106 31 112 21 114.5 9'],
  mid: ['M99 46 C108 42 114.5 33 118 22 C120.5 39 116 54 104 63 Z', 'M105 53 C111 47 115.5 38 117.5 29'],
  low: ['M103 60 C110 57 115 51 118.5 43 C119.5 58 114 71 102 77 Z', 'M106 68 C111 64 115.5 57 117.5 50'],
  leaf: ['M97 82 C105 79 112 81 118 87 C111 96 100 98 89 94 Z', 'M95 88 C102 86 109 86 114 87.5'],
  tail: ['M88 92 C95 95 101 102 103 113 C92 113 82 108 77 99 Z', 'M85 97 C91 100 96 105 99 110'],
}
const Feather = ({ id, a, fine, light }) => <><path d={FEATHER[id][0]} fill={light ? hi(a) : main(a)} stroke={fine ? hi(0.85) : 'none'} strokeWidth="1" />{fine && <path d={FEATHER[id][1]} stroke={light ? main(0.8) : hi(0.7)} strokeWidth="1" />}</>

// Aro con forma de semilla: más grueso abajo, donde acaba en punta. El hueco deja ver la foto.
const SEED = 'M60 9.5 C88 9.5 109 32 109 59 C109 84 87 101 60 114 C33 101 11 84 11 59 C11 32 32 9.5 60 9.5 Z M60 17 A43 43 0 1 0 60 103 A43 43 0 1 0 60 17 Z'
const CREST = 'M60 18 C52.5 13.5 52 6 60 0.5 C68 6 67.5 13.5 60 18 Z'
const SPROUT = 'M67 15 C68.5 7 75 2.5 84 2.5 C83 11 77.5 17.5 70 18.5 Z'

function Back({ id, fine }) {
  return (
    <>
      {id >= 7 && <g stroke={hi(0.9)} strokeWidth="2">{[-58, -42, -26, 26, 42, 58].map((d) => <path key={d} d="M60 12 L60 -3" transform={`rotate(${d} 60 60)`} />)}</g>}
      {id >= 4 && <Pair><Feather id="top" a={0.75} fine={fine} light={id === 6} /></Pair>}
      {id >= 3 && <Pair><Feather id="mid" a={0.85} fine={fine} /></Pair>}
      {id >= 4 && <Pair><Feather id="low" a={0.95} fine={fine} light={id === 6} /></Pair>}
      {id >= 2 && <Pair><Feather id="leaf" a={0.9} fine={fine} /></Pair>}
      {id >= 6 && <Pair><Feather id="tail" a={0.85} fine={fine} light={id === 7} /></Pair>}
      {id === 5 && <ellipse cx="60" cy="58" rx="59" ry="17" transform="rotate(-24 60 58)" stroke={hi()} strokeWidth={fine ? 2 : 3} />}
    </>
  )
}

function Front({ id, fine }) {
  return (
    <>
      <path d={SEED} fillRule="evenodd" fill={id === 7 ? 'rgb(var(--rank-core))' : main()} stroke={id === 7 ? main() : hi(fine ? 0.7 : 0)} strokeWidth={id === 7 ? 2 : 1} />
      {fine && id >= 3 && <Pair><path d="M66 108 C84 100 98 88 103.5 73" stroke={hi(0.85)} strokeWidth="1.4" /></Pair>}
      {id >= 6 && <Pair><path d={SPROUT} fill={id === 7 ? hi() : main()} stroke={fine ? hi(0.85) : 'none'} strokeWidth="1" /></Pair>}
      {id >= 2 && <path d={CREST} fill={hi()} stroke={main()} strokeWidth="1.2" />}
      {id === 5 && <><circle cx="112" cy="34" r="5" fill={hi()} /><circle cx="8" cy="82" r="4" fill={main()} stroke={hi()} strokeWidth="1.2" /></>}
    </>
  )
}

export default function ProfileFrame({ level, photo, size = 120, showLevel = false, alive = false }) {
  const ref = useRef(null)
  const { id } = rankOf(level)
  const fine = size >= SMALL
  const [broken, setBroken] = useState('') // una foto que no se puede leer deja la silueta, no el icono roto del navegador
  const show = photo && photo !== broken
  useLive(ref, alive && id >= 3)
  return (
    <span ref={ref} aria-hidden="true" data-rank={id} className="rank relative inline-block shrink-0" style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
      <svg viewBox="0 0 120 120" className="rank-wings absolute inset-0 h-full w-full overflow-visible" fill="none" strokeLinejoin="round" strokeLinecap="round"><Back id={id} fine={fine} /></svg>
      <span className="absolute inset-[14%] flex items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500 dark:bg-ink-800 dark:text-slate-400">
        {show ? <img src={photo} alt="" decoding="async" className="h-full w-full object-cover" draggable="false" onError={() => setBroken(photo)} /> : <UserRound className="!h-1/2 !w-1/2" strokeWidth={1.5} />}
      </span>
      <svg viewBox="0 0 120 120" className="relative block h-full w-full" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <Front id={id} fine={fine} />
        {showLevel && (
          <g>
            <path d="M60 88 C70 88 80 92 84 99 C80 110 71 116 60 119 C49 116 40 110 36 99 C40 92 50 88 60 88 Z" fill="rgb(var(--rank-core))" stroke={main()} strokeWidth="2" />
            <text x="60" y="108" textAnchor="middle" fontSize="15" fontWeight="600" fill="#F0F4FF">{level}</text>
          </g>
        )}
      </svg>
    </span>
  )
}
