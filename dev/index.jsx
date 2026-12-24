// Entrada del modo prueba. Solo la carga src/main.jsx en `npm run dev`; al compilar, devOnlyPlugin (vite.config.js) impide que entre.
// Va en su propia raíz de React, fuera de <App>: no recibe datos ni acciones de la app, así que no tiene con qué guardar ni publicar.
import { createRoot } from 'react-dom/client'
import ProfileLab from './ProfileLab.jsx'
import './lab.css'

const host = document.createElement('div')
host.id = 'profile-lab'
document.body.append(host)
createRoot(host).render(<ProfileLab app={document.getElementById('root')} />)
