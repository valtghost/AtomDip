import { tierOf } from '../lib/level.js'

// Emblema de una racha: gana geometría con los días (TIERS en lib/level.js). Dibujo propio: un cheurón que sube dentro de un marco cada
// vez más completo. Colores en --tier-* (index.css), con variantes para el modo claro y sin neón.
// El pulso (desde 90 días) es una capa HTML aparte que solo cambia opacity y transform: animar partes dentro del SVG obligaría a
// repintarlo. `still`: sin pulso, para listas.
const ngon = (n, r, turn = 0) => Array.from({ length: n }, (_, i) => { const a = ((i / n) * 360 + turn - 90) * (Math.PI / 180); return `${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}` })
const poly = (n, r, turn) => ngon(n, r, turn).join(' ')
const c = (a = 1) => `rgb(var(--tier) / ${a})`

const HEX = ngon(6, 27)
const GEM = ngon(8, 21, 22.5)
const Chevron = ({ y = 0, w = 2.5, a = 1 }) => <path d={`M23 ${36 + y} L32 ${26 + y} L41 ${36 + y}`} stroke={c(a)} strokeWidth={w} />

const DRAW = {
  0: <><polygon points={poly(4, 24)} stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" opacity=".45" /></>,
  1: <><polygon points={poly(4, 24)} stroke={c()} strokeWidth="2" /><Chevron y={1} /></>,
  2: (
    <>
      <polygon points={HEX.join(' ')} stroke={c()} strokeWidth="2" fill={c(0.08)} />
      <polygon points={poly(6, 21)} stroke={c(0.4)} strokeWidth="1" />
      <Chevron y={-3} /><Chevron y={6} w={2} a={0.6} />
    </>
  ),
  3: (
    <>
      <polygon points={poly(8, 29, 22.5)} stroke={c()} strokeWidth="2" fill={c(0.08)} />
      <polygon points={poly(4, 23)} stroke={c(0.75)} strokeWidth="1.5" /><polygon points={poly(4, 23, 45)} stroke={c(0.45)} strokeWidth="1.5" />
      <polygon points={poly(4, 12)} fill={c(0.35)} stroke={c()} strokeWidth="1.5" />
      <Chevron y={0} w={2} />
    </>
  ),
  4: (
    <>
      <polygon points={poly(8, 30, 22.5)} stroke={c()} strokeWidth="2" fill={c(0.08)} />
      <polygon points={poly(8, 25, 0)} stroke={c(0.4)} strokeWidth="1" />
      {GEM.map((p, i) => <polygon key={i} points={`32,32 ${p} ${GEM[(i + 1) % 8]}`} fill={c([0.62, 0.42, 0.26, 0.16, 0.12, 0.2, 0.34, 0.5][i])} stroke={c(0.7)} strokeWidth=".75" />)}
      <polygon points={poly(4, 9)} fill={c()} />
    </>
  ),
  5: (
    <>
      <path d="M32 1.5 L38 8 L55 10 L58 30 C57 45 46 55 32 62.5 C18 55 7 45 6 30 L9 10 L26 8 Z" fill="rgb(var(--tier-core))" stroke="rgb(var(--tier-edge))" strokeWidth="2" />
      <path d="M32 8 L36 13.5 L50.5 15.5 L52.5 30 C51.5 41.5 43 49.5 32 56 C21 49.5 12.5 41.5 11.5 30 L13.5 15.5 L28 13.5 Z" stroke={c()} strokeWidth="1.5" />
      <path d="M32 15 L45 24 L41 40 L32 48 L23 40 L19 24 Z" fill={c(0.3)} stroke={c()} strokeWidth="1.25" />
      <path d="M32 15 L45 24 L32 31 Z" fill={c(0.55)} /><path d="M32 15 L19 24 L32 31 Z" fill={c(0.85)} /><path d="M32 31 L41 40 L32 48 Z" fill={c(0.4)} /><path d="M32 31 L23 40 L32 48 Z" fill={c(0.65)} />
      <path d="M32 15 V48 M19 24 L32 31 L45 24 M23 40 L32 31 L41 40" stroke="rgb(var(--tier-edge) / .75)" strokeWidth=".9" />
      <path d="M16 20 L14.5 29 M48 20 L49.5 29" stroke="rgb(var(--tier-edge) / .9)" strokeWidth="1.5" />
    </>
  ),
}

export default function StreakEmblem({ days, size = 64, still = false }) {
  const { id } = tierOf(days)
  const box = { width: `${size / 16}rem`, height: `${size / 16}rem` }
  return (
    <span aria-hidden="true" data-tier={id} className="tier relative inline-block shrink-0 text-slate-500 dark:text-slate-400" style={box}>
      {id >= 4 && !still && <span className="tier-pulse" />}
      <svg viewBox="0 0 64 64" className="relative block h-full w-full" fill="none" strokeLinejoin="round" strokeLinecap="round">{DRAW[id]}</svg>
    </span>
  )
}
