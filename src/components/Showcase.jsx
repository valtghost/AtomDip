import { useState } from 'react'
import { BadgeIcon } from './BadgeMedal.jsx'
import StreakEmblem from './StreakEmblem.jsx'
import { showcase } from '../lib/badges.js'
import { tierOf } from '../lib/level.js'
import { tr, trn } from '../lib/i18n.js'

// Lo que va junto al nombre: insignias desbloqueadas en pequeño y la racha en curso. Solo recibe ids ya ganados: nunca bloqueadas ni avance.
export const STREAK_LABEL = { get global() { return tr('Racha global') }, get habit() { return tr('Racha de hábito') }, get clean() { return tr('Racha limpia') }, get money() { return tr('Racha financiera') } }
const TEXT = {
  get badges() { return tr('Insignias desbloqueadas') },
  more: (n) => tr('Ver {n} insignias más', { n }),
  get less() { return tr('Ver menos insignias') },
  streak: (kind, n) => `${STREAK_LABEL[kind]}: ${trn(n, '{n} día', '{n} días')}, ${tierOf(n).name}`,
}
const chip = 'inline-flex h-7 items-center justify-center rounded-lg text-xs font-medium tabular-nums'

// ids: las desbloqueadas. onOpen(id): abre su detalle. plain: «+N» sin botón, para ir dentro de otro botón.
export function BadgeBar({ ids, max = 6, plain = false, onOpen }) {
  const [all, setAll] = useState(false)
  const list = showcase(ids)
  if (!list.length) return null
  const rest = list.length - max
  const more = `${chip} min-w-7 px-1.5 bg-slate-100 dark:bg-ink-800`
  const icons = (all ? list : list.slice(0, max)).map((b) => <BadgeIcon key={b.id} id={b.id} />)
  if (plain) return <span role="img" aria-label={`${TEXT.badges}: ${list.length}`} className="flex gap-1">{icons}{rest > 0 && <span className={more}>+{rest}</span>}</span>
  return (
    <ul aria-label={TEXT.badges} className="flex flex-wrap gap-1">
      {(all ? list : list.slice(0, max)).map((b) => (
        <li key={b.id} className="flex">
          {onOpen ? <button type="button" aria-haspopup="dialog" aria-label={b.name} title={b.name} onClick={() => onOpen(b.id)} className="hover:opacity-80 flex min-h-7 min-w-7 rounded-lg"><BadgeIcon id={b.id} /></button> : <span title={b.name} className="flex"><BadgeIcon id={b.id} /><span className="sr-only">{b.name}</span></span>}
        </li>
      ))}
      {rest > 0 && <li className="flex"><button type="button" aria-expanded={all} aria-label={all ? TEXT.less : TEXT.more(rest)} className={`${more} hover:bg-slate-200 dark:hover:bg-ink-700`} onClick={() => setAll(!all)}>{all ? '−' : `+${rest}`}</button></li>}
    </ul>
  )
}

// La racha en curso, con su fuego. Sin racha, nada.
export function StreakChip({ kind = 'global', days, still = false }) {
  if (!(days > 0)) return null
  return (
    <span role="img" aria-label={TEXT.streak(kind, days)} title={TEXT.streak(kind, days)} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-slate-100 pl-1 pr-2.5 text-sm font-semibold tabular-nums dark:bg-ink-800">
      <StreakEmblem kind={kind} days={days} size={26} still={still} />{days}
    </span>
  )
}
