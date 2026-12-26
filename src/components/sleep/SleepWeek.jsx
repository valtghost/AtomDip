import { gradeName, gradeText, hoursText, MIN_NIGHTS, pctOf, STEADY, UNEVEN, weekOf } from '../../sleep/insight.js'
import { wallOf, zoneOf } from '../../sleep/zone.js'
import { fromKey, toKey } from '../../lib/dates.js'
import { useToday } from '../../lib/useToday.js'
import { useFmtTime } from '../../lib/useTime.js'
import { fmtDate, fmtDec, pct, tr, trn } from '../../lib/i18n.js'

const TONE = { best: 'text-ok', steady: 'text-ok', uneven: 'text-warn', deficit: 'text-warn' }

// Los últimos 7 días: horas, % del objetivo, regularidad y calificación. day: corte de «Empezar de 0». Sirve en Sueño y en Estadísticas.
export default function SleepWeek({ api, day = '' }) {
  const { sleep, range } = api
  const today = toKey(useToday())
  const show = useFmtTime()
  const w = weekOf(sleep.nights, today, range, day)
  const [min, max] = range
  const top = Math.max(max + 1, ...w.days.map((d) => d.night?.durationHours || 0))
  const at = (h) => (h / top) * 100
  const short = (h) => fmtDec(Math.round(h * 10) / 10)
  return (
    <div className="space-y-5">
      <section className="card space-y-4 px-4 py-4" aria-label={tr('Tu semana de sueño')}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="section-title">{tr('Últimos 7 días')}</h2>
          <p className={`text-lg font-semibold ${TONE[w.grade] || 'muted'}`}>{gradeName(w.grade)}</p>
        </div>
        <p className="text-sm">{gradeText(w.grade, range)}</p>
        {/* La franja sombreada es el rango habitual; la línea, su mínimo. */}
        <div className="relative h-40" aria-hidden="true">
          <div className="absolute inset-x-0 border-t border-dashed border-accent/60 bg-accent/10" style={{ bottom: `${at(min)}%`, height: `${at(max) - at(min)}%`, borderTopWidth: 0, borderBottomWidth: 1 }} />
          <div className="absolute inset-0 flex items-end gap-1.5 sm:gap-3">
            {w.days.map(({ key, night }) => (
              <div key={key} className="relative flex h-full flex-1 items-end">
                {night && <div className={`relative w-full rounded-t-md ${night.durationHours < min ? 'bg-warn' : 'bg-accent'}`} style={{ height: `${at(night.durationHours)}%` }}><span className="absolute inset-x-0 -top-4 text-center text-[11px] tabular-nums">{short(night.durationHours)}</span></div>}
              </div>
            ))}
          </div>
        </div>
        <ul className="flex gap-1.5 sm:gap-3">
          {w.days.map(({ key, night, cut }) => (
            <li key={key} className="min-w-0 flex-1 text-center text-[11px] tabular-nums muted">
              <span aria-hidden="true" className="block">{fmtDate(fromKey(key), { weekday: 'short' }).replace('.', '')}</span>
              <span aria-hidden="true" className="block">{night ? `${pctOf(night)}%` : '–'}</span>
              <span className="sr-only">{night ? tr('{date}: {hours}, {pct} del objetivo, despertar a las {time}', { date: fmtDate(fromKey(key), { weekday: 'long', day: 'numeric' }), hours: hoursText(night.durationHours), pct: pct(pctOf(night)), time: show(wallOf(night.wakeTime, zoneOf(night)).time) }) : cut ? tr('{date}: antes de empezar de 0', { date: fmtDate(fromKey(key), { weekday: 'long', day: 'numeric' }) }) : tr('{date}: sin registro', { date: fmtDate(fromKey(key), { weekday: 'long', day: 'numeric' }) })}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs muted">{tr('Horas por noche y % de tu objetivo. La franja es lo habitual para tu edad: de {min} a {max} h.', { min, max })}</p>
      </section>
      {w.logged > 0 && (
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[[tr('Promedio por noche'), hoursText(w.avg)], [tr('Del objetivo'), pct(w.pct)], [tr('Hora de despertar'), w.spread === null ? '–' : tr('± {n} min', { n: w.spread })], [tr('Noches cortas'), tr('{n} de {total}', { n: w.short, total: w.logged })]].map(([k, v]) => (
            <div key={k} className="card px-3 py-2.5"><dt className="text-xs muted">{k}</dt><dd className="mt-0.5 font-medium tabular-nums">{v}</dd></div>
          ))}
        </dl>
      )}
      <details className="text-sm">
        <summary className="min-h-9 cursor-pointer rounded text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">{tr('Cómo se califica')}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs muted">
          <li>{tr('Hacen falta {n} noches o más de los últimos 7 días.', { n: MIN_NIGHTS })}</li>
          <li>{tr('Déficit: el promedio no llega a {min} h, o más de la mitad de las noches fueron cortas.', { min })}</li>
          <li>{tr('Irregular: la hora de despertar varía más de {n} min en promedio, o hubo 3 noches cortas o más.', { n: UNEVEN })}</li>
          <li>{tr('Óptima: varía hasta {n} min, con una noche corta y una interrumpida como mucho.', { n: STEADY })}</li>
          <li>{tr('Estable: todo lo demás.')}</li>
          <li>{tr('Usa la base de tu edad, no tu objetivo: bajarlo no mejora la calificación. Los cortes los puso AtomDip para orientarte; no son un diagnóstico y no dan XP.')}</li>
        </ul>
      </details>
      {w.debt > 0 && <p className="text-xs muted">{trn(w.short, 'En la noche corta faltaron {hours} para llegar a la base.', 'Entre las {n} noches cortas faltaron {hours} para llegar a la base.', { hours: hoursText(w.debt) })}</p>}
    </div>
  )
}
