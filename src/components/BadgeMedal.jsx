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
  pingpong: <><path d="M22 36 C17 31 17 23 22 19.5 C27 16 34 17 38 21.5 C42 26 41 32 38 36 L33.5 34 L28 40 Z" /><path d="M31 37 L38 45" strokeWidth="4" /><circle cx="44" cy="40" r="2.5" /></>,
  yoga: <><circle cx="32" cy="20" r="3.5" /><path d="M32 25 V35 M32 27 L21 36 M32 27 L43 36" /><path d="M32 35 C25 36 20 39 18 43 H46 C44 39 39 36 32 35 Z" /></>,
  dance: <><circle cx="35" cy="19" r="3" /><path d="M34 24 L31 34 L38 39 L36 47 M31 34 L25 40 L18 41 M34 25 L43 22 L46 16 M34 26 L25 27 L21 22" /></>,
  hike: <><circle cx="33" cy="19" r="3" /><path d="M32 24 L30 34 L36 39 L38 47 M30 34 L27 41 L22 47 M32 25 L38 31 L42 31" /><path d="M43 28 V47" /><path d="M29 24 C25 24 24 28 24 32 L29 33" /></>,
  skate: <><path d="M17 30 C19 34 22 35 25 35 H39 C42 35 45 34 47 30" /><circle cx="26" cy="40" r="3" /><circle cx="38" cy="40" r="3" /><path d="M28 28 L36 21 M36 21 H31 M36 21 V26" /></>,
  language: <><path d="M17 20 H36 V33 H26 L21 38 V33 H17 Z" /><path d="M40 27 H47 V40 H43 V45 L38 40 H30 V37" /><path d="M22 25 H31 M22 28.5 H28" /></>,
  code: <><path d="M25 23 L16 32 L25 41 M39 23 L48 32 L39 41" /><path d="M35 19 L29 45" /></>,
  writing: <><path d="M45 18 C33 19 24 28 22 41 C35 40 44 31 45 18 Z" /><path d="M36 27 L18 46" /><path d="M28 46 H44" /></>,
  study: <><path d="M23 39 C19 36 18 31 19 27 C21 21 26 18 32 18 C38 18 43 21 45 27 C46 31 45 36 41 39 V43 H23 Z" /><path d="M32 43 V31 M32 31 L27 27 M32 31 L37 27" /><path d="M27 47 H37" /></>,
  music: <><path d="M27 41 V22 L43 18 V37" /><ellipse cx="23.5" cy="41" rx="4" ry="3.2" /><ellipse cx="39.5" cy="37" rx="4" ry="3.2" /><path d="M27 27 L43 23" /></>,
  meditate: <><path d="M32 22 C37 27 37 35 32 41 C27 35 27 27 32 22 Z" /><path d="M32 41 C25 41 19 36 18 28 C24 28 29 32 32 41 C35 32 40 28 46 28 C45 36 39 41 32 41 Z" /><path d="M24 46 H40" /></>,
  hydrate: <><path d="M21 19 H43 L40 46 H24 Z" /><path d="M22.5 30 Q27 27 32 30 T41.5 30" /></>,
  sleep: <><path d="M40 37 A14 14 0 1 1 28 18 A11.5 11.5 0 0 0 40 37 Z" /><path d="M37 19 H45 L37 28 H45" /></>,
  rooted: <><path d="M32 17 V34" /><path d="M32 25 C26 25 22 22 21 17 C27 17 31 20 32 25 C33 20 37 17 43 17 C42 22 38 25 32 25 Z" /><path d="M18 34 H46" /><path d="M32 34 V47 M32 37 L24 44 M32 37 L40 44 M28 41 V46 M36 41 V46" /></>,
  balance: <><path d="M32 18 V45 M24 45 H40 M19 24 H45" /><path d="M19 24 L14.5 35 H23.5 Z M45 24 L40.5 35 H49.5 Z" /></>,
  spark: <><path d="M34 16 L22 34 H31 L29 48 L42 29 H33 Z" /></>,
  tide: <><path d="M16 38 C20 38 21 24 31 21 C39 19 44 24 43 30 C41 27 36 27 35 31 C34 36 40 38 48 38" /><path d="M17 45 Q20.75 41.5 24.5 45 T32 45 T39.5 45 T47 45" /></>,
  century: <><path d="M19 24 L23 21 V42" /><ellipse cx="32" cy="31.5" rx="4.5" ry="10.5" /><ellipse cx="43.5" cy="31.5" rx="4.5" ry="10.5" /><path d="M19 47 H47" /></>,
  comeback: <><path d="M21 25 A14 14 0 1 1 18 34" /><path d="M20 16 L21 25 L30 25" /><path d="M32 40 V29 M27.5 33 L32 28.5 L36.5 33" /></>,
  freedom: <><path d="M32 30 C27 22 20 20 15 22 C17 29 23 34 31 34 M32 30 C37 22 44 20 49 22 C47 29 41 34 33 34" /><path d="M32 30 V38 L27 46 M32 38 L37 46" /></>,
  deep: <><path d="M15 32 C20 24 26 21 32 21 C38 21 44 24 49 32 C44 40 38 43 32 43 C26 43 20 40 15 32 Z" /><circle cx="32" cy="32" r="6" /><path d="M32 29 V32 L34.5 33.5" /></>,
  nest: <><path d="M16 34 H48 C47 41 41 46 32 46 C23 46 17 41 16 34 Z" /><path d="M21 38 L43 42 M43 38 L21 42" strokeWidth="1.4" /><ellipse cx="27" cy="28" rx="4.5" ry="6" /><ellipse cx="37" cy="28" rx="4.5" ry="6" /></>,
  ledger: <><path d="M21 18 H43 V46 H21 Z M26 18 V46" /><path d="M31 26 H38 M31 31 H38" /><path d="M31 38 L33.5 40.5 L38.5 35.5" /></>,
  auditor: <><path d="M18 41 V23 L32 19 L46 23 V41 L32 45 Z M32 19 V45" /><path d="M22 28 L28 26.5 M22 33 L28 31.5 M36 26.5 L42 28 M36 31.5 L42 33" /></>,
  bedrock: <><path d="M32 17 L38 28 H26 Z" /><path d="M24.5 31 H39.5 L43 37.5 H21 Z" /><path d="M19 41 H45 L48 47 H16 Z" /></>,
  nourish: <><path d="M32 24 C27 20 19 22 19 31 C19 39 25 46 29 46 C31 46 31 45 32 45 C33 45 33 46 35 46 C39 46 45 39 45 31 C45 22 37 20 32 24 Z" /><path d="M32 24 C32 20 34 17 38 16" /><path d="M26 34 L30.5 38.5 L38.5 30.5" /></>,
}
// Solo el símbolo, para la barra junto al nombre (Showcase.jsx).
export const BadgeIcon = ({ id }) => (
  <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
    <svg viewBox="12 12 40 40" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">{ICON[id]}</svg>
  </span>
)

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
