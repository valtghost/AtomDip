// Carga: cuánto se descarga para ver Hoy, qué queda aparte y qué guarda el service worker. Compila la app de verdad en una carpeta temporal.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { entryOf } from '../src/lib/version.js'

// Tope en kB comprimidos. Está algo por encima de lo que pesa hoy (247 y 17). Si salta, antes de subirlo mira si lo nuevo puede ir en components/later.jsx.
const MAX = { js: 265, css: 19 }
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

let out
before(async () => {
  process.env.NODE_ENV = 'production'
  out = mkdtempSync(join(tmpdir(), 'atomdip-'))
  await build({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } })
})
after(() => { rmSync(out, { recursive: true, force: true }) })

const read = (f) => readFileSync(join(out, f), 'utf8')
const kB = (names) => names.reduce((n, f) => n + gzipSync(read(f)).length, 0) / 1000
const firstOf = (ext) => [...read('index.html').matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((m) => m[1]).filter((f) => f.endsWith(ext))

test('presupuesto: lo que hace falta para ver Hoy no crece sin querer', () => {
  const [js, css] = [kB(firstOf('.js')), kB(firstOf('.css'))]
  assert.ok(js > 50 && js <= MAX.js, `JavaScript inicial: ${js.toFixed(1)} kB comprimidos (tope ${MAX.js})`)
  assert.ok(css > 5 && css <= MAX.css, `CSS inicial: ${css.toFixed(1)} kB comprimidos (tope ${MAX.css})`)
})

test('aparte: proveedores de IA, reglas del modo Local, vistas, Supabase y el banco de frases no van en lo inicial', () => {
  const first = firstOf('.js').map(read).join('\n')
  const rest = readdirSync(join(out, 'assets')).filter((f) => f.endsWith('.js') && !firstOf('.js').includes(`assets/${f}`)).map((f) => read(`assets/${f}`)).join('\n')
  for (const only of ['generativelanguage.googleapis.com/v1', 'propose_food_profile', 'GoTrueClient', 'card calendar-scroll', 'proverbs-diligent']) {
    assert.ok(!first.includes(only), `${only} está en lo inicial`)
    assert.ok(rest.includes(only), `${only} no está en ninguna parte`)
  }
})

test('nada crítico espera a una descarga: alarmas, temporizadores, registrar el despertar y elegir los datos al sincronizar', () => {
  const app = src('src/App.jsx')
  const later = src('src/components/later.jsx')
  for (const f of ['sleep/AlarmRing', 'sleep/NightModal', 'HabitTimer', 'cloud/ChoiceModal', 'cloud/RecoveryModal']) {
    assert.match(app, new RegExp(`from './components/${f}\\.jsx'`), f)
    assert.ok(!later.includes(`${f}.jsx`), f)
  }
})

test('service worker: la lista de la versión es exactamente lo que se publicó', () => {
  const info = JSON.parse(/const BUILD = (\{.*\})/.exec(read('sw.js'))[1])
  assert.deepEqual(info.assets, readdirSync(join(out, 'assets')).sort())
  assert.match(info.id, /^[0-9a-f]{12}$/)
  assert.equal(`./${info.entry}`, entryOf(read('index.html')))
})

// ---------- Comportamiento de public/sw.js con cachés simuladas ----------
const key = (x) => new URL(x.url || x, 'https://x.test/').href
function worker(info, { stores = new Map(), files = {}, offline = () => false, onFetch } = {}) {
  const on = {}
  const put = (map) => ({
    put: async (k, r) => void map.set(key(k), r), match: async (k, o) => { assert.ok(o?.ignoreVary); return map.get(key(k))?.clone() },
  })
  const caches = {
    open: async (n) => { if (!stores.has(n)) stores.set(n, new Map()); return put(stores.get(n)) },
    keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
    match: async (k, o) => { assert.ok(o?.ignoreVary); for (const map of stores.values()) { const hit = map.get(key(k)); if (hit) return hit.clone() } },
  }
  const asked = []
  const fetch = async (req) => {
    const url = key(req)
    asked.push(url)
    await onFetch?.(url)
    if (offline()) throw new TypeError('sin red')
    const body = Object.entries(files).find(([f]) => key(f) === url)?.[1]
    return body == null ? new Response('no', { status: 404 }) : new Response(body)
  }
  const self = { addEventListener: (t, fn) => { on[t] = fn }, skipWaiting: async () => {}, clients: { claim: async () => {} }, location: { origin: 'https://x.test' } }
  new Function('self', 'caches', 'fetch', src('public/sw.js').replace(/const BUILD = \{.*\}/, () => `const BUILD = ${JSON.stringify(info)}`))(self, caches, fetch)
  const run = (type) => { let p; on[type]({ waitUntil: (x) => { p = x } }); return p }
  const get = (url, mode = 'cors') => { let p; on.fetch({ request: { method: 'GET', url: key(url), mode }, respondWith: (x) => { p = x } }); return p }
  return { stores, asked, run, get }
}
const shell = (entry) => ({ './': `<script src="./${entry}">`, './index.html': `<script src="./${entry}">`, './manifest.webmanifest': '{}', './manifest.en.webmanifest': '{}', './icons/icon.svg': 's', './icons/icon-192.png': 'a', './icons/icon-512.png': 'b' })
const V1 = { id: 'v1', entry: 'assets/index-1.js', assets: ['index-1.js', 'Finance-1.js', 'same-0.js'] }
const V2 = { id: 'v2', entry: 'assets/index-2.js', assets: ['index-2.js', 'Finance-2.js', 'same-0.js'] }
const filesOf = (v) => ({ ...shell(v.entry), ...Object.fromEntries(v.assets.map((a) => [`./assets/${a}`, `// ${a}`])) })

test('service worker: guarda la versión entera; con algo que falta o un index.html de otra versión, no instala nada', async () => {
  const ok = worker(V1, { files: filesOf(V1) })
  await ok.run('install')
  assert.equal(ok.stores.get('atomdip-v1').size, 7 + 3)
  const { './assets/Finance-1.js': _gone, ...missing } = filesOf(V1)
  for (const files of [missing, { ...filesOf(V1), ...shell(V2.entry) }]) {
    const bad = worker(V1, { files })
    await assert.rejects(bad.run('install'))
    assert.equal(bad.stores.size, 0)
  }
})

test('service worker: al instalarse pide las partes de dos en dos, para no dejar en cola lo que la página necesita', async () => {
  const v = { id: 'v9', entry: 'assets/i.js', assets: ['i.js', ...Array.from({ length: 9 }, (_, i) => `p${i}.js`)] }
  let [now, most] = [0, 0]
  const w = worker(v, { files: filesOf(v), onFetch: async (url) => { if (!url.includes('/assets/')) return; most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 1)); now-- } })
  await w.run('install')
  assert.equal(most, 2)
  assert.equal(w.stores.get('atomdip-v9').size, 7 + 10)
})

test('service worker: al actualizar, la pestaña antigua sigue teniendo sus partes; se borran las versiones viejas y solo las de AtomDip', async () => {
  const stores = new Map([['otra-app', new Map()], ['atomdip-v5', new Map()], ['atomdip-a', new Map()]])
  await worker(V1, { stores, files: filesOf(V1) }).run('install')
  let off = false
  const next = worker(V2, { stores, files: filesOf(V2), offline: () => off })
  await next.run('install')
  assert.ok(!next.asked.includes(key('./assets/same-0.js'))) // no cambió: no se vuelve a descargar
  await next.run('activate')
  assert.deepEqual([...stores.keys()], ['otra-app', 'atomdip-a', 'atomdip-v1', 'atomdip-v2'])
  off = true
  assert.equal(await (await next.get('./assets/Finance-1.js')).text(), '// Finance-1.js')
  assert.equal(await (await next.get('./assets/Finance-2.js')).text(), '// Finance-2.js')
  assert.match(await (await next.get('./', 'navigate')).text(), /index-2\.js/)
})

test('service worker: con red manda la página publicada, y nada se guarda por el camino', async () => {
  const w = worker(V1, { files: { ...filesOf(V1) } })
  await w.run('install')
  const before = w.stores.get('atomdip-v1').size
  const files = filesOf(V2)
  const now = worker(V1, { stores: w.stores, files })
  assert.match(await (await now.get('./index.html', 'navigate')).text(), /index-2\.js/)
  await now.get('./assets/Finance-2.js')
  assert.equal(w.stores.get('atomdip-v1').size, before)
})
