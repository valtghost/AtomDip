import { useState } from 'react'
import { tr } from '../lib/i18n.js'
import { LANG_OPTIONS, setLang, useLang } from '../lib/useLang.js'
import { Segmented } from './finance/Modal.jsx'

// Ajustes › Idioma. Se aplica al elegir. Solo cambia lo que se ve: ningún dato guardado.
export default function LanguageSettings() {
  const lang = useLang()
  const [failed, setFailed] = useState(false)
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('Idioma')}</h3>
      <Segmented label={tr('Idioma')} options={LANG_OPTIONS} value={lang} onChange={async (id) => setFailed(!(await setLang(id)))} />
      {failed && <p className="text-sm text-danger" role="alert">{tr('No se pudo descargar ese idioma. Revisa tu conexión e inténtalo de nuevo.')}</p>}
      <p className="text-xs muted">{tr('Cambia los textos, las fechas y los números. Lo que escribiste (hábitos, notas, etiquetas) se queda igual. Se guarda solo en este navegador.')}</p>
      {lang !== 'es' && <p className="text-xs muted">{tr('El modo Local de Dipas solo entiende y responde en español. Los proveedores de IA responden en el idioma elegido.')}</p>}
    </section>
  )
}
