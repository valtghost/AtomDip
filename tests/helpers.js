// Utilidades de los tests: fecha fija, hábitos de ejemplo y un «chat» Local de varios turnos que usa
// el mismo camino que la app (parser -> herramienta validada -> propuesta).
import { route } from '../src/lib/dipas/local/router.js'
import { lastMentioned } from '../src/lib/dipas/local/context.js'
import { activeDebts } from '../src/lib/debts.js'
import { createToolRunner } from '../src/lib/dipas/tools.js'

export const TODAY = '2026-12-21' // lunes
export const LONG_NAME = 'Crea un hábito para salir a correr durante las mañanas'

export const habit = (id, name, freq, goal = '') => ({ id, name, goal, color: 'sky', freq, createdAt: '2026-01-01' })
export const once = (date) => ({ type: 'once', date })
export const weekly = (...days) => ({ type: 'weekly', days })
export const daily = { type: 'daily' }
export const finance = { currency: 'PEN', extras: [], incomes: [], expenses: [], tags: [], fixedIncomes: [], fixedExpenses: [], period: 'monthly' }

export const runner = (habits, userText = '', fin = finance, turnText = userText, investments = { items: [] }, debts = { items: [] }, picked = '', goals = { items: [] }, food = undefined) => createToolRunner({
  getFood: () => food,
  getPicked: () => picked,
  getDebts: () => debts,
  getGoals: () => goals,
  getInvestments: () => investments,
  getHabits: () => habits, getCompletions: () => ({}), isDone: () => false, getFinance: () => fin, getToday: () => TODAY, getUserText: () => userText, getTurnText: () => turnText,
})

export function chat(habits = [], messages = [], fin = finance, investments = { items: [] }, debts = { items: [] }) {
  const dialog = { state: null }
  const log = [...messages]
  return {
    log,
    // -> { text, call: { name, input } | undefined, proposal | undefined }
    say(text) {
      const out = route(text, { today: TODAY, habits, dialog, tags: fin.tags || [], currency: 'PEN', last: lastMentioned(log, habits), fixedIncomes: fin.fixedIncomes, investments: investments.items.filter((i) => i.status === 'active'), debts: activeDebts(debts, fin, TODAY).map((x) => x.debt), recent: [...log] })
      const call = out.toolCalls[0]
      log.push({ role: 'user', text })
      if (out.text) log.push({ role: 'assistant', text: out.text })
      let proposal
      if (call && /^(?:propose|rename)_/.test(call.name)) {
        const r = runner(habits, log.filter((m) => m.role === 'user').map((m) => m.text).join('\n'), fin, text, investments, debts, dialog.picked)(call.name, call.input)
        if (r.type !== 'proposal') throw new Error(`Rechazado: ${r.content.error}`)
        proposal = r.proposal
        log.push({ role: 'proposal', id: 'p', status: 'pending', ...proposal })
      }
      return { text: out.text, call, proposal }
    },
    settle(status) { log.findLast((m) => m.role === 'proposal').status = status },
  }
}
