# AtomDip

Guía personal de hábitos con calendario. Muestra exactamente qué te toca hacer **hoy** y en qué días tienes programadas tus demás actividades (no todo se repite a diario).

- **Hoy**: hábitos programados para el día, marcar/desmarcar con un clic y barra de progreso.
- **Calendario**: vista mensual y semanal, con indicadores por día; al tocar un día ves y marcas sus hábitos.
- **Hábitos**: crear, editar y eliminar (nombre, meta opcional, color y frecuencia diaria o por días de la semana).
- Modo oscuro por defecto con opción a modo claro, diseño responsivo.
- **PWA**: se puede instalar en el celular o el escritorio y funciona sin conexión.
- **Respaldo**: exporta e importa tus datos como JSON desde la pestaña *Hábitos*.

Hecho con React + Vite + Tailwind CSS + lucide-react. Sin backend.

## Tus datos viven en tu navegador

Todo se guarda en `localStorage` del navegador y del dispositivo que uses. No hay servidor ni cuentas:

- Si borras los datos del sitio o usas otro navegador/dispositivo, no verás tus hábitos.
- Usa **Exportar respaldo** (pestaña *Hábitos*) para guardar un archivo `.json` y **Importar respaldo** para restaurarlo o pasarlo a otro dispositivo. El archivo se valida antes de aplicarse.

## Correr en local

Requisitos: Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev        # servidor de desarrollo en http://localhost:5173
```

Para probar la versión de producción (incluye el service worker / modo offline):

```bash
npm run build      # genera dist/
npm run preview    # sirve dist/ en http://localhost:4173
```

## Desplegar en GitHub Pages

El proyecto incluye el workflow `.github/workflows/deploy.yml`, que compila y publica automáticamente en cada push a `main`.

1. Crea un repositorio en GitHub (cualquier nombre sirve) y sube el código:
   ```bash
   git remote add origin https://github.com/<usuario>/<repo>.git
   git push -u origin main
   ```
2. En el repositorio ve a **Settings > Pages** y en **Build and deployment > Source** elige **GitHub Actions**.
3. Revisa la pestaña **Actions**: al terminar, la app estará en `https://<usuario>.github.io/<repo>/`.

Vite usa `base: './'` (rutas relativas), así que la app funciona con cualquier nombre de repositorio o subruta sin cambiar configuración.

## Estructura del proyecto

```
AtomDip/
├── .github/workflows/deploy.yml   # Build + publicación en GitHub Pages
├── public/
│   ├── manifest.webmanifest       # Manifiesto PWA
│   ├── sw.js                      # Service worker (caché de la app shell, offline)
│   └── icons/                     # Iconos de la app (SVG, 192, 512, maskable, apple-touch)
├── src/
│   ├── App.jsx                    # Layout, pestañas, tema, exportar/importar
│   ├── main.jsx                   # Punto de entrada; registra el service worker en producción
│   ├── index.css                  # Tailwind y estilos base
│   ├── components/
│   │   ├── TodayView.jsx          # Vista "Hoy"
│   │   ├── CalendarView.jsx       # Calendario mensual/semanal y detalle del día
│   │   ├── HabitList.jsx          # Lista de hábitos (marcar o gestionar)
│   │   └── HabitModal.jsx         # Crear/editar hábito
│   └── lib/
│       ├── useStore.js            # Estado, persistencia en localStorage, validación y respaldo
│       ├── useToday.js            # Fecha de hoy que se actualiza al pasar la medianoche
│       ├── habits.js              # Colores, frecuencia, hábitos de ejemplo
│       └── dates.js               # Utilidades de fechas
├── index.html
├── vite.config.js
├── tailwind.config.js
└── package.json
```

## Notas

- Tras desplegar una nueva versión, la app instalada se actualiza al recargarla con conexión (el HTML se pide a la red primero).
- La primera vez que se abre se crean hábitos de ejemplo: "Tomar 3L de agua" (diario), "Dibujar" (viernes) y "Jugar básquet" (sábados).
