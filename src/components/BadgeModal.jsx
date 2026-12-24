import BadgeMedal from './BadgeMedal.jsx'
import Fill from './Fill.jsx'
import TopModal from './TopModal.jsx'
import { BADGES, CATEGORIES } from '../lib/badges.js'
import { fmtOnceLong } from '../lib/habits.js'
import { tr } from '../lib/i18n.js'

// De qué va cada grupo de insignias.
const ABOUT = {
  get steady() { return tr('Premia volver cada día: rachas, regresos y ciclos bien cerrados.') },
  get habit() { return tr('Premia cuidarte con hábitos sostenidos, sin excesos.') },
  get money() { return tr('Premia llevar tus cuentas y cumplir lo que te propusiste con tu dinero.') },
  get study() { return tr('Premia estudiar o crear con regularidad.') },
  get sport() { return tr('Premia moverte con regularidad en una actividad concreta.') },
  get hobby() { return tr('Premia dedicar tiempo con regularidad a lo que te gusta.') },
}

// Detalle de una insignia. own: la entrada de badgeList (progreso y fecha), solo en el perfil propio. Sin ella es la de otra persona: se dice
// que la tiene y nada más, porque su avance y sus fechas no se publican.
export default function BadgeModal({ id, own, onClose }) {
  const b = BADGES.find((x) => x.id === id)
  return b ? <TopModal title={b.name} onClose={onClose}><BadgeDetail b={b} own={own} /></TopModal> : null
}

export function BadgeDetail({ b, own }) {
  const { id } = b
  const won = own ? !!own.on : true
  return (
    <>
      <div className="flex items-center gap-4">
        <BadgeMedal id={id} won={won} size={72} />
        <div className="min-w-0 space-y-0.5 text-sm">
          <p className={`font-medium ${won ? 'text-ok' : ''}`}>{won ? tr('Desbloqueada') : tr('Bloqueada')}</p>
          <p className="muted">{CATEGORIES.find(([k]) => k === b.cat)?.[1]}</p>
          {own?.on && <p className="muted">{tr('Ganada el {on}', { on: fmtOnceLong(own.on) })}</p>}
        </div>
      </div>
      <p className="text-sm">{ABOUT[b.cat]}</p>
      <div className="space-y-1">
        <h3 className="text-sm font-medium">{tr('Regla')}</h3>
        <p className="break-words text-sm muted">{b.how}</p>
      </div>
      {own && !won && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium">{tr('Tu avance')}</h3>
          <div role="progressbar" aria-label={tr('Avance de {name}', { name: b.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={own.pct} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={own.pct} className="bg-accent" /></div>
          <p className="text-sm tabular-nums">{own.text}</p>
        </div>
      )}
      {own && <p className="text-xs muted">{b.xp ? tr('Suma {xp} XP una sola vez. No se pierde.', { xp: b.xp }) : tr('No suma XP: lo que cuenta ya te lo dio. No se pierde.')}{!won && ` ${tr('Los días cuentan al terminar.')}`}</p>}
    </>
  )
}
