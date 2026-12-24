// Servicios de precios y tipos de cambio que consulta la app (src/lib/prices.js) y permite la CSP (csp.js): una sola lista.
// Cripto, metales, tipos de cambio (y metales de días pasados), acciones y ETF (solo con la clave del usuario).
export const PRICE_HOSTS = ['https://api.coinbase.com', 'https://api.gold-api.com', 'https://api.frankfurter.dev', 'https://api.twelvedata.com']
