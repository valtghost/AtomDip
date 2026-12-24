// Lee el código (AST) para las pruebas de idioma: qué claves se traducen y qué texto en español se quedó fuera de tr().
import { readdirSync, readFileSync } from 'node:fs'
import { parseAst } from 'vite'

const root = new URL('../', import.meta.url)
export const filesIn = (dir) => readdirSync(new URL(dir, root), { recursive: true }).map((f) => `${dir}${String(f).replaceAll('\\', '/')}`).filter((f) => /\.jsx?$/.test(f))

const CALLS = { tr: 1, trx: 1, m: 1, trn: 2, trnx: 2 }
const COMPARES = /^(?:querySelector(?:All)?|matches|closest|addEventListener|removeEventListener|includes|startsWith|endsWith|matchMedia|setAttribute|setProperty|getItem|setItem|removeItem|test|match|split|replace|replaceAll|RegExp|createElement|Event)$/
const HIDDEN_ATTR = /^(?:className|style|d|viewBox|points|transform|type|id|role|name|rel|href|src|target|key|autoComplete|inputMode|enterKeyHint|fill|stroke|htmlFor|sandbox|accept|srcDoc|kind|tone|capture|allow|data-.+)$/
const VISIBLE_ATTR = /^(?:aria-label|title|placeholder|label|hint|note|text|alt)$/
const words = (s) => /[A-Za-zÁ-úñÑ]{2}/.test(s)
// ¿Parece una frase o una palabra para el usuario? (acentos, mayúscula inicial o varias palabras; no clases CSS, selectores ni rutas)
const looksVisible = (s) => {
  if (!words(s) || /:\/\/|^data:|<\w+[ >]|^\s*[[(:.#]\S|^rgb|^cubic|^repeating|noopener|allow-/.test(s)) return false
  if (/[áéíóúñ¿¡«»ÁÉÍÓÚÑ]/.test(s) || /^[A-Z][a-z]+(?: |$|[.,:])/.test(s)) return true
  return / /.test(s.trim()) && !/(?:^| )(?:-?(?:flex|grid|text|bg|px|py|p|m|mt|mb|ml|mr|w|h|gap|rounded|border|min|max|inset|size|shrink|absolute|relative|dark|sm|hover|font|items|opacity|card|muted|icon|empty|hidden)\b[-:\w]*)(?: |$)/.test(s) && !/\d(?:px|ms|%|deg)|^\d/.test(s)
}

export function scan(file) {
  const code = readFileSync(new URL(file, root), 'utf8').replace(/\r\n/g, '\n')
  const keys = [] // { key, params: Set | null }
  const loose = [] // { line, text }
  const rest = [] // todo texto fuera de tr(), parezca lo que parezca: { line, text }
  const line = (n) => code.slice(0, n.start).split('\n').length
  const str = (n) => n?.type === 'Literal' && typeof n.value === 'string'
  const leave = (n, text) => loose.push({ line: line(n), text: text.replace(/\s+/g, ' ').trim() })
  const strings = (n, out = []) => {
    if (str(n)) out.push(n.value)
    else if (n?.type === 'ConditionalExpression') { strings(n.consequent, out); strings(n.alternate, out) }
    return out
  }
  const visit = (n, inJsx) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach((x) => visit(x, inJsx))
    if (typeof n.type !== 'string') return
    if (/^(?:Import|Export(?:All))/.test(n.type)) return
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const name = n.callee.name || n.callee.property?.name || ''
      visit(n.callee, false)
      if (CALLS[name] && n.callee.type === 'Identifier') {
        const plural = CALLS[name] === 2
        const obj = n.arguments[plural ? 3 : 1]
        const given = name === 'm' || (obj && (obj.type !== 'ObjectExpression' || obj.properties.some((p) => p.type === 'SpreadElement'))) ? null : new Set([...(plural ? ['n'] : []), ...(obj?.type === 'ObjectExpression' ? obj.properties.map((p) => String(p.key?.name ?? p.key?.value)) : [])])
        if (plural) { if (str(n.arguments[1]) && str(n.arguments[2])) keys.push({ key: `${n.arguments[1].value}|${n.arguments[2].value}`, params: given, line: line(n), file }) }
        else for (const key of strings(n.arguments[0])) keys.push({ key, params: given, line: line(n), file })
        return n.arguments.slice(plural ? 3 : 1).forEach((a) => visit(a, false))
      }
      return COMPARES.test(name) ? n.arguments.forEach((a) => { if (!str(a) && a.type !== 'TemplateLiteral') visit(a, false) }) : visit(n.arguments, false)
    }
    if (n.type === 'JSXText') { if (words(n.value)) leave(n, n.value); return }
    if (n.type === 'JSXAttribute') {
      const name = typeof n.name.name === 'string' ? n.name.name : `${n.name.namespace.name}:${n.name.name.name}`
      if (HIDDEN_ATTR.test(name)) return
      if (str(n.value)) { if (words(n.value.value) && (VISIBLE_ATTR.test(name) || looksVisible(n.value.value))) leave(n, n.value.value); return }
      return visit(n.value, VISIBLE_ATTR.test(name))
    }
    if (n.type === 'JSXElement' || n.type === 'JSXFragment') { visit(n.openingElement, false); return visit(n.children, true) }
    if (n.type === 'JSXExpressionContainer') return visit(n.expression, inJsx)
    if (n.type === 'ConditionalExpression' || n.type === 'LogicalExpression') { visit(n.test || (n.operator === '&&' ? n.left : null), false); visit(n.type === 'ConditionalExpression' ? n.consequent : n.right, inJsx); return visit(n.type === 'ConditionalExpression' ? n.alternate : n.operator === '&&' ? null : n.left, inJsx) }
    if (n.type === 'BinaryExpression') { if (!str(n.left)) visit(n.left, false); if (!str(n.right)) visit(n.right, false); return }
    if (n.type === 'SwitchCase') return visit(n.consequent, false)
    if (n.type === 'Property' || n.type === 'MemberExpression') { if (n.computed) visit(n.key || n.property, false); return visit(n.value || n.object, false) }
    if (str(n)) { rest.push({ line: line(n), text: n.value }); if (inJsx ? words(n.value) : looksVisible(n.value)) leave(n, n.value); return }
    if (n.type === 'TemplateLiteral') {
      const text = n.quasis.map((q) => q.value.cooked).join('0')
      rest.push({ line: line(n), text })
      if (inJsx ? words(text) && !/:\/\//.test(text) : looksVisible(text)) leave(n, text)
      return n.expressions.forEach((e) => visit(e, inJsx))
    }
    for (const k in n) if (k !== 'type') visit(n[k], false)
  }
  visit(parseAst(code, { lang: 'jsx' }).body, false)
  return { keys, loose, rest }
}
