import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import BadgeMedal from './BadgeMedal.jsx'
import BadgeModal from './BadgeModal.jsx'
import Fill from './Fill.jsx'
import ProfileFrame from './ProfileFrame.jsx'
import StreakEmblem from './StreakEmblem.jsx'
import { fmtOnce } from '../lib/habits.js'
import { BADGES, CATEGORIES } from '../lib/badges.js'
import { CLOSING_XP, CLEAN_XP, DAY_XP, GOAL_DAYS, GOALS_PER_MONTH, RANKS, STREAK_XP, tierOf } from '../lib/level.js'
import { REWARD } from '../lib/goals.js'
import { tr, trn, fmtNum } from '../lib/i18n.js'

// Las partes del perfil que solo pintan lo que reciben: no leen ni guardan nada (ProfileView las llena con el historial).
const days = (n) => trn(n, '{n} día', '{n} días')
const num = (n) => fmtNum(n)

// level: totalXp (lib/progress.js). small: hay un nombre encima, así que el nivel no es el título.
export function LevelInfo({ level, small }) {
  return (
    <>
      <div>
        <h2 className={small ? 'text-base font-medium' : 'text-xl font-semibold'}>{tr('Nivel {level}', { level: level.level })}</h2>
        <p className="text-sm muted">{level.rank.name}</p>
      </div>
      <div>
        <div role="progressbar" aria-label={tr('Avance al nivel {level}', { level: level.level + 1 })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level.pct} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
          <Fill pct={level.pct} className="bg-accent" />
        </div>
        <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums muted"><span>{tr('{xp} XP', { xp: num(level.xp) })}</span><span>{tr('Faltan {need} para el nivel {level}', { need: num(level.need), level: level.level + 1 })}</span></p>
      </div>
    </>
  )
}

// cards: las cuatro rachas { kind, name, n, best, note }. rows: la de cada hábito (habitStreaks).
export function Streaks({ cards, rows }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">{tr('Rachas')}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">{cards.map((x) => <StreakCard key={x.name} {...x} />)}</ul>
      {rows.length > 0 && <HabitStreaks rows={rows} />}
    </section>
  )
}

// badges: badgeList (lib/progress.js)
export function Badges({ badges }) {
  const [open, setOpen] = useState('')
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-title">{tr('Insignias')}</h2>
        <span className="text-xs tabular-nums muted">{tr('{length} de {length2}', { length: badges.filter((b) => b.on).length, length2: badges.length })}</span>
      </div>
      <p className="text-xs muted">{tr('Se ganan solas con lo que ya hiciste y no se pierden. Un «ciclo» es un mes completo según tu día de cierre. Cada hábito cuenta para una sola insignia de actividad, la más concreta: «clase de tenis» es tenis.')}</p>
      {CATEGORIES.map(([cat, title]) => {
        const list = badges.filter((b) => b.cat === cat)
        return (
          <div key={cat} className="space-y-3 pt-2">
            <h3 className="flex items-baseline justify-between gap-3 text-sm muted">{title}<span className="text-xs tabular-nums">{tr('{length} de {length2}', { length: list.filter((b) => b.on).length, length2: list.length })}</span></h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((b) => <Badge key={b.id} b={b} onOpen={setOpen} />)}</ul>
          </div>
        )
      })}
      {open && <BadgeModal id={open} own={badges.find((b) => b.id === open)} onClose={() => setOpen('')} />}
    </section>
  )
}

export function Frames({ level }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">{tr('Escudos')}</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {RANKS.map((r) => {
          const on = level.level >= r.min
          return (
            <li key={r.id} className={`card flex flex-col items-center px-2 py-3 text-center ${r.id === level.rank.id ? '!border-accent' : ''}`}>
              <span className={on ? '' : 'opacity-50'}><ProfileFrame level={r.min} size={64} /></span>
              <span className="mt-1.5 text-xs font-medium">{r.name}</span>
              <span className="text-xs muted">{r.id === level.rank.id ? tr('El tuyo') : on ? tr('Superado') : tr('Nivel {min}', { min: r.min })}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Drawer({ title, children }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div className="card">
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-5 py-3 text-left text-sm font-medium">
        {title}<ChevronDown size={16} aria-hidden="true" className={`shrink-0 muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div id={id} className="px-5 pb-4">{children}</div>}
    </div>
  )
}

const worth = (xp) => BADGES.filter((b) => b.xp === xp)
const badgeXp = () => tr('Año de hierro, +500; {names}, +250 cada una; las de actividades, las de anotar movimientos y la de alimentación, +50. Las que cuentan algo que ya da XP (rachas, días limpios, metas de ahorro) no suman otra vez.', { names: worth(250).map((b) => b.name).join(', ') })
const pair = (k) => CLOSING_XP[k].map(([min, xp]) => tr('+{xp} desde {min} %', { xp, min })).join(tr(' o '))
export function XpInfo({ level }) {
  const { parts } = level
  const rows = [
    [tr('Días'), parts.days, tr('Hasta {dayXp} por día según la parte cumplida de lo programado: crear más hábitos no da más. Con el día completo, tu racha global suma de +{x} a +{x2}; un día limpio, +{cleanXp}.', { dayXp: DAY_XP, x: STREAK_XP.at(-1)[1], x2: STREAK_XP[0][1], cleanXp: CLEAN_XP })],
    [tr('Meses cerrados'), parts.closings, tr('Hábitos: {pair}. Finanzas: {pair2}.', { pair: pair('habits'), pair2: pair('finance') })],
    [tr('Metas a tiempo'), parts.goals, tr('Los {reward} puntos de cada meta, sin sumarse aparte. Hasta {goalsPerMonth} al mes, cumplidas {goalDays} días o más después de crearlas.', { reward: REWARD, goalsPerMonth: GOALS_PER_MONTH, goalDays: GOAL_DAYS })],
    [tr('Insignias'), parts.badges, badgeXp()],
  ]
  return (
    <Drawer title={tr('De dónde sale tu XP')}>
      <dl className="space-y-3">
        {rows.map(([name, n, text]) => (
          <div key={name}>
            <div className="flex justify-between gap-3 text-sm"><dt className="font-medium">{name}</dt><dd className="tabular-nums">{tr('{n} XP', { n: num(n) })}</dd></div>
            <p className="text-xs muted">{text}</p>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs muted">{tr('Lo de hoy se puede deshacer hasta que acabe el día. Lo ganado en días terminados no se pierde al eliminar un hábito ni al borrar un año.')}</p>
    </Drawer>
  )
}

function StreakCard({ kind, name, n, best, note }) {
  const t = tierOf(n)
  return (
    <li className="card flex gap-4 px-4 py-4">
      <StreakEmblem kind={kind} days={n} size={68} />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm muted">{name}</h3>
        <p className="text-lg font-semibold tabular-nums">{days(n)}</p>
        <p className="text-xs"><span className="font-medium">{t.name}</span>{t.next && <span className="muted">{' '}{tr('· {days} más para {name}', { days: t.next.days, name: t.next.name })}</span>}{best > 0 && <span className="muted">{' '}{tr('· máxima {best}', { best })}</span>}</p>
        <p className="mt-1 break-words text-xs muted">{note}</p>
      </div>
    </li>
  )
}

function HabitStreaks({ rows }) {
  return (
    <Drawer title={tr('Racha de cada hábito ({length})', { length: rows.length })}>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-sm">
            <StreakEmblem kind="habit" days={r.days} size={32} still />
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="shrink-0 text-right text-xs tabular-nums"><span className="font-medium">{r.days}</span><span className="muted">{' '}{tr('· {name} · máx. {best}', { name: tierOf(r.days).name, best: r.best })}</span></span>
          </li>
        ))}
      </ul>
    </Drawer>
  )
}

function Badge({ b, onOpen }) {
  return (
    <li>
      <button type="button" aria-haspopup="dialog" onClick={() => onOpen(b.id)} className="card hover:border-accent/50 flex h-full w-full gap-4 px-4 py-4 text-left">
      <BadgeMedal id={b.id} won={!!b.on} />
      <span className="block min-w-0 flex-1 space-y-1">
        <span className="block text-sm font-medium">{b.name}</span>
        <span className="line-clamp-3 text-xs muted">{b.how}</span>
        {b.on ? <span className="block text-xs font-medium text-ok">{tr('Ganada el {on}', { on: fmtOnce(b.on) })}</span> : (
          <>
            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={b.pct} className="bg-accent" /></span>
            <span className="block text-xs">{b.text}</span>
          </>
        )}
      </span>
      </button>
    </li>
  )
}
