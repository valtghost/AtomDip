// Idioma de la interfaz (sin React ni navegador; el hook y la descarga del diccionario, en useLang.js).
//
// LA CLAVE ES EL TEXTO EN ESPAÑOL. tr('Guardar') es «Guardar» en español y, en otro idioma, lo que diga su diccionario (src/lang/<id>.json).
// Una clave sin traducir se ve en español: nunca hueco ni código. tests/i18n.test.js exige que no falte ninguna y que coincidan los {datos}.
//   tr('Hasta el {day}', { day })                  frase entera, nunca trozos sueltos: el orden cambia de un idioma a otro
//   trn(n, '{n} día', '{n} días')                  plural; {n} es n. En el diccionario, las formas van separadas por «|» (ver LANGS.plurals)
//   trx('Pulsa <1>Guardar</1>', { 1: (c) => <b>{c}</b> })   con elementos (components/trx.js)
//   m('Texto')                                     marca un texto de módulo para que cuente como clave; se traduce al usarlo, con tr()
// Los textos de un objeto de módulo son «get x() { return tr('…') }»: así siguen al idioma sin recargar.
//
// SOLO SE TRADUCE LO QUE SE VE. Lo escrito por el usuario, los ids y lo que se compara o se guarda (tipos, etiquetas, consejos de un cierre)
// sigue como está: `asIn('es', fn)` calcula lo que se guarda y `trSaved` lo traduce al enseñarlo.
export const LANG_KEY = 'atomdip:lang' // preferencia de este navegador, como el formato de hora: no va en la cuenta ni en los respaldos
export const DEFAULT_LANG = 'es'
// locale: para fechas y números. plurals: categorías de Intl.PluralRules, en el orden en que el diccionario separa las formas con «|».
export const LANGS = {
  es: { name: 'Español', locale: 'es', plurals: ['one', 'other'] },
  en: { name: 'English', locale: 'en', plurals: ['one', 'other'] },
}
export const isLang = (x) => typeof x === 'string' && Object.hasOwn(LANGS, x)

let lang = DEFAULT_LANG
const dicts = { [DEFAULT_LANG]: {} }

export const langOf = () => lang
export const locale = () => LANGS[lang].locale
export const hasDict = (id) => Object.hasOwn(dicts, id)
export const addDict = (id, dict) => { dicts[id] = dict }
export function useDict(id) { lang = isLang(id) && hasDict(id) ? id : DEFAULT_LANG }
// Ejecuta fn (síncrona) como si la app estuviera en ese idioma.
export function asIn(id, fn) {
  const before = lang
  useDict(id)
  try { return fn() } finally { lang = before }
}

export const fill = (text, params) => (params ? text.replace(/\{(\w+)\}/g, (all, k) => (Object.hasOwn(params, k) ? String(params[k] ?? '') : all)) : text)
const own = (key) => (Object.hasOwn(dicts[lang], key) ? dicts[lang][key] : null)
// Una palabra española con dos sentidos lleva el suyo tras «§», que no se ve: m('Diario§frecuencia') frente a tr('Diario').
export const lookup = (key) => own(key) ?? key.replace(/§.*$/, '')
export const m = (text) => text
export const tr = (key, params) => fill(lookup(key), params)

const category = (n) => (lang === 'es' ? (n === 1 ? 'one' : 'other') : new Intl.PluralRules(locale()).select(Number(n)))
export const pluralKey = (one, other) => `${one}|${other}`
export function pluralForm(n, one, other) {
  const forms = (own(pluralKey(one, other)) ?? pluralKey(one, other)).split('|')
  return forms[Math.max(0, LANGS[lang].plurals.indexOf(category(n)))] ?? forms.at(-1)
}
export const trn = (n, one, other, params) => fill(pluralForm(n, one, other), { n, ...params })

// Un texto que la app generó en español y guardó (los consejos de un mes cerrado). Se busca entre las claves del diccionario, enteras o con sus
// {datos}, de la más larga a la más corta. Lo que no coincide con ninguna se deja igual.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const templates = {}
const templatesOf = (dict) => Object.keys(dict).flatMap((key) => key.split('|').map((form, i, all) => ({ form, i, all })))
  .map((t) => ({ ...t, names: [...t.form.matchAll(/\{(\w+)\}/g)].map((x) => x[1]), fixed: t.form.replace(/\{\w+\}/g, '') }))
  .filter((t) => t.names.length && t.fixed.length >= 8).sort((a, b) => b.fixed.length - a.fixed.length)
  .map((t) => ({ ...t, re: new RegExp(`^${t.form.split(/\{\w+\}/).map(escape).join('([\\s\\S]+?)')}$`) }))
export function trSaved(text, depth = 0) {
  if (lang === DEFAULT_LANG || typeof text !== 'string') return text
  if (own(text) != null) return own(text)
  const name = /^«([^«»]*)»$/.exec(text)
  if (name) return quoted(name[1])
  const count = /^(\d+) (\D+)$/.exec(text) // «2 recaídas»: la palabra es una clave de plural
  const word = count && Object.keys(dicts[lang]).find((k) => k.includes('|') && k.split('|').includes(count[2]))
  if (word) return `${count[1]} ${trn(Number(count[1]), ...word.split('|'))}`
  if (depth > 1) return text
  for (const t of (templates[lang] ||= templatesOf(dicts[lang]))) {
    const hit = t.re.exec(text)
    if (!hit) continue
    const params = Object.fromEntries(t.names.map((k, i) => [k, trSaved(hit[i + 1], depth + 1)]))
    return t.all.length > 1 ? trn(t.i === 0 ? 1 : 2, ...t.all, params) : tr(t.form, params)
  }
  return text
}

// Un nombre del usuario citado: «Leer», “Leer”.
export const quoted = (x) => tr('«{x}»', { x })

// ---------- Fechas, números y listas ----------
// Crear un formateador es lo caro (décimas de ms, y una lista larga pide cientos): se guarda uno por idioma y formato. Se le pasa la hora local
// como si fuera UTC: así sigue siendo correcto si el dispositivo cambia de zona horaria con la app abierta.
const formats = new Map()
function format(d, options) {
  if (Number.isNaN(d.getTime())) return String(d)
  const key = `${locale()}${JSON.stringify(options)}`
  let f = formats.get(key)
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' })))
  return f.format(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()))
}
// options: siempre con lo que se quiere ver (día, mes…)
export const fmtDate = format
export const fmtDateTime = format
// 0 = lunes … 6 = domingo
export const dayName = (i, width = 'long') => {
  const s = fmtDate(new Date(2024, 0, 1 + i), { weekday: width })
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const listAnd = (items) => (items.length < 2 ? items.join('') : tr('{list} y {last}', { list: items.slice(0, -1).join(', '), last: items.at(-1) }))
export const fmtNum = (n) => n.toLocaleString(lang === 'es' ? 'es-PE' : locale())
// Un número tal cual, con la coma o el punto decimal del idioma; y como porcentaje («85 %», «85%»).
export const fmtDec = (n) => (lang === 'es' ? String(n).replace('.', ',') : String(n))
export const pct = (n) => (lang === 'es' ? `${n} %` : `${n}%`)
// Opciones de módulo [[id, m('Texto'), …]]: el texto se traduce cada vez que se lee.
export const opts = (list) => list.map((x) => Object.defineProperty([...x], 1, { get: () => tr(x[1]), enumerable: true }))
