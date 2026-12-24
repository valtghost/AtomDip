// Archivos que Dipas puede enviar a Gemini: voz grabada en el chat y fotos de horarios. Todo vive en memoria
// mientras se envía; nunca llega a localStorage, a la nube ni a los respaldos.
//
// Formatos y límites (https://aistudio.google.com/docs/audio.md y /docs/image-understanding.md, diciembre de 2026):
// inlineData admite 20 MB por petición, audio/webm, ogg y wav (audio/mp4 no figura) e image/png, jpeg, webp. Los topes
// de aquí son mucho menores y coinciden con los del proxy (proxy/rules.js; lo comprueba tests/media.test.js).
import { tr } from '../../i18n.js'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] // lo que se puede elegir
export const MAX_IMAGE_FILE = 5 * 1024 * 1024
export const SENT_IMAGE = 'image/jpeg' // lo que se envía: siempre redibujada
export const AUDIO_TYPES = ['audio/webm', 'audio/ogg', 'audio/wav']
export const MAX_AUDIO_MS = 45_000
// Peso buscado para una foto: el plan gratuito de Cloudflare da 10 ms de CPU por petición, y leer 1 MB ya los pasa.
const GOOD_IMAGE_BYTES = 300_000
export const MAX_MEDIA_BYTES = 1_500_000 // 45 s de WAV a 16 kHz mono son 1,44 MB

export class MediaError extends Error {}

export const baseType = (type) => String(type || '').split(';')[0].trim().toLowerCase()

// Tipo real según los primeros bytes: la extensión y el tipo que da el sistema se pueden equivocar.
export function sniffImage(b) {
  const is = (at, ...bytes) => bytes.every((x, i) => b[at + i] === x)
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return ''
}

export async function checkImage(file) {
  if (!file || !file.size) throw new MediaError(tr('Ese archivo está vacío.'))
  if (!IMAGE_TYPES.includes(baseType(file.type))) throw new MediaError(tr('Solo acepto imágenes PNG, JPG o WebP.'))
  if (file.size > MAX_IMAGE_FILE) throw new MediaError(tr('La imagen pasa de 5 MB. Recórtala o hazle una captura.'))
  if (!IMAGE_TYPES.includes(sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer())))) throw new MediaError(tr('Ese archivo no es una imagen PNG, JPG o WebP válida.'))
}

// Medidas finales: nunca se agranda.
export function fitSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

// Redibuja la imagen en un lienzo: la reduce y deja fuera EXIF (ubicación, cámara) y cualquier otro metadato.
export async function shrinkImage(file) {
  await checkImage(file)
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new MediaError(tr('No pude abrir esa imagen. Prueba con otra o con una captura.'))
  }
  try {
    // 2048 px: letra pequeña legible. Si aún pesa demasiado, se baja un escalón; al final vale lo último que quepa.
    let last = null
    for (const [side, quality] of [[2048, 0.8], [2048, 0.6], [1600, 0.7], [1600, 0.5]]) {
      const [w, h] = fitSize(bitmap.width, bitmap.height, side)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const g = canvas.getContext('2d')
      if (!g) break
      g.fillStyle = '#fff' // un PNG transparente quedaría en negro
      g.fillRect(0, 0, w, h)
      g.drawImage(bitmap, 0, 0, w, h)
      const blob = await new Promise((done) => canvas.toBlob(done, SENT_IMAGE, quality))
      canvas.width = canvas.height = 0
      if (!blob || blob.type !== SENT_IMAGE) break
      if (blob.size <= MAX_MEDIA_BYTES) last = blob
      if (blob.size <= GOOD_IMAGE_BYTES) return blob
    }
    if (last) return last
  } finally {
    bitmap.close()
  }
  throw new MediaError(tr('No pude preparar esa imagen. Prueba con otra o con una captura.'))
}

// Blob -> parte canónica { mimeType, data } en base64, con el último control antes de enviar.
export async function toInline(blob, types) {
  const mimeType = baseType(blob?.type)
  if (!types.includes(mimeType)) throw new MediaError(tr('Formato no admitido.'))
  if (!blob.size) throw new MediaError(tr('El archivo está vacío.'))
  if (blob.size > MAX_MEDIA_BYTES) throw new MediaError(tr('El archivo es demasiado grande.'))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mimeType, data: btoa(bin) }
}
