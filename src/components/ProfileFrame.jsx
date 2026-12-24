import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { rankOf } from '../lib/level.js'

// Foto (o silueta) dentro del marco de su rango. Dibujo propio y geométrico: cada rango añade una pieza al anterior. Colores en
// --rank-* (index.css): tono principal y brillo. `level` 0 u omitido: sin número (la cabecera lo dice en su etiqueta).
const at = (r, deg) => { const a = (deg - 90) * (Math.PI / 180); return [60 + r * Math.cos(a), 60 + r * Math.sin(a)] }
const pts = (list) => list.map(([r, d]) => at(r, d).map((v) => v.toFixed(2)).join(',')).join(' ')
const ring = (n, r, turn = 0) => pts(Array.from({ length: n }, (_, i) => [r, (i / n) * 360 + turn]))
const main = (a = 1) => `rgb(var(--rank) / ${a})`
const hi = (a = 1) => `rgb(var(--rank-hi) / ${a})`

// Placa en el ángulo deg: un rombo alargado hacia fuera.
const Spike = ({ deg, from = 46, to = 57, w = 6, fill = main() }) => <polygon points={pts([[to, deg], [(from + to) / 2, deg + w], [from, deg], [(from + to) / 2, deg - w]])} fill={fill} stroke={hi(0.8)} strokeWidth=".6" />
// Ala angular a un lado (s: 1 derecha, -1 izquierda).
const Wing = ({ s, r = 58, a = 0.85, low = 128 }) => <polygon points={pts([[47, s * 62], [r, s * 70], [r - 3, s * 92], [r, s * (low - 14)], [47, s * low], [50, s * 96]])} fill={main(a)} stroke={hi(0.7)} strokeWidth=".7" />

const LAYERS = [
  // 1 Hierro: aro octogonal fino
  () => <><polygon points={ring(8, 49, 22.5)} stroke={main()} strokeWidth="1.6" /><polygon points={ring(8, 45.5, 22.5)} stroke={hi(0.3)} strokeWidth=".8" /></>,
  // 2 Bronce: remates en los cuatro ejes
  () => [0, 90, 270].map((d) => <Spike key={d} deg={d} from={46} to={55} w={7} />),
  // 3 Plata: segundo aro y muescas
  () => <><polygon points={ring(8, 53, 0)} stroke={main(0.7)} strokeWidth="1.4" />{[45, 135, 225, 315].map((d) => <Spike key={d} deg={d} from={48} to={55} w={3} fill={hi(0.9)} />)}</>,
  // 4 Oro: alas
  () => <><Wing s={1} /><Wing s={-1} /></>,
  // 5 Platino: corona de tres puntas
  () => <><Spike deg={0} from={46} to={60} w={8} fill={hi(0.85)} /><Spike deg={24} from={47} to={58} w={5} /><Spike deg={-24} from={47} to={58} w={5} /></>,
  // 6 Esmeralda: facetas en el aro
  () => Array.from({ length: 16 }, (_, i) => <polygon key={i} points={pts([[43.5, i * 22.5], [48.5, i * 22.5 + 11.25], [43.5, i * 22.5 + 22.5]])} fill={i % 2 ? main(0.75) : hi(0.55)} />),
  // 7 Maestro: aro obsidiana con filo claro y puntas inferiores
  () => <><polygon points={ring(16, 47)} stroke="rgb(var(--rank-core))" strokeWidth="6" /><polygon points={ring(16, 50.5)} stroke={hi()} strokeWidth="1.2" /><polygon points={ring(16, 43.5)} stroke={main()} strokeWidth="1.2" />{[150, 210].map((d) => <Spike key={d} deg={d} from={47} to={60} w={5} />)}</>,
]

export default function ProfileFrame({ level, photo, size = 120, showLevel = false }) {
  const rank = rankOf(level)
  const [broken, setBroken] = useState('') // una foto que no se puede leer deja la silueta, no el icono roto del navegador
  const show = photo && photo !== broken
  // De menos a más: el Maestro sustituye las facetas; las alas quedan debajo del aro.
  const order = [4, 1, 3, 2, 5, 6, 7].filter((n) => n <= rank.id && !(n === 6 && rank.id === 7))
  return (
    <span aria-hidden="true" data-rank={rank.id} className="rank relative inline-block shrink-0" style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
      <span className="absolute inset-[15%] flex items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500 dark:bg-ink-800 dark:text-slate-400">
        {show ? <img src={photo} alt="" className="h-full w-full object-cover" draggable="false" onError={() => setBroken(photo)} /> : <UserRound className="!h-1/2 !w-1/2" strokeWidth={1.5} />}
      </span>
      <svg viewBox="0 0 120 120" className="relative block h-full w-full" fill="none" strokeLinejoin="round">
        {order.map((n) => <g key={n}>{LAYERS[n - 1]()}</g>)}
        {showLevel && (
          <g>
            <path d="M42 101 L48 93 H72 L78 101 L72 116 H48 Z" fill="rgb(var(--rank-core))" stroke={main()} strokeWidth="2" />
            <text x="60" y="110" textAnchor="middle" fontSize="15" fontWeight="600" fill="#F0F4FF">{level}</text>
          </g>
        )}
      </svg>
    </span>
  )
}
