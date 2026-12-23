// Pedidos de un plan o consejo («dame un plan para mi cierre de noviembre», «cómo retomo leer», «ayúdame a fumar
// menos»). Lo usan el modo Local y el chat con IA, que así sabe cuándo buscar respaldo en la web.
//
// parsePlan(text, today, { habits, current }) -> null | { scope: 'habits' | 'finance', month?, habit? }
import { toKey } from '../../dates.js'
import { isQuit } from '../../quit.js'
import { isQuitTopic } from '../../plans.js'
import { monthIn } from './monthly.js'
import { tool } from './edit.js'
import { fold } from './text.js'

const ASK = /\b(?:plan(?:es)?|consejos?|aconseja\w*|recomendacion(?:es)?|recomienda\w*|sugerencias?|ayuda(?:me)?|estrategias?)\b|\bcomo\s+(?:puedo\s+|podria\s+|hago\s+para\s+)?(?:retom|mejor|reduc|reduzc|dej|control|baj|cumpl|recuper|volv|vuelv|sosten|logr|ahorr)\w*/
const OTHER = /\b(?:agend|anot|elimin|borr|renombr|muev|registr|entren|rutina|temporizador|horario|comprar|celular\s+nuevo)\w*|\bplan\s+(?:de\s+)?(?:datos|telefon\w*|celular|internet|pagos?|salud)\b/
const CLOSING = /\bcierres?\b/
const MONEY = /\b(?:finanzas|presupuesto|gastos?|gastar|gustos|necesidades|ahorr\w*|dinero)\b/
const MONTHLY = /\b(?:mes|habitos?|racha|nota)\b/

const strip = (f) => f.replace(/^.*?\b(?:dejar\s+de|dejar|reducir|controlar|moderar|bajar|retomar|retomo|mejorar|cumplir|para|con|de)\s+/, '').replace(/\b(?:el|la|los|las|mi|mis|menos|mas)\s+/g, '').replace(/\s+(?:el|este|proximo|en)\s+.*$/, '').replace(/[^\p{L}\p{N}\s]/gu, '').trim()

export function parsePlan(text, today, { habits = [], current = toKey(today).slice(0, 7) } = {}) {
  const raw = String(text || '').normalize('NFC')
  if (raw.length > 240 || /\n/.test(raw.trim())) return null
  const f = fold(raw)
  if (!ASK.test(f) || OTHER.test(f)) return null
  const named = habits.filter((h) => h.freq?.type !== 'once' && h.name.length > 2 && f.includes(fold(h.name))).sort((a, b) => b.name.length - a.name.length)[0]
  const month = monthIn(f, today, current)
  if (named && !CLOSING.test(f)) return { scope: 'habits', habit: named.name }
  if (CLOSING.test(f) || month) return { scope: MONEY.test(f) ? 'finance' : 'habits', ...(month ? { month } : {}) }
  if (isQuitTopic(f)) {
    const own = habits.find((h) => isQuit(h) && isQuitTopic(h.name) && f.split(/\s+/).some((w) => w.length > 4 && fold(h.name).includes(w.slice(0, 5))))
    return { scope: 'habits', habit: own?.name || strip(f).slice(0, 40) || 'Esa costumbre' }
  }
  if (MONEY.test(f)) return { scope: 'finance' }
  return MONTHLY.test(f) ? { scope: 'habits' } : null
}

export const handlePlan = (p) => tool('get_improvement_plan', p, {})
