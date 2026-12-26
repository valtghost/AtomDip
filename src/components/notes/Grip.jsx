import { GripVertical } from 'lucide-react'
import { justDragged, startDrag } from '../../lib/drag.js'
import { blockName } from '../../lib/schedule.js'
import { useFmtTime } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

// Asa para arrastrar un texto a una hora del Calendario. Un toque sin mover abre «Programar a las…». Es solo para el puntero: con teclado o lector
// de pantalla está el botón «Programar a las…» de al lado, que hace lo mismo.
// text(): lo que se programa, leído al empezar · plan: usePlan más toCalendar (App)
export default function Grip({ plan, text, className = '' }) {
  const show = useFmtTime()
  return (
    <span data-grip aria-hidden="true" title={tr('Arrastra a una hora del Calendario')}
      onPointerDown={(e) => startDrag(e, { text: () => blockName(text()), onStart: plan.toCalendar, onSlot: plan.schedule, onDay: (t, date) => plan.ask({ text: t, date }), show })}
      onClick={() => { if (!justDragged()) plan.ask({ text: text() }) }}
      className={`grip grid h-11 w-9 shrink-0 place-items-center rounded-lg muted hover:bg-slate-100 dark:hover:bg-ink-700 ${className}`}>
      <GripVertical size={18} />
    </span>
  )
}
