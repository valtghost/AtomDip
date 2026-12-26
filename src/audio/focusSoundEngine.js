// Motor de Sonidos de Enfoque: todo se sintetiza aquí con Web Audio, sin archivos. En JavaScript, como el resto del proyecto: `node --test`
// con el Node mínimo de package.json (20.19) no lee TypeScript.
//
//   ruido    unos segundos calculados al empezar y repetidos sin costura (seamless). El hilo de audio solo reproduce: no se corta aunque
//            la interfaz esté ocupada. El canal derecho es el mismo bucle a media vuelta: suena estéreo sin calcular el doble
//   lluvia   ruido rosa por dos filtros, cada uno con su volumen movido por una onda muy lenta
//   binaural un seno por oído (ChannelMerger); el batido es la diferencia
// Cada pista es una «voz» con su propio volumen: cambiar de pista es un fundido entre dos voces.
import { audioReady, closeAudio, leaveAudio, openAudio, wakeAudio, watchAudio } from './context.js'

export const FADE = 0.3 // s
const AHEAD = 0.02 // los cambios se programan un poco por delante de lo que ya se está calculando
const LOOP = 12 // s
const SEAM = 0.25 // s de fundido entre el final y el principio del bucle
const RMS = 0.1 // nivel de todos los bucles
const DUCK = 0.25 // mientras suena la alarma

// Nivel de cada pista al volumen máximo, medido (ITU-R BS.1770): los ruidos quedan en -21 LUFS y los binaurales, tonos puros, en -24. El pico más
// alto (marrón) se queda en -7 dBFS: no hay recorte.
export const LEVEL = { brown: 1.04, pink: 0.66, white: 0.44, rain: 0.78, beat40: 0.07, beat6: 0.07 }
export const BEATS = { beat40: [200, 240], beat6: [200, 206] } // Hz: oído izquierdo y derecho
// El oído no es lineal: con el cuadrado, media barra suena a «la mitad».
export const gainOf = (volume) => (volume / 100) ** 2

const make = {
  white: (random) => () => random() * 2 - 1,
  // Integrador con fuga: -6 dB por octava desde 40 Hz. La fuga evita que se vaya a la deriva y gaste margen en graves que no se oyen.
  brown: (random, rate) => {
    const a = Math.exp((-2 * Math.PI * 40) / rate)
    let y = 0
    return () => (y = a * y + (random() * 2 - 1))
  },
  // Paul Kellet, filtro refinado: https://www.firstpr.com.au/dsp/pink-noise/ (±0,05 dB desde 9,2 Hz a 44,1 kHz; a otra frecuencia de
  // muestreo la curva solo se desplaza, y un espectro 1/f desplazado sigue siendo 1/f).
  pink: (random) => {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    return () => {
      const w = random() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      const out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362
      b6 = w * 0.115926
      return out
    }
  },
}

// x tiene n muestras y unas pocas más. Las de más se funden con el principio: la muestra 0 es la que seguía a la n-1, así que al dar la vuelta
// no hay salto. Fundido de igual potencia, porque los dos trozos no se parecen.
export function seamless(x, n) {
  const extra = x.length - n
  const out = x.slice(0, n)
  for (let i = 0; i < extra; i++) {
    const k = (i / extra) * (Math.PI / 2)
    out[i] = x[n + i] * Math.cos(k) + x[i] * Math.sin(k)
  }
  return out
}

// Un bucle de ruido, sin componente continua y con el nivel fijo.
export function noiseLoop(kind, rate, { seconds = LOOP, random = Math.random } = {}) {
  const n = Math.round(rate * seconds)
  const next = make[kind](random, rate)
  for (let i = 0; i < 8192; i++) next() // que los filtros lleguen a su régimen
  const x = new Float32Array(n + Math.round(rate * SEAM))
  for (let i = 0; i < x.length; i++) x[i] = next()
  const out = seamless(x, n)
  let mean = 0
  for (const v of out) mean += v / n
  let power = 0
  for (const v of out) power += (v - mean) ** 2 / n
  const k = RMS / Math.sqrt(power)
  for (let i = 0; i < n; i++) out[i] = (out[i] - mean) * k
  return out
}

// Un volumen que siempre parte de donde está, aunque se cambie a mitad de un fundido. (cancelAndHoldAtTime no está en todos los navegadores.)
function fader(ctx, value) {
  const node = ctx.createGain()
  let line = { from: value, to: value, t0: 0, t1: 0 }
  const at = (t) => (t >= line.t1 ? line.to : line.from + ((line.to - line.from) * (t - line.t0)) / (line.t1 - line.t0))
  node.gain.setValueAtTime(value, ctx.currentTime)
  return {
    node,
    go(to, seconds = FADE) {
      const t0 = ctx.currentTime + AHEAD
      const from = at(t0)
      node.gain.cancelScheduledValues(t0)
      node.gain.linearRampToValueAtTime(from, t0) // termina el tramo anterior por la misma recta
      node.gain.linearRampToValueAtTime(to, t0 + seconds)
      line = { from, to, t0, t1: t0 + seconds }
      return t0 + seconds
    },
  }
}

let cached = null // { kind, rate, buffer }: pausar y seguir no vuelve a calcular nada
function noiseSource(ctx, kind) {
  if (cached?.kind !== kind || cached.rate !== ctx.sampleRate) {
    const left = noiseLoop(kind, ctx.sampleRate)
    const half = left.length >> 1
    const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate)
    buffer.getChannelData(0).set(left)
    buffer.getChannelData(1).set(left.subarray(half))
    buffer.getChannelData(1).set(left.subarray(0, half), left.length - half)
    cached = { kind, rate: ctx.sampleRate, buffer }
  }
  const src = ctx.createBufferSource()
  src.buffer = cached.buffer
  src.loop = true
  return src
}

function osc(ctx, hz) {
  const o = ctx.createOscillator()
  o.frequency.value = hz
  return o
}
function filter(ctx, type, hz) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = hz
  f.Q.value = 0 // dB: sin resonancia
  return f
}

// Conecta la pista a `out`. -> { sources: lo que hay que arrancar y parar, nodes: todo lo que hay que soltar }
export function buildTrack(ctx, id, out) {
  if (BEATS[id]) {
    const merger = ctx.createChannelMerger(2)
    const sources = BEATS[id].map((hz) => osc(ctx, hz))
    sources.forEach((o, i) => o.connect(merger, 0, i))
    merger.connect(out)
    return { sources, nodes: [...sources, merger] }
  }
  const src = noiseSource(ctx, id === 'rain' ? 'pink' : id)
  if (id !== 'rain') {
    src.connect(out)
    return { sources: [src], nodes: [src] }
  }
  const sources = [src]
  const nodes = [src]
  // Gotas (agudos) y fondo (graves), cada uno a su ritmo: 11 y 17 segundos por vaivén.
  for (const [chain, level, sway, seconds] of [[[filter(ctx, 'highpass', 900), filter(ctx, 'lowpass', 7000)], 1, 0.3, 11], [[filter(ctx, 'lowpass', 350)], 0.45, 0.15, 17]]) {
    const vol = ctx.createGain()
    vol.gain.value = level
    const lfo = osc(ctx, 1 / seconds)
    const depth = ctx.createGain()
    depth.gain.value = sway
    lfo.connect(depth)
    depth.connect(vol.gain)
    const path = [src, ...chain, vol, out]
    for (let i = 1; i < path.length; i++) path[i - 1].connect(path[i])
    sources.push(lfo)
    nodes.push(...chain, vol, lfo, depth)
  }
  return { sources, nodes }
}

// Estados: 'idle' | 'playing' | 'interrupted' (el sistema o el navegador lo paró: hace falta otro toque) | 'unsupported'.
// Nunca suena solo: play() se llama siempre desde un gesto.
export function createFocusEngine() {
  const subs = new Set()
  let voice = null // { id, ctx, fade, sources, nodes }
  let master = null // { ctx, fade }
  let volume = 50
  let muted = false
  let ducked = false
  let starting = false
  let failed = false
  let rest = 0
  let unwatch = null
  let shot = { status: 'idle', muted }

  const status = () => (failed ? 'unsupported' : !voice ? 'idle' : starting || audioReady() ? 'playing' : 'interrupted')
  const emit = () => {
    const next = { status: status(), muted }
    if (next.status === shot.status && next.muted === shot.muted) return
    shot = next
    subs.forEach((fn) => fn())
  }
  const target = () => (muted ? 0 : gainOf(volume) * (ducked ? DUCK : 1))
  const level = (seconds) => master?.fade.go(target(), seconds)

  // Al volver a la pestaña se intenta seguir (el usuario ya lo había iniciado). Si el navegador pide un toque, queda 'interrupted'.
  const onBack = () => { if (!document.hidden && voice && !audioReady()) wakeAudio() }
  const listen = (on) => {
    unwatch?.()
    unwatch = on ? watchAudio(emit) : null
    globalThis.document?.[on ? 'addEventListener' : 'removeEventListener']('visibilitychange', onBack)
  }

  const free = (v) => {
    for (const s of v.sources) try { s.stop() } catch {}
    for (const n of [...v.nodes, v.fade.node]) n.disconnect()
  }
  // Suelta la voz: se apaga en 300 ms y luego se desconecta. Con el audio parado no hay nada que fundir.
  const drop = (now = false) => {
    const v = voice
    voice = null
    if (!v) return
    if (now || !audioReady()) return free(v)
    v.fade.go(0)
    setTimeout(() => free(v), (FADE + AHEAD) * 1000 + 50)
  }

  return {
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn) },
    snapshot: () => shot,

    play(id) {
      clearTimeout(rest)
      if (status() !== 'playing') muted = false // al darle a reproducir siempre se oye; al cambiar de pista se respeta el silencio
      const ctx = openAudio('focus')
      failed = !ctx
      if (!ctx) { emit(); return false }
      if (master?.ctx !== ctx) {
        master = { ctx, fade: fader(ctx, target()) }
        master.fade.node.connect(ctx.destination)
      }
      if (voice?.id !== id || voice.ctx !== ctx) {
        drop()
        const fade = fader(ctx, 0)
        fade.node.connect(master.fade.node)
        const built = buildTrack(ctx, id, fade.node)
        voice = { id, ctx, fade, ...built }
        for (const s of built.sources) s.start()
        fade.go(LEVEL[id])
      }
      level()
      listen(true)
      // Se da por bueno mientras arranca; si en un segundo no suena, se dice.
      starting = !audioReady()
      if (starting) {
        const settled = () => { starting = false; emit() }
        wakeAudio().then(() => { if (audioReady()) settled() })
        setTimeout(settled, 1000)
      }
      emit()
      return true
    },
    pause() {
      if (!voice) return
      drop()
      listen(false)
      clearTimeout(rest)
      rest = setTimeout(() => leaveAudio('focus'), (FADE + AHEAD) * 1000 + 100)
      emit()
    },
    setVolume(v) {
      volume = v
      muted = false
      level(0.06)
      emit()
    },
    mute(on) {
      muted = on
      level()
      emit()
    },
    // Baja mientras suena la alarma de un temporizador.
    duck(on) {
      ducked = on
      level()
    },
    // Suelta todo. Si nadie más usa el audio, también cierra el AudioContext. El motor se puede volver a usar.
    dispose() {
      clearTimeout(rest)
      drop(true)
      listen(false)
      master?.fade.node.disconnect()
      master = null
      cached = null
      starting = ducked = muted = failed = false
      leaveAudio('focus')
      closeAudio()
      emit()
    },
  }
}
