// Utilidades de texto del modo Local (sin IA). Lógica pura.
//
// fold(): minúsculas y sin tildes CONSERVANDO la longitud (un carácter por carácter), así los
// índices de una coincidencia en el texto "plegado" sirven para recortar el texto original.

const ACC = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u', à: 'a', è: 'e', ì: 'i', ò: 'o', ù: 'u', ñ: 'n' }

export function fold(s) {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    const low = ch.toLowerCase()
    out += low.length === 1 ? (ACC[low] ?? low) : ch
  }
  return out
}

export const NUM_WORDS = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30, primero: 1,
}
export const NUM_WORD_RE = Object.keys(NUM_WORDS).join('|')
export const toInt = (s) => (/^\d+$/.test(s) ? Number(s) : NUM_WORDS[s] ?? null)

// Días: 0 = lunes … 6 = domingo (como en hábitos).
export const DAY_FULL = { lunes: 0, martes: 1, miercoles: 2, jueves: 3, viernes: 4, sabado: 5, domingo: 6, sabados: 5, domingos: 6 }
export const DAY_ABBR = { lun: 0, mar: 1, mie: 2, mier: 2, jue: 3, vie: 4, sab: 5, dom: 6 }
export const DAY_LETTER = { l: 0, m: 1, x: 2, j: 3, v: 4, s: 5, d: 6 }
export const WEEKDAY_RE = 'lunes|martes|miercoles|jueves|viernes|sabado|domingo'
// Día en texto libre: nombre completo (con plural) o abreviatura de 3–4 letras con punto opcional.
export const DAYWORD_RE = '(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|lun|mar|mier|mie|jue|vie|sab|dom)\\.?'

export const MONTHS = {
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
  ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, sept: 8, set: 8, oct: 9, nov: 10, dic: 11,
}
export const MONTH_RE = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sept|sep|set|oct|nov|dic'

// Día suelto (token plegado) -> índice, o null. allowLetter: acepta L M X J V S D.
export function dayIndex(token, allowLetter = false) {
  const t = token.replace(/\.$/, '')
  if (t in DAY_FULL) return DAY_FULL[t]
  if (t in DAY_ABBR) return DAY_ABBR[t]
  if (allowLetter && t.length === 1 && t in DAY_LETTER) return DAY_LETTER[t]
  return null
}

// Quita los tramos [start, end) del texto (de mayor a menor para no mover índices).
export function removeSpans(text, spans) {
  let out = text
  for (const [s, e] of [...spans].sort((a, b) => b[0] - a[0])) out = `${out.slice(0, s)} ${out.slice(e)}`
  return out
}

export const capFirst = (s) => (s ? s.charAt(0).toLocaleUpperCase('es') + s.slice(1) : s)
export const collapse = (s) => s.replace(/\s+/g, ' ').trim()
