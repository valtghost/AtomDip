// Perfil público, @username, socios e imágenes. Las políticas y funciones SQL se prueban aparte, en un Postgres temporal; aquí, que el
// cliente y el SQL digan lo mismo y que de otra persona no se pida ni se muestre nada más.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { BADGE_IDS, BASE_IDS, SQL_TIERS } from '../src/lib/badges.js'
import { TITLE_HINT } from '../src/lib/goals.js'
import { readCard, sameStats, statsForCard, trimStats } from '../src/lib/social/card.js'
import { cleanGif, fileNameOf, gifBlob, imageSize, isGif, MAX_FILE, MAX_GIF, safeMedia } from '../src/lib/social/media.js'
import { chooseMedia } from '../src/lib/social/own.js'
import { createSocial, kindOf } from '../src/lib/social/remote.js'
import { isUsername, normalizeUsername, RESERVED, usernameError } from '../src/lib/social/username.js'

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const sql = src('supabase/schema.sql')
const FOLDER = '0a1b2c3d-0000-4000-8000-0123456789ab'
const FILE = (c, ext = 'webp') => `${c.repeat(32)}.${ext}`

test('Nueva meta: el ejemplo depende de Hábitos o Ahorro', () => {
  assert.deepEqual(TITLE_HINT, { habits: 'Ej. Terminar el curso de inglés', saving: 'Ej. Ahorro para tu fondo de emergencia' })
  assert.match(src('src/components/GoalsView.jsx'), /placeholder=\{TITLE_HINT\[d\.type\]\}/)
})

test('@username: se normaliza y se valida', () => {
  for (const [raw, name] of [[' @Ana_01 ', 'ana_01'], ['BETO', 'beto'], ['@@ana', '@ana'], [null, '']]) assert.equal(normalizeUsername(raw), name)
  for (const ok of ['ana', 'a_b_c', '123', 'x'.repeat(20)]) assert.equal(usernameError(ok), '', ok)
  for (const bad of ['', 'an', 'a_b', '_ana', 'ana_', 'a__na', 'ana ruiz', 'añana', 'ana@x.com', 'x'.repeat(21), 'ana\n', '<b>ana', 'аna']) assert.ok(usernameError(bad) && !isUsername(bad), bad)
  for (const no of ['admin', 'ad_min', 'dipas', 'atomdip', 'soy_atom_dip', 'soporte']) assert.match(usernameError(no), /no está disponible/, no)
})

test('el SQL aplica las mismas reglas: formato, reservados e insignias; unicidad y minúsculas en la base de datos', () => {
  const list = (from) => [...sql.slice(sql.indexOf(from)).match(/array\[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(list("like '%atomdip%'"), RESERVED)
  assert.deepEqual(list('badges <@').sort(), [...BADGE_IDS].sort())
  assert.match(sql, new RegExp(`cardinality\\(badges\\) <= ${BADGE_IDS.length} `))
  assert.ok(sql.includes("username ~ '^[a-z0-9](_?[a-z0-9]){2,19}$'") && src('src/lib/social/username.js').includes('/^[a-z0-9](_?[a-z0-9]){2,19}$/'))
  assert.match(sql, /unique \(username\)/)
  assert.ok(sql.includes(`false, ${MAX_FILE}, array['image/webp', 'image/jpeg', 'image/gif']`) && MAX_GIF.avatar <= MAX_FILE)
})

test('SQL: funciones con search_path fijo, sin anon, y nada de user_id ni de user_data para terceros', () => {
  const functions = [...sql.matchAll(/create or replace function ([\w.]+)[\s\S]*?\$\$;/g)]
  assert.ok(functions.length >= 11)
  for (const [body, name] of functions) {
    assert.match(body, /set search_path = ''/, name)
    if (name !== 'public.user_data_before_write') assert.doesNotMatch(body, /user_data/, name)
  }
  for (const [, returned] of sql.matchAll(/returns table \(([^)]+)\)/g)) assert.equal(returned, 'username text, level integer, streak integer, badges text[], avatar text, banner text')
  assert.match(sql, /revoke all on table public\.partners from public, anon, authenticated;/)
  assert.doesNotMatch(sql, /grant [^;]*\bto (?:[^;]*, )?(?:anon|public)\b/)
  for (const [policy] of sql.matchAll(/create policy[^;]+;/g)) assert.match(policy, /to authenticated/)
})

test('perfil público: de lo recibido solo quedan los seis campos permitidos, comprobados', () => {
  const card = readCard({
    username: 'ana_1', level: 12, streak: 40, badges: ['gym', 'inventada', 'reader', 'gym'], avatar: `${FOLDER}/${FILE('a', 'gif')}`, banner: 'https://rastreo.ejemplo/x.gif',
    user_id: 'x', email: 'a@b.c', name: 'Ana', habits: [{ name: 'secreto' }], investments: [1], locked: ['iron'],
  })
  assert.deepEqual(card, { username: 'ana_1', level: 12, streak: 40, badges: ['reader', 'gym'], avatar: `${FOLDER}/${FILE('a', 'gif')}`, banner: '' })
  for (const bad of [null, [], {}, { username: '<img src=x>' }, { username: 'ANA' }]) assert.equal(readCard(bad), null)
  const odd = readCard({ username: 'ana', level: 1e9, streak: -5, badges: 'gym', avatar: `${FOLDER}/../${FILE('a')}`, banner: `${FOLDER}/${FILE('a', 'svg')}` })
  assert.deepEqual([odd.level, odd.streak, odd.badges, odd.avatar, odd.banner], [999, 0, [], '', ''])
})

test('lo que se publica: nivel, racha e insignias ya ganadas, sin fechas ni las bloqueadas', () => {
  const s = statsForCard({ level: { level: 7, xp: 1234, parts: {} }, streak: 9, badges: { gym: '2026-10-31', reader: '2026-12-21' }, today: '2026-12-21' })
  assert.deepEqual(s, { level: 7, streak: 9, badges: ['gym'] }) // la de hoy aún se puede deshacer
  assert.ok(sameStats(s, { ...s, username: 'x' }) && !sameStats(s, { ...s, streak: 10 }))
})

test('la vista de otra persona no recibe insignias bloqueadas ni progreso, y lo social no llega a Dipas', () => {
  const view = src('src/components/social/PublicProfile.jsx')
  assert.doesNotMatch(view, /badgeList|liveBadges|won=\{|useStore|finance|habits/)
  assert.doesNotMatch(src('src/components/Showcase.jsx'), /badgeList|liveBadges|\.how|\.text\b|pct|Lock|useStore/)
  const walk = (dir) => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f.replaceAll('\\', '/'), dir), 'utf8')).join('\n')
  assert.doesNotMatch(walk(new URL('../src/lib/dipas/', import.meta.url)), /social\/|find_profile|my_partners|public_profiles/)
  assert.doesNotMatch(walk(new URL('../src/lib/social/', import.meta.url)).replace(/\/\/.*$/gm, ''), /['"]user_data['"]/)
  assert.doesNotMatch(src('src/App.jsx').match(/useDipas\(\{.*/)[0], /social|partners/)
})

// Un servidor de mentira con las mismas respuestas que el SQL.
function fake() {
  const calls = []
  const people = { ana: { username: 'ana', level: 3, streak: 2, badges: ['gym'], avatar: null, banner: null, user_id: 'no-debe-salir' }, beto: { username: 'beto', level: 1, streak: 0, badges: [] } }
  const mine = new Set()
  const rpc = {
    find_profile: ({ p_username }) => (people[p_username] ? [people[p_username]] : []),
    my_partners: () => [...mine].sort().map((n) => people[n]),
    add_partner: ({ p_username: n }) => (!people[n] ? 'missing' : n === 'beto' ? 'self' : (mine.add(n), 'ok')),
    remove_partner: ({ p_username: n }) => { if (n === null) mine.clear(); else mine.delete(n); return null },
    username_available: ({ p_username: n }) => !people[n],
  }
  return { calls, client: { rpc: async (name, args) => { calls.push([name, args]); return { data: rpc[name](args || {}), error: null, status: 200 } }, from: (t) => { throw new Error(`tabla ${t}`) } } }
}

test('socios: buscar sin tener ninguno, agregar, agregar otra vez y eliminar', async () => {
  const { client, calls } = fake()
  const api = createSocial(client)
  assert.deepEqual(await api.partners(), [])
  const ana = await api.find('ana')
  assert.deepEqual(Object.keys(ana), ['username', 'level', 'streak', 'badges', 'avatar', 'banner'])
  assert.equal(await api.find('nadie'), null)
  assert.deepEqual([await api.add('ana'), await api.add('ana'), await api.add('beto'), await api.add('nadie')], ['ok', 'ok', 'self', 'missing'])
  assert.deepEqual((await api.partners()).map((p) => p.username), ['ana'])
  await api.remove('ana')
  assert.deepEqual(await api.partners(), [])
  assert.deepEqual([await api.available('ana'), await api.available('libre')], [false, true])
  // Un nombre mal escrito (o un comodín) ni sale de aquí, y nada se pide por tabla.
  const n = calls.length
  for (const bad of ['an%', 'ANA', '', null, '*']) await assert.rejects(api.find(bad), { kind: 'invalid' })
  await assert.rejects(api.remove(null), { kind: 'invalid' })
  assert.equal(calls.length, n)
  assert.ok(calls.every(([f]) => /^(?:find_profile|my_partners|add_partner|remove_partner|username_available)$/.test(f)))
})

test('errores: ocupado, reservado, falta el SQL o el bucket, y sin red', () => {
  const k = (error, status = 400) => kindOf({ error, status })
  assert.equal(k({ code: '23505', message: 'atomdip_username_taken' }, 409), 'taken')
  assert.equal(k({ code: 'P0001', message: 'atomdip_username_reserved' }), 'reserved')
  assert.equal(k({ code: 'P0001', message: 'atomdip_username_limit' }), 'limit')
  assert.deepEqual([k({ code: 'PGRST205' }, 404), k({ code: 'PGRST202' }, 404), k({ message: 'Bucket not found' })], ['setup', 'setup', 'setup'])
  assert.deepEqual([k({ code: 'PGRST116' }, 406), k({ message: 'Failed to fetch' }, 0)], ['gone', 'network'])
})

test('SQL sin volver a ejecutar: se publica sin las insignias nuevas y no se insiste; con el SQL nuevo, enteras', async () => {
  const db = (known) => {
    const sent = []
    const answer = (row) => { sent.push(row); return row.badges.every((b) => known.includes(b)) ? { data: { username: 'ana', media_id: FOLDER, avatar: null, banner: null, ...row }, error: null, status: 200 } : { data: null, error: { code: '23514', message: 'public_profiles_badges_check' }, status: 400 } }
    const end = (row) => ({ select: () => ({ single: async () => answer(row) }) })
    return { sent, api: createSocial({ from: () => ({ insert: (row) => end(row), update: (row) => ({ eq: () => end(row) }) }) }) }
  }
  const stats = { level: 9, streak: 40, badges: ['gym', 'music', 'tide', 'nourish', 'bedrock'] }
  for (const call of [(api) => api.saveStats('u', stats), (api) => api.create('u', 'ana', stats)]) {
    // Cada versión anterior del SQL conserva todo lo que ya admitía: la de 48 insignias solo pierde la de la pirámide, y la de 47, también la de alimentación.
    for (const [known, badges, tries] of [[SQL_TIERS[1], ['gym', 'music', 'tide', 'nourish'], 2], [SQL_TIERS[2], ['gym', 'music', 'tide'], 3], [BASE_IDS, ['gym'], 4]]) {
      const old = db(known)
      const card = await call(old.api)
      assert.deepEqual([card.level, card.streak, card.badges, old.sent.length], [9, 40, badges, tries])
      assert.ok(sameStats(card, trimStats(stats, card.partial))) // useSocial compara así: no vuelve a escribir
    }
    const fresh = db(BADGE_IDS)
    const full = await call(fresh.api)
    assert.deepEqual([full.badges.length, full.partial, fresh.sent.length], [5, undefined, 1])
  }
  // Otro rechazo del CHECK no se disfraza, ni se repite sin motivo.
  const bad = db([])
  await assert.rejects(bad.api.saveStats('u', { ...stats, badges: ['gym'] }), { kind: 'size' })
  assert.equal(bad.sent.length, 1)
  assert.match(src('src/lib/social/useSocial.js'), /sameStats\(me, me\.partial \? trimStats\(mine, me\.partial\) : mine\)/)
})

test('borrar los datos de la nube sin la parte social instalada no falla; sin red, sí', async () => {
  const with_ = (error, status) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error, status }) }) }) }) })
  await createSocial(with_({ code: 'PGRST205' }, 404)).wipe('u')
  await assert.rejects(createSocial(with_({ message: 'x' }, 0)).wipe('u'), { kind: 'network' })
})

// ---------- Imágenes ----------

const ascii = (s) => [...s].map((c) => c.charCodeAt(0))
const FRAME = [0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, 2, 0x4c, 1, 0]
const gif = ({ w = 2, h = 2, extra = [], frames = 1, end = [0x3b] } = {}) => new Uint8Array([...ascii('GIF89a'), w & 255, w >> 8, h & 255, h >> 8, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, ...extra, ...Array.from({ length: frames }, () => [0x21, 0xf9, 4, 0, 10, 0, 0, 0, ...FRAME]).flat(), ...end])
const LOOP = [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]

test('GIF: conserva fotogramas y repetición; quita comentarios, XMP y lo que haya tras el final', () => {
  const note = [0x21, 0xfe, 7, ...ascii('SECRETO'), 0]
  const xmp = [0x21, 0xff, 11, ...ascii('XMP DataXMP'), 3, ...ascii('GPS'), 0]
  const dirty = gif({ extra: [...LOOP, ...note, ...xmp], frames: 3, end: [0x3b, ...ascii('<script>')] })
  const out = cleanGif(dirty)
  assert.deepEqual([out.width, out.height, out.frames], [2, 2, 3])
  assert.deepEqual([...out.bytes], [...gif({ extra: LOOP, frames: 3 })])
  assert.deepEqual([...cleanGif(out.bytes).bytes], [...out.bytes])
  for (const bad of [new Uint8Array(ascii('GIF89a')), gif().subarray(0, 25), gif({ frames: 0 }), gif({ w: 1 }), gif({ extra: [0x99] })]) assert.throws(() => cleanGif(bad), /dañado/)
  assert.throws(() => gifBlob(new Uint8Array(MAX_GIF.avatar + 1), 'avatar'), /2 MB/)
  assert.throws(() => gifBlob(gif({ w: 5000 }), 'banner'), /demasiado grande/)
  assert.throws(() => gifBlob(gif({ frames: 601 }), 'avatar'), /fotogramas/)
})

const vp8x = (flags, w, h) => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBPVP8X'), 10, 0, 0, 0, flags, 0, 0, 0, (w - 1) & 255, (w - 1) >> 8, 0, (h - 1) & 255, (h - 1) >> 8, 0])
test('lo descargado se comprueba por sus bytes: ni HTML, SVG, PNG, animaciones ocultas ni medidas enormes', async () => {
  assert.equal(safeMedia(gif()).type, 'image/gif')
  assert.equal(safeMedia(vp8x(0, 256, 256)).type, 'image/webp')
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 1, 0, 2, 0, 1, 1, 0x11, 0])
  assert.deepEqual(imageSize(jpg), { width: 512, height: 256, animated: false })
  for (const bad of [new Uint8Array(), new Uint8Array(ascii('<svg onload=alert(1)>')), new Uint8Array(ascii('<!doctype html>')), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), vp8x(2, 256, 256), vp8x(0, 9000, 9000), new Uint8Array(MAX_FILE + 1)]) assert.throws(() => safeMedia(bad))
  assert.ok(isGif(gif()) && !isGif(jpg))
  assert.match(await fileNameOf(safeMedia(gif())), /^[0-9a-f]{32}\.gif$/)
  // La descarga solo admite rutas del bucket propio.
  for (const path of ['https://x.ejemplo/a.gif', '../a.webp', `${FOLDER}/a.webp`, '']) await assert.rejects(createSocial({}).download(path), { kind: 'invalid' })
})

test('qué imagen propia se ve: la de aquí, la de la cuenta o la foto fija', () => {
  const blob = new Blob(['x'])
  const me = { avatar: FILE('a', 'gif'), banner: FILE('b') }
  const at = (kind, rec, my = me, more = {}) => chooseMedia({ kind, rec, me: my, uid: 'u', photoAt: 5, ...more })
  assert.equal(at('banner', { blob, owner: '', file: '' }, null), 'local')
  assert.equal(at('banner', { blob, owner: 'otra', file: '' }, null), 'none') // de otra cuenta
  assert.equal(at('avatar', { blob, photoAt: 4, owner: 'u', file: '' }, null), 'none') // la foto fija cambió después
  assert.deepEqual([at('avatar', undefined), at('banner', undefined)], ['remote', 'remote'])
  assert.equal(at('avatar', undefined, { ...me, avatar: FILE('a') }), 'none') // foto fija: ya viaja con el perfil
  assert.equal(at('banner', { blob, owner: 'u', file: me.banner }), 'local')
  assert.equal(at('banner', { blob, owner: 'u', file: FILE('c') }), 'remote') // cambió en otro dispositivo
  assert.equal(at('banner', { blob, owner: 'u', file: FILE('c') }, { ...me, banner: '' }), 'none')
  assert.equal(at('banner', { blob, owner: 'u', file: '', pending: true }), 'local')
})

test('perfil público tras Empezar de 0: nivel 1, racha 0, insignias intactas y ni rastro de la marca de corte', () => {
  const mine = statsForCard({ level: { level: 1, reset: { n: 1 } }, streak: 0, badges: { reader: '2026-08-31' }, today: '2026-12-24' })
  assert.deepEqual(mine, { level: 1, streak: 0, badges: ['reader'] })
  assert.deepEqual(Object.keys(readCard({ username: 'ana_prueba', ...mine, reset: { n: 1 }, notes: ['x'], debts: [1], habits: ['Leer'], email: 'a@b.co' })).sort(), ['avatar', 'badges', 'banner', 'level', 'streak', 'username'])
})
