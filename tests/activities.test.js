// Insignias de deportes, hobbys y estudio: qué hábito cuenta para cuál, sus mínimos y su XP.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ACTIVITY_IDS, activityOf, minTimes } from '../src/lib/activities.js'
import { BADGES, CATEGORIES, habitBadges } from '../src/lib/badges.js'
import { validateData } from '../src/lib/useStore.js'
import { shiftDay, validateStats } from '../src/lib/stats.js'
import { fromKey, weekdayIndex } from '../src/lib/dates.js'

const TODAY = '2026-12-21'
const days = (from, to) => { const out = []; for (let k = from; k <= to; k = shiftDay(k, 1)) out.push(k); return out }
const run = (habits, from, { skip = [], completions } = {}) => habitBadges({
  ...validateData({ habits: habits.map((h) => ({ createdAt: from, freq: { type: 'weekly', days: [5] }, ...h })), completions: completions || Object.fromEntries(days(from, TODAY).filter((d) => !skip.includes(d)).map((d) => [d, habits.flatMap((h) => [h.id, ...(h.items || []).map((i) => i.id)])])) }),
  archive: [], slips: {}, stats: validateStats({ closingDay: 'last' }), today: TODAY,
})

test('cada nombre va a su actividad', () => {
  const cases = {
    swim: ['Natación', 'Nadar 30 min', 'Entrenar natación', 'Clase de natación', 'Ir a la piscina'],
    tennis: ['Tenis', 'Clase de tenis', 'Entrenamiento de tenis'],
    football: ['Fútbol con amigos', 'Pichanga', 'Fulbito'], golf: ['Golf', 'Practicar putting'],
    climb: ['Escalada', 'Boulder', 'Rocódromo'], fronton: ['Frontón', 'Frontenis'],
    basket: ['Básquet', 'Jugar basketball', 'Baloncesto'], volley: ['Vóley', 'Voleibol playa'],
    athletics: ['Correr 5 km', 'Salir a trotar', 'Atletismo'], cycling: ['Bici', 'Ciclismo', 'Spinning'],
    martial: ['Karate', 'Clase de judo', 'Muay thai', 'Boxeo'],
    art: ['Pintar', 'Dibujar 20 min', 'Clase de acuarela'], photo: ['Fotografía', 'Salir a tomar fotos'],
    cooking: ['Cocinar', 'Clase de cocina', 'Preparar el almuerzo'],
    class: ['Ir a clases', 'Clase de inglés', 'Clase de guitarra', 'Asistencia a clase', 'Clase de matemáticas', 'Ir a la universidad'],
    gym: ['Gym', 'Entrenar piernas', 'Crossfit'],
    pingpong: ['Ping pong', 'Tenis de mesa'], yoga: ['Clase de yoga', 'Pilates'], dance: ['Bailar', 'Zumba'], hike: ['Caminar 30 min', 'Senderismo'], skate: ['Patinar', 'Skate'],
    language: ['Inglés 20 min', 'Ejercicios de inglés', 'Duolingo'], code: ['Programar', 'Practicar código'], writing: ['Escribir 200 palabras', 'Journaling'], study: ['Estudiar', 'Repasar apuntes'],
    music: ['Tocar guitarra', 'Piano'], meditate: ['Meditar', 'Respiración'], hydrate: ['Tomar agua', '2 litros de agua'], sleep: ['Dormir 8 horas', 'Acostarme temprano'], reader: ['Leer', 'Leer sobre cocina', 'Lectura 20 páginas'],
  }
  for (const [id, names] of Object.entries(cases)) for (const n of names) assert.equal(activityOf(n), id, n)
  assert.deepEqual(Object.keys(cases).sort(), [...ACTIVITY_IDS].sort())
})

test('lo que solo se parece no cuenta', () => {
  for (const n of ['Ver fútbol', 'Pagar el gym', 'Lavar los tenis', 'Llevar a Leo a natación', 'Comprar pintura', 'Pintarme las uñas', 'Pintar la pared', 'Ordenar la cocina', 'Correr backup', 'Tests: correr la app', 'Escalar el negocio', 'Preparar la clase', 'Dictar clases', 'Foto de perfil', 'Foto de carné', 'Leer correos', 'Fifa', 'Agua', 'Regar con agua las plantas', 'Comida china', 'Programar cita médica', 'Escribir a mamá', 'Escuchar piano', 'Dormir al bebé', 'Estudio de mercado', '', null]) assert.equal(activityOf(n), '', String(n))
})

test('una vez por semana basta si no se falta; faltar una no llega al 85 %', () => {
  const swim = [{ id: 's', name: 'Natación' }]
  const won = run(swim, '2026-11-01')
  assert.equal(won.swim.on, '2026-11-30')
  assert.equal(won.gym.on, '')
  const sat = days('2026-11-01', '2026-11-30').find((d) => weekdayIndex(fromKey(d)) === 5)
  assert.equal(run(swim, '2026-11-01', { skip: [sat] }).swim.on, '')
  assert.equal(run([{ id: 's', name: 'Natación' }], '2026-11-10').swim.on, '') // ciclo incompleto
  assert.deepEqual([minTimes('swim'), minTimes('gym'), minTimes('reader')], [4, 8, 8])
})

test('un hábito suma para una sola insignia; las subtareas de una carpeta, cada una por la suya', () => {
  const one = run([{ id: 'a', name: 'Clase de tenis' }], '2026-11-01')
  assert.deepEqual(Object.keys(one).filter((k) => one[k].on && ACTIVITY_IDS.includes(k)), ['tennis'])
  const folder = run([{ id: 'f', name: 'Fin de semana', items: [{ id: 'x', name: 'Fútbol' }, { id: 'y', name: 'Cocinar' }] }], '2026-11-01')
  assert.ok(folder.football.on && folder.cooking.on && !folder.golf.on)
})

test('catálogo: todas con categoría, requisito e icono, y las nuevas valen poco', () => {
  const cats = CATEGORIES.map(([c]) => c)
  const icons = readFileSync(new URL('../src/components/BadgeMedal.jsx', import.meta.url), 'utf8')
  for (const b of BADGES) {
    assert.ok(cats.includes(b.cat) && b.how && b.name, b.id)
    assert.match(icons, new RegExp(`^\\s+${b.id}: <`, 'm'), `icono de ${b.id}`)
  }
  for (const n of ['Gym bro', 'Nadador constante', 'Tenista de fondo', 'Cancha maestra', 'Precisión en green', 'Muro firme', 'Reflejo de frontón', 'Lector habitual', 'Trazo vivo', 'Mirada de autor', 'Fogón constante', 'Aula al día', 'Economista disciplinado', 'Inversor frío', 'Inquebrantable', 'Arquitecto del tiempo', 'Francotirador de metas', 'Año de hierro']) assert.ok(BADGES.some((b) => b.name === n), n)
  const added = BADGES.slice(8)
  assert.equal(added.length, 39)
  assert.ok(added.every((b) => b.xp === 50 || b.xp === 0))
  // Las que cuentan algo que ya da XP (rachas, días limpios, metas, ciclos) no suman otra vez.
  assert.deepEqual(BADGES.filter((b) => !b.xp).map((b) => b.id), ['rooted', 'balance', 'spark', 'tide', 'century', 'comeback', 'freedom', 'deep', 'nest'])
})
