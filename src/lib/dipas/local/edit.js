// Modo Local: diálogo para renombrar, mover y crear hábitos. Recibe lo interpretado (rename.js,
// move.js, habit.js), resuelve A QUÉ se refiere (hábitos guardados o lo último del chat: context.js)
// y devuelve una salida { text, toolCalls, stop }, { ask, text } si falta un dato, o null.
// Nada se guarda aquí: siempre termina en una herramienta con su tarjeta Confirmar/Cancelar.
import { addDays, DAY_NAMES, fromKey, toKey, weekdayIndex } from '../../dates.js'
import { freqLabel } from '../../habits.js'
import { normName } from '../schemas.js'
import { findMatches, itemLabel, scoreName } from './match.js'
import { makeTitle, maskQuotes } from './titles.js'
import { habitDays } from './habit.js'
import { hasWhen, parseWhen } from './move.js'
import { displayQuery } from './delete.js'
import { noteOf, timeOf } from '../../times.js'

let seq = 0
const callId = () => `loc_${Date.now().toString(36)}_e${(seq++).toString(36)}`
export const tool = (name, input, meta = {}, text = '') => ({ text, toolCalls: [{ id: callId(), name, input, meta }], stop: 'tool_use' })
export const reply = (text) => ({ text, toolCalls: [], stop: 'end' })

export function whenLabel(key, todayKey) {
  if (key === todayKey) return 'hoy'
  if (key === toKey(addDays(fromKey(todayKey), 1))) return 'mañana'
  const d = fromKey(key)
  return `el ${d.toLocaleDateString('es', { weekday: 'long' })} ${d.getDate()} de ${d.toLocaleDateString('es', { month: 'long' })}`
}
const dayWord = (i) => DAY_NAMES[i].toLowerCase()
const quoteList = (names) => (names.length === 1 ? `«${names[0]}»` : `${names.slice(0, -1).map((n) => `«${n}»`).join(', ')} y «${names[names.length - 1]}»`)

// ---------- Elegir de una lista ----------

const ORDINALS = { primero: 1, primera: 1, segundo: 2, segunda: 2, tercero: 3, tercera: 3, cuarto: 4, cuarta: 4, quinto: 5, quinta: 5, sexto: 6, sexta: 6, septimo: 7, septima: 7, octavo: 8, octava: 8, noveno: 9, novena: 9, decimo: 10, decima: 10 }
const NUMBER_WORDS = { uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 }

// «2», «el 1 y el 3», «el segundo», «el último» -> índices (base 0) o null si hay algo más.
export function pickIndexes(c, n) {
  const idx = []
  for (const t of c.split(/[\s,]+/).filter(Boolean)) {
    if (/^(?:el|la|los|las|y|e|numero|nro|opcion|n|no|#)$/.test(t)) continue
    let k = null
    if (/^\d{1,2}$/.test(t)) k = Number(t)
    else if (t in ORDINALS) k = ORDINALS[t]
    else if (t in NUMBER_WORDS) k = NUMBER_WORDS[t]
    else if (t === 'ultimo' || t === 'ultima') k = n
    if (k == null || k < 1 || k > n) return null
    if (!idx.includes(k - 1)) idx.push(k - 1)
  }
  return idx.length ? idx : null
}

const YES = /^(?:si|sip|claro|dale|ok|okay|vale|ya|correcto|exacto|eso|ese|esa|ese\s+mismo|si\s+ese|si\s+esa|si\s+por\s+favor)$/

// options: [{ name, label, ... }]; c: respuesta normalizada; body: original.
// -> { picked: [...] } | { narrowed: [...] } | null
export function chooseOptions(options, body, c) {
  if (/^(?:todos|todas|todos\s+esos|todas\s+esas|todos\s+ellos|todas\s+ellas|todos\s+los\s+de\s+la\s+lista)$/.test(c)) return { picked: options }
  if (options.length === 2 && /^(?:los\s+dos|las\s+dos|ambos|ambas)$/.test(c)) return { picked: options }
  if (options.length === 1 && YES.test(c)) return { picked: options }
  const idx = pickIndexes(c, options.length)
  if (idx) return { picked: idx.map((i) => options[i]) }
  const r = findMatches(options.map((o, i) => ({ id: i, name: o.name, freq: { type: 'daily' } })), body)
  if (r.clear) return { picked: [options[r.candidates[0].id]] }
  if (r.candidates.length > 1 && r.candidates.length < options.length) return { narrowed: options.filter((_, i) => r.candidates.some((h) => h.id === i)) }
  return null
}

const numbered = (opts) => opts.map((o, i) => `${i + 1}. ${o.label}`).join('\n')
const optionOf = (h) => ({ id: h.id, name: h.name, label: itemLabel(h) })
const optionOfRef = (ref, habits) => {
  const h = ref.id && habits.find((x) => x.id === ref.id)
  if (h) return optionOf(h)
  return ref.draft ? { name: ref.name, draft: ref.draft, label: `${ref.name} (sin guardar)` } : null
}
const lastOptions = (env) => (env.last || []).map((r) => optionOfRef(r, env.habits || [])).filter(Boolean)

const ASK_RENAME = '¿Qué hábito o evento renombro?'
const notFound = (query, action) => `No encuentro ningún hábito ni evento parecido a «${query}», así que no ${action} nada.`
const short = (q) => { const s = displayQuery(q); return s.length > 60 ? `${s.slice(0, 57).trim()}…` : s }

// ---------- Renombrar ----------

function applyRename(opt, newName, env) {
  if (opt.draft) {
    const d = opt.draft
    if (d.kind === 'event') return tool('propose_events', { events: [{ title: newName, date: d.date, note: d.note, color: d.color }] }, {}, 'Aún no estaba guardado: te lo propongo con el nombre nuevo.')
    return tool('propose_habits', { habits: [{ name: newName, goal: d.note, color: d.color, ...daysInput(d.freq) }] }, {}, 'Aún no estaba guardado: te lo propongo con el nombre nuevo.')
  }
  const h = (env.habits || []).find((x) => x.id === opt.id)
  if (!h) return reply(`«${opt.name}» ya no existe.`)
  if (h.name === newName) return reply(`«${h.name}» ya se llama así.`)
  return tool('rename_habit', { id: h.id, new_name: newName }, {}, 'Revisa la tarjeta y confirma para cambiar el nombre.')
}

const withName = (opt, newName, env) => (newName ? applyRename(opt, newName, env) : { ask: { kind: 'rename', need: 'name', options: [opt] }, text: `¿Qué nombre le pongo a «${opt.name}»?` })

export function handleRename(ren, env) {
  const habits = env.habits || []
  // La lectura cuya parte «X» se parece más a un hábito guardado (a igualdad, el nombre más largo).
  const best = ren.candidates
    .map((c) => ({ ...c, score: Math.max(0, ...habits.map((h) => scoreName(c.query, h.name))) }))
    .sort((a, b) => b.score - a.score || b.query.length - a.query.length)[0]
  if (best && (best.score > 0 || !ren.pronoun)) return renameLookup(best.query, best.newName, env)
  if (ren.query) return renameLookup(ren.query, '', env)
  const last = lastOptions(env)
  if (last.length === 1) return withName(last[0], ren.pronoun, env)
  const text = ren.pronoun ? `¿A qué hábito o evento le pongo «${ren.pronoun}»?` : ASK_RENAME
  return { ask: { kind: 'rename', need: 'choice', options: last, newName: ren.pronoun }, text: last.length ? `${text}\n${numbered(last)}` : text }
}

function renameLookup(query, newName, env) {
  const r = findMatches(env.habits || [], query)
  const shown = short(query)
  if (r.clear) return withName(optionOf(r.candidates[0]), newName, env)
  if (r.candidates.length) {
    const options = r.candidates.map(optionOf)
    return { ask: { kind: 'rename', need: 'choice', options, newName }, text: `Hay varios parecidos a «${shown}». ¿Cuál renombro?\n${numbered(options)}\nResponde con el número o el nombre.` }
  }
  if (r.closest) return { ask: { kind: 'rename', need: 'choice', options: [optionOf(r.closest)], newName }, text: `No encuentro «${shown}». ¿Te refieres a «${r.closest.name}»?` }
  return reply(notFound(shown, 'renombré'))
}

export function fillRename(p, body, c, env) {
  if (p.need === 'name') {
    if (/[?¿]/.test(body)) return null
    const q = maskQuotes(body.replace(/^\s*(?:que\s+se\s+llame|ponle|llámalo|solo|a)\s+/i, ''))
    const name = q.quotes.length === 1 && q.text.trim().length === 1 ? q.title(q.text) : makeTitle(body.replace(/^\s*(?:que\s+se\s+llame|ponle|llámalo|solo|a)\s+/i, '')).title
    return name ? applyRename(p.options[0], name, env) : null
  }
  const ch = p.options.length ? chooseOptions(p.options, body, c) : null
  if (ch?.picked?.length === 1) return withName(ch.picked[0], p.newName, env)
  if (ch?.picked) return { ask: p, text: 'Uno a la vez: ¿cuál renombro?' }
  if (ch?.narrowed) return { ask: { ...p, options: ch.narrowed }, text: `Aún hay varios. ¿Cuál renombro?\n${numbered(ch.narrowed)}` }
  return nameAnswer(body, env) ? renameLookup(body, p.newName, env) : null
}

// ¿El mensaje parece el nombre de un hábito guardado (y no otra petición)?
const nameAnswer = (body, env) => !/[?¿\n]/.test(body) && body.split(/\s+/).length <= 10 && findMatches(env.habits || [], body).candidates.length > 0

// ---------- Mover / reprogramar ----------

const daysInput = (freq) => (freq?.type === 'daily' ? { daily: true } : { days: freq?.days || [] })
const freqInput = (days) => (days.length === 7 ? { daily: true } : { days })
const opNote = (op) => [op.time, op.part].filter(Boolean).join(' · ')
// La hora nueva sustituye a la anterior de la nota y conserva el resto («10:30 · llevar DNI»).
const mergeNote = (goal, op) => {
  const n = opNote(op)
  if (!n) return undefined
  const rest = String(goal || '').split(' · ').filter((x) => !/^\d{1,2}:\d{2}(?:–\d{1,2}:\d{2})?$/.test(x) && !/^por las? /.test(x) && !/^hasta las? \d/.test(x)).join(' · ')
  return [n, rest].filter(Boolean).join(' · ').slice(0, 60)
}
// Hora y nota de un hábito guardado como un solo texto; la herramienta vuelve a separarlas.
const whenNote = (h) => [timeOf(h).replace(/^0/, ''), noteOf(h)].filter(Boolean).join(' · ')
const REVIEW = 'Revisa la tarjeta y confirma para moverlo.'
const sameDays = (a, b) => [...a].sort().join() === [...b].sort().join()

// Un elemento -> { item } para propose_move, o una salida (explicación / pregunta).
function planMove(opt, op, env) {
  if (opt.draft) return planDraft(opt, op)
  const h = (env.habits || []).find((x) => x.id === opt.id)
  if (!h) return reply(`«${opt.name}» ya no existe.`)
  const old = whenNote(h)
  const note = mergeNote(old, op)
  // «Pásalo a la tarde» sin hora: la que tenía ya no vale.
  const withNote = note !== undefined ? { note, ...(op.time ? {} : { time: '' }) } : {}
  if (h.freq.type === 'once') {
    if (op.date && op.date !== h.freq.date) return { item: { id: h.id, date: op.date, ...withNote } }
    if (note !== undefined && note !== old) return { item: { id: h.id, ...withNote } }
    return reply(`«${h.name}» ya está para ${whenLabel(h.freq.date, env.today)}.`)
  }
  if (!op.date && !op.days.length) return note !== undefined && note !== old ? { item: { id: h.id, ...withNote } } : reply(`«${h.name}» ya está a esa hora.`)
  const current = h.freq.type === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : h.freq.days
  const days = (list) => (sameDays(list, current) ? reply(`«${h.name}» ya toca ${freqLabel(h.freq)}.`) : { item: { id: h.id, ...freqInput(list), ...withNote } })
  if (op.days.length > 1 || (op.days.length && op.only)) return days(op.days)
  if (h.freq.type === 'daily') return reply(`«${h.name}» es diario: ya te toca ${op.date ? whenLabel(op.date, env.today) : 'ese día'}, no hay nada que mover. Si quieres que toque solo algunos días, dime cuáles, p. ej. «cámbialo a lunes y miércoles».`)
  if (op.days.length === 1) {
    if (op.sourceDay != null && current.includes(op.sourceDay)) return days([...new Set(current.map((d) => (d === op.sourceDay ? op.days[0] : d)))])
    if (current.length === 1) return days(op.days)
    return { ask: { kind: 'move', need: 'days', options: [opt], op }, text: `«${h.name}» toca ${freqLabel(h.freq)}. ¿Qué días quieres que le toque? (p. ej. «solo ${dayWord(op.days[0])}» o «lunes y viernes»)` }
  }
  // Una fecha concreta sobre un hábito semanal: no se cambia su frecuencia sin preguntar.
  const wd = weekdayIndex(fromKey(op.date))
  if (current.includes(wd)) return reply(`«${h.name}» ya te toca ${whenLabel(op.date, env.today)}: se repite cada ${dayWord(wd)}.`)
  return {
    ask: { kind: 'move', need: 'scope', options: [opt], op },
    text: `«${h.name}» se repite cada semana (${freqLabel(h.freq)}). ¿Qué hago?\n1. Solo esta vez: agendarlo también ${whenLabel(op.date, env.today)}, sin cambiar el hábito\n2. Cambiar sus días: que toque los ${DAY_NAMES[wd].toLowerCase()} todas las semanas`,
  }
}

function planDraft(opt, op) {
  const d = opt.draft
  const again = 'No estaba guardado: te lo propongo de nuevo con el cambio.'
  const note = mergeNote(d.note, op) ?? d.note
  if (d.kind === 'event') return tool('propose_events', { events: [{ title: d.name, date: op.date || d.date, note, color: d.color }] }, {}, again)
  if (op.days.length || !op.date) return tool('propose_habits', { habits: [{ name: d.name, goal: note, color: d.color, ...(op.days.length ? freqInput(op.days) : daysInput(d.freq)) }] }, {}, again)
  return { ask: { kind: 'habit', need: 'days', names: [{ name: d.name, goal: note }] }, text: `«${d.name}» es un hábito que se repite. ¿Qué días le tocan?` }
}

function moveMany(opts, op, env) {
  if (op.error) return reply(`${op.error} ¿Para qué día lo muevo?`)
  if (op.stated != null) {
    const real = weekdayIndex(fromKey(op.date))
    return { ask: { kind: 'move', need: 'when', options: opts, op: null }, text: `El ${fromKey(op.date).toLocaleDateString('es', { day: 'numeric', month: 'long' })} cae en ${dayWord(real)}, no en ${dayWord(op.stated)}. ¿Para qué día lo muevo?` }
  }
  if (!hasWhen(op)) return { ask: { kind: 'move', need: 'when', options: opts, op: null }, text: `¿Para qué día muevo ${quoteList(opts.map((o) => o.name))}?` }
  const plans = opts.map((o) => planMove(o, op, env))
  if (plans.length === 1) return plans[0].item ? tool('propose_move', { items: [plans[0].item] }, {}, REVIEW) : plans[0]
  // Varios eventos nunca guardados: un solo lote.
  if (opts.every((o) => o.draft?.kind === 'event')) return tool('propose_events', { events: opts.map((o) => ({ title: o.draft.name, date: op.date || o.draft.date, note: mergeNote(o.draft.note, op) ?? o.draft.note, color: o.draft.color })) }, {}, 'No estaban guardados: te los propongo de nuevo con el cambio.')
  const items = plans.filter((x) => x.item).map((x) => x.item)
  const left = opts.filter((_, i) => !plans[i].item).map((o) => o.name)
  if (!items.length) return reply(`No pude mover ${quoteList(left)} de una vez: dímelos uno por uno.`)
  return tool('propose_move', { items: items.slice(0, 10) }, {}, `Revisa los ${items.length} cambios y confirma.${left.length ? ` Aparte, dime qué hago con ${quoteList(left)}.` : ''}`)
}

const whenText = (op, env) => (op?.date ? ` para ${whenLabel(op.date, env.today)}` : '')

export function handleMove(mv, env) {
  const { op } = mv
  if (mv.query) {
    const r = moveLookup(mv.query, op, env, mv.soft)
    if (r || !mv.pronoun) return r
  }
  const last = lastOptions(env)
  if (!last.length && mv.soft) return null
  if (last.length === 1 || (last.length > 1 && mv.plural)) return moveMany(last, op, env)
  if (last.length) return { ask: { kind: 'move', need: 'choice', options: last, op }, text: `¿Cuál muevo${whenText(op, env)}?\n${numbered(last)}\nResponde con el número, el nombre o «todos».` }
  return { ask: { kind: 'move', need: 'choice', options: [], op }, text: `¿Qué hábito o evento muevo${whenText(op, env)}? Dime su nombre.` }
}

function moveLookup(query, op, env, soft) {
  const drafts = lastOptions(env).filter((o) => o.draft && scoreName(query, o.name) > 0)
  const r = findMatches(env.habits || [], query, { date: op?.sourceDate || '' })
  const shown = short(query)
  if (r.clear) return moveMany([optionOf(r.candidates[0])], op, env)
  if (r.candidates.length) {
    const options = r.candidates.map(optionOf)
    return { ask: { kind: 'move', need: 'choice', options, op }, text: `Hay varios parecidos a «${shown}». ¿Cuál muevo?\n${numbered(options)}\nResponde con el número, el nombre o «todos».` }
  }
  if (drafts.length === 1) return moveMany(drafts, op, env)
  if (soft) return null
  if (r.closest) return { ask: { kind: 'move', need: 'choice', options: [optionOf(r.closest)], op }, text: `No encuentro «${shown}». ¿Te refieres a «${r.closest.name}»?` }
  return reply(notFound(shown, 'moví'))
}

const ONCE = /^(?:1|uno|la\s+1|(?:el|la)?\s*primer[oa]|(?:solo\s+)?(?:por\s+)?esta\s+vez|solo\s+(?:ese|este)\s+dia|una\s+vez|solo\s+(?:hoy|manana))$/
const WEEKLY = /^(?:2|dos|la\s+2|(?:el|la)?\s*segund[oa]|siempre|todas\s+las\s+semanas|cada\s+semana|cambia(?:r)?\s+(?:sus|los)\s+dias|cambia(?:r)?(?:lo)?)$/

export function fillMove(p, body, c, env) {
  const today = fromKey(env.today)
  if (p.need === 'when' || p.need === 'days') {
    if (/[?¿]/.test(body)) return null
    const { op, left } = parseWhen(body, today)
    if (!hasWhen(op) || left) return null
    return moveMany(p.options, p.need === 'days' ? { ...op, only: true, date: op.days.length ? '' : op.date } : op, env)
  }
  if (p.need === 'scope') {
    const opt = p.options[0]
    const h = (env.habits || []).find((x) => x.id === opt.id)
    if (!h) return reply(`«${opt.name}» ya no existe.`)
    if (ONCE.test(c)) return tool('propose_events', { events: [{ title: makeTitle(h.name).title || h.name, date: p.op.date, note: mergeNote(whenNote(h), p.op) ?? whenNote(h), color: h.color }] }, {}, 'Revisa la tarjeta: se agenda solo ese día y el hábito sigue igual.')
    const wd = weekdayIndex(fromKey(p.op.date))
    if (WEEKLY.test(c)) return h.freq.days?.length === 1 ? moveMany([opt], { ...p.op, date: '', days: [wd], only: true }, env) : { ask: { ...p, need: 'days' }, text: `Ahora toca ${freqLabel(h.freq)}. ¿Qué días quieres en total? (p. ej. «solo ${dayWord(wd)}» o «lunes y ${dayWord(wd)}»)` }
    const { op, left } = parseWhen(body, today)
    return op.days.length && !left ? moveMany([opt], { ...op, only: true }, env) : null
  }
  const ch = p.options.length ? chooseOptions(p.options, body, c) : null
  if (ch?.picked) return moveMany(ch.picked, p.op, env)
  if (ch?.narrowed) return { ask: { ...p, options: ch.narrowed }, text: `Aún hay varios. ¿Cuál muevo?\n${numbered(ch.narrowed)}` }
  if (!nameAnswer(body, env)) return null
  return moveLookup(body, p.op, env, false)
}

// ---------- Crear hábito ----------

const habitsTool = (names, days, daily) => tool('propose_habits', { habits: names.map((n) => ({ name: n.name, goal: n.goal, ...(n.timer_minutes ? { timer_minutes: n.timer_minutes } : {}), ...(n.days ? freqInput(n.days) : daily ? { daily: true } : { days }) })) }, {}, names.length === 1 ? 'Revisa la tarjeta y confirma para crear el hábito.' : `Revisa los ${names.length} hábitos y confirma.`)
export const ASK_HABIT_NAME = '¿Cómo se llama el hábito?'
export const askHabitDays = (names) => `¿Qué días ${names.length === 1 ? 'toca' : 'tocan'} ${quoteList(names.map((n) => n.name))}? (p. ej. «todos los días» o «lunes y miércoles»)`

export function handleHabit(h) {
  if (h.error) return reply(h.error)
  if (!h.names.length) return { ask: { kind: 'habit', need: 'name', days: h.days, daily: h.daily }, text: ASK_HABIT_NAME }
  if (!h.daily && !h.days.length && !h.names.every((n) => n.days)) return { ask: { kind: 'habit', need: 'days', names: h.names }, text: askHabitDays(h.names) }
  return habitsTool(h.names, h.days, h.daily)
}

export function fillHabit(p, body, env, parse) {
  if (/[?¿]/.test(body)) return null
  if (p.need === 'days') {
    const d = habitDays(body)
    if (!d.daily && !d.days.length) return null
    const { op, left } = parseWhen(body, fromKey(env.today))
    if (left && normName(left).split(' ').length > 3) return null
    return habitsTool(p.names.map((n) => ({ ...n, goal: mergeNote(n.goal, op) ?? n.goal })), d.days, d.daily)
  }
  const h = parse(`crea un hábito: ${body}`)
  if (!h?.names.length) return null
  return handleHabit({ names: h.names, days: h.days.length || h.daily ? h.days : p.days, daily: h.daily || (!h.days.length && p.daily) })
}

export { quoteList }
