// Actividades que dan insignia (lógica pura): cómo se reconoce, por su nombre, un hábito, carpeta o subtarea.
//
// UNA SOLA POR TEXTO, LA MÁS CONCRETA. Se prueban en el orden de la tabla y gana la primera: «clase de tenis» es tenis y no aula,
// «entrenar natación» es natación y no gym, «leer sobre cocina» es lectura. Así un hábito nunca suma para dos insignias.
// Encargos y ocio pasivo no son la actividad: «ver fútbol», «pagar el gym», «lavar los tenis», «llevar a Leo a natación».
import { fold } from './advice.js'
import { m, tr } from './i18n.js'

export const MIN_TIMES = 8
export const MIN_WEEKLY = 4 // lo que suele tocar una vez por semana: todo ciclo tiene al menos 4 de cada día

const ERRAND = /\b(?:ver|mirar|viendo|compr\w*|lav(?:ar|o)|limpi\w*|pag(?:ar|o|ue)|reserv\w*|matricul\w*|inscrib\w*|apost\w*|apuestas?|vend\w*|llevar(?:l[aeo]s?)?|recog\w*|dejar a|noticias?|videojuegos?|fifa|fantasy|play ?station|dej(?:ar|o) de)\b/

// [id, palabra para los textos, ejemplos, sí, no?]
const TABLE = [
  ['reader', m('lectura'), '', /^\W*(?:re)?(?:leer|leo|leyendo|lectura)\b/, /correo|e-?mails?\b|mensajes?|whatsapp|notificacion|chats?\b|paginas web/],
  ['fronton', m('frontón'), m('frontón, frontenis'), /\bfront(?:on|ones|enis)\b|\bpelota vasca\b|\bjugar paleta\b/],
  ['tennis', m('tenis'), m('tenis'), /\btenn?is\b/, /tenis de mesa|ping ?pong|\b(?:mis|los|unos) tenis\b|zapatillas/],
  ['swim', m('natación'), m('natación, nadar, piscina'), /\bnatacion\b|\bnad(?:ar|o|ando)\b|\bpiscina\b|\bswim(?:ming)?\b/, /patito|inflable/],
  ['football', m('fútbol'), m('fútbol, fulbito, pichanga'), /\bfutbol(?:ito)?\b|\bfutsal\b|\bfulb(?:o|ito)\b|\bfut\b|\bsoccer\b|\bpichanga\b/, /americano|de mesa/],
  ['basket', m('básquet'), m('básquet, baloncesto'), /\bbas(?:quet|ket)(?:bol|ball)?\b|\bbaloncesto\b/, /\bropa\b/],
  ['volley', m('vóley'), m('vóley, voleibol'), /\bvol(?:ey|ei|ley)(?:bol|ball|playa)?\b/],
  ['golf', m('golf'), m('golf, putting'), /\bgolf\b|\bputt(?:ing)?\b/, /mini ?golf|volkswagen|\bgti\b/],
  ['climb', m('escalada'), m('escalada, boulder, rocódromo'), /\bescalada\b|\bescalar\b|\bboulder(?:ing)?\b|\brocodromo\b/, /negocio|proyecto|ventas|empresa|\bapp\b|equipo|precios|dolor|campana|servidor/],
  ['martial', m('artes marciales'), m('karate, judo, box, taekwondo'), /\bartes? marcial(?:es)?\b|\bkarate\b|\btae ?kwon ?do\b|\bjudo\b|\bjiu ?-?jitsu\b|\bbjj\b|\bmuay ?-?thai\b|\bkick ?-?box(?:ing)?\b|\bbox(?:eo|ear|ing)?\b|\bmma\b|\bkung ?-?fu\b|\baikido\b|\bcapoeira\b|\besgrima\b|\bkrav maga\b/, /crossfit|lunch/],
  ['cycling', m('ciclismo'), m('ciclismo, bici, spinning'), /\bciclismo\b|\bbici(?:cleta)?\b|\bpedalear\b|\bspinning\b|\bmtb\b|\bciclovia\b/, /arregl|repar|aceit/],
  ['athletics', m('atletismo'), m('correr, trotar, running'), /\batletismo\b|\bcorrer\b|\bcorro\b|\btrot(?:ar|e|o)\b|\brunning\b|\bjogging\b|\bmaraton\b/, /\bapp\b|script|programa|servidor|tests?\b|backup|cortinas?|peliculas?|riesgo/],
  ['photo', m('fotografía'), m('fotografía, salir a tomar fotos'), /\bfotos?\b|\bfotograf\w+|\blightroom\b/, /perfil|carne|\bdni\b|recibo|boleta|progreso|borr|orden|respald|copia|subir|envi|mandar/],
  ['art', m('pintura o dibujo'), m('pintar, dibujar, acuarela'), /\bpint(?:ar|ura|o|ando)\b|\bdibuj(?:ar|o|os|ando)\b|\bacuarelas?\b|\boleo\b|\bbocetos?\b|\bsketch\w*|\bilustra(?:r|cion)\b|\blettering\b|\bcaligrafia\b/, /\b(?:las|mis) unas\b|pared|\bcasa\b|cuarto|\bsala\b|labios|cabello|\bpelo\b|puerta|fachada|animados|tecnico/],
  ['cooking', m('cocina'), m('cocinar, hornear, clase de cocina'), /\bcocin(?:ar|arme|o|ando)\b|\bcocina\b|\bhorne(?:ar|o)\b|\breposteria\b|\bmeal ?prep\b|\bprepar(?:ar|o) (?:el |la |mi |los )?(?:almuerzos?|cena|desayuno|comidas?)\b/, /orden|arregl|\brepar|muebles?|cerrar|\bgas\b/],
  ['reader', m('lectura'), '', /\b(?:re)?(?:leer|leo|lee|leyendo)\b|\blecturas?\b|\blibros?\b|\bnovelas?\b|\bkindle\b|\bread(?:ing)?\b|\bpaginas\b/, /correo|e-?mails?\b|mensajes?|whatsapp|notificacion|chats?\b|paginas web|contable/],
  ['gym', m('gym o entrenamiento'), '', /\bgym\b|\bgi[mn]n?asio\b|\bentren\w*|\bpesas\b|\bmancuernas?\b|\bmusculacion\b|\bhipertrofia\b|\bcrossfit\b|\bcalistenia\b|\bworkout\b|\bejercicios?\b|\bejercitar\w*|\b(?:leg|push|pull) ?day\b/, /perr[oa]|mascota|ingles|idioma|matematic|gramatic|fisica|respira|mental|escritura/],
  ['class', m('clases'), m('clases, asistencia, ir a la universidad'), /\bclases?\b|\basistencia\b|\b(?:ir|asistir|voy) a(?:l| la) (?:u|uni|universidad|facultad|colegio|cole|instituto|academia)\b|\buniversidad\b|\bcolegio\b/, /\b(?:dar|doy|dictar|dicto|prepar\w*|planific\w*|corregir)\b|primera clase|medica|social|tecnica|yoga|pilates|baile|danza|zumba|funcional|manejo|\bhijos?\b|\bhijas?\b|ninos/],
  // Añadidas después, SIEMPRE AL FINAL: lo que ya contaba para una de arriba sigue contando para ella, así que ningún ciclo pasado da dos insignias.
  ['pingpong', m('tenis de mesa'), m('ping pong, tenis de mesa'), /\bping ?-?pong\b|\btenis de mesa\b/],
  ['yoga', m('yoga, pilates o movilidad'), m('yoga, pilates, estiramientos'), /\byoga\b|\bpilates\b|\bestiramientos?\b|\bestirar(?:me)?\b/, /presupuesto|dinero|sueldo/],
  ['dance', m('baile'), m('bailar, danza, zumba'), /\bbail(?:ar|e|o)\b|\bdanza\b|\bzumba\b|\bballet\b|\bmarinera\b/],
  ['hike', m('caminata'), m('caminar, senderismo, trekking'), /\bcaminar\b|\bcaminatas?\b|\bsenderismo\b|\btrekking\b|\bhiking\b/],
  ['skate', m('patinaje o tabla'), m('patinar, skate, surf'), /\bpatin(?:ar|aje)\b|\bskate(?:board(?:ing)?)?\b|\bsurf(?:ear)?\b|\bbodyboard\b/, /\bweb\b|internet/],
  ['language', m('idiomas'), m('inglés, idiomas, duolingo'), /\bidiomas?\b|\bduolingo\b|\b(?:ingles|frances|aleman|italiano|portugues|japones|coreano|chino|mandarin|quechua|ruso)\b/, /comida|restaurante|barrio|series?\b|peliculas?|musica|\bpan\b|corte|jugo/],
  ['code', m('programación'), m('programar, código, leetcode'), /\bprogramar\b|\bprogramacion\b|\bcodear\b|\bcoding\b|\bleetcode\b|\bpython\b|\bjavascript\b|\b(?:escribir|practicar) codigo\b/, /citas?\b|reunion|alarmas?|lavadora|riego|pagos?\b|semana|\bdia\b|correos?|publicacion|vacaciones/],
  ['music', m('música'), m('guitarra, piano, canto'), /\b(?:guitarra|piano|violin|ukelele|flauta|saxofon|solfeo|canto|cantar)\b|\b(?:practicar|estudiar) musica\b|\btocar (?:la )?bateria\b/, /escuch|afinador|cumpleanos/],
  ['writing', m('escritura'), m('escribir, journaling, redacción'), /\bescrib(?:ir|o|iendo)\b|\bescritura\b|\bjournal(?:ing)?\b|\bredact(?:ar|o)\b|\bredaccion\b/, /correos?|e-?mails?\b|mensajes?|whatsapp|chats?\b|codigo|\ba (?:mi|mis|mama|papa)\b/],
  ['study', m('estudio'), m('estudiar, repasar apuntes, tesis'), /\bestudi(?:ar|ando)\b|\bestudio de\b|\brepas(?:ar|o)\b|\bapuntes\b|\btesis\b/, /mercado|gastos|presupuesto|cuentas|grabacion|foto/],
  ['meditate', m('meditación'), m('meditar, mindfulness, respiración'), /\bmedita(?:r|cion)\b|\bmindfulness\b|\brespiracion(?:es)?\b|\brespirar\b/],
  ['hydrate', m('hidratación'), m('tomar agua, 2 litros de agua'), /\b(?:tomar|beber|tomo|bebo)\b.*\bagua\b|\bhidratarme\b|\bhidratacion\b|\bvasos? de agua\b|\blitros? de agua\b/, /plantas?|piel|crema|\bpago\b/],
  ['sleep', m('descanso'), m('dormir 8 horas, acostarme temprano'), /\bdormir\b|\bacostarme\b|\bmadrugar\b|\blevantarme\b|\bdespertarme\b/, /perr[oa]|mascota|\bbebe\b|\bhij[oa]s?\b|siesta/],
]
const INFO = Object.fromEntries(TABLE.map(([id, word, like]) => [id, { word, like }]))
export const wordOf = (id) => tr(INFO[id].word)
export const examplesOf = (id) => tr(INFO[id].like)
export const ACTIVITY_IDS = [...new Set(TABLE.map(([id]) => id))]

// En inglés, y SOLO si la tabla de arriba no reconoció nada: así un nombre que ya contaba sigue contando para lo mismo. Mismo orden y mismas reglas.
const ERRAND_EN = /\b(?:watch(?:ing)?|buy(?:ing)?|wash(?:ing)?|clean(?:ing)?|pay(?:ing)?|book (?:a|the)|sign up|sell(?:ing)?|pick(?:ing)? up|take \w+ to|news|video ?games?|quit(?:ting)?|stop(?:ping)?|cancel)\b/
const TABLE_EN = [
  ['football', /\bfootball\b/, /american|fantasy/],
  ['climb', /\bclimb(?:ing)?\b/, /stairs|ladder|career/],
  ['martial', /\bmartial arts?\b|\bfencing\b/],
  ['cycling', /\bcycling\b|\bbik(?:e|ing)\b|\bride my bicycle\b/, /repair|fix|oil/],
  ['photo', /\bphotos?\b|\bphotography\b/, /profile|\bid\b|receipt|sort|back ?up|copy|upload|send|organi[sz]e|delete/],
  ['art', /\bpaint(?:ing)?\b|\bdraw(?:ing)?\b|\bwatercolou?rs?\b/, /nails|wall|house|room|door|conclusion|money/],
  ['cooking', /\bcook(?:ing)?\b|\bbak(?:e|ing)\b/],
  ['reader', /\bbooks?\b|\bnovels?\b/, /e-?mails?|messages?|flight|hotel|appointment/],
  ['gym', /\bwork(?:ing)? out\b|\bexercis(?:e|ing)\b|\b(?:lift(?:ing)? )?weights\b|\bstrength training\b/, /\bdog\b|english|math|breath|writing/],
  ['class', /\bclass(?:es)?\b|\battendance\b|\bgo to (?:college|school|university)\b/, /teach|prepare|plan|kids?\b/],
  ['yoga', /\bstretch(?:ing)?\b/, /budget/],
  ['dance', /\bdanc(?:e|ing)\b/],
  ['athletics', /\brun(?:s)?\b|\bjog\b|\bmarathon\b/, /\bapp\b|script|server|tests?\b|errands|business|backup|series|movie/],
  ['hike', /\bwalk(?:ing)?\b|\bhikes?\b/, /\bdog\b|puppy/],
  ['skate', /\bskat(?:e|ing)\b|\bsurfing\b/, /\bweb\b|internet/],
  ['language', /\blanguages?\b|\b(?:english|spanish|french|german|italian|portuguese|japanese|korean|chinese)\b/, /food|restaurant|movies?|series|music|bread/],
  ['code', /\bprogramming\b|\bcode\b/, /\bzip\b|postal|discount|dress/],
  ['music', /\bguitar\b|\bviolin\b|\bsing(?:ing)?\b|\bpractice music\b|\bplay the drums\b/],
  ['writing', /\bwrit(?:e|ing)\b/, /e-?mails?|messages?|to (?:my|mom|dad)\b/],
  ['study', /\bstudy(?:ing)?\b|\breview (?:my )?notes\b|\bthesis\b/, /market|expenses|budget/],
  ['meditate', /\bmeditat(?:e|ing|ion)\b|\bbreathing\b/],
  ['hydrate', /\bdrink(?:ing)?\b.*\bwater\b|\bhydrat(?:e|ion)\b|\blit(?:er|re)s? of water\b|\bglass(?:es)? of water\b/, /plants?/],
  ['sleep', /\bsleep\b|\bgo to bed\b|\bwake up\b|\bget up early\b/, /\bdog\b|\bbaby\b|\bkids?\b|\bnap\b/],
]

// -> id de la actividad, o ''
export function activityOf(text) {
  const t = fold(String(text || ''))
  if (!t.trim() || ERRAND.test(t)) return ''
  const id = TABLE.find(([, , , yes, no]) => yes.test(t) && !no?.test(t))?.[0]
  return id || (ERRAND_EN.test(t) ? '' : TABLE_EN.find(([, yes, no]) => yes.test(t) && !no?.test(t))?.[0]) || ''
}
const OFTEN = new Set(['reader', 'gym', 'language', 'code', 'writing', 'study', 'meditate', 'hydrate', 'sleep']) // lo que se hace varias veces por semana
export const minTimes = (id) => (OFTEN.has(id) ? MIN_TIMES : MIN_WEEKLY)
