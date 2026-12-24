# Contratos de datos y reglas

Fuente de verdad para Metas, Resumen anual, Monedas, Suscripciones, Notas y Diario. La lógica está hecha y probada en
`src/lib/`; la interfaz solo la llama. Fechas: siempre el día local (`toKey(new Date())`). Dinero: céntimos enteros.

## 1. Almacenamiento

| Clave de localStorage | Sección en la nube | Validador | Contenido nuevo |
|---|---|---|---|
| `atomdip:v1` | `habits` | `validateData` | `purged` |
| `atomdip:finance:v2` | `finance` | `validateFinance` | `fx` en movimientos y reglas, `sub` en gastos fijos, `purged` |
| `atomdip:stats:v1` | `stats` | `validateStats` | `goals` dentro de cada cierre |
| `atomdip:goals:v1` | `goals` | `validateGoals` | metas |
| `atomdip:notes:v1` | `notes` | `validateNotes` | notas y diario |
| `atomdip:years:v1` | `years` | `validateYears` | resúmenes anuales guardados |

- `SCHEMA` = 10. **No hay que volver a ejecutar `supabase/schema.sql`** si ya se ejecutó: guarda un solo `jsonb` y no cambia.
  Una app antigua se detiene al ver la 10 y la tabla le impide sobrescribirla.
- Migración: todo campo nuevo es opcional. Lo guardado antes se lee igual, sin convertir ni reescribir montos, y no cuenta
  como cambio al sincronizar.
- Unión: Metas, Notas y diario, Resúmenes y Estadísticas se unen solos. Hábitos, Finanzas y Dipas preguntan si
  cambiaron en los dos lados.
- Respaldo: incluye todo menos claves de IA y conversaciones. Al importar, Hábitos y Finanzas se reemplazan (con aviso);
  Metas, Notas, Diario y Resúmenes se unen.

## 2. Metas (`goals.js`, `useGoals.js`)

`{ id, title, points 1-10, targetDate, createdAt, state: open|done|dropped, on, at }`. Máximo 30 abiertas.

- **Fecha límite inmutable**: fecha, creación y puntos están escritos en el `id` y se leen siempre de ahí. Ni la pantalla,
  ni un respaldo, ni la sincronización los pueden cambiar. No existe función para editar una meta. (Quien altere el `id` a mano
  crea otra meta; la original sigue.)
- Cumplida hasta el día límite incluido: suma sus puntos una vez al marcador. No sube la nota.
- Vencida: desde el día siguiente, resta sus puntos de la nota **de cada ciclo mensual** que termine sin cumplirla.
  Cumplirla tarde detiene la resta desde ese ciclo y no suma.
- Abandonada: resta una vez, en el ciclo en que se abandona. Eliminar solo se puede el mismo día en que se creó.
- Tope: 30 puntos por ciclo entre todas. Si el ciclo no tiene hábitos, no hay nota que bajar, pero el marcador sí cuenta.
- Marcar es siempre con fecha de hoy; deshacer, solo ese mismo día. Los cierres guardados no se reescriben.

## 3. Monedas (`fx.js`)

- `amount` es **siempre** el monto en moneda base. Si fue en otra: `fx: { amount, currency, rate }`, con `rate` = unidades de
  base por 1 de la otra, × 100 000 000. `amount` = conversión redondeada al céntimo. Queda congelado en la operación.
- Sumas, bloques, cierres y nota usan `amount`: no hay que consolidar nada aparte. `byCurrency()` da el desglose original.
- El tipo lo escribe el usuario. Se puede proponer el último que usó (`lastRate`, con su fecha a la vista); nunca otro.
- Automáticos: copian el tipo de su regla con `est: true` («por confirmar»). Cambiar la regla no toca lo ya cargado.
- Cambiar la moneda base: libre sin montos; con montos, solo como corrección de etiqueta y confirmándolo; bloqueado si hay
  algún `fx` o un año archivado. Nunca convierte.
- Cuenta nueva: moneda obligatoria. Se aplica si no hay montos en el navegador; si los hay, manda la suya. Una cuenta que
  ya existe conserva la de la nube. Sin cuenta: PEN por defecto.

## 4. Suscripciones (`subs.js`)

Son gastos fijos con `sub: { cycle: 'monthly' }` o `{ cycle: 'yearly', month: 1-12 }`. Mismo cargo automático y mismas
reglas. La anual cuenta 1/12 al mes en el plan y se cobra entera en su mes.

## 5. Notas y diario (`notes.js`, `useNotes.js`)

- **Sin cifrar.** Un cifrado con clave derivada exigiría otra contraseña cuya pérdida borra las notas, y la app no puede
  protegerlas de quien ya usa el navegador. No llamarlo «bóveda» ni «seguro»; mostrar `PRIVACY` donde se escriben.
- Nunca llegan a Dipas ni a un proveedor de IA (hay un test que lo vigila).
- Diario: solo se escribe la entrada de hoy. Las notas se editan siempre.
- Si dos dispositivos editan la misma nota, quedan las dos versiones; en el diario se juntan los textos.
- Límites: 300 notas, 10 000 caracteres por nota, 4 000 por entrada, 300 KB y 500 KB en total. Al llegar, error; no recorta.

## 6. Resumen anual y archivado (`years.js`, `purge.js`, `yearActions.js`)

Archivar **borra** el historial del año. Es la única excepción a «lo que pasó no se modifica». Nunca es automático.

1. Desde el 31 de diciembre: ver el resumen y descargar `atomdip-anual-AAAA.json` (respaldo completo, se puede importar).
2. Desde el 6 de enero, con todos los meses cerrados: elegir ese archivo **desde el disco** y escribir `BORRAR AAAA`.
3. `purge()` comprueba que el archivo contiene idéntico todo lo que se va a borrar. Si falta algo o cambió, no borra nada.

- **Se borra**: marcas, recaídas y ocurrencias, eventos de un día, versiones antiguas de hábitos, y movimientos.
- **Se conserva**: hábitos, reglas fijas, suscripciones, etiquetas, cierres, resúmenes, rachas y máximas, metas, notas,
  diario y conversación.
- **Corte**: 31 de diciembre. Con día de cierre propio, Hábitos corta el día antes del ciclo de enero y Finanzas, el fin del mes
  anterior a ese ciclo, para no dejar nada a medias.
- **Marca** `purged { to, at, digest, streak, best, quits, prev }`: mantiene rachas y descarta cualquier dato anterior.
- **Otros dispositivos**: sin cambios propios, reciben el archivado. Con cambios en el año borrado que no estaban en el
  archivo, no se borran: se pregunta. Si se archivó mientras la nube tenía cambios no vistos, el archivado se anula solo.
- Con sesión hay que estar sincronizado para archivar. `restore()` lo deshace con el mismo archivo.
- Las copias locales (Ajustes) pueden conservar el detalle: no se borran solas.

## 7. Seguridad

- React escapa todo el texto; no hay `dangerouslySetInnerHTML`. Mantenerlo: notas y diario se muestran como texto plano.
- No hay exportación CSV. Si se añade, anteponer `'` a celdas que empiecen por `= + - @`, tabulador o retorno.
- RLS: cada cuenta solo lee y escribe su fila; sin sesión no hay acceso.
- `buildDoc` es la lista blanca de lo que sube. Un campo nuevo no sube hasta añadirlo ahí y a su validador.
- No se puede impedir que otra página incruste la app (GitHub Pages no permite esa cabecera).

## 8. Fase 2: interfaz

Ya conectado en `App.jsx`: `goals`, `notes`, `years`, `cloud.year`, respaldos y sincronización. Falta pasarlos a las vistas.
Las acciones devuelven `{ ok, error? }`: mostrar `error` y no cerrar el formulario si `ok` es falso.

- [ ] **Metas** (dentro de Hábitos o Estadísticas, sin pestaña nueva): crear con `goals.create`; cumplir, abandonar (con confirmación que
      diga los puntos que resta), deshacer (`canReopen`) y eliminar (`canRemove`). Avisar al crear que la fecha no se podrá cambiar.
      Marcador con `goalScore`.
- [ ] **Estadísticas**: mostrar `metrics.goalPenalty` y `metrics.goals`, y `closing.goals` en los cierres guardados.
- [ ] **Resumen anual** (en Estadísticas): `cloud.year.view(year)`; descargar con `cloud.year.file(year)` + `downloadJson`. Mostrar
      `status.missing` como lista de meses por cerrar. Selector de archivo, texto `confirmText(year)`, qué se borra (`status.counts`) y
      qué no. Botón de recuperar: `cloud.year.restore(texto)`. Avisar que se cierren otras pestañas y ofrecer ir a las copias locales.
      Si `view().summary` viene de un año archivado (`archivedIn`), decirlo.
- [ ] **Días archivados** en Calendario e Historial de Finanzas: «Archivado», no «sin datos». Usar `purged.to` de `useStore` y de `finance`.
- [ ] **Otra moneda** en movimientos y reglas fijas: moneda, monto original, tipo (`parseRate`, `lastRate`) y equivalente
      (`convert`). Guardar `{ fx: { amount, currency, rate } }` sin `amount`; `fx: null` para volver a la base. Límite de fecha: `dateError`.
- [ ] **Tipos por confirmar**: `pendingRates(finance)` y guardar `confirmRate(x, rate)` con `saveExpense` o `saveIncomeMovement`.
- [ ] **Listas**: mostrar el monto original junto al convertido (`moneyOf`). Desglose con `byCurrency` si hay más de una.
- [ ] **Suscripciones** en Finanzas: `subscriptions(finance, today)`, `subError`, `cycleLabel`; guardar con `saveFixedExpense` y `sub`. En Gastos
      fijos, sumar con `monthlyAmount` para no contar una anual entera cada mes.
- [ ] **Notas y diario**: `notes.saveNote`, `deleteNote` (con confirmación), `saveEntry(hoy, …)`, `sortedNotes`, `usage`, `PRIVACY`. Días pasados, solo lectura.
- [ ] **README**: «Moneda» (línea 80, ya no es cierta), estructura de carpetas, y las secciones nuevas.
- [ ] Código muerto, barra sin pestañas nuevas, y confirmación previa de Dipas intacta. No dar a Dipas acceso a metas, notas ni diario.

## 9. Fase 3: casos límite

- Fechas: 31 dic, 5 y 6 ene, 29 feb, cambio de día con la app abierta, cierre 1, 15, 28 y último.
- Archivado: archivo de otro año, truncado o editado; año sin datos; solo Finanzas o solo Hábitos; segundo archivado y recuperar después.
- Divisas: tipo con coma, punto o ambiguo; montos mínimos y máximos; editar la descripción sin perder `fx`; editar el monto y perderlo.
- `quit_strict` y `quit_limit`: racha limpia y mejor marca a través del corte; límite prorrateado en el primer ciclo.
- Metas: vencer hoy frente a ayer, abandonar ya vencida, tope de 30, cambio de año.
- Formularios: que un `{ ok: false }` no cierre ni pierda lo escrito.
