import { useId } from 'react'
import { FileUp } from 'lucide-react'
import { tr } from '../lib/i18n.js'

// Archivo del disco con el aspecto de la app. El <input type="file"> real está dentro, invisible y a todo el ancho: conserva su diálogo,
// arrastrar y soltar, el teclado y el lector de pantalla.
export default function FilePicker({ label, file, accept, onPick }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs muted">{label}</label>
      <div className="relative flex min-h-11 items-center gap-2.5 rounded-lg border border-slate-300 px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-accent/60 hover:border-slate-400 dark:border-ink-600 dark:hover:border-slate-500">
        <FileUp size={16} className="shrink-0 muted" aria-hidden="true" />
        <span className={`min-w-0 flex-1 truncate ${file ? '' : 'muted'}`} aria-hidden="true">{file ? file.name : tr('Ningún archivo elegido')}</span>
        <span className="shrink-0 text-xs font-medium text-accent" aria-hidden="true">{file ? tr('Cambiar') : tr('Elegir archivo')}</span>
        <input id={id} type="file" accept={accept} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={(e) => onPick(e.target.files?.[0] || null)} />
      </div>
    </div>
  )
}
