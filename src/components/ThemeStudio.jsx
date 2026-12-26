import { useId, useMemo, useState } from 'react'
import { Check, TriangleAlert, WandSparkles } from 'lucide-react'
import TopModal from './TopModal.jsx'
import { fieldCls } from './finance/Modal.jsx'
import { Drawing } from './finance/Pyramid.jsx'
import DipasOrb from './dipas/DipasOrb.jsx'
import { plainBtn, primaryBtn } from './cloud/status.js'
import { changeLook } from '../lib/look.js'
import { MAX_NAME, saveTheme } from '../lib/ownThemes.js'
import { COLOR_KEYS, contrast, fixColors, isHex, nearAlert, toHex, tokensOf } from '../lib/palette.js'
import { editLook } from '../lib/useLook.js'
import { fmtDec, m, tr } from '../lib/i18n.js'

const LABEL = { bg: m('Fondo principal'), card: m('Tarjetas'), line: m('Borde'), text: m('Texto principal'), soft: m('Texto secundario'), accent: m('Acento principal'), accent2: m('Acento secundario') }
const HINT = { accent: m('Botones, pestaña activa y progreso'), accent2: m('Lo hecho, lo positivo y Dipas') }
const CHECK = { room: m('Fondo y tarjetas dejan leer el texto'), text: m('Texto principal'), soft: m('Texto secundario'), accent: m('Acento principal'), accent2: m('Acento secundario') }
const ERROR = { name: m('Ponle un nombre al tema.'), colors: m('Hay un color sin terminar: usa el formato #RRGGBB.'), full: m('Llegaste al máximo de temas propios.') }

// Los 7 colores de lo que se está viendo.
function seen() {
  const css = getComputedStyle(document.documentElement)
  const dark = document.documentElement.classList.contains('dark')
  const v = (name) => toHex(css.getPropertyValue(`--${name}`).trim().split(/\s+/).map(Number))
  const names = dark ? ['ink-950', 'ink-900', 'ink-700', 'frost', 'slate-400', 'accent', 'ok'] : ['slate-50', 'paper', 'slate-200', 'slate-800', 'slate-600', 'accent', 'ok']
  return Object.fromEntries(COLOR_KEYS.map((k, i) => [k, v(names[i])]))
}

const floor = (pct) => ({ pct, done: false })
const SAMPLE = { base: floor(75), goals: floor(40), growth: floor(20), heavy: [] }

// Un trozo de la app con los tonos del borrador, puestos solo en esta caja. Sin clases dark: aquí manda el borrador, no el tema de la app.
function Preview({ colors }) {
  const vars = useMemo(() => tokensOf(colors), [colors])
  const c = (name, a = 1) => `rgb(${vars[`--${name}`]} / ${a})`
  const [bg, card, text, soft] = vars['--ink-950'] ? ['ink-950', 'ink-900', 'frost', 'slate-400'] : ['slate-50', 'paper', 'slate-800', 'slate-600']
  const box = { backgroundColor: c(card), borderColor: c('line') }
  return (
    <div role="img" aria-label={tr('Vista previa del tema')} className="rounded-xl border" style={{ ...vars, backgroundColor: c(bg), color: c(text), borderColor: c('line') }}>
      <div inert className="space-y-3 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{tr('AtomDip')}</span>
          <span className="flex rounded-lg border p-0.5" style={{ borderColor: c('line') }}>
            <span className="rounded-md px-2 py-1 font-medium" style={{ backgroundColor: c('accent', 0.1), color: c('accent-text') }}>{tr('Hoy')}</span>
            <span className="px-2 py-1" style={{ color: c(soft) }}>{tr('Finanzas')}</span>
          </span>
        </div>
        <div className="space-y-2 rounded-xl border p-3" style={box}>
          <p className="flex justify-between gap-2"><span style={{ color: c(soft) }}>{tr('{done} de {length} completados', { done: 1, length: 2 })}</span><span className="font-medium">50%</span></p>
          <span className="block h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: c(vars['--ink-700'] ? 'ink-700' : 'slate-200') }}><span className="block h-full w-1/2" style={{ backgroundColor: c('accent') }} /></span>
          <p className="flex items-center gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ backgroundColor: c('ok'), color: c('on-ok') }}><Check size={12} strokeWidth={3} /></span><span className="line-through" style={{ color: c(soft) }}>{tr('Leer 10 páginas')}</span></p>
          <p className="flex items-center gap-2"><span className="h-5 w-5 shrink-0 rounded-full border-2" style={{ borderColor: c('hue-teal') }} />{tr('Caminar 20 minutos')}</p>
          <span className="inline-block rounded-lg px-3 py-1.5 font-medium" style={{ backgroundColor: c('accent'), color: c('on-accent') }}>{tr('Nuevo hábito')}</span>
        </div>
        <div className="flex items-center gap-3 rounded-xl border p-3" style={box}>
          <span className="w-24 shrink-0 [&>div]:w-24"><Drawing p={SAMPLE} onPick={() => {}} /></span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block font-medium">{tr('Pirámide de resiliencia')}</span>
            <span className="block" style={{ color: c(soft) }}>{tr('Base: fondo de emergencia')}</span>
            <span className="block" style={{ color: c('ok-text') }}>75%</span>
          </span>
          <DipasOrb state="rest" className="h-11 w-11" />
        </div>
      </div>
    </div>
  )
}

function ColorRow({ k, value, onChange }) {
  const id = useId()
  const [text, setText] = useState(null) // lo escrito a medias
  const shown = text ?? value
  const bad = !isHex(shown)
  return (
    <div className="flex items-center gap-2.5">
      <input type="color" value={value.toLowerCase()} onChange={(e) => { setText(null); onChange(e.target.value.toUpperCase()) }} aria-label={tr(LABEL[k])} className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-transparent p-0.5 dark:border-ink-600" />
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-sm">{tr(LABEL[k])}</label>
        {HINT[k] && <span className="block text-xs muted">{tr(HINT[k])}</span>}
      </span>
      <input id={id} value={shown} maxLength={7} spellCheck={false} autoComplete="off" autoCapitalize="characters" aria-invalid={bad}
        onChange={(e) => { const v = e.target.value.trim().toUpperCase(); const x = v && !v.startsWith('#') ? `#${v}`.slice(0, 7) : v; if (isHex(x)) { setText(null); onChange(x) } else setText(x) }}
        className={`${fieldCls} !w-24 shrink-0 font-mono`} />
    </div>
  )
}

// Creador de temas. theme: el que se edita, o null para uno nuevo, que empieza con los colores de lo que se ve (base).
// No se guarda nada ilegible: «Corregir contraste» cambia lo mínimo. Aun así, al pintar se vuelve a corregir (palette.js).
export default function ThemeStudio({ theme, base, onClose }) {
  const nameId = useId()
  const [first] = useState(() => theme?.colors || fixColors(base || seen()))
  const [colors, setColors] = useState(first)
  const [name, setName] = useState(theme?.name || '')
  const [error, setError] = useState('')
  const checks = contrast(colors)
  const bad = checks.filter((x) => !x.ok)
  const close = () => {
    const dirty = name !== (theme?.name || '') || COLOR_KEYS.some((k) => colors[k] !== first[k])
    if (!dirty || window.confirm(tr('¿Descartar los cambios de este tema?'))) onClose()
  }
  const save = (e) => {
    e.preventDefault()
    if (e.currentTarget.querySelector('[aria-invalid="true"][maxlength="7"]')) return setError(tr(ERROR.colors))
    if (bad.length) return setError(tr('Corrige el contraste antes de guardar.'))
    let failed = ''
    editLook((look) => {
      const r = saveTheme(look, { id: theme?.id, name, colors })
      failed = r.error || ''
      return failed ? look : changeLook({ ...look, themes: r.themes }, { themeId: r.id })
    })
    if (failed) return setError(tr(ERROR[failed]))
    onClose()
  }
  return (
    <TopModal title={theme ? tr('Editar tema') : tr('Crear tema')} onClose={close} onSubmit={save}
      footer={(
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={plainBtn} onClick={close}>{tr('Cancelar')}</button>
            <button type="submit" className={primaryBtn}>{tr('Guardar y aplicar')}</button>
          </div>
        </div>
      )}>
      <div className="space-y-1.5">
        <label htmlFor={nameId} className="text-xs muted">{tr('Nombre del tema')}</label>
        <input id={nameId} value={name} maxLength={MAX_NAME} onChange={(e) => { setName(e.target.value); setError('') }} placeholder={tr('Ej. Tarde de lectura')} className={fieldCls} />
      </div>
      <Preview colors={colors} />
      <div className="space-y-3">{COLOR_KEYS.map((k) => <ColorRow key={k} k={k} value={colors[k]} onChange={(v) => { setColors((c) => ({ ...c, [k]: v })); setError('') }} />)}</div>
      <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-ink-700">
        <p role="status" className={`flex items-center gap-1.5 text-sm font-medium ${bad.length ? 'text-warn' : 'text-ok'}`}>{bad.length ? <TriangleAlert size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{bad.length ? tr('Falta contraste: así no se leería bien') : tr('Contraste suficiente (WCAG AA)')}</p>
        <ul className="space-y-1 text-xs">
          {checks.map((x) => (
            <li key={x.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">{tr(CHECK[x.id])}</span>
              <span className={`shrink-0 tabular-nums ${x.ok ? 'muted' : 'font-medium text-warn'}`}>{tr('{ratio}:1 · mínimo {min}:1', { ratio: fmtDec(Math.floor(x.ratio * 10) / 10), min: fmtDec(x.min) })}</span>
            </li>
          ))}
        </ul>
        {bad.length > 0 && <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => { setColors(fixColors(colors)); setError('') }}><WandSparkles size={16} aria-hidden="true" />{tr('Corregir contraste')}</button>}
        {nearAlert(colors) && <p className="text-xs text-warn">{tr('El acento secundario se parece al rojo de las alertas: lo hecho y lo positivo podrían confundirse con un error.')}</p>}
        <p className="text-xs muted">{tr('El resto de los tonos (textos de color, avisos, hábitos) se calcula solo para que se lea.')}</p>
      </div>
    </TopModal>
  )
}
