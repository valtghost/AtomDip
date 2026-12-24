import { useId, useMemo, useRef, useState } from 'react'
import { Camera, ChevronDown, Trash2 } from 'lucide-react'
import BadgeMedal from './BadgeMedal.jsx'
import Fill from './Fill.jsx'
import NameField from './NameField.jsx'
import ProfileFrame from './ProfileFrame.jsx'
import StreakEmblem from './StreakEmblem.jsx'
import Modal from './finance/Modal.jsx'
import { dangerBtn, plainBtn } from './cloud/status.js'
import { fmtOnce } from '../lib/habits.js'
import { controlStreak, EVIDENCE_DAYS } from '../lib/financeStats.js'
import { CATEGORIES } from '../lib/badges.js'
import { CLOSING_XP, CLEAN_XP, DAY_XP, GOAL_DAYS, GOALS_PER_MONTH, RANKS, STREAK_XP, tierOf } from '../lib/level.js'
import { badgeList, habitStreaks, liveBadges } from '../lib/progress.js'
import { REWARD } from '../lib/goals.js'
import { CLEAN_NOTE } from '../lib/quit.js'
import { makePhoto } from '../lib/photo.js'

const days = (n) => `${n} ${n === 1 ? 'día' : 'días'}`
const num = (n) => n.toLocaleString('es-PE')
const PHOTO_NOTE = 'La foto se reduce en este dispositivo y va en tus respaldos.'
const PHOTO_CLOUD = ' También se copia en tu cuenta: quien administra la base de datos podría verla. No se envía a Dipas ni a ninguna IA.'

// Perfil: foto con el marco de su rango, nivel, rachas e insignias. Aquí solo se elige la foto: lo demás sale del historial.
export default function ProfileView({ profile, stats, habits, completions, archive, slips, purged, finance, investments, signedIn }) {
  const { metrics, stats: closings, goals } = stats
  const { today } = metrics
  const { level, view } = profile
  const streaks = useMemo(() => habitStreaks({ habits, completions, archive, purged, today }), [habits, completions, archive, purged, today])
  const money = useMemo(() => controlStreak(finance, closings, today), [finance, closings, today])
  const live = useMemo(() => liveBadges({ habits, completions, archive, slips, purged, stats: closings, today, finance, investments, goals, timers: view.focus }), [habits, completions, archive, slips, purged, closings, today, finance, investments, goals, view.focus])
  const badges = useMemo(() => badgeList(view, live, today), [view, live, today])
  const top = streaks[0]
  const slippedToday = !!slips[today] && metrics.quits.some((q) => q.today > 0 && (q.kind === 'quit_strict' || q.over > 0))
  const cards = [
    { name: 'Global', n: metrics.streak, best: metrics.best, note: 'Días con todo lo programado cumplido. Los días libres no la rompen.' },
    { name: 'De hábito', n: top?.days || 0, best: streaks.reduce((a, s) => Math.max(a, s.best), 0), note: top ? `La más larga ahora: ${top.name}. Cuenta las veces que tocaba.` : 'Veces seguidas que cumples un mismo hábito cuando toca.' },
    { name: 'Limpia', n: slippedToday ? 0 : profile.clean.current, best: profile.clean.best, note: profile.clean.active ? `Días sin recaídas y dentro de tus límites. ${CLEAN_NOTE}` : 'Días sin recaídas y dentro del límite. Empieza al crear un hábito a dejar o moderar.' },
    { name: 'Financiera', n: money.current, best: money.best, note: `Días dentro de lo asignado a Necesidades y Gustos, sin gastar más de lo que entró. Se pausa si pasas ${EVIDENCE_DAYS} días sin anotar nada.` },
  ]
  return (
    <section className="space-y-6">
      <h1 className="page-title">Perfil</h1>

      <div className="card flex flex-col items-center gap-5 px-5 py-6 sm:flex-row sm:items-center sm:gap-7">
        <ProfileFrame level={level.level} photo={profile.photo} size={148} showLevel />
        <div className="w-full min-w-0 flex-1 space-y-3">
          <div className="flex flex-col items-center sm:items-stretch"><NameField title name={profile.name} onSave={profile.saveName} /></div>
          <div className="text-center sm:text-left">
            <h2 className={profile.name ? 'text-base font-medium' : 'text-xl font-semibold'}>Nivel {level.level}</h2>
            <p className="text-sm muted">{level.rank.name}</p>
          </div>
          <div>
            <div role="progressbar" aria-label={`Avance al nivel ${level.level + 1}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level.pct} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
              <Fill pct={level.pct} className="bg-accent" />
            </div>
            <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums muted"><span>{num(level.xp)} XP</span><span>Faltan {num(level.need)} para el nivel {level.level + 1}</span></p>
          </div>
          <Photo profile={profile} signedIn={signedIn} />
        </div>
      </div>

      <XpInfo level={level} />

      <section className="space-y-3">
        <h2 className="section-title">Rachas</h2>
        <ul className="grid gap-3 sm:grid-cols-2">{cards.map((x) => <StreakCard key={x.name} {...x} />)}</ul>
        {streaks.length > 0 && <HabitStreaks rows={streaks} />}
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">Insignias</h2>
          <span className="text-xs tabular-nums muted">{badges.filter((b) => b.on).length} de {badges.length}</span>
        </div>
        <p className="text-xs muted">Se ganan solas con lo que ya hiciste y no se pierden. Un «ciclo» es un mes completo según tu día de cierre. Cada hábito cuenta para una sola insignia, la más concreta: «clase de tenis» es tenis.</p>
        {CATEGORIES.map(([cat, title]) => {
          const list = badges.filter((b) => b.cat === cat)
          return (
            <div key={cat} className="space-y-3 pt-2">
              <h3 className="flex items-baseline justify-between gap-3 text-sm muted">{title}<span className="text-xs tabular-nums">{list.filter((b) => b.on).length} de {list.length}</span></h3>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((b) => <Badge key={b.id} b={b} />)}</ul>
            </div>
          )
        })}
      </section>

      <section className="space-y-3">
        <h2 className="section-title">Marcos</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {RANKS.map((r) => {
            const on = level.level >= r.min
            return (
              <li key={r.id} className={`card flex flex-col items-center px-2 py-3 text-center ${r.id === level.rank.id ? '!border-accent' : ''}`}>
                <span className={on ? '' : 'opacity-50'}><ProfileFrame level={r.min} size={64} /></span>
                <span className="mt-1.5 text-xs font-medium">{r.name}</span>
                <span className="text-xs muted">{r.id === level.rank.id ? 'El tuyo' : on ? 'Superado' : `Nivel ${r.min}`}</span>
              </li>
            )
          })}
        </ul>
      </section>
    </section>
  )
}

function Photo({ profile, signedIn }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { ok, text }
  const [asking, setAsking] = useState(false)
  const say = (r, text) => setMsg(r.ok ? { ok: true, text } : { ok: false, text: r.error })
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setMsg(null)
    try { say(profile.savePhoto(await makePhoto(file)), 'Foto guardada.') } catch (err) { setMsg({ ok: false, text: err.message }) }
    setBusy(false)
  }
  const remove = () => { setAsking(false); say(profile.savePhoto(''), 'Foto quitada.') }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
        <button type="button" disabled={busy} className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => input.current.click()}><Camera size={16} aria-hidden="true" />{busy ? 'Preparando…' : profile.photo ? 'Cambiar foto' : 'Subir foto'}</button>
        {profile.photo && <button type="button" disabled={busy} className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => setAsking(true)}><Trash2 size={16} aria-hidden="true" />Quitar foto</button>}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} aria-label="Elegir foto de perfil" />
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-center text-sm sm:text-left ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
      <p className="text-center text-xs muted sm:text-left">{PHOTO_NOTE}{signedIn && PHOTO_CLOUD}</p>
      {asking && (
        <Modal title="¿Quitar tu foto?" onClose={() => setAsking(false)}
          footer={<div className="flex justify-end gap-2"><button type="button" className={plainBtn} onClick={() => setAsking(false)}>Cancelar</button><button type="button" className={dangerBtn} onClick={remove}>Quitar foto</button></div>}>
          <p className="text-sm">Se quita de tu perfil{signedIn ? ' en todos tus dispositivos' : ''}. Puedes subir otra cuando quieras.</p>
        </Modal>
      )}
    </div>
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

const pair = (k) => CLOSING_XP[k].map(([min, xp]) => `+${xp} desde ${min} %`).join(' o ')
function XpInfo({ level }) {
  const { parts } = level
  const rows = [
    ['Días', parts.days, `Hasta ${DAY_XP} por día según la parte cumplida de lo programado: crear más hábitos no da más. Con el día completo, tu racha global suma de +${STREAK_XP.at(-1)[1]} a +${STREAK_XP[0][1]}; un día limpio, +${CLEAN_XP}.`],
    ['Meses cerrados', parts.closings, `Hábitos: ${pair('habits')}. Finanzas: ${pair('finance')}.`],
    ['Metas a tiempo', parts.goals, `Los ${REWARD} puntos de cada meta, sin sumarse aparte. Hasta ${GOALS_PER_MONTH} al mes, cumplidas ${GOAL_DAYS} días o más después de crearlas.`],
    ['Insignias', parts.badges, '+250 cada una; Año de hierro, +500; las de deportes, hobbys y estudio (salvo Gym bro y Lector habitual), +50.'],
  ]
  return (
    <Drawer title="De dónde sale tu XP">
      <dl className="space-y-3">
        {rows.map(([name, n, text]) => (
          <div key={name}>
            <div className="flex justify-between gap-3 text-sm"><dt className="font-medium">{name}</dt><dd className="tabular-nums">{num(n)} XP</dd></div>
            <p className="text-xs muted">{text}</p>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs muted">Lo de hoy se puede deshacer hasta que acabe el día. Lo ganado en días terminados no se pierde al eliminar un hábito ni al borrar un año.</p>
    </Drawer>
  )
}

function StreakCard({ name, n, best, note }) {
  const t = tierOf(n)
  return (
    <li className="card flex gap-4 px-4 py-4">
      <StreakEmblem days={n} size={68} />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm muted">{name}</h3>
        <p className="text-lg font-semibold tabular-nums">{days(n)}</p>
        <p className="text-xs"><span className="font-medium">{t.name}</span>{t.next && <span className="muted"> · {t.next.days} más para {t.next.name}</span>}{best > 0 && <span className="muted"> · máxima {best}</span>}</p>
        <p className="mt-1 break-words text-xs muted">{note}</p>
      </div>
    </li>
  )
}

function HabitStreaks({ rows }) {
  return (
    <Drawer title={`Racha de cada hábito (${rows.length})`}>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 text-sm">
            <StreakEmblem days={r.days} size={32} still />
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="shrink-0 text-right text-xs tabular-nums"><span className="font-medium">{r.days}</span><span className="muted"> · {tierOf(r.days).name} · máx. {r.best}</span></span>
          </li>
        ))}
      </ul>
    </Drawer>
  )
}

function Badge({ b }) {
  return (
    <li className="card flex gap-4 px-4 py-4">
      <BadgeMedal id={b.id} won={!!b.on} />
      <div className="min-w-0 flex-1 space-y-1">
        <h4 className="text-sm font-medium">{b.name}</h4>
        <p className="text-xs muted">{b.how}</p>
        {b.on ? <p className="text-xs font-medium text-ok">Ganada el {fmtOnce(b.on)}</p> : (
          <>
            <div role="progressbar" aria-label={`Avance de ${b.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.pct} className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={b.pct} className="bg-accent" /></div>
            <p className="text-xs">{b.text}</p>
          </>
        )}
      </div>
    </li>
  )
}
