// CSP del build y último control antes de subir datos a la nube.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { buildCsp, cspPlugin } from '../csp.js'
import { buildDoc, checkedRow, emptyDoc } from '../src/lib/cloud/document.js'
import { colorOf, DEFAULT_COLOR } from '../src/lib/habits.js'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

test('CSP: sin scripts en línea salvo el del tema, y solo los servidores que la app usa', () => {
  const csp = buildCsp(html, { proxy: 'https://p.ejemplo.workers.dev/x', supabase: 'https://abc.supabase.co' })
  const part = (name) => csp.split('; ').find((d) => d.startsWith(`${name} `))
  assert.match(part('script-src'), /^script-src 'self' 'sha256-[\w+/]+=*'$/)
  assert.equal(part('connect-src'), "connect-src 'self' https://generativelanguage.googleapis.com https://api.groq.com https://api.anthropic.com https://api.coinbase.com https://api.gold-api.com https://api.frankfurter.dev https://api.twelvedata.com https://p.ejemplo.workers.dev https://abc.supabase.co")
  assert.match(buildCsp(html, { prices: 'https://precios.ejemplo.dev/v1' }), /connect-src [^;]* https:\/\/precios\.ejemplo\.dev(?:;|$)/)
  assert.equal(part('default-src'), "default-src 'none'")
  assert.ok(!part('script-src').includes('unsafe'))
  assert.deepEqual([part('img-src'), part('media-src')], ["img-src 'self' data: blob:", 'media-src blob:'])
  // La huella no depende de los saltos de línea con los que git deje el archivo.
  assert.equal(buildCsp(html.replace(/\r?\n/g, '\r\n')), buildCsp(html.replace(/\r\n/g, '\n')))
  const out = cspPlugin({}).transformIndexHtml.handler(html)
  assert.ok(out.indexOf('Content-Security-Policy') < out.indexOf('<script'))
})

test('los servidores de la CSP cubren las direcciones a las que llama el código', () => {
  const dir = new URL('../src/lib/dipas/providers/', import.meta.url)
  const code = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n')
  const called = new Set([...code.matchAll(/'(https:\/\/(?:api\.|generativelanguage\.)[a-z.]+)\//g)].map((m) => m[1]))
  assert.equal(called.size, 3)
  for (const u of called) assert.ok(buildCsp(html).includes(u), u)
})

test('sin HTML sin escapar ni registros de depuración en el código', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir)) : [readFileSync(new URL(e.name, dir), 'utf8')]))
  const code = walk(new URL('../src/', import.meta.url)).join('\n')
  assert.ok(!/dangerouslySetInnerHTML=|\.innerHTML|\beval\(|new Function\(|document\.write|console\.(?:log|debug|info|error|warn)\(/.test(code))
})

test('nada fuera de la lista blanca llega a la nube, aunque falle un paso anterior', () => {
  const doc = emptyDoc()
  assert.equal(checkedRow(doc).app, 'atomdip')
  for (const bad of [{ ...doc, extra: 1 }, { ...doc, dipas: { ...doc.dipas, keys: {} } }, { ...doc, finance: { ...doc.finance, secreto: 1 } }, { ...doc, finance: null }]) assert.throws(() => checkedRow(bad))
  const key = `AIza${'FaKe0_-x'.repeat(4)}abc`
  const leaked = buildDoc({ habits: { habits: [{ id: 'a', name: 'x', freq: { type: 'daily' } }], completions: {} } })
  leaked.habits.habits[0].goal = key
  assert.throws(() => checkedRow(leaked), /clave/)
})

test('un color desconocido (o un nombre de propiedad de Object) usa el de por defecto', () => {
  for (const c of ['constructor', '__proto__', 'red;x', undefined]) assert.equal(colorOf(c), colorOf(DEFAULT_COLOR))
})
