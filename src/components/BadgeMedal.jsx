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
  swim: <><circle cx="41" cy="25" r="3" /><path d="M18 31 L27 23 L36 32" /><path d="M17 38 Q20.75 34.5 24.5 38 T32 38 T39.5 38 T47 38" /><path d="M21 44 Q24.75 40.5 28.5 44 T36 44 T43 44" /></>,
  tennis: <><ellipse cx="28" cy="27" rx="8" ry="10" transform="rotate(-35 28 27)" /><path d="M34 35 L42 45" /><path d="M22 24 L32 32 M27 19 L35 27 M31 20 L23 32" strokeWidth="1.2" /><circle cx="43" cy="24" r="2.5" /></>,
  football: <><circle cx="32" cy="32" r="13" /><path d="M32 26 L37.7 30.1 L35.5 36.9 H28.5 L26.3 30.1 Z" /><path d="M32 26 V19 M37.7 30.1 L44.4 28 M35.5 36.9 L39.6 42.5 M28.5 36.9 L24.4 42.5 M26.3 30.1 L19.6 28" /></>,
  golf: <><path d="M29 44 V19 L42 24 L29 29" /><path d="M19 44 H45" /><circle cx="38" cy="40.5" r="2" /></>,
  climb: <><path d="M17 45 L29 25 L35 35 L38.5 30 L47 45 Z" /><path d="M29 25 V17 L35 19.5 L29 22" /><path d="M25.5 31 L29 34 L32 30" strokeWidth="1.4" /></>,
  fronton: <><path d="M20 18 V45 H46" /><path d="M20 27 L34 24" strokeDasharray="2 3" /><circle cx="37" cy="23.5" r="2.5" /><rect x="35" y="29" width="8" height="11" rx="4" transform="rotate(35 39 34.5)" /><path d="M35.5 39.5 L32.5 43.5" /></>,
  basket: <><circle cx="32" cy="32" r="13" /><path d="M32 19 V45 M19 32 H45" /><path d="M23 22.6 C28 28 28 36 23 41.4 M41 22.6 C36 28 36 36 41 41.4" /></>,
  volley: <><circle cx="32" cy="32" r="13" /><path d="M32 32 C31 26 34 21 40 21.5 M32 32 C26.5 34 21 31.5 20 26.5 M32 32 C36.5 36 36 42 31.5 45" /><path d="M36.5 30 C38.5 27.5 42 27 44.5 29 M29 29.5 C26 28 24.5 25 25.5 21 M31 36.5 C31 39.5 28 41.5 24.5 42" strokeWidth="1.4" /></>,
  athletics: <><path d="M18 27 L24 30 L30 25 C33 32 39 34 46 36.5 V42 H18 Z" /><path d="M31 30 L34 27.5 M35 33 L38 30.5" /><path d="M18 38 H45" strokeWidth="1.2" /></>,
  cycling: <><circle cx="23" cy="38" r="6.5" /><circle cx="42" cy="38" r="6.5" /><path d="M23 38 L29 28 H38 L42 38 M29 28 L33 38 H23 M33 38 L38 28 L37 22 H41 M27 24.5 H31 L29 28" /></>,
  martial: <><path d="M17 28 H47 V34 H17 Z" /><path d="M28 28 L36 34 M36 28 L28 34" /><path d="M29 34 L24 45 L29 47 L33 36 M35 34 L40 45 L35 47 L32 38" /></>,
  art: <><path d="M32 19 C23 19 17 25 17 32 C17 40 24 45 31 45 C35 45 34.5 41.5 33.5 39 C32.5 36 34 34 37 34 H42 C46 34 47 31 46 28 C44 22 39 19 32 19 Z" /><circle cx="25" cy="29" r="1.5" /><circle cx="31" cy="25" r="1.5" /><circle cx="38" cy="26.5" r="1.5" /><circle cx="24" cy="36" r="1.5" /></>,
  photo: <><path d="M18 25 H25 L28 21 H36 L39 25 H46 V43 H18 Z" /><circle cx="32" cy="34" r="6" /><path d="M42 29 H43" /></>,
  cooking: <><path d="M21 30 H43 V40 C43 43 41 45 38 45 H26 C23 45 21 43 21 40 Z M17 33 H21 M43 33 H47" /><path d="M27 26 C25 23 29 21.5 27 18 M32 26 C30 23 34 21.5 32 18 M37 26 C35 23 39 21.5 37 18" /></>,
  class: <><path d="M16 28 L32 20 L48 28 L32 36 Z" /><path d="M23 32 V40 C26 44 38 44 41 40 V32 M48 28 V39" /></>,
}
export default function BadgeMedal({ id, won, size = 56 }) {
  return (
    <span aria-hidden="true" className={`relative inline-block shrink-0 ${won ? 'text-accent' : 'text-slate-500 dark:text-slate-400'}`} style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
      <svg viewBox="0 0 64 64" className={`block h-full w-full ${won ? 'fade-up' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M32 3 L56 14 V38 L32 61 L8 38 V14 Z" fill="currentColor" fillOpacity={won ? 0.12 : 0.04} strokeOpacity={won ? 1 : 0.45} strokeDasharray={won ? undefined : '5 4'} />
        {won && <path d="M32 8.5 L51 17 V36 L32 54 L13 36 V17 Z" strokeWidth="1" strokeOpacity=".45" />}
        <g opacity={won ? 1 : 0.6}>{ICON[id]}</g>
      </svg>
      {!won && <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white dark:border-ink-600 dark:bg-ink-900"><Lock size={12} /></span>}
    </span>
  )
}
