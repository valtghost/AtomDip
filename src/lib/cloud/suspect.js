// Marca que los datos locales se reiniciaron por estar dañados. Mientras exista, la sincronización
// pregunta en vez de subir ese estado vacío a la nube.
export const SUSPECT_KEY = 'atomdip:sync:suspect'
export const markSuspect = () => { try { localStorage.setItem(SUSPECT_KEY, '1') } catch {} }
