import { useId, useState } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { MODELS } from '../../lib/dipas/client.js'
import { fieldCls, selectCls } from '../finance/Modal.jsx'

// Ajustes de Dipas: clave API (solo en este navegador), modelo y aviso de privacidad/costos.
// La clave guardada nunca se vuelve a mostrar completa (solo "sk-ant-…a1b2").
export default function DipasSettings({ dipas, onDone }) {
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState(null) // { tone, text }
  const keyId = useId()
  const modelId = useId()

  const save = (e) => {
    e.preventDefault()
    const r = dipas.saveKey(value)
    if (!r.ok) return setMsg({ tone: 'error', text: r.error })
    setValue('')
    setShow(false)
    setMsg({ tone: r.warning ? 'warn' : 'ok', text: r.warning || 'Clave guardada en este navegador.' })
    if (!r.warning) onDone?.()
  }

  const remove = () => {
    dipas.clearKey()
    setMsg({ tone: 'ok', text: 'Clave borrada de este navegador.' })
  }

  const tone = { error: 'text-rose-500', warn: 'text-amber-600 dark:text-amber-400', ok: 'text-emerald-600 dark:text-emerald-400' }

  return (
    <div className="space-y-5 text-sm">
      {!dipas.hasKey && (
        <div className="space-y-2 rounded-xl border border-stone-200 p-3.5 dark:border-ink-700">
          <p className="flex items-center gap-2 font-medium"><KeyRound size={16} className="text-emerald-500" />Dipas necesita tu clave de API de Anthropic</p>
          <ol className="list-decimal space-y-1 pl-5 muted">
            <li>Entra en <a className="text-emerald-600 underline-offset-2 hover:underline dark:text-emerald-400" href="https://console.anthropic.com/" target="_blank" rel="noopener noreferrer">console.anthropic.com</a> y crea una cuenta.</li>
            <li>En <em>Billing</em> añade saldo: cada mensaje a Dipas cuesta unos centavos que se cobran en esa cuenta.</li>
            <li>En <em>API Keys</em> crea una clave nueva y cópiala en el campo de abajo.</li>
          </ol>
        </div>
      )}

      <form onSubmit={save} className="space-y-2">
        <label htmlFor={keyId} className="block text-xs muted">Clave API</label>
        {dipas.hasKey && <p className="text-xs">Guardada: <span className="font-mono">{dipas.keyHint}</span></p>}
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input id={keyId} type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} autoCapitalize="off" autoCorrect="off"
              className={`${fieldCls} pr-10 font-mono`} placeholder={dipas.hasKey ? 'Pega una clave nueva para reemplazarla' : 'sk-ant-…'} value={value}
              onChange={(e) => { setValue(e.target.value); setMsg(null) }} />
            <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center muted hover:text-stone-900 dark:hover:text-stone-100"
              onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar clave' : 'Mostrar clave'} aria-pressed={show}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <button type="submit" disabled={!value.trim()} className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400 disabled:opacity-40">Guardar</button>
        </div>
        {msg && <p className={`text-xs ${tone[msg.tone]}`} role={msg.tone === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
        {dipas.hasKey && <button type="button" onClick={remove} className="text-xs text-rose-600 hover:underline dark:text-rose-400">Borrar clave de este navegador</button>}
      </form>

      <div className="space-y-1.5">
        <label htmlFor={modelId} className="block text-xs muted">Modelo</label>
        <select id={modelId} className={selectCls} value={dipas.model} onChange={(e) => dipas.setModel(e.target.value)}>
          {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.note}</option>)}
        </select>
      </div>

      <div className="space-y-1.5 border-t border-stone-200 pt-4 text-xs muted dark:border-ink-700">
        <p><strong className="font-medium text-stone-700 dark:text-stone-300">Privacidad.</strong> Tu clave se guarda solo en este navegador y se envía únicamente a la API de Anthropic. Al usar Dipas se envían a Anthropic tus mensajes y los datos de hábitos y finanzas que Dipas necesite consultar.</p>
        <p>La clave no se incluye en <em>Exportar respaldo</em>. Cualquiera con acceso a este navegador podría usarla: no la guardes en equipos compartidos.</p>
        <p><strong className="font-medium text-stone-700 dark:text-stone-300">Costos.</strong> Cada mensaje consume créditos de tu cuenta de Anthropic (Haiku es más barato que Sonnet).</p>
      </div>
    </div>
  )
}
