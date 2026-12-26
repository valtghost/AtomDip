// Tonos de alarma sintetizados (sin archivos). Cada uno es un compás que se calcula una vez y se repite solo en el hilo de audio: al sonar no
// dependen de temporizadores, que el navegador frena con la pestaña oculta.
const RATE = 22050
// notas: [frecuencia, inicio s, duración s, volumen]
const TONES = {
  bells: { len: 2, notes: [[659.25, 0, .9, .5], [830.61, .14, .9, .5], [987.77, .28, .9, .5], [1318.51, .42, 1.2, .5]], over: [[2, .28], [4.02, .1]] },
  dawn: { len: 6, notes: [[261.63, 0, 3.2, .8], [329.63, 1.2, 3.2, .8], [392, 2.4, 3.2, .8], [523.25, 3.4, 2.5, .8]], over: [[2, .3], [3, .12]], soft: .5 },
  pulse: { len: 1.6, notes: [[440, 0, .3, .6], [440, .4, .3, .6], [554.37, .8, .5, .6]], over: [[2, .4], [3, .2]], soft: .03 },
  beep: { len: 1.4, notes: [[1046.5, 0, .09, .5], [1046.5, .16, .09, .5], [1046.5, .32, .09, .5], [1046.5, .48, .09, .5]], over: [[3, .33], [5, .2]], flat: true },
}

// -> muestras de -1 a 1 (pura, para probarla)
export function toneSamples(tone, rate = RATE) {
  const { len, notes, over, soft = .008, flat } = TONES[tone] || TONES.bells
  const out = new Float32Array(Math.round(len * rate))
  for (const [freq, at, dur, vol] of notes) {
    const [from, n] = [Math.round(at * rate), Math.round(dur * rate)]
    for (let i = 0; i < n && from + i < out.length; i++) {
      const t = i / rate
      const env = Math.min(1, t / soft) * Math.min(1, (dur - t) / .02) * (flat ? 1 : Math.exp((-4 * t) / dur))
      let s = Math.sin(2 * Math.PI * freq * t)
      for (const [mult, amp] of over) s += amp * Math.sin(2 * Math.PI * freq * mult * t)
      out[from + i] += s * env * vol * .5
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]))
  return out
}

const cache = new Map()
export function toneBuffer(ctx, tone) {
  if (!cache.has(tone)) {
    const data = toneSamples(tone)
    const buffer = ctx.createBuffer(1, data.length, RATE)
    buffer.getChannelData(0).set(data)
    cache.set(tone, buffer)
  }
  return cache.get(tone)
}
