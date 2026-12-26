// Sonidos de interfaz: activados por defecto, preferencia guardada, un sonido por gesto, pausa mínima entre dos y silencio con la pestaña oculta.
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { audioContext, closeAudio, leaveAudio, openAudio } from '../src/audio/context.js'
import { cleanUiSound, COOLDOWN, createUiSounds, RANK, soundOf, synth, UI_SOUND_KEY } from '../src/audio/uiSounds.js'
import { createPref } from '../src/lib/pref.js'

let made = []
const param = () => ({ calls: [], setValueAtTime(v, t) { this.calls.push([v, t]) }, linearRampToValueAtTime(v, t) { this.calls.push([v, t]) }, exponentialRampToValueAtTime(v, t) { assert.ok(v > 0); this.calls.push([v, t]) } })
class FakeContext {
  constructor() { Object.assign(this, { state: 'suspended', currentTime: 0, sampleRate: 8000, destination: { kind: 'destination' }, nodes: [] }); made.push(this) }
  node(kind) { const n = { kind, gain: param(), frequency: param(), connect(to) { n.to = to; return to }, disconnect() { n.loose = true }, start(t) { n.started = t }, stop(t) { n.stopped = t } }; this.nodes.push(n); return n }
  async resume() { this.state = 'running'; this.onstatechange?.() }
  async suspend() { this.state = 'suspended' }
  async close() { this.state = 'closed' }
  createBuffer(n, length) { const x = new Float32Array(length); return { length, getChannelData: () => x } }
  createGain() { return this.node('gain') }
  createOscillator() { return this.node('osc') }
  createBufferSource() { return this.node('buffer') }
  createBiquadFilter() { return this.node('filter') }
}
// Cada sonido llega al destino por una sola ganancia: contarlas es contar sonidos.
const played = () => made.flatMap((c) => c.nodes).filter((n) => n.kind === 'gain' && n.to?.kind === 'destination')
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms))
let [clock, hidden, prefs] = [0, false, null]
const player = () => createUiSounds({ prefs: () => prefs, now: () => clock, hidden: () => hidden })
beforeEach(() => { leaveAudio('ui'); leaveAudio('focus'); closeAudio(); made = []; clock = 1000; hidden = false; prefs = cleanUiSound(); globalThis.AudioContext = FakeContext })

test('activados por defecto y a volumen discreto; lo dañado vuelve a un valor válido', () => {
  assert.deepEqual(cleanUiSound(), { on: true, volume: 40 })
  for (const x of [null, 'x', 5, [], { on: 'no', volume: 'x' }, { volume: NaN }]) assert.deepEqual(cleanUiSound(x), { on: true, volume: 40 })
  assert.deepEqual(cleanUiSound({ on: false, volume: 250 }), { on: false, volume: 100 })
  assert.equal(cleanUiSound({ volume: -4 }).volume, 0)
})

test('el interruptor y el volumen se guardan en este navegador y siguen tras recargar', () => {
  const data = {}
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v } } })
  try {
    const pref = createPref(UI_SOUND_KEY, cleanUiSound)
    let seen = 0
    const off = pref.subscribe(() => seen++)
    assert.equal(pref.get().on, true)
    pref.set({ on: false })
    pref.set({ volume: 70 })
    off()
    assert.equal(seen, 2)
    assert.deepEqual(createPref(UI_SOUND_KEY, cleanUiSound).get(), { on: false, volume: 70 })
    data[UI_SOUND_KEY] = '{roto'
    assert.deepEqual(createPref(UI_SOUND_KEY, cleanUiSound).get(), { on: true, volume: 40 })
  } finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage }
})

test('nada antes de un gesto: ni AudioContext ni sonido por lo que cambia solo', async () => {
  const p = player()
  for (const k of Object.keys(RANK)) assert.equal(p.ask(k), false)
  await wait()
  assert.equal(made.length, 0)
  assert.equal(p.press('tap'), true)
  await wait()
  assert.deepEqual([made.length, played().length], [1, 1])
  clock += 5000 // un aviso que llega mucho después del último gesto
  assert.equal(p.ask('alert'), false)
  assert.equal(p.ask('alert', { within: 60000 }), true)
  p.stop()
})

test('primer clic con ratón: el audio se crea después de pintar la respuesta, y con el dedo, dentro del gesto', async () => {
  let paint = null
  globalThis.requestAnimationFrame = (fn) => { paint = fn }
  try {
    for (const [ms, sounds] of [[90, 1], [900, 0]]) { // lo que tarda en crearse: si ya es tarde, ese clic calla
      const p = player()
      p.warm()
      p.press('tap', 0, true)
      await wait()
      assert.equal(made.length, 0)
      clock += ms
      paint()
      await wait()
      assert.deepEqual([made.length, played().length], [1, sounds])
      p.stop()
      closeAudio()
      made = []
    }
    const p = player()
    p.press('tap')
    assert.equal(made.length, 1)
    p.stop()
  } finally { delete globalThis.requestAnimationFrame }
})

test('pausa entre dos: los toques rápidos no se amontonan, y lo importante sí pasa', async () => {
  assert.ok(COOLDOWN >= 60 && COOLDOWN <= 80)
  const p = player()
  for (const [step, total] of [[0, 1], [COOLDOWN - 1, 1], [1, 2], [20, 2]]) { clock += step; p.press('tap'); await wait(); assert.equal(played().length, total) }
  p.ask('confirm')
  await wait()
  assert.equal(played().length, 3)
  p.stop()
})

test('un gesto, un sonido: guardar o avisar sustituyen al toque', async () => {
  const p = player()
  p.press('tap')
  p.ask('confirm')
  p.ask('check')
  await wait()
  assert.equal(played().length, 1)
  assert.equal(made[0].nodes.filter((n) => n.kind === 'osc').length, 2) // las dos notas de la confirmación
  clock += 500
  p.press('tap', 30) // guardar un formulario espera a saber si se guardó
  await wait()
  assert.equal(played().length, 1)
  p.ask('confirm')
  await wait(40)
  assert.equal(played().length, 2)
  p.stop()
})

test('apagado, sin volumen o con la pestaña oculta: silencio y sin abrir el audio', async () => {
  for (const change of [() => { prefs = { on: false, volume: 40 } }, () => { prefs = { on: true, volume: 0 } }, () => { prefs = cleanUiSound(); hidden = true }]) {
    change()
    const p = player()
    assert.equal(p.press('tap'), false)
    assert.equal(p.ask('alert'), false)
  }
  assert.equal(made.length, 0)
  hidden = false
  const p = player()
  p.press('tap')
  hidden = true // se oculta antes de que suene
  await wait()
  assert.equal(played().length, 0)
  p.stop()
})

test('comparte el audio: al callar no apaga los Sonidos de Enfoque', async () => {
  openAudio('focus')
  const p = player()
  p.press('tap')
  await wait()
  assert.equal(made.length, 1)
  p.stop()
  assert.equal(audioContext().state, 'running')
  leaveAudio('focus')
  assert.equal(audioContext().state, 'suspended')
})

test('síntesis: breves, sin recortar ni a tope, sin clics al empezar y sin dejar nada conectado', () => {
  for (const kind of Object.keys(RANK)) {
    const ctx = new FakeContext()
    synth(ctx, kind, 100, 0)
    const out = ctx.nodes[0]
    const inner = ctx.nodes.filter((n) => n.kind === 'gain' && n !== out)
    assert.ok(out.gain.calls[0][0] * inner.reduce((s, n) => s + Math.max(...n.gain.calls.map(([v]) => v)), 0) <= 0.6, kind)
    for (const n of inner) assert.deepEqual([n.gain.calls[0][0], n.gain.calls.at(-1)[0]], [0, 0.0001])
    const sources = ctx.nodes.filter((n) => 'started' in n)
    const end = Math.max(...sources.map((n) => n.stopped))
    assert.ok(end <= (RANK[kind] > RANK.check ? 0.45 : 0.16), `${kind} ${end}`)
    sources.find((n) => n.stopped === end).onended()
    assert.ok(out.loose)
  }
})

test('qué suena al pulsar: lo desactivado calla, un campo también, y una etiqueta no repite el sonido de su casilla', () => {
  // Elemento mínimo: `is` son los selectores con los que coincide.
  const el = (o = {}) => { const x = { type: '', checked: false, disabled: false, control: null, attrs: {}, inside: [], tag: 'button', ...o }; x.getAttribute = (k) => x.attrs[k] ?? null; x.closest = (s) => (s.startsWith('button,') || x.inside.some((i) => s.includes(i)) ? x : null); x.matches = (s) => s === x.tag || (s.includes('aria-pressed="false"') && (x.attrs['aria-pressed'] === 'false' || x.attrs['aria-checked'] === 'false')); return x }
  assert.equal(soundOf(el()), 'tap')
  assert.equal(soundOf(el({ attrs: { 'aria-pressed': 'false' } })), 'check')
  assert.equal(soundOf(el({ attrs: { 'aria-pressed': 'true' } })), 'tap')
  assert.equal(soundOf(el({ inside: ['data-sound="off"'] })), null)
  for (const o of [{ disabled: true }, { attrs: { 'aria-disabled': 'true' } }, { inside: ['data-hold="done"'] }, { tag: 'label', control: {} }, { tag: 'input', type: 'text' }, { tag: 'input', type: 'range' }]) assert.equal(soundOf(el(o)), null)
  assert.deepEqual([soundOf(el({ tag: 'input', type: 'checkbox', checked: true })), soundOf(el({ tag: 'input', type: 'checkbox' })), soundOf(el({ tag: 'input', type: 'radio' }))], ['check', 'tap', 'tap'])
  assert.equal(soundOf(null), null)
})

test('cambiar de pestaña o de apartado no suena: ni existe ese sonido ni suena el toque de las barras', () => {
  assert.deepEqual(Object.keys(RANK), ['tick', 'tap', 'check', 'confirm', 'alert'])
  const root = new URL('../src/', import.meta.url)
  const read = (f) => readFileSync(new URL(f, root), 'utf8')
  for (const f of readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f))) assert.doesNotMatch(read(f), /(?:askSound|\.ask)\('nav'|sound="nav"/, f)
  // Todo lo que cambia de pestaña en la cabecera y la barra inferior, y los controles que cambian de apartado, van en silencio.
  const app = read('App.jsx')
  for (const [nav] of app.matchAll(/<nav [^>]*>/g)) assert.match(nav, /data-sound="off"/)
  for (const t of ['stats', 'profile']) assert.match(app.split(`onClick={() => setTab('${t}')}`)[0].split('<button').at(-1), /data-sound="off"/, t)
  assert.equal(read('components/QuickLinks.jsx').match(/data-sound="off"/g).length, 2)
  for (const [f, label] of [['App.jsx', 'Apartado'], ['components/FinanceView.jsx', 'Sección de finanzas'], ['components/NotesView.jsx', 'Notas o diario'], ['components/sleep/SleepView.jsx', 'Sueño y alarmas'], ['components/finance/Investments.jsx', 'Vista de inversiones']]) assert.match(read(f), new RegExp(`<Segmented [^>]*sound="off"[^>]*label=\\{tr\\('${label}'`), f)
})

test('Ajustes no promete detectar el silencio del equipo', () => {
  assert.match(readFileSync(new URL('../src/components/FeelSettings.jsx', import.meta.url), 'utf8'), /La web no puede saber si tu dispositivo está en silencio/)
})
