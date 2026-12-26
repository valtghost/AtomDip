// Banco de la tarjeta diaria de «Hoy»: datos puros, sin lógica (la selección está en wisdom.js). Para ampliarlo, añade una entrada a su grupo.
//
// Lleva su propia versión en cada idioma: una cita no se traduce de vuelta como si fuera textual, así que no pasa por tr().
//
// INTEGRIDAD (tests/wisdom.test.js comprueba lo que se puede comprobar sin red)
//   quote      cita textual. Se pinta entre comillas. Exige obra, pasaje y dónde se comprobó (url). El inglés es el texto exacto de una
//              traducción de dominio público. El español es la Reina-Valera de 1909 o una traducción propia de esa versión inglesa, y lo dice.
//   idea       la idea de un autor con palabras de la app: sin comillas y con «(paráfrasis)» junto al nombre. Es lo único que vale para
//              autores con derechos vigentes (Camus, Frankl) o cuando no se pudo comprobar el texto.
//   principle  explicación educativa de la app: sin comillas y sin autor; la fuente es una etiqueta general.
// Si no puedes comprobar una cita en su obra, no la pongas como quote.
//
/**
 * @typedef {'classic' | 'tradition' | 'modern' | 'mind'} WisdomCategory
 * @typedef {'quote' | 'idea' | 'principle'} WisdomKind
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
 * @property {WisdomText} es
 * @property {WisdomText} en
 */

export const WISDOM_CATEGORIES = ['classic', 'tradition', 'modern', 'mind']
export const WISDOM_KINDS = ['quote', 'idea', 'principle']

const gutenberg = (n) => `https://www.gutenberg.org/ebooks/${n}`
const letter = (n) => `https://en.wikisource.org/wiki/Moral_letters_to_Lucilius/Letter_${n}`
const own = 'traducción propia de la versión inglesa de'

/** @type {(id: string, cat: WisdomCategory, url: string, by: [string, string], ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const quote = (id, cat, url, by, ref, text, act) => ({ id, cat, kind: 'quote', url, es: { text: text[0], by: by[0], ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: by[1], ref: ref[1], ...(act ? { act: act[1] } : {}) } })
/** @type {(id: string, cat: WisdomCategory, by: string, ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const idea = (id, cat, by, ref, text, act) => ({ id, cat, kind: 'idea', es: { text: text[0], by: `${by} (paráfrasis)`, ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: `${by} (paraphrase)`, ref: ref[1], ...(act ? { act: act[1] } : {}) } })
const LABELS = { brain: ['Principio de neurociencia', 'Neuroscience principle'], habit: ['Psicología del hábito', 'Habit psychology'], both: ['Neurociencia / Hábitos', 'Neuroscience / Habits'] }
/** @type {(id: string, label: 'brain' | 'habit' | 'both', ref: [string, string], text: [string, string], act?: [string, string]) => WisdomEntry} */
const principle = (id, label, ref, text, act) => ({ id, cat: 'mind', kind: 'principle', es: { text: text[0], by: LABELS[label][0], ref: ref[0], ...(act ? { act: act[0] } : {}) }, en: { text: text[1], by: LABELS[label][1], ref: ref[1], ...(act ? { act: act[1] } : {}) } })

const aurelius = (id, at, text, act) => quote(id, 'classic', gutenberg(15877), ['Marco Aurelio', 'Marcus Aurelius'], [`Meditaciones, ${at}; ${own} George Long`, `Meditations, ${at}; translated by George Long`], text, act)
const epictetus = (id, at, text, act) => quote(id, 'classic', gutenberg(10661), ['Epicteto', 'Epictetus'], [`${at[0]}; ${own} George Long`, `${at[1]}; translated by George Long`], text, act)
const seneca = (id, n, text, act) => quote(id, 'classic', letter(n), ['Séneca', 'Seneca'], [`Cartas a Lucilio, ${n}; ${own} R. M. Gummere`, `Moral Letters to Lucilius, ${n}; translated by R. M. Gummere`], text, act)
const dhamma = (id, verse, text, act) => quote(id, 'tradition', gutenberg(2017), ['Dhammapada', 'Dhammapada'], [`Verso ${verse}; texto budista atribuido por la tradición a Buda; ${own} F. Max Müller`, `Verse ${verse}; Buddhist text traditionally attributed to the Buddha; translated by F. Max Müller`], text, act)
const proverb = (id, at, text, act) => quote(id, 'tradition', `https://api.getbible.net/v2/valera/20/${at.split(':')[0]}.json`, ['Proverbios', 'Proverbs'], [`Proverbios ${at}; Reina-Valera, 1909`, `Proverbs ${at}; King James Version`], text, act)
const nietzsche = (id, n, at, by, text, act) => quote(id, 'modern', gutenberg(n), ['Friedrich Nietzsche', 'Friedrich Nietzsche'], [`${at[0]}; ${own} ${by}`, `${at[1]}; translated by ${by}`], text, act)
const dostoevsky = (id, n, at, text, act) => quote(id, 'modern', gutenberg(n), ['Fiódor Dostoyevski', 'Fyodor Dostoevsky'], [`${at[0]}; ${own} Constance Garnett`, `${at[1]}; translated by Constance Garnett`], text, act)
const tolstoy = (id, n, at, text, act) => quote(id, 'modern', gutenberg(n), ['León Tolstói', 'Leo Tolstoy'], [`${at[0]}; ${own} Louise y Aylmer Maude`, `${at[1]}; translated by Louise and Aylmer Maude`], text, act)

/** @type {WisdomEntry[]} */
export const WISDOM = [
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
]
