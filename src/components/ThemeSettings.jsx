import { useId } from 'react'
import { Check } from 'lucide-react'
import { THEMES } from '../lib/look.js'
import { setLook, useLook } from '../lib/useLook.js'
import { Switch } from './finance/Modal.jsx'

// Colores propios de cada tema (no los del tema activo): fondo, tarjeta con texto, y acento, éxito y alerta.
function Preview({ t }) {
  return (
    <span aria-hidden="true" className="flex h-14 items-end justify-between rounded-lg p-2" style={{ backgroundColor: t.bg }}>
      <span className="rounded px-1.5 py-0.5 text-xs font-medium" style={{ backgroundColor: t.card, color: t.text }}>Aa</span>
      <span className="flex gap-1">{[t.accent, t.ok, t.danger].map((c) => <span key={c} className="h-4 w-4 rounded-full" style={{ backgroundColor: c }} />)}</span>
    </span>
  )
}

// Ajustes › Temas y Apariencia. Se aplica al elegir, sin guardar.
export default function ThemeSettings() {
  const look = useLook()
  const id = useId()
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 id={id} className="text-sm font-medium">Temas y Apariencia</h3>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2">
        {Object.entries(THEMES).map(([k, t]) => {
          const on = look.theme === k
          return (
            <label key={k} className={`relative cursor-pointer rounded-xl border p-1.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-slate-800 dark:has-[:focus-visible]:ring-frost ${on ? 'border-accent bg-accent/10' : 'border-slate-200 hover:border-slate-400 dark:border-ink-700 dark:hover:border-ink-600'}`}>
              {/* radio nativo: las flechas del teclado cambian de tema */}
              <input type="radio" name={id} value={k} checked={on} onChange={() => setLook({ theme: k })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              <Preview t={t} />
              <span className={`flex items-center justify-between gap-1 px-1 pt-1.5 text-xs ${on ? 'font-medium' : ''}`}>{t.name}{on && <Check size={14} className="shrink-0 text-accent" aria-hidden="true" />}</span>
            </label>
          )
        })}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm" aria-hidden="true">Efecto neón (glow)</span>
        <Switch label="Efecto neón (glow)" checked={look.neon} onChange={(neon) => setLook({ neon })} />
      </div>
      <p className="text-xs muted">Los fondos y el resplandor son del modo oscuro; en claro, cada tema cambia los acentos, en tonos más oscuros para que se lean.</p>
    </section>
  )
}
