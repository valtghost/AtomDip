# AtomDip

Guía personal de hábitos con calendario. Muestra exactamente qué te toca hacer **hoy** y en qué días tienes programadas tus demás actividades (no todo se repite a diario).

- **Hoy**: hábitos programados para el día, marcar/desmarcar con un clic y barra de progreso.
- **Calendario**: vista mensual y semanal, con indicadores por día; al tocar un día ves y marcas sus hábitos.
- **Hábitos**: crear, editar y eliminar (nombre, meta opcional, color y frecuencia diaria o por días de la semana).
- **Finanzas**: ingreso fijo con días de pago automáticos, gastos fijos recurrentes, ingresos extra, gastos por categoría, método 50/30/20 y periodo quincenal o mensual (ver abajo).
- Modo oscuro por defecto con opción a modo claro, diseño responsivo.
- **PWA**: se puede instalar en el celular o el escritorio y funciona sin conexión.
- **Respaldo**: exporta e importa tus datos (hábitos y finanzas) como JSON desde la pestaña *Hábitos*.

Hecho con React + Vite + Tailwind CSS + lucide-react. Sin backend.

## Finanzas

Pestaña *Finanzas*, junto a *Hoy* y *Calendario*.

- **Periodo**: el selector inferior cambia entre **Quincenal** y **Mensual**. Mensual = mes calendario; quincenal = del 1 al 15 o del 16 al último día del mes. Con las flechas ves periodos anteriores o siguientes; *Actual* vuelve al de hoy.
- **Ingreso fijo**: se guarda como monto **mensual** (puedes escribirlo por quincena y se multiplica por 2).
  - *Sin días de pago* (modo clásico, como antes): cada quincena recibe la mitad del mensual y el mismo ingreso aplica a todos los periodos.
  - *Con días de pago* (programación automática): eliges 1 pago al mes (p. ej. día 30) o 2 pagos (p. ej. días 5 y 20). El monto mensual se reparte entre los días sin perder centavos (el último pago del mes se queda el resto): `S/ 1,500.00` en días 5 y 20 → `S/ 750.00` el 5 y `S/ 750.00` el 20. Cada pago se registra solo ese día como movimiento **Automático** y se suma al disponible. Tiene interruptor para pausar/activar, y se puede editar o eliminar (los pagos ya registrados se quedan en el historial).
- **Ingresos extra**: monto, fecha y descripción. Se suman al periodo según su fecha.
- **Gastos fijos**: alquiler, servicios, suscripciones… con nombre, monto, categoría (define su bloque del 50/30/20), día del mes, interruptor activar/pausar, editar y eliminar. El día indicado se registra solo un gasto **Automático** que descuenta del disponible y entra al historial y al 50/30/20.
- **Reglas de la programación automática** (ingreso fijo y gastos fijos):
  - *Fin de mes*: si el día no existe en el mes (29, 30 o 31 en meses cortos), se ejecuta el último día de ese mes (28 o 29 de febrero según el año).
  - *Fecha de inicio*: por defecto hoy. Si el día de este mes ya pasó, no se registra hacia atrás, salvo que elijas una fecha de inicio anterior.
  - *Puesta al día*: al abrir la app, al volver a la pestaña o al pasar la medianoche se registran los vencimientos pendientes desde la última fecha revisada hasta hoy (inclusive), cada uno con su fecha real, aunque la app lleve meses sin abrirse.
  - *Sin duplicados*: cada regla guarda la última fecha procesada y cada movimiento generado lleva su regla + fecha de ocurrencia como clave única, así que recargar, abrir dos pestañas o importar un respaldo no duplica nada.
  - *Editar* una regla solo afecta a los próximos movimientos (si corriges el monto de un gasto fijo cuyo cargo de hoy ya se registró, ese cargo conserva el monto anterior: edítalo en *Gastos del periodo*); *pausar* hace que lo que caiga durante la pausa no se registre (al reactivar se sigue desde hoy); *eliminar* conserva lo ya registrado. Los movimientos automáticos se pueden editar o borrar uno a uno y no se vuelven a generar.
- **Disponible** = ingreso fijo acreditado en el periodo + ingresos extra del periodo − gastos del periodo. En modo clásico, el ingreso fijo del periodo cuenta completo; con días de pago, solo los pagos que ya llegaron (los periodos anteriores al inicio de la programación siguen en modo clásico). Cada periodo es independiente: lo que sobra de una quincena no pasa a la siguiente.
- **Quincenal / Mensual con días de pago**: cada periodo muestra los pagos cuya fecha cae dentro de él. Con pagos los días 5 y 20, la 1.ª quincena (1–15) recibe el del 5 y la 2.ª (16–fin) el del 20; si ambos días caen en la misma quincena, esa quincena recibe los dos. Los periodos pasados muestran exactamente lo registrado.
- **50 / 30 / 20**: se calcula sobre el **ingreso esperado** del periodo = ingreso fijo (acreditado + pagos programados que aún faltan en el periodo) + ingresos extra. Así el presupuesto del mes no cambia según el día en que lo mires. Se reparte en Necesidades (50 %), Gustos (30 %) y Ahorro / Inversión (20 %); cada bloque muestra asignado, gastado y restante, y se marca en rojo suave si se excede. *Gastado* es solo lo ya cargado: un gasto fijo activo cuyo día aún no llega en el periodo aparece en su bloque como **Por cargar** (tramo rayado y más tenue en la barra) y el texto pasa a `Restan S/ X · S/ Y comprometidos`, donde X ya descuenta lo por cargar; si lo pendiente haría exceder el bloque, se avisa en rojo suave. El Total hace lo mismo con todos los gastos fijos pendientes. El **Disponible** no resta lo por cargar hasta que se registra el día del cargo. Lo que registras en categorías de ahorro cuenta como “gastado” de ese bloque (dinero apartado).
- **¿Me alcanza? (gastos fijos frente al ingreso)**: no hace falta esperar al día del cargo.
  - *Disponible proyectado* (bajo el Disponible actual): `Disponible actual − gastos fijos activos aún por cargar en el periodo`. Con días de pago y pagos que aún no llegan, también *Al cierre del periodo* = `Disponible actual + pagos de ingreso por llegar − gastos fijos por cargar` (igual al “libre” del Total del 50/30/20). El Disponible actual no cambia: sigue contando solo lo ya cargado. Si al cierre quedaría en negativo se avisa en rojo suave: `Tus gastos fijos superan tus ingresos del periodo en S/ X` cuando los fijos del periodo (cargados + por cargar) superan a ingreso + extras del periodo, o `al cierre te faltarían S/ X` si el faltante viene de otros gastos.
  - *Plan de gastos fijos* (sección **Gastos fijos**): total de fijos activos al mes frente al ingreso fijo mensual (con su %), y por bloque los fijos frente a lo asignado por el 50/30/20 mensual (`Necesidades: fijos S/ 7,000.00 de S/ 750.00 asignados · te excedes por S/ 6,250.00`). Los pausados no cuentan; los ingresos extra no entran (son irregulares). No depende de hoy ni de la fecha de inicio: es el régimen de cada mes.
  - *Quincenal*: además se muestra la quincena del periodo. Cada gasto fijo cuenta **entero en la quincena donde cae su día** (1–15 → 1.ª; 16–31 → 2.ª; 29–31 caen el último día del mes, siempre en la 2.ª); **no se reparte a la mitad**. El ingreso de cada quincena es el mismo del resumen: sin días de pago, la mitad del mensual; con días de pago, los pagos cuyo día cae en esa quincena (un único pago el día 30 deja la 1.ª quincena sin ingreso, y se avisa). El Disponible proyectado de una quincena solo resta los fijos cuyo cargo cae dentro de ella.
  - *Al crear o editar un gasto fijo*: el modal muestra, mientras escribes monto, día o categoría, cómo quedaría su bloque (`Con este gasto, Gustos quedaría en S/ 170.00 de S/ 450.00 al mes` o `te excedes por S/ Z`), el total de fijos frente al ingreso y, en vista quincenal, la quincena donde cae.
- **Gastos y categorías**: cada gasto tiene monto, fecha, descripción opcional y categoría. Las categorías se crean, renombran, colorean y asignan a un bloque; al cambiar el bloque, sus gastos lo siguen. Para eliminar una categoría con gastos o gastos fijos hay que moverlos antes a otra.
- **Historial**: filtros por rango (periodo, mes, 3 meses, año, todo o personalizado), tipo (gastos, ingresos extra, pagos de ingreso fijo o todo), bloque, categoría y búsqueda; resumen por categoría con total y porcentaje, y lista cronológica.
- **Moneda**: MXN por defecto, configurable con cualquier código ISO de 3 letras (botón de ajustes en la tarjeta de disponible, el mismo que el ingreso fijo y los días de pago). Solo cambia el formato: no hay conversión.
- Los montos se guardan en centavos (enteros) para evitar errores de redondeo.

## Animaciones

Cuatro animaciones de movimiento (solo `opacity`, `transform` y `filter`; no cambian colores, tamaños ni el diseño en reposo). Todo se ajusta en las variables de `:root` de la sección *Animaciones* de `src/index.css`:

| Animación | Qué hace | Variables |
| --- | --- | --- |
| **Crossfade** | Al cambiar de pestaña, el contenido viejo se desvanece mientras aparece el nuevo, en el mismo sitio. | `--dur` (velocidad), `--ease` |
| **Shared element** | Al editar un hábito, su título viaja de la fila al campo *Nombre* del modal (y vuelve al cerrar); el botón *Nuevo hábito* viaja a la cabecera del modal. Usa la View Transitions API; sin soporte se abre sin animar. | `--dur`, `--ease` |
| **Magnification** | Efecto lupa tipo dock en la barra de pestañas de escritorio: la pestaña más cercana al cursor crece más y sus vecinas menos. Solo con ratón. | `--mag-max` (crecimiento máximo, `0.2` = +20 %), `--mag-sigma` (ancho de la campana en px), `--mag-dur` (suavizado) |
| **Blur** | Al pasar el cursor o enfocar con teclado un hábito de la lista, los demás se desenfocan ligeramente. Solo con 2+ hábitos y en dispositivos con hover; con 2–3 hábitos usa el 60 % del desenfoque. | `--blur-amount`, `--blur-opacity`, `--blur-dur` |

Con `prefers-reduced-motion: reduce` las transiciones son casi instantáneas, la lupa se desactiva y el shared element se omite. Los paneles de pestaña que salen llevan `inert` y `aria-hidden`.

## Tus datos viven en tu navegador

Todo se guarda en `localStorage` del navegador y del dispositivo que uses. No hay servidor ni cuentas:

- Si borras los datos del sitio o usas otro navegador/dispositivo, no verás tus hábitos.
- Hábitos y finanzas se guardan en claves separadas (`atomdip:v1` y `atomdip:finance:v1`).
- Usa **Exportar respaldo** (pestaña *Hábitos*) para guardar un archivo `.json` y **Importar respaldo** para restaurarlo o pasarlo a otro dispositivo. El archivo se valida antes de aplicarse. Los respaldos antiguos (solo hábitos) siguen importando y no tocan tus finanzas; los respaldos de finanzas sin programación automática también siguen importando (se cargan sin días de pago ni gastos fijos).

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
│   ├── index.css                  # Tailwind, estilos base y animaciones (variables en :root)
│   ├── components/
│   │   ├── CrossfadePanels.jsx    # Crossfade entre pestañas
│   │   ├── TodayView.jsx          # Vista "Hoy"
│   │   ├── FinanceView.jsx        # Vista "Finanzas" (resumen, periodo, historial)
│   │   ├── finance/               # Modales y bloques de Finanzas (50/30/20, gastos, gastos fijos, categorías, historial)
│   │   ├── CalendarView.jsx       # Calendario mensual/semanal y detalle del día
│   │   ├── HabitList.jsx          # Lista de hábitos (marcar o gestionar)
│   │   └── HabitModal.jsx         # Crear/editar hábito
│   └── lib/
│       ├── useStore.js            # Estado, persistencia en localStorage, validación y respaldo
│       ├── useFinance.js          # Estado y persistencia de Finanzas
│       ├── finance.js             # Cálculos puros: dinero, periodos, 50/30/20, filtros, validación
│       ├── recurrence.js          # Programación automática: días de pago, gastos fijos, fin de mes, sin duplicados
│       ├── motion.js              # Shared element (View Transitions) y lupa de la barra de pestañas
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
