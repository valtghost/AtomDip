// Qué imagen propia se muestra (lógica pura): la guardada en este navegador o la de la cuenta.
//   rec: lo guardado aquí (store.js) · me: mi ficha pública, o null · uid: '' sin sesión · photoAt: cuándo cambió la foto fija
// -> 'local' (rec.blob) | 'remote' (falta descargar la de la ficha) | 'none' (la foto fija, o el degradado del tema)
export function chooseMedia({ kind, rec, me, uid, photoAt }) {
  const usable = rec && (!rec.owner || !uid || rec.owner === uid)
  // Un GIF solo vale con la foto fija con la que se guardó: si se cambió en otro dispositivo, manda la nueva.
  const local = usable && rec.blob && (kind === 'banner' || rec.photoAt === photoAt) ? 'local' : 'none'
  if (!me || (usable && rec.pending)) return local
  const name = me[kind]
  if (name) return usable && rec.file === name && rec.blob ? 'local' : kind === 'banner' || name.endsWith('.gif') ? 'remote' : 'none'
  return usable && rec.file ? 'none' : local // publicada antes y quitada desde otro dispositivo
}
