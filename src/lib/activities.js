// Actividades que dan insignia (lógica pura): cómo se reconoce, por su nombre, un hábito, carpeta o subtarea.
//
// UNA SOLA POR TEXTO, LA MÁS CONCRETA. Se prueban en el orden de la tabla y gana la primera: «clase de tenis» es tenis y no aula,
// «entrenar natación» es natación y no gym, «leer sobre cocina» es lectura. Así un hábito nunca suma para dos insignias.
// Encargos y ocio pasivo no son la actividad: «ver fútbol», «pagar el gym», «lavar los tenis», «llevar a Leo a natación».
import { fold } from './advice.js'

export const MIN_TIMES = 8
export const MIN_WEEKLY = 4 // lo que suele tocar una vez por semana: todo ciclo tiene al menos 4 de cada día

const ERRAND = /\b(?:ver|mirar|viendo|compr\w*|lav(?:ar|o)|limpi\w*|pag(?:ar|o|ue)|reserv\w*|matricul\w*|inscrib\w*|apost\w*|apuestas?|vend\w*|llevar(?:l[aeo]s?)?|recog\w*|dejar a|noticias?|videojuegos?|fifa|fantasy|play ?station|dej(?:ar|o) de)\b/

// [id, palabra para los textos, ejemplos, sí, no?]
const TABLE = [
  ['reader', 'lectura', '', /^\W*(?:re)?(?:leer|leo|leyendo|lectura)\b/, /correo|e-?mails?\b|mensajes?|whatsapp|notificacion|chats?\b|paginas web/],
  ['fronton', 'frontón', 'frontón, frontenis', /\bfront(?:on|ones|enis)\b|\bpelota vasca\b|\bjugar paleta\b/],
  ['tennis', 'tenis', 'tenis', /\btenn?is\b/, /tenis de mesa|ping ?pong|\b(?:mis|los|unos) tenis\b|zapatillas/],
  ['swim', 'natación', 'natación, nadar, piscina', /\bnatacion\b|\bnad(?:ar|o|ando)\b|\bpiscina\b|\bswim(?:ming)?\b/, /patito|inflable/],
  ['football', 'fútbol', 'fútbol, fulbito, pichanga', /\bfutbol(?:ito)?\b|\bfutsal\b|\bfulb(?:o|ito)\b|\bfut\b|\bsoccer\b|\bpichanga\b/, /americano|de mesa/],
  ['basket', 'básquet', 'básquet, baloncesto', /\bbas(?:quet|ket)(?:bol|ball)?\b|\bbaloncesto\b/, /\bropa\b/],
  ['volley', 'vóley', 'vóley, voleibol', /\bvol(?:ey|ei|ley)(?:bol|ball|playa)?\b/],
  ['golf', 'golf', 'golf, putting', /\bgolf\b|\bputt(?:ing)?\b/, /mini ?golf|volkswagen|\bgti\b/],
  ['climb', 'escalada', 'escalada, boulder, rocódromo', /\bescalada\b|\bescalar\b|\bboulder(?:ing)?\b|\brocodromo\b/, /negocio|proyecto|ventas|empresa|\bapp\b|equipo|precios|dolor|campana|servidor/],
  ['martial', 'artes marciales', 'karate, judo, box, taekwondo', /\bartes? marcial(?:es)?\b|\bkarate\b|\btae ?kwon ?do\b|\bjudo\b|\bjiu ?-?jitsu\b|\bbjj\b|\bmuay ?-?thai\b|\bkick ?-?box(?:ing)?\b|\bbox(?:eo|ear|ing)?\b|\bmma\b|\bkung ?-?fu\b|\baikido\b|\bcapoeira\b|\besgrima\b|\bkrav maga\b/, /crossfit|lunch/],
  ['cycling', 'ciclismo', 'ciclismo, bici, spinning', /\bciclismo\b|\bbici(?:cleta)?\b|\bpedalear\b|\bspinning\b|\bmtb\b|\bciclovia\b/, /arregl|repar|aceit/],
  ['athletics', 'atletismo', 'correr, trotar, running', /\batletismo\b|\bcorrer\b|\bcorro\b|\btrot(?:ar|e|o)\b|\brunning\b|\bjogging\b|\bmaraton\b/, /\bapp\b|script|programa|servidor|tests?\b|backup|cortinas?|peliculas?|riesgo/],
  ['photo', 'fotografía', 'fotografía, salir a tomar fotos', /\bfotos?\b|\bfotograf\w+|\blightroom\b/, /perfil|carne|\bdni\b|recibo|boleta|progreso|borr|orden|respald|copia|subir|envi|mandar/],
  ['art', 'pintura o dibujo', 'pintar, dibujar, acuarela', /\bpint(?:ar|ura|o|ando)\b|\bdibuj(?:ar|o|os|ando)\b|\bacuarelas?\b|\boleo\b|\bbocetos?\b|\bsketch\w*|\bilustra(?:r|cion)\b|\blettering\b|\bcaligrafia\b/, /\b(?:las|mis) unas\b|pared|\bcasa\b|cuarto|\bsala\b|labios|cabello|\bpelo\b|puerta|fachada|animados|tecnico/],
  ['cooking', 'cocina', 'cocinar, hornear, clase de cocina', /\bcocin(?:ar|arme|o|ando)\b|\bcocina\b|\bhorne(?:ar|o)\b|\breposteria\b|\bmeal ?prep\b|\bprepar(?:ar|o) (?:el |la |mi |los )?(?:almuerzos?|cena|desayuno|comidas?)\b/, /orden|arregl|\brepar|muebles?|cerrar|\bgas\b/],
  ['reader', 'lectura', '', /\b(?:re)?(?:leer|leo|lee|leyendo)\b|\blecturas?\b|\blibros?\b|\bnovelas?\b|\bkindle\b|\bread(?:ing)?\b|\bpaginas\b/, /correo|e-?mails?\b|mensajes?|whatsapp|notificacion|chats?\b|paginas web|contable/],
  ['gym', 'gym o entrenamiento', '', /\bgym\b|\bgi[mn]n?asio\b|\bentren\w*|\bpesas\b|\bmancuernas?\b|\bmusculacion\b|\bhipertrofia\b|\bcrossfit\b|\bcalistenia\b|\bworkout\b|\bejercicios?\b|\bejercitar\w*|\b(?:leg|push|pull) ?day\b/, /perr[oa]|mascota|ingles|idioma|matematic|gramatic|fisica|respira|mental|escritura/],
  ['class', 'clases', 'clases, asistencia, ir a la universidad', /\bclases?\b|\basistencia\b|\b(?:ir|asistir|voy) a(?:l| la) (?:u|uni|universidad|facultad|colegio|cole|instituto|academia)\b|\buniversidad\b|\bcolegio\b/, /\b(?:dar|doy|dictar|dicto|prepar\w*|planific\w*|corregir)\b|primera clase|medica|social|tecnica|yoga|pilates|baile|danza|zumba|funcional|manejo|\bhijos?\b|\bhijas?\b|ninos/],
]
const INFO = Object.fromEntries(TABLE.map(([id, word, like]) => [id, { word, like }]))
export const wordOf = (id) => INFO[id].word
export const examplesOf = (id) => INFO[id].like
export const ACTIVITY_IDS = [...new Set(TABLE.map(([id]) => id))]

// -> id de la actividad, o ''
export function activityOf(text) {
  const t = fold(String(text || ''))
  if (!t.trim() || ERRAND.test(t)) return ''
  return TABLE.find(([, , , yes, no]) => yes.test(t) && !no?.test(t))?.[0] || ''
}
export const minTimes = (id) => (id === 'reader' || id === 'gym' ? MIN_TIMES : MIN_WEEKLY)
