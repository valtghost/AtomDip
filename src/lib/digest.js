// Comparar datos: JSON con las claves ordenadas (jsonb no conserva el orden) y una huella corta.
export const stable = (x) => (Array.isArray(x) ? `[${x.map(stable).join()}]` : x && typeof x === 'object' ? `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(x[k])}`).join()}}` : JSON.stringify(x))

// Huella de 53 bits (cyrb53). Solo detecta cambios; no protege nada.
export function hash(s) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${s.length.toString(36)}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`
}
export const digestOf = (x) => hash(stable(x))
export const bytesOf = (x) => new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x)).length
