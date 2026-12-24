import { Lock } from 'lucide-react'

// Medalla de una insignia: el mismo contorno para todas y un símbolo propio dentro. Ganada, con el color del tema; pendiente, en gris y
// con candado (no depende solo del color).
const ICON = {
  economist: <><path d="M20 40 V30 M28 40 V24 M36 40 V33 M44 40 V20" /><path d="M18 44 H46" /></>,
  reader: <><path d="M32 24 C28 20 22 20 18 21 V41 C22 40 28 40 32 44 C36 40 42 40 46 41 V21 C42 20 36 20 32 24 Z" /><path d="M32 24 V44" /></>,
  gym: <><path d="M25 32 H39" /><path d="M21 23 V41 M25 25 V39 M39 25 V39 M43 23 V41" /><path d="M17 29 V35 M47 29 V35" /></>,
  investor: <><path d="M18 40 L27 31 L33 36 L46 22" /><path d="M38 22 H46 V30" /></>,
  unbreakable: <><path d="M32 18 L45 24 V33 C45 40 39 44 32 47 C25 44 19 40 19 33 V24 Z" /><path d="M26 32 L30.5 36.5 L38.5 27.5" /></>,
  architect: <><path d="M23 18 H41 M23 46 H41" /><path d="M25 18 C25 28 39 36 39 46 M39 18 C39 28 25 36 25 46" /></>,
  sniper: <><circle cx="32" cy="32" r="11" /><circle cx="32" cy="32" r="3" /><path d="M32 17 V24 M32 40 V47 M17 32 H24 M40 32 H47" /></>,
  iron: <><path d="M20 26 H44 L41 34 H36 V40 H41 V45 H23 V40 H28 V34 H23 Z" /><path d="M27 21 H37" /></>,
}
export default function BadgeMedal({ id, won, size = 56 }) {
  return (
    <span aria-hidden="true" className={`relative inline-block shrink-0 ${won ? 'text-accent' : 'text-slate-500 dark:text-slate-400'}`} style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
      <svg viewBox="0 0 64 64" className="block h-full w-full" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M32 3 L56 14 V38 L32 61 L8 38 V14 Z" fill="currentColor" fillOpacity={won ? 0.12 : 0.04} strokeOpacity={won ? 1 : 0.45} strokeDasharray={won ? undefined : '5 4'} />
        {won && <path d="M32 8.5 L51 17 V36 L32 54 L13 36 V17 Z" strokeWidth="1" strokeOpacity=".45" />}
        <g opacity={won ? 1 : 0.6}>{ICON[id]}</g>
      </svg>
      {!won && <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white dark:border-ink-600 dark:bg-ink-900"><Lock size={12} /></span>}
    </span>
  )
}
