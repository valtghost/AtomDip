import { AlertCircle, Globe, Image, Info, Mic, RotateCcw } from 'lucide-react'
import { hostOf, safeUrl } from '../../lib/dipas/providers/stream.js'
import { modeOf } from '../../lib/look.js'
import { useLook } from '../../lib/useLook.js'
import { tr } from '../../lib/i18n.js'

const link = 'text-accent underline-offset-2 hover:underline'
// Indicador sutil al final del texto mientras llega por streaming.
const Cursor = () => <span aria-hidden="true" className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-dipas-text" />

// Markdown mínimo y seguro, propio: solo párrafos, **negritas** y listas ("- ", "* ", "1. ").
// Todo se renderiza como elementos de React (texto escapado); nunca dangerouslySetInnerHTML.
function inline(text, keyBase) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g)
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={`${keyBase}-${i}`} className="font-semibold">{p.slice(2, -2)}</strong> : p))
}

export function RichText({ text, cursor = false }) {
  const blocks = []
  let list = null
  const flush = () => { if (list) { blocks.push(list); list = null } }
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line)
    const ol = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line)
    if (ul || ol) {
      const type = ul ? 'ul' : 'ol'
      if (!list || list.type !== type) { flush(); list = { type, items: [], key: i } }
      list.items.push(ul ? ul[1] : ol[2])
      return
    }
    flush()
    if (line.trim()) blocks.push({ type: 'p', text: line.replace(/^#{1,6}\s+/, ''), key: i })
  })
  flush()
  if (cursor && !blocks.length) return <div><Cursor /></div>
  const lastIdx = blocks.length - 1
  return (
    <div className="space-y-2 break-words">
      {blocks.map((b, bi) => {
        const end = cursor && bi === lastIdx
        if (b.type === 'p') return <p key={b.key}>{inline(b.text, b.key)}{end && <Cursor />}</p>
        const Tag = b.type
        return (
          <Tag key={b.key} className={`space-y-1 pl-5 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'}`}>
            {b.items.map((it, j) => <li key={j}>{inline(it, `${b.key}-${j}`)}{end && j === b.items.length - 1 && <Cursor />}</li>)}
          </Tag>
        )
      })}
    </div>
  )
}

// Fuentes de una respuesta web: enlaces React (nunca HTML), solo http/https, en pestaña nueva.
function Sources({ sources }) {
  const list = (sources || []).map((s) => ({ ...s, url: safeUrl(s.url) })).filter((s) => s.url)
  if (!list.length) return null
  return (
    <div className="mt-2 border-t border-slate-200 pt-2 dark:border-ink-700">
      <p className="text-xs muted">{tr('Fuentes')}</p>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs">
        {list.map((s) => {
          const host = hostOf(s.url)
          const showHost = host && host !== s.title && !host.includes('vertexaisearch')
          return (
            <li key={s.url} className="break-words">
              <a className={link} href={s.url} target="_blank" rel="noopener noreferrer">{s.title || host}</a>
              {showHost && <span className="muted"> · {host}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// Sugerencias de búsqueda que Google exige mostrar con Grounding (HTML/CSS de Google). Se aíslan
// en un iframe con sandbox sin scripts ni mismo origen; los enlaces abren en pestaña nueva.
function SearchSuggestions({ html }) {
  const baseMode = modeOf(useLook()) // el de la app, no el del sistema
  return (
    <iframe title={tr('Sugerencias de Google Search')} sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"
      srcDoc={`<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="${baseMode}"><base target="_blank"><style>html,body{margin:0;background:transparent}</style>${html}`}
      className="mt-2 block h-12 w-full rounded-lg border-0" style={{ colorScheme: baseMode }} />
  )
}

export default function Message({ msg, onRetryLocal }) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-accent/10 px-3.5 py-2 text-sm text-slate-900 dark:text-frost">
          {msg.web && <span className="mb-0.5 flex items-center gap-1 text-xs muted"><Globe size={12} aria-hidden="true" />{tr('Búsqueda web')}</span>}
          {msg.attach && <span className="mb-0.5 flex items-center gap-1 text-xs muted">{msg.attach === 'audio' ? <><Mic size={12} aria-hidden="true" />{tr('Dictado')}</> : <><Image size={12} aria-hidden="true" />{tr('Foto · no se guarda')}</>}</span>}
          {msg.text}
          {msg.truncated && <span className="mt-1 block text-xs muted">{tr('Mensaje recortado por longitud.')}</span>}
        </div>
      </div>
    )
  }
  if (msg.role === 'notice') {
    const err = msg.tone === 'error'
    const Icon = err ? AlertCircle : Info
    return (
      <div role={err ? 'alert' : undefined} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${err ? 'border border-danger/30 bg-danger/10 text-danger' : 'muted'}`}>
        <Icon size={16} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {msg.text}
          {msg.retryOf && !msg.retryUsed && onRetryLocal && (
            <button type="button" onClick={() => onRetryLocal(msg.id)}
              className="mt-2 flex items-center gap-1.5 rounded-lg border border-danger/40 px-2.5 py-1 text-xs font-medium hover:bg-danger/10">
              <RotateCcw size={13} />{tr('Reintentar en modo local')}</button>
          )}
        </span>
      </div>
    )
  }
  return (
    <div className="max-w-[92%] text-sm leading-relaxed">
      {msg.web && <p className="mb-1 flex items-center gap-1.5 text-xs muted"><Globe size={12} aria-hidden="true" />{tr('Desde la web · contenido externo, no verificado por Dipas')}</p>}
      <RichText text={msg.text} cursor={!!msg.streaming} />
      {msg.interrupted && <p className="mt-1 text-xs muted">{tr('Respuesta interrumpida.')}</p>}
      {msg.web && !msg.streaming && <Sources sources={msg.sources} />}
      {msg.web && !msg.streaming && msg.searchHtml && <SearchSuggestions html={msg.searchHtml} />}
    </div>
  )
}
