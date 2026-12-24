// Motor de sincronización con una nube y navegadores simulados: que nunca se pierdan ni mezclen datos.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY, createLocal, META_KEY } from '../src/lib/cloud/local.js'
import { emptyDoc, fingerprint, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { SUSPECT_KEY } from '../src/lib/cloud/suspect.js'
import { defaultFinance } from '../src/lib/finance.js'
import { THEMES } from '../src/lib/look.js'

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
    spend: (...ids) => b.put('atomdip:finance:v2', { ...JSON.parse(map.get('atomdip:finance:v2')), extras: ids.map((id) => ({ id, amount: 100, date: '2026-12-01', description: id })) }),
    async login(uid) { b.put(AUTH_KEY, { user: { id: uid, email: `${uid}@x.co` } }); b.engine.setUser(uid); await b.engine.sync() },
    logout() { b.engine.setUser(null); map.delete(AUTH_KEY) },
    kind: () => b.engine.state.choice?.kind,
  }
  if (!map.has('atomdip:finance:v2')) b.put('atomdip:finance:v2', defaultFinance())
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

// ---------- Apariencia (base, familia y tema) ----------
const look = (b, themeId, at, more = {}) => b.put('atomdip:look', { baseMode: 'dark', neonMode: THEMES[themeId].neon, themeId, at, baseAt: 0, ...more })
const themeOf = (b) => b.local.read().look.themeId
const cloudTheme = (net, uid = 'ana') => net.rows.get(uid).data.look.themeId

test('apariencia: viaja entre dispositivos y nunca pregunta; gana la última elegida', async () => {
  const { net, a } = await linked()
  const b = browser(net)
  await b.login('ana')
  look(a, 'synthwave', 100)
  await a.engine.sync()
  await b.engine.sync()
  assert.equal(themeOf(b), 'synthwave')
  // Los dos lo cambian sin verse, y además uno cambia hábitos.
  look(a, 'nordic-steel', 300)
  await a.engine.sync()
  look(b, 'violet-pulse', 200)
  b.habits('Leer', 'Correr')
  await b.engine.sync()
  assert.deepEqual([b.engine.state.phase, themeOf(b), b.local.read().look.neonMode, cloudTheme(net)], ['synced', 'nordic-steel', 'off', 'nordic-steel'])
  assert.deepEqual(net.names('ana'), ['Leer', 'Correr'])
  look(b, 'cyber-cyan', 400)
  await b.engine.sync()
  await a.engine.sync()
  assert.deepEqual([themeOf(a), a.names()], ['cyber-cyan', ['Leer', 'Correr']])
  assert.equal(a.local.backups('ana').length + b.local.backups('ana').length, 0)
})

test('apariencia: por sí sola no es un dato que obligue a elegir al iniciar sesión', async () => {
  const { net } = await linked()
  const b = browser(net) // vacío, con un tema elegido
  look(b, 'violet-pulse', 100)
  await b.login('ana')
  assert.deepEqual([b.engine.state.phase, b.names(), themeOf(b), cloudTheme(net)], ['synced', ['Leer'], 'violet-pulse', 'violet-pulse'])
  const c = browser(net) // los mismos datos, tema sin elegir
  c.habits('Leer')
  c.map.set('atomdip:v1', b.map.get('atomdip:v1'))
  await c.login('ana')
  assert.deepEqual([c.engine.state.phase, themeOf(c)], ['synced', 'violet-pulse'])
  const d = browser(net) // cuenta nueva sin nada más que el tema
  look(d, 'synthwave', 5)
  await d.login('eva')
  assert.deepEqual([d.engine.state.phase, cloudTheme(net, 'eva')], ['synced', 'synthwave'])
})

test('apariencia: subir lo de aquí no pisa un tema más nuevo de la cuenta, y otra cuenta no hereda el tema', async () => {
  const { net, a } = await linked()
  look(a, 'synthwave', 100)
  await a.engine.sync()
  const b = browser(net)
  b.habits('Nadar')
  await b.login('ana')
  assert.equal(b.kind(), 'first')
  await b.engine.resolve('local')
  assert.deepEqual([net.names('ana'), cloudTheme(net), themeOf(b)], [['Nadar'], 'synthwave', 'synthwave'])
  b.logout()
  await b.login('eva')
  assert.deepEqual([b.kind(), b.engine.state.choice.unsynced], ['foreign', false])
  await b.engine.resolve('cloud')
  assert.deepEqual([themeOf(b), net.rows.has('eva')], ['cyber-cyan', false])
})

test('apariencia: una fila y una ficha de la versión 6 no cuentan como cambio; las copias no la guardan', async () => {
  const { net, a } = await linked()
  delete net.rows.get('ana').data.look
  net.rows.get('ana').schema_version = 6
  const meta = JSON.parse(a.map.get(META_KEY))
  delete meta.prints.look
  a.map.set(META_KEY, JSON.stringify({ ...meta, schema: 6 }))
  const writes = net.writes
  assert.equal(a.engine.unsynced(), false)
  await a.engine.sync()
  assert.deepEqual([a.engine.state.phase, net.writes], ['synced', writes])
  look(a, 'laser-green', 100)
  assert.deepEqual([a.engine.unsynced(), a.engine.unsynced({ lookToo: false })], [true, false])
  a.local.addBackup('ana', 'local', a.local.read())
  const [copy] = a.local.backups('ana')
  assert.equal('look' in copy.doc, false)
  a.local.write(copy.doc)
  assert.equal(themeOf(a), 'laser-green')
  await a.engine.sync()
  assert.deepEqual([net.rows.get('ana').schema_version, cloudTheme(net)], [SCHEMA, 'laser-green'])
  a.map.set('atomdip:look', '{roto') // un tema dañado no detiene la sincronización de los datos
  assert.equal(themeOf(a), 'cyber-cyan')
})

test('apariencia: la base clara viaja aparte del tema, y cada una conserva su última elección', async () => {
  const { net, a } = await linked()
  const b = browser(net)
  await b.login('ana')
  look(a, 'slate-amber', 300)
  await a.engine.sync()
  look(b, 'cyber-cyan', 0, { baseMode: 'light', baseAt: 200 }) // sin ver el tema de a
  await b.engine.sync()
  await a.engine.sync()
  for (const l of [a.local.read().look, b.local.read().look, net.rows.get('ana').data.look]) assert.deepEqual(l, { baseMode: 'light', neonMode: 'off', themeId: 'slate-amber', at: 300, baseAt: 200 })
})

test('apariencia de la versión 7: se traduce sin contar como cambio, y el modo claro que no se subía ahora sí', async () => {
  const { net, a } = await linked()
  const old = { theme: 'synthwave', neon: false, at: 100 }
  net.rows.get('ana').data.look = old
  net.rows.get('ana').schema_version = 7
  const meta = JSON.parse(a.map.get(META_KEY))
  a.put('atomdip:look', old)
  meta.prints.look = fingerprint({ ...a.local.read(), look: old }).look // la que dejó la versión 7
  a.map.set(META_KEY, JSON.stringify({ ...meta, schema: 7 }))
  const writes = net.writes
  assert.equal(a.engine.unsynced(), false)
  await a.engine.sync()
  assert.deepEqual([a.engine.state.phase, net.writes, themeOf(a)], ['synced', writes, 'nordic-steel'])
  a.map.set('atomdip:theme', 'light')
  await a.engine.sync()
  const b = browser(net)
  await b.login('ana')
  assert.deepEqual([net.rows.get('ana').schema_version, b.local.read().look], [SCHEMA, { baseMode: 'light', neonMode: 'off', themeId: 'nordic-steel', at: 100, baseAt: 1 }])
})

test('perfil: dos dispositivos suman lo ganado sin preguntar y elegir uno no quita insignias', async () => {
  const P = 'atomdip:profile:v1'
  const prof = (x) => ({ badges: {}, xp: {}, goals: {}, focus: [], ...x })
  const { net, a } = await linked()
  const b = browser(net)
  await b.login('ana')
  if (b.kind()) await b.engine.resolve('cloud')
  a.put(P, prof({ badges: { gym: '2026-05-31' }, xp: { '2026-05': { d: 100 } } }))
  b.put(P, prof({ badges: { reader: '2026-06-30' }, xp: { '2026-05': { d: 90, c: 75 } } }))
  for (const x of [a, b, a]) { x.engine.changed?.(); await x.engine.sync(); await x.engine.flush() }
  assert.equal(a.kind(), undefined)
  for (const x of [a, b]) {
    const p = JSON.parse(x.map.get(P))
    assert.deepEqual([p.badges, p.xp], [{ reader: '2026-06-30', gym: '2026-05-31' }, { '2026-05': { d: 100, c: 75 } }])
  }
  // Un tercero, con otros hábitos, impone los suyos: lo ganado sigue.
  const c = browser(net)
  c.habits('Otro')
  await c.login('ana')
  await c.engine.resolve('local')
  assert.deepEqual(Object.keys(net.rows.get('ana').data.profile.badges).sort(), ['gym', 'reader'])
  assert.deepEqual(Object.keys(JSON.parse(c.map.get(P)).badges).sort(), ['gym', 'reader'])
  assert.deepEqual(net.names('ana'), ['Otro'])
})

const nameIn = (b) => JSON.parse(b.map.get('atomdip:profile:v1') || '{}').name?.text
const cloudName = (net, uid) => net.rows.get(uid)?.data.profile.name?.text
const put = (b, text, at = 10) => b.put('atomdip:profile:v1', { badges: {}, xp: {}, goals: {}, focus: [], name: { text, at } })

test('nombre: solo con él no se pregunta nada, sube y baja al otro dispositivo', async () => {
  const net = cloud()
  const a = browser(net)
  put(a, 'Ana')
  await a.login('ana')
  assert.equal(a.kind(), undefined)
  assert.equal(a.engine.state.phase, 'synced')
  assert.equal(cloudName(net, 'ana'), 'Ana')
  const b = browser(net)
  await b.login('ana')
  assert.equal(nameIn(b), 'Ana')
  const c = browser(net) // quien ya tenía datos en la nube y escribe el nombre en un navegador vacío
  put(c, 'Luz', 20)
  await c.login('ana')
  assert.deepEqual([nameIn(c), cloudName(net, 'ana')], ['Luz', 'Luz'])
})

test('nombre: con datos en la nube, un navegador vacío con nombre no los pisa', async () => {
  const { net } = await linked()
  const b = browser(net)
  put(b, 'Ana')
  await b.login('ana')
  assert.deepEqual([b.names(), nameIn(b), cloudName(net, 'ana'), net.names('ana')], [['Leer'], 'Ana', 'Ana', ['Leer']])
})

test('nombre: el escrito al crear la cuenta se aplica, y el de otra cuenta no se hereda', async () => {
  const net = cloud()
  const a = browser(net)
  a.put(AUTH_KEY, { user: { id: 'ana', user_metadata: { name: ' Ana\n' } } })
  a.engine.setUser('ana')
  await a.engine.sync()
  assert.deepEqual([nameIn(a), cloudName(net, 'ana')], ['Ana', 'Ana'])
  a.logout()
  await a.login('luz')
  if (a.kind()) await a.engine.resolve('local')
  assert.notEqual(cloudName(net, 'luz'), 'Ana')
})
