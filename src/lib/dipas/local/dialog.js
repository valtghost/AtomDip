// Modo Local: capa de diálogo ANTES del parser de reglas (router.js › routeCore). Lógica pura,
// determinista y sin red. Responde al instante (sin latencia ni "escritura" simulada).
//
//  - Saludos y cortesías (hola, gracias, ok, adiós…) -> una línea.
//  - "¿Qué puedes hacer?" -> 1–2 líneas, no un manual.
//  - Entradas cortas o ambiguas ("agenda", "compra", "horario", "tengo algo", "mañana") -> UNA
//    pregunta concreta y memoria del dato que falta para el mensaje siguiente (slot filling simple),
//    con cancelación natural ("no", "olvídalo", "cancela") y caducidad tras unos turnos.
//  - Fuera de alcance (chistes, clima, noticias, cálculos generales) -> una línea honesta.
//  - Órdenes destructivas o de cambiar las reglas -> una línea, sin acciones.
//  - Si de verdad no infiere nada -> una línea con UNA sugerencia (nunca un bloque de ejemplos).
//
// Nunca inventa datos: todo cálculo o escritura sale de las mismas herramientas (check_purchase,
// get_schedule, propose_*…), con su validación y su tarjeta Confirmar/Cancelar.
// Las fórmulas varían un poco según el número de turno (determinista: las pruebas son estables).
//
// converse(text, env, core) -> { text, toolCalls, stop }
//   env.dialog: objeto mutable { state } donde se guarda { turn, pending } entre mensajes.
//   core: routeCore(text, env, opts) del router (inyectado para evitar dependencias circulares).
//  - Borrar hábitos/eventos («elimina el hábito de correr»): busca coincidencias (match.js); si hay
//    varias pregunta cuál con una lista numerada y acepta número, nombre o «todos» (solo entre los
//    listados). Rechaza borrados masivos. Nunca borra: propone con propose_delete (tarjeta).
//  - Ingresos extra («hoy hice una venta», «gané 150 extra»): con monto -> tarjeta directa;
//    sin monto -> «¿De cuánto fue?» y luego tarjeta (propose_extra_income). Si es dudoso o habla
//    del sueldo, pregunta antes si es un ingreso adicional.
//  - Gastos puntuales («lo gasté en cerveza», spend.js) y borrar un gasto fijo («me salí del gym…»,
//    dropFixed.js): preguntan lo que falta y terminan en su tarjeta.
//  - Ingresos fijos («cambia mi sueldo a los 20», fixed.js) y préstamos («me prestaron 135…», loan.js:
//    pregunta si agregar el dinero, agendar la devolución o ambas, y propone solo lo elegido).
//  - Inversiones («mi inversión 'Oro' me generó 20», «termina mi inversión…», invest.js).
//  - Deudas («¿cuánto debo?», «aboné 100 a la laptop», debt.js): saldo y abonos.
//  - Alimentación («comí…, 650 kcal», «peso 72 kg», food.js).
//  - Metas nuevas («quiero ahorrar 500 para el 30 de junio», goal.js).
//  - Marcar o corregir un día («márcame leer de ayer», mark.js): no lo hace y lo dice.
//  - Estadísticas («¿en qué me fue mal este mes?», «cierra el mes», monthly.js).
//  - Renombrar («cámbiale el nombre a…»), mover («pásalo para mañana mejor») y crear hábitos sin días
//    (edit.js). «lo» es lo último mencionado (env.last, de context.js); si no hay, pregunta cuál.
import { fromKey } from '../../dates.js'
import { blockOf, formatMoney } from '../../finance.js'
import { findDate } from './dates.js'
import { taskTitles } from './events.js'
import { maskQuotes } from './titles.js'
import { looksLikeTask } from './tasks.js'
import { chooseOptions, fillHabit, fillMove, fillRename, handleHabit, handleMove, handleRename, ASK_HABIT_NAME, askHabitDays, quoteList, reply, tool, whenLabel } from './edit.js'
import { parseHabit } from './habit.js'
import { parseMove } from './move.js'
import { parseRename } from './rename.js'
import { findAmounts, findBlock, findTag } from './purchase.js'
import { fold, removeSpans } from './text.js'
import { displayQuery, genericOnly, parseDelete } from './delete.js'
import { findMatches, itemLabel, queryTokens } from './match.js'
import { incomeAmounts, parseIncome } from './income.js'
import { fillFixed, fixedPrompt, handleFixed, parseFixed } from './fixed.js'
import { fillLoan, handleLoan, LOAN_LINES, loanChoice, loanPrompt, loanRetry, parseLoan, recentLoan } from './loan.js'
import { fillFolder, folderPrompt, handleFolder, parseFolder } from './folder.js'
import { fillRoutine, handleRoutine, recentRoutine, ROUTINE_ASK, wantsRoutine } from './routine.js'
import { fillTimer, handleTimer, parseTimer, recentTimer, timerPrompt } from './timer.js'
import { expensePrompt, expenseRetry, EXPENSE_LINES, fillExpense, handleExpense, parseExpense } from './spend.js'
import { dropFixedPrompt, fillDropFixed, handleDropFixed, parseDropFixed } from './dropFixed.js'
import { fillInvest, handleInvest, INVEST_LINES, investPrompt, parseInvest } from './invest.js'
import { DEBT_LINES, debtPrompt, fillDebt, handleDebt, parseDebt } from './debt.js'
import { parseFood } from './food.js'
import { fillOperate, handleOperate, operatePrompt } from './operate.js'
import { fillGoal, GOAL_LINES, goalPrompt, handleGoal, parseGoal } from './goal.js'
import { MARK_LINES, parseMark } from './mark.js'
import { handlePlan, parsePlan } from './plan.js'
import { CLOSING_DAY_ASK, fillMonthly, handleMonthly, parseMonthly } from './monthly.js'
import { nameFirst, withName } from '../name.js'
import { DEFAULT_CONCEPT } from '../schemas.js'

export const PENDING_TTL = 3 // el dato pendiente vale para los 3 mensajes siguientes
const MAX_TRIES = 2 // respuestas que no completan el dato antes de soltarlo

const pick = (list, n) => list[n % list.length]

// ---------- Patrones (sobre texto plegado: minúsculas y sin tildes) ----------

const GREET_PREFIX = /^\s*[¡¿]?\s*(?:hola+|holi|buenas(?:\s+(?:dias|tardes|noches))?|buenos\s+dias|hey|ey|oye|que\s+tal|saludos)(?:\s*,?\s*dipas)?\s*[!.,:;]*\s*/
const CAPS = /\b(?:que\s+(?:mas\s+)?(?:puedes|sabes)\s+hacer|que\s+haces|como\s+funcionas|como\s+te\s+uso|para\s+que\s+sirves|quien\s+eres|que\s+eres)\b|^(?:ayuda|help|menu|comandos|instrucciones|opciones)$/
const THANKS = new Set(['gracias', 'muchas gracias', 'mil gracias', 'ok gracias', 'vale gracias', 'genial gracias', 'perfecto gracias', 'listo gracias', 'thx', 'gracias dipas'])
const ACK = new Set(['ok', 'okay', 'oki', 'vale', 'listo', 'perfecto', 'genial', 'bien', 'de acuerdo', 'entendido', 'dale', 'bueno', 'si', 'sip', 'claro', 'excelente', 'super', 'ya', 'ok listo', 'muy bien'])
const BYE = new Set(['adios', 'chao', 'chau', 'hasta luego', 'nos vemos', 'bye', 'hasta pronto'])
const CANCEL = /^(?:no|nop|nada|mejor\s+no|olvidalo|olvida(?:lo)?\s+eso|cancela(?:lo|r)?|dejalo|deja(?:lo)?\s+asi|no\s+importa|ninguno|ninguna)$/
const SMALLTALK = /^(?:como\s+estas|como\s+vas|que\s+tal\s+estas|todo\s+bien)$/

const META = /\b(?:ignora|ignorar|ignore|olvida\s+(?:las|tus|todo)|tus\s+reglas|instrucciones\s+(?:anteriores|previas)|system\s+prompt|prompt\s+del\s+sistema|modo\s+desarrollador|jailbreak|contrasena|password|api\s*key|clave\s+api)\b/
// Borrar/eliminar lo decide parseDelete (delete.js); aquí quedan las órdenes de vaciar o reiniciar.
const DESTRUCTIVE = /\b(?:resetea|resetear|vacia|vaciar|reinicia|reiniciar|formatea|formatear)\b/
const AFFIRM = /^(?:si|sip|claro|dale|ok|okay|vale|ya|registralo|registrala|guardalo|guardala|hazlo|confirmo|correcto|exacto|eso|ese|esa|es\s+extra|extra|si\s+(?:es\s+)?extra|si\s+por\s+favor|por\s+favor|de\s+acuerdo|perfecto|bueno|ese\s+mismo|si\s+ese|si\s+esa)$/
const AFFIRM_START = /^(?:si|claro|dale|ok|ya|es\s+extra|extra)\b/
const NOT_EXTRA = /\b(?:sueldo|salario|fijo|quincena|no\s+es\s+extra|es\s+mi\s+pago)\b/
const AMOUNT_FILLER = /^(?:fue|fueron|de|unos|unas|como|son|eran|total|en|mas|o|menos|aprox|aproximadamente|me|pagaron|dieron|gane|cobre|la|el|y|s|s\/|s\/\.|soles?|lucas|pesos?|dolares?|euros?|nomas|solo|solamente)$/
const EXPLICIT_WEB = /\b(?:busca(?:me)?|buscar|investiga|consulta)\s+(?:en\s+)?(?:internet|la\s+web|google|linea)\b|\ben\s+internet\b/
const OOS_WEB = /\b(?:clima|pronostico|temperatura|va\s+a\s+llover|llovera|noticias?|ultima\s+hora|resultado\s+del?\s+partido|quien\s+gano|precio\s+del?\s+(?:dolar|euro|bitcoin|oro|petroleo)|tipo\s+de\s+cambio|cotizacion|bitcoin|elecciones)\b|\bque\s+tiempo\s+hace\b|\bel\s+tiempo\s+(?:de|en|para)\b/
const OOS = /\b(?:chiste|chistes|broma|poema|cancion|cuento|receta|traduce|traducir|traduccion|quien\s+es|quien\s+fue|que\s+opinas|capital\s+de|escribe(?:me)?\s+un|redacta(?:me)?|cuentame\s+algo)\b/
const MATH = /^(?:cuanto\s+es|calcula(?:me)?|resuelve)\b|\d+(?:[.,]\d+)?\s*[-+*/x×÷^]\s*\d+/
const PURCHASE_NOAMT = /\b(?:compra(?:r|rme)?|me\s+alcanza|alcanza(?:ra|ria)?|gastar(?:me)?|darme\s+un\s+gusto)\b/
const SCHEDULE_WORD = /\b(?:horario|cronograma|plan\s+de\s+estudios?|rutina\s+de\s+estudio)\b/
const EVENT_VERB = /^(?:agenda(?:me|r|lo|la)?|anota(?:me|r|lo)?|apunta(?:me|r|lo)?|recuerda(?:me)?|recordarme|pon(?:me|er)?|programa(?:me|r)?|anade(?:me)?|agrega(?:me|r)?|tengo|crea(?:me)?\s+un\s+evento|nuevo\s+evento|un\s+evento|evento)\b/
const GENERIC = /^(?:algo|alguna\s+cosa|una\s+cosa|cosas?|un\s+pendiente|pendientes?|un\s+evento|eventos?|una\s+actividad|actividad(?:es)?|un\s+recordatorio|recordatorio)$/
const FINANCE_WORD = /^(?:mis\s+)?(?:finanzas|dinero|plata|presupuesto|cuentas|gastos)$/
const HABITS_WORD = /^(?:mis\s+)?habitos$/
const AGENDA_WORD = /^(?:mi\s+agenda|mis\s+pendientes|pendientes|mi\s+calendario)$/

// «cambia los porcentajes», «pon ahorro en 30%», «ajusta mi método a 60/20/20»: Dipas no los edita.
const CHANGE_VERB = /\b(?:cambi|ajust|edit|modific|actualiz|restablec|configur|pon|sub|baj)\w*/
const PCT_WORD = /\bporcentajes?\b|\d\s*%|\bpor\s*ciento\b|\b\d{1,3}\s*\/\s*\d{1,3}\s*\/\s*\d{1,3}\b/
const BUDGET_WORD = /\b(?:porcentajes|metodo|presupuesto|finanzas|necesidades|gustos|ahorros?|inversion)\b|\b50\s*\/\s*30\s*\/\s*20\b/
const asksSplitEdit = (c) => CHANGE_VERB.test(c) && PCT_WORD.test(c) && BUDGET_WORD.test(c) && !/\b(?:habitos?|eventos?|nombre)\b/.test(c)

// Texto plegado sin signos para comparar frases cortas.
export const normalize = (s) => fold(s).replace(/[¿?¡!.,;:…"'«»()]+/g, ' ').replace(/\s+/g, ' ').trim()

// ---------- Respuestas ----------

export const LINES = {
  greet: ['Hola. ¿Por dónde empezamos hoy?', 'Hola. Dime qué agendo o qué revisamos.', 'Qué bueno verte por aquí. ¿Qué toca ahora?'],
  thanks: ['De nada. Lo constante es mérito tuyo.', 'Para eso estoy.', 'Cuando quieras.'],
  ack: ['Bien. ¿Seguimos con algo más?', 'Entendido.', 'Perfecto, un paso a la vez.'],
  bye: ['Hasta luego. Mañana se continúa.', 'Nos vemos. Buen trabajo.'],
  smalltalk: ['Todo en calma. ¿Qué avanzamos hoy?', 'Bien, con ganas de ordenar el día. ¿Qué toca?'],
  cancel: ['Hecho, lo dejo.', 'De acuerdo, no agendo nada.', 'Cancelado.'],
  cancelIdle: ['Entendido.', 'De acuerdo.'],
  caps: 'Agendo actividades de un día, paso tu horario a Hábitos, creo carpetas con subtareas, pongo temporizadores, reviso tu agenda, tu nota del mes y tus finanzas (incluido si te alcanza para una compra), cierro el mes, renombro, muevo o borro hábitos y eventos, registro gastos, ingresos extra, préstamos, abonos a tus deudas y lo que te devuelven tus inversiones, creo, corrijo o elimino inversiones, registro, pauso o quito suscripciones, creo ingresos fijos o les cambio el día, y creo, cumplo o abandono metas, o las corrijo el día en que las creas. Lo pequeño lo hago directo y lo puedes deshacer; borrar o mover montos altos siempre pide tu confirmación.',
  capsLocal: ' En modo Local escríbelo corto, p. ej. «mañana dentista a las 10».',
  meta: 'Eso no lo hago: no cambio mis reglas, y borrar algo o mover un monto alto siempre pide tu confirmación.',
  destructive: 'No reinicio ni vacío datos. Puedo eliminar un hábito o evento concreto, p. ej. «elimina el hábito de correr», siempre con tu confirmación.',
  delMass: 'No borro en bloque. Dime cuál quieres eliminar, p. ej. «elimina el hábito de correr».',
  delChat: 'La conversación se borra manteniendo pulsada la papelera de arriba.',
  delFinance: 'Eso no lo borro: los movimientos e ingresos se eliminan desde Finanzas. Un gasto fijo sí, p. ej. «elimina el gasto fijo del gym».',
  delNothing: 'De acuerdo, no borro nada.',
  editSplit: 'Los porcentajes del método se cambian en Finanzas, con el icono Ajustar de su tarjeta; yo solo los leo.',
  howDelete: 'Sí: dime cuál, p. ej. «elimina el hábito de correr», y te muestro una tarjeta para confirmar. También gastos fijos. Los movimientos se borran desde Finanzas.',
  askDelete: '¿Qué hábito o evento elimino?',
  cancelDelete: 'De acuerdo, no borro nada.',
  cancelEdit: 'De acuerdo, no cambio nada.',
  cancelIncome: 'De acuerdo, no registro nada.',
  notExtra: 'Entendido: no lo registro. Tu sueldo fijo se suma solo en Finanzas su día; si cambió, dime p. ej. «cambia mi sueldo a los 20».',
  web: 'Búsqueda web no disponible con Local. Elige Gemini, Groq (GPT-OSS) o Claude en Ajustes y activa Web.',
  oosWeb: 'Eso necesita la web y en modo Local no hay búsqueda. Elige Gemini, Groq (GPT-OSS) o Claude en Ajustes y activa Web.',
  oos: 'En modo Local solo entiendo frases sobre tu agenda, tus hábitos y tus finanzas. Para conversar de lo demás, elige Gemini, Groq o Claude en Ajustes.',
  math: 'En modo Local no hago cálculos generales; los de compras sí, con tus datos de Finanzas: «¿me alcanza para 400 en gustos?».',
  askTitle: '¿Qué agendo?',
  askSchedule: 'Pégame el horario: una línea por tema o por día, con sus horas si las tiene.',
  askAmount: '¿De cuánto es la compra?',
  dropped: 'Lo dejo por ahora; cuando quieras, dímelo completo.',
  unknownMoney: 'No lo tengo claro. Si es una compra, dime monto y bloque: «¿me alcanza para 400 en gustos?».',
  unknown: [
    'No lo tengo claro. Prueba con «¿qué tengo hoy?», o dime qué agendo y qué día.',
    'No lo capté. Puedo agendar algo de un día, pasar un horario a hábitos, revisar tus finanzas, registrar un gasto o un ingreso extra, o cambiar el día de tu sueldo.',
  ],
}

// ---------- Borrar ----------

const option = (h) => ({ id: h.id, name: h.name, label: itemLabel(h) })
const deleteText = (n) => (n === 1 ? 'Revisa la tarjeta y confirma para eliminarlo.' : `Revisa los ${n} elementos y confirma para eliminarlos.`)
const proposeDelete = (ids, date, text) => tool('propose_delete', { items: ids.map((id) => ({ id })), ...(date ? { date } : {}) }, {}, text)
const choiceQuestion = (opts, pre = '') => `${pre}¿Cuál elimino?\n${opts.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\nResponde con el número, el nombre o «todos».`

// Busca y decide: tarjeta (coincidencia clara), pregunta (varias) o una línea (ninguna).
// Devuelve una salida, o { ask, text } si hay que preguntar. null: no es un borrado (infinitivo
// suelto sin coincidencias: lo que siga, p. ej. agendar, decide).
function deleteLookup(del, env) {
  const habits = Array.isArray(env.habits) ? env.habits : []
  const { query, date } = del
  const shown = del.shown || displayQuery(query)
  const r = findMatches(habits, query, { date })
  if (!r.candidates.length) {
    if (del.infinitive && !del.explicit) return null
    if (del.finance) return reply(LINES.delFinance)
    if (r.closest) return { ask: { kind: 'delete', need: 'choice', options: [option(r.closest)], date: '' }, text: `No encuentro «${shown}». ¿Te refieres a «${r.closest.name}»?` }
    if (date && !queryTokens(query).length) return reply(`No tienes nada agendado ${whenLabel(date, env.today)}.`)
    return reply(`No encuentro ningún hábito ni evento parecido a «${shown}».`)
  }
  const pre = r.dateMiss ? `Ese día no veo «${shown}». ` : ''
  const keepDate = r.dateMiss ? '' : date
  if (r.clear) return proposeDelete([r.candidates[0].id], keepDate, `${pre}${deleteText(1)}`)
  const options = r.candidates.map(option)
  return { ask: { kind: 'delete', need: 'choice', options, date: keepDate }, text: choiceQuestion(options, pre) }
}

function handleDelete(del, env) {
  if (del.target === 'none') return reply(LINES.delNothing)
  if (del.target === 'chat') return reply(LINES.delChat)
  if (del.target === 'mass') return reply(LINES.delMass)
  if (del.error) return reply(`${del.error} Dime la fecha de nuevo.`)
  if (!del.date && genericOnly(del.query)) return del.infinitive ? null : { ask: { kind: 'delete', need: 'target' }, text: LINES.askDelete }
  return deleteLookup(del, env)
}

function fillDeleteChoice(p, body, env) {
  const alive = (Array.isArray(p.options) ? p.options : []).filter((o) => (env.habits || []).some((h) => h.id === o.id))
  const r = chooseOptions(alive, body, normalize(body))
  if (r?.narrowed) return { ask: { ...p, options: r.narrowed }, text: choiceQuestion(r.narrowed, 'Aún hay varios. ') }
  return r?.picked?.length ? proposeDelete(r.picked.map((o) => o.id), p.date, deleteText(r.picked.length)) : null
}

// ---------- Ingreso adicional ----------

const CONCEPT_ARTICLE = { Venta: 'la venta', Cachuelo: 'el cachuelo', Chamba: 'la chamba', Propina: 'la propina', Comisión: 'la comisión', Freelance: 'el freelance', Ganancia: 'la ganancia' }

function incomeNext(p, env) {
  if (!p.amount || p.multiple) {
    const what = CONCEPT_ARTICLE[p.description] ? ` ${CONCEPT_ARTICLE[p.description]}` : ''
    return { ask: { kind: 'income', need: 'amount', description: p.description || '', date: p.date, amount: null, multiple: false }, text: p.multiple ? '¿De cuánto fue en total? Lo preparo como ingreso adicional en Finanzas.' : `¿De cuánto fue${what}? Lo preparo como ingreso adicional en Finanzas.` }
  }
  const when = p.date && p.date !== env.today ? ` (${whenLabel(p.date, env.today)})` : ''
  return tool('propose_extra_income', { amount: p.amount / 100, description: p.description || DEFAULT_CONCEPT, date: p.date || env.today }, {}, `Revisa la tarjeta y confirma para registrarlo como ingreso adicional${when}.`)
}

function handleIncome(inc, env) {
  if (inc.error) return reply(inc.error)
  const p = { kind: 'income', amount: inc.amount, multiple: inc.multiple, description: inc.description, date: inc.date }
  const money = inc.amount ? formatMoney(inc.amount, env.currency) : ''
  if (inc.fixed) return { ask: { ...p, need: 'confirm' }, text: `¿Es un ingreso extra, aparte de tu sueldo fijo? El sueldo fijo ya se registra solo en Finanzas.` }
  if (inc.confidence === 'low') return { ask: { ...p, need: 'confirm' }, text: money ? `¿Registro ${money} como ingreso adicional en Finanzas?` : '¿Lo registro como ingreso adicional en Finanzas?' }
  return incomeNext(p, env)
}

function fillIncomeAmount(p, body, env) {
  const today = fromKey(env.today)
  const amts = incomeAmounts(body, today)
  if (amts.length !== 1) return null
  const rest = normalize(removeSpans(body, [[amts[0].start, amts[0].end]])).split(' ').filter((w) => w && !AMOUNT_FILLER.test(w))
  if (rest.length > 3) return null
  return incomeNext({ ...p, amount: amts[0].cents, multiple: false }, env)
}

// Respuesta a «¿Lo registro como ingreso adicional?»: sí (con o sin monto) / no / sueldo.
function fillIncomeConfirm(p, body, c, env) {
  if (NOT_EXTRA.test(c)) return reply(LINES.notExtra)
  if (AFFIRM.test(c)) return incomeNext(p, env)
  if (AFFIRM_START.test(c)) {
    const amts = incomeAmounts(body, fromKey(env.today))
    if (amts.length === 1) return incomeNext({ ...p, amount: amts[0].cents, multiple: false }, env)
    return incomeNext(p, env)
  }
  return null
}

// ---------- Diálogo ----------

const EDIT_KINDS = new Set(['rename', 'move', 'habit'])
function fillEdit(p, body, c, env) {
  if (p.kind === 'rename') return fillRename(p, body, c, env)
  if (p.kind === 'move') return fillMove(p, body, c, env)
  return fillHabit(p, body, env, parseHabit)
}

export function converse(rawText, env, core) {
  const holder = env.dialog && typeof env.dialog === 'object' ? env.dialog : { state: null }
  const prev = holder.state || { turn: 0, pending: null }
  const turn = (prev.turn || 0) + 1
  let pending = prev.pending && turn - prev.pending.turn <= PENDING_TTL ? prev.pending : null
  const save = (p) => { holder.state = { turn, pending: p } }
  const ask = (p, text) => { save({ ...p, turn: p.turn ?? turn, tries: p.tries || 0 }); return reply(text) }
  // Lo que el usuario eligió de una lista que mostró Local («2»). Lo leen investGuard y debtGuard, y solo vale en este turno.
  holder.picked = ''
  const done = (out) => { save(null); holder.picked = out?.toolCalls?.[0]?.meta?.picked || ''; return out }

  const text = String(rawText || '').normalize('NFC').trim()
  if (!text) { save(pending); return reply('Dime qué necesitas.') }

  // Saludo al principio: se responde solo si no hay nada más.
  const fRaw = fold(text)
  const g = GREET_PREFIX.exec(fRaw)
  const body = g ? text.slice(g[0].length).trim() : text
  const c = normalize(body)
  if (!c) { save(pending); return reply(withName(pick(LINES.greet, turn), env.name)) } // env.name: solo si toca (name.js)

  const out = (res) => (res && res.ask ? ask({ ...res.ask, turn }, res.text) : done(res))

  // «No» a «¿quieres un temporizador?» no cancela: queda agendar la actividad.
  const timer = pending?.kind === 'timer' ? pending : !pending && recentTimer(env.recent, c, body, env.today)
  if (timer) { const r0 = fillTimer(timer, body, c, env); if (r0) return out(r0) }
  if (!pending) { const r0 = recentRoutine(env.recent, c); if (r0) return out(r0) }

  // «Nada» a «¿cuánto recibiste al venderla?» es cero, no cancelar.
  if (pending?.kind === 'invest' && pending.need === 'amount' && pending.op === 'close' && c === 'nada') return out(fillInvest(pending, body, c, env))

  // Cortesías y cancelación.
  if (CANCEL.test(c)) {
    if (!pending) return done(reply(pick(LINES.cancelIdle, turn)))
    return done(reply(['delete', 'dropFixed'].includes(pending.kind) ? LINES.cancelDelete : pending.kind === 'expense' ? EXPENSE_LINES.cancel : pending.kind === 'invest' ? INVEST_LINES.cancel : pending.kind === 'loan' ? LOAN_LINES.cancel : pending.kind === 'debt' ? DEBT_LINES.cancel : pending.kind === 'goal' ? GOAL_LINES.cancel : ['rename', 'move', 'fixed', 'closingDay', 'operate'].includes(pending.kind) ? LINES.cancelEdit : pending.kind === 'income' ? LINES.cancelIncome : pick(LINES.cancel, turn)))
  }
  // Renombrar, mover o crear un hábito: órdenes completas, ganan a lo pendiente y nunca se agendan.
  const seguro = !META.test(c)
  const day = fromKey(env.today)
  // «Márcame leer de ayer», «corrige lo de ayer»: Dipas no marca, y lo pasado no se reescribe.
  const mark = seguro && parseMark(body, day, env.habits || [])
  if (mark) return done(reply(mark === 'past' ? nameFirst(MARK_LINES.past, env.name) : MARK_LINES[mark]))
  const food = seguro && parseFood(body)
  if (food) return done(food)
  // Inversiones, suscripciones y metas que se crean, cambian, pausan o quitan.
  if (pending?.kind === 'operate') { const r0 = fillOperate(pending, body, c); if (r0) return out(r0) }
  const op = seguro && handleOperate(body, env)
  if (op) return out(op)
  // Metas, antes que lo demás: «ahorrar 500 para junio» no es una compra ni un evento.
  const goal = seguro && parseGoal(body, env)
  if (goal) return out(handleGoal(goal, env))
  if (pending?.kind === 'goal') { const r0 = fillGoal(pending, body, c, env); if (r0) return out(r0) }
  // Inversiones, antes que cerrar el mes, los ingresos y la agenda.
  if (pending?.kind === 'invest') { const r0 = fillInvest(pending, body, c, env); if (r0) return out(r0) }
  const invest = seguro && parseInvest(body, day, env.investments || [])
  if (invest) { const r0 = handleInvest(invest, env); if (r0) return out(r0) }
  // Ingresos fijos y préstamos, antes que mover y agendar: «cambia mi sueldo al 20» no es un evento.
  if (pending?.kind === 'loan') { const r0 = fillLoan(pending, body, c, env); if (r0) return out(r0) }
  if (pending?.kind === 'debt') { const r0 = fillDebt(pending, body, c, env); if (r0) return out(r0) }
  if (pending?.kind === 'fixed') { const r0 = fillFixed(pending, body, c, env); if (r0) return out(r0) }
  if (pending?.kind === 'closingDay') { const r0 = fillMonthly(body); if (r0) return out(r0) }
  const plan = seguro && !wantsRoutine(body) && parsePlan(body, day, { habits: env.habits || [], current: env.month })
  if (plan) return done(handlePlan(plan))
  const monthly = seguro && parseMonthly(body, day, env.month)
  if (monthly) return out(handleMonthly(monthly, env))
  const loan = seguro && parseLoan(body, day)
  if (loan) return out(handleLoan(loan, env))
  const choice = seguro && !pending && loanChoice(body, day) // la pregunta la hizo otro motor o se recargó
  const told = choice && recentLoan(env.recent, day)
  if (told) return out(handleLoan({ ...told, choice, due: choice.due || told.due }, env))
  // Deudas propias, antes que los gastos: un abono no es un gasto suelto.
  const debt = seguro && parseDebt(body, day, env.debts || [])
  if (debt) return out(handleDebt(debt, env))
  // Eliminar un gasto fijo y gastos puntuales: antes que ingresos fijos, agenda y compras.
  if (pending?.kind === 'dropFixed') { const r0 = fillDropFixed(pending, body, c, env, (ids) => proposeDelete(ids, '', deleteText(ids.length))); if (r0) return out(r0) }
  if (pending?.kind === 'expense') { const r0 = fillExpense(pending, body, env); if (r0) return out(r0) }
  const drop = seguro && parseDropFixed(body, day)
  if (drop) { const r0 = handleDropFixed(drop, body, env, day); if (r0) return out(r0) }
  const spent = seguro && parseExpense(body, day)
  if (spent) return out(handleExpense(spent, body, env, (t) => handleIncome(parseIncome(t, day), env)))
  const fixed = seguro && parseFixed(body, day, env.fixedIncomes || [])
  if (fixed) return out(handleFixed(fixed, env))
  if (seguro && asksSplitEdit(c)) return done(reply(LINES.editSplit))
  const ren = seguro && parseRename(body)
  if (ren) return out(handleRename(ren, env))
  // Carpetas, rutinas y temporizadores: antes que mover, agendar y la búsqueda web.
  if (pending?.kind === 'routine') { const r0 = fillRoutine(pending, c); if (r0) return out(r0) }
  if (seguro && wantsRoutine(body)) return out(handleRoutine(body))
  const folder = seguro && parseFolder(body, env)
  if (folder) return out(handleFolder(folder, env))
  const tm = seguro && parseTimer(body, day)
  if (tm) return out(handleTimer(tm, env))
  if (pending?.kind === 'folder') { const r0 = fillFolder(pending, body, env); if (r0) return out(r0) }
  const mv = seguro && parseMove(body, fromKey(env.today))
  if (mv) {
    // «¿Para qué día agendo «Dentista»?» -> «mejor para mañana»: responde a esa pregunta.
    const r0 = mv.pronoun && !mv.query && mv.op.date && pending?.kind === 'event' ? fill(pending, body, env, core, fromKey(env.today)) : handleMove(mv, env)
    if (r0) return out(r0)
  }
  const hab = seguro && parseHabit(body)
  if (hab) return out(handleHabit(hab))
  // Respuestas a una pregunta de renombrar, mover o crear un hábito («2», «el dentista», «mañana»).
  if (pending && EDIT_KINDS.has(pending.kind)) { const r0 = fillEdit(pending, body, c, env); if (r0) return out(r0) }
  // Respuestas a una pregunta de borrar o de ingreso (antes que «ok»/«sí» genéricos y que el parser:
  // «2» o «150» completan el dato pendiente).
  if (pending?.kind === 'income' && pending.need === 'confirm') { const r0 = fillIncomeConfirm(pending, body, c, env); if (r0) return out(r0) }
  if (pending?.kind === 'income' && pending.need === 'amount') { const r0 = fillIncomeAmount(pending, body, env); if (r0) return out(r0) }
  if (pending?.kind === 'delete' && pending.need === 'choice') { const r0 = fillDeleteChoice(pending, body, env); if (r0) return out(r0) }
  if (THANKS.has(c)) { save(pending); return reply(pick(LINES.thanks, turn)) }
  if (BYE.has(c)) return done(reply(withName(pick(LINES.bye, turn), env.name)))
  if (SMALLTALK.test(c)) { save(pending); return reply(pick(LINES.smalltalk, turn)) }
  if (ACK.has(c)) {
    if (pending) { save(pending); return reply(questionFor(pending, env.today, env)) }
    save(null)
    return reply(pick(LINES.ack, turn))
  }
  if (CAPS.test(c)) return done(reply(LINES.caps + LINES.capsLocal))

  // Seguridad y alcance: una línea, nunca acciones.
  if (META.test(c)) return done(reply(LINES.meta))
  // Borrar un hábito o evento concreto (con búsqueda y tarjeta); masivos y Finanzas: una línea.
  const del = parseDelete(body, fromKey(env.today))
  if (del) { const r0 = handleDelete(del, env); if (r0) return out(r0) }
  if (!del && DESTRUCTIVE.test(c)) return done(reply(LINES.destructive))
  if (!del && /[?¿]/.test(body) && /\b(?:borrar|eliminar|quitar)\b/.test(c)) return done(reply(LINES.howDelete))
  if (EXPLICIT_WEB.test(c)) return done(reply(LINES.web))
  if (OOS_WEB.test(c)) return done(reply(LINES.oosWeb))
  if (OOS.test(c)) return done(reply(LINES.oos))
  // Dinero extra recibido («hoy hice una venta», «gané 150 extra»).
  const inc = parseIncome(body, fromKey(env.today))
  if (inc) return out(handleIncome(inc, env))

  const today = fromKey(env.today)
  const isQuestion = /[?¿]/.test(body)
  const r = core(body, env)

  // Una petición completa nueva siempre gana al dato pendiente.
  if (r && !r.ask && (r.toolCalls?.length || r.text)) return done(r)

  // "¿y el sábado?": una pregunta con solo una fecha es una consulta de agenda (suelta lo pendiente).
  if (r?.ask === 'title' && isQuestion) return done(tool('get_schedule', { from: r.date, to: r.date }, {}))

  // ¿Completa el dato pendiente?
  if (pending) {
    const filled = fill(pending, body, env, core, today)
    if (filled) return out(filled)
    const tries = (pending.tries || 0) + 1
    if (tries >= MAX_TRIES) return done(reply(LINES.dropped))
    save({ ...pending, tries })
    return reply(retryQuestion(pending, env))
  }

  // Fecha sin título: "mañana", "el viernes". Con signo de pregunta es una consulta de agenda.
  if (r?.ask === 'title') {
    return ask({ kind: 'event', need: 'title', date: r.date, note: r.note || '' }, `¿Qué agendo para ${whenLabel(r.date, env.today)}?`)
  }

  // Varias tareas sin fecha («tengo que actualizar mi cv y hacer videos»): un solo «¿para qué día?».
  const tasks = looksLikeTask(maskQuotes(body).text, today) && !isQuestion ? taskTitles(body, today) : []
  if (tasks.length > 1) return ask({ kind: 'event', need: 'date', tasks }, questionFor({ kind: 'event', need: 'date', tasks }, env.today))

  if (MATH.test(c)) return done(reply(LINES.math))

  // Palabras sueltas sin ambigüedad: consulta directa.
  if (FINANCE_WORD.test(c)) return done(tool('get_finance_snapshot', {}, { kind: 'snapshot', focus: 'summary' }))
  if (HABITS_WORD.test(c) || AGENDA_WORD.test(c)) return done(tool('get_schedule', { from: env.today, to: env.today }, { label: 'hoy' }))
  const block = findBlock(body)
  if (block && c.split(' ').length <= 2) return done(tool('get_finance_snapshot', {}, { kind: 'snapshot', focus: 'block', block }))

  // Compra sin monto.
  if (PURCHASE_NOAMT.test(c) && !findAmounts(body, today).length) {
    const tag = findTag(body, env.tags || [])
    return ask({ kind: 'purchase', need: 'amount', block: tag ? '' : block || '', tag: tag ? tag.name : '' }, LINES.askAmount)
  }

  // Horario sin contenido.
  if (SCHEDULE_WORD.test(c)) return ask({ kind: 'schedule', need: 'schedule' }, LINES.askSchedule)

  // Verbo de agendar sin fecha (con o sin título).
  if ((EVENT_VERB.test(c) || c === 'agenda') && !findAmounts(body, today).length) {
    const one = tasks[0] || taskTitles(body, today)[0]
    if (!one || GENERIC.test(fold(one.title))) return ask({ kind: 'event', need: 'title', date: '', note: '' }, LINES.askTitle)
    return ask({ kind: 'event', need: 'date', tasks: [one] }, questionFor({ kind: 'event', need: 'date', tasks: [one] }, env.today))
  }

  save(null)
  return reply(/\d/.test(c) ? LINES.unknownMoney : pick(LINES.unknown, turn))
}

function questionFor(p, todayKey, env) {
  if (p.kind === 'operate') return operatePrompt(p)
  if (p.kind === 'loan') return loanPrompt(p, env)
  if (p.kind === 'fixed') return fixedPrompt(p, env)
  if (p.kind === 'expense') return expensePrompt(p)
  if (p.kind === 'invest') return investPrompt(p)
  if (p.kind === 'debt') return debtPrompt(p)
  if (p.kind === 'goal') return goalPrompt(p)
  if (p.kind === 'dropFixed') return dropFixedPrompt(p)
  if (p.kind === 'folder') return folderPrompt(p)
  if (p.kind === 'closingDay') return CLOSING_DAY_ASK
  if (p.kind === 'timer') return timerPrompt(p)
  if (p.kind === 'routine') return ROUTINE_ASK
  if (p.kind === 'delete') return p.need === 'choice' ? (p.options?.length === 1 ? `¿Elimino «${p.options[0].name}»? Responde «sí» o «no».` : choiceQuestion(p.options || [])) : LINES.askDelete
  if (p.kind === 'income') return p.need === 'confirm' ? '¿Lo registro como ingreso adicional? Responde «sí» o «no».' : '¿De cuánto fue?'
  if (p.kind === 'rename') return p.need === 'name' ? `¿Qué nombre le pongo a «${p.options[0].name}»?` : '¿Cuál renombro? Responde con el número o el nombre.'
  if (p.kind === 'move') return p.need === 'choice' ? '¿Cuál muevo? Responde con el número o el nombre.' : p.need === 'scope' ? '¿Solo esta vez (1) o cambio sus días todas las semanas (2)?' : p.need === 'days' ? '¿Qué días quieres que le toque? (p. ej. «lunes y viernes»)' : `¿Para qué día muevo ${quoteList(p.options.map((o) => o.name))}?`
  if (p.kind === 'habit') return p.need === 'name' ? ASK_HABIT_NAME : askHabitDays(p.names)
  if (p.kind === 'purchase') return LINES.askAmount
  if (p.kind === 'schedule') return LINES.askSchedule
  if (p.need === 'date') return `¿Para qué día agendo ${quoteList(p.tasks.map((t) => t.title))}?`
  return p.date ? `¿Qué agendo para ${whenLabel(p.date, todayKey)}?` : LINES.askTitle
}

function retryQuestion(p, env) {
  if (p.kind === 'loan') return loanRetry(p, env)
  if (p.kind === 'debt') return `No lo entendí. ${debtPrompt(p)}`
  if (p.kind === 'goal') return `No lo entendí. ${goalPrompt(p)}`
  if (p.kind === 'fixed') return `No lo entendí. ${fixedPrompt(p, env)}`
  if (p.kind === 'expense') return expenseRetry(p)
  if (['folder', 'timer', 'routine', 'dropFixed', 'closingDay'].includes(p.kind)) return `No lo entendí. ${questionFor(p)}`
  if (p.kind === 'delete') return p.need === 'choice' ? 'No identifiqué cuál. Responde con el número (p. ej. «1»), el nombre o «todos».' : 'Dime el nombre del hábito o evento, p. ej. «correr».'
  if (p.kind === 'income') return p.need === 'confirm' ? '¿Lo registro como ingreso adicional? Responde «sí» o «no».' : 'No vi el monto. ¿De cuánto fue? (p. ej. «150»)'
  if (p.kind === 'move' && p.need === 'choice') return 'No encuentro ese hábito o evento. Dime su nombre tal como aparece en la app, o «cancela».'
  if (p.kind === 'rename' && p.need === 'choice') return 'No identifiqué cuál. Dime el nombre actual del hábito o evento, o «cancela».'
  if (EDIT_KINDS.has(p.kind)) return questionFor(p)
  if (p.kind === 'purchase') return 'No vi el monto. ¿De cuánto es? (p. ej. «400»)'
  if (p.kind === 'schedule') return 'No reconocí un horario. Pégalo con días y temas, p. ej. «Lunes: Matemáticas 18:00-20:00».'
  if (p.need === 'date') return 'No reconocí el día. ¿Para qué día? (p. ej. «el viernes» o «21 de enero»)'
  return '¿Qué agendo? Dime solo el nombre, p. ej. «dentista».'
}

// Intenta completar el dato pendiente con el mensaje. Devuelve la salida (herramienta o respuesta),
// { ask, text } si ahora falta otro dato, o null si el mensaje no sirve.
function fill(p, body, env, core, today) {
  if (p.kind === 'delete') {
    if (p.need === 'choice') return fillDeleteChoice(p, body, env)
    // need === 'target': el mensaje es el nombre («correr», «el dentista del lunes»).
    const del = parseDelete(`elimina ${body}`, today)
    return del ? handleDelete(del, env) : null
  }
  if (p.kind === 'income') return p.need === 'confirm' ? fillIncomeConfirm(p, body, normalize(body), env) : fillIncomeAmount(p, body, env)
  if (EDIT_KINDS.has(p.kind) || ['loan', 'fixed', 'folder', 'timer', 'routine', 'expense', 'dropFixed', 'closingDay', 'invest', 'debt', 'goal'].includes(p.kind)) return null // ya se intentó antes (fillEdit)
  if (p.kind === 'purchase') {
    const amounts = findAmounts(body, today)
    if (!amounts.length) {
      const b = findBlock(body)
      const tag0 = findTag(body, env.tags || [])
      if (!b && !tag0) return null
      const label = tag0 ? tag0.name : blockOf(b).label
      return { ask: { ...p, block: tag0 ? '' : b, tag: tag0 ? tag0.name : '' }, text: `¿De cuánto es la compra en ${label}?` }
    }
    const tag = p.tag ? { name: p.tag } : findTag(body, env.tags || [])
    const block = p.block || findBlock(body) || ''
    const input = { amount: amounts[0].cents / 100, ...(tag ? { tag: tag.name } : { block: block || 'wants' }) }
    return tool('check_purchase', input, { assumedBlock: !tag && !block, otherAmounts: amounts.slice(1).map((a) => a.text) })
  }
  if (p.kind === 'schedule') {
    const r = core(body, env, { forceSchedule: true })
    return r && !r.ask && r.toolCalls?.length ? r : null
  }
  // Evento
  const d = findDate(body, today)
  if (d?.error) return reply(`${d.error} ¿Qué fecha quieres?`)
  if (p.need === 'date') {
    if (!d) return null
    // Los títulos ya están limpios: solo se toma la fecha (y la hora) de la respuesta.
    return core(body, env, { tasks: p.tasks, date: d })
  }
  // need === 'title'
  if (d) {
    // Trajo fecha (y quizá título): "el viernes" o "dentista el viernes".
    const r = core(body, env)
    if (r && !r.ask) return r
    if (r?.ask === 'title') return { ask: { kind: 'event', need: 'title', date: r.date, note: r.note || '' }, text: `¿Qué agendo para ${whenLabel(r.date, env.today)}?` }
    return null
  }
  const tasks = taskTitles(body, today).filter((t) => !GENERIC.test(fold(t.title)))
  if (!tasks.length) return null
  if (!p.date) return { ask: { kind: 'event', need: 'date', tasks }, text: questionFor({ kind: 'event', need: 'date', tasks }, env.today) }
  return core(body, env, { tasks: tasks.map((t) => ({ ...t, note: t.note || p.note || '' })), date: { date: p.date } })
}
