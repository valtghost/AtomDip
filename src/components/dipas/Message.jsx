import { AlertCircle, Info, RotateCcw } from 'lucide-react'

// Markdown mínimo y seguro, propio: solo párrafos, **negritas** y listas ("- ", "* ", "1. ").
// Todo se renderiza como elementos de React (texto escapado); nunca dangerouslySetInnerHTML.
function inline(text, keyBase) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g)
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={`${keyBase}-${i}`} className="font-semibold">{p.slice(2, -2)}</strong> : p))
}

export function RichText({ text }) {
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
  return (
    <div className="space-y-2 break-words">
      {blocks.map((b) => {
        if (b.type === 'p') return <p key={b.key}>{inline(b.text, b.key)}</p>
        const Tag = b.type
        return (
          <Tag key={b.key} className={`space-y-1 pl-5 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'}`}>
            {b.items.map((it, j) => <li key={j}>{inline(it, `${b.key}-${j}`)}</li>)}
          </Tag>
        )
      })}
    </div>
  )
}

export default function Message({ msg, onRetryLocal }) {
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-emerald-500/15 px-3.5 py-2 text-sm text-stone-900 dark:text-stone-100">
          {msg.text}
          {msg.truncated && <span className="mt-1 block text-xs muted">Mensaje recortado por longitud.</span>}
        </div>
      </div>
    )
  }
  if (msg.role === 'notice') {
    const err = msg.tone === 'error'
    const Icon = err ? AlertCircle : Info
    return (
      <div role={err ? 'alert' : undefined} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${err ? 'border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'muted'}`}>
        <Icon size={16} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {msg.text}
          {msg.retryOf && !msg.retryUsed && onRetryLocal && (
            <button type="button" onClick={() => onRetryLocal(msg.id)}
              className="mt-2 flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs font-medium hover:bg-rose-500/10">
              <RotateCcw size={13} />Reintentar en modo local
            </button>
          )}
        </span>
      </div>
    )
  }
  return (
    <div className="max-w-[92%] text-sm leading-relaxed">
      <RichText text={msg.text} />
    </div>
  )
}
