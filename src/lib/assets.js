// Qué activo es lo que se escribió en «Nombre» (sin React). Da igual mayúsculas, acentos, nombre o símbolo.
//
// NUNCA SE ELIGE EN SILENCIO. Solo se detecta con una coincidencia exacta y única, y siempre se muestra. Con varias, con un nombre a medias o con
// el activo nombrado dentro de una frase («Mi BTC de ahorro») se devuelven opciones y elige el usuario.
//
// La tabla local no usa la red. Lo que no esté ahí: en cripto se descarga la lista pública de Coinbase y se busca aquí (lo escrito no sale del
// navegador); en acciones se pregunta a Twelve Data, solo con la clave del usuario. Mercadería o proyecto propio: nada.
import { CRYPTO, fetchJson, stockHeaders, STOCKS } from './prices.js'
import { tr } from './i18n.js'

// [símbolo, nombre, otros nombres]
const LOCAL = {
  crypto: [
    ['BTC', 'Bitcoin'], ['ETH', 'Ethereum', 'ether'], ['SOL', 'Solana'], ['XRP', 'XRP', 'ripple'], ['BNB', 'BNB', 'binance coin'], ['ADA', 'Cardano'], ['DOGE', 'Dogecoin', 'doge coin'],
    ['USDT', 'Tether'], ['USDC', 'USDC', 'usd coin'], ['DAI', 'Dai'], ['TRX', 'TRON'], ['LTC', 'Litecoin'], ['BCH', 'Bitcoin Cash'], ['ETC', 'Ethereum Classic'], ['DOT', 'Polkadot'], ['AVAX', 'Avalanche'],
    ['LINK', 'Chainlink'], ['POL', 'Polygon', 'matic'], ['SHIB', 'Shiba Inu', 'shiba'], ['PEPE', 'Pepe'], ['TON', 'Toncoin'], ['XLM', 'Stellar', 'stellar lumens', 'lumens'], ['ATOM', 'Cosmos'], ['NEAR', 'NEAR Protocol'],
    ['UNI', 'Uniswap'], ['SUI', 'Sui'], ['HBAR', 'Hedera'], ['ALGO', 'Algorand'], ['AAVE', 'Aave'], ['ARB', 'Arbitrum'], ['OP', 'Optimism'], ['APT', 'Aptos'], ['FIL', 'Filecoin'], ['BONK', 'Bonk'],
  ],
  gold: [['XAU', 'Oro', 'gold'], ['XAG', 'Plata', 'silver'], ['XPT', 'Platino', 'platinum'], ['XPD', 'Paladio', 'palladium']],
  equity: [
    ['AAPL', 'Apple'], ['NVDA', 'NVIDIA'], ['MSFT', 'Microsoft'], ['GOOGL', 'Alphabet (Google)', 'google', 'alphabet'], ['AMZN', 'Amazon'], ['META', 'Meta', 'facebook', 'meta platforms'], ['TSLA', 'Tesla'], ['NFLX', 'Netflix'],
    ['AMD', 'AMD', 'advanced micro devices'], ['INTC', 'Intel'], ['DIS', 'Disney', 'walt disney'], ['KO', 'Coca-Cola', 'coca cola'], ['MCD', "McDonald's", 'mcdonalds'], ['NKE', 'Nike'], ['V', 'Visa'], ['MA', 'Mastercard'],
    ['JPM', 'JPMorgan', 'jp morgan'], ['WMT', 'Walmart'], ['BA', 'Boeing'], ['PYPL', 'PayPal'], ['BAP', 'Credicorp'], ['SCCO', 'Southern Copper'],
    ['VOO', 'Vanguard S&P 500 ETF'], ['SPY', 'SPDR S&P 500 ETF'], ['IVV', 'iShares Core S&P 500 ETF'], ['QQQ', 'Invesco QQQ'], ['VTI', 'Vanguard Total Stock Market ETF'], ['VT', 'Vanguard Total World Stock ETF'], ['SCHD', 'Schwab U.S. Dividend Equity ETF'],
  ],
}
const MAX_CHOICES = 5

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const keysOf = ([symbol, name, ...more]) => [symbol, name, ...more].map(fold)
const toAsset = ([symbol, name]) => ({ symbol, name })
const unique = (list) => [...new Map(list.map((a) => [a.symbol, a])).values()]
const found = (asset) => ({ status: 'found', asset, choices: [] })
const choose = (list) => (list.length ? { status: 'choose', asset: null, choices: unique(list).slice(0, MAX_CHOICES) } : null)

// { status: 'found' | 'choose', asset, choices } o null si la tabla local no lo conoce.
export function resolveLocal(type, text) {
  const q = fold(text)
  const rows = LOCAL[type]
  if (!rows || !q) return null
  const exact = rows.filter((r) => keysOf(r).includes(q))
  if (exact.length === 1) return found(toAsset(exact[0]))
  if (exact.length) return choose(exact.map(toAsset))
  const words = new Set(q.split(/[^a-z0-9]+/))
  // Símbolos de una o dos letras (V, MA, OP) dentro de una frase serían casi siempre casualidad.
  const inside = rows.filter((r) => keysOf(r).some((k) => k.length > 2 && !k.includes(' ') && words.has(k)))
  return choose(inside.map(toAsset))
}

// Nombre conocido de un símbolo, para mostrarlo.
export const nameOf = (type, symbol) => tr(LOCAL[type]?.find(([s]) => s === symbol)?.[1] || '')

// Lo escrito es claramente de otro tipo («oro» con Cripto elegido): [tipo, activo] o null.
export function otherType(type, text) {
  if (type === 'custom') return null
  for (const t of Object.keys(LOCAL)) {
    const r = t !== type && resolveLocal(t, text)
    if (r && r.status === 'found') return [t, r.asset]
  }
  return null
}

// Busca en una lista descargada [{ symbol, name }]: exacta y única, u opciones por comienzo de nombre o palabra.
export function resolveIn(list, text) {
  const q = fold(text)
  if (!q) return null
  const exact = unique(list.filter((a) => fold(a.symbol) === q || fold(a.name) === q))
  if (exact.length === 1) return found(exact[0])
  if (exact.length) return choose(exact)
  return q.length < 3 ? null : choose(list.filter((a) => ` ${fold(a.name)}`.includes(` ${q}`)))
}

const clean = (rows, symbol, name, re) => rows.map((x) => ({ symbol: x?.[symbol], name: typeof x?.[name] === 'string' ? x[name].replace(/\s+/g, ' ').trim().slice(0, 60) : '' })).filter((a) => typeof a.symbol === 'string' && re.test(a.symbol) && a.name)

let coins = null // se descarga una vez por visita
// Lo mismo que resolveLocal, consultando si la tabla no lo resuelve del todo. { type, text, key } · Lanza como fetchJson. null: no se encontró.
export async function resolveAsset(what, net = {}) {
  const local = resolveLocal(what.type, what.text)
  return local?.status === 'found' ? local : (await search(what, net)) || local
}
async function search({ type, text, key = '' }, net) {
  if (fold(text).length < 2) return null
  if (type === 'crypto') {
    if (!coins) {
      const json = await fetchJson({ url: `${CRYPTO}/v2/currencies/crypto`, max: 400_000 }, net)
      const list = clean(Array.isArray(json?.data) ? json.data : [], 'code', 'name', /^[A-Z0-9]{2,10}$/)
      if (!list.length) throw Object.assign(new Error('invalid'), { kind: 'invalid' })
      coins = list
    }
    return resolveIn(coins, text)
  }
  if (type === 'equity' && key) {
    const json = await fetchJson({ url: `${STOCKS}/symbol_search?symbol=${encodeURIComponent(fold(text).slice(0, 40))}&outputsize=30`, headers: stockHeaders(key), max: 40_000 }, net)
    const us = (Array.isArray(json?.data) ? json.data : []).filter((x) => x?.country === 'United States' && x.currency === 'USD' && /^(?:Common Stock|ETF|REIT|American Depositary Receipt|Depositary Receipt)$/.test(x.instrument_type))
    return resolveIn(clean(us, 'symbol', 'instrument_name', /^[A-Z0-9][A-Z0-9.-]{0,11}$/), text)
  }
  return null
}
export const forgetCoins = () => { coins = null } // pruebas
