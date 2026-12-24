// Planes de mejora para lo más flojo de un mes (lógica pura, determinista). Son recomendaciones generales de
// cambio de conducta: no citan estudios ni enlaces, y así se dice siempre (GENERAL_NOTE). No cambian ningún dato.
import { fold, GOAL, phrasesOf, weakOf, weakQuits } from './advice.js'
import { DEBT_STEPS } from './debts.js'
import { formatMoney } from './finance.js'
import { weakBlocks } from './financeStats.js'
import { slipWord } from './quit.js'

export const GENERAL_NOTE = 'Son recomendaciones generales, sin fuente web verificada en esta sesión.'
export const HEALTH_NOTE = 'Si hay consumo alto, o temblores, sudor o ansiedad al parar, habla con un profesional de salud antes de dejarlo: en una dependencia del alcohol, cortar de golpe puede ser peligroso.'
export const SUPPORT_NOTE = 'Si se te hace difícil por tu cuenta, un profesional de salud puede ayudarte. Pedir apoyo también es parte del plan.'
const MAX_AREAS = 3

const PRINCIPLE = {
  build: 'Intenciones de implementación («si pasa X, hago Y») y menos fricción para empezar.',
  quit: 'Cambiar los disparadores del entorno y poner fricción antes del impulso.',
  finance: 'Decidir el límite antes de gastar y poner fricción a la compra impulsiva.',
}

// [patrón sobre el nombre, tema para buscar en la web, pasos]. El tema es genérico: nunca lleva el nombre del hábito.
const QUIT = [
  [/alcohol|cerveza|\bvinos?\b|\btragos?\b|licor|beber|borrach|\bron\b|pisco/, 'cómo reducir el consumo de alcohol con cambios de hábitos', [
    'Decide antes de salir cuántas serán y dilo en voz alta a alguien de confianza.',
    'No tengas en casa lo que quieres moderar. Si aparece la ocasión, empieza y alterna con agua.',
    'Elige una respuesta para cuando te ofrezcan: corta, amable y ya ensayada.',
  ], HEALTH_NOTE],
  [/fumar|tabaco|cigar|vape|nicotina/, 'estrategias de conducta para dejar de fumar', [
    'Anota en qué tres momentos aparece el impulso (café, espera, salida) y cambia uno esta semana.',
    'Saca encendedores, ceniceros y cajetillas de donde pasas el día.',
    'Si llega el impulso, espera diez minutos y camina o toma agua. Suele bajar antes.',
  ], SUPPORT_NOTE],
  [/marihuana|cannabis|cocaina|droga|pastilla|apuesta|apostar|casino|tragamoneda/, 'estrategias de conducta para reducir un consumo o una conducta adictiva', [
    'Identifica con quién, dónde y a qué hora ocurre, y cambia primero lo más fácil de evitar.',
    'Pon una barrera real: bloquea la app, no lleves efectivo o avisa a alguien antes.',
    'Prepara qué harás en los primeros diez minutos del impulso.',
  ], SUPPORT_NOTE],
  [/celular|redes|tiktok|instagram|facebook|youtube|pantalla|videojuego|scroll/, 'cómo reducir el tiempo de pantalla con cambios en el entorno', [
    'Saca la app de la pantalla de inicio y cierra la sesión al terminar.',
    'Carga el celular fuera del cuarto y del sitio donde trabajas.',
    'Si lo abres sin querer, suéltalo boca abajo y haz primero la tarea que evitabas.',
  ]],
  [/azucar|dulce|gaseosa|chatarra|comida rapida|snack|galleta|postre/, 'cómo reducir antojos cambiando el entorno en casa', [
    'No lo compres en la compra grande: que cada vez exija salir a buscarlo.',
    'Deja a la vista la alternativa que sí quieres.',
    'Si llega el antojo, toma agua y espera diez minutos antes de decidir.',
  ]],
]
const QUIT_ANY = ['cómo dejar una costumbre cambiando sus disparadores', [
  'Anota qué pasa justo antes: lugar, hora, compañía o emoción. Ahí está el disparador.',
  'Añade un obstáculo de veinte segundos entre el impulso y la acción.',
  'Escribe tu «si pasa X, hago Y» y déjalo donde ocurre.',
]]
const BUILD_TOPIC = [
  [/medita|respira|mindful|yoga/, 'cómo retomar la meditación con sesiones cortas'],
  [/\bleer|lectura|libro|pagina/, 'cómo retomar la lectura diaria con bloques cortos'],
  [/correr|trotar|caminar|gym|gimnasio|entren|ejercicio|pesas|bici|nadar|futbol|estira/, 'cómo retomar el ejercicio con constancia y sesiones cortas'],
  [/dormir|sueno|acostar|levantar|madrug|despert/, 'hábitos para mejorar la regularidad del sueño'],
  [/estudi|repas|ingles|idioma|curso|clase|program|practic/, 'cómo sostener una rutina de estudio con bloques cortos'],
]
const MONEY = {
  needs: ['cómo reducir gastos fijos y de primera necesidad del hogar', [
    'Lista tus tres pagos fijos más altos y pide otra tarifa o plan en uno.',
    'Haz la compra con lista y un solo día por semana.',
    'Si el exceso se repite, quizá el porcentaje no es realista: revísalo en Finanzas antes del próximo ciclo.',
  ]],
  wants: ['cómo controlar los gastos por impulso', [
    'Pon un monto semanal para gustos y míralo antes de pagar, no después.',
    'Espera un día entero antes de cualquier compra no planeada.',
    'Quita la tarjeta guardada de las apps donde más compras.',
  ]],
  savings: ['cómo automatizar el ahorro mensual', [
    'Aparta el ahorro el día que te pagan, antes de gastar.',
    'Déjalo programado como gasto fijo de Ahorro / Inversión.',
    'Si no llegas al total, empieza por la mitad y súbela cada ciclo.',
  ]],
}

const buildArea = (i) => {
  const n = fold(i.name)
  return {
    name: i.name, kind: 'build', reason: `${i.done} de ${i.total} (${i.pct} %)`, principle: PRINCIPLE.build,
    steps: [...phrasesOf(i), 'Si un día no puedes, haz la versión de dos minutos y no dejes pasar dos días seguidos.'],
    topic: BUILD_TOPIC.find(([re]) => re.test(n))?.[1] || 'cómo retomar un hábito diario con pasos pequeños',
  }
}
function quitArea(q) {
  const found = QUIT.find(([re]) => re.test(fold(q.name)))
  const [topic, steps, health] = found ? found.slice(1) : QUIT_ANY
  return { name: q.name, kind: q.kind, reason: `${q.used} ${slipWord(q.kind, q.used)}${q.kind === 'quit_limit' ? `, límite ${q.limit}` : ''}`, principle: PRINCIPLE.quit, steps, topic, ...(health ? { health } : {}) }
}
const moneyArea = (b) => ({ name: b.label, kind: 'finance', reason: b.over ? 'por encima de lo asignado' : 'por debajo de lo asignado', principle: PRINCIPLE.finance, steps: MONEY[b.id][1], topic: MONEY[b.id][0] })

// Abonos a deudas de consumo en Gustos: pide atención aunque el bloque no se haya pasado.
const debtArea = (s) => ({ name: 'Deudas de consumo', kind: 'finance', reason: `${formatMoney(s.debt, s.currency)} de Gustos`, principle: PRINCIPLE.finance, steps: [...DEBT_STEPS, 'Si algún mes sobra dinero, adelanta la cuota siguiente antes de darte un gusto.'], topic: 'cómo organizar el presupuesto para terminar de pagar una deuda de consumo' })

export const moneyStep = (id) => MONEY[id][1][0]

export const isQuitTopic = (name) => QUIT.some(([re]) => re.test(fold(name)))

// scope: 'habits' | 'finance'. s: un mes de monthStats, un ciclo de financeStats o un cierre guardado.
// -> { areas: [{ name, kind, reason, principle, steps, topic, health? }], note }, sin áreas si no hay nada flojo.
export function improvementPlan(scope, s) {
  const [quits, builds] = scope === 'finance' ? [[], [...(s.debt > 0 ? [debtArea(s)] : []), ...weakBlocks(s).map(moneyArea)]] : [weakQuits(s.quits).map(quitArea), weakOf(withPct(s.items)).map(buildArea)]
  const areas = [quits[0], builds[0], ...(quits[1] ? [quits[1]] : []), ...builds.slice(1)].filter(Boolean) // uno de cada tipo antes de repetir
  return { areas: areas.slice(0, MAX_AREAS), note: GENERAL_NOTE }
}
// Los consejos que un cierre guarda: las áreas flojas de ese momento con dos pasos cada una. [] si no hubo ninguna.
// -> [{ name, kind, reason, steps, health? }]
const MAX_STEPS = 2
export const closingAdvice = (scope, s) => improvementPlan(scope, s).areas.map(({ name, kind, reason, steps, health }) => ({ name, kind, reason, steps: steps.slice(0, MAX_STEPS), ...(health ? { health } : {}) }))
const line = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '')
export function validateAdvice(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_AREAS).map((a) => {
    const name = line(a?.name, 120)
    const steps = (Array.isArray(a?.steps) ? a.steps : []).slice(0, MAX_STEPS).map((s) => line(s, 300)).filter(Boolean)
    const health = line(a?.health, 300)
    return name && steps.length ? { name, kind: ['build', 'quit_strict', 'quit_limit', 'finance'].includes(a.kind) ? a.kind : 'build', reason: line(a.reason, 120), steps, ...(health ? { health } : {}) } : null
  }).filter(Boolean)
}

// Los cierres guardan hecho/total; el porcentaje se saca de ahí.
export const withPct = (items) => items.map((i) => ({ ...i, pct: i.pct ?? Math.min(i.done === i.total ? 100 : 99, Math.round((i.done / i.total) * 100)) })).sort((a, b) => a.pct - b.pct)

// Plan para algo que nombró el usuario, tenga o no datos flojos.
export function planForHabit(name, kind = 'build', stats = {}) {
  const base = kind === 'build' ? buildArea({ name, kind: stats.kind || 'hábito', done: stats.done ?? 0, total: stats.total ?? 0, pct: stats.pct ?? 0 }) : quitArea({ name, kind, used: stats.used ?? 0, limit: stats.limit ?? 0 })
  return { areas: [{ ...base, ...((stats.total ?? stats.days) ? {} : { reason: '' }) }], note: GENERAL_NOTE }
}

// ¿Un cierre pide consejo?
export const needsAdvice = (pct) => pct != null && pct < GOAL
