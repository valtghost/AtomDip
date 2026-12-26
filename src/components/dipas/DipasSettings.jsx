import { useEffect, useId, useState } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { PROVIDER_IDS, PROVIDERS, proxyModel, WEB_NOTE } from '../../lib/dipas/providers/config.js'
import { fieldCls, Switch } from '../finance/Modal.jsx'
import { formatMoney, centsToInput, parseAmount } from '../../lib/finance.js'
import { DEFAULT_LIMIT, isLimit } from '../../lib/dipas/history.js'
import Select from '../Select.jsx'
import { tr, langOf } from '../../lib/i18n.js'
import { trx } from '../trx.js'

const CUSTOM = '__custom__'
const link = 'text-accent underline-offset-2 hover:underline'
const strong = 'font-medium text-slate-700 dark:text-slate-300'

// Cómo conseguir la clave (corto). Nunca se pide pegarla en el chat.
function KeySteps({ p }) {
  const a = <a className={link} href={p.keyUrl} target="_blank" rel="noopener noreferrer">{p.keyUrlText}</a>
  if (p.id === 'gemini') return (
    <ol className="list-decimal space-y-1 pl-5 muted">
      <li>{trx('Entra en {a} con tu cuenta de Google.', { a })}</li>
      <li>{trx('Pulsa <1>Create API key</1> y cópiala (empieza por «AQ.»; las clásicas, por «AIza»).', { 1: (c) => <em>{c}</em> })}</li>
      <li>{trx('Pégala abajo y pulsa <1>Guardar</1>.', { 1: (c) => <em>{c}</em> })}</li>
    </ol>
  )
  if (p.id === 'groq') return (
    <ol className="list-decimal space-y-1 pl-5 muted">
      <li>{trx('Crea una cuenta gratis en {a}.', { a })}</li>
      <li>{trx('Pulsa <1>Create API Key</1> y cópiala (empieza por «gsk_»).', { 1: (c) => <em>{c}</em> })}</li>
      <li>{trx('Pégala abajo y pulsa <1>Guardar</1>.', { 1: (c) => <em>{c}</em> })}</li>
    </ol>
  )
  return (
    <ol className="list-decimal space-y-1 pl-5 muted">
      <li>{trx('Crea una cuenta en {a} y añade saldo en <1>Billing</1> (es de pago: cada mensaje cuesta unos centavos).', { a, 1: (c) => <em>{c}</em> })}</li>
      <li>{trx('En <1>API Keys</1> crea una clave y cópiala.', { 1: (c) => <em>{c}</em> })}</li>
      <li>{trx('Pégala abajo y pulsa <1>Guardar</1>.', { 1: (c) => <em>{c}</em> })}</li>
    </ol>
  )
}

function Privacy({ id, viaProxy, synced }) {
  if (id === 'local') return <p>{langOf() !== 'es' && <><strong className={strong}>{tr('Solo en español.')}</strong> {tr('El modo Local no entiende otros idiomas: escríbele en español y te responderá en español. Para usar Dipas en el idioma elegido, elige un proveedor de IA.')}{' '}</>}<strong className={strong}>{tr('Privacidad.')}</strong> {synced ? tr('El modo Local interpreta todo en este navegador, también sin conexión. Como iniciaste sesión, la conversación se copia en tu cuenta.') : tr('El modo Local no envía nada a ninguna parte: todo se interpreta en este navegador, también sin conexión.')}</p>
  if (id === 'gemini') return (
    <>
      {viaProxy && <p>{trx('<1>Gemini compartido.</1> Las peticiones pasan por el servidor del autor de AtomDip (Cloudflare), que añade la clave y las reenvía a Google. No guarda ni registra tus mensajes.', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>}
      <p>{trx('<1>Privacidad.</1> Se envían a Google tus mensajes (los últimos ~20 como contexto), a veces el nombre que pusiste en tu Perfil, el resumen de tu mes (notas de Hábitos y Finanzas, racha, hábitos más flojos con su nombre y lo registrado en los que quieres dejar o moderar, un dato sensible), tus metas activas, tus últimas entradas del diario (hasta 5, de 7 días; las notas nunca) y los datos de hábitos y finanzas que Dipas consulte para responder.', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>
      <p>{trx('<1>Voz y fotos.</1> Si dictas o adjuntas la foto de un horario, ese archivo también va a Google, solo y sin tu historial. AtomDip no lo guarda: queda el texto, o lo que confirmes. Son datos personales (tu voz, o tu nombre y código en la foto).', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>
      <p>{trx('En la <1>capa gratuita</1>, según los términos de la API de Gemini, Google puede usar lo que envías y las respuestas para mejorar sus productos, y revisores humanos pueden leerlo; Google pide no enviar información sensible, confidencial o personal. Con facturación activada (de pago), Google no lo usa para mejorar sus productos.', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>
    </>
  )
  if (id === 'groq') return <p>{trx('<1>Privacidad.</1> Se envían a Groq tus mensajes (los últimos ~20 como contexto), a veces el nombre que pusiste en tu Perfil, el resumen de tu mes (notas de Hábitos y Finanzas, racha, hábitos más flojos con su nombre y lo registrado en los que quieres dejar o moderar, un dato sensible), tus metas activas, tus últimas entradas del diario (hasta 5, de 7 días; las notas nunca) y los datos de hábitos y finanzas que Dipas consulte. Según su documentación, por defecto Groq no conserva los datos de las peticiones, salvo registros temporales (hasta 30 días) para resolver problemas o investigar abusos.', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>
  return <p>{trx('<1>Privacidad.</1> Se envían a Anthropic tus mensajes (los últimos ~20 como contexto), a veces el nombre que pusiste en tu Perfil, el resumen de tu mes (notas de Hábitos y Finanzas, racha, hábitos más flojos con su nombre y lo registrado en los que quieres dejar o moderar, un dato sensible), tus metas activas, tus últimas entradas del diario (hasta 5, de 7 días; las notas nunca) y los datos de hábitos y finanzas que Dipas consulte. Cada mensaje consume saldo de tu cuenta de Anthropic.', { 1: (c) => <strong className={strong}>{c}</strong> })}</p>
}

function KeyForm({ dipas, p, onSaved }) {
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [msg, setMsg] = useState(null)
  const keyId = useId()
  const has = dipas.hasKeyFor(p.id)
  useEffect(() => { setValue(''); setShow(false); setMsg(null) }, [p.id])

  const save = (e) => {
    e.preventDefault()
    const r = dipas.saveKey(p.id, value)
    if (!r.ok) return setMsg({ tone: 'error', text: r.error })
    setValue('')
    setShow(false)
    setMsg({ tone: r.warning ? 'warn' : 'ok', text: r.warning || tr('Clave guardada en este navegador.') })
    if (!r.warning) onSaved?.()
  }
  const tone = { error: 'text-danger', warn: 'text-warn', ok: 'text-ok' }

  return (
    <form onSubmit={save} className="space-y-2">
      <label htmlFor={keyId} className="block text-xs muted">{tr('Clave de {label}', { label: p.label })}</label>
      {has && <p className="text-xs">{tr('Guardada:')}{' '}<span className="font-mono">{dipas.keyHints[p.id]}</span></p>}
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input id={keyId} type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} autoCapitalize="off" autoCorrect="off"
            className={`${fieldCls} pr-10 font-mono`} placeholder={has ? tr('Pega una clave nueva para reemplazarla') : p.keyPlaceholder} value={value}
            onChange={(e) => { setValue(e.target.value); setMsg(null) }} />
          <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center muted hover:text-slate-900 dark:hover:text-frost"
            onClick={() => setShow((s) => !s)} aria-label={show ? tr('Ocultar clave') : tr('Mostrar clave')} aria-pressed={show}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <button type="submit" disabled={!value.trim()} className="shrink-0 rounded-lg btn-primary px-3 py-2 text-sm font-medium disabled:opacity-40">{tr('Guardar')}</button>
      </div>
      {msg && <p className={`text-xs ${tone[msg.tone]}`} role={msg.tone === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      {has && <button type="button" onClick={() => { dipas.clearKey(p.id); setMsg({ tone: 'ok', text: tr('Clave borrada de este navegador.') }) }} className="text-xs text-danger hover:underline">{tr('Borrar clave de este navegador')}</button>}
    </form>
  )
}

function ModelPicker({ dipas, p }) {
  const id = useId()
  const current = dipas.viaProxy ? proxyModel(dipas.models[p.id]) : dipas.models[p.id]
  const inList = p.models.some((m) => m.id === current)
  const [customOn, setCustom] = useState(!inList)
  const custom = customOn && !dipas.viaProxy
  const [draft, setDraft] = useState(inList ? '' : current)
  const [err, setErr] = useState('')
  useEffect(() => { const listed = p.models.some((m) => m.id === dipas.models[p.id]); setCustom(!listed); setDraft(listed ? '' : dipas.models[p.id]); setErr('') }, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const onSelect = (v) => {
    setErr('')
    if (v === CUSTOM) { setCustom(true); setDraft(inList ? '' : current); return }
    setCustom(false)
    dipas.setModel(p.id, v)
  }
  const saveCustom = (e) => {
    e.preventDefault()
    const r = dipas.setModel(p.id, draft)
    setErr(r.ok ? '' : r.error)
  }
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs muted">{tr('Modelo')}</label>
      <Select id={id} label={tr('Modelo')} value={custom ? CUSTOM : current} onChange={onSelect} options={[...p.models.map((m) => [m.id, `${m.label} · ${m.note}`]), ...(dipas.viaProxy ? [] : [[CUSTOM, tr('Otro (escribir el nombre)…')]])]} />
      {custom && (
        <form onSubmit={saveCustom} className="flex gap-2">
          <input aria-label={tr('Nombre del modelo personalizado')} className={`${fieldCls} font-mono`} spellCheck={false} autoCapitalize="off" placeholder={p.models[0].id}
            value={draft} onChange={(e) => { setDraft(e.target.value); setErr('') }} />
          <button type="submit" disabled={!draft.trim()} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 disabled:opacity-40 dark:border-ink-600 dark:hover:bg-ink-700">{tr('Usar')}</button>
        </form>
      )}
      {custom && !err && !inList && current && <p className="text-xs muted">{tr('En uso:')}{' '}<span className="font-mono">{current}</span></p>}
      {err && <p className="text-xs text-danger" role="alert">{err}</p>}
    </div>
  )
}

// Desde qué monto pide confirmar. Vale para lo que mueve un mismo mensaje, sumado. Lo que borra algo lo pide siempre.
function ConfirmLimit({ dipas }) {
  const id = useId()
  const all = dipas.limit === 0
  const [text, setText] = useState(centsToInput(dipas.limit || DEFAULT_LIMIT))
  const [err, setErr] = useState('')
  const change = (v) => {
    setText(v)
    const cents = parseAmount(v)
    const ok = cents > 0 && isLimit(cents)
    setErr(ok ? '' : tr('Escribe un monto mayor que cero.'))
    if (ok) dipas.setLimit(cents)
  }
  return (
    <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
      <legend className="px-1 font-medium">{tr('Cuándo pide confirmar')}</legend>
      <div className="flex min-h-9 items-center justify-between gap-3"><span>{tr('Confirmar todo')}</span><Switch checked={all} label={tr('Confirmar todo')} onChange={(on) => { setErr(''); if (!on) setText(centsToInput(DEFAULT_LIMIT)); dipas.setLimit(on ? 0 : DEFAULT_LIMIT) }} /></div>
      {!all && (
        <div className="space-y-1">
          <label htmlFor={id} className="block text-xs muted">{tr('Pedir confirmación desde ({currency})', { currency: dipas.finance.currency })}</label>
          <input id={id} className={`${fieldCls} tabular-nums`} inputMode="decimal" value={text} onChange={(e) => change(e.target.value)} />
          {err && <p className="text-xs text-danger" role="alert">{err}</p>}
        </div>
      )}
      <p className="text-xs muted">{all ? tr('Dipas no hará nada sin tu confirmación.') : tr('Por debajo de {amount} por mensaje, Dipas lo hace directo y te deja deshacerlo ese día. Siempre pide confirmar si borra algo, si hay dudas o si hay una foto, voz, web o texto pegado de por medio.', { amount: formatMoney(dipas.limit, dipas.finance.currency) })}</p>
    </fieldset>
  )
}

// Ajustes de Dipas: motor (Local / Gemini / Groq / Anthropic), modelo, clave por proveedor y avisos.
export default function DipasSettings({ dipas, synced = false, onDone }) {
  const p = PROVIDERS[dipas.provider]
  const groupId = useId()
  return (
    <div className="space-y-5 text-sm">
      <fieldset className="space-y-2">
        <legend id={groupId} className="mb-1 text-xs muted">{tr('Motor de Dipas')}</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={groupId}>
          {PROVIDER_IDS.map((id) => {
            const info = PROVIDERS[id]
            const on = dipas.provider === id
            return (
              <button key={id} type="button" role="radio" aria-checked={on} disabled={dipas.busy} onClick={() => dipas.setProvider(id)}
                className={`rounded-xl border px-3 py-2 text-left disabled:opacity-50 ${on ? 'border-accent bg-accent/10' : 'border-slate-200 hover:border-accent/50 dark:border-ink-700'}`}>
                <span className="block font-medium">{info.label}</span>
                <span className="block text-xs muted">{info.tag}{info.needsKey && dipas.hasKeyFor(id) ? tr(' · clave guardada') : ''}</span>
              </button>
            )
          })}
        </div>
        {dipas.auto
          ? <p className="text-xs muted">{tr('Selección automática: Gemini si hay clave guardada o servicio compartido; si no, Local.')}</p>
          : <button type="button" disabled={dipas.busy} onClick={() => dipas.setProvider(null)} className={`text-xs disabled:opacity-50 ${link}`}>{tr('Volver a la selección automática (Gemini si está disponible)')}</button>}
      </fieldset>

      <ConfirmLimit dipas={dipas} />

      {p.id === 'local' ? (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
          <p className="font-medium">{tr('Modo Local: respuesta inmediata, sin clave y sin conexión')}</p>
          <p className="muted">{tr('Entiende frases cortas y concretas («mañana dentista a las 10», «¿me alcanza para 400?») y te pregunta lo que falte. Para texto libre o búsqueda web, elige Gemini, Groq o Claude.')}</p>
          {onDone && <button type="button" onClick={onDone} className="mt-1 rounded-lg btn-primary px-3 py-1.5 text-sm font-medium">{tr('Ir al chat')}</button>}
        </div>
      ) : (
        <>
          {dipas.viaProxy && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
              <p className="font-medium">{tr('Gemini compartido: funciona sin clave')}</p>
              <p className="muted">{tr('Tiene un tope diario entre todos los visitantes y no busca en la web. Si guardas tu propia clave, Dipas la usa y habla directo con Google.')}</p>
              {onDone && <button type="button" onClick={onDone} className="mt-1 rounded-lg btn-primary px-3 py-1.5 text-sm font-medium">{tr('Ir al chat')}</button>}
            </div>
          )}
          {!dipas.hasKeyFor(p.id) && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-ink-700">
              <p className="flex items-center gap-2 font-medium"><KeyRound size={16} className="text-accent" />{p.id === 'anthropic' ? tr('Consigue tu clave de {label}', { label: p.label }) : tr('Consigue tu clave de {label} (gratis)', { label: p.label })}</p>
              <KeySteps p={p} />
              <p className="text-xs muted">{tr('Pega la clave solo aquí, nunca en el chat.')}</p>
            </div>
          )}
          <KeyForm dipas={dipas} p={p} onSaved={onDone} />
          <ModelPicker dipas={dipas} p={p} />
          {p.id === 'gemini' && <p className="text-xs muted">{tr('Límites gratuitos: Google los fija por proyecto y modelo (peticiones por minuto y por día); los ves en AI Studio. Si se agotan o falla la red, Dipas responde ese mensaje en modo Local y te avisa.')}</p>}
          {WEB_NOTE[p.id] && !dipas.viaProxy && <p className="text-xs muted">{trx('<1>Web.</1> {x} Se activa por mensaje con el botón del globo; solo se envía el texto de ese mensaje.', { 1: (c) => <strong className={strong}>{c}</strong>, x: WEB_NOTE[p.id] })}</p>}
          {p.id === 'groq' && <p className="text-xs muted">{tr('Límites del plan gratuito (GPT-OSS 120B, aprox.): unas 10 peticiones por minuto y 100 al día; otros modelos tienen otros límites. Una pregunta puede usar 2–3 peticiones. Si se agotan, Dipas te avisa y puedes reintentar en modo Local.')}</p>}
        </>
      )}

      <div className="space-y-1.5 border-t border-slate-200 pt-4 text-xs muted dark:border-ink-700">
        <Privacy id={p.id} viaProxy={dipas.viaProxy} synced={synced} />
        <p>{trx('Las claves se guardan solo en este navegador (una por proveedor), se envían únicamente a su proveedor y no se incluyen en <1>Exportar respaldo</1>, en tu cuenta en la nube ni en la conversación. Cualquiera con acceso a este navegador podría usarlas: no las guardes en equipos compartidos.', { 1: (c) => <em>{c}</em> })}</p>
      </div>
    </div>
  )
}
