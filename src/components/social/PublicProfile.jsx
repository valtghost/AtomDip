import { useState } from 'react'
import BadgeMedal from '../BadgeMedal.jsx'
import BadgeModal from '../BadgeModal.jsx'
import { BadgeBar, StreakChip } from '../Showcase.jsx'
import StreakEmblem from '../StreakEmblem.jsx'
import Hero from './Hero.jsx'
import { useImage, useRemote } from './images.js'
import { showcase } from '../../lib/badges.js'
import { rankOf, tierOf } from '../../lib/level.js'
import { useOnStage } from '../../lib/stage.js'
import { tr, trn } from '../../lib/i18n.js'

// Lo que se ve del perfil de otra persona. card: readCard (lib/social/card.js); aquí no llega nada más de ella.
export default function PublicProfile({ card, download, actions }) {
  const [stage, onStage] = useOnStage()
  const photo = useImage(useRemote(card.avatar, download), !onStage)
  const banner = useImage(useRemote(card.banner, download), !onStage)
  const badges = showcase(card.badges)
  const [badge, setBadge] = useState('') // insignia abierta: solo su nombre y su regla, que son iguales para todos
  return (
    <div className="space-y-4">
      <Hero stage={stage} level={card.level} photo={photo} banner={banner}>
        <h3 className="break-all text-xl font-semibold">@{card.username}</h3>
        <p className="text-sm muted">{tr('Nivel {level} · {name}', { level: card.level, name: rankOf(card.level).name })}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><StreakChip days={card.streak} /><BadgeBar ids={card.badges} onOpen={setBadge} /></div>
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </Hero>
      <div className="card flex items-center gap-4 px-4 py-3">
        <StreakEmblem days={card.streak} size={60} />
        <div className="min-w-0">
          <p className="text-sm muted">{tr('Racha actual')}</p>
          <p className="text-lg font-semibold tabular-nums">{trn(card.streak, '{n} día', '{n} días')}</p>
          <p className="text-xs muted">{tr('{name} · según la última vez que abrió AtomDip', { name: tierOf(card.streak).name })}</p>
        </div>
      </div>
      <section className="space-y-2">
        <h4 className="text-sm font-medium">{tr('Insignias')}</h4>
        {badges.length ? (
          <ul className="grid grid-cols-2 gap-2">
            {badges.map((b) => <li key={b.id}><button type="button" aria-haspopup="dialog" onClick={() => setBadge(b.id)} className="card hover:border-accent/50 flex h-full w-full items-center gap-2 px-2.5 py-2 text-left"><BadgeMedal id={b.id} won size={36} /><span className="min-w-0 break-words text-xs font-medium">{b.name}</span></button></li>)}
          </ul>
        ) : <p className="text-sm muted">{tr('Todavía no muestra insignias.')}</p>}
      </section>
      {badge && <BadgeModal id={badge} onClose={() => setBadge('')} />}
    </div>
  )
}
