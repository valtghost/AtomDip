// Texto traducible con elementos dentro (ver lib/i18n.js): trx('Pulsa <1>Guardar</1> ahora', { 1: (c) => <b>{c}</b> }), trx('Total {x}', { x: <b/> }).
import { createElement, Fragment } from 'react'
import { lookup, pluralForm } from '../lib/i18n.js'

function parts(text, params) {
  const out = []
  let at = 0
  for (const m of text.matchAll(/<(\d)>([\s\S]*?)<\/\1>|\{(\w+)\}/g)) {
    if (m.index > at) out.push(text.slice(at, m.index))
    out.push(m[1] ? params[m[1]](createElement(Fragment, null, ...parts(m[2], params))) : m[3] in params ? params[m[3]] : m[0])
    at = m.index + m[0].length
  }
  if (at < text.length) out.push(text.slice(at))
  return out
}
export const trx = (key, params) => createElement(Fragment, null, ...parts(lookup(key), params))
export const trnx = (n, one, other, params) => createElement(Fragment, null, ...parts(pluralForm(n, one, other), { n, ...params }))
