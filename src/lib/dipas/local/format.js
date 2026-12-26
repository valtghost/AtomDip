// Modo Local: convierte los RESULTADOS de las herramientas (get_schedule, get_finance_snapshot,
// check_purchase y el resultado de una propuesta) en texto breve. Solo usa cifras que vienen del
// resultado calculado en código: no inventa datos.
import { fromKey } from '../../dates.js'
import { dayText, monthName } from '../../stats.js'
import { fmtTime, readFormat } from '../../times.js'

const dayLabel = (k) => fromKey(k).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

const at = (x) => (x.time ? `${fmtTime(x.time, readFormat())} ` : '')

export function formatSchedule(res, meta = {}) {
  const what = meta.label || (res.from === res.to ? `el ${dayLabel(res.from)}` : `del ${dayLabel(res.from)} al ${dayLabel(res.to)}`)
  if (!res.days.length) return `No tienes nada programado ${what}.`
  const lines = [`Esto tienes ${what}:`]
  for (const d of res.days) {
    if (res.from !== res.to) lines.push(`**${cap(dayLabel(d.date))}**`)
    for (const it of d.items) lines.push(`- ${at(it)}${it.name}${it.note ? ` (${it.note})` : ''}${it.kind === 'hábito' ? '' : ` · ${it.kind}`}${it.timer ? ` · ${it.timer}` : ''}${it.done ? ' · hecho' : ''}${it.subtasks ? `: ${it.subtasks.map((x) => `${at(x)}${x.name}${x.done ? ' (hecho)' : ''}`).join(', ')}` : ''}`)
  }
  return lines.join('\n')
}

export function formatSnapshot(s, meta = {}) {
  if (meta.focus === 'block' && meta.block) {
    const b = s.blocks.find((x) => x.id === meta.block)
    if (!b) return 'No encontré ese bloque en Finanzas.'
    const money = (n) => new Intl.NumberFormat('es', { style: 'currency', currency: s.currency, minimumFractionDigits: 2 }).format(n)
    const parts = [`En **${b.label}** te quedan **${b.free_text}** libres este periodo (${s.period.label}).`, `Asignado ${money(b.assigned)} (${b.pct}% del ingreso esperado), gastado ${money(b.spent)}${b.pending_fixed ? `, gastos fijos por cargar ${money(b.pending_fixed)}` : ''}.`]
    if (meta.tag) parts.push(`(«${meta.tag}» suele ir en ${b.label}.)`)
    return parts.join(' ')
  }
  if (meta.focus === 'available') {
    const lines = [`Disponible ahora: **${s.available_now_text}** (${s.period.label}).`]
    const proj = s.projected_available_after_pending_fixed
    if (proj !== s.available_now) lines.push(`Tras los gastos fijos que faltan por cargar: ${fmt(s, proj)}.`)
    const next = s.upcoming_fixed_incomes_next_62_days[0]
    if (next) lines.push(`Próximo ingreso fijo: ${next.name}, ${next.amount_text} el ${dayLabel(next.date)}.`)
    return debtLine(s, lines).join('\n')
  }
  const lines = [`**Finanzas · ${s.period.label}**`, `- Disponible ahora: ${s.available_now_text}`]
  for (const b of s.blocks) lines.push(`- ${b.label} (${b.pct}%): ${b.free_text} libres`)
  const next = s.upcoming_fixed_incomes_next_62_days[0]
  if (next) lines.push(`- Próximo ingreso fijo: ${next.name}, ${next.amount_text} el ${dayLabel(next.date)}`)
  else if (!s.has_fixed_incomes) lines.push('- No tienes ingresos fijos activos.')
  return debtLine(s, lines).join('\n')
}

// Las cuotas no se cargan solas: no están descontadas de lo que se acaba de decir.
const debtLine = (r, lines) => (r.deudas?.cuotas_por_pagar_este_periodo ? [...lines, `Aparte, te quedan ${r.deudas.cuotas_por_pagar_texto} en cuotas de deudas este periodo, sin descontar de lo anterior.`] : lines)

const fmt = (s, n) => new Intl.NumberFormat('es', { style: 'currency', currency: s.currency, minimumFractionDigits: 2 }).format(n)

export function formatPurchase(r, meta = {}) {
  const target = r.target === 'Disponible' ? 'tu disponible' : r.target
  const lines = []
  if (meta.unknownTag) lines.push(`Aún no usas la etiqueta «${meta.unknownTag}»: miro tu disponible general.`)
  if (meta.assumedBlock) lines.push('Lo calculo con Gustos (dime otro bloque si no es así).')
  if (meta.otherAmounts?.length) lines.push(`Uso los datos reales de Finanzas (no la cifra ${meta.otherAmounts.join(', ')} que mencionaste).`)
  const now = r.now.block_free_text ? `Libre ahora en ${r.target}: ${r.now.block_free_text}.` : `Dinero libre ahora (tras gastos fijos pendientes): ${r.now.cash_free_after_pending_fixed_text}.`
  switch (r.verdict) {
    case 'alcanza_hoy':
      lines.push(`**Sí te alcanza** para ${r.amount_text} en ${target}.`)
      if (r.block_free_after_text) lines.push(`Te quedarían ${r.block_free_after_text} libres en ${r.target}.`)
      else lines.push(now)
      break
    case 'alcanza_mas_adelante_este_periodo':
      lines.push(`**Hoy no**: te faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`Podrías comprarlo el **${r.suggestion.date_text}** (${r.suggestion.reason}).`)
      break
    case 'alcanza_proximo_periodo':
      lines.push(`**Este periodo no**: te faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`Con el próximo periodo (${r.next_period.label}) podrías comprarlo el **${r.suggestion.date_text}** (${r.suggestion.reason}).`)
      break
    default:
      lines.push(`**No te alcanza**: faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`${r.note || ''}${r.next_period?.shortfall_text ? ` En el próximo periodo faltarían ${r.next_period.shortfall_text}.` : ''}`.trim())
  }
  if (r.assumptions?.[0]) lines.push(`Supuesto: ${r.assumptions[r.target === 'Disponible' ? 3 : 0] || r.assumptions[0]}`)
  return debtLine(r, lines.filter(Boolean)).join('\n')
}

const days = (n) => `${n} ${n === 1 ? 'día' : 'días'}`

// get_month_stats. meta.focus: 'streak' | 'day' | '' (nota, lo más flojo y plan).
export function formatMonth(r, meta = {}) {
  const streak = `Racha: ${days(r.racha_actual)} · máxima ${days(r.racha_maxima)}.`
  const due = r.falta_cerrar ? `Falta cerrar ${monthName(r.falta_cerrar)}: dime «cierra el mes».` : ''
  if (meta.focus === 'streak') return `${streak}${r.racha_actual ? '' : ' Se empieza con un día completo.'}`
  if (meta.focus === 'day') return [`Tu día de cierre: ${r.dia_de_cierre}. El periodo en curso termina el ${dayText(r.hasta)}.`, due].filter(Boolean).join(' ')
  const month = cap(monthName(r.mes))
  const now = r.estado === 'en curso'
  if (r.porcentaje == null) return [`${month}: sin nota, porque ${now ? 'aún no hay' : 'no hubo'} nada programado que contar.`, now ? r.plan_sugerido[0] : ''].filter(Boolean).join(' ')
  const lines = [`**${month}: ${r.porcentaje} %** (${r.cumplidos} de ${r.programados}${r.desde.endsWith('-01') ? '' : `, desde el ${dayText(r.desde)}`}${now ? ', hasta hoy' : r.estado === 'cerrado' ? ', cerrado' : ', sin cerrar'}${r.recalculado ? `; recalculado, antes ${r.nota_original} %` : ''}). ${r.rango}`, now ? streak : `Racha al terminar: ${r.racha_al_cerrar == null ? 'se guarda al cerrar el mes' : days(r.racha_al_cerrar)}.`]
  if (r.puntos_restados) lines.push(`Restan ${r.puntos_restados} puntos: ${r.dejar_o_moderar.filter((q) => q.puntos_que_resta).map((q) => `${q.nombre} (${q.limite_del_ciclo == null ? `${q.registros_en_el_ciclo} con recaída` : `${q.registros_en_el_ciclo} de ${q.limite_del_ciclo}`})`).join(', ')}.`)
  if (r.puntos_restados_por_metas) lines.push(`Las metas vencidas restan ${r.puntos_restados_por_metas} puntos.`)
  lines.push(...(r.metas_en_juego || []))
  const weak = r.habitos.filter((h) => h.porcentaje < 85).slice(0, 3)
  if (weak.length) lines.push('Lo que más costó:', ...weak.map((h) => `- ${h.nombre}: ${h.porcentaje} % (${h.cumplidos} de ${h.programados})`))
  lines.push(weak.length ? 'Plan para esta semana:' : 'Para sostenerlo:', ...r.plan_sugerido.map((p) => `- ${p}`))
  if (due) lines.push(due)
  return lines.join('\n')
}

export function formatFinanceMonth(r) {
  const month = cap(monthName(r.mes))
  if (r.porcentaje == null) return `${month} en Finanzas: sin nota. Hace falta al menos un ingreso y un gasto en el periodo.`
  return [
    `**${month} en Finanzas: ${r.porcentaje} %** (plan ${r.plan}, ${r.estado}). ${r.rango}`,
    `Racha: ${r.racha_ciclos} ${r.racha_ciclos === 1 ? 'ciclo' : 'ciclos'} dentro del presupuesto.`,
    ...r.desviados.map((b) => `- ${b.bloque}: ${b.motivo === 'exceso' ? `${b.monto} de más` : `faltaron ${b.monto}`}`),
    r.desviados.length ? 'Para ajustar:' : 'Para sostenerlo:', ...r.plan_sugerido.map((p) => `- ${p}`),
    r.falta_cerrar ? `Falta cerrar ${monthName(r.falta_cerrar)}: dime «cierra el mes de finanzas».` : '',
  ].filter(Boolean).join('\n')
}

// get_improvement_plan. note: false si el respaldo web va aparte.
export function formatPlan(r, { note = true } = {}) {
  const where = r.mes ? `${monthName(r.mes)}${r.alcance === 'finanzas' ? ' en Finanzas' : ''}` : ''
  if (!r.areas.length) return r.porcentaje == null ? `De ${where} no hay datos para un plan todavía. Registra unos días y lo vemos.` : `${cap(where)} cerró sin puntos flojos (${r.porcentaje} %). Sostén lo mismo un ciclo más antes de sumar algo.`
  const lines = [where ? `**Plan a partir de ${where} (${r.porcentaje} %)**` : '**Plan**']
  for (const a of r.areas) {
    lines.push(`**${a.nombre}**${a.situacion ? `: ${a.situacion}` : ''}`, ...a.pasos.map((p) => `- ${p}`), `Principio: ${a.principio}`)
    if (a.apoyo) lines.push(a.apoyo)
  }
  if (note) lines.push(r.nota)
  return lines.join('\n')
}

// get_investments. meta.ids: solo esas.
export function formatInvestments(r, meta = {}) {
  const pickOnes = (l) => (meta.ids?.length ? l.filter((i) => meta.ids.includes(i.id)) : l)
  const [active, closed] = [pickOnes(r.activas), meta.ids?.length ? [] : r.terminadas]
  if (!active.length && !closed.length) return 'No tienes inversiones registradas. Se añaden en Finanzas › Inversiones.'
  const lines = []
  for (const i of active) lines.push(`**${i.nombre}**: costó ${i.costo} y te devolvió ${i.devuelto}. ${i.deuda_que_la_financia?.join(' ') || `${i.recuperacion}.`}`, `- ${i.valor_actual ? `Valor actual: ${i.valor_actual} (${i.precio}). Resultado estimado: ${i.resultado_estimado}.` : `${i.balance}.`}`)
  if (closed.length) lines.push('Terminadas:', ...closed.map((i) => `- ${i.nombre}: ${i.resultado}`))
  if (r.hay_mas && !meta.ids?.length) lines.push(r.hay_mas)
  return lines.join('\n')
}

// get_debts. meta.ids: solo esas.
export function formatDebts(r, meta = {}) {
  if (!r.activas.length) return r.mensaje
  const only = meta.ids?.length ? r.activas.filter((d) => meta.ids.includes(d.id)) : r.activas
  const lines = only.length > 1 ? [`En total te faltan ${r.total_por_pagar} por pagar.`] : []
  for (const d of only) {
    lines.push(`**${d.nombre}** (${d.tipo}): ${d.resumen.charAt(0).toLowerCase()}${d.resumen.slice(1)}. Llevas ${d.cuotas_pagadas} cuotas.`,
      `- ${d.cuotas_vencidas ? `${d.cuotas_vencidas} cuota(s) vencida(s) desde el` : 'Próximo pago: el'} ${dayText(d.proximo_pago.fecha)}, ${d.proximo_pago.monto}.`, ...(d.frente_al_retorno ? [`- ${d.frente_al_retorno}`] : []))
  }
  if (r.impacto_en_gustos && !meta.ids?.length) lines.push(r.impacto_en_gustos)
  return [...lines, 'Es una estimación: no incluye seguros, comisiones ni mora.'].join('\n')
}

export function formatProposalResult(c) {
  if (c?.estado === 'repetido') return 'Eso ya estaba hecho: no lo repetí.'
  if (c?.hecho) return c.hecho
  if (c?.estado === 'cancelado') return c.tipo === 'delete' || c.tipo === 'delete_fixed' ? 'De acuerdo, no borré nada.' : ['rename', 'move', 'stats', 'investment', 'foodbase', 'invest', 'sub', 'goalset'].includes(c.tipo) ? 'De acuerdo, no cambié nada.' : 'De acuerdo, no guardé nada.'
  if (c?.deleted) {
    const parts = []
    if (c.deleted.length) parts.push(c.deleted.length === 1 ? `Listo: eliminé «${c.deleted[0].name}» desde hoy; lo que ya pasó se conserva.` : `Listo: eliminé ${c.deleted.length} elementos desde hoy; lo que ya pasó se conserva.`)
    if (c.missing?.length) parts.push(`Ya no existía: ${c.missing.map((n) => `«${n}»`).join(', ')}.`)
    return parts.join(' ') || 'No había nada que eliminar.'
  }
  if (c?.mes_cerrado) return `Listo: ${monthName(c.mes_cerrado.mes)} ${c.mes_cerrado.recalculado ? 'quedó recalculado' : 'quedó cerrado'} con ${c.mes_cerrado.porcentaje} %. ${c.mes_cerrado.rango}`
  if (c?.dia_de_cierre) return `Listo: tu mes cierra el ${c.dia_de_cierre}. El periodo en curso termina el ${dayText(c.periodo_en_curso.hasta)}; lo ya cerrado no cambia.`
  if (c?.inversion_terminada) return `Listo: «${c.inversion_terminada.nombre}» quedó terminada. ${c.inversion_terminada.resultado}.`
  if (c?.alimentacion) return `Listo: ${c.alimentacion}`
  if (c?.meta_creada) return `Listo: creé la meta «${c.meta_creada.titulo}», hasta el ${dayText(c.meta_creada.fecha_limite)}. La ves en Hábitos › Metas.`
  if (c?.abono) return `Listo: registré el abono de ${c.abono.monto} a «${c.abono.deuda}». ${c.abono.resumen}.${c.abono.proximo_pago ? ` Próximo pago: el ${dayText(c.abono.proximo_pago)}.` : ''}`
  if (c?.gasto) return `Listo: registré ${c.gasto.amount_text} en ${c.gasto.block}${c.gasto.tag ? ` · ${c.gasto.tag}` : ''} por «${c.gasto.description}». Ya se refleja en Finanzas.`
  if (c?.fijos_eliminados) {
    const q = (list) => list.map((n) => `«${n}»`).join(', ')
    return [
      c.fijos_eliminados.length && `Listo: eliminé ${c.fijos_eliminados.length === 1 ? 'el gasto fijo' : 'los gastos fijos'} ${q(c.fijos_eliminados)}. Los cargos ya registrados siguen en el historial.`,
      c.ya_no_existian.length && `No borré ${q(c.ya_no_existian)}: ya no existía.`,
      c.cambiaron.length && `No borré lo que cambió desde la propuesta; ahora es ${q(c.cambiaron)}. Pídemelo de nuevo si aún quieres eliminarlo.`,
    ].filter(Boolean).join(' ')
  }
  if (c?.carpetas_creadas) {
    const bits = [c.carpetas_creadas.length && `${c.carpetas_creadas.length} carpeta(s) creada(s)`, c.carpetas_ampliadas.length && `${c.carpetas_ampliadas.length} ampliada(s)`].filter(Boolean)
    return `Listo: ${bits.join(' y ')}. Verás sus subtareas en Hoy y en Calendario los días que les tocan.`
  }
  if (c?.temporizador) return c.temporizador.en_marcha ? `En marcha: ${c.temporizador.duracion} para «${c.temporizador.actividad}». Está en Hoy; suena al terminar si AtomDip sigue abierta.` : `Listo: «${c.temporizador.actividad}» tiene un temporizador de ${c.temporizador.duracion}. Inícialo en Hoy cuando le toque.`
  if (c?.renombrado) return `Listo: «${c.renombrado.antes}» ahora se llama «${c.renombrado.ahora}».`
  if (c?.movido) return `Listo: ${c.movido.map((m) => `«${m.nombre}» queda para ${m.ahora}`).join('; ')}.`
  if (c?.aplicado) return `Listo: ${c.aplicado.join('; ')}.`
  if (c?.registrado) return `Listo: registré ${c.registrado.amount_text} como ingreso adicional (${c.registrado.description}). Ya se refleja en Finanzas.`
  if (c?.scheduled) return `Listo: ${c.scheduled.length === 1 ? 'quedó agendado 1 evento' : `quedaron agendados ${c.scheduled.length} eventos`}. Lo verás en Hoy y en Calendario ese día.`
  if (c?.created) {
    const bits = []
    if (c.created.length) bits.push(`${c.created.length} hábito(s) creado(s)`)
    if (c.updated?.length) bits.push(`${c.updated.length} actualizado(s)`)
    return `Listo: ${bits.join(' y ') || 'sin cambios'}. Los verás en Hábitos y en los días que les tocan.`
  }
  return 'Listo.'
}
