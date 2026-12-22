// Porcentajes del método de presupuesto (Necesidades / Gustos / Ahorro). Lógica pura.
//
// Un reparto es { needs, wants, savings } en ENTEROS de 0 a 100 que suman exactamente 100. Se guarda
// en Finanzas como `budgetSplit`; si falta o no es válido se usa 50/30/20. Es la única fuente de los
// porcentajes: ningún cálculo ni texto debe llevar 50, 30 o 20 fijos.

export const SPLIT_KEYS = ['needs', 'wants', 'savings']
export const DEFAULT_SPLIT = Object.freeze({ needs: 50, wants: 30, savings: 20 })

export const splitTotal = (s) => s.needs + s.wants + s.savings

const isPct = (n) => Number.isInteger(n) && n >= 0 && n <= 100
export const isValidSplit = (s) => !!s && typeof s === 'object' && SPLIT_KEYS.every((k) => isPct(s[k])) && splitTotal(s) === 100

// Copia limpia del reparto, o 50/30/20 si no es válido.
export function normalizeSplit(s) {
  const { needs, wants, savings } = isValidSplit(s) ? s : DEFAULT_SPLIT
  return { needs, wants, savings }
}

// Reparto activo de los datos de Finanzas.
export const splitOf = (finance) => normalizeSplit(finance?.budgetSplit)

export const sameSplit = (a, b) => SPLIT_KEYS.every((k) => a[k] === b[k])
export const isDefaultSplit = (s) => sameSplit(s, DEFAULT_SPLIT)

// "60/20/20" (o con otro separador: "60 / 20 / 20").
export const splitText = (s, sep = '/') => SPLIT_KEYS.map((k) => s[k]).join(sep)

// Reparte un total en centavos (≥ 0). Las partes son enteras, nunca negativas y suman exactamente el
// total: se redondean Necesidades y Gustos (sin pasarse de lo que queda) y Ahorro recibe el resto,
// así que cada bloque difiere como mucho 1 centavo de su porcentaje exacto. Un bloque al 0 % recibe 0.
export function allocate(total, split) {
  const { needs: n, wants: w } = normalizeSplit(split)
  const needs = Math.round((total * n) / 100)
  const wants = Math.min(Math.round((total * w) / 100), total - needs)
  return { needs, wants, savings: total - needs - wants }
}

// ---------- Edición (el borrador puede no sumar 100) ----------

// Texto de un input -> entero 0–100 (vacío = 0; por encima de 100 se queda en 100).
export const parsePct = (text) => Math.min(100, Number(String(text).replace(/\D/g, '').slice(0, 3)) || 0)

// Botones −/+: salta al siguiente múltiplo de 5 (33 → 35 o 30), entre 0 y 100.
export const stepPct = (value, dir) => Math.max(0, Math.min(100, dir > 0 ? (Math.floor(value / 5) + 1) * 5 : (Math.ceil(value / 5) - 1) * 5))

// Completa el borrador hasta 100 respetando `keep` (lo último que tocó el usuario): los otros dos se
// reparten el resto en su misma proporción (o a partes iguales si ambos están en 0).
export function fitTo100(draft, keep = 'needs') {
  const [a, b] = SPLIT_KEYS.filter((k) => k !== keep)
  const rest = 100 - draft[keep]
  const sum = draft[a] + draft[b]
  const first = Math.round(sum > 0 ? (rest * draft[a]) / sum : rest / 2)
  return { ...draft, [a]: first, [b]: rest - first }
}

// Mueve un separador de la barra a `pos` (puntos acumulados desde la izquierda). 0 = entre Necesidades
// y Gustos; 1 = entre Gustos y Ahorro. Solo pasa puntos entre los dos vecinos: el total no cambia.
export function moveBoundary(draft, index, pos) {
  const p = Math.round(pos)
  if (index === 0) {
    const pair = draft.needs + draft.wants
    const needs = Math.max(0, Math.min(pair, p))
    return { ...draft, needs, wants: pair - needs }
  }
  const total = splitTotal(draft)
  const edge = Math.max(draft.needs, Math.min(total, p))
  return { ...draft, wants: edge - draft.needs, savings: total - edge }
}
