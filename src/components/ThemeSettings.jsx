import { useId, useState } from 'react'
import { Check, Copy, Pencil, Plus } from 'lucide-react'
import HoldToDeleteButton from './HoldToDeleteButton.jsx'
import { colorsOf, family, paletteOf, removeTheme, THEMES } from '../lib/look.js'
import { MAX_NAME, MAX_THEMES, ownTheme, ownThemes, saveTheme } from '../lib/ownThemes.js'
import { PALETTES, swatch } from '../lib/palette.js'
import { editLook, setLook, useLook } from '../lib/useLook.js'
import { Segmented } from './finance/Modal.jsx'
import { plainBtn } from './cloud/status.js'
import { quoted, tr } from '../lib/i18n.js'

// Colores propios de cada tema (no los del tema activo), en la base elegida: fondo, tarjeta con texto, y acento,
// éxito y alerta.
function Preview({ c }) {
  return (
    <span aria-hidden="true" className="flex h-14 items-end justify-between rounded-lg p-2 ring-1 ring-inset ring-slate-900/10 dark:ring-frost/10" style={{ backgroundColor: c.bg }}>
      <span className="rounded px-1.5 py-0.5 text-xs font-medium" style={{ backgroundColor: c.card, color: c.text }}>Aa</span>
      <span className="flex gap-1">{[c.accent, c.ok, c.danger].map((x) => <span key={x} className="h-4 w-4 rounded-full" style={{ backgroundColor: x }} />)}</span>
    </span>
  )
}

function Choice({ title, ...rest }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs muted" aria-hidden="true">{title}</p>
      <Segmented label={title} {...rest} />
    </div>
  )
}

// Radio nativo: las flechas del teclado cambian de tema. Los tres grupos comparten `group`: solo hay uno elegido.
function Card({ group, id, name, c, on }) {
  return (
    <label className={`relative block min-w-0 cursor-pointer rounded-xl border p-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-slate-800 dark:has-[:focus-visible]:ring-frost ${on ? 'border-accent bg-accent/10' : 'border-slate-200 hover:border-slate-400 dark:border-ink-700 dark:hover:border-ink-600'}`}>
      <input type="radio" name={group} value={id} checked={on} onChange={() => setLook({ themeId: id })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      <Preview c={c} />
      <span className={`flex items-center justify-between gap-1 px-1 pt-1.5 text-xs ${on ? 'font-medium' : ''}`}><span className="min-w-0 break-words">{name}</span>{on && <Check size={14} className="shrink-0 text-accent" aria-hidden="true" />}</span>
    </label>
  )
}

function Group({ title, children }) {
  const id = useId()
  return (
    <>
      <p id={id} className="text-xs muted">{title}</p>
      <div role="radiogroup" aria-labelledby={id} className="!mt-1.5 grid grid-cols-2 gap-2">{children}</div>
    </>
  )
}

// El creador se descarga al abrirlo (main.jsx lo deja guardado para usarlo sin conexión).
const loadStudio = () => import('./ThemeStudio.jsx')

// Ajustes › Apariencia. Se aplica al elegir, sin guardar.
export default function ThemeSettings() {
  const look = useLook()
  const group = useId()
  const [studio, setStudio] = useState(null) // { View, theme? }
  const [error, setError] = useState('')
  const mine = ownThemes(look)
  const own = ownTheme(look, look.themeId)
  const full = mine.length >= MAX_THEMES
  const open = async (theme) => {
    setError('')
    try { const { default: View } = await loadStudio(); setStudio({ View, theme }) } catch { setError(tr('No se pudo abrir el creador. Revisa tu conexión y recarga la página.')) }
  }
  const copy = (t) => editLook((l) => {
    const { themes } = saveTheme(l, { name: tr('{name} (copia)', { name: [...t.name].slice(0, MAX_NAME - 8).join('') }), colors: t.colors })
    return themes ? { ...l, themes } : l
  })
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Apariencia')}</h3>
      {own ? <p className="text-xs muted">{tr('Tu tema decide si se ve claro u oscuro, según su fondo.')}</p>
        : <Choice title={tr('Modo')} options={[['dark', tr('Oscuro')], ['light', tr('Claro')]]} value={look.baseMode} onChange={(baseMode) => setLook({ baseMode })} />}
      <Choice title={tr('Estilo')} options={[['on', tr('Neón')], ['off', tr('Sin neón')]]} value={look.neonMode} onChange={(neonMode) => setLook({ neonMode })} />
      <Group title={tr('Tema')}>
        {family(look.neonMode).map((k) => <Card key={k} group={group} id={k} name={THEMES[k].name} c={colorsOf({ themeId: k, baseMode: look.baseMode })} on={look.themeId === k} />)}
      </Group>
      <p className="text-xs muted">{look.neonMode === 'on' ? tr('Colores vivos con resplandor. Al cambiar de estilo se pasa al tema equivalente.') : tr('Colores mates, sin resplandor. Al cambiar de estilo se pasa al tema equivalente.')}</p>
      <Group title={tr('Más paletas')}>
        {Object.entries(PALETTES).map(([k, p]) => <Card key={k} group={group} id={k} name={tr(p.name)} c={swatch(p[look.baseMode])} on={look.themeId === k} />)}
      </Group>
      {mine.length > 0 && (
        <Group title={tr('Tus temas')}>
          {mine.map((t) => (
            <div key={t.id} data-theme-row className="min-w-0">
              <Card group={group} id={t.id} name={t.name} c={swatch(t.colors)} on={look.themeId === t.id} />
              <div className="flex justify-end">
                <button type="button" className="icon-btn" onClick={() => open(t)} aria-label={tr('Editar o renombrar {name}', { name: quoted(t.name) })} title={tr('Editar o renombrar')}><Pencil size={15} /></button>
                <button type="button" className="icon-btn disabled:opacity-40" disabled={full} onClick={() => copy(t)} aria-label={tr('Duplicar {name}', { name: quoted(t.name) })} title={tr('Duplicar')}><Copy size={15} /></button>
                <HoldToDeleteButton className="icon-btn hover:!text-danger" exitTarget="[data-theme-row]" onConfirm={() => editLook((l) => removeTheme(l, t.id))} label={tr('Eliminar {name}', { name: quoted(t.name) })} confirmText={tr('¿Eliminar el tema {name}? También se quita de tus otros dispositivos.', { name: quoted(t.name) })} />
              </div>
            </div>
          ))}
        </Group>
      )}
      <button type="button" disabled={full} className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => open(null)}><Plus size={16} aria-hidden="true" />{tr('Crear tema')}</button>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="text-xs muted">{full ? tr('Llegaste a {n} temas propios. Elimina uno para crear otro.', { n: MAX_THEMES }) : tr('Empieza con los colores que estás viendo. Con sesión, tus temas viajan a tus otros dispositivos; nadie más los ve.')}</p>
      {studio && <studio.View theme={studio.theme} base={paletteOf(look)} onClose={() => setStudio(null)} />}
    </section>
  )
}
