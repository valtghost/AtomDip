// «Empezar de 0»: qué se borra, qué se conserva y que nada de antes del corte vuelva ni sume XP (dos dispositivos, copias, respaldos).
import test from 'node:test'
import assert from 'node:assert/strict'
import { confirms, createStartOver, ERASED, KEPT, startOver } from '../src/lib/reset.js'
import { epochOf, healReset, mergeReset, validateReset } from '../src/lib/epoch.js'
import { buildDoc, emptyDoc, isEmptyDoc, parseRow, SCHEMA, SECTIONS, toRow } from '../src/lib/cloud/document.js'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY, BACKUPS_KEY, createLocal, META_KEY } from '../src/lib/cloud/local.js'
import { defaultProfile, importProfile, mergeProfile, setName, setPhoto, validateProfile } from '../src/lib/profile.js'
import { profileOf, totalXp } from '../src/lib/progress.js'
import { createGoal, defaultGoals, resolveGoals, settleGoal } from '../src/lib/goals.js'
import { createInvestment, defaultInvestments } from '../src/lib/investments.js'
import { addItems, defaultFood, setBase } from '../src/lib/food.js'
import { createDebt, defaultDebts } from '../src/lib/debts.js'
import { defaultNotes, saveEntry, saveNote } from '../src/lib/notes.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { closeMonth, defaultStats, shiftDay } from '../src/lib/stats.js'
import { closeFinanceMonth } from '../src/lib/financeStats.js'
import { statsForCard } from '../src/lib/social/card.js'
import { LEGACY_KEY } from '../src/lib/financeStorage.js'
import { PRICES_KEY } from '../src/lib/prices.js'
import { SUSPECT_KEY } from '../src/lib/cloud/suspect.js'

const TODAY = '2026-12-21'
const KEY = `AIza${'FaKe0_-x'.repeat(4)}abc`
const webp = `data:image/webp;base64,${Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), Buffer.alloc(60)]).toString('base64')}`
const days = (from, to) => { const out = []; for (let k = from; k <= to; k = shiftDay(k, 1)) out.push(k); return out }
const level = (doc, today = TODAY) => totalXp(profileOf(doc, resolveGoals(doc.goals, doc.finance, today), today), 0, today)

// Un año de uso con algo en todas las secciones.
function rich() {
  const habits = { habits: [{ id: 'leer', name: 'Leer', freq: { type: 'daily' }, createdAt: '2026-01-01' }, { id: 'x', name: 'Fumar', freq: { type: 'daily' }, createdAt: '2026-01-01', habitKind: 'quit_strict' }], completions: Object.fromEntries(days('2026-01-01', TODAY).map((d) => [d, ['leer']])), archive: [{ id: 'viejo', name: 'Viejo', freq: { type: 'daily' }, createdAt: '2026-01-01', to: '2026-02-01' }], slips: { '2026-03-01': { x: 1 } } }
  let finance = validateFinance({ ...defaultFinance(), currency: 'USD', currencySet: true, budgetSplit: { needs: 60, wants: 20, savings: 20 }, fixedIncomes: [{ id: 'fi', name: 'Sueldo', amount: 100000, day: 1, active: true, startDate: '2026-11-01', createdAt: 1 }], fixedExpenses: [{ id: 'fe', name: 'Netflix', amount: 3000, block: 'wants', tag: 'ocio', day: 5, active: true, startDate: '2026-11-01', createdAt: 1, sub: { every: 'month' } }], extras: [{ id: 'ex', amount: 5000, date: '2026-11-02', description: 'Venta', createdAt: 1 }], expenses: [{ id: 'ga', amount: 2000, date: '2026-11-03', block: 'needs', tag: 'comida', description: 'Pan', createdAt: 1 }] })
  let goals = createGoal(defaultGoals(), { title: 'Libro', type: 'habits', habitIds: ['leer'], targetDate: '2026-12-31' }, { habits: habits.habits, today: '2026-11-01', now: 1 })
  goals = settleGoal(goals, goals.items[0].id, 'done', '2026-12-10', 2)
  const debts = createDebt(defaultDebts(), { name: 'Laptop', principal: 120000, currency: 'USD', interestRate: 0, ratePeriod: 'annual', installmentsTotal: 12, installmentsPaid: 0, nextDueDate: '2027-01-15', debtType: 'bad' }, { finance, now: 1, id: 'd1' })
  const investments = createInvestment(defaultInvestments(), { name: 'Oro', assetType: 'gold', buyDate: '2026-11-01', costBasis: 10000 }, { finance, today: TODAY, now: 1, id: 'oro' })
  let stats = { ...defaultStats(), closingDay: 'last', best: 300 }
  const live = { ...habits, purged: null, goals: resolveGoals(goals, finance, TODAY), finance, today: TODAY, stats }
  stats = closeMonth({ ...stats }, live, '2026-11')
  stats = closeFinanceMonth(stats, { ...live, stats }, '2026-11')
  const notes = saveEntry(saveNote(defaultNotes(), { title: 'Nota', body: 'texto' }, 5), TODAY, { good: 'bien', adjust: '' }, TODAY, 6)
  const years = { summaries: {}, seen: { 2025: { summary: '2026-01-02' } } }
  let profile = validateProfile({ ...defaultProfile(), badges: { gym: '2026-05-31' }, xp: { '2026-04': { d: 500, c: 100 } }, focus: ['2026-12-01'] })
  profile = setName(setPhoto(profile, webp, 10), 'Quilla', 11)
  const food = addItems(setBase(defaultFood(), { goal: 'cut', weight: 70, activity: 'light' }, TODAY, 7), TODAY, [{ name: 'Ceviche', kcal: 250, protein: 30 }], TODAY, 8)
  return buildDoc({ food, habits, finance, goals, debts, investments, stats, notes, years, profile, look: { baseMode: 'dark', neonMode: 'off', themeId: 'nordic-steel', at: 9, baseAt: 9 }, dipas: { settings: { v: 3, provider: 'gemini' }, messages: [{ id: 'm', role: 'user', text: 'hola', ts: 1 }] } })
}
const RICH = rich()

test('borra calendario, finanzas, inversiones, deudas, metas y cierres; conserva perfil y preferencias', () => {
  assert.ok(RICH.goals.items.length && RICH.debts.items.length && RICH.investments.items.length && RICH.stats.closings['2026-11'] && RICH.stats.financeClosings['2026-11'])
  const before = level(RICH)
  assert.ok(before.level > 1)
  const out = startOver(RICH, { today: TODAY, now: 100 })
  assert.deepEqual(out.habits, emptyDoc().habits)
  const f = defaultFinance()
  assert.deepEqual(out.finance, { ...f, currency: 'USD', currencySet: true, budgetSplit: { needs: 60, wants: 20, savings: 20 } })
  for (const s of ['goals', 'debts', 'investments', 'years']) assert.deepEqual(out[s], emptyDoc()[s], s)
  assert.deepEqual([out.stats.best, out.stats.closings, out.stats.financeClosings, out.stats.closingDay], [0, {}, undefined, 'last'])
  assert.deepEqual([out.dipas.messages, out.dipas.provider, out.look], [[], 'gemini', RICH.look])
  assert.deepEqual(out.notes, RICH.notes)
  assert.deepEqual([Object.keys(RICH.food.days), out.food], [[TODAY], defaultFood()])
  assert.deepEqual([out.profile.photo, out.profile.name, out.profile.xp, out.profile.goals, out.profile.focus], [RICH.profile.photo, RICH.profile.name, {}, {}, []])
  // También las ganadas y aún sin guardar (lectura, inquebrantable).
  assert.ok(out.profile.badges.gym && out.profile.badges.reader && out.profile.badges.unbreakable)
  assert.deepEqual([...out.profile.reset.kept].sort(), Object.keys(out.profile.badges).sort())
  const now = level(out)
  assert.deepEqual([now.level, now.xp], [1, 0])
  // Perfil público: nivel y racha al mínimo, insignias intactas.
  assert.deepEqual(statsForCard({ level: now, streak: 0, badges: out.profile.badges, today: TODAY }), { level: 1, streak: 0, badges: statsForCard({ level: before, streak: 0, badges: out.profile.badges, today: TODAY }).badges })
  assert.deepEqual(startOver(RICH, { today: TODAY, notes: true }).notes, defaultNotes())
  // Va y vuelve de la nube igual, y otra vez sube la época.
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(toRow(out)))), buildDoc({ ...out, dipas: { settings: { v: 3, provider: 'gemini' }, messages: [] } }))
  assert.equal(epochOf(startOver(out, { today: TODAY }).profile), 2)
  assert.deepEqual(startOver(out, { today: TODAY }).profile.badges, out.profile.badges)
})

test('el diálogo no se queda atrás: toda sección del documento está decidida', () => {
  assert.deepEqual(SECTIONS, ['habits', 'finance', 'dipas', 'stats', 'look', 'goals', 'notes', 'years', 'investments', 'debts', 'profile', 'food', 'sleep'])
  assert.deepEqual(Object.keys(startOver(RICH, { today: TODAY })).sort(), [...SECTIONS].sort())
  assert.ok(ERASED.length && KEPT.length)
  assert.ok(confirms(' empezar ') && !confirms('empeza') && !confirms(''))
})

test('la XP vuelve a empezar: lo nuevo suma, lo importado de antes no', () => {
  const zero = startOver(RICH, { today: TODAY })
  const end = '2027-02-10'
  const fresh = { ...zero, habits: { habits: [{ id: 'n', name: 'Gym', freq: { type: 'daily' }, goal: '', color: 'sky', createdAt: TODAY }], completions: Object.fromEntries(days(TODAY, '2027-02-09').map((d) => [d, ['n']])) } }
  const got = level(fresh, end)
  assert.ok(got.parts.days >= 51 * 20, String(got.parts.days))
  assert.equal(got.parts.badges, 0) // gym ya se tenía
  // Respaldo viejo importado a propósito: datos sí, XP no (ni cierres, metas o insignias de entonces).
  const old = { ...RICH, profile: importProfile(zero.profile, RICH.profile) }
  assert.equal(epochOf(old.profile), 1)
  assert.equal(level(old, '2026-12-22').xp, 0)
  assert.equal(level(old, '2026-12-23').parts.closings + level(old, '2026-12-23').parts.goals + level(old, '2026-12-23').parts.badges, 0)
  assert.equal(old.habits.habits.length, 2)
  // Cerrar ahora el ciclo del corte con lo importado tampoco da nada.
  const closed = { ...old, stats: closeMonth(old.stats, { ...old.habits, archive: [], slips: {}, stats: old.stats, finance: old.finance, goals: old.goals, today: '2027-01-02' }, '2026-12') }
  assert.equal(level(closed, '2027-01-02').parts.closings, 0)
})

test('perfiles: manda la época mayor en cualquier orden, sin perder insignias, foto ni nombre', () => {
  const zero = startOver(RICH, { today: TODAY }).profile
  const stale = setName({ ...RICH.profile, badges: { ...RICH.profile.badges, swim: '2026-08-31' }, xp: { '2026-12': { d: 600 } } }, 'Otro', 99)
  for (const m of [mergeProfile(zero, stale), mergeProfile(stale, zero)]) {
    assert.deepEqual([m.xp, m.goals, m.focus, m.name.text, m.photo.data], [{}, {}, [], 'Otro', webp])
    assert.ok(m.badges.swim && m.reset.kept.includes('swim'))
    assert.equal(totalXp(m, 0, TODAY).xp, 0)
    assert.deepEqual(mergeProfile(m, stale), m) // repetirlo da lo mismo
  }
  const a = { n: 1, day: '2026-12-20', at: 5, notes: 0, kept: ['gym'] }
  const b = { n: 1, day: '2026-12-22', at: 7, notes: 1, kept: ['swim'] }
  assert.deepEqual(validateReset(mergeReset(a, b)), validateReset(mergeReset(b, a)))
  assert.deepEqual(validateReset(mergeReset(a, b)), { n: 1, day: '2026-12-20', at: 5, notes: 1, kept: validateReset({ n: 1, kept: ['gym', 'swim'] }).kept })
  assert.equal(validateReset({ n: -1, day: 'x' }), undefined)
  // Un respaldo de una época mayor no cambia la de aquí (haría que esta cuenta descartara la nube).
  const guest = validateProfile({ ...defaultProfile(), xp: { '2026-10': { d: 100 } } })
  assert.equal(epochOf(importProfile(guest, zero)), 0)
  assert.equal(importProfile(guest, zero).xp['2026-10'].d, 100)
  const restored = importProfile(defaultProfile(), zero)
  assert.deepEqual([epochOf(restored), totalXp(restored, 0, TODAY).xp, Object.keys(restored.badges).length], [0, 0, Object.keys(zero.badges).length])
})

test('reloj adelantado al empezar de 0: el corte vuelve a hoy y la XP no se queda bloqueada', () => {
  const p = startOver(RICH, { today: '2030-01-01' }).profile
  const ok = healReset(p, TODAY)
  assert.equal(ok.reset.day, TODAY)
  assert.equal(healReset(ok, TODAY), ok)
  assert.equal(mergeProfile(ok, p).reset.day, TODAY) // la copia sin corregir no lo deshace
})

// ---------- Con sincronización ----------

function cloud() {
  const rows = new Map()
  const c = {
    rows, offline: false, writes: 0,
    async guard() { if (c.offline) throw Object.assign(new Error('x'), { kind: 'network' }) },
    async head(uid) { await c.guard(); const r = rows.get(uid); return r ? { version: r.version } : null },
    async fetch(uid) { await c.guard(); return rows.has(uid) ? structuredClone(rows.get(uid)) : null },
    async write(uid, doc, version, prev) {
      await c.guard()
      if ((rows.get(uid)?.version ?? null) !== prev) return false
      rows.set(uid, { data: JSON.parse(JSON.stringify(toRow(doc))), version, schema_version: SCHEMA, updated_at: '2026-12-21T00:00:00Z' })
      c.writes++
      return true
    },
    doc: (uid = 'ana') => parseRow(rows.get(uid).data),
  }
  return c
}
function browser(net, doc = null) {
  const map = new Map()
  const b = { map, free: true, full: '' }
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { if (b.full && k.includes(b.full)) throw new Error('quota'); map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  b.put = (k, v) => map.set(k, JSON.stringify(v))
  b.local = createLocal(store, () => {})
  b.put('atomdip:dipas:v1', { settings: { v: 3, keys: { gemini: KEY }, proxyOk: true }, messages: [] })
  if (doc) b.local.write(doc)
  b.engine = createEngine({ remote: net, local: b.local, canApply: () => b.free, timers: { setTimeout: () => 0, clearTimeout() {} } })
  b.login = async (uid = 'ana') => { b.put(AUTH_KEY, { user: { id: uid } }); b.on = true; b.engine.setUser(uid); await b.engine.sync() }
  b.logout = () => { b.on = false; b.engine.setUser(null); map.delete(AUTH_KEY) }
  b.reset = createStartOver({ local: b.local, today: () => TODAY, synced: async () => { if (!b.on) return true; await b.engine.sync(); return b.engine.state.phase === 'synced' } })
  b.edit = (fn) => b.local.write(fn(b.local.read()))
  b.addHabit = (id) => b.edit((d) => ({ ...d, habits: { ...d.habits, habits: [...d.habits.habits, { id, name: id, goal: '', color: 'sky', freq: { type: 'daily' }, createdAt: TODAY }] } }))
  b.ids = () => b.local.read().habits.habits.map((h) => h.id)
  return b
}
async function pair() {
  const net = cloud()
  const a = browser(net, RICH)
  await a.login()
  await a.engine.resolve('local')
  const b = browser(net)
  await b.login()
  assert.deepEqual(b.ids(), ['leer', 'x'])
  return { net, a, b }
}
const go = { word: 'EMPEZAR' }
const clean = (d) => { assert.deepEqual(d.food, defaultFood()); assert.ok(!d.habits.habits.some((h) => ['leer', 'x'].includes(h.id)) && !d.habits.completions['2026-11-01']); for (const s of ['investments', 'debts', 'goals']) assert.equal(d[s].items.length, 0, s); assert.equal(d.finance.fixedExpenses.length + d.finance.expenses.length + d.finance.incomes.length, 0); assert.equal(level(d).xp, 0) }

test('dos dispositivos: se borra en la nube sin preguntar y en el otro al sincronizar; nada resucita', async () => {
  const { net, a, b } = await pair()
  assert.equal((await a.reset({ word: 'no' })).ok, false)
  assert.deepEqual(await a.reset(go), { ok: true })
  await a.engine.sync()
  assert.deepEqual([a.engine.state.phase, a.engine.state.choice], ['synced', null])
  clean(net.doc())
  await b.engine.sync()
  assert.deepEqual([b.engine.state.phase, b.engine.state.choice], ['synced', null])
  clean(b.local.read())
  assert.ok(b.local.read().profile.badges.gym && b.local.read().profile.photo.data === webp)
  assert.equal(b.local.read().notes.notes.length, 1)
  assert.equal(b.local.backups('ana').length, 0) // no tenía nada sin subir
  assert.equal(JSON.parse(b.map.get('atomdip:dipas:v1')).settings.keys.gemini, KEY)
  // Y siguen funcionando con normalidad.
  b.addHabit('nuevo')
  await b.engine.sync()
  await a.engine.sync()
  assert.deepEqual(a.ids(), ['nuevo'])
  clean(net.doc())
})

test('el otro tenía cambios sin subir: no se unen, quedan como copia, y restaurarla no da XP', async () => {
  const { net, a, b } = await pair()
  net.offline = true
  b.addHabit('sin-subir')
  b.edit((d) => ({ ...d, notes: saveNote(d.notes, { title: 'De B', body: 'b' }, 50), profile: { ...d.profile, badges: { ...d.profile.badges, swim: '2026-08-31' }, xp: { '2026-12': { d: 600, c: 250 } } } }))
  await b.engine.sync()
  net.offline = false
  await a.reset(go)
  await a.engine.sync()
  a.addHabit('despues')
  await a.engine.sync()
  await b.engine.sync()
  assert.equal(b.engine.state.phase, 'synced')
  for (const d of [b.local.read(), net.doc()]) {
    clean(d)
    assert.deepEqual(d.habits.habits.map((h) => h.id), ['despues'])
    assert.deepEqual(d.notes.notes.map((n) => n.title).sort(), ['De B', 'Nota']) // las notas no se borraron: se unen
    assert.ok(d.profile.badges.swim && d.profile.reset.kept.includes('swim'))
  }
  const [copy] = b.local.backups('ana')
  assert.equal(copy.reason, 'reset')
  assert.ok(copy.doc.habits.habits.some((h) => h.id === 'sin-subir'))
  b.edit((d) => ({ ...copy.doc, look: d.look, profile: importProfile(d.profile, copy.doc.profile) }))
  await b.engine.sync()
  assert.equal(level(net.doc(), '2026-12-22').xp, 0)
  assert.equal(epochOf(net.doc().profile), 1)
  await a.engine.sync()
  assert.ok(a.ids().includes('sin-subir'))
})

test('sin sitio para esa copia no se toca nada en el otro dispositivo; con un formulario abierto, espera', async () => {
  const { net, a, b } = await pair()
  net.offline = true
  b.addHabit('sin-subir')
  net.offline = false
  await a.reset(go)
  await a.engine.sync()
  b.full = 'backups'
  await b.engine.sync()
  assert.equal(b.engine.state.error, 'backup')
  assert.ok(b.ids().includes('sin-subir'))
  b.full = ''
  b.free = false
  await b.engine.sync()
  assert.ok(b.ids().includes('sin-subir'))
  clean(net.doc())
  b.free = true
  await b.engine.sync()
  clean(b.local.read())
})

test('«Borrar también notas y diario» llega a todos, aunque el otro escribiera sin conexión', async () => {
  const { net, a, b } = await pair()
  b.edit((d) => ({ ...d, notes: saveNote(d.notes, { title: 'De B', body: 'b' }, 50) }))
  await a.reset({ ...go, notes: true })
  await a.engine.sync()
  await b.engine.sync()
  for (const d of [b.local.read(), net.doc()]) assert.deepEqual([d.notes.notes, d.notes.journal], [[], {}])
  assert.equal(b.local.backups('ana')[0].doc.notes.notes.length, 2)
})

test('sin conexión y con sesión no se borra nada; con la sesión cerrada, se aplica a la cuenta al volver', async () => {
  const { net, a, b } = await pair()
  net.offline = true
  const r = await a.reset(go)
  assert.ok(!r.ok && /conexión/.test(r.error))
  assert.deepEqual(a.ids(), ['leer', 'x'])
  net.offline = false
  a.logout()
  assert.ok((await a.reset(go)).ok)
  // Mientras, el otro dispositivo siguió subiendo cosas de antes del corte.
  b.addHabit('mientras')
  await b.engine.sync()
  await a.login()
  assert.deepEqual([a.engine.state.phase, a.engine.state.choice], ['synced', null])
  clean(net.doc())
  assert.equal(net.doc().habits.habits.length, 0)
  assert.equal(a.local.backups('ana')[0].reason, 'cloud') // lo que aquí nunca se había visto
  await b.engine.sync()
  clean(b.local.read())
})

test('dos dispositivos que empiezan de 0 con la sesión cerrada acaban iguales', async () => {
  const { net, a, b } = await pair()
  for (const x of [a, b]) { x.logout(); await x.reset(go) }
  await a.login()
  await b.login()
  assert.equal(b.engine.state.phase, 'synced')
  clean(net.doc())
  assert.equal(epochOf(net.doc().profile), 1)
})

test('entrar por primera vez: ni el corte de un invitado borra la cuenta, ni sus datos viejos entran sin elegirlo', async () => {
  const { net, a } = await pair()
  // Invitado que empezó de 0 en su navegador: la cuenta (sin corte) no se toca.
  const guest = browser(net, RICH)
  await guest.reset(go)
  await guest.login()
  if (guest.engine.state.choice) { assert.equal(guest.engine.state.choice.kind, 'first'); await guest.engine.resolve('cloud') }
  assert.deepEqual(guest.ids(), ['leer', 'x'])
  assert.equal(epochOf(net.doc().profile), 0)
  // La cuenta empieza de 0; llega un navegador sin enlazar con datos de antes.
  await a.engine.sync()
  await a.reset(go)
  await a.engine.sync()
  const c = browser(net, RICH)
  await c.login()
  assert.equal(c.engine.state.choice.kind, 'first')
  assert.ok(c.engine.state.choice.resetAt > 0) // el diálogo avisa
  clean(net.doc())
  await c.engine.resolve('local') // a propósito: datos sí, XP no
  assert.equal(net.doc().habits.habits.length, 2)
  assert.deepEqual([epochOf(net.doc().profile), level(net.doc(), '2026-12-22').xp], [1, 0])
})

test('un navegador vacío hereda la marca aunque la cuenta esté vacía', async () => {
  const net = cloud()
  const a = browser(net, { ...RICH, profile: defaultProfile(), habits: { habits: [], completions: {} } })
  await a.login()
  await a.engine.resolve('local')
  await a.reset({ ...go, notes: true })
  await a.engine.sync()
  net.rows.get('ana').data.profile.badges = {}
  net.rows.get('ana').data.finance = JSON.parse(JSON.stringify(defaultFinance()))
  assert.ok(isEmptyDoc(net.doc()) && epochOf(net.doc().profile) === 1)
  const d = browser(net)
  await d.login()
  d.addHabit('uno')
  await d.engine.sync()
  assert.deepEqual([net.doc().habits.habits.length, epochOf(net.doc().profile)], [1, 1])
})

test('marca perdida en este navegador (pestaña con la app anterior): se repone sin perder lo nuevo', async () => {
  const { net, a } = await pair()
  await a.reset(go)
  await a.engine.sync()
  a.addHabit('nuevo')
  a.edit((d) => { const { reset: _r, ...profile } = d.profile; return { ...d, profile: { ...profile, xp: { '2026-11': { d: 700 } } } } })
  await a.engine.sync()
  await a.engine.sync()
  clean(a.local.read())
  clean(net.doc())
  assert.deepEqual([a.ids(), epochOf(net.doc().profile)], [['nuevo'], 1])
})

test('lo auxiliar de este navegador: copias, Finanzas antiguas, datos dañados y precios; quedan ajustes y claves', async () => {
  const { a } = await pair()
  a.local.addBackup('ana', 'local', RICH)
  a.local.addBackup('beto', 'local', RICH)
  a.put(LEGACY_KEY, { expenses: [{ id: 'z', amount: 1, date: TODAY, createdAt: Date.now() + 1e6 }] })
  a.map.set('atomdip:v1:corrupt-123', '{')
  a.map.set(SUSPECT_KEY, '')
  a.put(PRICES_KEY, { on: true, terms: 2, key: 'a'.repeat(32), quotes: {}, rates: {} })
  await a.reset(go)
  assert.deepEqual(JSON.parse(a.map.get(BACKUPS_KEY)).map((b) => b.owner), ['beto'])
  assert.ok(![...a.map.keys()].some((k) => k === LEGACY_KEY || k.includes('corrupt')))
  assert.deepEqual([JSON.parse(a.map.get(PRICES_KEY)).on, JSON.parse(a.map.get(PRICES_KEY)).key], [true, 'a'.repeat(32)])
  assert.equal(JSON.parse(a.map.get('atomdip:dipas:v1')).settings.keys.gemini, KEY)
  assert.ok(a.map.has(META_KEY))
  assert.equal(a.local.read().finance.expenses.length, 0)
})

test('sin espacio no se borra nada', async () => {
  const { a } = await pair()
  a.full = 'profile'
  const before = a.map.get('atomdip:v1')
  const r = await a.reset(go)
  assert.ok(!r.ok && /No se cambió nada/.test(r.error))
  assert.equal(a.map.get('atomdip:v1'), before)
  assert.equal(epochOf(a.local.read().profile), 0)
})
