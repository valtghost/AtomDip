// Placeholders de los modales de hábito y carpeta, renderizados a HTML con los componentes reales.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

test('Nuevo hábito y Nueva carpeta: placeholders y etiquetas', async () => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const render = async (file, props) => {
      const { default: Modal } = await vite.ssrLoadModule(file)
      return renderToStaticMarkup(createElement(Modal, { onSave() {}, onClose() {}, ...props }))
    }
    const hints = (html) => [...html.matchAll(/placeholder="([^"]*)"/g)].map((m) => m[1])
    const habit = await render('/src/components/HabitModal.jsx')
    assert.deepEqual(hints(habit), ['¿Qué vas a construir hoy?', '¿Cuál es tu estándar mínimo hoy?'])
    assert.match(habit, />Nombre</)
    assert.match(habit, />Meta o nota \(opcional\)</)

    const steps = ['¿Qué pasos pequeños te acercan hoy?', '¿Siguiente ficha del dominó?', '¿Primer movimiento de hoy?']
    const folder = await render('/src/components/FolderModal.jsx')
    assert.deepEqual(hints(folder), ['¿Qué bloque de progreso armamos hoy?', ...steps])
    for (const n of [1, 2, 3]) assert.match(folder, new RegExp(`aria-label="Subtarea ${n}"`))
    const items = [1, 2, 3, 4].map((n) => ({ id: `s${n}`, name: `Paso ${n}` }))
    assert.deepEqual(hints(await render('/src/components/FolderModal.jsx', { folder: { id: 'f', name: 'X', color: 'sky', freq: { type: 'daily' }, items } })).slice(1), [...steps, steps[0]])
  } finally {
    await vite.close()
  }
})
