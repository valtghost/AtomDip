// Grabar la voz para Dipas con MediaRecorder, sin dependencias. El micrófono se pide al pulsar el botón y se suelta
// siempre: al terminar, cancelar, llegar al límite, fallar o cerrar el panel.
import { AUDIO_TYPES, baseType, MAX_AUDIO_MS, MAX_MEDIA_BYTES, MediaError } from './files.js'
import { tr } from '../../i18n.js'

const RATE = 16_000 // Gemini reduce el audio a 16 kbps: más calidad no aporta
const MIN_MS = 500

const browser = () => ({
  getUserMedia: globalThis.navigator?.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices),
  Recorder: globalThis.MediaRecorder,
})

export function micError(e) {
  const text = {
    NotAllowedError: tr('Sin permiso para usar el micrófono. Actívalo en los permisos del sitio, en la barra de direcciones, o escribe el mensaje.'),
    NotFoundError: tr('No encuentro ningún micrófono. Conecta uno o escribe el mensaje.'),
    NotReadableError: tr('Otra aplicación está usando el micrófono. Ciérrala y vuelve a intentarlo.'),
  }
  return new MediaError(text[e?.name === 'SecurityError' ? 'NotAllowedError' : e?.name] || tr('No se pudo usar el micrófono. Escribe el mensaje.'))
}

// onStart(), onTick(ms), onDone({ blob, ms }), onError(MediaError). cancel() sirve en cualquier momento, también con el
// permiso aún por responder.
export function createRecorder({ onStart = () => {}, onTick = () => {}, onDone = () => {}, onError = () => {}, limit = MAX_AUDIO_MS, env = browser(), now = () => Date.now() }) {
  let dead = false
  let stream = null
  let rec = null
  let timer = null
  let began = 0
  let ms = 0
  const chunks = []
  const release = () => {
    clearInterval(timer)
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
  }
  const fail = (e) => { if (!dead) { dead = true; release(); onError(e) } }
  const stop = () => {
    if (rec?.state === 'recording') { ms = Math.min(limit, now() - began); rec.stop() }
  }
  return {
    async start() {
      if (!env.getUserMedia || !env.Recorder) return fail(new MediaError(tr('Este navegador no permite grabar voz aquí. Usa el dictado de tu teclado o escribe el mensaje.')))
      try {
        const s = await env.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
        if (dead) return s.getTracks().forEach((t) => t.stop())
        stream = s
        const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => env.Recorder.isTypeSupported?.(t))
        rec = new env.Recorder(s, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 })
        rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data) }
        rec.onerror = () => fail(micError())
        rec.onstop = () => { // también si se desconecta el micrófono
          release()
          if (dead) return
          dead = true
          ms = ms || Math.min(limit, now() - began)
          if (ms < MIN_MS || !chunks.length) return onError(new MediaError(tr('La grabación quedó muy corta. Pulsa el micrófono y habla.')))
          onDone({ blob: new Blob(chunks, { type: rec.mimeType || chunks[0].type }), ms })
        }
        rec.start()
        began = now()
        timer = setInterval(() => {
          const t = now() - began
          onTick(Math.min(limit, t))
          if (t >= limit) stop()
        }, 200)
        onStart()
      } catch (e) {
        fail(micError(e))
      }
    },
    stop,
    cancel() {
      if (dead) return
      dead = true
      if (rec?.state === 'recording') rec.stop()
      release()
    },
  }
}

// ---------- WAV ----------

export function encodeWav(samples, rate = RATE) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  text(36, 'data'); v.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true)
  return new Blob([v.buffer], { type: 'audio/wav' })
}

async function toWav(blob) {
  const ctx = new AudioContext()
  try {
    const src = await ctx.decodeAudioData(await blob.arrayBuffer())
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(Math.min(src.duration, MAX_AUDIO_MS / 1000) * RATE)), RATE)
    const node = off.createBufferSource()
    node.buffer = src
    node.connect(off.destination)
    node.start()
    return encodeWav((await off.startRendering()).getChannelData(0))
  } finally {
    ctx.close().catch(() => {})
  }
}

// Lo que admite Gemini va tal cual; lo demás (Safari graba en audio/mp4) se pasa a WAV de 16 kHz mono.
export async function prepareAudio(blob, convert = toWav) {
  if (AUDIO_TYPES.includes(baseType(blob.type)) && blob.size <= MAX_MEDIA_BYTES) return blob
  let wav
  try { wav = await convert(blob) } catch { throw new MediaError(tr('No pude preparar la grabación en este navegador. Escribe el mensaje.')) }
  if (wav.size > MAX_MEDIA_BYTES) throw new MediaError(tr('La grabación es demasiado larga. Repítela más corta.'))
  return wav
}
