// Sincronización de lo nuevo: metas, notas, diario, resúmenes, año archivado y moneda de la cuenta.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY, createLocal, META_KEY } from '../src/lib/cloud/local.js'
import { buildDoc, changedSections, checkedRow, parseRow, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { checkCredentials } from '../src/lib/cloud/auth.js'
import { confirmText, purgeYear } from '../src/lib/purge.js'
import { yearFile } from '../src/lib/yearActions.js'
import { closeMonth, defaultStats, shiftDay } from '../src/lib/stats.js'
import { closeFinanceMonth } from '../src/lib/financeStats.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { createGoal, defaultGoals, settleGoal } from '../src/lib/goals.js'
import { deleteNote, saveEntry, saveNote } from '../src/lib/notes.js'
import { validateData } from '../src/lib/useStore.js'

const TODAY = '2027-01-20'

function cloud() {
  const rows = new Map()
  return {
    rows, writes: 0,
    async head(uid) { const r = rows.get(uid); return r ? { version: r.version, schema_version: r.schema_version } : null },
    async fetch(uid) { return structuredClone(rows.get(uid) || null) },
    async write(uid, doc, version, prev) {
      if ((rows.get(uid)?.version ?? null) !== prev) return false
      rows.set(uid, { data: JSON.parse(JSON.stringify(toRow(doc))), version, schema_version: SCHEMA, updated_at: '' })
      this.writes++
      return true
    },
    doc: (uid) => parseRow(structuredClone(rows.get(uid).data)),
  }
}

function browser(net) {
  const map = new Map()
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const b = {
    map, local: createLocal(store, () => {}),
    edit(fn) { b.local.write(fn(b.local.read())) },
    async login(uid = 'ana', meta) { map.set(AUTH_KEY, JSON.stringify({ user: { id: uid, email: 'a@x.co', user_metadata: meta } })); b.engine.setUser(uid); await b.engine.sync() },
    kind: () => (b.engine.state.phase === 'choice' ? b.engine.state.choice.kind : null),
    sync: () => b.engine.sync(),
  }
  b.engine = createEngine({ remote: net, local: b.local, canApply: () => true, timers: { setTimeout: () => 0, clearTimeout() {} } })
  return b
}

function yearDoc() {
  const days = []
  for (let k = '2026-11-01'; k <= TODAY; k = shiftDay(k, 1)) days.push(k)
  const habits = validateData({ habits: [{ id: 'leer', name: 'Leer', freq: { type: 'daily' }, createdAt: '2026-11-01' }], completions: Object.fromEntries(days.map((d) => [d, ['leer']])) })
  const finance = validateFinance({ ...defaultFinance(), extras: [{ id: 'x1', amount: 5000, date: '2026-12-02', description: 'extra' }, { id: 'x2', amount: 7000, date: '2027-01-02', description: 'extra' }], expenses: [{ id: 'g', amount: 1000, date: '2026-12-05', block: 'needs' }] })
  let stats = defaultStats()
  for (const m of ['2026-11', '2026-12']) stats = closeMonth(stats, { ...habits, today: TODAY }, m, { now: 1 })
  stats = closeFinanceMonth(stats, { finance, today: TODAY }, '2026-12', { now: 1 })
  return buildDoc({ habits, finance, stats })
}
const purge = (doc) => purgeYear(doc, { year: 2026, today: TODAY, file: yearFile(doc, 2026, TODAY).text, confirm: confirmText(2026), now: 5 })

async function pair(doc = yearDoc()) {
  const net = cloud()
  const [a, b] = [browser(net), browser(net)]
  a.local.write(doc)
  await a.login()
  await a.engine.resolve('local')
  await b.login()
  assert.deepEqual([a.engine.state.phase, b.engine.state.phase], ['synced', 'synced'])
  return { net, a, b }
}
const oldMarks = (doc) => Object.keys(doc.habits.completions).filter((k) => k < '2027').length

test('metas y notas de dos dispositivos se unen solas, sin preguntar ni perder nada', async () => {
  let s = createGoal(defaultGoals(), { title: 'Correr', type: 'saving', amount: 100, targetDate: '2027-06-01' }, { today: '2027-01-02', now: 1 })
  const id = s.items[0].id
  const { net, a, b } = await pair(buildDoc({ goals: s, notes: saveNote({ notes: [], journal: {} }, { title: 'Lista', body: 'uno' }, 1) }))
  const nid = a.local.read().notes.notes[0].id
  a.edit((d) => ({ ...d, goals: settleGoal(d.goals, id, 'dropped', TODAY, 10), notes: saveEntry(saveNote(d.notes, { id: nid, body: 'de A' }, 10), TODAY, { good: 'mañana', adjust: '' }, TODAY, 10) }))
  b.edit((d) => ({ ...d, goals: createGoal(d.goals, { title: 'Leer', type: 'saving', amount: 100, targetDate: '2027-02-01' }, { today: TODAY, now: 11 }), notes: saveEntry(saveNote(d.notes, { id: nid, body: 'de B' }, 11), TODAY, { good: 'noche', adjust: '' }, TODAY, 11) }))
  await a.sync(); await b.sync(); await a.sync()
  assert.deepEqual([a.kind(), b.kind()], [null, null])
  assert.deepEqual(a.local.read(), b.local.read())
  const d = net.doc('ana')
  assert.deepEqual(d.goals.items.map((g) => [g.title, g.state, g.targetDate]).sort(), [['Correr', 'dropped', '2027-06-01'], ['Leer', 'open', '2027-02-01']])
  assert.deepEqual(d.notes.notes.map((n) => n.body).sort(), ['de A', 'de B'])
  assert.match(d.notes.journal[TODAY].good, /mañana.*noche/)
  // Borrar una nota en un lado, con otro cambio en el otro, no la resucita.
  a.edit((x) => ({ ...x, notes: deleteNote(x.notes, nid) }))
  b.edit((x) => ({ ...x, notes: saveNote(x.notes, { title: 'Otra' }, 20) }))
  await a.sync(); await b.sync(); await a.sync()
  assert.ok(!net.doc('ana').notes.notes.some((n) => n.id === nid))
  assert.ok(net.doc('ana').notes.notes.some((n) => n.title === 'Otra'))
  const writes = net.writes
  await a.sync(); await b.sync()
  assert.equal(net.writes, writes)
})

test('archivar llega al otro dispositivo, que guarda copia, y nadie lo resucita', async () => {
  const { net, a, b } = await pair()
  a.local.write(purge(a.local.read()))
  await a.sync(); await b.sync(); await a.sync()
  assert.deepEqual([a.kind(), b.kind()], [null, null])
  assert.deepEqual(b.local.read(), a.local.read())
  assert.equal(oldMarks(net.doc('ana')), 0)
  assert.equal(net.doc('ana').years.summaries[2026].finance.income, 5000)
  assert.ok(b.local.backups('ana').some((x) => x.reason === 'purge'))
})

test('otro dispositivo con cambios de este año: se queda con el archivado y con lo suyo', async () => {
  const { net, a, b } = await pair()
  b.edit((d) => ({ ...d, finance: { ...d.finance, extras: [...d.finance.extras, { id: 'nuevo', amount: 900, date: '2027-01-19', description: 'de B', createdAt: 0 }] } }))
  a.local.write(purge(a.local.read()))
  await a.sync(); await b.sync()
  if (b.kind()) { assert.equal(b.kind(), 'conflict'); assert.deepEqual(b.engine.state.choice.sections, ['finance']); await b.engine.resolve('local') }
  await a.sync()
  for (const d of [a.local.read(), b.local.read(), net.doc('ana')]) {
    assert.equal(oldMarks(d), 0)
    assert.deepEqual(d.finance.extras.map((x) => x.id).sort(), ['nuevo', 'x2'])
    assert.equal(d.finance.purged.to, '2026-12-31')
  }
})

test('otro dispositivo con un movimiento del año archivado que no estaba en el archivo: no se borra solo', async () => {
  const { net, a, b } = await pair()
  b.edit((d) => ({ ...d, finance: { ...d.finance, expenses: [...d.finance.expenses, { id: 'tarde', amount: 300, date: '2026-12-30', description: 'tarde', block: 'wants', tag: '', createdAt: 0 }] } }))
  a.local.write(purge(a.local.read()))
  await a.sync(); await b.sync()
  assert.equal(b.kind(), 'conflict')
  assert.ok(b.local.read().finance.expenses.some((x) => x.id === 'tarde'))
  await b.engine.resolve('local')
  await a.sync()
  assert.ok(net.doc('ana').finance.expenses.some((x) => x.id === 'tarde'))
  assert.deepEqual(a.local.read(), b.local.read())
})

test('archivado sin conexión mientras otro cambiaba ese año: se anula solo, sin perder nada de ninguno', async () => {
  const { net, a, b } = await pair()
  b.edit((d) => ({ ...d, habits: { ...d.habits, completions: { ...d.habits.completions, '2026-12-20': [] } }, finance: { ...d.finance, expenses: [...d.finance.expenses, { id: 'tarde', amount: 300, date: '2026-12-30', description: 'tarde', block: 'wants', tag: '', createdAt: 0 }] } }))
  a.local.write(purge(a.local.read())) // sin saber que B ya cambió
  await b.sync(); await a.sync()
  if (a.kind()) await a.engine.resolve('cloud')
  await b.sync(); await a.sync()
  const d = net.doc('ana')
  assert.ok(d.finance.expenses.some((x) => x.id === 'tarde') && d.finance.expenses.some((x) => x.id === 'g'))
  assert.ok(oldMarks(d) > 50)
  assert.deepEqual([d.finance.purged, d.habits.purged], [undefined, undefined])
  assert.deepEqual(a.local.read().finance, b.local.read().finance)
})

test('ficha y fila de la versión 9: lo nuevo empieza vacío, no cuenta como cambio y no se pregunta', async () => {
  const { net, a } = await pair()
  const row = net.rows.get('ana')
  for (const s of ['goals', 'notes', 'years']) delete row.data[s]
  row.schema_version = 9
  const meta = JSON.parse(a.map.get(META_KEY))
  for (const s of ['goals', 'notes', 'years']) delete meta.prints[s]
  delete meta.stamps; delete meta.purged
  a.map.set(META_KEY, JSON.stringify({ ...meta, schema: 9 }))
  assert.deepEqual(changedSections(a.local.read(), meta), [])
  a.edit((d) => ({ ...d, notes: saveNote(d.notes, { title: 'Primera' }, 1) }))
  await a.sync()
  assert.equal(a.engine.state.phase, 'synced')
  assert.equal(net.doc('ana').notes.notes.length, 1)
  assert.equal(net.rows.get('ana').schema_version, SCHEMA)
})

test('moneda de la cuenta: obligatoria al crearla; se aplica si no hay montos y nunca convierte los que hay', async () => {
  const form = { email: 'a@x.co', password: 'Abcdefg1!', repeat: 'Abcdefg1!' }
  assert.match(checkCredentials(form, 'signup'), /moneda/)
  assert.match(checkCredentials({ ...form, currency: 'ZZZZ' }, 'signup'), /moneda/)
  assert.equal(checkCredentials({ ...form, currency: 'USD' }, 'signup'), '')
  assert.equal(checkCredentials(form, 'signin'), '')

  const net = cloud()
  const a = browser(net)
  await a.login('nueva', { currency: 'USD' })
  assert.deepEqual([a.kind(), a.local.read().finance.currency, net.doc('nueva').finance.currency], [null, 'USD', 'USD'])
  assert.equal(a.local.read().finance.currencySet, true) // ya la eligió: no se vuelve a preguntar
  const b = browser(net)
  await b.login('nueva', { currency: 'USD' })
  assert.deepEqual([b.kind(), b.local.read().finance.currency], [null, 'USD'])

  const c = browser(cloud()) // ya usaba la app en soles
  c.edit((d) => ({ ...d, finance: { ...d.finance, extras: [{ id: 'x', amount: 100, date: '2026-12-01', description: '', createdAt: 0 }] } }))
  await c.login('otra', { currency: 'USD' })
  await c.engine.resolve('local')
  assert.deepEqual([c.local.read().finance.currency, c.local.read().finance.extras[0].amount], ['PEN', 100])

  for (const currency of [undefined, 'zz', '<b>', 5]) { // sin moneda válida: como hasta ahora
    const d = browser(cloud())
    await d.login('x', { currency })
    assert.equal(d.local.read().finance.currency, 'PEN')
  }
})

test('texto que Postgres rechaza (nulo, emoji cortado) se limpia antes de subir', () => {
  const half = '😀'.slice(0, 1)
  const doc = buildDoc({ notes: { notes: [{ id: 'n', title: `a\u0000b${half}`, body: '😀 bien' }], journal: {} }, habits: { habits: [{ id: `h${half}`, name: `x${half}`, freq: { type: 'daily' } }], completions: { '2026-12-01': [`h${half}`] } } })
  const text = JSON.stringify(checkedRow(doc))
  assert.ok(!/\\u0000|\\ud[89a-f]/i.test(text))
  assert.equal(doc.notes.notes[0].body, '😀 bien')
  assert.equal(doc.habits.completions['2026-12-01'][0], doc.habits.habits[0].id)
})
