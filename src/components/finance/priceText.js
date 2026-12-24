import { fmtShort, fromKey } from '../../lib/dates.js'
import { formatMoney } from '../../lib/finance.js'
import { scaledText } from '../../lib/investments.js'

export const dayText = (k) => `${fmtShort(fromKey(k))} ${k.slice(0, 4)}`
// Precio × 1e8 -> texto. Por debajo de 1 se muestran todas sus cifras.
export const priceText = (price, currency) => (price < 100_000_000 ? `${scaledText(price)} ${currency}` : formatMoney(Math.round(price / 1_000_000), currency))
export const unitName = (type, unit) => (type !== 'gold' ? 'por unidad' : unit === 'g' ? 'por gramo' : 'por onza')
