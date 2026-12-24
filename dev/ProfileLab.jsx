import { useEffect, useMemo, useRef, useState } from 'react'
import { FlaskConical, RotateCcw } from 'lucide-react'
import ProfileFrame from '../src/components/ProfileFrame.jsx'
import { Badges, Frames, LevelInfo, Streaks, XpInfo } from '../src/components/ProfileParts.jsx'
import { BadgeBar, StreakChip } from '../src/components/Showcase.jsx'
import Hero from '../src/components/social/Hero.jsx'
import { plainBtn, primaryBtn } from '../src/components/cloud/status.js'
import { BADGE_IDS, BADGES, CATEGORIES } from '../src/lib/badges.js'
import { toKey } from '../src/lib/dates.js'
import { MAX_LEVEL, TIERS } from '../src/lib/level.js'
import { shiftDay } from '../src/lib/periods.js'
import { clamp, MAX_STREAK, PRESETS, sampleBadges, sampleLevel, STREAKS, streaksAt, xpAt } from './sample.js'

const NOTE = 'Valor de ejemplo.'

// app: el contenedor de la app real, que queda debajo sin foco ni clics mientras esto está abierto.
export default function ProfileLab({ app }) {
  const [open, setOpen] = useState(false)
  const opener = useRef(null)
  const restore = () => { setOpen(false); requestAnimationFrame(() => opener.current?.focus()) }
  return open ? <Lab app={app} onRestore={restore} /> : (
    <button ref={opener} type="button" className="lab-open" onClick={() => setOpen(true)} title="Solo en desarrollo"><FlaskConical size={16} aria-hidden="true" />Modo prueba</button>
  )
}

// Todo el estado vive aquí: al restaurar se desmonta y se pierde.
function Lab({ app, onRestore }) {
  const [look, setLook] = useState(PRESETS[1]) // { xp, streaks, badges }
  const { xp, streaks, badges } = look
  const set = (x) => setLook((l) => ({ ...l, id: 0, ...x }))
  const level = useMemo(() => sampleLevel(xp, badges), [xp, badges])
  const list = useMemo(() => sampleBadges(badges, shiftDay(toKey(new Date()), -1)), [badges])
  const box = useRef(null)
  const preview = useRef(null)
  // En pantallas estrechas la vista queda bajo los controles: va a ella o vuelve arriba.
  const jump = () => { const y = preview.current.offsetTop - box.current.firstChild.offsetHeight - 12; box.current.scrollTop = box.current.scrollTop < y - 8 ? y : 0 }
  const close = useRef(onRestore)
  close.current = onRestore

  useEffect(() => {
    const before = document.body.style.overflow
    app.inert = true
    document.body.style.overflow = 'hidden'
    box.current.focus()
    const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current() } }
    window.addEventListener('keydown', onKey, true)
    return () => { app.inert = false; document.body.style.overflow = before; window.removeEventListener('keydown', onKey, true) }
  }, [app])

  return (
    <div ref={box} data-overlay role="dialog" aria-modal="true" aria-labelledby="lab-title" tabIndex={-1} className="lab">
      <header className="lab-bar">
        <div className="min-w-0">
          <h1 id="lab-title" className="lab-title"><FlaskConical size={16} aria-hidden="true" />Modo prueba activo</h1>
          <p className="text-xs muted">Nada de esto es tuyo ni se guarda. Solo existe en desarrollo.</p>
        </div>
        <button type="button" className={`${plainBtn} lab-jump`} onClick={jump} aria-label="Ir a la vista previa o volver a los controles">Vista</button>
        <button type="button" className={`${primaryBtn} lab-restore`} onClick={onRestore}><RotateCcw size={16} aria-hidden="true" />Restaurar estado real</button>
      </header>

      <div className="lab-body fade-up">
        <div className="lab-panel">
          <Group title="Presets">
            {PRESETS.map((p) => <Chip key={p.id} on={look.id === p.id} onClick={() => setLook(p)}>Nivel {p.id}</Chip>)}
          </Group>

          <fieldset className="card lab-group">
            <legend>Nivel y XP</legend>
            <Slider label="Nivel" value={level.level} min={1} max={100} top={MAX_LEVEL} onChange={(n) => set({ xp: xpAt(n, level.pct) })} />
            <Slider label="Avance (%)" value={level.pct} max={99} onChange={(n) => set({ xp: xpAt(level.level, n) })} />
            <div className="lab-row"><span>XP total</span><Num label="XP total" value={xp} max={xpAt(MAX_LEVEL, 99)} onChange={(n) => set({ xp: n })} /></div>
          </fieldset>

          <fieldset className="card lab-group">
            <legend>Rachas (días)</legend>
            {STREAKS.map(([id, name]) => <Slider key={id} label={name} value={streaks[id]} max={200} top={MAX_STREAK} onChange={(n) => set({ streaks: { ...streaks, [id]: n } })} />)}
            <p className="text-xs muted">Las cuatro a la vez:</p>
            <div className="lab-chips">{[0, ...TIERS.map((t) => t.min)].map((n) => <Chip key={n} on={STREAKS.every(([id]) => streaks[id] === n)} onClick={() => set({ streaks: streaksAt(n) })}>{n}</Chip>)}</div>
          </fieldset>

          <fieldset className="card lab-group">
            <legend>Insignias ({badges.length} de {BADGES.length})</legend>
            <div className="lab-chips">
              <button type="button" className={plainBtn} onClick={() => set({ badges: BADGE_IDS })}>Todas</button>
              <button type="button" className={plainBtn} onClick={() => set({ badges: [] })}>Ninguna</button>
            </div>
            {CATEGORIES.map(([cat, title]) => (
              <div key={cat} role="group" aria-label={title}>
                <p className="lab-sub text-xs muted">{title}</p>
                <div className="lab-chips">
                  {BADGES.filter((b) => b.cat === cat).map((b) => <Chip key={b.id} on={badges.includes(b.id)} onClick={() => set({ badges: badges.includes(b.id) ? badges.filter((x) => x !== b.id) : [...badges, b.id] })}>{b.name}</Chip>)}
                </div>
              </div>
            ))}
          </fieldset>
        </div>

        <section ref={preview} aria-label="Vista previa" className="min-w-0 space-y-6">
          <Hero level={level.level}>
            <div className="space-y-3">
              <p className="text-xl font-semibold">Perfil de ejemplo</p>
              <div className="lab-near"><StreakChip days={streaks.global} /><BadgeBar ids={badges} /></div>
              <LevelInfo level={level} small />
              <p className="lab-mini text-xs muted"><ProfileFrame level={level.level} size={34} /><ProfileFrame level={level.level} size={44} />Así se ve en la cabecera de la app y en la lista de socios.</p>
            </div>
          </Hero>
          <XpInfo level={level} />
          <Streaks cards={STREAKS.map(([id, name]) => ({ kind: id, name, n: streaks[id], best: streaks[id], note: NOTE }))} rows={[]} />
          <Badges badges={list} />
          <Frames level={level} />
        </section>
      </div>
    </div>
  )
}

const Group = ({ title, children }) => <fieldset className="card lab-group"><legend>{title}</legend><div className="lab-chips">{children}</div></fieldset>
const Chip = ({ on, onClick, children }) => <button type="button" aria-pressed={on} className="lab-chip" onClick={onClick}>{children}</button>

// El deslizador llega hasta max; el número, hasta top.
function Slider({ label, value, min = 0, max, top = max, onChange }) {
  return (
    <div className="lab-row">
      <span>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} value={Math.min(value, max)} onChange={(e) => onChange(Number(e.target.value))} />
      <Num label={`${label}, número`} value={value} min={min} max={top} onChange={onChange} />
    </div>
  )
}

// Mientras se escribe manda el texto (puede quedar vacío); al salir vuelve a mostrarse el valor aplicado.
function Num({ label, value, min = 0, max, onChange }) {
  const [text, setText] = useState(null)
  return (
    <input type="number" inputMode="numeric" aria-label={label} min={min} max={max} value={text ?? value} onBlur={() => setText(null)}
      onChange={(e) => { setText(e.target.value); if (e.target.value !== '') onChange(clamp(Number(e.target.value), min, max)) }} />
  )
}
