import { useMemo, useState } from 'react'
import BadgeModal from './BadgeModal.jsx'
import NameField from './NameField.jsx'
import { Badges, Frames, LevelInfo, Streaks, XpInfo } from './ProfileParts.jsx'
import Hero from './social/Hero.jsx'
import MediaTools from './social/MediaTools.jsx'
import Partners from './social/Partners.jsx'
import Username from './social/Username.jsx'
import { useImage } from './social/images.js'
import { BadgeBar, StreakChip } from './Showcase.jsx'
import { plainBtn } from './cloud/status.js'
import { controlStreak, EVIDENCE_DAYS } from '../lib/financeStats.js'
import { foodSince } from '../lib/epoch.js'
import { badgeList, habitStreaks, liveBadges } from '../lib/progress.js'
import { CLEAN_NOTE } from '../lib/quit.js'
import { useOnStage } from '../lib/stage.js'
import { m, tr, langOf } from '../lib/i18n.js'

const PHOTO_NOTE = m('La foto (de un GIF, su primer fotograma) se reduce en este dispositivo y va en tus respaldos.')
const PHOTO_CLOUD = m('También se copia en tu cuenta: quien administra la base de datos podría verla. No se envía a Dipas ni a ninguna IA.')

const MEDIA_LOCAL = m('El GIF y el banner se quedan solo en este navegador y no van en los respaldos.')
const MEDIA_PUBLIC = m('Avatar y banner son públicos: los ve quien abra tu perfil. El GIF y el banner no van en los respaldos.')
const SOCIAL_NOTE = {
  get none() { return tr('Los socios y el perfil público necesitan una cuenta, y esta instalación no tiene cuentas. Tu avatar y tu banner funcionan igual, solo en este navegador.') },
  get loading() { return tr('Cargando…') },
  get setup() { return tr('Falta configurar esta parte: quien administra AtomDip debe volver a ejecutar supabase/schema.sql. Todo lo demás funciona igual.') },
  get error() { return tr('No se pudo cargar esta parte. Revisa tu conexión.') },
}

// Solo con sesión, o en una instalación sin cuentas (profileAccess en lib/cloud/auth.js); si no, ProfileGate.
// Perfil: banner, foto con el marco de su rango, nivel, rachas e insignias. Aquí solo se elige la foto: lo demás sale del historial.
export default function ProfileView({ profile, stats, habits, completions, archive, slips, purged, finance, investments, food, signedIn, social }) {
  const { metrics, stats: closings, goals } = stats
  const { today } = metrics
  const { level, view } = profile
  const [msg, setMsg] = useState(null) // { tone, text }
  const [stage, onStage] = useOnStage()
  const gif = useImage(social.gif, !onStage)
  const banner = useImage(social.banner, !onStage)
  const streaks = useMemo(() => habitStreaks({ habits, completions, archive, purged, today }), [habits, completions, archive, purged, today, langOf()])
  const money = useMemo(() => controlStreak(finance, closings, today), [finance, closings, today, langOf()])
  const live = useMemo(() => liveBadges({ habits, completions, archive, slips, purged, stats: closings, today, finance, investments, goals, timers: view.focus, food: foodSince(food, view.reset?.day || '') }), [habits, completions, archive, slips, purged, closings, today, finance, investments, goals, view.focus, food, view.reset, langOf()])
  const badges = useMemo(() => badgeList(view, live, today), [view, live, today, langOf()])
  const [badge, setBadge] = useState('') // insignia abierta desde la barra junto al nombre
  const top = streaks[0]
  const slippedToday = !!slips[today] && metrics.quits.some((q) => q.today > 0 && (q.kind === 'quit_strict' || q.over > 0))
  const cards = [
    { kind: 'global', name: tr('Global'), n: metrics.streak, best: metrics.best, note: tr('Días con todo lo programado cumplido. Los días libres no la rompen.') },
    { kind: 'habit', name: tr('De hábito'), n: top?.days || 0, best: streaks.reduce((a, s) => Math.max(a, s.best), 0), note: top ? tr('La más larga ahora: {name}. Cuenta las veces que tocaba.', { name: top.name }) : tr('Veces seguidas que cumples un mismo hábito cuando toca.') },
    { kind: 'clean', name: tr('Limpia'), n: slippedToday ? 0 : profile.clean.current, best: profile.clean.best, note: profile.clean.active ? tr('Días sin recaídas y dentro de tus límites. {cleanNote}', { cleanNote: tr(CLEAN_NOTE) }) : tr('Días sin recaídas y dentro del límite. Empieza al crear un hábito a dejar o moderar.') },
    { kind: 'money', name: tr('Financiera'), n: money.current, best: money.best, note: tr('Días dentro de lo asignado a Necesidades y Gustos, sin gastar más de lo que entró. Se pausa si pasas {evidenceDays} días sin anotar nada.', { evidenceDays: EVIDENCE_DAYS }) },
  ]
  const running = cards[0].n > 0 ? cards[0] : cards.reduce((a, x) => (x.n > a.n ? x : a)) // junto al nombre: la global (la que ven otros) o, sin ella, la más larga
  return (
    <section className="space-y-6">
      <h1 className="page-title">{tr('Perfil')}</h1>
      {social.status === 'none' && <p className="text-xs muted">{tr('Esta instalación no tiene cuentas: tu perfil vive solo en este navegador.')}</p>}

      <Hero stage={stage} level={level.level} photo={gif || profile.photo} banner={banner}
        tools={<MediaTools social={social} has={{ avatar: !!profile.photo, banner: !!social.banner }} signedIn={signedIn} onMessage={setMsg} />}>
        <div className="space-y-3">
          <div>
            <NameField title name={profile.name} onSave={profile.saveName} />
            {social.me && <p className="break-all text-sm muted">@{social.me.username}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2"><StreakChip kind={running.kind} days={running.n} /><BadgeBar ids={badges.filter((b) => b.on).map((b) => b.id)} onOpen={setBadge} /></div>
          </div>
          <LevelInfo level={level} small={!!profile.name} />
          {msg && <p role={msg.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${{ ok: 'text-ok', warn: 'text-warn', error: 'text-danger' }[msg.tone]}`}>{msg.text}</p>}
          {social.mediaError && <p role="alert" className="text-sm text-warn">{social.mediaError}</p>}
          <p className="text-xs muted">{[PHOTO_NOTE, signedIn && PHOTO_CLOUD, social.me ? MEDIA_PUBLIC : MEDIA_LOCAL].filter(Boolean).map((x) => tr(x)).join(' ')}</p>
        </div>
      </Hero>

      {social.status === 'ready' && (
        <section className="space-y-3">
          <h2 className="section-title">{tr('Tu @username')}</h2>
          <Username social={social} />
        </section>
      )}

      <section className="space-y-3">
        <h2 className="section-title">{tr('Socios')}</h2>
        {SOCIAL_NOTE[social.status] ? (
          <div className="card space-y-2 px-4 py-4 text-sm"><p>{SOCIAL_NOTE[social.status]}</p>{social.status === 'error' && <button type="button" className={plainBtn} onClick={social.reload}>{tr('Reintentar')}</button>}</div>
        ) : <Partners social={social} />}
      </section>

      <XpInfo level={level} />

      <Streaks cards={cards} rows={streaks} />

      <Badges badges={badges} />

      <Frames level={level} />
      {badge && <BadgeModal id={badge} own={badges.find((b) => b.id === badge)} onClose={() => setBadge('')} />}
    </section>
  )
}
