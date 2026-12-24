import { otherType } from '../../lib/assets.js'
import { ASSET_TYPES, METALS } from '../../lib/investments.js'
import { rateText } from '../../lib/fx.js'
import { FAIL_TEXT } from '../../lib/prices.js'
import { dayText, priceText, unitName } from './priceText.js'
import { tr } from '../../lib/i18n.js'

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
          <span className="font-medium text-accent">{tr('Detectado: {x}', { x: asset.name && asset.name !== asset.symbol ? `${asset.name} (${asset.symbol})` : asset.symbol })}</span>
          {price.status === 'ok' && <span className="tabular-nums muted"> · {past ? tr('Precio del {x}', { x: dayText(new Date(v.quote.at).toISOString().slice(0, 10)) }) : v.quote.fetchedAt - v.quote.at > 3600_000 ? tr('Último precio publicado') : tr('Precio actual en vivo')}: {priceText(v.unitPrice, currency)} {unitName(type, unit)}</span>}
          {price.status === 'busy' && <span className="muted">{' '}{tr('· Consultando precio…')}</span>}
          {canChange && <> · <button type="button" className={link} onClick={onChange}>{tr('Cambiar')}</button></>}
        </p>
      )}
      {price.status === 'ok' && (
        <p className="tabular-nums muted">
          {v.quote.source}{v.quote.currency !== currency && (type === 'gold' ? tr(': {price} por onza', { price: priceText(v.quote.price, v.quote.currency) }) : `: ${priceText(v.quote.price, v.quote.currency)}`)}
          {v.fx.map((r) => r.source === 'reference' ? tr(' · 1 {currency} = {rate} {base} (tu tipo{x})', { currency: r.currency, rate: rateText(r.rate), base, x: r.date ? `, ${dayText(r.date)}` : '' }) : tr(' · 1 {currency} = {rate} {base} (Frankfurter{x})', { currency: r.currency, rate: rateText(r.rate), base, x: r.date ? `, ${dayText(r.date)}` : '' })).join('')}
        </p>
      )}
      {!asset && found.status === 'busy' && <p className="muted">{tr('Buscando…')}</p>}
      {choices.length > 0 && (
        <div role="group" aria-label={tr('¿Cuál es?')} className="flex flex-wrap items-center gap-1.5">
          <span className="muted">{tr('¿Es alguno de estos?')}</span>
          {choices.map((a) => <button key={a.symbol} type="button" className="max-w-full truncate rounded-lg border border-slate-300 px-2.5 py-1.5 hover:bg-accent/10 dark:border-ink-600" onClick={() => onPick(a)}>{a.name} ({a.symbol})</button>)}
        </div>
      )}
      {other && <p className="muted">¿{other[1].name}? <button type="button" className={link} onClick={() => onType(other[0])}>{tr('Cambiar el tipo a {x}', { x: typeLabel(other[0]) })}</button></p>}
      {!asset && !other && on && found.status === 'none' && !choices.length && <p className="muted">{type === 'crypto' ? tr('Coinbase no tiene ese activo. Escribe su símbolo o, más abajo, la cantidad.') : tr('No se encontró ese activo. Escribe su símbolo o, más abajo, la cantidad.')}</p>}
      {!asset && found.status === 'failed' && !choices.length && <p className="text-warn">{tr('No se pudo buscar. {x}', { x: FAIL_TEXT[found.kind] })}</p>}
    </div>
  )
}
export const metalOf = (symbol) => ({ symbol, name: METALS.find(([k]) => k === symbol)?.[1] || symbol })
