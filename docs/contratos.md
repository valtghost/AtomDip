# Contratos de datos y reglas

Fuente de verdad para Metas, Resumen anual, Monedas, Pagos recurrentes, Notas, Diario, Inversiones y Deudas. La lógica está hecha y probada en
`src/lib/`; la interfaz solo la llama. Fechas: siempre el día local (`toKey(new Date())`). Dinero: céntimos enteros.

## 1. Almacenamiento

| Clave de localStorage | Sección en la nube | Validador | Contenido |
|---|---|---|---|
| `atomdip:v1` | `habits` | `validateData` | `purged` |
| `atomdip:finance:v2` | `finance` | `validateFinance` | `fx` en movimientos y reglas, `sub` en gastos fijos, `currencySet`, `rates`, `purged`, `investmentId` en ingresos extra, `debtId` en gastos, y en los de `savings`, `subtype`, `fund`, `goalId` e `investmentId` (sección 15); `pyramid` (sección 19) |
| `atomdip:stats:v1` | `stats` | `validateStats` | `goals` y `advice` dentro de cada cierre |
| `atomdip:goals:v1` | `goals` | `validateGoals` | metas |
| `atomdip:notes:v1` | `notes` | `validateNotes` | notas (con `tags` y `day`) y diario |
| `atomdip:years:v1` | `years` | `validateYears` | `summaries` (años borrados), `open` (años reabiertos), `seen` (avisos vistos) |
| `atomdip:investments:v1` | `investments` | `validateInvestments` | inversiones, sin sus retornos |
| `atomdip:debts:v1` | `debts` | `validateDebts` | deudas, sin sus abonos (sección 13) |
| `atomdip:food:v1` | `food` | `validateFood` | peso, objetivo e insumos por día con su meta (sección 18) |
| `atomdip:sleep:v1` | `sleep` | `validateSleep` | objetivo, alarmas y noches (sección 26) |
| `atomdip:profile:v1` | `profile` | `validateProfile` | foto, nombre y lo ya ganado: `badges`, `xp`, `goals`, `focus` (sección 12); `region` (sección 26) |

- `SCHEMA` = 23. **Por `SCHEMA` no hay que volver a ejecutar `supabase/schema.sql`**: guarda un solo `jsonb` y no cambia (por una
  insignia nueva, sí: sección 14). Una app antigua se detiene al ver la 23 y la tabla le impide sobrescribirla.
- Todo campo nuevo es opcional y solo se escribe si tiene contenido. Lo publicado antes se lee igual, sin convertir montos,
  y no cuenta como cambio al sincronizar.
- Unión: Metas, Notas y diario, Años, Inversiones, Deudas, Alimentación, Sueño, Perfil y Estadísticas se unen solos. Hábitos, Finanzas y Dipas preguntan si cambiaron en
  los dos lados.
- Respaldo: todo menos claves de IA y conversaciones. Al importar, Hábitos y Finanzas se reemplazan (con aviso); Metas,
  Notas, Diario, Años, Inversiones, Deudas, Alimentación, Sueño y Perfil se unen. Nunca cambia la marca de corte (sección 17).

## 2. Metas (`goals.js`, `goalLinks.js`, `useGoals.js`)

`{ id, title, type: 'habits', links: [{ id, name }] }` o `{ …, type: 'saving', saving: { amount, tag? } }`, más
`{ targetDate, createdAt, state: open|done|dropped, on, at }`. De 1 a 5 hábitos. Máximo 30 abiertas.

- **Fecha límite inmutable**: va escrita en el `id` y se lee siempre de ahí. Ni la pantalla, ni un respaldo, ni la nube, ni
  una unión la cambian. (Quien altere el `id` a mano crea otra; la original sigue.)
- **Corregir, solo el día en que se creó** (`editGoal`, hoy solo desde Dipas): título, monto y fecha límite. Equivale a eliminarla y crearla otra vez, que ese día ya se podía, y aún no ha dado puntos.
  Otra fecha límite da otro `id`: no se permite con ahorros vinculados ni si es la del fondo de emergencia. **Desde el día siguiente, nada**: rebajar el monto o el título regalaría los +100, y posponer evitaría el −10. Los hábitos vinculados no se corrigen.
- **Se cumple**: la de hábitos la marca el usuario, solo con fecha de hoy. La de ahorro se cumple **sola** el día en que lo
  registrado en Ahorro / Inversión desde que se creó (de su etiqueta, si tiene) llega al monto; nadie la marca a mano.
  `resolveGoals` lo calcula y no se guarda: si se corrige un movimiento, se corrige la meta.
- **A tiempo** (día límite incluido): +100 al perfil, una vez. No sube la nota del mes.
- **Vencida**: −10 puntos porcentuales **solo en el ciclo que contiene la fecha límite**, aunque siga pendiente o se cumpla
  tarde (0 puntos). La de hábitos resta de la nota de Hábitos y la de ahorro, de la de Finanzas. Tope: 30 por nota y ciclo.
  Si ese ciclo no tiene nota, no hay de dónde restar; el marcador la cuenta como fallada.
- **Sin atajos**: abandonarla solo quita los avisos, su fecha límite resta igual. Eliminar solo se puede el día en que se
  creó. Deshacer, solo el mismo día en que se marcó. Los cierres guardados no se reescriben.
- **Vínculo por id**: renombrar o editar el hábito no lo rompe. Si se elimina, la meta y su fecha siguen y el hábito sale con su
  último nombre como eliminado. Un evento de un día no se puede vincular.
- **Puntaje de constancia** (0 a 100): promedio de las notas de los últimos 6 meses cerrados de Hábitos (si no hay, los de
  Finanzas; si no, la nota en curso) + 5 por meta cumplida a tiempo en los últimos 12 meses, hasta +20. Sin notas, `null`.
- **Aviso**: `goalAlerts` da las metas activas con un hábito vinculado que falló en los últimos 7 días (lo pendiente de hoy
  no es un fallo), con el texto de lo que cuesta.
- **Dipas** recibe `metas_activas` (5 como mucho, sin montos), puntos y constancia. No marca hábitos; cumplir, corregir, reabrir, abandonar o eliminar una meta va por `propose_goal_change` (sección 31).
- **Dipas crea** (`dipas/goaling.js`, `propose_goal`, tarjeta `goal`): `goalGuard` rechaza montos y fechas que el usuario no dijo; `goalError` se aplica al proponer y otra vez al confirmar, y
  crea `useGoals.create`, la misma acción que la pantalla. Local usa la misma herramienta (`local/goal.js`). El proxy no cambia: no filtra nombres de herramientas.

## 3. Monedas (`fx.js`)

- **Moneda base obligatoria**: `finance.currencySet`. Mientras `needsBaseCurrency(finance)` sea cierto, `useFinance` rechaza
  cualquier movimiento o regla con `{ ok: false, need: 'currency' }`. A quien ya tenía montos no se le pregunta. Al crear una
  cuenta se elige en el registro y ya cuenta como elegida.
- `amount` es **siempre** el monto en moneda base. Si fue en otra: `fx: { amount, currency, rate }`, con `rate` = unidades de
  base por 1 de la otra, × 100 000 000. Queda congelado en la operación. `moneyOf(x, base)` lo da como
  `{ amount, currency, exchangeRateToBase, baseAmount }`. Se guarda así, y no con los cuatro campos, para no repetir
  datos que podrían contradecirse ni reescribir lo publicado.
- 50/30/20, cierres, notas y metas usan `amount` (base) con el tipo guardado: nunca se mezclan divisas. El saldo por divisa es
  aparte: `balances(finance, { start, end })` -> `[{ currency, in, out, net, baseIn, baseOut, baseNet }]`.
- **Tipo de referencia** a mano: `finance.rates[USD] = { rate, at }` con `fin.setReferenceRate(moneda, rate | null)`. Solo rellena
  operaciones nuevas. `suggestRate` propone ese y, si no hay, el último usado. La app nunca inventa ni busca un tipo.
- Automáticos: copian el tipo de su regla con `est: true` («por confirmar»). Cambiar la regla no toca lo ya cargado.
- Cambiar la moneda base: libre sin montos; con montos, solo como corrección de etiqueta y confirmándolo; bloqueado si hay
  algún `fx` o un año borrado. Nunca convierte. Quita los tipos de referencia, que eran hacia la anterior.

## 4. Pagos recurrentes (`subs.js`)

Una sola lista, `finance.fixedExpenses`. El tipo se deduce de `sub` y se cambia al editar: sin `sub` es **Fijo** (obligaciones y
servicios base) y con `sub`, **Suscripción** (membresías y apps). No hubo migración: lo guardado conserva su tipo. Una suscripción lleva `sub: { cycle: 'monthly' }` o `{ cycle: 'yearly', month: 1-12 }`. Mismo cargo
automático y mismas reglas. La anual cuenta 1/12 al mes y se cobra entera en su mes.

- `recurringList(finance, today, 'all' | 'fixed' | 'sub')`: la lista filtrada, por próxima fecha.
- `fixedPayments(finance, today)` -> `{ monthly, fixed, subs, subsYearly, byBlock, by, active, upcoming }`: comprometido al mes, en base.
- El **total comprometido** de la vista suma además `debtCommitment(...)` en su propia línea, «Cuotas de deudas». Las cuotas nunca están en
  `fixedExpenses`; las deudas de un solo pago no cuentan, porque no son mensuales.
- `upcomingCharges(finance, today)`: cobros desde 3 días antes y el mismo día. Pausados, no.

## 5. Notas y diario (`notes.js`, `useNotes.js`)

- **Sin cifrar.** No llamarlo «bóveda segura»; mostrar `PRIVACY` donde se escriben.
- **Notas**: hasta 5 etiquetas de 24 caracteres; `noteTags`, `searchNotes(state, { query, tag })` (sin tildes ni mayúsculas).
  **Nunca** llegan a Dipas ni a un proveedor de IA.
- **Nota de un día** (`day`, `SCHEMA` 22): opcional, solo se fija al crearla y solo con hoy o una fecha futura; después no cambia. La nota se edita siempre, también pasado su día. `notesOn(state, day)` las lista en el Calendario.
- **Diario**: `{ good, adjust, at }`, dos líneas de hasta 280 caracteres (`QUESTIONS`), opcionales. Solo se escribe el de hoy.
- **Diario y Dipas**: `App` pasa `recentDiary` (7 días, 5 entradas, 200 caracteres por línea, claves tapadas) a `useDipas`. Va
  en el prompt como datos, no instrucciones, y solo en turnos de IA: no en Local, ni en búsquedas web, ni con voz o fotos.
  `lib/dipas` no importa `notes.js`; hay tests que lo vigilan.
- El aviso del Gemini compartido tiene versión (`NOTICE` en `history.js`): quien lo aceptó antes lo vuelve a ver una vez. Si
  cambia lo que se envía, súbela.
- Si dos dispositivos editan la misma nota, quedan las dos versiones; en el diario se juntan los textos.
- Límites: 300 notas, 10 000 caracteres por nota, 300 KB y 500 KB en total. Al llegar, error; no recorta.

## 6. Cierres mensuales (`stats.js`, `financeStats.js`)

`stats.closings[YYYY-MM]` y `stats.financeClosings[YYYY-MM]`. Además de nota, racha y detalle, cada cierre guarda:

- `goals: [{ title, state, points }]`: metas cumplidas o falladas en ese ciclo.
- `advice: [{ name, kind, reason, steps, health? }]`: áreas flojas y consejos generados en ese momento. `[]`: nada flojo.

En un cierre antiguo esos campos **no existen** (`undefined`): no mostrar la sección; nunca calcularla ahora.

## 7. Resumen anual y archivado (`years.js`, `yearArchive.js`, `yearReport.js`, `useYears.js`)

| Fecha | Qué pasa |
|---|---|
| 31 dic | Se abre el resumen solo, una vez (`prompt.show`) |
| 31 dic a 5 ene | Aviso para descargarlo (`notice: 'download'`, `daysLeft`), hasta que se descarga |
| Desde 6 ene | El detalle del año queda archivado; aviso una vez (`notice: 'archived'`) |

- **Archivar no mueve ni borra nada.** Se deduce de la fecha: `archive.hidden(sección, fecha)` dice qué no se muestra, y
  `useFinance` rechaza cambios en esas fechas. No hay proceso que ejecutar, así que no puede fallar a medias, no ocupa más
  espacio (navegador, nube ni respaldos), es idempotente, dos dispositivos coinciden y un reloj adelantado se corrige solo.
  Abrir la app semanas o años después da lo mismo; pasados 90 días ya no se abre ni avisa nada solo.
- Notas, rachas, saldos, metas y resumen se calculan con **todo**. Solo las listas usan `visibleFinance`.
- `setOpen(year, true)` reabre un año entero; `false` lo archiva otra vez. Se sincroniza; gana la última acción.
- **Corte**: 31 de diciembre. Con día de cierre propio, el ciclo de enero queda entero a la vista (`cutsOf`).
- Siguen a la vista: preferencias, moneda, hábitos, reglas fijas, cierres, resúmenes, metas, notas y diario.
- Una app anterior sigue mostrando el detalle; no pierde ni daña nada.
- **Resumen**: `closeness` (0 a 100) = 60 % promedio de Hábitos, 20 % metas a tiempo, 20 % promedio de Finanzas; lo que no
  tenga datos no cuenta. Un mes sin cerrar usa la nota calculada y lleva `live: true`. `yearVerdict(s)` da veredicto y
  consejos sin IA.
- **Descarga**: `file(year)` (JSON, respaldo completo, incluye notas y diario) y `report(year)` (HTML imprimible, sin notas ni
  diario, con todo escapado, sin scripts y con CSP propia).

### Borrar un año (`purge.js`): opcional, a mano y para siempre

Desde el 6 de enero, con todos los meses cerrados (y sincronizado, si hay sesión): elegir **desde el disco** el JSON
descargado y escribir `BORRAR AAAA`. Si al archivo le falta algo de lo que se borraría, no se borra nada. `restore()` lo deshace
con el mismo archivo. La marca `purged { to, at, digest, streak, best, quits, saved, returns, payments, prev }` mantiene rachas, metas de ahorro, retornos de inversiones y abonos a deudas.
Un cambio de otro dispositivo en ese año que no estaba en el archivo no se borra: se pregunta.

## 8. Seguridad

- React escapa todo el texto; no hay `dangerouslySetInnerHTML`. Mantenerlo. El único HTML que se genera es `yearReport`:
  todo dato pasa por `esc()`.
- No hay exportación CSV. Si se añade, anteponer `'` a celdas que empiecen por `= + - @`, tabulador o retorno.
- RLS: cada cuenta solo lee y escribe su fila; sin sesión no hay acceso.
- `buildDoc` es la lista blanca de lo que sube. Un campo nuevo no sube hasta añadirlo ahí y a su validador.

## 9. Inversiones (`investments.js`, `prices.js`, `useInvestments.js`, `usePrices.js`, `dipas/investing.js`)

Subvista de Finanzas. Describe lo que pasó con cifras: sin consejos, pronósticos ni promesas.

`{ id, name, assetType: crypto|gold|equity|custom, symbol?, quantity?, buyUnitPrice?, unit?: oz|g, buyDate, costBasis, buyCurrency, fxRateAtBuy,
baseCurrency, displayCurrency, manual?, status: active|closed, closedAt, finalSettlement, createdAt, at, coreAt, statusAt, priceAt }`

- `costBasis`: céntimos de `buyCurrency`. `quantity`, precios y tipos: enteros × 1e8 (`parseScaled`, `scaledText`; `parseRate` para tipos).
- `buyUnitPrice` (× 1e8, en `buyCurrency`, por unidad, onza o gramo según `unit`): precio de mercado en la fecha de compra, o el pagado que escribió
  el usuario. Congelado e informativo: el resultado sale siempre de `costBasis`. Cae al cambiar activo, unidad, fecha o moneda sin dar otro.
- **`returns[]` no se guarda**: un retorno ES un ingreso extra con `investmentId`. `returnsOf(finance, id)` da la lista. Editar o borrar
  el ingreso cambia el retorno, y sincronizar dos veces no lo duplica.
- **50/30/20**: un retorno cuenta en la base del presupuesto, como todo ingreso extra. Hay que decirlo en pantalla: hasta
  recuperar el costo es capital que vuelve, no ganancia.
- **Compra**: no crea un gasto. `create(draft, { expense: true })` lo registra en Ahorro / Inversión, etiqueta «Inversión», con id fijo
  `buy.<id>`. Ofrecerlo sin marcar: si la compra ya está en Gastos, se contaría dos veces. Nace como Inversión: suma a una meta
  de ahorro solo si pide esa etiqueta (sección 15). `edit` corrige ese gasto a la vez.
  `create` acepta `id` (uno por formulario): repetir la llamada con el mismo id no crea ni descuenta otra vez. `tag`: etiqueta del gasto.
- **Corregir**: costo, fecha, cantidad, símbolo y moneda, solo activa y nunca con una compra posterior a un retorno. Terminada: solo
  nombre y moneda de consulta.
- **Terminar**: resultado = retornos + venta − costo, en moneda principal, congelado en `finalSettlement { cost, returned, proceeds,
  result, recorded }`. La venta entra como ingreso extra vinculado con id fijo `settle.<id>` (`record: false` si ya estaba
  registrada como ingreso suelto). Sus ingresos quedan bloqueados hasta `reopen`, que quita el de la venta. `drift`: otro
  dispositivo cambió algo y las cifras ya no coinciden; avisar y ofrecer reabrir.
- **Eliminar** no toca Finanzas: quedan sus ingresos y el gasto de la compra, que sigue en Disponible, Historial y pirámide hasta que se borre.
- **Moneda principal**: con inversiones no se puede cambiar (`setCurrency` lo dice). Si un respaldo trae otra, `mismatch`: se ve, pero
  no suma en los totales.
- **Valor** = cantidad × precio. Sin cantidad, precio o tipo de cambio no hay valor, y `needs` dice qué falta. `rateNow` da tipo, fecha y origen:
  manda el que escribió el usuario; sin él, el automático o el último usado, el más nuevo. Ninguno cambia un tipo ya congelado.
- `displayCurrency` solo cambia lo que se ve: `exchange(centavos, desde, hacia, finance)`. `portfolio` siempre en la principal.
- **Archivar** un año no cambia nada. **Borrarlo** deja lo devuelto en `finance.purged.returns`, y recuperarlo no lo duplica. Una
  venta de un año borrado ya no se puede reabrir.
- **Unión** sola: datos, estado y precio a mano se eligen por separado. Importar o restaurar nunca quita inversiones.

### Precios

| Activo | Fuente | Límite publicado |
|---|---|---|
| Cripto | `api.coinbase.com/v2/prices/BTC-USD/spot` ([doc](https://docs.cdp.coinbase.com/coinbase-app/track-apis/prices)), sin clave, CORS | 10 000 por hora con clave; sin clave no lo publican |
| Un día pasado | Cripto: la misma con `?date=`. Metales: Frankfurter. Acciones: `time_series` de Twelve Data, ajustado por splits | |
| Oro, plata, platino, paladio | `api.gold-api.com/price/XAU` ([doc](https://gold-api.com/docs), [términos](https://gold-api.com/terms)), sin clave, CORS, en USD por onza | 6 por segundo; sin garantía de exactitud |
| Tipos de cambio | `api.frankfurter.dev/v2/rate/USD/PEN` ([doc](https://frankfurter.dev)), sin clave, CORS, con histórico y PEN (la v1 no lo tiene). Atribución agradecida, no obligatoria: está en la vista | sin cuota ni SLA; frena abusos |
| Acciones y ETF | `api.twelvedata.com` ([doc](https://twelvedata.com/docs/introduction)) con la clave gratuita del usuario, o `VITE_PRICES_URL`; si no, a mano | 8 créditos por minuto y 800 al día; uso no comercial, EE. UU. |
| Propio | A mano | |

- `VITE_PRICES_URL` (variable del repositorio `PRICES_URL`): `GET <url>/price?type=equity&symbol=VOO` → `{ symbol, price, currency, at? }`
  con CORS. Se fija al compilar, porque la CSP también. La clave del proveedor vive en ese servidor. `proxy/` no cambia.
- `atomdip:prices:v1` `{ on, terms, key, quotes, rates }` (`key`: la de Twelve Data; va en la cabecera `Authorization`, nunca en la dirección): solo en este navegador, ni nube ni respaldos; se borra al quitar los datos del dispositivo.
- `on: null` = aún no eligió: mostrar `PRICE_NOTICE` y preguntar. No sale ninguna petición hasta `setOn(true)`. `TERMS` sube si cambian los
  destinos, y quien aceptó el aviso anterior vuelve a elegir.
- Solo con la vista abierta y visible: caché de 10 min (tipos, 6 h), 1 min al forzar, de una en una, 20 por pasada y 7 acciones. El service worker
  no toca otros dominios.
- **Activo** (`assets.js`): tabla local; si no está, la lista pública de Coinbase (se descarga y se busca aquí, lo escrito no sale) o la búsqueda de
  Twelve Data (recibe lo escrito, solo con clave). Solo se detecta con una coincidencia exacta y única; si no, elige el usuario. `custom`: nada.
- **Compra** (`buying.js`): `priceAtBuy` da el precio por unidad en la fecha y moneda de compra; `unitsFor`, las unidades, como estimación editable. De
  un día pasado, precio y tipo de ese día, o `nopast`: nunca los de hoy ni el tipo manual. Metales por onza troy; en gramos se divide entre 31.1034768.
- `withRates(finance, prices)` añade `autoRates` solo para calcular: no se guarda, ni toca operaciones, 50/30/20 o cierres. `rateGap` avisa si el tipo
  manual se aleja más de 1 % del automático, porque esa diferencia parecería ganancia.
- Precisión: los precios son × 1e8, así que en monedas de menos de 0.00001 USD el redondeo pesa: 0,3 % en 0.000002 USD, y más cuanto menor sea el precio.
- Respuesta rara, enorme, lenta o de otro símbolo: se descarta y queda el último precio, con su hora.

### Dipas

`get_investments` (lee; 20 activas y 5 terminadas; precios ya guardados), `propose_investment_return` (tarjeta `income` con `investmentId`)
y `propose_close_investment` (tarjeta `investment`). Crear, corregir y eliminar: `propose_investment` (sección 31). Todo se revalida al guardar. El código impide
montos que el usuario no dijo, elegir entre varias y registrar el retorno como ingreso suelto. `NOTICE` 3: se vuelve a pedir la
aceptación del Gemini compartido, porque ahora puede leer inversiones. `NOTICE` 4: otra vez, porque ahora puede recibir el nombre. `NOTICE` 5: deudas. `NOTICE` 6: alimentación.

## 10. Fase de interfaz

Las acciones devuelven `{ ok, error?, need? }`: con `ok` falso, mostrar `error` y no cerrar ni vaciar el formulario.

Hecha: apertura y avisos de fin de año, tipos de referencia, primera configuración de moneda, saldo por divisa, pagos recurrentes
con alerta de cobro, etiquetas y búsqueda de notas, acceso rápido y aviso de metas en Hoy, e historial de resúmenes.

### Inversiones: hecha (`components/finance/Investments.jsx`, `InvestmentModals.jsx`, `ReturnLink.jsx`, `Outcome.jsx`)

Con `invest` (`useInvestments(fin)`, ya en `App.jsx`), pasar `invest` a `FinanceView`. `usePrices(items)` se monta **solo** en esta vista.

1. Subvista «Inversiones»: total (`portfolio`), activas, terminadas y botón «Añadir». Sin inversiones, explicar qué es.
2. Alta y edición: nombre, tipo, fecha, costo, moneda y tipo de cambio. **No se pide el precio actual**: el activo sale del nombre y las unidades, del monto; con costo y cantidad se muestra el
   costo unitario (`unitCost`, `unitCostText`), derivado, sin guardarlo ni usarlo como valor actual. Según el tipo: símbolo (cripto y acciones), metal (`METALS`) y
   unidad (`UNITS`), y cantidad opcional («sin ella no se calcula el valor actual»). Casilla «Registrar también como gasto de
   Ahorro / Inversión», desmarcada. `need: 'currency'`: abrir la elección de moneda.
3. Tarjeta: `position(inv, fin.finance, { quote: quoteOf(inv), today })`. Barra con `progress`, `recoveryText(p)`, `verdictText(p)` y
   siempre `statusText(quote)` junto al precio. Con `needs`, decir qué falta, nunca 0. Con `partial`, no llamar pérdida a `pnl`.
4. Precio a mano: `setPrice(id, { price, currency, per })`, por unidad o valor total; `null` lo quita.
5. Moneda de consulta por activo y para todas (`display(id | null, moneda)`), con la fecha del tipo usado; sin tipo, enlazar a los de referencia.
6. Precios en línea: aviso, interruptor, «Actualizar» y `FAIL_TEXT[failed[clave]]`.
7. «Estadísticas de inversión»: costo, devuelto, valor, resultado, `roi`, días y `yearly` (solo desde un año). `roi` no es una promesa.
8. «Terminar inversión»: fecha, cobrado y casilla «Registrar como ingreso extra»; mostrar `closePreview` y `resultText` **antes** de confirmar.
   Terminada: resultado, «Reabrir» y aviso si `drift`. «Eliminar» con confirmación: los ingresos se quedan.
9. Ingreso extra: casilla «Marcar como retorno de inversión» y selector de activas (`investmentId`; `null` lo desvincula), solo si hay. Decir
   que cuenta en el 50/30/20. En la lista, mostrar de qué inversión es.
10. Tarjetas de Dipas: ya funcionan en `ProposalCard`; falta el diseño final. Que lean el resultado sin depender del color.

No dar a Dipas acceso a las notas. No escribir `targetDate`, `rate` ni `amount` fuera de las funciones de `src/lib`.

## 11. Fase de pruebas

Cubierto en `tests/`: `goals`, `years`, `purge`, `fx`, `notes`, `stats`, `finance-stats`, `sync-sections`, `edges`, `investments`, `prices`, `investing`, `debts`, `debting`. Falta probar en la interfaz:

- 31 dic, 5 y 6 ene y 29 feb con la app abierta al pasar la medianoche; cierre 1, 15, 28 y último.
- Dos dispositivos con sesión: reabrir un año en uno, y avisos vistos en el otro.
- Formularios: que un `{ ok: false }` no cierre ni pierda lo escrito, también sin moneda elegida.
- HTML descargado: abrirlo e imprimirlo en PDF en móvil y escritorio.
- Inversiones: ninguna petición antes de aceptar ni con los precios apagados; sin red; símbolo inexistente; cambiar de vista a media
  consulta; terminar y reabrir con el año archivado; editar en Finanzas un ingreso vinculado; dos dispositivos.

## 12. Perfil (`level.js`, `badges.js`, `progress.js`, `profile.js`, `photo.js`, `useProfile.js`)

El nivel y las insignias **se deducen del historial**: no hay contador que se sume al pulsar. Marcar y desmarcar no da nada.

**Lo guardado** (`profile`): `badges { id: fecha }`, `xp { 'YYYY-MM': { d, c } }` (días y cierres), `goals { idMeta: fecha }`, `focus [fechas]` (días con
temporizador, los últimos 60) y `photo? { data, at }` (`data: ''` = se quitó). Sirve para que eliminar hábitos, borrar un año, importar o
sincronizar no quite nada. Unir es idempotente y no depende del orden: la fecha más antigua de cada insignia y meta, el **mayor** valor de
cada mes (nunca la suma), unión de días y la última foto. Solo se consolidan días **terminados**; lo de hoy se suma en vivo y se deshace.
Lo que tenga fecha futura no cuenta. Consecuencia: si se corrige un día pasado a la baja, la XP ya consolidada no baja.

**Curva.** `xpForLevel(n) = round(150 · n^1,35)` es la XP **acumulada** para completar el nivel n; el nivel n empieza en `xpForLevel(n − 1)`.

| Fuente | XP |
| --- | --- |
| Día | `round(20 × cumplidos / programados)`; más hábitos no dan más |
| Racha global (día completo) | +2 desde 7 días, +4 desde 30, +6 desde 90, +8 desde 180 |
| Día limpio | +3, haya uno o varios hábitos a dejar o moderar |
| Cierre de Hábitos | 150 (≥ 85 %) o 75 (≥ 70 %), con 15 actividades o 15 días de un hábito a dejar |
| Cierre de Finanzas | 100 (≥ 85 %) o 50 (≥ 70 %) |
| Meta a tiempo | los mismos 100 puntos, sin sumarse aparte; 7 días o más desde que se creó y 3 al mes |
| Insignia | 250; Año de hierro, 500; las 28 de actividad, las 2 de anotar movimientos y Buen combustible, 50 (valen también por lo ya hecho); las 9 que cuentan algo que ya da XP, 0 |

**Rachas.** Global: la de Estadísticas (los días libres no rompen). De hábito (`habitRuns`): veces seguidas que tocaba. Limpia (`cleanStreak`): días
terminados sin recaída y dentro del límite. Financiera (`controlStreak`): días en que el ciclo sigue dentro de Necesidades y Gustos sin
gastar más de lo que entró; exige ingresos en el ciclo y un movimiento a mano en los últimos 7 días, y si no, **queda en pausa**. Tramos (`TIERS`): Inicio 1, Constancia 7,
Élite 30 y Leyenda 180; los extras de XP siguen en 7, 30, 90 y 180. Las de un año borrado siguen en la marca (`purged.runs`, `clean`, `run`).

**Insignias.** «1 mes» es un ciclo de cierre completo y terminado. Lectura y gym: el hábito, carpeta o subtarea existió todo el ciclo con ese nombre, 8 veces
programadas o más y 85 % (igual lo demás que se hace a diario, `minTimes`). Las semanales (`activities.js`): bastan 4 veces programadas, que al 85 % son todas. Cada nombre
da **una sola** actividad, la primera de la tabla que encaje (de concreta a genérica); encargos («pagar el gym») y ocio pasivo («ver fútbol») no cuentan. Economista: 50/30/20 literal, con gastos a mano en 8 días. Arquitecto: 14 días seguidos con un temporizador
de 10 minutos o más que llegó a cero; se registra **desde esta versión**, porque antes no se guardaba. Todas se conceden al día siguiente.

**Segundo catálogo** (26 más; reglas para añadir otras):
- **Nada falseable hacia atrás**: solo cuenta lo que se marca el mismo día (hábitos, recaídas, temporizadores), metas con `createdAt` inmutable, o movimientos a mano con `createdAt` del
  mismo día que `date` (`notedDays`). Un cierre de Finanzas o un gasto con fecha pasada no sirven.
- **Sin XP doble**: si lo que cuenta ya da XP (racha, día limpio, meta, varios hábitos en un ciclo), vale 0.
- **Actividades nuevas, al final de la tabla**: lo que ya encajaba en una anterior («clase de guitarra» es aula) no cambia, y así ningún ciclo pasado da dos.
- **Al final de `BADGES`**: `BASE_IDS` son las 23 primeras, las que admite una base de datos sin el SQL nuevo. Icono en `BadgeMedal.jsx` y `CHECK` en `schema.sql`.
- Pasan por `habitsSince`, `moneySince` y `earnedSince` como las demás (sección 17).

**Rangos** (`RANKS`): Germen, Brote, Pluma, Vuelo, Órbita, Aurora, Cenit. Nombres y dibujos propios; no usar escalas de metales y gemas, que son las de otros juegos.

**Nombre** (`name? { text, at }`, `text: ''` = se quitó; gana el último cambio). Opcional, una línea de hasta 40 caracteres (`cleanName`). Al crear la cuenta
viaja en `user_metadata.name` y se aplica en el primer inicio; por sí solo no provoca preguntas al sincronizar, y el de otra cuenta no se hereda.
Dipas (`dipas/name.js`): `nameForTurn` decide **en código** si el turno lo lleva (saludo, despedida, conversación nueva, tropiezo o corrección de un día
pasado, y no usado en las últimas 6 respuestas); si no, el modelo ni lo recibe. Vale igual en Local. Va entrecomillado como dato, solo con letras, cifras y
signos de nombre, y si parece una orden no sale. Nunca en turnos web, de voz ni de foto.

**Foto.** PNG, JPG o WebP de hasta 15 MB (o el primer fotograma de un GIF, ver sección 14), comprobado por tipo y primeros bytes; se redibuja a 256 × 256 (sin EXIF) y no pasa de 60 000 caracteres. Al leer,
importar o sincronizar solo vale `data:image/webp|jpeg;base64` con sus bytes. Va en respaldos y en la cuenta; nunca a Dipas.

**Rendimiento.** `pastOf()` devuelve el mismo objeto si solo cambió hoy, así que marcar no recorre el historial. Lo ganado se guarda 800 ms después y
con el navegador libre. Los hábitos siguen guardándose en el momento: aplazarlo podría perder un cambio al cerrar o cruzarse con la sincronización.

**Selección múltiple** (`selection.js`, `HabitManager.jsx`): `deleteHabits(ids)` aplica `applyDelete` a cada uno en una sola escritura.

**Movimiento.** Solo `opacity`, `transform` y `translate`, también en los `@keyframes`; lo vigila `tests/motion.test.js`. Toda animación sin fin va dentro de `[data-live]`, que pone `stage.js`:
a la vista, sin `[data-overlay]` encima, pestaña visible y seis a la vez (`MAX_LIVE`), con tres capas como mucho. Se anima el `<svg>` entero, nunca una parte de dentro. Un GIF pasa por
`useImage(blob, !visible)` con `useOnStage`: fuera de escena, su primer fotograma.

## 13. Deudas (`debts.js`, `useDebts.js`, `dipas/debting.js`)

**Una sola fuente**: la deuda guarda lo que se escribió al registrarla; cada abono es un gasto con `debtId`. Cuotas pagadas, saldo,
interés, próxima fecha y si sigue activa se **deducen** con `debtStatus(d, finance, today)`. Editar o borrar el gasto corrige la deuda, no
hay dos cifras que puedan contradecirse y sincronizar dos veces no duplica nada.

- Guardado: `principal` (céntimos de `currency`), `fxRate`, `interestRate` (% × 10 000), `ratePeriod` (`annual` = TEA, `monthly`),
  `installmentsTotal`, `installmentsPaid` y `nextDueDate` (**al registrarla**; no crean gastos hacia atrás), `dueDay`, `debtType`, `block`,
  `investmentId?`, `settledAt`. Límites: 480 cuotas, 1000 % anual, 100 % mensual, 100 deudas.
- **Cálculo** (`schedule`): cuota fija en céntimos; `(1 + TEA)^(1/12) − 1`; la última cuota absorbe el redondeo. Pagar antes no baja el
  interés estimado: depende del contrato. Vence el mismo día de cada mes, o el último si no existe (31 ene, 28 feb, 31 mar).
- **Abono** (`paymentError`, `paymentPreview`): en la moneda de la deuda, nunca futuro ni mayor que lo que falta. Una cuota cuenta cuando se
  completa. Seguros, comisiones y mora van en un gasto aparte. Vencida: se dice cuántas y desde cuándo, sin inventar mora.
- **Dar por pagada** (`settledAt`): sin gasto y reversible. Eliminar la deuda deja sus gastos. Con deudas no se cambia la moneda principal.
- **Mala** -> bloque `wants` por defecto. `wantsImpact` separa lo pagado de lo que falta en el periodo; no se suma otra vez a lo gastado.
  `cycleStats().debt`, los cierres y `summary.finance.debt` alimentan el veredicto. Con `needs` no toca Gustos.
- **Buena** -> bloque `savings`, excluida de `savingsOf` (pagar una deuda no es ahorrar para una meta). `debtReturn` compara con los retornos de
  su inversión. En `Investments.jsx` sustituye a `recoveryText` y `verdictText` mientras siga abierta; pagada, vuelve lo de siempre.
  Si la inversión se elimina, la deuda sigue sin comparación.
- **Doble conteo** (`doubleCountNotes`): avisa si ya hay un pago recurrente parecido, la compra entera como gasto o el préstamo como ingreso.
- **Unión** (`mergeDebts`): datos y «dada por pagada» se eligen por separado; lo borrado no reaparece.
- **Dipas**: `get_debts` (20 activas, 5 pagadas) y `propose_debt_payment` (tarjeta `debt`). `debtGuard` rechaza montos que el usuario no dijo,
  elegir entre varias y registrar el abono como gasto suelto; al confirmar se revalida. `propose_loan` acepta `add_debt` en vez de
  `add_reminder`. Otras altas, cambios y borrados, solo en Finanzas. Qué se confirma: sección 31.

## 14. Perfil público, socios e imágenes (`lib/social/`, `components/social/`, `supabase/schema.sql`)

**Fuera del documento sincronizado**: no hay campos nuevos, así que no subió `SCHEMA`. `user_data` y sus políticas no cambian.

- **Datos**: `public_profiles` (`username`, `level`, `streak`, `badges`, `avatar`, `banner`, `media_id`) y `partners` (`owner`, `partner`). `CHECK` de formato,
  rango y catálogo; `UNIQUE` sobre `username`, que solo admite minúsculas. **Al añadir una insignia** hay que añadirla al `CHECK` y volver a ejecutar el SQL (lo
  vigila `tests/social.test.js`). Sin ejecutarlo, el `CHECK` responde 23514 y `remote.js` reintenta con el catálogo anterior (`SQL_TIERS`: 49, 48, 47, 23); la ficha queda `partial` (los ids aceptados) y no se
  insiste hasta la próxima sesión.
- **Quién lee qué**: por tabla, cada quien solo su ficha; `partners`, nadie (contiene `user_id`). De otros, solo por `find_profile(nombre exacto)` y `my_partners()`,
  `security definer` con `search_path` vacío, que devuelven seis columnas. `anon`, nada. Lo interno vive en `atomdip_private`, que la API no publica.
- **Nombre**: al cambiarlo o borrar la ficha, el anterior pasa a `username_holds` 90 días. Tres reservas como mucho. Un candado por nombre evita que otro lo tome
  mientras se deja. Reservado, ocupado o retenido responden igual.
- **Socios por `user_id`**, no por nombre: quien tome un nombre ajeno no hereda a sus seguidores.
- **Imágenes**: bucket **privado** `perfiles`; ruta `media_id/huella.ext`, con `media_id` al azar (no revela `user_id`) y elegida por el servidor. Subir: solo a la carpeta
  propia, seis archivos como mucho. Terceros: solo `object.get_authenticated` y solo el avatar o banner que se muestra; ni listar ni firmar enlaces. El
  cliente descarga con su sesión, comprueba bytes, medidas y animación (`safeMedia`) y muestra `blob:`; por eso la CSP no cambia y nunca se carga una dirección externa.
- **Propias** (`store.js`, IndexedDB): `file` es el nombre en la cuenta y `pending`, que falta publicarla. `chooseMedia` decide cuál se ve. La foto fija de 256 × 256 sigue en
  `profile.photo`; un GIF solo vale mientras la foto fija sea la que se guardó con él. Importar un respaldo o cambiar la foto sin elegirla en Perfil no republica el avatar.
- **Qué se publica**: solo al crear el @username y, después, al cambiar imágenes o cuando nivel, racha global o insignias cambian con la cuenta ya sincronizada.
- **Peticiones**: ninguna hasta abrir Perfil, salvo que esta cuenta ya tenga perfil público (`atomdip:social`) o un @username pedido al crearla.
- **Perfil con cuenta** (`profileAccess`, `ProfileGate`): sin sesión, el formulario; con ella, aunque no haya red, el perfil; con datos de otra cuenta por decidir, la pregunta; sin
  Supabase en la compilación, el perfil local. La sesión guardada se lee en el primer render.
- **@username del alta**: va en `user_metadata` (solo lo ve su dueño) porque el correo se puede confirmar en otro dispositivo. `takeUsername` lo lee del servidor y lo **borra antes**
  de crear la ficha: se usa una vez como mucho, y dejar de ser visible o borrar la nube lo descarta. Se crea solo con la sincronización al día. Si falla, el formulario
  lo ofrece otra vez y nada más se bloquea. Sin comprobación previa: `anon` sigue sin acceso.
- **No de fiar**: todo lo de terceros pasa por `readCard`; React lo escapa; nunca llega a Dipas.
- **Bloquear**: no se hizo. Sin mensajes ni avisos aportaría poco, y se esquiva con otra cuenta; dejar de ser visible y volver con otro nombre corta a todos.

**Calendario**: desde `lg`, la rejilla y el panel del día tienen altura máxima y desplazamiento propio, que continúa en la página; debajo, todo va en la página, y la semana se
desliza a los lados en pantallas estrechas.

## 15. Ahorro o inversión en un gasto (`savingLink` en `lib/marks.js`, `components/finance/SavingLink.jsx`)

**Un solo bloque**: `subtype` no crea otro. Todo total (presupuesto, Estadísticas, cierres, resumen anual) sigue sumando por `block`.

- **Campos**, solo en gastos de `savings` que no son un abono (`debtId`): `subtype: 'savings' | 'investment'`; `goalId` o `fund: true` (fondo de emergencia; excluye `goalId`) solo con `savings`; `investmentId` solo con `investment`. Al
  cambiar de bloque o de subtipo, el vínculo que sobra se quita. Lo que no trae subtipo se queda sin él: ni la lectura ni la migración lo adivinan.
- **`investmentId` en un gasto no es un retorno**: `returnsOf` solo mira ingresos extra. Tampoco cambia costo, cantidad ni resultado; el formulario lo dice, y avisa si la
  compra de esa inversión ya está como gasto. El gasto `buy.<id>` nace clasificado y su vínculo no se cambia desde el formulario.
- **Metas** (`countsFor`): con `goalId`, solo esa, con cualquier etiqueta y desde el día en que se creó; sin él, la regla de siempre; `fund`, solo la meta que representa el fondo; `investment`, solo la meta que pide su etiqueta.
  Una meta cumplida solo cambia si el usuario edita un gasto, y se avisa antes (`goalsUndone`). Al borrar un año, `saved` guarda `subtype`, `goalId`, `fund` e `investmentId`, haya metas o no: también los lee la pirámide.
- **Vínculo a algo eliminado**: se conserva y se muestra como eliminado; no suma a otra meta.
- **Automáticos y Dipas**: sin subtipo. Clasificar un automático cuenta como edición al sincronizar.
- **Altas desde el gasto**: el modal se abre encima (`behind` deja inerte el de abajo) y vuelve con lo creado ya elegido. Escape cierra solo el de arriba.
- **Inversión nueva desde un gasto nuevo** (`record`): la registra `create(draft, { id, expense: true, tag })`, que crea el gasto `buy.<id>`, y se cierran los dos formularios en el mismo
  cambio de estado. El gasto que se escribía no se guarda aparte: su etiqueta y su detonante pasan al movimiento. Si decía otro monto, vale el de la inversión (el gasto `buy.<id>`
  siempre es su costo) y se avisa antes. Cancelar deja el gasto como estaba. **Desde un gasto ya registrado** solo se vincula: ya está descontado.

## 16. Modo prueba del perfil (`dev/`)

Solo con `npm run dev`. **Sustituye lo que se pinta, nunca los datos**: monta su propia raíz de React fuera de `<App>` y llena `ProfileParts.jsx` y `Hero.jsx` con valores inventados.

- **Dirección única**: `dev/` importa de `src/`; de `src/`, solo `main.jsx` lo nombra, tras `import.meta.env.DEV`. Ninguna regla de `src/lib` acepta valores de prueba.
- **Sin estado**: nada de almacenamiento, red, sesión ni acciones de la app. No añadas una forma de activarlo por URL, preferencia o variable.
- **Fuera de lo publicado**: `devOnlyPlugin` (`vite.config.js`) detiene la compilación si entra un archivo de `dev/`. Su CSS es propio porque Tailwind lee las clases de `src/`.
- `tests/profile-lab.test.js` compila de verdad y vigila las tres reglas.

## 17. Empezar de 0 (`epoch.js`, `reset.js`, `StartOverModal.jsx`)

**Marca de corte**: `profile.reset { n, day, at, notes, kept }`. `n` es la época (0 si falta), `day` el día del corte, `notes` la época en que se borraron notas y diario, y `kept` las
insignias anteriores, que ya no dan XP.

- **Gana la época mayor, sin preguntar.** Un documento de una época menor nunca se sube ni se une: el dispositivo toma el de la nube y lo que no había subido queda como copia (`reset`). Notas y
  diario sí se unen, salvo que se borraran. Dos reinicios sin conexión con la misma `n` convergen (`mergeReset`).
- **XP**: `habitsSince`, `moneySince`, `foodSince` y `earnedSince` ignoran lo anterior a `day`. Todo cálculo nuevo de XP o de insignias debe pasar por ellas.
- **Marca perdida**: `sync.meta.epoch` recuerda la última vista; si lo local tiene una menor, no se sube.
- **Importar o restaurar** (`importProfile`): vuelven los datos, no la XP, y la época de aquí no cambia. **Invitado**: su reinicio no afecta a la cuenta en la que entra.
- **Reloj adelantado**: `healReset` baja `day` a hoy. **App antigua**: se detiene por `SCHEMA`.
- **Borradores del bloc** (`resetPad`): se borran solo si se borraron las notas. Lo programado es un hábito de un solo día y se borra con los demás.
- **Con sesión** exige estar sincronizado; el nivel y la racha públicos se actualizan después, como siempre (sección 14).
- Las listas del diálogo son `ERASED` y `KEPT`: **toda sección nueva del documento** debe decidir ahí y en `startOver` si se borra.

**Contraseñas** (`auth.js`): `passwordRules` es la única lista de requisitos y solo se aplica a contraseñas nuevas. `mailError` calla todo error que delate si la cuenta existe.

## 18. Alimentación (`food.js`, `useFood.js`, `components/food/`, `dipas/feeding.js`, `dipas/media/meal.js`)

**Seguridad primero**: son estimaciones para adultos sanos. Ningún cambio puede premiar comer menos, y `tests/food.test.js` lo vigila.

- **Gasto**: Mifflin–St Jeor con talla y edad; sin ellas, las ecuaciones por peso de FAO/OMS/ONU 2001 (tabla 5.2). Sin sexo, el punto medio. Por el factor de
  actividad `FACTOR` (1,4 a 2).
- **Meta** (`targetOf`): `PLAN` limita el déficit a 15 % y 500 kcal y el superávit a 10 % y 300; `FLOOR`, el mínimo (1200 mujer, 1500 hombre o sin indicar). `null` con menos de 18 años
  o con `plain` (solo registrar). `canCut` niega el déficit a menores y con IMC < 18,5.
- **Rangos** (`LIMITS`): peso 30–300 kg, talla 120–230 cm, edad 10–110, hasta 5000 kcal y 500 g por insumo, 40 insumos al día. `null` no es 0: lo que falta queda vacío.
- **Puntuación** (`scoreOf`): 60 por energía y 40 por proteína, y por debajo del margen `BAND` la proteína también se reduce: con el 60 % de la meta o menos, 0. Los textos (`scoreText`) no juzgan.
- **Solo hoy**: `saveItem`, `addItems` y `removeItem` rechazan otro día. Cada día guarda su `target`; `setBase` solo toca el de hoy.
- **Unión** (`mergeFood`): insumo a insumo, con las marcas de la última sincronización (`foodStamps`) para saber qué se borró. No depende del orden.
- **Insignia** `nourish`: `goodDays` cuenta días terminados con `GOOD` (80) o más, no seguidos.
- **Borrar un año** la conserva; **Empezar de 0** la borra. Va en el JSON anual y en los respaldos.
- **Dipas** usa `food` y `foodbase`; lo estimado por el modelo se confirma siempre (sección 31). `foodGuard` comprueba contra lo que escribió el usuario que comió eso, la cantidad, el peso y el objetivo. Se valida al proponer, al leer la conversación
  y al confirmar (`foodOps`); una tarjeta de otro día no se confirma.
- **Foto** (`estimateMeal`): una imagen sin EXIF, la nota y una sola herramienta que no escribe (`leer_comida`). `readMeal` descarta lo que no es comida y deja vacío lo no creíble. Consentimiento propio
  (`settings.foodOk`), por navegador. El proxy ya admite esa forma: no hay que desplegarlo.
- **Privacidad**: nunca llega a `lib/social/`. `BadgeModal` sin `own` (perfil ajeno) no muestra avance ni fecha; en el propio, la fecha es la guardada en `badges`.

## 19. Pirámide de resiliencia (`pyramid.js`, `components/finance/Pyramid.jsx`)

**Solo lee**: ningún total, presupuesto ni cierre depende de ella, y nada se bloquea por ella. Es orientación, no asesoría.

- **Datos**: `finance.pyramid? { months, opening { amount, date }, goalId }`, todo opcional (`validatePyramid`). Lo demás se calcula. Los aportes salen de `expenses` y de `purged.saved`.
- **Un aporte, un piso**: `fund` o la meta `goalId` del fondo, Base; otra meta, Metas; `investment`, Inversión. Sin destino: `loose`, visible y sin sumar. Los abonos a deudas no son ahorro.
- **Base**: `opening.amount` es el saldo **al empezar** `opening.date`, y se le suman los aportes desde ese día. `openingFor` resta lo ya aportado hoy, así que puede ser negativo. Usar el fondo es
  declarar un saldo menor. El mes es el mayor entre los fijos activos de Necesidades y su parte del ingreso fijo, sin cuotas de deudas.
- **Metas**: cada una topa en su monto. Las abandonadas o borradas no entran en el objetivo; lo aportado a ellas va a `extra`.
- **Inversión**: aportes, no valor de mercado. `unrecorded` son las inversiones sin gasto vinculado; `back`, lo aportado a las terminadas. El objetivo es el de la Base, solo como referencia.
- **Sin objetivo**, `pct` es `null`: nunca 0 ni una división por cero. `pct` no llega a 100 antes de tiempo.
- **Alto interés**: `HIGH_RATE` (20 % efectivo anual) con `yearlyRate`. Es un criterio de la app, y la interfaz lo dice.
- **Corte** (sección 17): `pyramid({ day })` usa `movesSince`, y `moneySince` quita un `opening` anterior. *Empezar de 0* conserva `months` y borra el saldo y la meta.
- **Insignia** `bedrock`: Base completa o los tres pisos en `BALANCED` (50 %), a cierre de un día terminado, con aportes anotados el mismo día en `BEDROCK_DAYS` (3) días distintos. Se mide con 3 meses como
  mínimo, así que bajar los meses no la da. El saldo declarado cuenta para la Base, pero solo no basta: hacen falta esos días con aportes.
- **Dipas**: la tarjeta escribe un borrador en el chat (`onAsk`) y lo envía el usuario.
- **Tira de arriba** (`PyramidPeek`): va tras Disponible. `FinanceView` calcula la pirámide una vez, con el corte, y guarda el piso abierto (`floor`); la tira y el dibujo comparten los dos.
- **Dibujo**: SVG de bloques planos. Lo único continuo es `pyrGlow`, fuera del SVG y sujeto a `useLive`.

## 20. Modos de conciencia y sabiduría diaria (`wisdom.js`, `signals.js`, `wisdomBank.js`, `daily.js`, `components/DailyCard.jsx`, `DailyCardBody.jsx`)

- **Integridad** (`kind`): `quote`, texto exacto de la edición de `ref`, con `url`, y lo único que lleva comillas; `idea`, paráfrasis y lo dice en `by`; `principle`, sin autor. En español, una cita es la Reina-Valera
  de 1909, el original español (Cervantes, Gracián) o traducción propia declarada. `url` es solo procedencia: nada la pide ni la muestra. Autores con derechos vigentes, nunca `quote`. Si no se puede comprobar en la obra, no entra como cita.
- **Versículos** (`verse: true`): `by` es la referencia exacta, así que es lo que se ve bajo el texto. Solo Reina-Valera 1909 y King James, de dominio público; nunca 1960, NVI ni otras con derechos. Se comprobaron en getbible.net y, el
  español, también en ebible.org (`spaRV1909`). Dos versículos seguidos cuentan como el mismo autor. Interruptor `atomdip:verses` `{ on }`, solo local, activado si falta; sobrevive a *Empezar de 0*. Apagado, `nextDaily` usa el banco sin ellos.
- **Carga**: el banco va aparte (`later.jsx`, primera de la precarga). `daily.js` tiene lo que necesita lo inicial (`DAILY_KEY`, `resetDaily`, `readOn`): no importes `wisdom.js` desde ahí.
- **Etiquetas**: `TAGS` (modos, señales y franjas), `AVOID` (señales, modos y detonantes con los que sonaría a reproche: no sale) y `NEEDS` (solo con esa señal). Son decisión editorial. Toda entrada lleva al menos un modo.
- **Modos** (`MODE_IDS`): `auto`, `piloto_automatico`, `reactivo_tenso`, `enfocado_operativo`, `reflexivo_revision`. Los antiguos se convierten al leer (`OLD_MODES`).
- **Detonantes** (`src/awareness/triggers.js`): `deseo_impulso`, `ira_friccion`, `miedo_evasion`, `orgullo_rigidez`, `neutralidad_razon`, con `question`, `actionHint` y `tags` (temas de `THEMES`). Es `.js`: `node --test` en
  Node 20.19 no carga TypeScript. Nada de cifras, escalas, diagnóstico ni lenguaje espiritual (`tests/awareness.test.js`). En Alimentación no se muestra la pregunta ni la sugerencia: podrían empujar a restringir.
- **Pausa** (`suggestsPause`, `pauseLeft`, `ImpulsePause.jsx`): solo gasto nuevo del formulario con `deseo_impulso`. Cuenta por hora de inicio, no por segundos. Es una sugerencia local: guardar nunca depende de ella.
- **Señales** (`signalsOf`, pura): `over`, `onplan`, `base`, `baseDone`, `streak`, `restart`, `proteinLeft`, `proteinMet`. Respetan el corte de la sección 17. Sin meta de proteína (solo registro, menores) no hay
  señal de alimentación, y nunca se usan las calorías.
- **Elección** (`pickWisdom`): determinista. Detonante de hoy 5 puntos, modo 4, señal principal 3 (rota por fecha y franja), las demás 1, franja 1, mismo autor que la anterior −2. Fuera queda lo visto en el último medio banco (`recentOf`).
- **Estable**: se fija en `pick` con la clave `día|franja|modo[|detonante]`; un cambio en las señales no la mueve. Solo cambia con esa clave o con «Ver otra».
- **Motivo** (`WHY`): sin cifras, sin culpa, y siempre una etiqueta de la propia entrada.
- **Solo local**: `atomdip:daily` `{ mode, trigger: { id, day }, read, pick, seen }` y `atomdip:awareness:v1` `{ 'expense:<id>' | 'food:<id>': detonante }` (`marks.js`, 300 como mucho; al anotar otro se sueltan los de lo eliminado). Son datos
  emocionales: van **fuera** del gasto y del insumo para que no lleguen a la nube, los respaldos, el perfil público ni Dipas. Por eso no subió `SCHEMA` ni hay SQL. *Empezar de 0* borra las dos, también en los demás dispositivos cuando reciben el corte (`local.startOver`);
  quitar los datos de una cuenta al salir lo borra todo.
- **Interruptor**: `look.daily? { on, at }`, con su propia marca (gana la última) y activado si falta. Viaja con la apariencia y sobrevive a *Empezar de 0*. `DailySwitch` es el mismo en Hoy y en Ajustes.

## 21. Esfera de Dipas (`components/dipas/DipasOrb.jsx`, `DipasLauncher.jsx`)

- **Estados** (`orbState`): `thinking` si trabaja, `alert` si hay una propuesta pendiente o un error sin ver (`failed`; se da por visto al abrir y cerrar el panel), `rest` si no. Trabajar gana.
- **Accesible**: el dibujo es `aria-hidden`; el botón lleva el estado en su nombre y un `role="status"` lo anuncia (con el panel abierto, lo hace el panel). El signo del centro cambia, así que no depende del color ni del movimiento.
- **Movimiento**: tres capas HTML con `transform`/`opacity`, solo dentro de `[data-live]` (`stage.js`, sin gastar presupuesto). Se para fuera de vista, con la pestaña oculta, con un modal encima o con movimiento reducido.

## 22. Audio compartido y Sonidos de Enfoque (`src/audio/`, `useFocusSound.js`, `components/FocusSound.jsx`)

- **Un solo `AudioContext`** (`audio/context.js`): `openAudio('quien')` dentro de un gesto, `leaveAudio('quien')` al terminar. Sin usuarios se suspende; `closeAudio()` lo cierra solo si nadie lo usa. Todo sonido nuevo pasa por aquí. Usuarios de hoy: `alarm`, `ring`, `focus`, `ui`. (Dipas decodifica notas de voz con uno propio y breve.)
- **Motor** (`focusSoundEngine.js`): `play(id)` solo desde un gesto, `pause`, `setVolume(0-100)`, `mute`, `duck`, `dispose`. Estados: `idle`, `playing`, `interrupted`, `unsupported`. Es JavaScript: con el Node mínimo (20.19), `node --test` no lee TypeScript.
- **Ruido**: bucles de 12 s calculados al empezar, cosidos con `seamless` y con RMS fijo. Rosa: filtro refinado de Paul Kellet (firstpr.com.au/dsp/pink-noise). `LEVEL` sale de medir cada pista (BS.1770); si cambia una receta, hay que volver a medirla.
- **Volumen**: cada cambio pasa por `fader`, que parte del valor de ese momento. Nunca se escribe `gain.value` mientras suena.
- **Temporizador**: `blockEnded(antes, después)` compara las cuentas guardadas; no toca `timers.js` ni qué pestaña hace sonar la alarma.
- **Solo local**: `atomdip:focus-sound` `{ track, volume, endPause }`. No sube `SCHEMA`, ni entra en respaldos, perfil público o Dipas. *Empezar de 0* lo conserva; quitar los datos de una cuenta al salir lo borra.
- **Textos**: ni frecuencias Solfeggio ni promesas de salud. Los binaurales llevan siempre su nota.

## 23. Sonidos de interfaz (`audio/uiSounds.js`, `useUiSound.js`)

- **Un escuchador** delegado en `document`: `soundOf(elemento)` decide `tap` o `check`. Ningún botón necesita código. `data-sound="off"` lo calla.
- **Cambiar de pestaña o de apartado no suena**, ni siquiera el toque: las barras y los `Segmented` que cambian de apartado llevan `off`. No hay sonido de navegación (`tests/ui-sound.test.js`).
- **Lo que decide la app** usa `askSound('confirm' | 'alert')`, y el reloj de sueño, `tick`, el de menor rango. No suena si el usuario no hizo nada en `within` ms (1000): por eso arrancar o sincronizar es silencioso.
- **Un gesto, un sonido**: el toque se reproduce al acabar los manejadores del clic (`SUBMIT_WAIT` si es un envío) y `RANK` decide cuál queda. `COOLDOWN` = 70 ms, salvo para algo más importante.
- **Audio**: usuario `ui` del contexto compartido; se suelta tras 20 s sin sonar y al ocultarse la pestaña. Si reanudarlo tarda más de `LATE`, no suena.
- **Solo local**: `atomdip:ui-sound` `{ on, volume }`; activado si falta o está dañado.

## 24. Cursor (`cursor.js`, `components/CustomCursor.jsx`)

- **`effectiveCursor`**: `system` sin puntero fino, con movimiento reducido o con contraste forzado. Entonces no se monta nada.
- **Nunca sin cursor**: `html[data-cursor]` se pone en el fotograma que lo pinta y se quita al salir, perder el foco, arrastrar, tocar, ocultar la pestaña, fallar o desmontar. `NATIVE` y su copia en `index.css` son los elementos que conservan el suyo.
- **Coste**: `translate3d` y `requestAnimationFrame` solo mientras se mueve. Se mide un botón una vez, al entrar. Ni filtros ni animaciones continuas.
- **Capa superior**: los modales no la usan y el cursor queda por encima; las listas `popover` sí, y ahí manda el nativo.
- **No estorbar**: `data-small` lo encoge a un punto sobre texto suelto y en `DENSE` (listas, menús, barras, botones de icono). Pulsar fuera de un control y mover es seleccionar: manda el nativo hasta soltar. El anillo no lleva relleno que tiña.
- **Opción rápida**: `toggleCursor`, en *Más opciones*. Solo sale si `whySystem` no obliga ya al del sistema.
- **Solo local**: `atomdip:cursor` `{ style, last? }`; `last` es el propio que había antes de `system`.

## 25. Paletas adicionales y temas propios (`palette.js`, `ownThemes.js`, `components/ThemeStudio.jsx`)

- **Los ocho temas base no cambian**: siguen en `THEMES` e `index.css`. `themeId` puede ser además una clave de `PALETTES` o un id `my-…`; ambos van con `neonMode: 'off'`.
- **Forma**: `look.themes?: [{ id, name, colors, at } | { id, gone: true, at }]`, sin la clave si está vacío. `colors` son siete `#RRGGBB`; cualquier otra cosa descarta el tema (`cleanColors`), venga de donde venga.
- **Pintar** pasa siempre por `tokensOf`, que corrige antes el contraste (`fixColors`, idempotente). Un tono nuevo en `index.css` que dependa del tema debe añadirse ahí.
- **Unión**: por id, la edición más reciente; `gone` gana siempre. Si el elegido ya no existe, `validateLook` pasa a Jade Obsidiana.
- **Primer pintado**: `atomdip:paint` guarda los tonos calculados e `index.html` solo acepta ternas de números. Es una caché: se rehace al abrir y se borra con un tema base.
- **Respaldo**: `themes`, solo los propios; `addThemes` los añade. No van en las copias automáticas ni en el perfil público.
- **`SCHEMA` 20**, sin SQL.

## 26. Sueño y Alarmas (`src/sleep/`, `components/sleep/`, `audio/tones.js`)

**Documento** (`atomdip:sleep:v1`, sección `sleep`): `{ goal: { hours, at }?, bed: { start, at }?, alarms: [{ id, kind: 'wake'|'reminder'|'habit', label, time, days | date, tone, snooze, on, at }], nights: { 'AAAA-MM-DD': { sleepStart, wakeTime, durationHours, broken?, goal, zone, at } } }`.
La alarma de un hábito (`habit.<id>`) no guarda hora ni días: los lee del hábito. `durationHours` sale siempre de los dos instantes. **Región**: `profile.region { country, zone, at }`; gana la más reciente.

- **Zona**: decide cuándo suena una alarma y con qué reloj se muestran las noches. **Nunca decide «hoy»**, que es la fecha del dispositivo (`dates.js`): cambiarla no reabre días, no duplica el de hoy ni mueve rachas. Una hora que no existe por el cambio de hora se corre hacia delante; una que se repite vale la primera.
- **Noches**: solo se escribe la de hoy, con despertar de hoy, no futuro, y de 30 min a 18 h. No puede solaparse con otra noche. El objetivo se guarda en cada una.
- **Unión**: por alarma y por noche, lo último; lo borrado no vuelve (huellas). **Empezar de 0** borra noches, `bed` y alarmas de hábitos; quedan las propias, el objetivo y la región. El borrado de un año no toca el sueño.
- **Reloj circular** (`sleep/dial.js`, puro; `SleepDial.jsx` + `dial.css`, diferidos): 24 h con la medianoche arriba. Solo elige `from` y `to`; guarda `NightModal` por la vía de siempre (`readNight`, `saveNight`), así que las reglas de zona, futuro y solape no cambian. Un extremo salta a cuartos de hora y no pasa de `NIGHT_LIMITS`; el arco entero conserva la duración. La duración del centro es la real (`hoursOf`), también con cambio de hora.
- **Fluidez del reloj**: una medida por arrastre, un paso por fotograma y React solo al cambiar de cuarto. El vidrio son capas translúcidas, **sin `backdrop-filter`**. Las alarmas tienen una sola hora: siguen con su campo.
- **Privacidad**: ni ficha pública, ni Socios, ni IA (`sleep.test.js` lo vigila en `lib/dipas`, `lib/social` y `components/social`). Por eso no hay versión nueva del aviso de Dipas. Si algún día se envía algo, hace falta.
- **`SCHEMA` 21**, sin SQL ni proxy.

**Alarmas en curso** (`atomdip:alarm-run:v1`, solo este navegador; lo borran *Empezar de 0* y quitar los datos). `settle()` compara el reloj con la última vez que se miró: hasta 2 min tarde suena; hasta 12 h, *perdida*; más, nada. La clave `alarma|fecha|hora` impide repetir, también al cambiar de zona o si el reloj retrocede. Las pestañas se turnan con `navigator.locks`. `atomdip:alarm-pref:v1` guarda si suena aquí, las notificaciones y si ya se vio el aviso.
**Quién suena** (`lib/alarm.js`): el reloj manda sobre el fin de un temporizador, cada dueño calla solo lo suyo, y los Sonidos de Enfoque bajan mientras tanto.
**`LIMIT` debe seguir a la vista** en Alarmas y al activar la primera. No prometas que suena con la app cerrada o el teléfono bloqueado.

**Reglas** (los cortes son de AtomDip, no clínicos; se explican en pantalla):

- Rango: adultos 7–9 h, 13 a 17 años 8–10, menos de 13 9–12. El tramo (corto, adecuado, largo, interrumpido) usa el rango, no el objetivo.
- Calificación, con 4 noches o más de 7: *Déficit*, promedio bajo la base o más de la mitad cortas; *Irregular*, despertar que varía más de 60 min en promedio o 3 cortas; *Óptima*, hasta 30 min, una corta y una interrumpida como mucho; *Estable*, lo demás.
- Franja de bajón: inercia de 30 min (60 si fue corta o interrumpida); valle centrado entre las 14:30 y 8 h después de despertar; las horas que faltaron en 7 días lo adelantan hasta 1 h. Con un horario nocturno no se muestra valle.

**Fuentes** (consultadas en diciembre de 2026):

- Adultos, 7 h o más; por encima de 9 h, sin conclusión clara: consenso AASM/SRS 2015, https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/. Menores: AASM 2016, https://pubmed.ncbi.nlm.nih.gov/27250809/.
- Memoria, atención, reacciones y decisiones: https://www.nhlbi.nih.gov/health/sleep/why-sleep-important, https://www.nhlbi.nih.gov/health/sleep-deprivation y https://www.nichd.nih.gov/health/topics/factsheets/sleep. Falta acumulada: Van Dongen 2003, https://pubmed.ncbi.nlm.nih.gov/12683469/.
- El fin de semana no compensa del todo: Depner 2019, https://pubmed.ncbi.nlm.nih.gov/30827911/. Regularidad, y que recuperar algo puede ayudar: NSF 2023 (resumen), https://pubmed.ncbi.nlm.nih.gov/37684151/.
- Inercia: https://www.cdc.gov/niosh/work-hour-training-for-nurses/longhours/mod7/03.html. Bajón de la tarde: Monk 2005 (resumen), https://pubmed.ncbi.nlm.nih.gov/15892914/.
- Límites del navegador: https://developer.chrome.com/blog/timer-throttling-in-chrome-88, https://developer.chrome.com/docs/web-platform/page-lifecycle-api, https://developer.chrome.com/docs/web-platform/notification-triggers (abandonado) y https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API.

## 27. Carga, versiones y fluidez (`components/later.jsx`, `version.js`, `public/sw.js`, `vite.config.js`)

- **`later.jsx`**: `load(id)` (una sola descarga; si falla, se puede repetir), `isReady`, `whenReady(id, fn)` (en el acto si ya está; si no, espera 400 ms como mucho),
  `useReady(valor, id)` (la pestaña anterior sigue hasta que la nueva esté) y `preloadParts()`. Una vista o modal nuevo va en `PARTS`.
- **No va ahí** lo que no puede fallar: `AlarmRing`, `NightModal`, `HabitTimer`, `ChoiceModal`, `RecoveryModal`. Lo que se abre con `openShared` tiene que estar
  cargado antes: `flushSync` no espera.
- **Dipas**: `useDipas` guarda el estado; `turns.js` lleva cada mensaje y todo lo pesado. Nada de lo inicial importa `providers/index.js`, `tools.js` ni `local/`.
- **Service worker**: `BUILD` (`id`, `entry`, `assets`) lo escribe `swPlugin`. Se instala entero o nada, no guarda respuestas por el camino y conserva 2 versiones
  anteriores. No borra cachés que no empiecen por `atomdip-`. Busca con `ignoreVary` (hay servidores con `Vary: Origin`).
- **Fechas**: `fmtDate(fecha, opciones)`, nunca `toLocaleDateString`: crear el formato cada vez cuesta mucho en listas largas.
- **Estilos**: en lo que cambia con el puntero o la pestaña, ninguna propiedad heredada en un contenedor grande (`pointer-events`, variables sin `@property`…) ni `:has()` por fila.
  Medir (`offsetWidth`, `getBoundingClientRect`) al montar cada fila obliga a recolocar la página: se mide al pulsar.
- **Coste por elemento**: abrir un modal o cambiar de pestaña recalcula el estilo de cientos o miles de elementos, así que nada de reglas para todos (`*`, `::selection`…) que se
  puedan poner una vez. Las variables de Tailwind van solo donde se usan (`optimizeUniversalDefaults`, experimental: al compilar sale un aviso). `body::selection` basta en Chromium.
- **`data-cursor`** (cursor propio) en `<html>` recalcula la página entera: solo cambia al salir de la ventana, nunca con el foco de un campo (`blur` en captura llega de todos).
- En listas, solo las primeras filas llevan `fade-up` (`ENTER`). Las filas no llevan `content-visibility: auto`: se probó y duplicaba el coste de desplazar Hábitos y Finanzas.
- **Imán**: el destino cambia cada 32 ms (`MAGNET_STEP`) y la transición sigue en el compositor. Un `[data-magnet]` lleva **un** hijo con todo: cada hijo directo es otra transición.
- **Audio**: crear el `AudioContext` detiene la página (de 60 ms a más de 1 s). Con ratón se crea después de pintar el primer clic, que puede quedarse sin sonido; con el dedo, en el gesto.
- **Bloc abierto al recargar**: `main.jsx` pide su parte ya, sin esperar a montar. El service worker se instala de dos en dos archivos para no dejar en cola lo que pide la página.
- **Pestañas**: la nueva se dibuja a trozos (`useDeferredValue` en `App`) y el panel que sale no se vuelve a dibujar (`hold` en `CrossfadePanels`).

## 28. Fechas y paneles de un campo (`datepick.js`, `usePopover.js`, `components/DatePicker.jsx`)

- **Nunca `type="date"`**: `DatePicker` en todas partes (`tests/datepicker.test.js`). Valor y límites son claves `YYYY-MM-DD`; `''`, sin elegir, y solo se puede volver a ello con `clearable`.
- **Límites**: `min` y `max` incluidos; ni el teclado ni un acceso rápido salen de ellos. El formulario valida igual que antes.
- **Accesos** (`quick`): `GOAL_DATES`, `PAST_DATES` o los ids de `QUICK`. «Fin de año» es el 31 de diciembre; si ya no cabe en el límite, el del año siguiente.
- **Foco**: al abrir va al día; al elegir o con Escape vuelve al campo; al salir con Tab o pulsar fuera, el panel se cierra y el formulario no.
- **`usePopover`** (lo comparten `Select` y `DatePicker`): capa superior del navegador, colocación y cierre. El panel solo entra con `fade-up`.
- **Pruebas sin navegador** (`tests/shallow.js`): pinta un componente y deja usar sus controles; no ejecuta efectos, así que foco y medidas se comprueban en un navegador.

## 29. Accesos rápidos (`components/QuickLinks.jsx`)

- `QuickLinks` sale en la cabecera desde `lg` y debajo de ella en pantallas menores, en todas las pestañas. Lleva a los apartados *Metas* y *Notas* de Hábitos, que siguen ahí.
- `NotesButton` flota a la izquierda de la esfera de Dipas, a su misma altura (z-30: bajo modales, avisos y barra inferior). Se oculta con Dipas o el bloc abiertos, al seleccionar hábitos y dentro de Notas. Un punto avisa de borradores sin guardar. `App.jsx` abre el bloc flotante (sección 30).
- **Hoy**: `<aside>` es la columna lateral en `lg` y, en móvil, va entre la cabecera y los hábitos. La segunda fila de la cuadrícula es `1fr` para que una columna alta no baje la lista.

## 30. Bloc de notas, arrastre a una hora y desintegración (`notepad.js`, `drag.js`, `schedule.js`, `usePlan.js`, `shatter.js`, `components/notes/`)

- **Bloc** (`NotePad`): vive en `App.jsx`, fuera de los paneles de pestaña. Solo lo cierra su botón; Escape no. `atomdip:notepad:v1` `{ open, min, view, drafts }` guarda si está abierto, plegado y en qué nota: sobrevive a recargar.
- **Borradores**: se escriben con cada tecla y son **solo de este navegador** hasta *Guardar*: ni nube, ni respaldos, ni Dipas. Si el navegador no puede guardarlos, se avisa y siguen en memoria. `forget` los borra.
- **Conflictos** (`clash`, `toSave`): si la nota cambió o se borró en otro sitio, guardar crea una nota aparte. Borrar una nota aquí se lleva su borrador (`dropDraft`).
- **Capas**: bloc 44, Dipas 45, avisos 46, modales 50, fragmentos 57, lo arrastrado 59. Por debajo de 1024 px se pliega con Dipas abierto. Con teclado en pantalla se ajusta a `visualViewport`.
- **Arrastre** (`startDrag`): eventos de puntero, solo desde el asa (`touch-action: none`), para no quitar el scroll. Empieza a los 6 px, un `requestAnimationFrame` como mucho, la página avanza cerca de los bordes y el imán se detiene. Anulan: Escape, `pointercancel`, perder la ventana y soltar fuera. Desde otra pestaña lleva al Calendario.
- **Dónde cae**: mitad de arriba de una hora, en punto; la de abajo, y media. Sobre un día de la rejilla, abre *Programar a las…* con esa fecha; detenerse en él lo muestra. Sin arrastrar: el botón *Programar a las…* o tocar el asa.
- **Programar copia, no mueve**: la nota no cambia. Crea un hábito `once` con hora, y su nombre es la primera línea (60 caracteres) o el texto seleccionado. **Es lo único de una nota que sale de ella**: Dipas consulta los hábitos, y el formulario lo dice. Días pasados, no (`closedError`).
- **Repetir**: mismo texto, día y hora no duplica. Lo demás crea otro bloque, y *Deshacer* (10 s) los quita del último al primero.
- **Desintegración** (`shatter(rows, remove)`): primero borra (`flushSync`) y después anima, en una capa aparte y solo las filas que de verdad se fueron. Topes: 24 fragmentos por fila, 6 filas, 2 capas, 640 ms. Nada con movimiento reducido, pestaña oculta o fila fuera de la vista.
- **Salir durante «Eliminado»**: `HoldToDeleteButton` completa el borrado al desmontarse, una sola vez.

## 31. Dipas opera (`dipas/policy.js`, `dipas/operating.js`, `lib/undo.js`)

- **Decide la app**: `decide(propuestas, { trusted, limit, meter, doubtful })` en `turns.js`. El modelo no tiene ningún campo que lo cambie. Un tipo desconocido se confirma: `policy.js` lista lo permitido, no lo prohibido. **Al añadir una tarjeta nueva, decide ahí si puede ser directa.**
- **Motivos** (`WHY`, en este orden): `source` (algo no escrito por el usuario), `all` (confirmar todo), `danger` (borra, quita, abandona o cierra), `rate` (sin tipo de cambio), `doubt` (dudoso, supuesto o repetido), `amount` (llega al límite). Se guardan en la tarjeta y se explican en ella.
- **Origen** (`trustedTurn`): foto, voz, web o texto pegado, en el mensaje o en los últimos 20 que recibe el modelo. Por defecto, no es de fiar. Un dato de la app con texto hostil (el nombre de un hábito) no basta para saltarse nada: borrar y los montos altos se confirman igual, y los montos tienen que salir de lo que escribió el usuario.
- **Monto**: céntimos en la moneda base, sumados en todo el mensaje (`newMeter`), también entre vueltas del bucle. `settings.limit` (50000 por defecto; 0 = todo).
- **Una sola vez**: `applyCard` es el único sitio que guarda, para lo directo y lo confirmado. La misma llamada (`toolUseId`) no se repite; lo mismo con otra llamada se confirma. Al recargar, una tarjeta directa ya está resuelta. Una inversión creada lleva el id de su tarjeta.
- **Deshacer** (`undo.js`): compara las seis secciones antes y después, y guarda solo lo que cambió en `atomdip:dipas-undo` (este navegador; ni nube ni respaldos; lo borran *Empezar de 0*, quitar los datos y borrar la conversación). Vale el mismo día: ayer es de solo lectura. Se niega si el elemento cambió o si algo posterior depende de él. Lo restaurado lleva una marca de tiempo nueva para que sincronizar no traiga lo deshecho. Un cambio de dinero o de hábitos ya sincronizado sube como cualquier otro.
- **`SCHEMA` 23** (tipos de tarjeta, `direct`, `why`, `undone` y `limit`), sin SQL ni proxy.
