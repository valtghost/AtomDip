// Foto de perfil: del archivo elegido a un cuadrado de 256 × 256 que cabe en MAX_PHOTO_CHARS. Todo ocurre en este dispositivo. Siempre
// se redibuja en un lienzo, así que no quedan EXIF (ubicación, cámara) ni otros metadatos, ni se guarda el archivo original.
import { baseType, IMAGE_TYPES, sniffImage, toInline } from './dipas/media/files.js'
import { isPhoto } from './profile.js'
import { tr } from './i18n.js'

export const PHOTO_SIDE = 256
export const MAX_PHOTO_FILE = 15 * 1024 * 1024
const MAX_PIXELS = 80_000_000 // una imagen mayor agotaría la memoria de un teléfono
const STEPS = [['image/webp', 0.86], ['image/webp', 0.7], ['image/jpeg', 0.82], ['image/jpeg', 0.65], ['image/jpeg', 0.45]] // Safari no crea WebP

// El recorte centrado más grande de w × h con la proporción de tw × th: [x, y, ancho, alto]
export function cropCover(w, h, tw, th) {
  const k = Math.min(w / tw, h / th)
  const [cw, ch] = [Math.max(1, Math.round(tw * k)), Math.max(1, Math.round(th * k))]
  return [Math.floor((w - cw) / 2), Math.floor((h - ch) / 2), cw, ch]
}

// Motivo por el que el archivo no sirve, o ''. head: sus primeros 24 bytes.
export function photoError(file, head) {
  if (!file?.size) return tr('Ese archivo está vacío.')
  if (file.size > MAX_PHOTO_FILE) return tr('La imagen pasa de 15 MB. Elige una más ligera.')
  const kind = sniffImage(head)
  if (!IMAGE_TYPES.includes(baseType(file.type)) || !kind) return tr('Elige una imagen PNG, JPG, WebP o GIF.')
  // Un PNG declara sus medidas al principio: se descarta uno gigante antes de abrirlo.
  const size = (at) => ((head[at] << 24) | (head[at + 1] << 16) | (head[at + 2] << 8) | head[at + 3]) >>> 0
  return kind === 'image/png' && head.length >= 24 && size(16) * size(20) > MAX_PIXELS ? tr('La imagen es demasiado grande. Elige una con menos resolución.') : ''
}

// Archivo elegido -> bitmap (hay que cerrarlo), o lanza Error legible.
export async function openImage(file) {
  const error = photoError(file, new Uint8Array(await file.slice(0, 24).arrayBuffer()))
  if (error) throw new Error(error)
  return decode(file)
}
async function decode(blob) {
  let bitmap
  try { bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' }) } catch { throw new Error(tr('No se pudo abrir esa imagen. Prueba con otra.')) }
  if (bitmap.width * bitmap.height > MAX_PIXELS) { bitmap.close(); throw new Error(tr('La imagen es demasiado grande. Elige una con menos resolución.')) }
  return bitmap
}

// El recorte centrado más grande con la proporción de w × h, redibujado a esa medida. -> Blob de ese tipo, o null si el navegador no lo crea
export async function coverBlob(bitmap, [w, h], type, quality) {
  const canvas = document.createElement('canvas')
  try {
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d')
    if (!g) throw new Error(tr('Este navegador no puede preparar la foto.'))
    g.fillStyle = '#1E293B' // detrás de una imagen transparente
    g.fillRect(0, 0, w, h)
    g.imageSmoothingQuality = 'high'
    const [x, y, cw, ch] = cropCover(bitmap.width, bitmap.height, w, h)
    g.drawImage(bitmap, x, y, cw, ch, 0, 0, w, h)
    const blob = await new Promise((done) => canvas.toBlob(done, type, quality))
    return blob?.type === type ? blob : null
  } finally {
    canvas.width = canvas.height = 0
  }
}

// -> data URL listo para guardar, o lanza Error legible. checked: ya comprobado por quien llama (el primer fotograma de un GIF).
export async function makePhoto(file, { checked = false } = {}) {
  const bitmap = checked ? await decode(file) : await openImage(file)
  try {
    for (const [type, quality] of STEPS) {
      const blob = await coverBlob(bitmap, [PHOTO_SIDE, PHOTO_SIDE], type, quality)
      if (!blob) continue
      const { mimeType, data } = await toInline(blob, [type])
      const url = `data:${mimeType};base64,${data}`
      if (isPhoto(url)) return url
    }
    throw new Error(tr('No se pudo reducir esa imagen lo suficiente. Prueba con otra.'))
  } finally {
    bitmap.close()
  }
}
