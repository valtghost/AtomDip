// Lo que el usuario escribe en inglés, dicho con las palabras que entienden las salvaguardas (lógica pura).
//
// Las comprobaciones de «no inventar montos, fechas ni duraciones» (goaling, debting, investing, spending, tools) leen el mensaje del usuario en
// español. En vez de una segunda copia más floja, el texto en inglés se traduce aquí palabra por palabra y pasa por LAS MISMAS reglas.
// No sirve para mostrarse ni se guarda ni se envía. Lo que no reconoce se queda igual, y entonces la salvaguarda pregunta: nunca al revés.
// No da soporte de inglés al modo Local (ver providers/local.js).
import { langOf } from '../i18n.js'

const MONTH = { january: 'enero', february: 'febrero', march: 'marzo', april: 'abril', may: 'mayo', june: 'junio', july: 'julio', august: 'agosto', september: 'septiembre', october: 'octubre', november: 'noviembre', december: 'diciembre', jan: 'enero', feb: 'febrero', mar: 'marzo', apr: 'abril', jun: 'junio', jul: 'julio', aug: 'agosto', sept: 'septiembre', sep: 'septiembre', oct: 'octubre', nov: 'noviembre', dec: 'diciembre' }
const DAY = { monday: 'lunes', tuesday: 'martes', wednesday: 'miércoles', thursday: 'jueves', friday: 'viernes', saturday: 'sábado', sunday: 'domingo' }
const ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const M = Object.keys(MONTH).join('|')
const D = Object.keys(DAY).join('|')
const N = Object.keys(ONES).join('|')

function number(words) {
  let total = 0
  let part = 0
  for (const w of words.toLowerCase().split(/[\s-]+/)) {
    if (w === 'and') continue
    if (w === 'a') part = 1
    else if (w === 'hundred') part = (part || 1) * 100
    else if (w === 'thousand') { total += (part || 1) * 1000; part = 0 } else part += /^\d/.test(w) ? Number(w) : ONES[w]
  }
  return total + part
}

// [patrón, reemplazo], en orden: primero las frases.
const RULES = [
  [new RegExp(`\\b(?:(?:${N}|a(?=\\s+(?:hundred|thousand))|\\d+(?=\\s+(?:hundred|thousand)))(?:[\\s-]+(?:and\\s+)?(?:${N}|hundred|thousand))+|${N})\\b`, 'gi'), (x) => String(number(x))],
  [/(?<![\w.])(\d+(?:\.\d+)?)k\b/gi, (_, x) => String(Math.round(Number(x) * 1000))],
  [new RegExp(`\\b(${M})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(\\d{4})\\b)?`, 'gi'), (_, mo, d, y) => `${d} de ${MONTH[mo.toLowerCase()]}${y ? ` de ${y}` : ''}`],
  [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${M})\\b\\.?(?:,?\\s+(\\d{4})\\b)?`, 'gi'), (_, d, mo, y) => `${d} de ${MONTH[mo.toLowerCase()]}${y ? ` de ${y}` : ''}`],
  [/\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/gi, 'el $1'],
  [new RegExp(`\\b(by|for|in|until|before|next|this|of|on)\\s+(${M})\\b`, 'gi'), (_, p, mo) => `para ${MONTH[mo.toLowerCase()]}`],
  [/\b(january|february|april|june|july|august|september|october|november|december)\b/gi, (x) => MONTH[x.toLowerCase()]],
  [new RegExp(`\\b(?:(next|this)\\s+)?(${D})s?\\b`, 'gi'), (_, w, d) => `${w ? (w.toLowerCase() === 'next' ? 'el próximo ' : 'este ') : ''}${DAY[d.toLowerCase()]}`],
  [/\b(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?year\b|\byear[- ]end\b/gi, 'fin de año'],
  [/\b(?:the\s+)?end\s+of\s+(?:the\s+|this\s+)?month\b/gi, 'fin de mes'],
  [/\bday\s+after\s+tomorrow\b/gi, 'pasado mañana'],
  [/\btomorrow\s+(?:in\s+the\s+)?morning\b/gi, 'mañana por la mañana'],
  [/\btomorrow\b/gi, 'mañana'],
  [/\bthis\s+morning\b/gi, 'esta mañana'], [/\bthis\s+(?:afternoon|evening)\b/gi, 'esta tarde'], [/\btonight\b/gi, 'esta noche'],
  [/\byesterday\b|\blast\s+night\b/gi, 'ayer'], [/\btoday\b/gi, 'hoy'],
  [/\b(?:in\s+the|every)\s+morning\b/gi, 'por la mañana'], [/\b(?:in\s+the|every)\s+(?:afternoon|evening)\b/gi, 'por la tarde'], [/\bat\s+night\b|\bevery\s+night\b/gi, 'por la noche'],
  [/\bat\s+noon\b|\bnoon\b/gi, 'al mediodía'], [/\bmidnight\b/gi, 'medianoche'],
  [/\bat\s+(?=\d)/gi, 'a las '], [/\bfrom\s+(?=\d)/gi, 'desde las '],
  [/\bquarter\s+of\s+an\s+hour\b/gi, 'un cuarto de hora'], [/\bhalf\s+an?\s+hour\b|\bhalf[- ]hour\b/gi, 'media hora'],
  [/\b(?:an?|1)\s+hour\s+and\s+a\s+half\b/gi, 'una hora y media'], [/\ban\s+hour\b/gi, 'una hora'], [/\ba\s+minute\b/gi, 'un minuto'],
  [/\b(?:in|within)\s+an?\s+(week|month|day)\b/gi, (_, u) => `en ${{ week: 'una semana', month: 'un mes', day: 'un día' }[u.toLowerCase()]}`], [/\b(?:in|within)\s+(?=\d+\s+(?:day|week|month|hour|minute))/gi, 'en '],
  [/\bhours?\b/gi, 'horas'], [/\bminutes?\b/gi, 'minutos'], [/\bseconds?\b/gi, 'segundos'], [/\bdays?\b/gi, 'días'], [/\bweeks?\b/gi, 'semanas'], [/\bmonths\b/gi, 'meses'], [/\bmonth\b/gi, 'mes'],
  // Web, rutinas, planes y temporizador
  [/\b(?:search|look(?:\s+it)?\s+up|google)\b(?:\s+(?:for|on|in))?(?:\s+the)?(?:\s+(?:web|internet|online))?/gi, (x) => (/web|internet|online|google|look/i.test(x) ? 'busca en internet ' : 'busca ')], [/\bon\s+the\s+(?:web|internet)\b|\bonline\b/gi, 'en internet'],
  [/\b(?:workout|training|gym|exercise)\s+(?:routine|plan|program)\b/gi, 'rutina de gimnasio'], [/\broutine\b/gi, 'rutina'],
  [/\bimprovement\s+plan\b/gi, 'plan de mejora'], [/\b(?:advice|tips)\b/gi, 'consejos'], [/\b(?:help\s+me(?:\s+to)?|how\s+(?:can|do)\s+i)\s+(?:quit|stop|cut\s+(?:down|back)(?:\s+on)?)\b/gi, 'ayúdame a dejar'], [/\bhelp\s+me\b/gi, 'ayúdame'], [/\b(?:smoking|cigarettes?)\b/gi, 'fumar'], [/\bdrinking\s+(?:less|alcohol)\b|\bdrinking\b/gi, 'beber'],
  [/\btimer\b/gi, 'temporizador'], [/\bset\b/gi, 'pon'],
  // Dinero
  [/\bi\s+(?:just\s+)?spent\b|\bspent\b/gi, 'gasté'], [/\bi\s+(?:just\s+)?paid\b|\bpaid\b/gi, 'pagué'], [/\bi\s+(?:just\s+)?bought\b|\bbought\b/gi, 'compré'],
  [/\bi\s+(?:just\s+)?(?:got\s+paid|earned|received|made)\b|\b(?:earned|received)\b/gi, 'me pagaron'],
  [/\bi\s+(?:just\s+)?borrowed\b|\bborrowed\b/gi, 'me prestaron'], [/\blent\s+me\b/gi, 'me prestó'],
  [/\b(?:pay|paying)\s+(?:it\s+)?off\b|\bpaid\s+off\b|\bin\s+full\b|\beverything\b|\ball\s+of\s+it\b|\bthe\s+whole\b/gi, 'todo completo'],
  [/\b(?:instal?lments?|monthly\s+payments?)\b/gi, 'cuota'], [/\bdebt\b/gi, 'deuda'], [/\bloan\b/gi, 'préstamo'],
  [/\b(?:nothing|zero)\b|\blost\s+(?:it\s+)?all\b/gi, 'nada'], [/\bdollars?\b|\bbucks\b/gi, 'dólares'],
  [/\bfixed\s+expenses?\b/gi, 'gasto fijo'], [/\bsubscriptions?\b/gi, 'suscripción'], [/\b(?:cancel|remove|delete)\b/gi, 'elimina'],
  [/\b(?:beers?)\b/gi, 'cerveza'], [/\b(?:wines?)\b/gi, 'vino'], [/\b(?:drinks?|liquor|cocktails?|booze)\b/gi, 'tragos'], [/\b(?:candy|candies|sweets|ice\s+cream|desserts?|snacks?)\b/gi, 'dulces'],
  [/\b(?:movies?|cinema)\b/gi, 'cine'], [/\b(?:concerts?)\b/gi, 'concierto'], [/\b(?:part(?:y|ies)|nightclub|club)\b/gi, 'fiesta'], [/\bvideo\s?games?\b/gi, 'videojuegos'], [/\b(?:vacations?|holidays?)\b/gi, 'vacaciones'], [/\b(?:betting|bets?|gambling)\b/gi, 'apuestas'],
  [/\b(?:doctor|dentist)\b/gi, 'doctor'], [/\b(?:medicines?|medications?|pharmacy|drugstore)\b/gi, 'farmacia'], [/\bhospital\b/gi, 'hospital'],
  [/\brent\b/gi, 'alquiler'], [/\bmortgage\b/gi, 'hipoteca'], [/\belectricity\b/gi, 'electricidad'], [/\bgroceries\b|\bsupermarket\b/gi, 'mercado'], [/\b(?:lunch|food)\b/gi, 'comida'], [/\bbread\b/gi, 'pan'], [/\bmilk\b/gi, 'leche'], [/\beggs\b/gi, 'huevos'], [/\bfruits?\b/gi, 'fruta'],
  [/\b(?:gasoline|petrol|fuel)\b/gi, 'gasolina'], [/\b(?:bus|taxi|cab|uber)\b/gi, 'taxi'], [/\b(?:school|college)\b/gi, 'colegio'], [/\bsavings?\b/gi, 'ahorro'],
  // Marcar algo como hecho y contar un tropiezo
  [/\bmark\b/gi, 'marca'], [/\bi\s+(?:slipped|relapsed)\b/gi, 'recaí'], [/\bi\s+(?:failed|missed|skipped)\b/gi, 'fallé'], [/\bi\s+(?:couldn'?t|did\s?n'?t\s+do\s+it)\b/gi, 'no pude'], [/\bi\s+give\s+up\b/gi, 'me rindo'],
  [/^\s*(?:hi|hello|hey|good\s+morning|good\s+afternoon)\b/gi, 'hola'], [/^\s*(?:thanks[\s,.!]*)?(?:goodbye|bye|see\s+you|good\s+night)\b/gi, 'adiós'],
]

// Lo que va entre comillas es literal (títulos): no se toca.
export const toSpanish = (text) => String(text || '').split(/(«[^»]*»|"[^"\n]*"|“[^”]*”)/).map((part, i) => (i % 2 ? part : RULES.reduce((s, [re, to]) => s.replace(re, to), part))).join('')

// Para las salvaguardas: cada línea con su versión en español al lado (los nombres de deudas o inversiones se buscan en la original).
// En español, el texto tal cual.
export const forRules = (text) => (langOf() === 'es' ? text : String(text || '').split('\n').map((line) => { const es = toSpanish(line); return es === line ? line : `${line} ; ${es}` }).join('\n'))

const EN = /\b(?:the|my|i|i'm|is|are|what|how|when|add|spent|paid|bought|show|give|set|create|delete|remove|move|please|today|tomorrow|yesterday|week|month|with|for|to|and|have|do|did|can|want|hello|hi|thanks|every|at|on)\b/gi
const ES = /[áéíóúñ¿¡]|\b(?:el|la|los|las|mi|mis|que|qu[eé]|como|cuanto|cuando|agrega|a[ñn]ade|crea|borra|elimina|gaste|pague|compre|hoy|manana|ayer|lunes|martes|jueves|viernes|para|con|por|una?|del?|en|pon|soles|cada|dias?|hola|gracias)\b/gi
// ¿Mensaje en inglés? Para que el modo Local lo diga en vez de interpretarlo mal. Ante la duda, no.
export const looksEnglish = (text) => { const t = String(text || ''); const en = (t.match(EN) || []).length; return en > 0 && en > (t.match(ES) || []).length }
