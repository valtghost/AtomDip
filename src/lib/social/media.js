// Avatar y banner: comprobar, limpiar y preparar imágenes en este dispositivo. Vale igual para lo que se elige y para lo que llega de otra
// persona: manda lo que dicen los bytes, nunca el nombre ni el tipo declarado. Ni SVG ni HTML.
import { baseType, sniffImage } from '../dipas/media/files.js'
import { coverBlob, openImage } from '../photo.js'
import { tr } from '../i18n.js'

export const MB = 1024 * 1024
export const MAX_FILE = 3 * MB // el mismo tope que el bucket (supabase/schema.sql)
export const MAX_GIF = { avatar: 2 * MB, banner: MAX_FILE }
export const HEAVY_GIF = MB
export const BANNER = [1200, 400]
const MAX_SIDE = 1600
const MAX_FRAMES = 600
const MAX_STATIC = 300_000
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/gif': 'gif' }

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n))
const u16 = (b, at) => b[at] | (b[at + 1] << 8)
export const isGif = (b) => /^GIF8[79]a$/.test(ascii(b, 0, 6))

// Recorre un GIF bloque a bloque y lo vuelve a armar solo con lo que hace falta para verlo: paletas, fotogramas, tiempos y repetición.
// Quedan fuera los comentarios, XMP y otros datos de aplicación, y lo que haya después del final. Lanza Error legible si está dañado.
// -> { bytes, width, height, frames }
export function cleanGif(b) {
  const bad = () => new Error(tr('Ese GIF está dañado o no se puede leer.'))
  if (!isGif(b) || b.length < 14) throw bad()
  const [width, height] = [u16(b, 6), u16(b, 8)]
  const keep = []
  const need = (end) => { if (end > b.length) throw bad() }
  const palette = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  const blocks = (at) => { for (;;) { need(at + 1); const n = b[at]; at += 1 + n; if (!n) return at } } // salta sub-bloques
  let at = 13 + palette(b[10])
  need(at)
  keep.push(b.subarray(0, at))
  let frames = 0
  while (at < b.length && b[at] !== 0x3b) {
    if (b[at] === 0x2c) {
      need(at + 10)
      if (u16(b, at + 1) + u16(b, at + 5) > width || u16(b, at + 3) + u16(b, at + 7) > height) throw bad()
      const end = blocks(at + 10 + palette(b[at + 9]) + 1)
      keep.push(b.subarray(at, end))
      frames++
      at = end
    } else if (b[at] === 0x21) {
      const end = blocks(at + 2)
      if (b[at + 1] === 0xf9 && end - at === 8) keep.push(b.subarray(at, end))
      // Cuántas veces se repite: se escribe de nuevo, sin copiar nada más de ese bloque.
      else if (b[at + 1] === 0xff && b[at + 2] === 11 && /^(?:NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(ascii(b, at + 3, 11)) && b[at + 14] === 3 && b[at + 15] === 1) keep.push(b.subarray(at, at + 18), new Uint8Array([0]))
      at = end
    } else throw bad()
  }
  if (!frames || !width || !height) throw bad()
  keep.push(new Uint8Array([0x3b]))
  const bytes = new Uint8Array(keep.reduce((n, x) => n + x.length, 0))
  keep.reduce((n, x) => { bytes.set(x, n); return n + x.length }, 0)
  return { bytes, width, height, frames }
}

// Medidas de un WebP o JPEG sin abrirlo. -> { width, height, animated } o null
export function imageSize(b) {
  const type = sniffImage(b)
  if (type === 'image/webp' && b.length >= 30) {
    const kind = ascii(b, 12, 4)
    if (kind === 'VP8 ') return { width: u16(b, 26) & 0x3fff, height: u16(b, 28) & 0x3fff, animated: false }
    if (kind === 'VP8L') { const n = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return { width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1, animated: false } }
    if (kind === 'VP8X') return { width: (u16(b, 24) | (b[26] << 16)) + 1, height: (u16(b, 27) | (b[29] << 16)) + 1, animated: !!(b[20] & 2) }
  }
  if (type === 'image/jpeg') {
    for (let at = 2; at + 9 < b.length && b[at] === 0xff; at += 2 + ((b[at + 2] << 8) | b[at + 3])) {
      const m = b[at + 1]
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { width: (b[at + 7] << 8) | b[at + 8], height: (b[at + 5] << 8) | b[at + 6], animated: false }
    }
  }
  return null
}

const fits = ({ width, height }) => width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE

// Bytes -> Blob que se puede mostrar, con el tipo comprobado, o lanza. Para lo descargado, sea de quien sea.
export function safeMedia(bytes) {
  if (!bytes.length || bytes.length > MAX_FILE) throw new Error(tr('Imagen no admitida.'))
  if (isGif(bytes)) {
    const g = cleanGif(bytes)
    if (!fits(g) || g.frames > MAX_FRAMES) throw new Error(tr('Imagen no admitida.'))
    return new Blob([g.bytes], { type: 'image/gif' })
  }
  const size = imageSize(bytes)
  if (!size || size.animated || !fits(size)) throw new Error(tr('Imagen no admitida.'))
  return new Blob([bytes], { type: sniffImage(bytes) })
}

// GIF elegido -> Blob limpio, o lanza Error legible. kind: 'avatar' | 'banner'
export function gifBlob(bytes, kind) {
  if (bytes.length > MAX_GIF[kind]) throw new Error(tr('Ese GIF pasa de {x} MB. Elige uno más ligero.', { x: MAX_GIF[kind] / MB }))
  const g = cleanGif(bytes)
  if (!fits(g)) throw new Error(tr('Ese GIF es demasiado grande: como mucho {maxSide} × {maxSide} píxeles.', { maxSide: MAX_SIDE }))
  if (g.frames > MAX_FRAMES) throw new Error(tr('Ese GIF tiene demasiados fotogramas. Elige uno más corto.'))
  return new Blob([g.bytes], { type: 'image/gif' })
}

// Banner estático: recortado al centro y redibujado, así que sin EXIF ni otros metadatos.
export async function bannerBlob(file) {
  const bitmap = await openImage(file)
  try {
    for (const [type, quality] of [['image/webp', 0.82], ['image/webp', 0.6], ['image/jpeg', 0.8], ['image/jpeg', 0.55]]) {
      const blob = await coverBlob(bitmap, BANNER, type, quality)
      if (blob && blob.size <= MAX_STATIC) return blob
    }
  } finally { bitmap.close() }
  throw new Error(tr('No se pudo reducir esa imagen lo suficiente. Prueba con otra.'))
}

// Primer fotograma de un GIF, para quien prefiere menos movimiento.
export async function stillOf(blob) {
  const bitmap = await createImageBitmap(blob)
  try { return (await coverBlob(bitmap, [bitmap.width, bitmap.height], 'image/webp', 0.85)) || (await coverBlob(bitmap, [bitmap.width, bitmap.height], 'image/jpeg', 0.85)) } finally { bitmap.close() }
}

export const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer())
export function photoToBlob(url) {
  const [, type, data] = /^data:(image\/(?:webp|jpeg));base64,(.+)$/.exec(url)
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type })
}
// El nombre del archivo sale de su contenido: el mismo archivo tiene siempre el mismo nombre y nadie elige rutas.
export async function fileNameOf(blob) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  return `${[...hash.subarray(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('')}.${EXT[baseType(blob.type)]}`
}
