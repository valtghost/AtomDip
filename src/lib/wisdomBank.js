// Banco de la tarjeta diaria de «Hoy»: datos puros, sin lógica (la selección está en wisdom.js). Para ampliarlo, añade una entrada a su grupo
// y sus etiquetas en TAGS.
//
// Lleva su propia versión en cada idioma: una cita no se traduce de vuelta como si fuera textual, así que no pasa por tr().
//
// INTEGRIDAD (tests/wisdom.test.js comprueba lo que se puede comprobar sin red)
//   quote      cita textual. Se pinta entre comillas. Exige obra, pasaje y dónde se comprobó (url). El inglés es el texto exacto de una
//              traducción de dominio público, o el original si se escribió en inglés. El español es la Reina-Valera de 1909 o una traducción
//              propia de ese texto inglés, y lo dice. Si la obra se escribió en español, el español es el original y el inglés, la traducción.
//              Un versículo (verse) lleva como autor su referencia exacta («Proverbios 21:5») y se puede dejar fuera (lib/wisdom.js). Solo la
//              Reina-Valera de 1909 y la King James: las revisiones posteriores (1960, NVI…) tienen derechos.
//   idea       la idea de un autor con palabras de la app: sin comillas y con «(paráfrasis)» junto al nombre. Es lo único que vale para
//              autores con derechos vigentes (Camus, Frankl) o cuando no se pudo comprobar el texto.
//   principle  explicación educativa de la app: sin comillas y sin autor; la fuente es una etiqueta general.
// Si no puedes comprobar una cita en su obra, no la pongas como quote.
//
/**
 * @typedef {'classic' | 'tradition' | 'modern' | 'mind'} WisdomCategory
 * @typedef {'quote' | 'idea' | 'principle'} WisdomKind
 * @typedef {'piloto_automatico' | 'reactivo_tenso' | 'enfocado_operativo' | 'reflexivo_revision' | 'over' | 'onplan' | 'base' | 'baseDone' | 'streak' | 'restart' | 'proteinLeft' | 'proteinMet' | 'morning' | 'afternoon' | 'night'} WisdomTag
 * @typedef {Object} WisdomText
 * @property {string} text  la enseñanza, sin comillas
 * @property {string} by    autor o fuente, sin guion
 * @property {string} ref   obra, pasaje y traducción (o en qué se apoya)
 * @property {string} [act] micro-reflexión o acción, opcional
 * @typedef {Object} WisdomEntry
 * @property {string} id
 * @property {WisdomCategory} cat
 * @property {WisdomKind} kind
 * @property {string} [url] dónde se comprobó (obligatorio en quote)
 * @property {true} [verse] es un versículo de la Biblia
 * @property {WisdomText} es
 * @property {WisdomText} en
 * @property {WisdomTag[]} tags    con qué modos, señales y franjas encaja (TAGS)
 * @property {import('../awareness/triggers.js').Theme[]} themes  temas que comparte con los detonantes (THEMES)
 * @property {(WisdomTag | import('../awareness/triggers.js').TriggerId)[]} avoid   señales, modos y detonantes con los que no sale: podría sonar a reproche (AVOID)
 * @property {WisdomTag[]} [needs] solo sale con alguna de estas señales (NEEDS)
 */

export const WISDOM_CATEGORIES = ['classic', 'tradition', 'modern', 'mind']
export const WISDOM_KINDS = ['quote', 'idea', 'principle']

const gutenberg = (n) => `https://www.gutenberg.org/ebooks/${n}`
const letter = (n) => `https://en.wikisource.org/wiki/Moral_letters_to_Lucilius/Letter_${n}`
const own = 'traducción propia de la versión inglesa de'
const ownEn = 'traducción propia del original inglés'

/** @type {(id: string, cat: WisdomCategory, url: string, by: [string, string], ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const quote = (id, cat, url, by, ref, text, act) => ({ id, cat, kind: 'quote', url, es: { text: text[0], by: by[0], ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: by[1], ref: ref[1], ...(act ? { act: act[1] } : {}) } })
/** @type {(id: string, cat: WisdomCategory, by: string, ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const idea = (id, cat, by, ref, text, act) => ({ id, cat, kind: 'idea', es: { text: text[0], by: `${by} (paráfrasis)`, ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: `${by} (paraphrase)`, ref: ref[1], ...(act ? { act: act[1] } : {}) } })
const LABELS = { food: ['Nutrición deportiva', 'Sports nutrition'], brain: ['Principio de neurociencia', 'Neuroscience principle'], habit: ['Psicología del hábito', 'Habit psychology'], both: ['Neurociencia / Hábitos', 'Neuroscience / Habits'] }
/** @type {(id: string, label: 'brain' | 'habit' | 'both' | 'food', ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const principle = (id, label, ref, text, act) => ({ id, cat: 'mind', kind: 'principle', es: { text: text[0], by: LABELS[label][0], ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: LABELS[label][1], ref: ref[1], ...(act ? { act: act[1] } : {}) } })

const aurelius = (id, at, text, act) => quote(id, 'classic', gutenberg(15877), ['Marco Aurelio', 'Marcus Aurelius'], [`Meditaciones, ${at}; ${own} George Long`, `Meditations, ${at}; translated by George Long`], text, act)
const epictetus = (id, at, text, act) => quote(id, 'classic', gutenberg(10661), ['Epicteto', 'Epictetus'], [`${at[0]}; ${own} George Long`, `${at[1]}; translated by George Long`], text, act)
const seneca = (id, n, text, act) => quote(id, 'classic', letter(n), ['Séneca', 'Seneca'], [`Cartas a Lucilio, ${n}; ${own} R. M. Gummere`, `Moral Letters to Lucilius, ${n}; translated by R. M. Gummere`], text, act)
const dhamma = (id, verse, text, act) => quote(id, 'tradition', gutenberg(2017), ['Dhammapada', 'Dhammapada'], [`Verso ${verse}; texto budista atribuido por la tradición a Buda; ${own} F. Max Müller`, `Verse ${verse}; Buddhist text traditionally attributed to the Buddha; translated by F. Max Müller`], text, act)
// Los números de libro son los de getbible.net; el inglés está en la misma dirección con «kjv» en lugar de «valera».
const BOOKS = { josh: [6, 'Josué', 'Joshua'], ps: [19, 'Salmos', 'Psalms'], prov: [20, 'Proverbios', 'Proverbs'], eccl: [21, 'Eclesiastés', 'Ecclesiastes'], isa: [23, 'Isaías', 'Isaiah'], matt: [40, 'Mateo', 'Matthew'], luke: [42, 'Lucas', 'Luke'], rom: [45, 'Romanos', 'Romans'], gal: [48, 'Gálatas', 'Galatians'], phil: [50, 'Filipenses', 'Philippians'], thess: [52, '1 Tesalonicenses', '1 Thessalonians'], tim: [55, '2 Timoteo', '2 Timothy'], jas: [59, 'Santiago', 'James'] }
const verse = (id, book, at, text, act) => {
  const [n, es, en] = BOOKS[book]
  return { ...quote(id, 'tradition', `https://api.getbible.net/v2/valera/${n}/${at.split(':')[0]}.json`, [`${es} ${at}`, `${en} ${at}`], [`${es} ${at}; Reina-Valera, 1909`, `${en} ${at}; King James Version`], text, act), verse: true }
}
const proverb = (id, at, text, act) => verse(id, 'prov', at, text, act)
const ecclesiastes = (id, at, text, act) => verse(id, 'eccl', at, text, act)
const tao = (id, n, text, act) => quote(id, 'tradition', gutenberg(216), ['Tao Te Ching', 'Tao Te Ching'], [`Capítulo ${n}; atribuido por la tradición a Lao-Tse; ${own} James Legge`, `Chapter ${n}; traditionally attributed to Lao-Tzu; translated by James Legge`], text, act)
const confucius = (id, at, text, act) => quote(id, 'tradition', gutenberg(3330), ['Confucio', 'Confucius'], [`Analectas, ${at}; ${own} James Legge`, `Analects, ${at}; translated by James Legge`], text, act)
const aristotle = (id, at, text, act) => quote(id, 'classic', gutenberg(8438), ['Aristóteles', 'Aristotle'], [`Ética a Nicómaco, ${at}; ${own} D. P. Chase`, `Nicomachean Ethics, ${at}; translated by D. P. Chase`], text, act)
const thoreau = (id, at, text, act) => quote(id, 'modern', gutenberg(205), ['Henry David Thoreau', 'Henry David Thoreau'], [`Walden, ${at[0]}; ${ownEn}`, `Walden, ${at[1]}; original English text`], text, act)
const james = (id, text, act) => quote(id, 'modern', gutenberg(16287), ['William James', 'William James'], [`Charlas a los maestros sobre psicología, VIII, «Las leyes del hábito»; ${ownEn}`, 'Talks to Teachers on Psychology, VIII, “The Laws of Habit”; original English text'], text, act)
const nietzsche = (id, n, at, by, text, act) => quote(id, 'modern', gutenberg(n), ['Friedrich Nietzsche', 'Friedrich Nietzsche'], [`${at[0]}; ${own} ${by}`, `${at[1]}; translated by ${by}`], text, act)
const dostoevsky = (id, n, at, text, act) => quote(id, 'modern', gutenberg(n), ['Fiódor Dostoyevski', 'Fyodor Dostoevsky'], [`${at[0]}; ${own} Constance Garnett`, `${at[1]}; translated by Constance Garnett`], text, act)
const tolstoy = (id, n, at, text, act) => quote(id, 'modern', gutenberg(n), ['León Tolstói', 'Leo Tolstoy'], [`${at[0]}; ${own} Louise y Aylmer Maude`, `${at[1]}; translated by Louise and Aylmer Maude`], text, act)
// En español, el original; el inglés de Cervantes se comprobó en gutenberg.org/ebooks/996.
const cervantes = (id, at, text, act) => quote(id, 'modern', gutenberg(2000), ['Miguel de Cervantes', 'Miguel de Cervantes'], [`Don Quijote de la Mancha, ${at[0]}; texto original en español`, `Don Quixote, ${at[1]}; translated by John Ormsby`], text, act)
const gracian = (id, n, page, text, act) => quote(id, 'modern', `https://es.wikisource.org/wiki/Oráculo_manual_y_arte_de_prudencia/Aforismos_(${page})`, ['Baltasar Gracián', 'Baltasar Gracián'], [`Oráculo manual y arte de prudencia, ${n}; texto original en español`, `The Art of Worldly Wisdom, ${n}; our own translation of the Spanish original`], text, act)
const montaigne = (id, at, text, act) => quote(id, 'modern', gutenberg(3600), ['Michel de Montaigne', 'Michel de Montaigne'], [`Ensayos, ${at[0]}; ${own} Charles Cotton`, `Essays, ${at[1]}; translated by Charles Cotton`], text, act)
const pascal = (id, n, text, act) => quote(id, 'modern', gutenberg(18269), ['Blaise Pascal', 'Blaise Pascal'], [`Pensamientos, ${n}; ${own} W. F. Trotter`, `Pensées, ${n}; translated by W. F. Trotter`], text, act)
const bacon = (id, at, text, act) => quote(id, 'modern', gutenberg(575), ['Francis Bacon', 'Francis Bacon'], [`Ensayos, ${at[0]}; ${ownEn}`, `Essays, ${at[1]}; original English text`], text, act)
const washington = (id, at, text, act) => quote(id, 'modern', gutenberg(2376), ['Booker T. Washington', 'Booker T. Washington'], [`De esclavo a catedrático, ${at}; ${ownEn}`, `Up from Slavery, ${at}; original English text`], text, act)
const franklin = (id, at, text, act) => quote(id, 'modern', gutenberg(20203), ['Benjamin Franklin', 'Benjamin Franklin'], [`Autobiografía${at[0]}; ${ownEn}`, `Autobiography${at[1]}; original English text`], text, act)
const goethe = (id, n, text, act) => quote(id, 'modern', gutenberg(33670), ['Johann Wolfgang von Goethe', 'Johann Wolfgang von Goethe'], [`Máximas y reflexiones, «Vida y carácter», ${n}; ${own} T. Bailey Saunders`, `Maxims and Reflections, “Life and Character”, ${n}; translated by T. Bailey Saunders`], text, act)
const leonardo = (id, n, text, act) => quote(id, 'modern', gutenberg(5000), ['Leonardo da Vinci', 'Leonardo da Vinci'], [`Cuadernos, ${n} (ed. Richter); ${own} Jean Paul Richter`, `Notebooks, ${n} (Richter edition); translated by Jean Paul Richter`], text, act)
const eliot = (id, at, text, act) => quote(id, 'modern', gutenberg(145), ['George Eliot', 'George Eliot'], [`Middlemarch, ${at[0]}; ${ownEn}`, `Middlemarch, ${at[1]}; original English text`], text, act)

/** @type {Omit<WisdomEntry, 'tags' | 'avoid' | 'needs'>[]} */
const ENTRIES = [
  // ---------- Filosofía clásica y estoicismo ----------
  quote('socrates-examined', 'classic', gutenberg(1656), ['Sócrates, según Platón', 'Socrates, as told by Plato'], [`Apología, 38a; ${own} Benjamin Jowett`, 'Apology, 38a; translated by Benjamin Jowett'],
    ['… la vida sin examen no merece ser vivida.', '… the unexamined life is not worth living …'],
    ['Antes de abrir otra pantalla: ¿qué hiciste ayer en piloto automático?', 'Before you open another screen: what did you do on autopilot yesterday?']),
  aurelius('aurelius-dye', 'V, 16', ['Como sean tus pensamientos habituales, así será también el carácter de tu mente; porque el alma se tiñe de los pensamientos.', 'Such as are thy habitual thoughts, such also will be the character of thy mind; for the soul is dyed by the thoughts.'],
    ['Nombra el pensamiento que más se repitió esta mañana.', 'Name the thought that has come back most often this morning.']),
  aurelius('aurelius-within', 'VII, 59', ['Mira dentro. Dentro está la fuente del bien, y siempre brotará si siempre cavas.', 'Look within. Within is the fountain of good, and it will ever bubble up, if thou wilt ever dig.']),
  aurelius('aurelius-be', 'X, 16', ['No hables más de cómo debe ser un hombre bueno: sélo.', 'No longer talk at all about the kind of man that a good man ought to be, but be such.'],
    ['Elige una cosa que sueles anunciar y hazla hoy sin contarla.', 'Pick one thing you usually announce, and do it today without telling anyone.']),
  aurelius('aurelius-right', 'XII, 17', ['Si no es correcto, no lo hagas; si no es verdad, no lo digas.', 'If it is not right, do not do it: if it is not true, do not say it.']),
  aurelius('aurelius-morning', 'V, 1', ['Por la mañana, cuando te levantes sin ganas, ten presente este pensamiento: me levanto para la tarea de un ser humano.', 'In the morning when thou risest unwillingly, let this thought be present,—I am rising to the work of a human being.'],
    ['¿Cuál es tu tarea de hoy, en una frase?', 'What is your work today, in one sentence?']),
  aurelius('aurelius-whole-life', 'VIII, 36', ['No te perturbes pensando en el conjunto de tu vida.', 'Do not disturb thyself by thinking of the whole of thy life.'],
    ['Reduce la preocupación al siguiente paso que cabe en diez minutos.', 'Shrink the worry down to the next step that fits in ten minutes.']),
  epictetus('epictetus-opinions', ['Manual, 5', 'Encheiridion, 5'], ['A los hombres no los perturban las cosas que suceden, sino las opiniones sobre las cosas …', 'Men are disturbed not by the things which happen, but by the opinions about the things …'],
    ['Separa en dos frases lo que pasó y lo que te dijiste sobre ello.', 'Put it in two sentences: what happened, and what you told yourself about it.']),
  epictetus('epictetus-power', ['Manual, 1', 'Encheiridion, 1'], ['De las cosas, unas están en nuestro poder y otras no.', 'Of things some are in our power, and others are not.'],
    ['De lo que te preocupa hoy, ¿qué parte depende de ti?', 'Of what worries you today, which part is up to you?']),
  epictetus('epictetus-habit', ['Disertaciones, II, 18', 'Discourses, II, 18'], ['Todo hábito y toda facultad se mantienen y crecen con las acciones correspondientes …', 'Every habit and faculty is maintained and increased by the corresponding actions …'],
    ['¿Qué hábito alimentaste ayer sin querer?', 'Which habit did you feed yesterday without meaning to?']),
  epictetus('epictetus-wait', ['Disertaciones, II, 18', 'Discourses, II, 18'], ['… Apariencias, esperadme un poco; dejad que vea quiénes sois y de qué tratáis …', '… Appearances, wait for me a little; let me see who you are, and what you are about …'],
    ['Al próximo impulso, dile «espera un poco» y míralo tres respiraciones.', 'At the next impulse, say “wait a little” and watch it for three breaths.']),
  epictetus('epictetus-circumstances', ['Disertaciones, I, 24', 'Discourses, I, 24'], ['Son las circunstancias (las dificultades) las que muestran lo que son los hombres.', 'It is circumstances (difficulties) which show what men are.']),
  seneca('seneca-time', 1, ['Nada, Lucilio, es nuestro, excepto el tiempo.', 'Nothing, Lucilius, is ours, except time.'],
    ['Reserva ahora un bloque de hoy para algo que te importe.', 'Set aside a block of today, right now, for something that matters to you.']),
  seneca('seneca-postponing', 1, ['Mientras aplazamos, la vida pasa deprisa.', 'While we are postponing, life speeds by.'],
    ['¿Qué llevas aplazando que se resuelve en cinco minutos?', 'What have you been putting off that takes five minutes?']),
  seneca('seneca-craves', 2, ['No es pobre el que tiene demasiado poco, sino el que ansía más.', 'It is not the man who has too little, but the man who craves more, that is poor.'],
    ['Antes de la próxima compra, espera un día y vuelve a mirarla.', 'Before your next purchase, wait a day and look at it again.']),
  seneca('seneca-imagination', 13, ['… sufrimos más a menudo en la imaginación que en la realidad.', '… we suffer more often in imagination than in reality.'],
    ['Escribe lo que temes. ¿Qué parte ha ocurrido de verdad?', 'Write down what you fear. Which part has actually happened?']),
  seneca('seneca-harbour', 71, ['Cuando un hombre no sabe a qué puerto se dirige, ningún viento es el adecuado.', 'When a man does not know what harbour he is making for, no wind is the right wind.'],
    ['Di en voz alta a dónde va este mes.', 'Say out loud where this month is heading.']),
  seneca('seneca-confidence', 104, ['Nuestra falta de confianza no es el resultado de la dificultad; la dificultad viene de nuestra falta de confianza.', 'Our lack of confidence is not the result of difficulty; the difficulty comes from our lack of confidence.']),
  seneca('seneca-start', 116, ['Toda emoción es débil al principio. Después se despierta y cobra fuerza al avanzar; es más fácil prevenirla que renunciar a ella.', 'Every emotion at the start is weak. Afterwards, it rouses itself and gains strength by progress; it is more easy to forestall it than to forgo it.'],
    ['Quita hoy de la vista una tentación, antes de que aparezcan las ganas.', 'Put one temptation out of sight today, before the craving shows up.']),
  aurelius('aurelius-retreat', 'IV, 3', ['… en ningún lugar encuentra un hombre más quietud ni más libertad de preocupaciones que en su propia alma …', '… nowhere either with more quiet or more freedom from trouble does a man retire than into his own soul …'],
    ['Cierra los ojos durante cinco respiraciones. Ya estás en un sitio tranquilo.', 'Close your eyes for five breaths. You are already somewhere quiet.']),
  aurelius('aurelius-hindrance', 'V, 20', ['… la mente convierte y cambia en ayuda todo lo que estorba su actividad …', '… the mind converts and changes every hindrance to its activity into an aid …'],
    ['¿Qué te enseña el obstáculo de esta semana sobre cómo organizarte?', 'What does this week’s obstacle teach you about how to organise yourself?']),
  aurelius('aurelius-smallest', 'IX, 29', ['… conténtate si la cosa más pequeña sale bien …', '… be content if the smallest thing goes on well …'],
    ['Nombra una cosa pequeña que hoy salió bien.', 'Name one small thing that went well today.']),
  epictetus('epictetus-suddenly', ['Disertaciones, I, 15', 'Discourses, I, 15'], ['Nada grande … se produce de repente, pues ni siquiera la uva o el higo lo hacen.', 'Nothing great … is produced suddenly, since not even the grape or the fig is.'],
    ['¿Qué estás madurando que aún no se nota?', 'What are you ripening that does not show yet?']),
  epictetus('epictetus-flow', ['Manual, 8', 'Encheiridion, 8'], ['No busques que las cosas que suceden sucedan como tú deseas; desea que las cosas que suceden sean como son, y tendrás un fluir tranquilo de la vida.', 'Seek not that the things which happen should happen as you wish; but wish the things which happen to be as they are, and you will have a tranquil flow of life.']),
  seneca('seneca-friend', 6, ['¿Qué progreso, preguntas, he hecho? He empezado a ser amigo de mí mismo.', 'What progress, you ask, have I made? I have begun to be a friend to myself.'],
    ['Dite hoy lo que le dirías a un amigo en tu lugar.', 'Tell yourself today what you would tell a friend in your place.']),
  seneca('seneca-linger', 2, ['El primer indicio … de una mente bien ordenada es la capacidad de un hombre de permanecer en un lugar y quedarse en su propia compañía.', 'The primary indication … of a well-ordered mind is a man’s ability to remain in one place and linger in his own company.'],
    ['Diez minutos en un solo sitio, con una sola cosa.', 'Ten minutes in one place, with one thing.']),
  seneca('seneca-keep', 16, ['… es más importante que mantengas los propósitos que ya has hecho que seguir adelante y hacer otros nobles.', '… it is more important for you to keep the resolutions you have already made than to go on and make noble ones.'],
    ['Antes de sumar un hábito, elige cuál de los que tienes vas a cuidar hoy.', 'Before adding a habit, choose which of the ones you have you will look after today.']),
  seneca('seneca-learn', 76, ['Mientras vivas, sigue aprendiendo a vivir.', 'As long as you live, keep learning how to live.']),
  seneca('seneca-review', 83, ['Me observaré continuamente y, costumbre muy útil, repasaré cada día.', 'I shall keep watching myself continually, and—a most useful habit—shall review each day.'],
    ['Repasa el día en tres frases, sin ponerte nota.', 'Go over the day in three sentences, without grading yourself.']),
  seneca('seneca-account', 101, ['No aplacemos nada. Saldemos cada día las cuentas de la vida.', 'Let us postpone nothing. Let us balance life’s account every day.'],
    ['¿Qué puedes dar por cerrado hoy?', 'What can you call finished today?']),
  aristotle('aristotle-swallow', 'I, 7', ['… no es una golondrina ni un buen día lo que hace una primavera …', '… it is not one swallow or one fine day that makes a spring …'],
    ['Tampoco un mal día la deshace. ¿Cuál es la repetición de hoy?', 'Nor does one bad day undo it. What is today’s repetition?']),
  aristotle('aristotle-doing', 'II, 1', ['… lo que hemos de hacer una vez aprendido, aprendemos a hacerlo haciéndolo …', '… what we have to make when we have learned how, these we learn how to make by making …'],
    ['Empieza sin saber hacerlo del todo: diez minutos de práctica cuentan.', 'Start without fully knowing how: ten minutes of practice count.']),
  aristotle('aristotle-half', 'I, 7', ['… el punto de partida o principio es más de la mitad del conjunto …', '… the starting-point or principle is more than half the whole matter …'],
    ['Deja hecho solo el comienzo.', 'Get just the beginning done.']),

  // ---------- Tradiciones de sabiduría y proverbios ----------
  dhamma('dhammapada-tamed', 35, ['… una mente domada trae felicidad.', '… a tamed mind brings happiness.'],
    ['Un minuto siguiendo la respiración. Cuando te vayas, vuelve: ese es el ejercicio.', 'One minute following your breath. When you drift, come back: that is the exercise.']),
  dhamma('dhammapada-conquer', 103, ['Si un hombre vence en batalla a mil veces mil hombres, y otro se vence a sí mismo, este es el mayor de los vencedores.', 'If one man conquer in battle a thousand times thousand men, and if another conquer himself, he is the greatest of conquerors.']),
  dhamma('dhammapada-drops', 122, ['… Hasta con gotas de agua que caen se llena un cántaro …', '… Even by the falling of water-drops a water-pot is filled …'],
    ['¿Cuál es tu gota de hoy?', 'What is your drop for today?']),
  dhamma('dhammapada-hatred', 5, ['… el odio no cesa nunca por el odio: el odio cesa por el amor …', '… hatred does not cease by hatred at any time: hatred ceases by love …']),
  dhamma('dhammapada-vigour', 313, ['Si algo se ha de hacer, que uno lo haga, ¡que lo acometa con vigor!', 'If anything is to be done, let a man do it, let him attack it vigorously!'],
    ['Una sola tarea, sin otra pestaña abierta, durante diez minutos.', 'One single task, no other tab open, for ten minutes.']),
  dhamma('dhammapada-fashion', 80, ['… los sabios se moldean a sí mismos.', '… wise people fashion themselves.']),
  proverb('proverbs-gathers', '13:11', ['… multiplicará el que allega con su mano.', '… he that gathereth by labour shall increase.'],
    ['Aparta hoy una cantidad pequeña, aunque sea simbólica.', 'Set a small amount aside today, even a token one.']),
  proverb('proverbs-spirit', '16:32', ['Mejor es el que tarde se aira que el fuerte; y el que se enseñorea de su espíritu, que el que toma una ciudad.', 'He that is slow to anger is better than the mighty; and he that ruleth his spirit than he that taketh a city.']),
  proverb('proverbs-diligent', '21:5', ['Los pensamientos del solícito ciertamente van á abundancia; mas todo presuroso, indefectiblemente á pobreza.', 'The thoughts of the diligent tend only to plenteousness; but of every one that is hasty only to want.'],
    ['Mira tus gastos de la semana antes de decidir el próximo.', 'Look at this week’s spending before you decide on the next one.']),
  proverb('proverbs-treasure', '21:20', ['Tesoro codiciable y pingüe hay en la casa del sabio; mas el hombre insensato lo disipará.', 'There is treasure to be desired and oil in the dwelling of the wise; but a foolish man spendeth it up.']),
  proverb('proverbs-borrower', '22:7', ['… el que toma prestado, siervo es del que empresta.', '… the borrower is servant to the lender.'],
    ['¿Sabes cuánto debes hoy, en total? Si no, es un buen momento para mirarlo.', 'Do you know how much you owe today, in total? If not, this is a good moment to look.']),
  proverb('proverbs-walls', '25:28', ['Como ciudad derribada y sin muro, es el hombre cuyo espíritu no tiene rienda.', 'He that hath no rule over his own spirit is like a city that is broken down, and without walls.']),
  proverb('proverbs-labour', '14:23', ['En toda labor hay fruto …', 'In all labour there is profit …']),
  proverb('proverbs-ant', '6:6', ['Ve á la hormiga, oh perezoso, mira sus caminos, y sé sabio …', 'Go to the ant, thou sluggard; consider her ways, and be wise …'],
    ['Haz lo mínimo de tu hábito más difícil. Lo mínimo también cuenta.', 'Do the minimum version of your hardest habit. The minimum counts too.']),
  proverb('proverbs-path', '4:26', ['Examina la senda de tus pies, y todos tus caminos sean ordenados.', 'Ponder the path of thy feet, and let all thy ways be established.'],
    ['Antes de seguir: ¿hacia dónde va lo que estás haciendo ahora?', 'Before you go on: where is what you are doing now heading?']),
  proverb('proverbs-rises', '24:16', ['… siete veces cae el justo, y se torna á levantar …', '… a just man falleth seven times, and riseth up again …'],
    ['Hoy basta con una repetición pequeña.', 'One small repetition is enough today.']),
  proverb('proverbs-heart', '17:22', ['El corazón alegre produce buena disposición …', 'A merry heart doeth good like a medicine …'],
    ['Haz hueco hoy a algo que te guste sin que sirva para nada.', 'Make room today for something you enjoy that serves no purpose.']),
  proverb('proverbs-flocks', '27:23', ['Considera atentamente el aspecto de tus ovejas; pon tu corazón á tus rebaños …', 'Be thou diligent to know the state of thy flocks, and look well to thy herds.'],
    ['Cinco minutos para mirar tus cuentas, solo para saber cómo están.', 'Five minutes to look at your accounts, just to know how they are.']),
  proverb('proverbs-field', '24:27', ['Apresta tu obra de afuera, y disponla en tu heredad; y después edificarás tu casa.', 'Prepare thy work without, and make it fit for thyself in the field; and afterwards build thine house.'],
    ['¿Qué va primero, para que lo demás se apoye en ello?', 'What comes first, so that the rest can rest on it?']),
  ecclesiastes('ecclesiastes-season', '3:1', ['Para todas las cosas hay sazón, y todo lo que se quiere debajo del cielo, tiene su tiempo …', 'To every thing there is a season, and a time to every purpose under the heaven …']),
  ecclesiastes('ecclesiastes-handful', '4:6', ['Mas vale el un puño lleno con descanso, que ambos puños llenos con trabajo y aflicción de espíritu.', 'Better is an handful with quietness, than both the hands full with travail and vexation of spirit.'],
    ['¿Qué puedes soltar esta semana para hacer bien lo demás?', 'What can you let go of this week to do the rest well?']),
  ecclesiastes('ecclesiastes-bread', '9:7', ['Anda, y come tu pan con gozo …', 'Go thy way, eat thy bread with joy …'],
    ['Que tu próxima comida sea sentado y sin pantalla.', 'Have your next meal sitting down, without a screen.']),
  ecclesiastes('ecclesiastes-might', '9:10', ['Todo lo que te viniere á la mano para hacer, hazlo según tus fuerzas …', 'Whatsoever thy hand findeth to do, do it with thy might …'],
    ['Según tus fuerzas de hoy, no las de tu mejor día.', 'With today’s strength, not that of your best day.']),
  proverb('proverbs-iron', '27:17', ['Hierro con hierro se aguza; y el hombre aguza el rostro de su amigo.', 'Iron sharpeneth iron; so a man sharpeneth the countenance of his friend.'],
    ['¿Con quién mejoras? Escríbele hoy.', 'Who makes you better? Write to them today.']),
  proverb('proverbs-soft-answer', '15:1', ['La blanda respuesta quita la ira: mas la palabra áspera hace subir el furor.', 'A soft answer turneth away wrath: but grievous words stir up anger.']),
  proverb('proverbs-honeycomb', '16:24', ['Panal de miel son los dichos suaves: suavidad al alma y medicina á los huesos.', 'Pleasant words are as an honeycomb, sweet to the soul, and health to the bones.'],
    ['Dile a alguien algo bueno que pienses de él.', 'Tell someone something good you think about them.']),
  proverb('proverbs-good-word', '12:25', ['El cuidado congojoso en el corazón del hombre, lo abate; mas la buena palabra lo alegra.', 'Heaviness in the heart of man maketh it stoop: but a good word maketh it glad.']),
  proverb('proverbs-counsel', '19:20', ['Escucha el consejo, y recibe la corrección, para que seas sabio en tu vejez.', 'Hear counsel, and receive instruction, that thou mayest be wise in thy latter end.'],
    ['Pide hoy una opinión y escúchala entera.', 'Ask for one opinion today, and hear it out.']),
  ecclesiastes('ecclesiastes-two', '4:9', ['Mejores son dos que uno; porque tienen mejor paga de su trabajo.', 'Two are better than one; because they have a good reward for their labour.'],
    ['¿Qué puedes hacer hoy acompañado?', 'What can you do in company today?']),
  ecclesiastes('ecclesiastes-wind', '11:4', ['El que al viento mira, no sembrará; y el que mira á las nubes, no segará.', 'He that observeth the wind shall not sow; and he that regardeth the clouds shall not reap.'],
    ['Empieza con lo que hay, durante diez minutos.', 'Start with what you have, for ten minutes.']),
  ecclesiastes('ecclesiastes-seed', '11:6', ['Por la mañana siembra tu simiente, y á la tarde no dejes reposar tu mano …', 'In the morning sow thy seed, and in the evening withhold not thine hand …']),
  verse('psalms-morning-joy', 'ps', '30:5', ['… por la tarde durará el lloro, y á la mañana vendrá la alegría.', '… weeping may endure for a night, but joy cometh in the morning.']),
  verse('psalms-days', 'ps', '90:12', ['Enséñanos de tal modo á contar nuestros días, que traigamos al corazón sabiduría.', 'So teach us to number our days, that we may apply our hearts unto wisdom.'],
    ['¿Qué hizo que el día de hoy contara?', 'What made today count?']),
  verse('psalms-this-day', 'ps', '118:24', ['Este es el día que hizo Jehová: nos gozaremos y alegraremos en él.', 'This is the day which the Lord hath made; we will rejoice and be glad in it.']),
  verse('psalms-tears', 'ps', '126:5', ['Los que sembraron con lágrimas, con regocijo segarán.', 'They that sow in tears shall reap in joy.']),
  verse('isaiah-eagles', 'isa', '40:31', ['Mas los que esperan á Jehová tendrán nuevas fuerzas; levantarán las alas como águilas; correrán, y no se cansarán; caminarán, y no se fatigarán.', 'But they that wait upon the Lord shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.']),
  verse('joshua-courage', 'josh', '1:9', ['Mira que te mando que te esfuerces y seas valiente: no temas ni desmayes …', '… Be strong and of a good courage; be not afraid, neither be thou dismayed …']),
  verse('matthew-morrow', 'matt', '6:34', ['… el día de mañana traerá su fatiga: basta al día su afán.', '… the morrow shall take thought for the things of itself. Sufficient unto the day is the evil thereof.'],
    ['Deja escrito lo de mañana y vuelve a lo de hoy.', 'Write tomorrow’s things down and come back to today’s.']),
  verse('matthew-rest', 'matt', '11:28', ['Venid á mí todos los que estáis trabajados y cargados, que yo os haré descansar.', 'Come unto me, all ye that labour and are heavy laden, and I will give you rest.']),
  verse('luke-tower', 'luke', '14:28', ['Porque ¿cuál de vosotros, queriendo edificar una torre, no cuenta primero sentado los gastos, si tiene lo que necesita para acabarla?', 'For which of you, intending to build a tower, sitteth not down first, and counteth the cost, whether he have sufficient to finish it?'],
    ['Antes de empezar algo grande, calcula qué pide cada semana.', 'Before starting something big, work out what it asks each week.']),
  verse('luke-least', 'luke', '16:10', ['El que es fiel en lo muy poco, también en lo más es fiel …', 'He that is faithful in that which is least is faithful also in much …'],
    ['¿Qué es hoy «lo muy poco»?', 'What is “that which is least” today?']),
  verse('romans-good', 'rom', '12:21', ['No seas vencido de lo malo; mas vence con el bien el mal.', 'Be not overcome of evil, but overcome evil with good.']),
  verse('galatians-weary', 'gal', '6:9', ['No nos cansemos, pues, de hacer bien; que á su tiempo segaremos, si no hubiéremos desmayado.', 'And let us not be weary in well doing: for in due season we shall reap, if we faint not.']),
  verse('philippians-ahead', 'phil', '3:13', ['… olvidando ciertamente lo que queda atrás, y extendiéndome á lo que está delante …', '… forgetting those things which are behind, and reaching forth unto those things which are before …'],
    ['Nombra lo que dejas atrás y lo que tienes delante, en una línea.', 'Name what you leave behind and what lies ahead, in one line.']),
  verse('philippians-strength', 'phil', '4:13', ['Todo lo puedo en Cristo que me fortalece.', 'I can do all things through Christ which strengtheneth me.']),
  verse('thessalonians-examine', 'thess', '5:21', ['Examinadlo todo; retened lo bueno.', 'Prove all things; hold fast that which is good.'],
    ['De tu semana, ¿qué vale la pena conservar?', 'Of your week, what is worth keeping?']),
  verse('timothy-spirit', 'tim', '1:7', ['Porque no nos ha dado Dios el espíritu de temor, sino el de fortaleza, y de amor, y de templanza.', 'For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.']),
  verse('james-swift', 'jas', '1:19', ['… todo hombre sea pronto para oir, tardío para hablar, tardío para airarse …', '… let every man be swift to hear, slow to speak, slow to wrath …'],
    ['En la próxima conversación, pregunta antes de responder.', 'In your next conversation, ask before you answer.']),
  tao('tao-step', 64, ['… el viaje de mil li comenzó con un solo paso.', '… the journey of a thousand li commenced with a single step.'],
    ['¿Cuál es el paso que cabe en los próximos cinco minutos?', 'Which step fits in the next five minutes?']),
  tao('tao-still', 15, ['¿Quién puede aclarar el agua turbia? Dejadla quieta, y poco a poco se aclarará.', 'Who can (make) the muddy water (clear)? Let it be still, and it will gradually become clear.'],
    ['Deja reposar una decisión que no sea urgente.', 'Let one decision that is not urgent settle.']),
  tao('tao-easy', 63, ['… se anticipa a las cosas difíciles mientras son fáciles, y hace las que llegarían a ser grandes mientras son pequeñas.', '… anticipates things that are difficult while they are easy, and does things that would become great while they are small.'],
    ['¿Qué está aún a tiempo de ser fácil?', 'What can still be easy if you do it now?']),
  tao('tao-self', 33, ['El que conoce a otros hombres es perspicaz; el que se conoce a sí mismo es inteligente.', 'He who knows other men is discerning; he who knows himself is intelligent.'],
    ['¿A qué hora del día rindes mejor? Pon ahí lo importante.', 'At what time of day do you work best? Put what matters there.']),
  confucius('confucius-basket', 'IX, 18', ['Aunque solo se eche un cesto cada vez, avanzar con él es mi propio avance.', 'Though but one basketful is thrown at a time, the advancing with it is my own going forward.'],
    ['Echa hoy tu cesto, del tamaño que sea.', 'Throw in your basketful today, whatever its size.']),
  confucius('confucius-thought', 'II, 15', ['Aprender sin pensar es trabajo perdido; pensar sin aprender es peligroso.', 'Learning without thought is labour lost; thought without learning is perilous.'],
    ['Resume en una línea lo último que leíste.', 'Sum up in one line the last thing you read.']),
  dhamma('dhammapada-rock', 81, ['Como una roca sólida no es sacudida por el viento, los sabios no vacilan entre la censura y el elogio.', 'As a solid rock is not shaken by the wind, wise people falter not amidst blame and praise.']),
  dhamma('dhammapada-gifts', 204, ['La salud es el mayor de los regalos; el contento, la mejor riqueza …', 'Health is the greatest of gifts, contentedness the best riches …'],
    ['Agradece algo que ya tienes y sueles pasar por alto.', 'Be thankful for something you already have and usually overlook.']),

  // ---------- Literatura y pensamiento moderno ----------
  nietzsche('nietzsche-wherefore', 52263, ['El ocaso de los ídolos, «Máximas», 12', 'The Twilight of the Idols, “Maxims and Missiles”, 12'], 'A. M. Ludovici', ['Si un hombre conoce el porqué de su existencia, el modo de llevarla puede cuidarse solo.', 'If a man knows the wherefore of his existence, then the manner of it can take care of itself.'],
    ['Escribe el porqué de tu hábito más importante, en una línea.', 'Write down why your most important habit matters, in one line.']),
  nietzsche('nietzsche-walking', 52263, ['El ocaso de los ídolos, «Máximas», 34', 'The Twilight of the Idols, “Maxims and Missiles”, 34'], 'A. M. Ludovici', ['Solo tienen valor los pensamientos que vienen al caminar.', 'Only those thoughts that come by walking have any value.'],
    ['Diez minutos a pie, sin auriculares.', 'Ten minutes on foot, no headphones.']),
  nietzsche('nietzsche-oneself', 1998, ['Así habló Zaratustra, III, «Del espíritu de la pesadez»', 'Thus Spake Zarathustra, III, “The Spirit of Gravity”'], 'Thomas Common', ['Hay que aprender a amarse a uno mismo …', 'One must learn to love oneself …']),
  idea('nietzsche-obedience', 'modern', 'Friedrich Nietzsche', ['Más allá del bien y del mal, 188', 'Beyond Good and Evil, 188'], ['Lo que hace que la vida valga la pena suele salir de obedecer durante mucho tiempo a una misma dirección.', 'What makes life worth living tends to come from obeying one same direction for a long time.'],
    ['¿Qué dirección sostienes desde hace más de un mes?', 'Which direction have you held for more than a month?']),
  dostoevsky('dostoevsky-lie', 28054, ['Los hermanos Karamázov, II, 2 (habla el stárets Zosima)', 'The Brothers Karamazov, II, 2 (Father Zossima speaking)'], ['Sobre todo, no te mientas a ti mismo.', 'Above all, don’t lie to yourself.'],
    ['¿Qué excusa repites que ya no te crees?', 'Which excuse do you keep repeating that you no longer believe?']),
  dostoevsky('dostoevsky-new-step', 2554, ['Crimen y castigo, I, 1 (piensa Raskólnikov)', 'Crime and Punishment, I, 1 (Raskolnikov thinking)'], ['Dar un paso nuevo, pronunciar una palabra nueva es lo que más temen …', 'Taking a new step, uttering a new word is what they fear most …'],
    ['Da hoy un paso nuevo tan pequeño que casi no dé miedo.', 'Take one new step today, small enough that it hardly scares you.']),
  dostoevsky('dostoevsky-active-love', 28054, ['Los hermanos Karamázov, II, 4 (habla el stárets Zosima)', 'The Brothers Karamazov, II, 4 (Father Zossima speaking)'], ['… el amor en acción es algo duro y terrible comparado con el amor en sueños.', '… love in action is a harsh and dreadful thing compared with love in dreams.'],
    ['Un gesto concreto para alguien, hoy. No la intención: el gesto.', 'One concrete gesture for someone, today. Not the intention: the gesture.']),
  dostoevsky('dostoevsky-used-to', 2554, ['Crimen y castigo, I, 2 (piensa Raskólnikov)', 'Crime and Punishment, I, 2 (Raskolnikov thinking)'], ['… El hombre se acostumbra a todo …', '… Man grows used to everything …'],
    ['¿A qué te acostumbraste que en realidad quieres cambiar?', 'What have you got used to that you actually want to change?']),
  tolstoy('tolstoy-patience', 2600, ['Guerra y paz, libro X, 16 (habla Kutúzov)', 'War and Peace, Book Ten, 16 (Kutuzov speaking)'], ['… no hay nada más fuerte que esos dos: la paciencia y el tiempo; ellos lo harán todo.', '… there is nothing stronger than those two: patience and time, they will do it all.']),
  tolstoy('tolstoy-now', 6157, ['«Tres preguntas»', '“Three Questions”'], ['… solo hay un tiempo que es importante: ¡ahora!', '… there is only one time that is important—Now!'],
    ['Deja el móvil fuera de alcance durante la próxima conversación.', 'Keep your phone out of reach during your next conversation.']),
  idea('camus-autopilot', 'modern', 'Albert Camus', ['El mito de Sísifo, «Los muros absurdos»', 'The Myth of Sisyphus, “Absurd Walls”'], ['La rutina se sigue sin pensar hasta que un día surge un «por qué». Ese cansancio puede ser el principio de la conciencia.', 'We follow the routine without thinking until one day a “why” appears. That weariness can be the beginning of awareness.'],
    ['Elige un gesto automático de esta mañana y hazlo mañana a propósito.', 'Pick one automatic gesture from this morning and do it on purpose tomorrow.']),
  idea('camus-effort', 'modern', 'Albert Camus', ['El mito de Sísifo, capítulo final', 'The Myth of Sisyphus, closing chapter'], ['El esfuerzo por subir puede bastar para llenar una vida, aunque la piedra vuelva a caer.', 'The effort of the climb can be enough to fill a life, even if the stone rolls down again.'],
    ['Ayer no salió. ¿Qué parte del esfuerzo valió la pena?', 'It didn’t work out yesterday. Which part of the effort was worth it?']),
  idea('frankl-attitude', 'modern', 'Viktor Frankl', ['El hombre en busca de sentido, primera parte', 'Man’s Search for Meaning, part one'], ['Aunque te lo quiten casi todo, queda una libertad: elegir con qué actitud te enfrentas a lo que te toca.', 'Even when almost everything is taken from you, one freedom remains: choosing the attitude you bring to what you face.']),
  idea('frankl-question', 'modern', 'Viktor Frankl', ['El hombre en busca de sentido, primera parte', 'Man’s Search for Meaning, part one'], ['Más que preguntar qué esperas de la vida, prueba a preguntarte qué espera la vida de ti hoy, y responde con actos.', 'Rather than asking what you expect from life, try asking what life expects from you today, and answer with actions.'],
    ['¿Quién o qué te necesita hoy?', 'Who or what needs you today?']),
  thoreau('thoreau-detail', ['«Dónde viví y para qué»', '“Where I Lived, and What I Lived For”'], ['Nuestra vida se desmenuza en detalles.', 'Our life is frittered away by detail.'],
    ['Tacha de hoy una cosa que no importaría si no se hiciera.', 'Cross off one thing today that would not matter if left undone.']),
  thoreau('thoreau-elevate', ['«Dónde viví y para qué»', '“Where I Lived, and What I Lived For”'], ['No conozco un hecho más alentador que la indudable capacidad del hombre de elevar su vida mediante un esfuerzo consciente.', 'I know of no more encouraging fact than the unquestionable ability of man to elevate his life by a conscious endeavor.']),
  thoreau('thoreau-cost', ['«Economía»', '“Economy”'], ['… el costo de una cosa es la cantidad de lo que llamaré vida que hay que dar a cambio de ella, de inmediato o a la larga.', '… the cost of a thing is the amount of what I will call life which is required to be exchanged for it, immediately or in the long run.'],
    ['Elige un gasto que sí valió la vida que costó.', 'Pick one expense that was worth the life it cost.']),
  thoreau('thoreau-dawn', ['«Conclusión»', '“Conclusion”'], ['Solo amanece el día para el que estamos despiertos.', 'Only that day dawns to which we are awake.'],
    ['Mira por la ventana un minuto antes de mirar el celular.', 'Look out of the window for a minute before you look at your phone.']),
  quote('emerson-enthusiasm', 'modern', gutenberg(16643), ['Ralph Waldo Emerson', 'Ralph Waldo Emerson'], [`Ensayos, «Círculos»; ${ownEn}`, 'Essays, “Circles”; original English text'],
    ['Nunca se logró nada grande sin entusiasmo.', 'Nothing great was ever achieved without enthusiasm.'],
    ['¿Qué parte de lo de hoy te apetece? Empieza por ahí.', 'Which part of today do you look forward to? Start there.']),
  james('james-effort', ['Mantén viva en ti la facultad del esfuerzo con un poco de ejercicio gratuito cada día.', 'Keep the faculty of effort alive in you by a little gratuitous exercise every day.'],
    ['Haz algo pequeño solo porque cuesta un poco.', 'Do something small just because it takes a little effort.']),
  james('james-automatic', ['Cuantos más detalles de nuestra vida diaria podamos entregar a la custodia sin esfuerzo del automatismo, más quedarán libres nuestras facultades superiores para su propio trabajo.', 'The more of the details of our daily life we can hand over to the effortless custody of automatism, the more our higher powers of mind will be set free for their own proper work.'],
    ['¿Qué decisión diaria puedes dejar resuelta de una vez?', 'Which daily decision can you settle once and for all?']),
  cervantes('cervantes-diligence', ['II, 43 (habla don Quijote)', 'II, 43 (Don Quixote speaking)'], ['… la diligencia es madre de la buena ventura …', '… diligence is the mother of good fortune …'],
    ['Adelanta hoy cinco minutos de algo que toca mañana.', 'Get five minutes ahead today on something due tomorrow.']),
  cervantes('cervantes-door', ['I, 21 (don Quijote cita un refrán)', 'I, 21 (Don Quixote quoting a proverb)'], ['Donde una puerta se cierra, otra se abre.', 'Where one door shuts, another opens.']),
  cervantes('cervantes-self', ['II, 42 (habla don Quijote)', 'II, 42 (Don Quixote speaking)'], ['… has de poner los ojos en quien eres, procurando conocerte a ti mismo, que es el más difícil conocimiento que puede imaginarse.', '… thou must keep in view what thou art, striving to know thyself, the most difficult thing to know that the mind can imagine.']),
  gracian('gracian-first-step', 155, '151-175', ['El primer paso del apasionarse es advertir que se apasiona …', 'The first step in growing heated is to notice that you are growing heated …'],
    ['Ponle nombre a lo que sientes. Solo eso.', 'Put a name to what you feel. Just that.']),
  gracian('gracian-time', 247, '226-250', ['Más vale el buen ocio que el negocio. No tenemos cosa nuestra sino el tiempo.', 'Good leisure is worth more than business. We have nothing that is ours but time.'],
    ['Reserva un rato de hoy que no sirva para nada.', 'Set aside a while today that serves no purpose.']),
  gracian('gracian-practical', 232, '226-250', ['¿De qué sirve el saber, si no es práctico? Y el saber vivir es hoy el verdadero saber.', 'What use is knowledge if it is not practical? And knowing how to live is today the true knowledge.'],
    ['Aplica hoy una sola cosa de lo último que aprendiste.', 'Apply just one thing today from the last thing you learned.']),
  gracian('gracian-wait', 55, '51-75', ['Nunca apresurarse ni apasionarse. Sea uno primero señor de sí, y lo será después de los otros.', 'Never hurry, never grow heated. Be first master of yourself, and you will then be master of others.']),
  montaigne('montaigne-fear', ['III, 13', 'III, 13'], ['Quien teme que sufrirá, ya sufre lo que teme.', 'He who fears he shall suffer, already suffers what he fears.'],
    ['¿Qué parte de lo que temes está pasando ahora mismo?', 'Which part of what you fear is happening right now?']),
  montaigne('montaigne-own', ['I, 38, «De la soledad»', 'I, 38, “Of Solitude”'], ['La cosa más grande del mundo es que un hombre sepa que se pertenece.', 'The greatest thing in the world is for a man to know that he is his own.']),
  pascal('pascal-present', 172, ['El presente nunca es nuestro fin. El pasado y el presente son nuestros medios; solo el futuro es nuestro fin. Así nunca vivimos, sino que esperamos vivir …', 'The present is never our end. The past and the present are our means; the future alone is our end. So we never live, but we hope to live …'],
    ['Mira a tu alrededor y nombra tres cosas que ya están bien.', 'Look around and name three things that are already fine.']),
  pascal('pascal-room', 139, ['… toda la infelicidad de los hombres nace de un solo hecho: que no pueden quedarse tranquilos en su propia habitación.', '… all the unhappiness of men arises from one single fact, that they cannot stay quietly in their own chamber.'],
    ['Cinco minutos sin pantalla y sin hacer nada.', 'Five minutes with no screen and nothing to do.']),
  bacon('bacon-remedies', ['«De las innovaciones»', '“Of Innovations”'], ['… quien no quiera aplicar remedios nuevos, debe esperar males nuevos; porque el tiempo es el mayor innovador …', '… he that will not apply new remedies, must expect new evils; for time is the greatest innovator …']),
  bacon('bacon-opportunities', ['«De las ceremonias y los respetos»', '“Of Ceremonies, and Respects”'], ['Un hombre sabio creará más oportunidades de las que encuentra.', 'A wise man will make more opportunities, than he finds.'],
    ['¿Qué puerta puedes tocar tú hoy?', 'Which door can you knock on today?']),
  quote('rochefoucauld-reason', 'modern', gutenberg(9105), ['François de La Rochefoucauld', 'François de La Rochefoucauld'], [`Máximas, 42; ${own} J. W. Willis Bund y J. Hain Friswell`, 'Maxims, 42; translated by J. W. Willis Bund and J. Hain Friswell'],
    ['No tenemos fuerza suficiente para seguir toda nuestra razón.', 'We have not enough strength to follow all our reason.'],
    ['Entonces, que el entorno ayude: deja a mano lo que quieres hacer.', 'So let your surroundings help: leave what you want to do within reach.']),
  quote('darwin-hour', 'modern', gutenberg(2087), ['Charles Darwin', 'Charles Darwin'], [`Carta a su hermana Susan, 4 de agosto de 1836; ${ownEn}`, 'Letter to his sister Susan, 4 August 1836; original English text'],
    ['… un hombre que se atreve a malgastar una hora de tiempo no ha descubierto el valor de la vida.', '… a man who dares to waste one hour of time has not discovered the value of life.']),
  washington('washington-obstacles', 'II', ['… el éxito no se mide tanto por la posición que uno ha alcanzado en la vida como por los obstáculos que ha superado al intentar tener éxito.', '… success is to be measured not so much by the position that one has reached in life as by the obstacles which he has overcome while trying to succeed.'],
    ['¿Qué obstáculo superaste este mes que no has reconocido?', 'Which obstacle did you overcome this month without giving yourself credit?']),
  washington('washington-happiest', 'XIV', ['… las personas más felices son las que hacen más por los demás …', '… the happiest people are those who do the most for others …'],
    ['Un favor pequeño, hoy, sin que te lo pidan.', 'One small favour today, without being asked.']),
  franklin('franklin-felicity', ['', ''], ['La felicidad humana se produce no tanto por grandes golpes de buena fortuna, que rara vez ocurren, como por pequeñas ventajas que se dan cada día.', 'Human felicity is produced not so much by great pieces of good fortune that seldom happen, as by little advantages that occur every day.'],
    ['¿Qué pequeña ventaja tuvo el día de hoy?', 'What little advantage did today bring?']),
  franklin('franklin-resolve', [', «Resolución»', ', “Resolution”'], ['Resuélvete a hacer lo que debes; haz sin falta lo que resuelvas.', 'Resolve to perform what you ought; perform without fail what you resolve.'],
    ['Resuelve una sola cosa para hoy, y que quepa en el día.', 'Resolve just one thing for today, and let it fit in the day.']),
  goethe('goethe-apply', 324, ['No basta con saber, también hay que aplicar; no basta con querer, también hay que hacer.', 'It is not enough to know, we must also apply; it is not enough to will, we must also do.']),
  goethe('goethe-day', 3, ['Pero ¿cuál es tu deber? Lo que pide el día.', 'But what is your duty? The claims of the day.'],
    ['¿Qué pide hoy, y nada más que hoy?', 'What does today ask for, and nothing beyond today?']),
  leonardo('leonardo-iron', 1177, ['Igual que el hierro se oxida si no se usa, y el agua se pudre o, con el frío, se vuelve hielo, así nuestro intelecto se estropea si no se mantiene en uso.', 'Just as iron rusts unless it is used, and water putrifies or, in cold, turns to ice, so our intellect spoils unless it is kept in use.'],
    ['Lee dos páginas de algo que no domines.', 'Read two pages of something you have not mastered.']),
  leonardo('leonardo-day', 1173, ['Como un día bien empleado procura un sueño feliz, así una vida bien empleada procura una muerte feliz.', 'As a day well spent procures a happy sleep, so a life well employed procures a happy death.']),
  eliot('eliot-easier', ['72 (habla Dorothea)', '72 (Dorothea speaking)'], ['¿Para qué vivimos, si no es para hacernos la vida menos difícil unos a otros?', 'What do we live for, if it is not to make life less difficult to each other?'],
    ['¿A quién puedes facilitarle algo hoy?', 'For whom can you make something easier today?']),
  eliot('eliot-unhistoric', ['final', 'Finale'], ['… el bien creciente del mundo depende en parte de actos que no son históricos …', '… the growing good of the world is partly dependent on unhistoric acts …'],
    ['Nadie verá lo pequeño que hagas hoy. También cuenta.', 'No one will see the small thing you do today. It counts too.']),
  quote('alcott-storms', 'modern', gutenberg(514), ['Louisa May Alcott', 'Louisa May Alcott'], [`Mujercitas, 44 (habla Amy); ${ownEn}`, 'Little Women, 44 (Amy speaking); original English text'],
    ['… no me asustan las tormentas, porque estoy aprendiendo a gobernar mi barco.', '… I’m not afraid of storms, for I’m learning how to sail my ship.']),

  // ---------- Psicología cognitiva, hábitos y neuroplasticidad ----------
  principle('mind-comfort', 'both', ['Preferencia por el menor esfuerzo: Kool y otros, 2010', 'Preference for less effort: Kool et al., 2010'],
    ['Entre dos opciones parecidas, solemos inclinarnos por la que pide menos esfuerzo mental. Buscar comodidad no es un defecto de carácter: es la tendencia de partida.', 'Between two similar options, we tend to lean towards the one that takes less mental effort. Seeking comfort is not a character flaw: it is the starting tendency.'],
    ['No luches contra la pereza: deja lista la primera parte de la tarea.', 'Don’t fight laziness: leave the first part of the task ready.']),
  principle('mind-dopamine', 'brain', ['Distinción entre «querer» y «gustar»: Berridge y Robinson, 1998', 'The “wanting” versus “liking” distinction: Berridge & Robinson, 1998'],
    ['La dopamina tiene más que ver con las ganas y con aprender qué buscar que con el placer en sí. Por eso puedes desear mucho algo que luego apenas disfrutas.', 'Dopamine has more to do with wanting and with learning what to seek than with pleasure itself. That is why you can crave something you then barely enjoy.'],
    ['Después del próximo antojo, puntúa de 0 a 10 cuánto lo disfrutaste de verdad.', 'After your next craving, rate from 0 to 10 how much you really enjoyed it.']),
  principle('mind-phone', 'habit', ['Hábitos activados por señales: Wood y Rünger, 2016', 'Cue-driven habits: Wood & Rünger, 2016'],
    ['Si muchas veces respondes al estrés o al aburrimiento sacando el celular, esa sensación acaba siendo la señal: la mano se mueve antes de decidirlo. El alivio rápido lo refuerza.', 'If you often answer stress or boredom by reaching for your phone, the feeling becomes the cue: your hand moves before you decide. The quick relief reinforces it.'],
    ['La próxima vez, pregúntate qué sentías justo antes de desbloquearlo.', 'Next time, ask yourself what you were feeling just before you unlocked it.']),
  principle('mind-five-seconds', 'habit', ['Técnica popular de autoayuda (la «regla de los 5 segundos»), no un efecto cerebral demostrado', 'A popular self-help technique (the “5-second rule”), not a demonstrated brain effect'],
    ['Cuando la mano vaya sola al celular, cuenta 5-4-3-2-1 y decide. No es magia ni neurociencia probada: es una pausa corta entre la señal y el gesto.', 'When your hand goes to the phone by itself, count 5-4-3-2-1 and decide. It is not magic or proven neuroscience: it is a short pause between the cue and the gesture.'],
    ['Pruébalo una vez hoy: cuenta, suelta el celular y mira a lo lejos.', 'Try it once today: count, put the phone down and look into the distance.']),
  principle('mind-plasticity', 'brain', ['Plasticidad dependiente de la experiencia: Kolb y Whishaw, 1998', 'Experience-dependent plasticity: Kolb & Whishaw, 1998'],
    ['El cerebro cambia con lo que practicas. Repetir una acción pequeña y difícil no la hace fácil de un día para otro, pero con el tiempo suele costar menos.', 'The brain changes with what you practise. Repeating a small, difficult action won’t make it easy overnight, but over time it usually takes less effort.'],
    ['Elige la versión de dos minutos de algo que te cuesta y repítela hoy.', 'Choose the two-minute version of something hard for you and repeat it today.']),
  principle('mind-structure', 'habit', ['Intención frente a conducta: Sheeran y Webb, 2016', 'Intention versus behaviour: Sheeran & Webb, 2016'],
    ['La motivación sube y baja con el día. Una hora fija, un lugar y un primer paso ya decidido no dependen de tener ganas.', 'Motivation rises and falls with the day. A fixed time, a place and a first step already decided do not depend on feeling like it.'],
    ['Pasa un «tengo ganas de…» a «a las… en… empiezo por…».', 'Turn an “I feel like…” into “at… in… I start with…”.']),
  principle('mind-if-then', 'habit', ['Intenciones de implementación: Gollwitzer, 1999', 'Implementation intentions: Gollwitzer, 1999'],
    ['Un plan del tipo «si pasa X, haré Y» suele cumplirse más que un propósito general, porque la decisión ya está tomada cuando llega el momento.', 'A plan like “if X happens, I will do Y” tends to be followed more than a general resolution, because the decision is already made when the moment comes.'],
    ['Escribe uno para hoy: «Si termino de comer, entonces…».', 'Write one for today: “If I finish lunch, then…”.']),
  principle('mind-days', 'habit', ['Lally y otros, 2010: mediana de 66 días, con mucha variación', 'Lally et al., 2010: median of 66 days, with wide variation'],
    ['No hay un número mágico de días para crear un hábito: varía mucho según la persona y la acción. En un estudio, fallar un día suelto no arruinó el proceso.', 'There is no magic number of days to build a habit: it varies a lot with the person and the action. In one study, missing a single day did not ruin the process.'],
    ['Si ayer fallaste, tu único trabajo es la repetición de hoy.', 'If you missed yesterday, your only job is today’s repetition.']),
  principle('mind-friction', 'habit', ['Hábitos y contexto: Wood y Rünger, 2016', 'Habits and context: Wood & Rünger, 2016'],
    ['El entorno decide más de lo que parece: lo que queda a mano se repite y lo que exige un paso de más se hace menos.', 'Your surroundings decide more than you might think: what is within reach gets repeated, and what takes an extra step happens less.'],
    ['Añade un paso a lo que quieres dejar y quita uno a lo que quieres hacer.', 'Add a step to what you want to stop, and remove one from what you want to do.']),
  principle('mind-attention', 'both', ['Costo de alternar tareas: Monsell, 2003', 'Task-switching cost: Monsell, 2003'],
    ['Alternar entre tareas tiene un costo: cada cambio suele hacernos algo más lentos y más propensos al error.', 'Switching between tasks has a cost: each change tends to make us a little slower and more prone to error.'],
    ['Silencia las notificaciones durante la próxima media hora.', 'Mute notifications for the next half hour.']),
  principle('mind-monitor', 'habit', ['Metaanálisis de 138 estudios: Harkin y otros, 2016', 'Meta-analysis of 138 studies: Harkin et al., 2016'],
    ['Mirar de vez en cuando cómo vas ayuda a llegar, y algo más si lo dejas anotado. No hace falta juzgarlo: basta con verlo.', 'Checking now and then how you are doing helps you get there, a little more if you write it down. No need to judge it: seeing it is enough.'],
    ['Anota un dato de hoy, sin comentarlo.', 'Write down one fact about today, without commenting on it.']),
  principle('mind-fresh-start', 'habit', ['Efecto de nuevo comienzo: Dai, Milkman y Riis, 2014', 'Fresh start effect: Dai, Milkman & Riis, 2014'],
    ['Los comienzos de semana, de mes o de año suelen dar un impulso para retomar lo que importa. Puedes usar cualquiera como punto de partida.', 'The start of a week, a month or a year tends to give us a push to take up what matters again. You can use any of them as a starting point.'],
    ['Elige tu próximo comienzo. Hoy también vale.', 'Pick your next beginning. Today counts too.']),
  principle('mind-kindness', 'habit', ['Autocompasión tras un error: Breines y Chen, 2012', 'Self-compassion after a mistake: Breines & Chen, 2012'],
    ['Tratarte con amabilidad después de un tropiezo no es rendirse: en varios experimentos, quienes lo hicieron tuvieron más ganas de mejorar.', 'Being kind to yourself after a slip is not giving up: in several experiments, people who did so were more motivated to improve.'],
    ['Escribe una frase amable sobre lo que no salió.', 'Write one kind sentence about what did not work out.']),
  principle('mind-breath', 'brain', ['Respiración lenta: revisión de Zaccaro y otros, 2018', 'Slow breathing: review by Zaccaro et al., 2018'],
    ['Respirar despacio, a menos de diez respiraciones por minuto, se asocia con más variabilidad del ritmo cardíaco y con sentirse más tranquilo.', 'Breathing slowly, at fewer than ten breaths a minute, is associated with greater heart rate variability and with feeling calmer.'],
    ['Seis respiraciones lentas, sin forzar.', 'Six slow breaths, without forcing them.']),
  principle('mind-bedtime-list', 'habit', ['Escribir antes de dormir: Scullin y otros, 2018 (57 adultos jóvenes)', 'Writing before sleep: Scullin et al., 2018 (57 young adults)'],
    ['Escribir en cinco minutos lo que queda pendiente puede ayudar a dormirse antes: en un estudio pequeño funcionó mejor que anotar lo ya hecho.', 'Spending five minutes writing down what is still pending may help you fall asleep sooner: in one small study it worked better than listing what was done.'],
    ['Anota lo de mañana y déjalo en el papel.', 'Write down tomorrow’s things and leave them on paper.']),
  principle('mind-commit-saving', 'habit', ['«Ahorra más mañana»: Thaler y Benartzi, 2004', '“Save More Tomorrow”: Thaler & Benartzi, 2004'],
    ['Decidir de antemano cuánto apartar evita decidirlo cada vez. En un plan de empresa, quienes comprometieron parte de sus aumentos futuros acabaron ahorrando bastante más.', 'Deciding in advance how much to set aside saves you deciding every time. In one company plan, people who committed part of their future raises ended up saving quite a bit more.'],
    ['Piensa qué día del mes te vendría mejor apartar algo.', 'Think about which day of the month would suit you best to set something aside.']),
  principle('mind-protein', 'food', ['Postura de la ISSN sobre proteína y ejercicio: Jäger y otros, 2017', 'ISSN position stand on protein and exercise: Jäger et al., 2017'],
    ['Para quien hace ejercicio, suele recomendarse repartir la proteína a lo largo del día, en varias comidas, más que concentrarla en una.', 'For people who exercise, spreading protein across the day, over several meals, is usually recommended rather than having it all in one.'],
    ['¿En qué comida te resulta más fácil incluirla?', 'At which meal is it easiest for you to include it?']),
]

// ---------- Etiquetas ----------
// Para qué momento encaja cada entrada: modos (wisdom.js), señales (signals.js) y franjas. Son una decisión editorial de la app,
// no algo que diga la fuente. Ninguna invita a gastar ni a comer menos.

/** @type {Record<string, WisdomTag[]>} */
const TAGS = Object.fromEntries(Object.entries({
  'socrates-examined': 'reflexivo_revision night',
  'aurelius-dye': 'piloto_automatico reflexivo_revision reactivo_tenso morning',
  'aurelius-within': 'piloto_automatico reactivo_tenso reflexivo_revision night',
  'aurelius-be': 'enfocado_operativo streak',
  'aurelius-right': 'reflexivo_revision enfocado_operativo',
  'aurelius-morning': 'enfocado_operativo morning',
  'aurelius-whole-life': 'reactivo_tenso over base restart afternoon',
  'epictetus-opinions': 'reflexivo_revision reactivo_tenso over',
  'epictetus-power': 'reflexivo_revision reactivo_tenso over base',
  'epictetus-habit': 'piloto_automatico enfocado_operativo streak morning',
  'epictetus-wait': 'piloto_automatico reactivo_tenso enfocado_operativo afternoon',
  'epictetus-circumstances': 'enfocado_operativo',
  'seneca-time': 'piloto_automatico enfocado_operativo reflexivo_revision morning',
  'seneca-postponing': 'enfocado_operativo',
  'seneca-craves': 'reflexivo_revision baseDone onplan',
  'seneca-imagination': 'reactivo_tenso reflexivo_revision over night',
  'seneca-harbour': 'piloto_automatico reflexivo_revision enfocado_operativo onplan baseDone morning',
  'seneca-confidence': 'enfocado_operativo',
  'seneca-start': 'enfocado_operativo reflexivo_revision',
  'aurelius-retreat': 'reactivo_tenso night',
  'aurelius-hindrance': 'enfocado_operativo reflexivo_revision over restart afternoon',
  'aurelius-smallest': 'reactivo_tenso streak onplan night',
  'epictetus-suddenly': 'enfocado_operativo base streak proteinLeft',
  'epictetus-flow': 'reactivo_tenso restart night',
  'seneca-friend': 'reactivo_tenso restart proteinMet night',
  'seneca-linger': 'piloto_automatico enfocado_operativo reactivo_tenso',
  'seneca-keep': 'enfocado_operativo streak onplan',
  'seneca-learn': 'piloto_automatico reflexivo_revision restart',
  'seneca-review': 'piloto_automatico reflexivo_revision enfocado_operativo night',
  'seneca-account': 'reflexivo_revision enfocado_operativo onplan night',
  'aristotle-swallow': 'enfocado_operativo streak restart',
  'aristotle-doing': 'piloto_automatico enfocado_operativo base',
  'aristotle-half': 'piloto_automatico enfocado_operativo restart base morning',
  'dhammapada-tamed': 'piloto_automatico reactivo_tenso enfocado_operativo',
  'dhammapada-conquer': 'enfocado_operativo streak',
  'dhammapada-drops': 'enfocado_operativo base streak proteinLeft',
  'dhammapada-hatred': 'reactivo_tenso',
  'dhammapada-vigour': 'enfocado_operativo morning',
  'dhammapada-fashion': 'piloto_automatico enfocado_operativo streak',
  'proverbs-gathers': 'enfocado_operativo base onplan',
  'proverbs-spirit': 'reflexivo_revision enfocado_operativo',
  'proverbs-diligent': 'reflexivo_revision onplan',
  'proverbs-treasure': 'reflexivo_revision baseDone',
  'proverbs-borrower': 'reflexivo_revision',
  'proverbs-walls': 'enfocado_operativo',
  'proverbs-labour': 'enfocado_operativo afternoon',
  'proverbs-ant': 'enfocado_operativo',
  'proverbs-path': 'piloto_automatico reflexivo_revision enfocado_operativo over onplan',
  'proverbs-rises': 'enfocado_operativo reactivo_tenso restart over',
  'proverbs-heart': 'reactivo_tenso proteinMet baseDone',
  'proverbs-flocks': 'reflexivo_revision over onplan baseDone',
  'proverbs-field': 'reflexivo_revision enfocado_operativo base morning',
  'ecclesiastes-season': 'reactivo_tenso reflexivo_revision restart over',
  'ecclesiastes-handful': 'reactivo_tenso enfocado_operativo baseDone onplan',
  'ecclesiastes-bread': 'reactivo_tenso proteinLeft proteinMet afternoon',
  'ecclesiastes-might': 'enfocado_operativo proteinLeft afternoon',
  'tao-step': 'piloto_automatico enfocado_operativo base restart morning',
  'tao-still': 'reactivo_tenso reflexivo_revision over',
  'tao-easy': 'enfocado_operativo base onplan',
  'tao-self': 'piloto_automatico reflexivo_revision',
  'confucius-basket': 'enfocado_operativo streak base',
  'confucius-thought': 'piloto_automatico enfocado_operativo reflexivo_revision',
  'dhammapada-rock': 'reactivo_tenso baseDone streak',
  'dhammapada-gifts': 'reactivo_tenso baseDone proteinMet onplan',
  'nietzsche-wherefore': 'piloto_automatico reflexivo_revision enfocado_operativo streak',
  'nietzsche-walking': 'piloto_automatico reflexivo_revision enfocado_operativo afternoon',
  'nietzsche-oneself': 'reactivo_tenso restart proteinMet',
  'nietzsche-obedience': 'enfocado_operativo streak',
  'dostoevsky-lie': 'reflexivo_revision',
  'dostoevsky-new-step': 'piloto_automatico enfocado_operativo restart',
  'dostoevsky-active-love': 'enfocado_operativo reflexivo_revision',
  'dostoevsky-used-to': 'piloto_automatico reflexivo_revision',
  'tolstoy-patience': 'reactivo_tenso base streak',
  'tolstoy-now': 'piloto_automatico enfocado_operativo reactivo_tenso proteinMet afternoon',
  'camus-autopilot': 'piloto_automatico reflexivo_revision',
  'camus-effort': 'reactivo_tenso enfocado_operativo restart night',
  'frankl-attitude': 'reflexivo_revision reactivo_tenso over',
  'frankl-question': 'piloto_automatico reflexivo_revision morning',
  'thoreau-detail': 'piloto_automatico enfocado_operativo reflexivo_revision afternoon',
  'thoreau-elevate': 'piloto_automatico enfocado_operativo reflexivo_revision restart baseDone',
  'thoreau-cost': 'reflexivo_revision over baseDone',
  'thoreau-dawn': 'piloto_automatico reflexivo_revision enfocado_operativo morning',
  'emerson-enthusiasm': 'enfocado_operativo morning',
  'james-effort': 'piloto_automatico enfocado_operativo streak',
  'james-automatic': 'piloto_automatico enfocado_operativo onplan streak',
  'proverbs-iron': 'enfocado_operativo streak',
  'proverbs-soft-answer': 'reactivo_tenso',
  'proverbs-honeycomb': 'reactivo_tenso piloto_automatico afternoon',
  'proverbs-good-word': 'reactivo_tenso restart',
  'proverbs-counsel': 'reflexivo_revision piloto_automatico',
  'ecclesiastes-two': 'enfocado_operativo base',
  'ecclesiastes-wind': 'enfocado_operativo base',
  'ecclesiastes-seed': 'enfocado_operativo morning streak',
  'psalms-morning-joy': 'reactivo_tenso restart night',
  'psalms-days': 'piloto_automatico reflexivo_revision night',
  'psalms-this-day': 'piloto_automatico reactivo_tenso morning',
  'psalms-tears': 'reactivo_tenso restart base',
  'isaiah-eagles': 'reactivo_tenso enfocado_operativo restart',
  'joshua-courage': 'enfocado_operativo reactivo_tenso restart morning',
  'matthew-morrow': 'reactivo_tenso over night',
  'matthew-rest': 'reactivo_tenso night',
  'luke-tower': 'reflexivo_revision enfocado_operativo onplan',
  'luke-least': 'enfocado_operativo base streak onplan',
  'romans-good': 'reactivo_tenso reflexivo_revision',
  'galatians-weary': 'enfocado_operativo streak base afternoon',
  'philippians-ahead': 'enfocado_operativo reflexivo_revision restart',
  'philippians-strength': 'enfocado_operativo restart',
  'thessalonians-examine': 'reflexivo_revision onplan night',
  'timothy-spirit': 'reactivo_tenso enfocado_operativo',
  'james-swift': 'reflexivo_revision piloto_automatico',
  'cervantes-diligence': 'enfocado_operativo streak morning',
  'cervantes-door': 'reactivo_tenso restart over',
  'cervantes-self': 'reflexivo_revision piloto_automatico night',
  'gracian-first-step': 'reactivo_tenso piloto_automatico',
  'gracian-time': 'piloto_automatico reflexivo_revision baseDone',
  'gracian-practical': 'enfocado_operativo reflexivo_revision',
  'gracian-wait': 'reactivo_tenso reflexivo_revision',
  'montaigne-fear': 'reactivo_tenso reflexivo_revision over night',
  'montaigne-own': 'piloto_automatico reflexivo_revision',
  'pascal-present': 'piloto_automatico reflexivo_revision afternoon',
  'pascal-room': 'piloto_automatico reactivo_tenso night',
  'bacon-remedies': 'reflexivo_revision enfocado_operativo',
  'bacon-opportunities': 'enfocado_operativo onplan morning',
  'rochefoucauld-reason': 'reflexivo_revision reactivo_tenso restart',
  'darwin-hour': 'enfocado_operativo',
  'washington-obstacles': 'reflexivo_revision enfocado_operativo restart streak',
  'washington-happiest': 'reflexivo_revision baseDone',
  'franklin-felicity': 'reflexivo_revision reactivo_tenso onplan night',
  'franklin-resolve': 'enfocado_operativo morning streak',
  'goethe-apply': 'enfocado_operativo base',
  'goethe-day': 'enfocado_operativo reactivo_tenso morning',
  'leonardo-iron': 'piloto_automatico enfocado_operativo',
  'leonardo-day': 'reflexivo_revision streak night',
  'eliot-easier': 'reflexivo_revision reactivo_tenso baseDone',
  'eliot-unhistoric': 'reflexivo_revision base streak',
  'alcott-storms': 'reactivo_tenso restart over',
  'mind-comfort': 'reactivo_tenso restart proteinLeft',
  'mind-dopamine': 'reflexivo_revision',
  'mind-phone': 'piloto_automatico reflexivo_revision enfocado_operativo',
  'mind-five-seconds': 'piloto_automatico enfocado_operativo',
  'mind-plasticity': 'piloto_automatico enfocado_operativo streak',
  'mind-structure': 'enfocado_operativo base over',
  'mind-if-then': 'piloto_automatico enfocado_operativo proteinLeft',
  'mind-days': 'reactivo_tenso restart streak',
  'mind-friction': 'piloto_automatico reflexivo_revision enfocado_operativo over',
  'mind-attention': 'piloto_automatico enfocado_operativo',
  'mind-monitor': 'piloto_automatico reflexivo_revision enfocado_operativo over streak onplan',
  'mind-fresh-start': 'piloto_automatico reflexivo_revision enfocado_operativo restart',
  'mind-kindness': 'reactivo_tenso restart over',
  'mind-breath': 'reactivo_tenso night',
  'mind-bedtime-list': 'reactivo_tenso reflexivo_revision night',
  'mind-commit-saving': 'enfocado_operativo base onplan',
  'mind-protein': 'enfocado_operativo proteinLeft proteinMet',
}).map(([id, tags]) => [id, tags.split(' ')]))

// Temas de los detonantes (tags en src/awareness/triggers.js): con uno elegido, salen antes estas.
/** @type {Record<import('../awareness/triggers.js').Theme, string[]>} */
export const THEMES = {
  pausa: ['epictetus-wait', 'tao-still', 'mind-breath', 'aurelius-retreat', 'seneca-linger', 'seneca-keep', 'ecclesiastes-season', 'ecclesiastes-handful', 'tolstoy-patience', 'pascal-room'],
  respuesta: ['epictetus-opinions', 'epictetus-power', 'epictetus-flow', 'frankl-attitude', 'aurelius-hindrance', 'dhammapada-tamed', 'dhammapada-rock', 'mind-breath', 'proverbs-soft-answer', 'gracian-first-step', 'romans-good'],
  paso: ['tao-step', 'tao-easy', 'aurelius-whole-life', 'aristotle-half', 'confucius-basket', 'seneca-imagination', 'dhammapada-drops', 'mind-if-then', 'mind-comfort', 'camus-effort', 'montaigne-fear', 'alcott-storms', 'matthew-morrow', 'joshua-courage', 'timothy-spirit', 'goethe-day'],
  humildad: ['seneca-learn', 'seneca-friend', 'seneca-review', 'confucius-thought', 'tao-self', 'aristotle-doing', 'frankl-question', 'mind-kindness', 'nietzsche-oneself', 'proverbs-counsel', 'james-swift', 'cervantes-self'],
  criterio: ['epictetus-power', 'seneca-harbour', 'seneca-account', 'nietzsche-wherefore', 'confucius-thought', 'proverbs-path', 'thoreau-cost', 'aurelius-right', 'mind-monitor', 'thessalonians-examine', 'gracian-practical'],
}

// Señales, modos y detonantes con los que una entrada sonaría a reproche: entonces no sale.
/** @type {Record<string, string[]>} */
const AVOID = {
  'seneca-craves': ['over', 'proteinLeft', 'proteinMet', 'deseo_impulso'], 'proverbs-treasure': ['over', 'base', 'deseo_impulso'], 'proverbs-diligent': ['over', 'base', 'deseo_impulso'],
  'proverbs-borrower': ['over', 'base', 'deseo_impulso', 'miedo_evasion'], 'proverbs-walls': ['over', 'restart', 'reactivo_tenso', 'deseo_impulso', 'ira_friccion'],
  'proverbs-ant': ['restart', 'piloto_automatico', 'miedo_evasion'], 'dostoevsky-lie': ['over', 'restart', 'deseo_impulso', 'miedo_evasion', 'orgullo_rigidez'],
  'seneca-postponing': ['restart', 'piloto_automatico', 'miedo_evasion'], 'epictetus-circumstances': ['over', 'restart', 'reactivo_tenso', 'miedo_evasion'], 'seneca-confidence': ['restart', 'miedo_evasion'],
  'mind-dopamine': ['proteinLeft', 'proteinMet', 'deseo_impulso'], 'seneca-start': ['proteinLeft', 'proteinMet', 'reactivo_tenso', 'deseo_impulso', 'ira_friccion'],
  'proverbs-spirit': ['reactivo_tenso', 'ira_friccion'], 'dhammapada-conquer': ['deseo_impulso', 'ira_friccion'], 'dhammapada-hatred': ['ira_friccion'], 'socrates-examined': ['piloto_automatico'],
  'darwin-hour': ['restart', 'piloto_automatico', 'reactivo_tenso', 'miedo_evasion'], 'goethe-apply': ['restart', 'miedo_evasion'], 'ecclesiastes-wind': ['restart', 'miedo_evasion'], 'franklin-resolve': ['restart', 'miedo_evasion'], 'cervantes-diligence': ['restart', 'miedo_evasion'],
  'luke-tower': ['over', 'base', 'deseo_impulso'], 'james-swift': ['reactivo_tenso', 'ira_friccion'], 'gracian-wait': ['ira_friccion'], 'pascal-room': ['miedo_evasion'], 'bacon-remedies': ['over', 'restart'], 'galatians-weary': ['restart'],
}
// Solo con meta de proteína: así no aparece en modo solo registro ni con menores.
/** @type {Record<string, WisdomTag[]>} */
const NEEDS = { 'mind-protein': ['proteinLeft', 'proteinMet'] }

/** @type {WisdomEntry[]} */
export const WISDOM = ENTRIES.map((w) => ({ ...w, tags: TAGS[w.id] || [], themes: Object.keys(THEMES).filter((t) => THEMES[t].includes(w.id)), avoid: AVOID[w.id] || [], ...(NEEDS[w.id] ? { needs: NEEDS[w.id] } : {}) }))
