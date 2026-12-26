import { useMemo } from 'react'
import { Field } from '../finance/Modal.jsx'
import Select from '../Select.jsx'
import { linkBtn } from '../cloud/status.js'
import { countries, countryOf, isCountry, zonesOf } from '../../sleep/regions.js'
import { canonical, cityOf, deviceZone, isZone, offsetText, zoneOf } from '../../sleep/zone.js'
import { langOf, tr } from '../../lib/i18n.js'

// País y zona horaria, elegidos a mano. No se pide la ubicación: solo se propone la zona que ya dice el dispositivo.
// value: { country, zone }; zone '' = la del dispositivo · onChange({ country, zone })
export default function RegionPicker({ value, onChange }) {
  const device = deviceZone()
  const lang = langOf()
  const names = useMemo(() => countries(), [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const country = isCountry(value?.country) ? value.country : ''
  const zone = value?.zone || ''
  const now = Date.now()
  const same = (a, b) => a === b || canonical(a) === canonical(b)
  const zones = zonesOf(country).filter(isZone)
  const chosen = zone && (zones.find((z) => same(z, zone)) || zone)
  const list = chosen && !zones.includes(chosen) ? [chosen, ...zones] : zones
  const pickCountry = (c) => {
    const own = zonesOf(c).filter(isZone)
    onChange({ country: c, zone: own.length === 1 ? own[0] : own.find((z) => same(z, device)) || '' })
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tr('País o región')}>
          <Select value={country} onChange={pickCountry} options={[['', tr('Sin elegir')], ...names]} />
        </Field>
        <Field label={tr('Zona horaria')}>
          <Select value={chosen} onChange={(z) => onChange({ country, zone: z })} options={[['', tr('La del dispositivo ({city})', { city: cityOf(device) })], ...list.map((z) => [z, `${cityOf(z)} (${isZone(z) ? offsetText(now, z) : '?'})`])]} />
        </Field>
      </div>
      <p className="text-xs muted">{tr('En uso: {zone}.', { zone: `${zoneOf(value)}, ${offsetText(now, zoneOf(value))}` })}{!(zone && same(zone, device)) && <>{' '}<button type="button" className={`${linkBtn} min-h-9`} onClick={() => onChange({ country: countryOf(device) || country, zone: device })}>{tr('Usar la de este dispositivo')}</button></>}</p>
    </div>
  )
}
