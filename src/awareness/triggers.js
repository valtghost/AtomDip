// Detonantes: qué puede haber detrás de una decisión, dicho por el propio usuario (datos puros). Es .js y no .ts porque `node --test` carga estos archivos
// tal cual y el Node mínimo del proyecto (20.19) no entiende TypeScript.
//
// MARCO: preguntas para mirar de dónde viene un pensamiento. Sin cifras, escalas, diagnóstico ni promesas, y sin decirle a nadie qué sentir.
// PRIVACIDAD: son datos emocionales. Solo viven en este navegador (marks.js y wisdom.js): nunca en la nube, los respaldos, Socios ni Dipas.
import { m } from '../lib/i18n.js'

/**
 * @typedef {'deseo_impulso' | 'ira_friccion' | 'miedo_evasion' | 'orgullo_rigidez' | 'neutralidad_razon'} TriggerId
 * @typedef {'pausa' | 'respuesta' | 'paso' | 'humildad' | 'criterio'} Theme  temas del banco de frases (THEMES en wisdomBank.js)
 * @typedef {{ id: TriggerId, label: string, question: string, actionHint: string, tags: Theme[] }} Trigger
 */

/** @type {Trigger[]} */
export const TRIGGERS = [
  { id: 'deseo_impulso', label: m('Deseo o impulso'), tags: ['pausa'],
    question: m('¿De dónde viene la idea de que lo necesitas ahora? ¿Qué esperas sentir después?'), actionHint: m('Dale un par de minutos. Si sigue teniendo sentido, adelante.') },
  { id: 'ira_friccion', label: m('Ira o fricción'), tags: ['respuesta', 'pausa'],
    question: m('¿Qué parte es lo que pasó y qué parte es lo que te dices sobre ello?'), actionHint: m('Suelta los hombros y responde cuando baje el ruido.') },
  { id: 'miedo_evasion', label: m('Miedo o evasión'), tags: ['paso'],
    question: m('¿Qué temes que pase? ¿Qué parte la sabes y cuál la supones?'), actionHint: m('Elige un paso pequeño que quepa en diez minutos.') },
  { id: 'orgullo_rigidez', label: m('Orgullo o rigidez'), tags: ['humildad'],
    question: m('¿De quién aprendiste que tiene que ser así? ¿Qué verías si no hiciera falta tener razón?'), actionHint: m('Escucha otra versión antes de decidir.') },
  { id: 'neutralidad_razon', label: m('Neutralidad o razón'), tags: ['criterio'],
    question: m('¿Qué hechos sostienen esta idea y qué te haría cambiarla?'), actionHint: m('Buen momento para decidir algo que tenías pendiente.') },
]
export const TRIGGER_IDS = TRIGGERS.map((t) => t.id)
export const triggerOf = (id) => TRIGGERS.find((t) => t.id === id)

export const NOTICE = m('Marco reflexivo de apoyo (no clínico ni numérico)')
// Con la comida no se pregunta ni se propone nada: cuestionar las ganas de comer podría empujar a restringir.
export const FOOD_LINE = m('Comer por hambre, por gusto o por cansancio cuenta igual: no hay nada que corregir. Es solo una nota para ti.')

// ---------- Pausa de 2 minutos ----------

export const PAUSE_MS = 2 * 60 * 1000
// Dipas la sugiere, sin IA, al anotar un gasto NUEVO por impulso. Al editar ya no hay nada que pausar, y nunca impide guardar.
export const suggestsPause = ({ trigger, kind, editing = false }) => trigger === 'deseo_impulso' && kind === 'expense' && !editing
// Con la hora de inicio, no contando segundos: con la pestaña oculta o el equipo suspendido sigue bien. Si el reloj se atrasa, no pasa de 2 minutos.
export const pauseLeft = (startedAt, now) => Math.min(PAUSE_MS, Math.max(0, startedAt + PAUSE_MS - now))
