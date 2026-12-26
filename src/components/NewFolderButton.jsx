import { FolderPlus } from 'lucide-react'
import { tr } from '../lib/i18n.js'

// Pareja de «Nuevo hábito» (App.jsx): misma altura, relleno, letra e imán; con contorno en vez de fondo, por ser la acción secundaria.
// compact: solo el icono en pantallas estrechas, como él.
export default function NewFolderButton({ onClick, compact }) {
  return (
    <button type="button" data-magnet onClick={onClick} aria-label={tr('Nueva carpeta')} title={tr('Nueva carpeta')} className="btn-outline flex shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium">
      <span className="flex items-center gap-1.5"><FolderPlus size={16} strokeWidth={2.25} /><span className={compact ? 'hidden md:inline' : ''}>{tr('Nueva carpeta')}</span></span>
    </button>
  )
}
