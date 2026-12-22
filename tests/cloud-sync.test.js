// Motor de sincronización con una nube y navegadores simulados: que nunca se pierdan ni mezclen datos.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY, createLocal, META_KEY } from '../src/lib/cloud/local.js'
import { emptyDoc, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { SUSPECT_KEY } from '../src/lib/cloud/suspect.js'
import { defaultFinance } from '../src/lib/finance.js'

const KEY = `AIza${'FaKe0_-x'.repeat(4)}abc`

function cloud() {
  const rows = new Map()
  const c = {
    rows, writes: 0, offline: false, loseReply: false, onFetch: null,
    async guard() { if (c.offline) throw Object.assign(new Error('x'), { kind: 'network' }) },
    async head(uid) { await c.guard(); const r = rows.get(uid); return r ? { version: r.version, schema_version: r.schema_version } : null },
    async fetch(uid) { await c.guard(); const r = rows.get(uid); const copy = r ? structuredClone(r) : null; await c.onFetch?.(); return copy },
    async write(uid, doc, version, prev) {
      await c.guard()
      if ((rows.get(uid)?.version ?? null) !== prev) return false
      rows.set(uid, { data: JSON.parse(JSON.stringify(toRow(doc))), version, schema_version: SCHEMA, updated_at: '2026-12-21T00:00:00Z' })
      c.writes++
      if (c.loseReply) { c.loseReply = false; throw Object.assign(new Error('x'), { kind: 'network' }) }
      return true
    },
    names: (uid) => rows.get(uid)?.data.habits.habits.map((h) => h.name),
  }
  return c
}

function browser(net, map = new Map()) {
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { if (b.full && k.includes(b.full)) throw new Error('quota'); map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const b = {
    map, full: '', free: true, local: createLocal(store, () => {}),
    put: (k, v) => map.set(k, JSON.stringify(v)),
    habits: (...names) => b.put('atomdip:v1', { habits: names.map((n) => ({ id: n, name: n, freq: { type: 'daily' } })), completions: {} }),
    names: () => JSON.parse(map.get('atomdip:v1')).habits.map((h) => h.name),
    spend: (...ids) => b.put('atomdip:finance:v1', { ...JSON.parse(map.get('atomdip:finance:v1')), extras: ids.map((id) => ({ id, amount: 100, date: '2026-12-01', description: id })) }),
    async login(uid) { b.put(AUTH_KEY, { user: { id: uid, email: `${uid}@x.co` } }); b.engine.setUser(uid); await b.engine.sync() },
    logout() { b.engine.setUser(null); map.delete(AUTH_KEY) },
    kind: () => b.engine.state.choice?.kind,
  }
  if (!map.has('atomdip:finance:v1')) b.put('atomdip:finance:v1', defaultFinance())
  if (!map.has('atomdip:dipas:v1')) b.put('atomdip:dipas:v1', { settings: { v: 3, keys: { gemini: KEY }, proxyOk: true }, messages: [] })
  b.engine = createEngine({ remote: net, local: b.local, canApply: () => b.free, timers: { setTimeout: () => 0, clearTimeout() {} } })
  return b
}

async function linked(net = cloud(), uid = 'ana', names = ['Leer']) {
  const a = browser(net)
  a.habits(...names)
  await a.login(uid)
  await a.engine.resolve('local')
  assert.equal(a.engine.state.phase, 'synced')
  return { net, a }
}

test('primer inicio con datos aquí y nube vacía: pregunta, y cancelar no toca nada', async () => {
  const net = cloud()
  const a = browser(net)
  a.habits('Leer')
  const before = new Map(a.map)
  await a.login('ana')
  assert.equal(a.kind(), 'first')
  assert.equal(a.engine.state.choice.cloudEmpty, true)
  a.engine.dismiss()
  await a.engine.flush()
  await a.engine.sync()
  assert.equal(a.engine.state.choice.dismissed, true)
  a.map.delete(AUTH_KEY)
  assert.deepEqual(a.map, before)
  assert.equal(net.writes, 0)
  a.put(AUTH_KEY, { user: { id: 'ana' } })
  assert.equal(await a.engine.resolve('cloud'), 'choice') // una nube vacía no puede borrar lo local
  assert.deepEqual(a.names(), ['Leer'])
  await a.engine.resolve('local')
  assert.deepEqual(net.names('ana'), ['Leer'])
  assert.ok(!JSON.stringify([...net.rows]).includes(KEY))
})

test('navegador vacío: carga la nube sin preguntar; ambos vacíos: no sube nada', async () => {
  const { net } = await linked()
  const b = browser(net)
  await b.login('ana')
  assert.equal(b.engine.state.phase, 'synced')
  assert.deepEqual(b.names(), ['Leer'])
  assert.equal(JSON.parse(b.map.get('atomdip:dipas:v1')).settings.keys.gemini, KEY) // las claves locales se quedan
  const c = browser(net)
  await c.login('eva')
  assert.equal(c.engine.state.phase, 'synced')
  assert.equal(net.rows.has('eva'), false)
  c.habits('Correr')
  await c.engine.sync()
  assert.deepEqual(net.names('eva'), ['Correr'])
})

test('datos en los dos lados: se elige y lo reemplazado queda como copia; iguales: no pregunta', async () => {
  const { net } = await linked()
  const b = browser(net)
  b.habits('Correr')
  await b.login('ana')
  assert.equal(b.kind(), 'first')
  await b.engine.resolve('cloud')
  assert.deepEqual(b.names(), ['Leer'])
  assert.equal(b.local.backups('ana')[0].doc.habits.habits[0].name, 'Correr')
  assert.ok(!JSON.stringify(b.local.backups('ana')).includes(KEY))

  const c = browser(net)
  c.habits('Nadar')
  await c.login('ana')
  await c.engine.resolve('local')
  assert.deepEqual(net.names('ana'), ['Nadar'])
  assert.equal(c.local.backups('ana')[0].doc.habits.habits[0].name, 'Leer')

  const d = browser(net, new Map([...c.map].filter(([k]) => k !== META_KEY)))
  await d.login('ana')
  assert.equal(d.engine.state.phase, 'synced')
})

test('sin sitio para la copia no se sobrescribe nada', async () => {
  const { net } = await linked()
  const b = browser(net)
  b.habits('Correr')
  await b.login('ana')
  b.full = 'backups'
  assert.equal(await b.engine.resolve('cloud'), 'error')
  assert.equal(b.engine.state.error, 'backup')
  assert.equal(await b.engine.resolve('local'), 'error')
  assert.deepEqual(b.names(), ['Correr'])
  assert.deepEqual(net.names('ana'), ['Leer'])
  b.full = 'atomdip:finance' // falla a medias: vuelve atrás
  assert.equal(await b.engine.resolve('cloud'), 'error')
  assert.deepEqual(b.names(), ['Correr'])
})

test('si la nube cambia mientras se decide, vuelve a preguntar', async () => {
  const { net, a } = await linked()
  const b = browser(net)
  b.habits('Correr')
  await b.login('ana')
  a.habits('Leer', 'Pintar')
  await a.engine.sync()
  assert.equal(await b.engine.resolve('local'), 'choice')
  assert.equal(b.engine.state.choice.cloud.habits, 2)
  assert.deepEqual(net.names('ana'), ['Leer', 'Pintar'])
})

test('dos dispositivos: baja lo nuevo, une secciones distintas y pregunta si cambió la misma', async () => {
  const { net, a } = await linked()
  const b = browser(net)
  await b.login('ana')
  a.habits('Leer', 'Pintar')
  await a.engine.sync()
  await b.engine.sync()
  assert.deepEqual(b.names(), ['Leer', 'Pintar'])

  a.habits('Leer')
  await a.engine.sync()
  b.spend('regalo')
  await b.engine.sync() // Finanzas aquí, Hábitos allí
  assert.equal(b.engine.state.phase, 'synced')
  assert.deepEqual(b.names(), ['Leer'])
  assert.deepEqual(net.names('ana'), ['Leer'])
  assert.equal(net.rows.get('ana').data.finance.extras.length, 1)
  await a.engine.sync()

  a.habits('Leer', 'A')
  b.habits('Leer', 'B')
  b.spend('regalo', 'venta')
  await a.engine.sync()
  await b.engine.sync()
  assert.equal(b.kind(), 'conflict')
  assert.deepEqual(b.engine.state.choice.sections, ['habits'])
  assert.deepEqual(net.names('ana'), ['Leer', 'A'])
  await b.engine.resolve('cloud')
  assert.deepEqual(b.names(), ['Leer', 'A'])
  assert.equal(net.rows.get('ana').data.finance.extras.length, 2) // lo que no chocaba se conserva
  assert.ok(b.local.backups('ana').some((x) => x.doc.habits.habits.some((h) => h.name === 'B')))

  await a.engine.sync()
  a.habits('A2')
  b.habits('B2')
  await a.engine.sync()
  await b.engine.sync()
  await b.engine.resolve('local')
  assert.deepEqual(net.names('ana'), ['B2'])
  assert.ok(b.local.backups('ana').some((x) => x.doc.habits.habits.some((h) => h.name === 'A2')))
})

test('sin red: queda pendiente y se sube después; una respuesta perdida no es un conflicto', async () => {
  const { net, a } = await linked()
  net.offline = true
  a.habits('Leer', 'Sin red')
  await a.engine.sync()
  assert.equal(a.engine.state.phase, 'pending')
  assert.equal(a.engine.unsynced(), true)
  net.offline = false
  await a.engine.sync()
  assert.deepEqual(net.names('ana'), ['Leer', 'Sin red'])
  assert.equal(a.engine.unsynced(), false)

  net.loseReply = true
  a.habits('Uno')
  await a.engine.sync()
  assert.equal(a.engine.state.phase, 'pending')
  a.habits('Uno', 'Dos')
  net.offline = true
  await a.engine.sync()
  net.offline = false
  await a.engine.sync()
  assert.equal(a.engine.state.phase, 'synced')
  assert.deepEqual(net.names('ana'), ['Uno', 'Dos'])
})

test('otra cuenta en el mismo navegador: no se mezcla ni se sube nada de la primera', async () => {
  const { net, a } = await linked()
  a.logout()
  a.habits('Leer', 'Privado de Ana')
  await a.login('beto')
  assert.equal(a.kind(), 'foreign')
  assert.equal(a.engine.state.choice.unsynced, true)
  assert.equal(await a.engine.resolve('local'), 'choice') // no hay forma de subirlos
  assert.equal(net.rows.has('beto'), false)
  await a.engine.resolve('cloud', { wipeKeys: true })
  assert.deepEqual(a.names(), [])
  assert.equal(JSON.parse(a.map.get('atomdip:dipas:v1')).settings.keys.gemini, '')
  assert.equal(net.rows.has('beto'), false)
  assert.equal(a.local.backups('beto').length, 0)
  assert.equal(a.local.backups('ana')[0].doc.habits.habits.length, 2)
  a.logout()
  await a.login('ana')
  assert.deepEqual(a.names(), ['Leer'])
})

test('misma cuenta tras seguir sin sesión: sube solo lo nuevo', async () => {
  const { net, a } = await linked()
  a.logout()
  a.habits('Leer', 'Sin sesión')
  await a.login('ana')
  assert.equal(a.engine.state.phase, 'synced')
  assert.deepEqual(net.names('ana'), ['Leer', 'Sin sesión'])
})

test('datos locales vacíos o dañados no pisan la nube', async () => {
  const { net, a } = await linked()
  a.habits()
  await a.engine.sync()
  assert.equal(a.kind(), 'emptied')
  assert.deepEqual(net.names('ana'), ['Leer'])
  await a.engine.resolve('cloud')
  assert.deepEqual(a.names(), ['Leer'])
  a.spend('x')
  await a.engine.sync()
  a.habits()
  a.map.set(SUSPECT_KEY, '1') // se reinició por estar dañado
  await a.engine.sync()
  assert.equal(a.kind(), 'emptied')
  assert.deepEqual(net.names('ana'), ['Leer'])
  await a.engine.resolve('local')
  assert.deepEqual(net.names('ana'), [])
  assert.equal(a.map.has(SUSPECT_KEY), false)
  a.map.set('atomdip:v1', '{roto')
  await a.engine.sync()
  assert.equal(a.engine.state.error, 'local')
})

test('versión más nueva o datos ilegibles en la nube: no se toca nada', async () => {
  const { net, a } = await linked()
  const row = net.rows.get('ana')
  net.rows.set('ana', { ...row, version: 'nueva', schema_version: SCHEMA + 1, data: { ...row.data, futuro: 1 } })
  a.habits('Otro')
  await a.engine.sync()
  assert.equal(a.engine.state.error, 'outdated')
  assert.equal(net.rows.get('ana').data.futuro, 1)
  net.rows.set('ana', { ...row, version: 'mala', data: { app: 'x' } })
  await a.engine.sync()
  assert.equal(a.engine.state.error, 'invalid')
  assert.deepEqual(a.names(), ['Otro'])
})

test('nube borrada desde otro dispositivo: no se vuelve a subir sola', async () => {
  const { net, a } = await linked()
  net.rows.delete('ana')
  a.habits('Leer', 'X')
  await a.engine.sync()
  assert.equal(a.kind(), 'gone')
  assert.equal(net.rows.has('ana'), false)
  await a.engine.resolve('local')
  assert.deepEqual(net.names('ana'), ['Leer', 'X'])
})

test('con un formulario abierto no cambia los datos; lo editado durante la descarga no se pierde', async () => {
  const { net, a } = await linked()
  const b = browser(net)
  await b.login('ana')
  a.habits('Leer', 'Pintar')
  await a.engine.sync()
  b.free = false
  await b.engine.sync()
  assert.deepEqual(b.names(), ['Leer'])
  assert.equal(b.engine.state.phase, 'pending')
  b.free = true
  net.onFetch = () => { net.onFetch = null; b.spend('durante') }
  await b.engine.sync()
  assert.deepEqual(b.names(), ['Leer', 'Pintar'])
  assert.equal(net.rows.get('ana').data.finance.extras[0].id, 'durante')
})

test('dos pestañas: comparten ficha y no se pisan; si se cierra la sesión, la otra no vuelve a cargar', async () => {
  const { net, a } = await linked()
  const tab = browser(net, a.map)
  a.habits('Leer', 'Nuevo')
  tab.engine.setUser('ana')
  await Promise.all([a.engine.sync(), tab.engine.sync()])
  await Promise.all([a.engine.sync(), tab.engine.sync()])
  assert.equal(a.kind(), undefined)
  assert.equal(tab.kind(), undefined)
  assert.deepEqual(net.names('ana'), ['Leer', 'Nuevo'])

  net.onFetch = () => { net.onFetch = null; a.logout(); a.local.write(emptyDoc()); a.local.forget('ana') }
  net.rows.get('ana').version = 'otra'
  await tab.engine.sync()
  assert.deepEqual(a.names(), [])
  assert.equal(a.map.has(META_KEY), false)
})
