// Idiomas: nada sin traducir, claves y datos que coinciden, y que cambiar de idioma solo cambie lo que se ve.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer, parseAst } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { filesIn, scan } from './i18n-scan.js'
import { addDict, asIn, fmtDec, LANG_KEY, langOf, LANGS, listAnd, pct, tr, trn, trSaved, useDict } from '../src/lib/i18n.js'
import { activityOf, ACTIVITY_IDS, examplesOf } from '../src/lib/activities.js'
import { buildDoc, checkedRow, emptyDoc, parseRow } from '../src/lib/cloud/document.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { fmtMonth } from '../src/lib/dates.js'
import { buildImagePrompt, buildSystemPrompt, buildWebPrompt } from '../src/lib/dipas/prompt.js'
import { forRules } from '../src/lib/dipas/english.js'
import { call as local } from '../src/lib/dipas/providers/local.js'
import { authError, syncError } from '../src/lib/cloud/auth.js'
import { closeFinanceMonth } from '../src/lib/financeStats.js'
import { defaultFinance, formatMoney, validateFinance } from '../src/lib/finance.js'
import { defaultGoals, resolveGoals } from '../src/lib/goals.js'
import { confirms as confirmsPurge, confirmText } from '../src/lib/purge.js'
import { confirms, confirmWord } from '../src/lib/reset.js'
import { closeMonth, defaultStats } from '../src/lib/stats.js'
import { runner } from './helpers.js'

const root = new URL('../', import.meta.url)
const read = (f) => readFileSync(new URL(f, root), 'utf8')
const DICTS = Object.fromEntries(readdirSync(new URL('src/lang/', root)).map((f) => [f.replace('.json', ''), JSON.parse(read(`src/lang/${f}`))]))
const FILES = filesIn('src/').map((f) => [f, scan(f)])
const KEYS = new Map(FILES.flatMap(([, s]) => s.keys.map((k) => [k.key, k])))
for (const [id, dict] of Object.entries(DICTS)) addDict(id, dict)
afterEach(() => useDict('es'))
const en = (fn) => asIn('en', fn)

let server
before(async () => { server = await createServer({ root: new URL('.', root).pathname.replace(/^\/(\w:)/, '$1'), logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' }) })
after(() => server.close())

const signature = (s) => [...s.matchAll(/\{\w+\}|<\/?\d>/g)].map((x) => x[0]).sort().join(' ')

test('cada idioma tiene todas las claves del código, ninguna de sobra, con los mismos datos, etiquetas, plurales y espacios', () => {
  assert.deepEqual(Object.keys(DICTS).sort(), Object.keys(LANGS).filter((x) => x !== 'es').sort())
  assert.ok(KEYS.size > 2000)
  for (const [id, dict] of Object.entries(DICTS)) {
    assert.deepEqual([...KEYS.keys()].filter((k) => !Object.hasOwn(dict, k)), [], `faltan en ${id}`)
    assert.deepEqual(Object.keys(dict).filter((k) => !KEYS.has(k)), [], `sobran en ${id}`)
    for (const [key, text] of Object.entries(dict)) {
      const forms = text.split('|')
      assert.ok(text.trim(), key)
      assert.equal(forms.length, key.includes('|') ? LANGS[id].plurals.length : 1, `plural: ${key}`)
      key.split('|').forEach((k, i) => assert.equal(signature(forms[i] ?? forms.at(-1)), signature(k), `datos: ${key}`))
      assert.deepEqual([text.match(/^\s*/)[0], text.match(/\s*$/)[0]], [key.match(/^\s*/)[0], key.match(/\s*$/)[0]], `espacios: ${key}`)
    }
  }
})

test('cada llamada entrega los datos que su texto pide', () => {
  for (const [file, s] of FILES) for (const k of s.keys) {
    if (!k.params) continue
    for (const x of k.key.matchAll(/\{(\w+)\}|<(\d)>/g)) assert.ok(k.params.has(x[1] ?? x[2]), `${file}:${k.line} falta «${x[1] ?? x[2]}» en ${k.key}`)
  }
})

test('las traducciones no conservan palabras españolas', () => {
  const allowed = /mañana dentista a las 10|¿me alcanza para 400\?|without accents or ñ/g
  for (const [key, text] of Object.entries(DICTS.en)) assert.ok(!/[áéíóúñ¿¡«»]/i.test(text.replace(allowed, '')), `${key} => ${text}`)
})

// ---------- Texto en español sin traducir ----------

// Excepciones, cada una con su motivo. Añadir una es una decisión: si el usuario lo ve, va con tr().
const NOT_SHOWN = [
  [/^src\/sleep\/regions\.js$/, 'códigos de país y zonas horarias IANA; los nombres los pone Intl'],
  [/^src\/lib\/dipas\/(?:local\/|prompt|schemas|tools|history|monthly|debting|goaling|operating|policy|feeding|investing|spending|english|name|media\/)/, 'instrucciones y datos para el modelo, o modo Local (solo español)'],
  [/^src\/lib\/dipas\/providers\/config\.js$|^src\/lib\/assets\.js$/, 'nombres propios (modelos y activos; los metales se traducen al mostrarlos)'],
  [/^src\/lib\/wisdomBank\.js$/, 'banco bilingüe: cada entrada trae su versión en cada idioma, porque una cita no se retraduce (lo vigila wisdom.test.js)'],
  [/^src\/lib\/cursor\.js$/, 'selectores CSS y consultas de medios'],
  [/^src\/lib\/cloud\/config\.js$/, 'errores de instalación, para quien compila'],
]
const LITERALS = new Set([
  'Google', 'Gemini', 'Groq', 'Anthropic', 'Dipas', 'Dipas:', 'Claude', 'Coinbase', 'Twelve Data', 'Frankfurter', 'apikey 0', 'Bearer 0', 'HTTP 0', 'Español', 'English', // nombres propios y técnicos
  'Ctrl K', 'Meta+K', 'Enter', 'Aa', 'matrix(-1 0 0 1 120 0)', 'matrix(-1 0 0 1 64 0)', 'border-danger/40 bg-danger/5', 'border-dipas/50 bg-dipas/5', '0/time_series?symbol=0&interval=1day&start_date=0&end_date=0',
  // Valores guardados o que se comparan: no se traducen, se traduce al mostrarlos
  'Ingreso fijo', 'Ingreso fijo 0', 'Deudas', 'extras', 'carpeta', 'evento', 'hábito', 'hábitos', 'ahorro', 'skate', 'kcal', 'VES', 'meta.0.0.0', '[clave oculta]', '0 (otra versión)', 'BORRAR 0', 'ingreso extra 0', 'ingreso fijo 0',
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo', 'seguridad', 'ayuda', 'sistema', 'usuario', 'perfil', 'socio', 'socios', // DAY_NAMES (modelo y Local) y nombres de usuario reservados
  'Renta / Servicios|sky|needs', 'Comida|teal|needs', 'Transporte|slate|needs', 'Antojos|rose|wants', 'Salidas|violet|wants', 'Ahorro|emerald|savings', 'Inversión|amber|savings', // categorías de una versión antigua
  'atomdip-finanzas-anteriores.json', 'atomdip-respaldo-0.json', // nombres de archivo
  'deseo_impulso', 'ira_friccion', 'miedo_evasion', 'orgullo_rigidez', 'neutralidad_razon', 'pausa', 'respuesta', 'paso', // detonantes y sus temas
  'piloto_automatico', 'reactivo_tenso', 'enfocado_operativo', 'reflexivo_revision', // modos de conciencia
  'foto', 'confirmado', 'sin_cambios', 'finanzas', 'cancelado', 'El usuario canceló la propuesta; 0.', '[Nota de AtomDip: en este turno no hay búsqueda web.]', // para el modelo
])
const CODE = /^let t;onmessage=|^<!DOCTYPE html>/ // un worker y la plantilla del resumen descargable

test('no queda texto en español fuera de tr() en componentes ni en la lógica', () => {
  // Palabras que solo salen en las claves: así se detecta también una suelta y sin acentos («hecho», «gramo»).
  const words = (s) => s.toLowerCase().match(/[a-záéíóúñü]{3,}/g) || []
  const foreign = new Set(Object.values(DICTS.en).flatMap(words))
  const spanish = new Set([...KEYS.keys()].flatMap((k) => words(k.replace(/\{\w+\}/g, ' '))).filter((x) => !foreign.has(x)))
  assert.ok(spanish.has('hecho') && spanish.has('gramo') && spanish.size > 1500)
  const found = []
  for (const [file, s] of FILES) {
    if (NOT_SHOWN.some(([re]) => re.test(file))) continue
    for (const x of [...s.loose, ...s.rest.filter((r) => / o \d/.test(r.text) || words(r.text).some((w) => spanish.has(w)))]) if (!LITERALS.has(x.text.trim()) && !CODE.test(x.text)) found.push(`${file}:${x.line} ${x.text.trim()}`)
  }
  assert.deepEqual([...new Set(found)], [])
})

test('ningún texto queda fijado al cargar el módulo', () => {
  const calls = new Set(['tr', 'trn', 'trx', 'trnx', 'trSaved', 'locale', 'langOf', 'fmtDate', 'fmtDateTime', 'fmtNum', 'dayName', 'listAnd'])
  for (const [file] of FILES) {
    const visit = (n) => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) return n.forEach(visit)
      if (/Function/.test(n.type || '')) return
      assert.ok(!(n.type === 'CallExpression' && calls.has(n.callee.name)), `${file}: ${n.callee?.name}() en el módulo`)
      for (const k in n) if (k !== 'type') visit(n[k])
    }
    visit(parseAst(read(file).replace(/\r\n/g, '\n'), { lang: 'jsx' }).body)
  }
})

test('los textos con enlaces o etiquetas dentro usan trx(), no tr() (saldría «[object Object]»)', () => {
  const walk = (n, on) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach((x) => walk(x, on)); on(n); for (const k in n) if (k !== 'type') walk(n[k], on) }
  const some = (n, is) => { let found = false; walk(n, (x) => { found ||= is(x) }); return found }
  const isJsx = (n) => n.type === 'JSXElement' || n.type === 'JSXFragment'
  for (const [file] of FILES) {
    const code = read(file).replace(/\r\n/g, '\n')
    const body = parseAst(code, { lang: 'jsx' }).body
    const nodes = new Set() // variables y funciones que dan elementos
    walk(body, (n) => { if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && some(n.init, isJsx)) nodes.add(n.id.name) })
    walk(body, (n) => {
      if (n.type !== 'CallExpression' || !['tr', 'trn'].includes(n.callee.name)) return
      const obj = n.arguments[n.callee.name === 'tr' ? 1 : 3]
      const values = obj?.type === 'ObjectExpression' ? obj.properties.map((p) => p.value) : []
      const bad = values.some((v) => some(v, isJsx) || nodes.has(v?.name) || nodes.has(v?.callee?.name))
      assert.ok(!bad, `${file}:${code.slice(0, n.start).split('\n').length}`)
    })
  }
})

// ---------- El cambio ----------

test('español por defecto; al cambiar cambian textos, plurales, listas, fechas, números y dinero, y se vuelve atrás', () => {
  assert.equal(langOf(), 'es')
  const show = () => [tr('Guardar'), trn(1, '{n} día', '{n} días'), trn(2, '{n} día', '{n} días'), listAnd(['a', 'b', 'c']), fmtMonth(new Date(2026, 11, 1)), fmtDec(3.5), pct(85), formatMoney(-120050, 'PEN').replace(/\u00a0/g, ' '), formatMoney(120050, 'EUR').replace(/\u00a0/g, ' '), tr('Diario'), tr('Diario§frecuencia')]
  const es = show()
  assert.deepEqual(es, ['Guardar', '1 día', '2 días', 'a, b y c', 'Diciembre de 2026', '3,5', '85 %', '-S/ 1,200.50', '1200,50 €', 'Diario', 'Diario'])
  assert.deepEqual(en(show), ['Save', '1 day', '2 days', 'a, b and c', 'December 2026', '3.5', '85%', '-S/ 1,200.50', '€1,200.50', 'Journal', 'Daily'])
  assert.deepEqual(show(), es)
  useDict('xx')
  assert.equal(langOf(), 'es')
})

test('una clave que falte se ve en español, nunca vacía', () => assert.equal(en(() => tr('Texto que no existe {x}', { x: 1 })), 'Texto que no existe 1'))

test('los componentes se pintan en el idioma elegido: selector, «Empezar de 0» y consentimiento de la cuenta', async () => {
  const i18n = await server.ssrLoadModule('/src/lib/i18n.js')
  i18n.addDict('en', DICTS.en)
  const html = async (file, name, props) => renderToStaticMarkup(createElement((await server.ssrLoadModule(file))[name], props))
  const pages = async () => [
    await html('/src/components/LanguageSettings.jsx', 'default', {}),
    await html('/src/components/cloud/StartOverModal.jsx', 'default', { cloud: { user: null }, onExport() {}, onClose() {} }),
    await html('/src/components/cloud/AuthForm.jsx', 'default', { cloud: { user: null }, profile: { name: '' }, moneyIn: '' }),
  ]
  try {
    const [lang, reset, auth] = await pages()
    assert.match(lang, /Idioma/)
    assert.match(lang, /Español[\s\S]*English/)
    assert.match(reset, /Se conserva/)
    assert.match(auth, /Contraseña/)
    i18n.useDict('en')
    const english = await pages()
    assert.match(english[0], /Language/)
    assert.match(english[1], /Start over[\s\S]*Erased[\s\S]*Kept/)
    assert.match(english[2], /Password/)
    for (const page of english) assert.ok(!/[áíóúñ¿¡«»]/i.test(page.replace('Español', '')), page.match(/.{40}[áíóúñ¿¡«»].{40}/i)?.[0])
  } finally { i18n.useDict('es') }
})

test('los errores del servidor se traducen y no dicen si una cuenta existe', () => {
  const texts = () => [...['invalid_credentials', 'weak_password', 'over_request_rate_limit', 'otp_expired', 'user_already_exists'].map((code) => authError({ code, status: 400 })), ...['network', 'session', 'quota', 'otro'].map(syncError)]
  const es = texts()
  const english = en(texts)
  assert.equal(es.length, english.length)
  english.forEach((x, i) => { assert.notEqual(x, es[i]); assert.ok(!/[áéíóúñ¿¡]/i.test(x), x) })
  assert.match(english[0], /Incorrect email or password/)
})

// ---------- Lo que se guarda no cambia ----------

const NOW = '2026-12-21'
const habits = { habits: [{ id: 'leer', name: 'Leer', freq: { type: 'daily' }, createdAt: '2026-01-01' }, { id: 'x', name: 'Fumar', freq: { type: 'daily' }, createdAt: '2026-01-01', habitKind: 'quit_strict' }], completions: { '2026-11-03': ['leer'] }, slips: { '2026-11-05': { x: 2 } } }
const money = validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, tags: [{ id: 't', name: 'Comida', block: 'needs', color: 'teal' }], extras: [{ id: 'e', amount: 100000, date: '2026-11-02', description: 'Pago' }], expenses: [{ id: 'g', amount: 90000, date: '2026-11-04', block: 'wants', tag: 'Comida', description: 'Cena' }] })
function used() {
  const ctx = { ...habits, archive: [], purged: null, goals: resolveGoals(defaultGoals(), money, NOW), finance: money, today: NOW }
  let stats = closeMonth(defaultStats(), { ...ctx, stats: defaultStats() }, '2026-11')
  stats = closeFinanceMonth(stats, { ...ctx, stats }, '2026-11')
  for (const list of [stats.closings, stats.financeClosings]) for (const c of Object.values(list)) c.closedAt = 0
  return buildDoc({ habits, finance: money, stats })
}

test('los mismos datos dan el mismo documento, los mismos cierres y la misma fila en cualquier idioma', () => {
  const es = used()
  const other = en(used)
  assert.ok(es.stats.closings['2026-11'].advice.length && es.stats.financeClosings['2026-11'].advice.length)
  assert.deepEqual(other, es)
  assert.deepEqual(en(() => checkedRow(es)), checkedRow(es))
  assert.deepEqual(en(() => parseRow(checkedRow(es))), parseRow(checkedRow(es)))
  assert.deepEqual(en(emptyDoc), emptyDoc())
})

test('los consejos guardados en español se enseñan traducidos, con los nombres del usuario intactos', () => {
  const doc = used()
  const advice = [...doc.stats.closings['2026-11'].advice, ...doc.stats.financeClosings['2026-11'].advice]
  for (const a of advice) for (const text of [a.reason, a.health, ...a.steps].filter(Boolean)) {
    const shown = en(() => trSaved(text))
    assert.notEqual(shown, text)
    assert.ok(!/[áéíóúñ«»]/i.test(shown), shown)
    assert.equal(trSaved(text), text)
  }
  assert.equal(en(() => trSaved('Comprar pan para Lucía')), 'Comprar pan para Lucía')
})

test('la preferencia es de este navegador: no va en el documento y sobrevive a «Empezar de 0» y a quitar los datos', () => {
  const map = new Map([[LANG_KEY, 'en']])
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }
  const l = createLocal(store, () => {})
  l.write(used())
  l.startOver('yo')
  l.forget('yo')
  assert.equal(map.get(LANG_KEY), 'en')
  assert.ok(!JSON.stringify(checkedRow(l.read())).includes('atomdip:lang'))
})

test('las confirmaciones escritas valen en el idioma que se ve y también en español', () => {
  assert.equal(confirmWord(), 'EMPEZAR')
  assert.deepEqual([confirms(' empezar '), confirms('START'), confirms('')], [true, false, false])
  assert.deepEqual([confirmText(2025), confirmsPurge(2025, 'BORRAR 2025'), confirmsPurge(2025, 'BORRAR 2024')], ['BORRAR 2025', true, false])
  en(() => {
    assert.equal(confirmWord(), 'START')
    assert.deepEqual([confirms('start'), confirms('EMPEZAR'), confirms('STAR'), confirms('')], [true, true, false, false])
    assert.deepEqual([confirmText(2025), confirmsPurge(2025, 'DELETE 2025'), confirmsPurge(2025, 'BORRAR 2025'), confirmsPurge(2025, 'DELETE 2024')], ['DELETE 2025', true, true, false])
  })
})

test('los ejemplos en inglés de cada actividad se reconocen, y lo que ya contaba no cambia', () => {
  for (const id of ACTIVITY_IDS) for (const one of en(() => examplesOf(id)).split(', ').filter(Boolean)) assert.equal(activityOf(one), id, `${id}: ${one}`)
  assert.deepEqual(['Read 10 pages', 'Go for a run', 'Walk the dog', 'Watch football', 'Buy a book', 'Clase de tenis', 'Drink more water'].map(activityOf), ['reader', 'athletics', '', '', '', 'tennis', 'hydrate'])
})

// ---------- Dipas ----------

test('las instrucciones piden responder en el idioma elegido; en español son las de siempre', () => {
  const day = new Date(2026, 11, 21)
  for (const build of [() => buildSystemPrompt(day), () => buildWebPrompt(day)]) {
    assert.ok(!/IDIOMA:/.test(build()))
    assert.match(en(build), /IDIOMA: responde siempre en inglés/)
    assert.ok(en(build).startsWith(build().slice(0, 200)))
  }
  assert.notEqual(en(() => buildImagePrompt(day)), buildImagePrompt(day))
})

test('en inglés tampoco se inventan montos ni fechas: solo pasa lo que el usuario escribió', () => {
  const goal = (said, input) => en(() => runner([], forRules(said))('propose_goal', { type: 'saving', title: 'Trip', amount: 500, deadline: '2027-03-01', ...input }))
  assert.equal(goal('I want to save 500 for a trip by March 1').type, 'proposal')
  assert.notEqual(goal('I want to save for a trip by March 1').type, 'proposal')
  assert.notEqual(goal('I want to save 500 for a trip').type, 'proposal')
})

test('el modo Local no finge entender inglés, y en español responde lo mismo con cualquier interfaz', async () => {
  const ask = (text) => local({ messages: [{ role: 'user', text }], env: { today: NOW, habits: [], dialog: { state: null }, tags: [], currency: 'PEN', fixedIncomes: [], investments: [], debts: [], recent: [], userText: text } })
  const plain = (r) => ({ ...r, toolCalls: r.toolCalls.map(({ name, input }) => ({ name, input })) }) // sin el id de cada llamada
  const spanish = await ask('mañana dentista a las 10')
  useDict('en')
  const no = await ask('I have the dentist tomorrow at 10')
  assert.match(no.text, /only understands Spanish/)
  assert.deepEqual(no.toolCalls, [])
  assert.deepEqual(plain(await ask('mañana dentista a las 10')), plain(spanish))
  assert.equal(spanish.toolCalls.length, 1)
})

// ---------- Instalación ----------

test('cada idioma tiene su manifest, con lo mismo salvo los textos, y el service worker guarda los diccionarios', () => {
  const base = JSON.parse(read('public/manifest.webmanifest'))
  for (const id of Object.keys(DICTS)) {
    const other = JSON.parse(read(`public/manifest.${id}.webmanifest`))
    assert.equal(other.lang, id)
    assert.notEqual(other.description, base.description)
    assert.deepEqual([other.id, other.start_url, other.scope, other.icons.map((i) => i.src)], [base.id, base.start_url, base.scope, base.icons.map((i) => i.src)])
    assert.ok(read('public/sw.js').includes(`manifest.${id}.webmanifest`))
    assert.ok(read('src/lib/useLang.js').includes(`../lang/${id}.json'`))
  }
})
