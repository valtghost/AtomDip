import BadgeMedal from '../BadgeMedal.jsx'
import { BadgeBar, StreakChip } from '../Showcase.jsx'
import StreakEmblem from '../StreakEmblem.jsx'
import Hero from './Hero.jsx'
import { useImage, useRemote } from './images.js'
import { showcase } from '../../lib/badges.js'
import { rankOf, tierOf } from '../../lib/level.js'
import { useOnStage } from '../../lib/stage.js'

// Lo que se ve del perfil de otra persona. card: readCard (lib/social/card.js); aquí no llega nada más de ella.
export default function PublicProfile({ card, download, actions }) {
  const [stage, onStage] = useOnStage()
  const photo = useImage(useRemote(card.avatar, download), !onStage)
  const banner = useImage(useRemote(card.banner, download), !onStage)
  const badges = showcase(card.badges)
  return (
    <div className="space-y-4">
      <Hero stage={stage} level={card.level} photo={photo} banner={banner}>
        <h3 className="break-all text-xl font-semibold">@{card.username}</h3>
        <p className="text-sm muted">Nivel {card.level} · {rankOf(card.level).name}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><StreakChip days={card.streak} /><BadgeBar ids={card.badges} /></div>
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </Hero>
      <div className="card flex items-center gap-4 px-4 py-3">
        <StreakEmblem days={card.streak} size={60} />
        <div className="min-w-0">
          <p className="text-sm muted">Racha actual</p>
          <p className="text-lg font-semibold tabular-nums">{card.streak} {card.streak === 1 ? 'día' : 'días'}</p>
          <p className="text-xs muted">{tierOf(card.streak).name} · según la última vez que abrió AtomDip</p>
        </div>
      </div>
      <section className="space-y-2">
        <h4 className="text-sm font-medium">Insignias</h4>
        {badges.length ? (
          <ul className="grid grid-cols-2 gap-2">
            {badges.map((b) => <li key={b.id} className="card flex items-center gap-2 px-2.5 py-2"><BadgeMedal id={b.id} won size={36} /><span className="min-w-0 break-words text-xs font-medium">{b.name}</span></li>)}
          </ul>
        ) : <p className="text-sm muted">Todavía no muestra insignias.</p>}
      </section>
    </div>
  )
}
