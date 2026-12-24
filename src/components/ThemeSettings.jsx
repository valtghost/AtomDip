import { useId } from 'react'
import { Check } from 'lucide-react'
import { colorsOf, family, THEMES } from '../lib/look.js'
import { setLook, useLook } from '../lib/useLook.js'
import { Segmented } from './finance/Modal.jsx'
import { tr } from '../lib/i18n.js'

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

// Ajustes › Apariencia. Se aplica al elegir, sin guardar.
export default function ThemeSettings() {
  const look = useLook()
  const id = useId()
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Apariencia')}</h3>
      <Choice title={tr('Modo')} options={[['dark', tr('Oscuro')], ['light', tr('Claro')]]} value={look.baseMode} onChange={(baseMode) => setLook({ baseMode })} />
      <Choice title={tr('Estilo')} options={[['on', tr('Neón')], ['off', tr('Sin neón')]]} value={look.neonMode} onChange={(neonMode) => setLook({ neonMode })} />
      <p id={id} className="text-xs muted">{tr('Tema')}</p>
      <div role="radiogroup" aria-labelledby={id} className="!mt-1.5 grid grid-cols-2 gap-2">
        {family(look.neonMode).map((k) => {
          const on = look.themeId === k
          return (
            <label key={k} className={`relative cursor-pointer rounded-xl border p-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-slate-800 dark:has-[:focus-visible]:ring-frost ${on ? 'border-accent bg-accent/10' : 'border-slate-200 hover:border-slate-400 dark:border-ink-700 dark:hover:border-ink-600'}`}>
              {/* radio nativo: las flechas del teclado cambian de tema */}
              <input type="radio" name={id} value={k} checked={on} onChange={() => setLook({ themeId: k })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              <Preview c={colorsOf({ themeId: k, baseMode: look.baseMode })} />
              <span className={`flex items-center justify-between gap-1 px-1 pt-1.5 text-xs ${on ? 'font-medium' : ''}`}>{THEMES[k].name}{on && <Check size={14} className="shrink-0 text-accent" aria-hidden="true" />}</span>
            </label>
          )
        })}
      </div>
      <p className="text-xs muted">{look.neonMode === 'on' ? tr('Colores vivos con resplandor. Al cambiar de estilo se pasa al tema equivalente.') : tr('Colores mates, sin resplandor. Al cambiar de estilo se pasa al tema equivalente.')}</p>
    </section>
  )
}
