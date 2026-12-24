// Foto de perfil: del archivo elegido a un cuadrado de 256 × 256 que cabe en MAX_PHOTO_CHARS. Todo ocurre en este dispositivo. Siempre
// se redibuja en un lienzo, así que no quedan EXIF (ubicación, cámara) ni otros metadatos, ni se guarda el archivo original.
import { baseType, IMAGE_TYPES, sniffImage, toInline } from './dipas/media/files.js'
import { isPhoto } from './profile.js'

export const PHOTO_SIDE = 256
export const MAX_PHOTO_FILE = 15 * 1024 * 1024
const MAX_PIXELS = 80_000_000 // una imagen mayor agotaría la memoria de un teléfono
const STEPS = [['image/webp', 0.86], ['image/webp', 0.7], ['image/jpeg', 0.82], ['image/jpeg', 0.65], ['image/jpeg', 0.45]] // Safari no crea WebP

// El cuadrado más grande, centrado: [x, y, lado]
export const cropSquare = (w, h) => { const side = Math.min(w, h); return [Math.floor((w - side) / 2), Math.floor((h - side) / 2), side] }

// Motivo por el que el archivo no sirve, o ''. head: sus primeros 24 bytes.
export function photoError(file, head) {
  if (!file?.size) return 'Ese archivo está vacío.'
  if (file.size > MAX_PHOTO_FILE) return 'La imagen pasa de 15 MB. Elige una más ligera.'
  const kind = sniffImage(head)
  if (!IMAGE_TYPES.includes(baseType(file.type)) || !kind) return 'Elige una imagen PNG, JPG o WebP.'
  // Un PNG declara sus medidas al principio: se descarta uno gigante antes de abrirlo.
  const size = (at) => ((head[at] << 24) | (head[at + 1] << 16) | (head[at + 2] << 8) | head[at + 3]) >>> 0
  return kind === 'image/png' && head.length >= 24 && size(16) * size(20) > MAX_PIXELS ? 'La imagen es demasiado grande. Elige una con menos resolución.' : ''
}

// -> data URL listo para guardar, o lanza Error legible.
export async function makePhoto(file) {
  const error = photoError(file, new Uint8Array(await file.slice(0, 24).arrayBuffer()))
  if (error) throw new Error(error)
  let bitmap
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { throw new Error('No se pudo abrir esa imagen. Prueba con otra.') }
  const canvas = document.createElement('canvas')
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('La imagen es demasiado grande. Elige una con menos resolución.')
    canvas.width = canvas.height = PHOTO_SIDE
    const g = canvas.getContext('2d')
    if (!g) throw new Error('Este navegador no puede preparar la foto.')
    g.fillStyle = '#1E293B' // detrás de una imagen transparente
    g.fillRect(0, 0, PHOTO_SIDE, PHOTO_SIDE)
    g.imageSmoothingQuality = 'high'
    const [x, y, side] = cropSquare(bitmap.width, bitmap.height)
    g.drawImage(bitmap, x, y, side, side, 0, 0, PHOTO_SIDE, PHOTO_SIDE)
    for (const [type, quality] of STEPS) {
      const blob = await new Promise((done) => canvas.toBlob(done, type, quality))
      if (blob?.type !== type) continue
      const { mimeType, data } = await toInline(blob, [type])
      const url = `data:${mimeType};base64,${data}`
      if (isPhoto(url)) return url
    }
    throw new Error('No se pudo reducir esa imagen lo suficiente. Prueba con otra.')
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}
