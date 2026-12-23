// Frases que rotan en Estadísticas, ligadas a los hábitos de menor cumplimiento (lógica pura). Cada una
// propone un ancla concreta: cuándo, dónde o cuál es la versión mínima. También son el plan breve de Dipas.
const fold = (s) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export const GOAL = 85 // por debajo, un hábito pide atención
const MAX_WEAK = 4

// [patrón sobre el nombre, frases]. «{n}» es el nombre del hábito.
const ANCHORS = [
  [/medita|respira|mindful|yoga/, [
    '{n}: apenas dejes la taza del desayuno, siéntate dos minutos. Primero la silla, después el tiempo.',
    '{n}: mismo rincón y misma hora toda la semana. Dos minutos cumplidos valen más que veinte pendientes.',
  ]],
  [/\bleer|lectura|libro|pagina/, [
    '{n}: deja el libro sobre la almohada al hacer la cama. De noche, dos páginas antes de tocar el celular.',
    '{n}: lleva el libro donde sueles esperar. Una página en cada espera ya es un día cumplido.',
  ]],
  [/correr|trotar|caminar|gym|gimnasio|entren|ejercicio|pesas|bici|nadar|futbol|estira/, [
    '{n}: deja la ropa lista la noche anterior y comprométete solo a los primeros diez minutos.',
    '{n}: ponle hora de cita, no «cuando pueda». Si el día se complica, haz la versión de diez minutos.',
  ]],
  [/\bagua\b|hidrat/, [
    '{n}: un vaso al despertar y uno antes de cada comida. Cuatro anclas que ya existen en tu día.',
    '{n}: llena la botella de noche y déjala a la vista. Lo que se ve, se hace.',
  ]],
  [/dormir|sueno|acostar|levantar|madrug|despert/, [
    '{n}: pon la alarma para acostarte, no solo para levantarte, y deja el celular fuera del cuarto.',
    '{n}: adelanta la hora quince minutos por semana. Un salto grande dura dos días; uno pequeño se queda.',
  ]],
  [/estudi|repas|ingles|idioma|curso|clase|program|practic/, [
    '{n}: abre el material antes de almorzar y déjalo en la página exacta. Empezar es la parte cara.',
    '{n}: un bloque de veinticinco minutos, siempre después de la misma actividad. Al sonar, puedes parar.',
  ]],
  [/escrib|diario|journal/, [
    '{n}: tres líneas al cerrar la laptop. Sin buscar la frase perfecta.',
    '{n}: deja el cuaderno abierto donde cenas, con la primera pregunta ya escrita.',
  ]],
  [/orden|limpi|\bcama\b|cocin|lavar/, [
    '{n}: una sola superficie al llegar a casa, antes de sentarte.',
    '{n}: pon una canción y para cuando termine. Cinco minutos al día evitan la tarde perdida.',
  ]],
]
const GENERIC = [
  '{n}: únelo a algo que ya haces sin pensar. «Después de cenar» funciona mejor que «en la noche».',
  '{n}: define la versión de dos minutos para los días malos y cúmplela. Eso protege el hábito.',
]
const FOLDER = [
  '{n}: empieza por una sola subtarea, la más corta. Las demás pesan menos una vez abierta la carpeta.',
  '{n}: si casi nunca la terminas, le sobra una subtarea. Recórtala hasta que puedas cumplirla entera.',
]
const STEADY = [
  'Vas al día con lo que prometiste. Antes de sumar un hábito, sostén estos una semana más.',
  'Elige hoy qué harás el día que no tengas ganas. El estándar se defiende antes, no durante.',
  'No falles dos veces seguidas: un tropiezo es un dato; dos ya son otra costumbre.',
]
const START = [
  'Elige un hábito tan pequeño que no puedas negarte, y ponle un momento fijo del día.',
  'Marca lo que cumplas hoy: con unos días de registro, aquí verás qué sostiene tu mes y qué lo frena.',
]

const quote = (name) => `«${name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name}»`

const phrasesOf = (i) => (i.kind === 'carpeta' ? FOLDER : ANCHORS.find(([re]) => re.test(fold(i.name)))?.[1] || GENERIC).map((p) => p.replace('{n}', () => quote(i.name)))

export const weakOf = (items) => items.filter((i) => i.pct < GOAL && !i.gone).slice(0, MAX_WEAK)

// items: de periodStats (los más flojos primero). -> [texto], sin repetidos: la primera frase de cada hábito
// flojo, una que une los dos primeros y luego las segundas.
export function advice({ pct, items }) {
  if (pct == null) return START
  const weak = weakOf(items)
  if (!weak.length) return STEADY
  const lists = weak.map(phrasesOf)
  const pair = weak.length > 1 ? [`Une ${quote(weak[0].name)} y ${quote(weak[1].name)}: al terminar uno, empieza el otro. Un solo momento del día para los dos.`] : []
  return [...new Set([...lists.map((l) => l[0]), ...pair, ...lists.map((l) => l[1])])]
}

// Plan breve: un ancla para cada uno de los dos más flojos.
export const planFor = (s) => advice(s).slice(0, s.pct == null ? 1 : Math.max(1, Math.min(2, weakOf(s.items).length)))

export const rotate = (i, step, length) => (length ? (((i + step) % length) + length) % length : 0)
