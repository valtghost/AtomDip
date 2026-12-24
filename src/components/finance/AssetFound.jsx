import { otherType } from '../../lib/assets.js'
import { ASSET_TYPES, METALS } from '../../lib/investments.js'
import { rateText } from '../../lib/fx.js'
import { FAIL_TEXT } from '../../lib/prices.js'
import { dayText, priceText, unitName } from './priceText.js'

const link = 'min-h-9 text-left text-accent hover:underline'
const typeLabel = (t) => ASSET_TYPES.find(([k]) => k === t)[1]

// Qué activo se detectó en «Nombre» y con qué precio. Nada se elige sin que se vea.
//  found: useAsset() · asset: { symbol, name } en uso o null · price: useBuyPrice() · past: compra de otro día
export default function AssetFound({ type, text, on, found, asset, price, past, unit, currency, base, canChange, onPick, onType, onChange }) {
  const other = !asset && otherType(type, text)
  const choices = asset ? [] : found.choices
  const v = price.value
  return (
    <div aria-live="polite" className="space-y-1 text-xs">
      {asset && (
        <p className="break-words">
          <span className="font-medium text-accent">Detectado: {asset.name && asset.name !== asset.symbol ? `${asset.name} (${asset.symbol})` : asset.symbol}</span>
          {price.status === 'ok' && <span className="tabular-nums muted"> · {past ? `Precio del ${dayText(new Date(v.quote.at).toISOString().slice(0, 10))}` : v.quote.fetchedAt - v.quote.at > 3600_000 ? 'Último precio publicado' : 'Precio actual en vivo'}: {priceText(v.unitPrice, currency)} {unitName(type, unit)}</span>}
          {price.status === 'busy' && <span className="muted"> · Consultando precio…</span>}
          {canChange && <> · <button type="button" className={link} onClick={onChange}>Cambiar</button></>}
        </p>
      )}
      {price.status === 'ok' && (
        <p className="tabular-nums muted">
          {v.quote.source}{v.quote.currency !== currency && `: ${priceText(v.quote.price, v.quote.currency)}${type === 'gold' ? ' por onza' : ''}`}
          {v.fx.map((r) => ` · 1 ${r.currency} = ${rateText(r.rate)} ${base} (${r.source === 'reference' ? 'tu tipo' : 'Frankfurter'}${r.date ? `, ${dayText(r.date)}` : ''})`).join('')}
        </p>
      )}
      {!asset && found.status === 'busy' && <p className="muted">Buscando…</p>}
      {choices.length > 0 && (
        <div role="group" aria-label="¿Cuál es?" className="flex flex-wrap items-center gap-1.5">
          <span className="muted">¿Es alguno de estos?</span>
          {choices.map((a) => <button key={a.symbol} type="button" className="max-w-full truncate rounded-lg border border-slate-300 px-2.5 py-1.5 hover:bg-accent/10 dark:border-ink-600" onClick={() => onPick(a)}>{a.name} ({a.symbol})</button>)}
        </div>
      )}
      {other && <p className="muted">¿{other[1].name}? <button type="button" className={link} onClick={() => onType(other[0])}>Cambiar el tipo a {typeLabel(other[0])}</button></p>}
      {!asset && !other && on && found.status === 'none' && !choices.length && <p className="muted">{type === 'crypto' ? 'Coinbase no tiene ese activo.' : 'No se encontró ese activo.'} Escribe su símbolo o, más abajo, la cantidad.</p>}
      {!asset && found.status === 'failed' && !choices.length && <p className="text-warn">No se pudo buscar. {FAIL_TEXT[found.kind]}</p>}
    </div>
  )
}
export const metalOf = (symbol) => ({ symbol, name: METALS.find(([k]) => k === symbol)?.[1] || symbol })
