# AtomDip

Guía personal de hábitos con calendario. Muestra exactamente qué te toca hacer **hoy** y en qué días tienes programadas tus demás actividades (no todo se repite a diario).

- **Hoy**: hábitos programados para el día, marcar/desmarcar con un clic, barra de progreso y un modo de conciencia, un detonante opcional y una frase del día con su fuente, que se pueden apagar. En escritorio van en una columna al lado; en móvil, plegados arriba, para que los hábitos se vean al abrir.
- **Metas y Notas a un toque**: accesos fijos en la cabecera (en móvil, justo debajo) y un botón flotante de *Notas* junto a Dipas. Siguen también dentro de *Hábitos*.
- **Calendario**: vista mensual y semanal, con indicadores por día; al tocar un día ves y marcas sus hábitos, y ves sus ingresos y gastos. Cada día tiene además sus notas y un horario por horas donde soltar una nota para programarla. Filtro *Todo / Hábitos / Finanzas* (ver abajo).
- **Hábitos**: crear, editar y eliminar (nombre, meta opcional, color y frecuencia diaria, por días de la semana o **un solo día** con su fecha, para citas y tareas puntuales: aparecen solo ese día en *Hoy* y *Calendario*). Para eliminar, en toda la app, mantén pulsada la papelera 1,5 s.
- **Hora opcional** en hábitos, eventos, carpetas y subtareas: ordena el día y dibuja la línea de tiempo de hoy (ver *Hora y orden del día*).
- **Carpetas**: con días y subtareas marcables, p. ej. *Brazo* los lunes con sus ejercicios, o los ingredientes de una receta para un solo día (ver *Carpetas*).
- **Temporizador por hábito** con alarma al terminar (ver *Temporizador*).
- **Finanzas**: varios ingresos fijos (sueldo, alquileres…) que se abonan solos, gastos fijos recurrentes, ingresos extra, gastos por bloque con etiquetas libres, método 50/30/20 con porcentajes editables y periodo quincenal o mensual (ver abajo).
- **Dejar y moderar**: hábitos que quieres dejar del todo o limitar al mes, con su propia racha (ver *Dejar y moderar*).
- **Estadísticas**: tu nota del mes en Hábitos y en Finanzas (0-100 %), racha, lo que más te cuesta con un ancla concreta para cada caso, y cierre mensual con historial (ver *Estadísticas*).
- Modo oscuro por defecto o claro, con ocho temas (cuatro neón y cuatro sobrios), cinco paletas más y un creador de temas propios en *Ajustes › Apariencia*. Diseño responsivo.
- **Sonidos de interfaz** y **cursor propio**, los dos ajustables ([detalle](#sonidos-de-interfaz-y-cursor)).
- En español (por defecto) o inglés, en *Ajustes › Idioma* ([detalle](#idioma)).
- **Dipas**: asistente básico (modo Local gratis sin IA, o IA con tu clave gratuita de Gemini o Groq; Anthropic opcional) que agenda actividades, convierte un horario en hábitos, crea carpetas con subtareas, pone temporizadores, responde si te alcanza para una compra, renombra, mueve o elimina hábitos y eventos, registra gastos, ingresos extra y préstamos, elimina gastos fijos y crea ingresos fijos o les cambia el día, siempre con tu confirmación (ver abajo).
- **PWA**: se puede instalar en el celular o el escritorio y funciona sin conexión.
- **Respaldo**: exporta e importa tus datos (hábitos, carpetas, estadísticas y finanzas) como JSON desde el menú *Más opciones* (⋮) de la cabecera.
- **Cuenta y sincronización (opcional)**: con correo y contraseña, tus datos se copian en la nube y en tus otros dispositivos. Sin cuenta, todo funciona igual menos el *Perfil*, que la pide (ver *Cuenta y sincronización*).

Hecho con React + Vite + Tailwind CSS + lucide-react. Sin backend propio: opcionalmente, un proxy para Gemini ([`proxy/`](proxy/README.md)) y Supabase para las cuentas ([`supabase/`](supabase/schema.sql)).

## Hora y orden del día

Campo **Hora (opcional)** en hábitos, eventos, carpetas y subtareas (en estas, tras el botón del reloj). Es cuándo empieza; el **Tiempo** (temporizador) es cuánto dura. Los hábitos a dejar o moderar no llevan hora.

- **Orden**, igual en *Hoy*, *Calendario* y *Hábitos*: primero lo que tiene hora, de más temprano a más tarde; al final, lo que no. Los empates conservan su orden. Una carpeta sin hora propia va donde empieza su primera subtarea con hora. Una sola función: `sortByTime` en `src/lib/times.js`.
- **Línea de tiempo**: en *Calendario*, con el día de hoy elegido, muestra la hora actual, lo siguiente y cuánto falta para cada bloque. Se actualiza cada minuto, se detiene con la pestaña oculta y pasa sola al día nuevo a medianoche. **No avisa ni suena**: solo orienta (para eso, *Alarma a esa hora*; ver *Sueño y Alarmas*). En otros días se ve la lista por hora, sin cuenta atrás.
- **24 h o 12 h**: en *Ajustes › Formato de hora* (24 h por defecto; se guarda en este navegador, `atomdip:time-format`). El selector de hora es el del dispositivo y usa su propio formato.
- **Horas que ya tenías en la nota** («15:00 · con Ana»): se leen como hora sin tocar tus datos; pasan al campo cuando editas ese hábito. «Lun 18:00 · Mié 7:00» no es una sola hora y se queda como nota.
- Cambiar la hora cuenta desde hoy: los días pasados conservan la suya.

## Carpetas

Botón **Nueva carpeta** (en *Hoy* y *Hábitos*; en el móvil, en *Hoy*, solo el icono): nombre, color, frecuencia (diaria, días de la semana o un solo día; obligatoria) y de 1 a 30 subtareas. *Enter* pasa a la siguiente y puedes pegar una lista, una por línea.

- En *Hoy* y en el detalle del *Calendario* se despliega con sus subtareas; el círculo marca o desmarca todas. En las celdas del calendario, con espacio, se ve «Brazo 2/5».
- **El marcado es por fecha**: el lunes que viene empieza sin marcar.
- **Progreso**: una carpeta cuenta como un elemento, hecho cuando lo están todas sus subtareas.
- **Editar y eliminar** en *Hábitos*, manteniendo pulsada la papelera (también en cada subtarea guardada; desaparece desde hoy al guardar). Los días pasados se siguen viendo como fueron; de hoy en adelante se recalcula.

## Temporizador

En *Nuevo hábito* / *Editar hábito*, el interruptor **Tiempo** (apagado por defecto) muestra un botón de reloj que abre el selector de horas, minutos y segundos (de 1 s a 23 h 59 min 59 s). Junto al hábito aparece el contador, con iniciar, pausar y reiniciar; se inicia el día que toca. Las carpetas no llevan temporizador.

- La cuenta se guarda por su **hora de fin**: sobrevive a cambiar de sección o de pestaña, recargar y suspender el equipo.
- **Al terminar** suena una alarma (sintetizada con Web Audio, sin archivos) de unos 12 s y sale un aviso en cualquier sección, con *Detener* y *Marcar como hecho* (este último solo si sigue siendo el día en que empezó: pasada la medianoche ya no se puede marcar). Terminar **no** marca el hábito por sí solo. Con varias pestañas abiertas suena en una.
- **Límites**: no hay notificaciones. Con la app cerrada no suena: al volver a abrirla ese mismo día verás que terminó y a qué hora, en silencio (igual si el equipo estuvo suspendido). En el móvil, con la pantalla bloqueada o la app en segundo plano, el sistema puede pausarla y no sonar. Si recargas, el navegador exige tocar la página una vez para permitir el sonido; si no pudo sonar, el aviso lo dice.

## Sueño y Alarmas

*Hábitos › Sueño*, con dos pestañas: **Mi sueño** y **Alarmas**. La semana sale también en *Estadísticas › Sueño*, y un resumen en *Hoy*.

**AtomDip no sustituye al despertador del teléfono.** Una web solo puede sonar con la página abierta y a la vista: cerrada no se ejecuta nada, en segundo plano el navegador la frena o la congela, y con el teléfono bloqueado suele pararla. La pantalla de Alarmas lo dice siempre, y también al activar la primera. Para algo importante, pon la del teléfono.

- **Alarmas**: despertar o recordatorio, con etiqueta, días (o una sola vez), tono y posponer (5, 10 o 15 min, tres veces como mucho). Si nadie la apaga, calla a los 5 min. Con varias pestañas suena en una; la misma alarma no suena dos veces el mismo día.
- **En un hábito con hora**, *Alarma a esa hora* (o la campana de su fila) la enlaza: sigue la hora, los días y el nombre del hábito, y se va con él. También en carpetas.
- **Lo que ayuda**: *Modo mesita* mantiene la pantalla encendida con el reloj (si el navegador lo permite); al volver a la app se avisa de la *alarma perdida*; hay notificación si das permiso (solo sale si el navegador sigue ejecutando la app); y *Pasar al calendario* crea un `.ics` con aviso para el calendario del teléfono. Si el navegador no deja sonar sin un toque, la pantalla lo dice.
- **Anotar la noche**: un reloj de 24 horas. Arrastra la luna (dormir), el sol (despertar) o el arco entero, a saltos de 15 min con un clic suave y una vibración ligera si el teléfono la permite. Con teclado, las flechas mueven 15 min. Debajo siguen los campos para escribir la hora exacta. La luna del centro se llena según tu objetivo, y los puntos marcan ciclos de unos 90 min: son orientativos.
- **País y zona horaria**: al empezar, al crear la cuenta, en *Ajustes* o con *Cambiar región* en Alarmas. Es opcional, no se pide la ubicación y sin elegir vale la del dispositivo. **Solo mueve la hora de las alarmas y del sueño**: «hoy» sigue la fecha del dispositivo, así que cambiarla no reabre días ni toca rachas.
- **Registrar**: a mano, o con *Me voy a dormir* y *Ya desperté* (o al apagar el despertador). Solo se anota el despertar de hoy, de 30 min a 18 h; los días pasados no se editan. Las horas se cuentan entre instantes reales, también si cruzan la medianoche o un cambio de hora.
- **Porcentaje**: horas ÷ objetivo, hasta 100 %. El objetivo es 8 h por defecto y va de 4 a 12; por debajo de la base (7 h en adultos) avisa. Con edad declarada en Alimentación: 13 a 17 años, de 8 a 10 h; menos de 13, de 9 a 12 h.
- **Calificación** (*Óptima*, *Estable*, *Irregular*, *Déficit*): con 4 noches o más de las últimas 7. Usa la base de tu edad y no tu objetivo, para que bajarlo no la mejore. Las reglas se leen en pantalla.
- **Cuándo puede bajar tu alerta**: inercia al despertar, bajón de la tarde y falta de sueño. Es una *estimación orientativa (no médica)*.
- **Tras una noche corta**, *Hoy* y Dipas sugieren quedarse con lo esencial. No cambia metas, hábitos ni rachas. Dormir no da XP ni insignias.
- **Privado**: el sueño, las alarmas y la región no van al perfil público, a Socios ni a la IA. Con sesión, se copian en tu cuenta.

Reglas y fuentes: `docs/contratos.md`, sección 26.

## Sonidos de Enfoque

Ruido **marrón**, **rosa** y **blanco**, **lluvia suave** y dos **binaurales** (40 y 6 Hz de diferencia entre los oídos; requieren audífonos). Se calculan en el dispositivo con Web Audio: no hay archivos de sonido y funcionan sin conexión.

- **Dónde**: una línea en *Hoy* y otra bajo cada hábito con la cuenta en marcha o en pausa. El nombre abre el panel: pistas, volumen, silencio rápido y *Pausar al terminar el bloque*. Sigue sonando al cambiar de sección.
- **Nunca suena solo**: hay que pulsar reproducir, también después de recargar. Elegir una pista no la inicia; si ya sonaba, cambia con un fundido de 300 ms.
- **Pausar al terminar el bloque** (activado): calla cuando llega a cero la última cuenta en marcha. Pausar, reiniciar o cancelar una cuenta no lo toca, y sin temporizador suena hasta que lo pares. Durante la alarma, si sigue sonando, baja a la cuarta parte.
- **Nivel**: empieza a la mitad. Al máximo, los ruidos miden -21 LUFS y los binaurales -24, con picos de -7 dBFS como mucho: suenan parecido y no recortan.
- **Segundo plano**: en el ordenador sigue con la pestaña oculta. En el móvil depende del sistema: en iPhone, el modo silencio lo calla y suele pararse al bloquear la pantalla o cambiar de app. Al volver intenta seguir; si el navegador pide un toque, la línea lo dice.
- **Qué esperar**: sirve para tapar ruido. En los binaurales, los estudios dan un efecto moderado y muy variable, y a 40 Hz se contradicen. No hay frecuencias «sanadoras», y `tests/focus-sound.test.js` impide que entren.
- **Privado**: la pista y el volumen se guardan solo en este navegador (`atomdip:focus-sound`). No van en la cuenta, los respaldos, el perfil público, Socios ni Dipas.

## Sonidos de interfaz y cursor

*Más opciones › Ajustes*. Los dos se guardan solo en este navegador (`atomdip:ui-sound`, `atomdip:cursor`): no van en la cuenta ni en los respaldos.

**Sonidos de interfaz** (activados): un clic seco al pulsar, otro al marcar un hábito y dos notas suaves al confirmar, completar el día, subir de nivel o avisar. Se sintetizan al momento, sin archivos.

- **Un gesto, un sonido**: si el toque guarda algo, suena solo eso. Cambiar de pestaña o de apartado no suena. Entre dos hay al menos 70 ms.
- **Nunca suenan solos**: solo tras un toque o una tecla, no al abrir la app ni por lo que llega de otro dispositivo.
- **El primer clic con ratón** tras abrir la app puede no sonar: preparar el audio detiene un momento la página, y se hace después de mostrar lo que abriste.
- **Silencio**: callan con la pestaña oculta, con el interruptor apagado o con el volumen a cero. La web no puede saber si el equipo está en silencio: en iPhone el interruptor de silencio suele callarlos; en los demás siguen el volumen multimedia.
- No paran los Sonidos de Enfoque ni la alarma: comparten el mismo audio.

**Cursor**: *Anillo* (por defecto), *Punto y halo*, *Mira*, *Magnético* (el anillo se acerca al centro de los botones principales) o *Del sistema*.

- Solo con ratón o panel táctil. En pantallas táctiles, con movimiento reducido o con contraste forzado se usa el del sistema, y Ajustes dice por qué.
- El cursor normal se oculta solo mientras el otro está pintado: vuelve al salir de la ventana o si algo falla. En campos de texto, listas desplegables, botones desactivados, al seleccionar texto y al arrastrar o redimensionar se ve siempre el normal.
- Sobre texto, listas, menús y botones juntos se encoge a un punto, para no tapar lo que lees ni lo que vas a pulsar.
- **Volver al del sistema rápido**: menú *Más opciones* de la cabecera, *Usar el cursor del sistema*. El mismo sitio devuelve el que tenías.

## Finanzas

Pestaña *Finanzas*, junto a *Hoy* y *Calendario*.

- **Periodo**: el menú *Opciones de Finanzas* (⋮, junto a las flechas) cambia entre **Quincenal** y **Mensual**. Mensual = mes calendario; quincenal = del 1 al 15 o del 16 al último día del mes. Con las flechas ves periodos anteriores o siguientes; *Actual* vuelve al de hoy.
- **Ingresos fijos** (sección propia, justo antes de *Gastos fijos* y con el mismo aspecto): puedes tener **varios**. Cada uno es *un nombre, un monto y un día del mes* (p. ej. `Depa 2B – Carlos`, `S/ 950.00`, día 10). Ese día se registra solo un abono **Automático** que se suma al disponible y queda en el historial. Cada fila muestra `Día N · próximo <fecha>`, el monto en verde, y el botón «⋯» despliega el interruptor para pausar/activar, **Editar**, **Duplicar** y eliminar (los abonos ya registrados se quedan). El encabezado muestra el total mensual de los activos y lo que aún falta por llegar en el periodo. Si cobras dos veces al mes, crea dos ingresos (o duplica uno y cambia el día). Ejemplo: quien alquila tres departamentos crea tres ingresos, días 3, 10 y 25, cada uno con su monto.
  - El modal pide solo nombre, monto y día; la fecha de inicio está en *Opciones avanzadas* (por defecto hoy). Si el día de este mes ya pasó, el modal avisa de que ese abono no se registrará, salvo que elijas una fecha de inicio anterior (entonces se registra al guardar).
- **Ingresos extra**: monto, fecha y descripción. Se suman al periodo según su fecha.
- **Pagos recurrentes** (los «gastos fijos» de las reglas de abajo): alquiler, servicios, membresías… con nombre, monto, bloque del método y etiqueta opcional, día del mes y, tras «⋯», interruptor activar/pausar, editar y eliminar. Encima de la lista, una línea dice si caben en tu ingreso o qué bloque se pasa; al abrirla sale el detalle. El día indicado se registra solo un gasto **Automático** que descuenta del disponible y entra al historial y al presupuesto.
- **Reglas de la programación automática** (ingresos fijos y gastos fijos):
  - *Fin de mes*: si el día no existe en el mes (29, 30 o 31 en meses cortos), se ejecuta el último día de ese mes (28 o 29 de febrero según el año).
  - *Fecha de inicio*: por defecto hoy. Si el día de este mes ya pasó, no se registra hacia atrás, salvo que elijas una fecha de inicio anterior.
  - *Puesta al día*: al abrir la app, al volver a la pestaña o al pasar la medianoche se registran los vencimientos pendientes desde la última fecha revisada hasta hoy (inclusive), cada uno con su fecha real, aunque la app lleve meses sin abrirse.
  - *Sin duplicados*: cada regla guarda la última fecha procesada y cada movimiento generado lleva su regla + fecha de ocurrencia como clave única, así que recargar, abrir dos pestañas o importar un respaldo no duplica nada.
  - *Editar* una regla solo afecta a los próximos movimientos (si corriges el monto de un gasto fijo cuyo cargo de hoy ya se registró, ese cargo conserva el monto anterior: edítalo en *Gastos del periodo*); *pausar* hace que lo que caiga durante la pausa no se registre (al reactivar se sigue desde hoy); *eliminar* conserva lo ya registrado. Los movimientos automáticos se pueden editar o borrar uno a uno y no se vuelven a generar.
- **Disponible** = abonos de ingresos fijos ya acreditados en el periodo + ingresos extra del periodo − gastos del periodo. Cada periodo es independiente: lo que sobra de una quincena no pasa a la siguiente.
- **Quincenal / Mensual**: cada periodo cuenta los abonos cuya fecha cae dentro de él; cada ingreso fijo cuenta **entero en la quincena donde cae su día** (no se reparte a la mitad). Con alquileres los días 3, 10 y 25, la 1.ª quincena recibe los del 3 y el 10, y la 2.ª el del 25. Los periodos pasados muestran exactamente lo registrado.
- **50 / 30 / 20**: se calcula sobre el **ingreso esperado** del periodo = abonos de ingresos fijos (acreditados + los de ingresos fijos activos que aún faltan en el periodo) + ingresos extra. Así el presupuesto del mes no cambia según el día en que lo mires. Se reparte en Necesidades, Gustos y Ahorro / Inversión según tus porcentajes (50, 30 y 20 % por defecto); cada bloque muestra asignado, gastado y restante, y se marca en rojo suave si se excede. *Gastado* es solo lo ya cargado: un gasto fijo activo cuyo día aún no llega en el periodo aparece en su bloque como **Por cargar** (tramo rayado y más tenue en la barra) y el texto pasa a `Restan S/ X · S/ Y comprometidos`, donde X ya descuenta lo por cargar; si lo pendiente haría exceder el bloque, se avisa en rojo suave. El Total hace lo mismo con todos los gastos fijos pendientes. El **Disponible** no resta lo por cargar hasta que se registra el día del cargo. Lo que registras en Ahorro / Inversión cuenta como “gastado” de ese bloque (dinero apartado).
  - *Porcentajes editables*: el icono **Ajustar** de la tarjeta abre un editor con una barra de tres colores (arrastra los separadores, o usa las flechas del teclado) y, por bloque, `−` / `+` (de 5 en 5) o el número exacto. Enteros de 0 a 100; un bloque puede quedar en 0 %. Los separadores pasan puntos entre dos bloques vecinos; al editar un número los otros no se mueven: se ve el total y **Guardar** queda bloqueado hasta que sume 100 %, con un botón que propone el ajuste (`Ajustar a 60 / 24 / 16`: conserva lo último que tocaste y reparte el resto en proporción).
  - Los montos del editor usan el ingreso esperado del **mes actual** (acreditado + por llegar + extras), también en vista quincenal.
  - El título muestra los valores activos (`Método 60 / 20 / 20`). **Restablecer 50/30/20** está en el editor y cambia el borrador (falta Guardar).
  - Se guardan en `atomdip:finance:v2` (`budgetSplit`), entran en los respaldos y se aplican a **todos** los periodos, también a los pasados. Datos o respaldos sin ese campo (o con valores inválidos) usan 50/30/20.
  - El reparto es en centavos y las partes suman exactamente el ingreso (cada una difiere como mucho 1 centavo de su porcentaje).
- **¿Me alcanza? (gastos fijos frente al ingreso)**: no hace falta esperar al día del cargo.
  - *Disponible proyectado* (bajo el Disponible actual): `Disponible actual − gastos fijos activos aún por cargar en el periodo`. Si aún faltan abonos de ingresos fijos en el periodo, también *Al cierre del periodo* = `Disponible actual + abonos de ingresos fijos por llegar − gastos fijos por cargar` (igual al “libre” del Total del método). El Disponible actual no cambia: sigue contando solo lo ya cargado. Si al cierre quedaría en negativo se avisa en rojo suave: `Tus gastos fijos superan tus ingresos del periodo en S/ X` cuando los fijos del periodo (cargados + por cargar) superan a ingreso + extras del periodo, o `al cierre te faltarían S/ X` si el faltante viene de otros gastos.
  - *Plan de gastos fijos* (sección **Gastos fijos**): total de fijos activos al mes frente a la suma mensual de los ingresos fijos activos (con su %), y por bloque los fijos frente a lo asignado al mes por tus porcentajes (`Necesidades: fijos S/ 7,000.00 de S/ 750.00 asignados · te excedes por S/ 6,250.00`). Los pausados no cuentan; los ingresos extra no entran (son irregulares). No depende de hoy ni de la fecha de inicio: es el régimen de cada mes.
  - *Quincenal*: además se muestra la quincena del periodo. Cada gasto fijo cuenta **entero en la quincena donde cae su día** (1–15 → 1.ª; 16–31 → 2.ª; 29–31 caen el último día del mes, siempre en la 2.ª); **no se reparte a la mitad**. El ingreso de cada quincena es la suma de los ingresos fijos activos cuyo día cae en ella (un único sueldo el día 30 deja la 1.ª quincena sin ingreso, y se avisa). El Disponible proyectado de una quincena solo resta los fijos cuyo cargo cae dentro de ella.
  - *Al crear o editar un gasto fijo*: el modal muestra, mientras escribes monto, día o bloque, cómo quedaría su bloque (`Con este gasto, Gustos quedaría en S/ 170.00 de S/ 450.00 al mes` o `te excedes por S/ Z`), el total de fijos frente al ingreso y, en vista quincenal, la quincena donde cae.
- **Gastos: bloque y etiqueta**: cada gasto tiene monto, fecha y uno de los 3 bloques (**Necesidades**, **Gustos**, **Ahorro / Inversión**). No hay categorías que configurar: la **Etiqueta (opcional)** es texto libre («Galleta» en Gustos, etiqueta «Comida»). Una etiqueta nueva se guarda sola y la próxima vez aparece como sugerencia. Los gastos que ya tenían descripción la conservan en *Detalle*. Lógica en `src/lib/tags.js`.
- **Ahorro o inversión**: al elegir el bloque **Ahorro / Inversión**, el gasto pregunta cuál de los dos fue y deja vincularlo, si quieres, al **fondo de emergencia**, a una **meta de ahorro** o a una **inversión** (si no hay, el botón *Añadir meta* o *Añadir inversión* abre el alta sin perder lo escrito). **Al guardar una inversión desde un gasto nuevo** se registran las dos cosas y se cierran los dos formularios: el gasto sale una sola vez, con el monto de la inversión, y descuenta de *Disponible actual*. Si el gasto ya decía otro monto, se avisa antes de guardar. Desde un gasto que ya existía solo se vincula. En el presupuesto y en Estadísticas siguen sumando juntos. Lo vinculado a una meta suma solo a esa; lo del fondo, a la Base de la [pirámide](#pirámide-de-resiliencia) y a ninguna otra meta; vincular a una inversión solo las relaciona, sin tocar su costo ni su ganancia. Los gastos anteriores, los fijos y los de Dipas quedan sin clasificar hasta que los edites.
- **Si vienes de una versión con categorías**: al abrir la app, cada gasto y gasto fijo pasa al bloque de su categoría y el nombre de la categoría queda como etiqueta; las categorías propias sin gastos quedan como sugerencias. Lo mismo ocurre con respaldos antiguos y con los datos de la nube. Los datos anteriores se quedan intactos en `atomdip:finance:v1`: en *Ajustes › Finanzas antes de la actualización* puedes descargar esa copia o eliminarla (solo se descarta sola si el navegador se queda sin espacio, o al borrar los datos o cambiar de cuenta).
- **Historial**: filtros por rango (periodo, mes, 3 meses, año, todo o personalizado), tipo (gastos, ingresos extra, abonos de ingresos fijos o todo), bloque y etiqueta (tras *Bloque y etiqueta*) y búsqueda; resumen por etiqueta con total y porcentaje (toca una para filtrar), y lista cronológica.
- **Moneda**: hay una moneda base (menú *Opciones de Finanzas*; la eliges en la primera pantalla, antes del primer registro o al crear una cuenta; a quien ya tenía montos no se le pregunta) y cada movimiento o regla fija puede ir en otra (ver *Otras monedas*).
- **Migración desde el ingreso fijo único** (versiones anteriores, automática al abrir o al importar un respaldo):
  - *Con días de pago*: se crea un ingreso fijo por cada día (`Ingreso fijo`, o `Ingreso fijo 1` / `Ingreso fijo 2`) con el monto repartido como antes, el mismo estado activo/pausado, fecha de inicio y última fecha revisada. Los abonos ya registrados se asignan al ingreso de su día, así que no se duplican ni se pierden.
  - *Sin días de pago* (antiguo modo clásico): se crea `Ingreso fijo` con el monto mensual el día 1 (en vista quincenal, dos ingresos, día 1 y día 16, con la mitad cada uno) que empieza el 1.º del mes actual; se registra a lo sumo el abono de este mes, así que el periodo actual muestra lo mismo que antes. Los periodos anteriores, que antes calculaban el ingreso sin guardarlo, ahora muestran solo lo realmente registrado (sin ingreso fijo). Si ya había abonos este mes, no se genera el del día 1.
- Los montos se guardan en centavos (enteros) para evitar errores de redondeo.

### Pirámide de resiliencia

En el resumen de *Finanzas*, tres pisos que se llenan con lo que anotas. Una tira bajo *Disponible actual* los resume: toca un piso para abrir su panel o *Ver completa* para ir al dibujo. Pulsa uno para ver su porcentaje, cuánto falta, registrar un aporte o preparar la meta con Dipas (que solo se crea si confirmas). **Es una guía, no asesoría financiera.**

| Piso | Se llena con | Objetivo |
|---|---|---|
| **Base** (fondo de emergencia) | Ahorro con destino *Fondo de emergencia*, lo aportado a la meta que elijas como fondo y el saldo que declares | Un mes de necesidades × 1, 3, 6 o 12 meses. El mes es lo mayor entre tus gastos fijos de Necesidades y su parte de tus ingresos fijos |
| **Metas y patrimonio** | Ahorro vinculado a una meta | La suma de tus metas de ahorro; lo que sobra en una no tapa a otra |
| **Inversión y crecimiento** | Aportes marcados como *Inversión* | El mismo monto que la Base, como referencia de equilibrio |

- **Si usas el fondo**: *Usé parte del fondo* o *Ajustar el saldo* en el panel de la Base. No crea ningún movimiento; el gasto se anota aparte, como siempre.
- **Sin destino**: el ahorro sin clasificar no llena ningún piso. Aparece en una lista con *Asignar*.
- **Inversiones**: cuentan por el aporte anotado como gasto, no por su valor de hoy. Las que no tienen ese gasto se nombran, sin sumarlas; lo aportado a una ya terminada deja de contar.
- **Base incompleta**: los pisos de arriba se ven más tenues, con un aviso. Nada se bloquea.
- **Alto interés**: 20 % efectivo anual o más (una tasa mensual se convierte). Esas deudas agrietan la Base y se listan en su panel, sin cambiar el porcentaje.
- **Sin gastos ni ingresos fijos** no hay objetivo que calcular: se muestra lo guardado, sin porcentaje.
- El presupuesto 50/30/20 y Estadísticas siguen sumando *Ahorro / Inversión* junto.

### Pagos recurrentes

Una sola lista en *Finanzas*, con filtros *Todos · Fijos · Suscripciones*, subtotales y el total comprometido al mes en tu moneda principal (también por bloque y por moneda; las cuotas de *Deudas* van en su propia línea). Cada pago es **Fijo** (obligaciones y servicios base) o **Suscripción** (membresías y apps, **mensuales** o **anuales**, con su mes de cobro), y el tipo se cambia al editarlo. Cada registro lleva nombre, monto, moneda, bloque y día de cobro, y se carga solo con las reglas de arriba. La anual cuenta 1/12 al mes y se cobra entera en su mes. Desde 3 días antes de un cobro aparece un aviso discreto en *Finanzas* y en *Hoy* («Netflix se cobra en 2 días»).

### Inversiones

Subsección de *Finanzas* (*Resumen · Inversiones · Historial*), sin pestaña nueva. Anota cripto, oro y metales, acciones y ETF o un activo o proyecto propio: fecha, costo, moneda (si no es la principal, con su tipo de cambio congelado), cantidad (en cripto, metales y acciones se estima sola con el monto) y **moneda de consulta**, que solo cambia cómo se ve (por inversión o para todas; los totales siguen en la principal). La compra no crea un gasto salvo que marques *Registrar también como gasto de Ahorro / Inversión*.

- **Costo unitario**: con el monto y la cantidad se calcula solo (S/ 100 entre 60 unidades: ≈ S/ 1.67 por unidad), también en compras al por mayor para reventa. No se guarda ni se toma como valor actual. Cuánto vale hoy es opcional: *Precio a mano*, en la tarjeta de la inversión.
- **Retornos**: en *Ingreso extra* (o con *Registrar retorno* en la tarjeta), marca *Marcar como retorno de inversión* y elige la inversión. La barra muestra el capital recuperado: «Te faltan S/ 80.00 para recuperar tu inversión» y, al llegar al costo, «Inversión recuperada» con la ganancia sobre él. Hasta entonces es capital que vuelve, no ganancia, pero cuenta en la base del 50/30/20 como todo ingreso extra.
- **Terminar**: fecha y lo cobrado (0 si nada); antes de confirmar ves **Pérdida**, **Sin ganancia ni pérdida** o **Profit**. Se puede reabrir. Terminada, sus retornos no se cambian. Eliminar una inversión deja en Finanzas sus ingresos y el gasto de su compra.
- **Estadísticas de inversión**: costo, devuelto, valor, resultado, rendimiento sobre el costo y días desde la compra (promedio anual solo desde un año). Describe lo que pasó; no es asesoría ni pronóstico.
- **Automático**: escribe el nombre o el símbolo (`bitcoin`, `SOL`, `oro`, `AAPL`) y el monto. La app muestra qué activo detectó (se puede cambiar; si hay varios, eliges tú), toma el precio de ese momento, lo pasa a tu moneda y propone las unidades, que puedes corregir con las que recibiste de verdad. Ese precio queda guardado como *Precio al comprar*, y la tarjeta muestra valor actual y ganancia o pérdida en moneda y en %.
- **Compra de otro día**: usa el precio y el tipo de cambio de esa fecha. Si no los hay, te pide lo que pagaste por unidad o la cantidad; nunca usa los de hoy. Las inversiones ya registradas sin activo o cantidad no se tocan: la tarjeta ofrece *Completar*.
- **Precios y tipos de cambio**: apagados hasta que aceptas el aviso (en la vista o en el propio formulario), y con interruptor. Solo se consultan con *Inversiones* abierta o al añadir una desde un gasto: cripto en Coinbase, metales en gold-api.com y tipos de cambio (y metales de días pasados) en [Frankfurter](https://frankfurter.dev). Reciben el activo, las monedas, la fecha de compra y tu IP, nunca montos ni cantidades. Cada precio dice si está en línea, es el último conocido (con su hora) o lo escribiste tú. Si guardaste un tipo en *Tipos de cambio*, manda el tuyo, y la tarjeta avisa si se aleja más de 1 % del de referencia.
- **Acciones y ETF**: ningún servicio fiable las da sin clave. Con una clave gratuita de [Twelve Data](https://twelvedata.com/pricing) (uso personal, EE. UU., 8 consultas por minuto y 800 al día) se calculan igual; se guarda solo en ese navegador, nunca en la nube ni en los respaldos. Sin ella, precio a mano. *Mercadería o proyecto propio* nunca se consulta.
- **Con Dipas**: «crea una inversión de 300 en Bitcoin», «cambia…» o «elimina…», y registrar un retorno o el cierre. Eliminar y cerrar piden siempre confirmación.

### Deudas

Subsección de *Finanzas*. Sin deudas activas dice «Sin deudas por el momento.» Se anota nombre, capital, moneda, tasa (vacía = 0 %; **anual/TEA** o **mensual**), cuotas en total y ya pagadas, próxima fecha y tipo.

- **Cálculo**: cuota fija (sistema francés); la TEA pasa a mensual con `(1 + TEA)^(1/12) − 1` y la última cuota absorbe el redondeo. Muestra cuota estimada, interés pagado y por venir, y lo que falta. **Es una estimación**: no incluye seguros, comisiones ni mora; manda el cronograma de quien prestó.
- **Abonos**: *Registrar abono* enseña qué cambia y pide confirmar. Cada abono es un gasto vinculado: si lo corriges o borras, la deuda se recalcula. Un monto menor queda a cuenta y no mueve la fecha; uno mayor adelanta cuotas. No se puede abonar más de lo que falta. *Dar por pagada* no registra ningún gasto y se puede reabrir.
- **Deuda mala** (consumo): sus abonos cuentan en *Gustos*. Allí ves cuánto se fue en deudas y cuánto queda para gustos nuevos, y sale en el veredicto del mes y del año. Si el nombre parece una necesidad (salud, estudios), la app lo avisa y ofrece *Necesidades*; no lo cambia sola.
- **Deuda buena** (financia una inversión o proyecto): sus abonos van en *Ahorro / Inversión*, sin contar como ahorro para tus metas. Mientras se paga, la tarjeta de la inversión dice cuánto falta para pagar la deuda, frente a lo que ya devolvió.
- **Avisos**: la próxima cuota sale en *Finanzas*, *Hoy* y *Calendario*. Las cuotas no se cargan solas ni se descuentan del disponible hasta que registras el abono.

### Otras monedas

- En movimientos y reglas fijas se elige la moneda, el monto original y el **tipo de cambio, que escribes tú** (la app no lo busca, salvo en *Inversiones*; puede proponer tu tipo de referencia o el último que usaste, con su fecha). El equivalente en la moneda base queda **congelado** en esa operación, y sumas, presupuesto y notas lo usan.
- Las listas muestran el monto original junto al convertido, y hay un desglose por moneda. Con más de una en el periodo, *Saldo por moneda* muestra cada una por separado y el total en la base.
- El tipo de referencia de cada moneda se edita en *Opciones de Finanzas › Tipos de cambio*; vacío lo quita. Solo rellena operaciones nuevas.
- Lo que se carga solo desde una regla en otra moneda queda **por confirmar** con el tipo de la regla, hasta que confirmas el que te aplicaron (*Tipos por confirmar*).
- La moneda base se puede cambiar libremente sin montos; con montos, solo como corrección de etiqueta y confirmándolo; queda bloqueada si hay montos en otra moneda o un año borrado. **Nunca convierte**.

## Finanzas en el Calendario

El *Calendario* muestra los ingresos y gastos junto a los hábitos, con el nombre que les pusiste. Es de **solo lectura** y se calcula al momento desde *Finanzas* (`src/lib/calendarFinance.js`): no se guarda nada aparte, así que editar o borrar allí cambia el calendario.

- **Marcas**: ▲ menta = ingreso, ▼ ámbar = gasto. Relleno = registrado; solo contorno = programado. La forma los distingue de los hábitos (círculos y etiquetas con fondo) también sin depender del color.
- **Qué sale**: hoy y los días pasados, solo los movimientos registrados, con su fecha y monto reales. Después de hoy, además, las próximas fechas de los ingresos y gastos fijos **activos** (desde su fecha de inicio; día 29–31 → último día en meses cortos). Un movimiento automático que borraste no reaparece, y nada sale dos veces.
- **Celdas**: en *Mes*, hasta 3 marcas en móvil, 1 línea en tablet y 2 en PC, con «+N»; *Semana* muestra todos los nombres y, desde tablet, el monto.
- **Detalle del día**: secciones *Hábitos* y *Finanzas*, con monto, estado y balance del día si hay más de un movimiento. Al pulsar un movimiento se abre *Finanzas* en el periodo de esa fecha con su fila resaltada (si está programado, la del ingreso o gasto fijo).
- **Filtro** *Todo / Hábitos / Finanzas*, en el menú junto a *Mes/Semana*: afecta a las celdas y al detalle; se recuerda en `atomdip:calendar-filter` (no entra en los respaldos).

## Integridad temporal

Los hábitos, carpetas y subtareas **solo se marcan y desmarcan hoy**, según la fecha local del dispositivo. El resto es de solo lectura.

- **Calendario**: los días pasados se abren para ver qué se hizo y qué faltó. Un candado indica «Día cerrado · solo lectura» y el mismo texto sale al intentar marcar, con ratón, dedo o teclado. En días futuros: «Aún no llega · se marca ese mismo día». Si pasa la medianoche con la app abierta, *Hoy* cambia de día.
- **Editar o eliminar cuenta desde hoy**: al cambiar el nombre, la meta, la hora, los días o las subtareas, o al eliminar, se archiva cómo era antes (`archive`, y `since` en el hábito vigente). Calendario, nota y racha leen los días pasados con esa versión. El color y el temporizador no se archivan.
- **Eventos de un día**: no se crean, mueven ni editan en una fecha pasada. Uno pasado sí se puede llevar a hoy o más adelante; en su día queda lo que hubo.
- **Dipas** no tiene herramienta para marcar. Si le pides marcar o corregir otro día, responde: «El día cerrado no se reescribe; la nota y la racha se construyen hoy.» Una tarjeta de ayer confirmada hoy se vuelve a validar.
- **La zona horaria elegida en Ajustes o Alarmas** no interviene aquí: solo mueve alarmas y horas de sueño.
- **Lo que aún puede cambiar el pasado**: cambiar el reloj o la zona horaria del dispositivo; importar un respaldo, restaurar una copia o elegir la versión de la nube (son restauraciones y reemplazan los datos); y editar los datos del navegador a mano. Lo editado o eliminado antes de esta versión no se guardó y no se puede reconstruir.

La única excepción es **borrar un año**, que quita su detalle y solo se hace a mano (ver *Resumen anual*).

- **Programar una nota** sigue la misma regla: solo hoy o fechas futuras.

La regla está en `src/lib/timeline.js` y en `applyToggle`, `applySave` y `applyDelete` de `src/lib/useStore.js`.

## Metas

En *Hábitos › Metas*: algo concreto con fecha límite (desde mañana), sostenido por 1 a 5 hábitos que ya tienes o por un monto que ahorrar; hasta 30 abiertas. **No se rebajan ni se posponen**: solo el día en que la creaste se puede eliminar o, con Dipas, corregir su título, monto o fecha límite. La fecha se elige en un calendario propio, con accesos a *30 días*, *3 meses* y *Fin de año*; con teclado: flechas, Re Pág y Av Pág (mes; con Mayús, año), Intro y Escape. Es el mismo en todos los formularios.

- **De hábitos**: la marcas tú. **De ahorro**: se cumple sola cuando lo registrado en *Ahorro / Inversión* desde que la creaste llega al monto. Un gasto vinculado a una meta suma solo a esa; uno sin vincular, a todas las que coincidan. Lo marcado como *Inversión* no suma, salvo a la meta que pide justo su etiqueta.
- **A tiempo** (día límite incluido): +100 puntos. No sube la nota del mes, pero sí tu puntaje de constancia.
- **Vencida**: −10 puntos en la nota del mes de su fecha límite, y solo en ese, aunque la cumplas después (30 como máximo por mes). Las de hábitos restan de Hábitos y las de ahorro, de Finanzas. Abandonarla no lo evita.
- **Constancia** (0 a 100): promedio de tus últimos 6 meses cerrados, más 5 por cada meta cumplida a tiempo en el último año (hasta 20).
- **Con Dipas**: «quiero ahorrar 500 para el 30 de junio» o «crea una meta: terminar el curso para el 31 de marzo». Pregunta el monto, la fecha o los hábitos que falten, sin inventarlos.
- Si un hábito vinculado falla, la meta lo avisa con lo que está en juego (también en *Hoy*, una a la vez), y Dipas también lo sabe.

## Notas y diario

En *Hábitos › Notas*, y en *Hoy* dentro del cajón plegado *Notas rápidas y diario de hoy* (nota nueva y diario). Las notas se editan siempre, admiten hasta 5 etiquetas y se buscan por texto o filtran por etiqueta. El diario son dos líneas opcionales al cerrar el día («¿Qué hice bien hoy?», «¿Qué ajusto mañana?»); solo se escribe hoy y los días pasados se leen. **No están cifradas**: se guardan en este navegador y, con sesión, en tu cuenta, donde quien administra el proyecto podría leerlas. No escribas contraseñas ni datos de tarjetas.

**Bloc flotante**: el botón de Notas abre un bloc que sigue ahí al cambiar de pestaña y al recargar, hasta que lo cierres. Lo que escribes queda como borrador en este navegador (no se sincroniza ni entra en respaldos) hasta pulsar *Guardar*.

**Programar una nota**: arrástrala por su asa, con ratón o dedo, hasta una hora del *Calendario*, o usa *Programar a las…*. La nota se queda como está y se crea una tarea de un solo día con su primera línea; el aviso permite deshacerlo. Solo hoy o fechas futuras.

**Las notas nunca se envían a la IA** (el nombre de lo que programas sí es una tarea que Dipas puede consultar). **El diario sí**: si usas Dipas con un proveedor de IA, cada mensaje lleva tus últimas entradas (hasta 5, de los últimos 7 días). No en modo Local, ni en búsquedas web, ni con voz o fotos.

## Alimentación

*Hábitos › Alimentación*, y en una línea de *Hoy* cuando ya la usas. **Son estimaciones orientativas, no consejo médico.** Con menos de 18 años, un embarazo o lactancia, una enfermedad o un trastorno de la alimentación, no sigas estas cifras sin un profesional de salud: *Solo registrar* quita metas y puntuación (con menos de 18 años declarados se aplica siempre).

- **Tus datos**: peso y actividad. Talla, edad y sexo son opcionales: sin talla y edad el cálculo usa solo el peso y puede desviarse unas 300 kcal al día o más; sin el sexo toma el punto medio entre las dos fórmulas.
- **Objetivo**: *Déficit* (15 % menos, hasta 500 kcal), *Mantenimiento* o *Superávit* (10 % más, hasta 300 kcal). La meta nunca baja de 1200 kcal (mujer) o 1500 (hombre o sin indicar), y no se propone déficit con un IMC menor de 18,5. Antes de cambiarlo se ve la meta de antes y la nueva.
- **Proteína**: 1,6 g por kilo en déficit o superávit; en mantenimiento, 1,0 o, si entrenas bastante, 1,4. Como mucho, el 35 % de la energía. Se ve cuánta te falta hoy.
- **Añadir insumo**: a mano (con porciones) o con una foto del plato o de la etiqueta, solo con Gemini. La foto se envía tras aceptar un aviso, sin EXIF y sin tus datos, y no se guarda. Lo que devuelve llena el formulario, que corriges antes de registrar.
- **Puntuación del día** (0 a 100): 60 por acercarte a la meta de energía y 40 por la proteína, con márgenes distintos según el objetivo. **Quedarse muy por debajo no suma**, tampoco en déficit. Un día sin registros no tiene puntuación.
- **Solo se registra y corrige hoy.** Cada día guarda la meta que tenía: cambiar el peso o el objetivo no toca los anteriores.
- **Insignia Buen combustible**: 20 días terminados, no seguidos, con 80 puntos o más.
- **Privado**: peso y comidas nunca salen en tu perfil público. Van en tus respaldos y, con sesión, en tu cuenta, sin cifrar.

**Fuentes**: gasto en reposo, [Mifflin–St Jeor](https://pubmed.ncbi.nlm.nih.gov/2305711/); sin talla ni edad, ecuaciones por peso y niveles de actividad de [FAO/OMS/ONU](https://www.fao.org/4/y5686e/y5686e07.htm); déficit y mínimos, [NHLBI](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5819889/); proteína, [ISSN](https://pubmed.ncbi.nlm.nih.gov/28642676/). El tope del superávit y los pesos de la puntuación son decisiones de la app.

## Resumen anual y archivado

En *Estadísticas › Año*: qué tan cerca estuviste de quien quieres ser, promedios, racha máxima, metas, balance, veredicto y consejos. Desde el 31 de diciembre se descarga como resumen imprimible (HTML, sin notas ni diario) o como respaldo completo (`atomdip-anual-AAAA.json`, con notas y diario sin cifrar).

El 31 de diciembre el resumen **se abre solo, una vez** (espera a que cierres el modal o dejes de escribir). Del 31 de diciembre al 5 de enero, un aviso con los días que faltan recuerda descargarlo, hasta que lo descargas. Desde el 6 de enero otro aviso confirma que quedó archivado y que no se borró nada.

**Desde el 6 de enero, el detalle del año anterior se archiva solo**: deja de verse en Calendario y Finanzas y queda de solo lectura. **No se borra nada**: notas, saldos, rachas y metas se siguen calculando con todo, y *Reabrir* lo devuelve cuando quieras. Lógica en `src/lib/yearArchive.js`.

**Borrar el detalle** es otra cosa: opcional, a mano y para siempre. Quita marcas, recaídas, eventos de un día, versiones antiguas de hábitos y movimientos; conserva hábitos, reglas fijas, suscripciones, cierres, resúmenes, rachas, metas, notas y diario. Pide todos los meses cerrados (y, con sesión, estar sincronizado), elegir desde el disco el JSON descargado y escribir `BORRAR AAAA`. Si al archivo le falta algo de lo que se borraría, no se borra nada. Con ese mismo archivo, *Recuperar* lo deshace. Las copias de *Ajustes* pueden conservar el detalle.

## Perfil

Se abre con tu foto, en la cabecera. **Necesita una cuenta**: sin sesión muestra *Crear cuenta / Iniciar sesión*, y lo que ya ganaste en este navegador aparece al entrar. Con la sesión guardada se abre también sin conexión. En una instalación sin Supabase no se puede exigir cuenta: el perfil es local. Todo sale de tu historial, incluido el que ya tenías: no hay nada que activar.

- **Nombre**: cómo quieres que te llame Dipas. Es opcional; se pide al crear la cuenta o en la primera configuración y se cambia aquí o en *Ajustes*. Dipas lo usa solo de vez en cuando (un saludo, una despedida, un tropiezo, una corrección firme), nunca dos veces en sus últimas 6 respuestas. Va en tus respaldos, en tu cuenta y, en esos mensajes, al proveedor de IA que uses; nunca en búsquedas web.
- **Nivel y escudo**: ganas XP por la parte del día que cumples (hasta 20, tengas 1 hábito o 15), por tu racha, por días limpios, por cerrar bien el mes, por metas a tiempo y por insignias. El escudo evoluciona con el nivel: Germen, Brote (5), Pluma (10), Vuelo (20), Órbita (35), Aurora (50) y Cenit (75). *De dónde sale tu XP* muestra el detalle.
- **Rachas**: Global, De hábito, Limpia y Financiera, cada una con su propio fuego (hoguera, aro, gota y cristal), que crece por tramos: Inicio, Constancia (7 días), Élite (30) y Leyenda (180). La financiera se pausa si pasas 7 días sin anotar nada: no registrar no cuenta como control.
- **Insignias**: 49, en seis grupos (constancia, hábitos y bienestar, finanzas, estudios, deportes y hobbys), con sus requisitos y tu avance. Las de actividades se reconocen por el nombre del hábito, y cada uno cuenta para una sola, la más concreta: «clase de tenis» es tenis. Las que cuentan algo que ya da XP (rachas, días limpios, metas de ahorro) no suman XP otra vez, y las de anotar movimientos solo valen el mismo día: poner gastos de fechas pasadas no cuenta. Se ganan solas y no se pierden al eliminar un hábito o borrar un año. *Cimiento firme* pide la Base completa, o los tres pisos al 50 %, con aportes anotados en 3 días distintos. *Arquitecto del tiempo* cuenta desde esta versión, porque antes no se guardaban los temporizadores terminados.
- **Junto a tu nombre**: tu racha en curso y tus insignias desbloqueadas en pequeño (seis y *+N*, que las abre todas).
- **Detalle de una insignia**: tócala, aquí o junto a tu nombre, para ver qué premia, su regla exacta, tu avance, si está bloqueada y el día en que la ganaste. En el perfil de otra persona solo salen el nombre y la regla.
- **Avatar**: PNG, JPG, WebP o GIF (hasta 2 MB). La foto fija se recorta al centro y se reduce a 256 × 256 en tu dispositivo, sin datos de ubicación; va en tus respaldos y, con sesión, en tu cuenta. De un GIF se guarda así su primer fotograma, y la animación va aparte.
- **Banner**: estático (se ajusta a 1200 × 400, sin EXIF) o GIF (hasta 3 MB); sin archivo, un degradado del tema. Los GIF solo se mueven mientras se ven: fuera de la pantalla, tapados por una ventana, con la pestaña oculta o con *movimiento reducido* en el sistema muestran su primer fotograma. Un GIF de más de 1 MB avisa de que pesa.
- **Dónde quedan el GIF y el banner**: solo en este navegador (IndexedDB); no van en los respaldos. Si creas tu perfil público, se copian en tu cuenta. De los GIF se quitan comentarios, XMP y datos sobrantes; quedan los fotogramas, los tiempos y la paleta, tal cual (lo que se vea en la imagen, se ve).

### Perfil público y socios

Hay dos nombres distintos: el **nombre para Dipas** (privado, lo cambias cuando quieras) y el **@username** (único en toda la plataforma), con el que te buscan y abren tu perfil. Hace falta una cuenta.

- **Al crear la cuenta** eliges tu @username. Se reserva la primera vez que entras (con tus datos ya sincronizados), y eso crea tu perfil público; si ya está ocupado, *Perfil* te deja elegir otro. No se comprueba antes porque obligaría a que cualquiera sin sesión pudiera preguntar qué nombres existen. Las cuentas anteriores lo eligen en *Perfil*, cuando quieran.
- **Nadie te ve hasta que existe tu @username.** Desde entonces, cualquiera con sesión que escriba ese nombre exacto ve solo: @username, avatar, banner, nivel con su escudo, racha global e insignias desbloqueadas. Nunca tu correo, tu nombre para Dipas, las insignias que te faltan, hábitos, notas, inversiones, deudas ni presupuestos, ni tu peso o comidas. No existe una lista de perfiles.
- **@username**: de 3 a 20 letras minúsculas sin tilde, números o `_`. Al cambiarlo o borrarlo, el anterior queda reservado para ti 90 días, para que nadie se haga pasar por ti; con tres nombres reservados hay que volver a uno de ellos o esperar.
- **Socios**: es *seguir*, no una amistad: agregas a alguien sin pedirle permiso ni avisarle, y no le muestra nada tuyo. Tu lista (hasta 100) solo la ves tú. Si cambia de nombre, sigue en tu lista con el nuevo; si borra su perfil, desaparece.
- **Dejar de ser visible**: borra de la nube la ficha y las imágenes, y te quita de las listas de otros. Quien ya guardó una imagen puede conservarla, y su navegador puede tenerla en caché hasta una hora. Si vuelves con otro @username, quienes te seguían no te siguen.

**Límites que conviene conocer**: nivel, racha e insignias los declara el navegador de cada quien; el servidor comprueba rangos y catálogo, pero alguien con conocimientos puede publicar un nivel inventado. No hay moderación, denuncias ni bloqueo: alguien puede subir una imagen ofensiva o hacerse pasar por otra persona con un nombre parecido, y quien administra tendría que borrarla a mano en Supabase. Tampoco hay un tope de búsquedas por persona, así que se pueden probar nombres uno a uno.

**Eliminar varios hábitos**: en *Hábitos*, pulsa *Seleccionar* o mantén pulsada una fila. *Cancelar* o Escape salen sin cambiar nada. Se conservan los días pasados, igual que al eliminar uno.

## Modos de conciencia y sabiduría diaria

Una tarjeta compacta en *Hoy* con un selector de modo, un detonante opcional y una frase, idea o principio, su fuente debajo («— Epicteto»; en un versículo, su referencia exacta: «— Proverbios 21:5»), a veces una pregunta o acción breve y, si viene al caso, el motivo («Porque llevas una buena racha.»). *Ver otra* la cambia, *Fuente* dice la obra y el pasaje, y *Marcar como leída* la deja en una línea hasta mañana. El modo, el detonante y los versículos se despliegan desde la propia tarjeta.

**Encender y apagar**: con el interruptor junto a «Hoy», que sigue ahí al apagarla, o en *Ajustes*. Es el mismo, vale también para los detonantes de Finanzas y Alimentación, viene activado y, con sesión, vale en todos tus dispositivos. **Versículos bíblicos** se apaga aparte, en la tarjeta o en *Ajustes*: viene activado y se guarda solo en este navegador.

**Modos de conciencia**: *Según tu día* (de inicio: decide el contexto), *Piloto automático*, *Reactivo o tenso*, *Enfocado, operativo* y *Reflexivo, en revisión*. El modo se queda hasta que lo cambies, en este navegador. Los de antes pasan solos: *Calma* y *Claridad* a *Reflexivo*; *Enfoque* y *Disciplina* a *Enfocado*.

**Detonantes** (`src/awareness/`): *Deseo o impulso*, *Ira o fricción*, *Miedo o evasión*, *Orgullo o rigidez* y *Neutralidad o razón*. Cada uno trae una pregunta sobre de dónde viene el pensamiento y una sugerencia. Es un marco reflexivo de apoyo, no clínico ni numérico. Volver a pulsar el elegido lo quita.

- **En Hoy**: vale solo ese día y orienta la frase.
- **Al registrar o editar un gasto**: con *Deseo o impulso* en un gasto nuevo, Dipas sugiere una **pausa de 2 minutos**. Se puede omitir, cerrar sin perder lo escrito o confirmar al acabar, y *Guardar* funciona siempre. La cuenta va por la hora, así que sigue bien con la pestaña oculta. No usa IA. No sale al editar ni en los gastos que propone Dipas en el chat, que ya piden confirmación.
- **Al registrar o corregir un insumo**: solo la nota, sin preguntas ni pausa.
- **Privados**: se guardan aparte del gasto y del insumo, solo en este navegador. No van a la nube, los respaldos, Socios ni Dipas, así que en otro dispositivo no se ven. *Empezar de 0* los borra.

**Cómo se elige**: según el detonante de hoy, el modo, tu reparto del mes, la Base de la pirámide, tu racha, tu proteína de hoy y la franja del día (mañana desde las 5, tarde desde las 12, noche desde las 19). Cambia solo con la fecha, la franja, el modo o el detonante, y ninguna vuelve hasta que pasa medio banco. Sin datos también funciona. Todo se calcula aquí: ni el modo ni las señales se envían, se respaldan o salen en tu perfil. Con *Solo registrar* o menos de 18 años no hay señal de proteína, y nunca se miran las calorías.

**De dónde salen** (`src/lib/wisdomBank.js`): 153 entradas. 131 citas comprobadas en su edición (dominio público), de ellas 42 versículos, 5 ideas parafraseadas y 17 principios de psicología, hábitos y nutrición. Solo las citas llevan comillas. Los versículos son de la Reina-Valera de 1909 y la King James; las revisiones con derechos (1960, NVI) no se usan. Cervantes y Gracián van en su español original; el resto, en traducción propia del texto inglés que se indica. Los enlaces del banco solo anotan dónde se comprobó: la app no los abre ni los descarga. Camus y Frankl van siempre como paráfrasis. Los 5 segundos se presentan como un truco popular, no como neurociencia.

**Añadir una**: una entrada más en `ENTRIES` con su texto en los dos idiomas, fuente y referencia, y sus etiquetas en `TAGS` (y en `THEMES` si encaja con un detonante); las citas, además, con el enlace donde se comprobó. `tests/wisdom.test.js` revisa el formato, no la exactitud: eso hay que leerlo en la obra.

## Dejar y moderar

Al crear un hábito se elige *Construir*, *Dejar* (`quit_strict`, p. ej. fumar) o *Moderar* (`quit_limit`, p. ej. alcohol). La lógica está en `src/lib/quit.js`.

- **Registro**: en *Hoy › Dejar y moderar*, con botones propios (*Registrar recaída*, *Registrar una*, *Deshacer*), sin casilla, para que nadie anote una recaída creyendo que cumple. Solo se anota y se deshace hoy (`applySlip`, la misma regla que al marcar). *Dejar* admite una recaída por día; *Moderar* es un contador.
- **Un día sin registro cuenta como limpio**: depende de lo que anotes, y la app lo dice. Nada cuenta antes de crear el hábito.
- **Puntos que restan de la nota** (nunca suman, para que no hacer algo no infle el resto): 10 por día con recaída; 5 por cada ocurrencia sobre el límite; 50 como máximo por hábito. `nota = máx(0, % cumplido − puntos)`. Si solo tienes hábitos de este tipo, se parte de 100. Lo de hoy resta al anotarlo; el día limpio de hoy cuenta cuando termina.
- **Rachas**: cada hábito tiene la suya, de días terminados sin registro. Una recaída, o una ocurrencia sobre el límite, rompe además la racha general ese día. Por sí solos no la alargan.
- **Límite mensual**: empieza en 4 con un tope de 8. Son una referencia editable, **no un consejo médico ni una cantidad segura**. El límite nunca pasa del tope (de 1 a 60, lo fijas tú). Un tope más alto sirve desde el día siguiente, para no subir el límite por impulso.
- **Cambiar el límite o el tipo** vale desde el próximo ciclo (o ya, si hoy es el primer día que cuenta): manda la regla que había al empezar cada ciclo, así que no reescribe meses pasados, cierres ni el ciclo en curso. Creado a mitad de ciclo, el límite se prorratea por los días que quedaban, hacia arriba.
- Un hábito por construir no se convierte en uno a dejar, ni al revés: su historial no significa lo mismo.

## Estadísticas

Botón de barras en la cabecera; un punto ámbar avisa de que hay un mes por cerrar. La lógica está en `src/lib/stats.js` y las frases en `src/lib/advice.js`.

- **Nota**: cumplido ÷ programado, en porcentaje entero. Cada actividad programada un día cuenta como una; una carpeta cuenta como una y se cumple al completar todas sus subtareas, igual que en *Hoy*. Solo cuentan los días transcurridos desde que se creó cada hábito (si es antiguo y no se sabe, desde tu primera marca). Hoy suma lo que marques y no resta lo pendiente. Sin nada programado no hay nota, que no es 0 %.
- **Rangos**, siempre sobre el número que se ve: 0-59 «Deuda abierta con tu palabra.», 60-84 «Buen pulso, pero aún dejas margen al azar.», 85-100 «Estándar sostenido; ahora toca defenderlo.» El 100 solo sale si está todo.
- **Racha**: días con todo lo programado cumplido. Los días libres ni suman ni rompen, y hoy a medias tampoco rompe. La máxima se guarda y no baja al borrar hábitos.
- **Día de cierre**: del 1 al 28 o el último día del mes (por defecto). Cada periodo lleva el nombre del mes en que termina: con cierre el 15, «enero» va del 16 de diciembre al 15 de enero. Cambiarlo mueve solo los periodos sin cerrar, sin dejar huecos ni repetir días; por eso el periodo contiguo a uno cerrado puede quedar más corto o más largo.
- **Metas**: lo que restan las vencidas sale en la nota del ciclo de su fecha límite. El cierre guarda las cumplidas y falladas, y los consejos de ese momento (los cierres antiguos no los tienen).
- **Historial de resúmenes mensuales**: cada mes cerrado muestra la nota, las metas cumplidas y falladas con sus puntos, el detalle por hábito o bloque, qué fue mal y los consejos guardados.
- **Cerrar mes**: desde el día siguiente al de cierre, una vez por mes. Guarda una copia (nota, racha y detalle por hábito) que ya no cambia. *Recalcular* pide confirmación, usa el historial guardado y deja anotada la nota original. También se pueden cerrar los meses atrasados del último año. Se guardan 120 cierres.
- **Editar o eliminar un hábito** no cambia los días pasados: siguen contando como eran (lo eliminado sale como «eliminado»). Ver *Integridad temporal*.
- **Finanzas** (`src/lib/financeStats.js`): mismo día de cierre, tramos e historial, con sus propios cierres.
  - `nota = (ingresos − desvío) ÷ ingresos`, en céntimos. Desvío = exceso en Necesidades + exceso en Gustos + lo que faltó en Ahorro / Inversión, según tus porcentajes. Lo que falta en Ahorro solo resta al terminar el ciclo (antes se muestra en cuánto cerraría). Ahorrar de más no resta. Solo cuenta lo que registras.
  - Sin ingresos o sin gastos en el ciclo no hay nota. Los ingresos fijos por llegar en el ciclo cuentan, como en Finanzas.
  - Racha: ciclos terminados seguidos sin pasarte en Necesidades ni Gustos y sin gastar más de lo que entró. Uno sin nota ni suma ni rompe.
  - Cada cierre guarda ingresos, gastado por bloque, porcentajes y moneda de ese momento. Los gastos sí se editan con fecha pasada: un ciclo sin cerrar se recalcula solo (con los porcentajes de ahora) y uno cerrado no cambia salvo que lo recalcules.
- **Por debajo de 85 %**, el mes por cerrar y el último cierre invitan a pedir consejo a Dipas. El botón abre el chat con la petición escrita (mes y ámbito, sin cifras); la envías tú.
- **Frases**: salen de los hábitos por debajo de 85 %, de los que restaron puntos o de los bloques desviados. Rotan solas, con botones y pausa; no avanzan solas si el sistema pide menos movimiento.

## Dipas (asistente)

Esfera flotante de **Dipas** (abajo a la derecha). Su centro dice el estado: un punto en reposo, tres puntos mientras piensa y «!» si espera tu confirmación o hubo un error que no has visto; con movimiento reducido se queda quieta. En el móvil abre una hoja casi a pantalla completa; desde tablet/PC, un panel anclado abajo a la derecha que deja seguir usando la app. Se cierra con Escape o con la X.

**Qué hace** (tono de mentor: culto, sereno y firme con amabilidad, en 1-3 frases salvo que pidas profundizar, sin frases vacías ni emojis. Conversa y aconseja sobre cualquier tema; en finanzas da orientación general, sin recomendar productos de inversión concretos; el estilo está en `PERSONALITY` y las reglas en `RULES`, ambos en `src/lib/dipas/prompt.js`):

- **Agendar** tareas o actividades de un día: «el lunes 28 tengo dentista a las 10:30». Si falta el año usa la próxima vez que ocurra. Si dices el día de la semana junto a la fecha, la app comprueba que coincidan (p. ej. el 21 de enero de 2027 es jueves: si dices «lunes 21 de enero», Dipas pregunta qué fecha quieres).
- **Horario de estudio → Hábitos**: pega tu horario y Dipas propone un hábito semanal por tema con sus días y su hora: «tengo tenis los lunes a las 3pm» → *Tenis*, lunes, 15:00. Con una hora distinta según el día, un hábito por hora. Si ya existe un hábito con el mismo nombre, propone actualizar sus días u omitirlo (no duplica).
- **Dictar** y **foto de un horario → carpetas**, con Gemini (ver *Voz y fotos de horarios*).
- **¿Me alcanza?**: «me quedan 200 en Gustos y quiero algo de 400». El cálculo lo hace la app (ver abajo) y Dipas explica el resultado: cuánto falta y desde qué fecha podrías comprarlo.
- Consultar tu agenda («¿qué tengo el viernes?») y un resumen de Finanzas.
- **Estadísticas**: «¿en qué me fue mal este mes?», «mi nota de noviembre», «mi racha» (responde con las cifras de la app y un plan breve), «cierra el mes», «cierra el mes de finanzas», «recalcula noviembre» y «cambia el día de cierre al 15», estas cuatro con tarjeta para confirmar.
- **Planes de mejora**: «dame un plan para mi cierre de noviembre», «¿cómo retomo leer?», «ayúdame a dejar de fumar». Salen de `src/lib/plans.js`: el dato, el principio (intenciones de implementación, menos fricción, disparadores del entorno) y pasos concretos. Solo lee; cualquier cambio pasa por su tarjeta. Sin búsqueda web dice que son recomendaciones generales sin fuente verificada en esa sesión.
- **Salud**: Dipas no diagnostica ni receta. Con alcohol, tabaco u otras dependencias menciona el apoyo profesional; dejar el alcohol de golpe puede ser peligroso si hay dependencia.
- **Varias tareas en un mensaje**: «hoy tengo que actualizar mi cv y hacer videos de publicidad sobre esta app» → dos eventos, *Actualizar CV* y *Videos de publicidad de AtomDip* (ver *Títulos y varias tareas*).
- **Renombrar**: «cámbiale el nombre a 'correr' al hábito 'Crea un hábito para salir a…'» (ver *Renombrar y mover desde el chat*).
- **Mover o reprogramar**: «pásalo para mañana mejor», «mueve el dentista al viernes».
- **Eliminar hábitos y eventos de un día**: «elimina el hábito de correr», «borra el dentista del lunes 21», «quita la clase de inglés» (ver *Eliminar desde el chat*).
- **Registrar ingresos extra**: «hoy hice una venta», «me pagaron 80 por un cachuelo», «gané 150 extra» (ver *Ingresos extra desde el chat*).
- **Gastos**: «gasté 20 en taxi», «lo gasté en cerveza», «tuve un accidente y gasté 300» (ver *Gastos desde el chat*).
- **Eliminar un gasto fijo**: «me salí del gym, elimina ese gasto fijo» (ver *Eliminar un gasto fijo desde el chat*).
- **Ingresos fijos**: «cambia mi sueldo a los días 2 de cada mes», «el lunes me pagan mi sueldo, me van a empezar a pagar los 20» (ver *Ingresos fijos desde el chat*).
- **Deudas**: «¿cuánto debo?», «aboné 100 a la laptop», «pagué la cuota del préstamo». Si hay varias y no dices cuál, o falta el monto, pregunta; el abono se confirma en una tarjeta. Con IA: `get_debts` y `propose_debt_payment`.
- **Metas**: crea metas de ahorro o de hábitos (`propose_goal`), y las marca cumplidas, las reabre el mismo día, las abandona o las elimina (`propose_goal_change`). Ajusta el título, el monto o la fecha límite («cambia la meta Viaje a 800», «… para el 30 de junio») **solo el día en que se creó**: después quedan fijos, para que nadie la rebaje ni la posponga.
- **Inversiones** (`propose_investment`): crear, corregir y eliminar.
- **Suscripciones** (`propose_subscription`): registrar, corregir, pausar y reanudar; quitarlas usa la tarjeta de gastos fijos.
- **Préstamos**: «me han prestado 135 y los tengo que devolver el 22 de enero» (ver *Préstamos desde el chat*).
- **Carpetas y rutinas**: «crea una carpeta Brazo los lunes con curl, press y fondos», «dame una rutina de gym» (ver *Carpetas, rutinas y temporizadores desde el chat*).
- **Temporizadores**: «voy a meditar 15 minutos», «voy a leer un libro hoy», «establece un temporizador de una hora, voy a leer».

**Cuándo actúa y cuándo pregunta** (`src/lib/dipas/policy.js`: lo decide la app, nunca el modelo):

- **Directo**, con *Deshacer* en el chat: agendar, crear hábitos, carpetas y metas, renombrar, mover, poner un temporizador, registrar gastos, ingresos, retornos, abonos y préstamos, cambiar un ingreso fijo, crear o corregir una inversión, registrar, corregir, pausar o reanudar una suscripción, cumplir, reabrir o corregir una meta, y anotar comida o peso con tus cifras.
- **Con Confirmar / Cancelar, siempre**: eliminar, quitar, abandonar o cerrar algo; los cierres de mes; lo que suma **S/ 500 o más en un mismo mensaje** (en tu moneda; si está en otra, se convierte y, sin tipo de cambio, se confirma); cualquier duda (un dato supuesto o sugerido, un bloque sin elegir, algo ya registrado), y todo lo que venga con una foto, un audio, una búsqueda web o texto pegado, en ese mensaje o en los que aún recuerda la conversación.
- **Se ajusta** en *Dipas › Ajustes › Cuándo pide confirmar*: otro monto o *Confirmar todo*.
- **Deshacer** devuelve lo que cambió a como estaba, el mismo día y en este navegador. Si algo de eso cambió después, no toca nada y lo explica.

En las tarjetas de lotes puedes desmarcar elementos, y el lápiz edita el nombre. Con una tarjeta pendiente también puedes escribir una corrección («pásalo para mañana», «que se llame 'Trotar'»): cambia la tarjeta, que sigue sin guardarse; cualquier otro mensaje espera a que confirmes o canceles. Lo que pide confirmar solo se guarda o se borra al confirmar, y antes se vuelve a validar. En Finanzas añade gastos e ingresos extra, elimina gastos fijos y crea ingresos fijos o les cambia el día o el monto. Suscripciones sí las registra, corrige y pausa; un gasto fijo normal lo puede corregir o pausar, pero no crear. No borra ni pausa ingresos fijos, y no edita ni borra movimientos, etiquetas o porcentajes (eso se hace en Finanzas). Esto es igual con cualquier motor.

**Pantalla inicial**: una frase y cinco sugerencias; *Más ideas* muestra las demás. Lo que sale de tu navegador se resume bajo el campo de texto, con *Más info*. Sugerencias: *¿Qué tengo hoy?*, *Cómo voy este mes* y *Rutina de gym en carpetas* se envían al pulsarlas; *Agenda algo para mañana*, *¿Me alcanza para una compra?*, *Convertir mi horario en hábitos*, *Poner un temporizador*, *Registrar un ingreso extra*, *Registrar un gasto*, *Eliminar un gasto fijo*, *Cambiar el día de mi sueldo* y *Eliminar un hábito* dejan una plantilla editable en el campo.

### Títulos y varias tareas

- **Títulos** (`src/lib/dipas/local/titles.js`): se quitan las frases de instrucción y el relleno («crea un hábito para», «hoy tengo que», «pásalo para», «mi», «por favor»); los momentos («durante las mañanas») van a la nota, la hora («a las 7») a su campo y la duración («15 minutos») al temporizador; las siglas quedan en mayúsculas (CV, PDF, UI) y «esta app» es AtomDip. Lo que pongas **entre comillas** se conserva tal cual.
- **Separar** (`local/tasks.js`): «y», comas, «;» y saltos de línea separan solo si lo que sigue es una tarea propia (empieza por un verbo, es una cita como «dentista y gimnasio» o trae su fecha). «Jugar básquet con Juan y Pedro» y «comprar pan y leche» son una sola. La fecha del principio vale para todas; si una trae la suya, manda la suya. Sin fecha, pregunta una vez para todas.
- **Crear hábitos** (`local/habit.js`): «crea un hábito para salir a correr los lunes por las mañanas» → *Salir a correr*. Si no dices los días, los pregunta.
- **Defensa en código**: si un modelo propone un título que en realidad es una orden («Pásalo para mejor», «Crea un hábito para…»), se rechaza y recibe el error. Excepción: lo escribiste entre comillas.

### Renombrar y mover desde el chat

- **Renombrar**: encuentra el nombre parcial, con una errata o cortado («…»). Varias coincidencias: pregunta cuál; ninguna: lo dice. La tarjeta muestra *nombre actual → nuevo nombre* y solo cambia el nombre: se conservan historial, días, color y meta.
- **Mover**: «pásalo…», «muévelo…», «cámbialo al 28» o «mejor el sábado» se refieren al **último hábito o evento mencionado** (se deduce de las tarjetas y mensajes del chat, así que funciona tras recargar). Si no hay uno claro, o eran varios, pregunta cuál. Nunca se agenda la frase. Si lo último fue una propuesta cancelada, se vuelve a proponer con el cambio.
- **Evento de un día**: tarjeta con fecha actual → nueva; también vale solo la hora («pásalo a las 5 pm»). Una fecha pasada se rechaza.
- **Hábito semanal**: «muévelo al viernes» cambia su día si solo tenía uno (o el que digas: «del lunes al viernes»); con varios, pregunta los días. «Para mañana» pregunta si es **solo esta vez** (agenda un evento aparte) o cambia sus días. Un hábito diario no se mueve: lo explica en una línea.
- Con IA: herramientas `rename_habit` y `propose_move`, con ids de `find_items` y validación en código (id existente, nombre de 1 a 60 caracteres, fecha real; un hábito recurrente no acepta una fecha suelta).

### Eliminar desde el chat

- **Qué puede borrar**: hábitos, eventos de un solo día y gastos fijos (estos, en su propia sección abajo). **No** borra movimientos, ni ingresos de Finanzas (lo dice en una línea) ni la conversación (eso es la papelera del chat).
- **Búsqueda** (`src/lib/dipas/local/match.js`, determinista y la misma para todos los motores): sin tildes ni mayúsculas, ignora artículos y palabras genéricas («el hábito de», «la clase de»), compara por palabras, prefijos y raíz («correr» encuentra «Salir a correr»; «dibujo», «Dibujar» y «Dibujo libre»). Si dices una fecha («del lunes 21», «de mañana») busca eventos de ese día y hábitos que caen ese día.
- **Si hay varias coincidencias** pregunta cuál con una lista numerada (`1. Dibujo libre (hábito · Sáb)`, `2. Dibujar (hábito · Vie)`) y acepta el número, «el segundo», parte del nombre o «todos»/«los dos» (solo entre los listados). Si no hay ninguna lo dice en una línea y, si hay un nombre parecido, pregunta «¿Te refieres a…?». «borra todo», «elimina mis hábitos» y similares se rechazan: no hay borrado en bloque.
- **Tarjeta** (roja): nombre, tipo y días o fecha, meta y, si lo tiene, un aviso de que se elimina desde hoy y sus N días completados se conservan en el Calendario y en tu nota. Si mencionaste una fecha y es un hábito semanal, avisa de que se borra entero, no solo ese día. *Esta acción no se puede deshacer*. Al confirmar se comprueba que siga existiendo y se usa el mismo borrado de la app; si ya no existe, lo dice.
- Con IA, el modelo usa `find_items` (lectura: devuelve todos los candidatos con su id) y `propose_delete` (máx. 10; ids inexistentes o repetidos se rechazan y el modelo recibe el error). Debe preguntar si hay más de un candidato.

### Gastos desde el chat

- **Detecta** gastos ya hechos: «gasté», «pagué», «compré», «me cobraron», «registra un gasto de 50 en taxi». «20 en cerveza y 15 en taxi» son dos tarjetas. No los confunde con préstamos («le presté 50»), pagos que se repiten («pago el gym cada mes»: es un gasto fijo), borrados ni preguntas.
- **Monto**: el que digas (también «veinte soles» o «2 mil»). Si no lo dices y acabas de confirmar un ingreso extra en el chat, lo **sugiere** («lo gasté», o la mitad): la tarjeta lo marca como sugerido y se puede cambiar. Solo vale un ingreso de las últimas 24 h y de los últimos mensajes, que siga en Finanzas, menos lo que ya gastaste después. Nunca usa el disponible total: si no hay ingreso, pregunta. «3 cervezas a 5» pregunta el total.
- **Fecha**: hoy, o la pasada que digas («ayer», «hace 3 días», «el viernes»). Una futura no se registra.
- **Bloque y etiqueta** (`src/lib/dipas/spending.js`): ocio, alcohol y antojos van a Gustos, nunca a Necesidades; salud, emergencias, vivienda, transporte y comida básica, a Necesidades. Propone una etiqueta, primero de las tuyas. Si el bloque no está claro («ropa», «gym»), lo eliges en la tarjeta: sin bloque no se guarda.
- **Tarjeta**: monto y concepto editables, bloque y etiqueta, *Disponible* antes → después y lo libre del bloque con tu porcentaje. Avisa sin bloquear si superas el disponible o el bloque, si ya registraste uno igual o si ya existe un gasto fijo con ese nombre.
- Con IA: herramienta `propose_expense`. El código rechaza un monto que no dijiste y corrige el bloque en los casos claros.

### Eliminar un gasto fijo desde el chat

- «Elimina el gasto fijo de Netflix», «me salí del gym», «cancelé internet», «ya no pago la luz». Busca por nombre (*gym* encuentra *Gimnasio*) y, si no, por etiqueta. Si coinciden varios, no encuentra ninguno o también hay un hábito con ese nombre, pregunta con una lista numerada. «Elimina todos mis gastos fijos» no se hace de golpe: pide elegir.
- **Tarjeta** (roja): monto, día, bloque y etiqueta, el próximo cargo que ya no se hará y cuántos cargos registrados **se conservan** en el historial. Es la misma acción que la papelera de *Gastos fijos*: desaparecen los cargos programados del calendario y del disponible proyectado. Si el gasto fijo se borró o cambió antes de confirmar, no se borra y lo dice.
- Con IA: herramienta `propose_delete_fixed_expense`, con los ids de `fixed_expenses` (en `get_finance_snapshot`). Si hay varios que coinciden, el código impide que el modelo elija por ti.

### Ingresos extra desde el chat

- **Detecta** frases de dinero extra recibido: «hice una venta», «vendí mi bicicleta en 300», «me pagaron», «me depositaron/yapearon», «cobré», «gané 150 extra», «cachuelo», «chamba», «propina», «comisión», «freelance», «ingreso extra».
- **Con monto** (formatos `150`, `150.50`, `1,200`, `1.200`, `S/ 150`, `150 soles`, `2 mil`) propone directo; **sin monto** pregunta «¿De cuánto fue la venta?» y después muestra la tarjeta. Concepto: lo que dices tras «por…» («por la clase de guitarra»), «Venta de bicicleta», la palabra clave (Venta, Cachuelo, Propina…) o «Ingreso extra». Fecha: hoy; «ayer», «anteayer», «el viernes» o «el 18» se toman en pasado; nunca futura ni de hace más de un año.
- **No lo confunde** con gastos («pagué 50», «te pagué»), compras («¿me alcanza…?»), «gané el partido», planes («hoy tengo chamba», «mañana me pagan») ni preguntas. «Recibí 200» pregunta antes si es un ingreso adicional; «me pagaron el sueldo» pregunta si es extra (el sueldo fijo ya se registra solo). «Hice 2 ventas de 50» pregunta el total.
- **Tarjeta**: `+S/ 150.00 · Venta · hoy`, editable (lápiz: monto y concepto) y con el efecto previsto calculado con el mismo código de Finanzas: *Disponible: S/ 2,750.00 → S/ 2,900.00* y lo que suma a cada bloque según tus porcentajes. Si ya registraste uno igual ese día (mismo monto y concepto), lo avisa sin bloquear.
- **Al confirmar** se guarda con la misma acción que *Finanzas › Ingreso extra*: el disponible, la base del presupuesto, el historial de movimientos y la pestaña Finanzas se actualizan al momento (en centavos).
- Con IA: herramienta `propose_extra_income` (monto > 0, concepto ≤ 60 caracteres, fecha válida no futura). Si falta el monto, el modelo debe preguntar.

### Ingresos fijos desde el chat

- **Cambiar**: busca el ingreso por su nombre («sueldo», «depa 2b»; salario, nómina o quincena valen por sueldo). Si hay varios, pregunta cuál; si no hay ninguno, pide el monto (y el nombre si hace falta) para crearlo. «Los días 2», «los 20», «a fin de mes» (día 31 = último día) o «desde febrero» (fecha de inicio). También cambia el monto: «cambia mi sueldo a 2500». Un ingreso fijo tiene un solo día: «los 5 y 20» son dos ingresos.
- **Tarjeta**: día y monto actuales → nuevos, próximo abono y efecto en el mes, calculados con las mismas funciones que Finanzas (`src/lib/dipas/fixedIncome.js`). Avisa si este mes ya se abonó, si habría un **segundo abono** (casilla *Empezar el próximo mes* para evitarlo) o si no habría **ninguno**. Lo ya registrado no se toca y no se registra nada hacia atrás.
- **Pago puntual y día nuevo** («el lunes me pagan…, me van a empezar a pagar los 20»): si ese lunes ya es el próximo día de pago, solo cambia el ingreso fijo. Si no, la tarjeta trae dos elementos que puedes desmarcar: el cambio y un **recordatorio de cobro** ese lunes. El recordatorio no suma dinero; cuando lo recibas, regístralo como ingreso extra.
- **Solo una fecha** («el lunes me pagan mi sueldo»): propone el recordatorio y el día fijo no cambia. «Me pagan el sueldo el 28» pregunta si es solo esta vez o siempre.
- Con IA: herramienta `propose_fixed_income`, con los ids de `fixed_incomes` (en `get_finance_snapshot`). Un nombre repetido, un id inventado o una fecha pasada se rechazan.

### Préstamos desde el chat

- **Pregunta antes de proponer**: 1) agregar el monto como dinero disponible en Finanzas, 2) agendar la devolución en el Calendario, 3) registrarla en *Deudas* en vez del recordatorio (un solo pago, sin interés; eliges si es buena o mala). También «1 y 3». Responde «1», «la 2», «solo agenda la deuda», «nomás el recordatorio», «solo agrega el dinero», «ambas»…: la tarjeta lleva **solo** lo elegido. Con «ambas», una tarjeta con dos elementos que puedes desmarcar. Si faltan el monto o la fecha, los pide.
- **El dinero** entra como ingreso extra «Préstamo», con fecha de hoy (o la pasada que digas). Suma al disponible y **también a la base del 50/30/20**, como cualquier extra; la tarjeta lo avisa. **El recordatorio** es un evento de un día, «Devolver préstamo», con el monto en la nota.
- **Si prestaste tú** («le presté 100 a Juan»), es una salida: no se registra como ingreso; ofrece un recordatorio para cobrarlo. «Me van a prestar» tampoco registra nada todavía.
- Con IA: herramienta `propose_loan`. Además de las reglas del prompt, el código rechaza cualquier propuesta hasta que elijas, y lo que no elegiste (`loanGuard` en `tools.js`).

### Carpetas, rutinas y temporizadores desde el chat

- **Carpetas** (`propose_folders`, `local/folder.js`): una o varias a la vez, hasta 14 por tarjeta y 30 subtareas cada una. En lote, un día por línea: «Crea carpetas: / Lunes Pecho: press, fondos / Martes Espalda: remo». «Los lunes» se repite; «para el lunes» u «hoy» es un solo día. Si falta el nombre, el contenido o el día, pregunta. En la tarjeta se desmarcan carpetas y subtareas y se editan el nombre y las horas.
- **Horarios en carpetas**: «crea una carpeta con mi horario de ISIL» pregunta los cursos (no los inventa); con «Cálculo lunes y miércoles 8 a 10, Física martes 3pm» propone una carpeta por día con cada curso y su hora. El final de un rango queda escrito («hasta las 10:00»): la app solo guarda la hora de inicio.
- **Sin duplicados**: si ya hay una carpeta con ese nombre y esos días, solo se añaden las subtareas que faltan o se actualiza su hora. «Agrega curl a la carpeta Brazo» hace lo mismo.
- **Rutinas**: primero se presentan y luego Dipas pregunta si las agrega como carpetas; la tarjeta sale solo tras el «sí». Si el motor tiene búsqueda web, la busca aunque no pulses el globo, en un turno sin herramientas; la propuesta va en otro turno, sin web. Si no hay búsqueda (Gemini compartido, algunos modelos de Groq, Local) o falla, lo dice y da una rutina general. En modo Local es una plantilla de gimnasio incluida en la app, según los días que pidas.
- **Temporizador** (`propose_timer`, `local/timer.js`): si cuentas una actividad para hoy sin duración, pregunta si quieres temporizador y, si dices que sí, cuánto («una hora», «hora y media», «1h30», «90 segundos»; un número solo son minutos). Con «no» queda lo de siempre: agendarla si dijiste «hoy». Si ya diste la duración, va directo a la tarjeta. Usa el hábito que ya tengas para ese día, o crea un evento. Al confirmar empieza la cuenta (se puede desmarcar).
- En Local, sin la palabra «temporizador», solo lo pregunta con frases «voy a…» y verbos de una lista (leer, estudiar, entrenar, cocinar…), para hoy y sin hora. Con la duración basta «meditar 15 minutos»; con hora («…a las 7 de la noche») es un evento de hoy con su temporizador. «Voy a pagar…», «voy a comprar…» o «el lunes voy a…» siguen como antes.
- **Con IA**, el código rechaza una carpeta antes de presentar la rutina y un temporizador cuya duración no dijiste (`flowGuard` en `tools.js`).
- **Hora y duración nunca quedan como texto**: `schemas.js` las pasa a su campo venga la propuesta de Local o de un modelo, y solo retira lo que es la hora o la duración; el resto de la nota se conserva. «Hace 15 minutos», «15 minutos antes» o «3 series de 30 segundos» no son duraciones. Tus notas guardadas no se tocan.

### Conversación en tiempo real

- **Streaming**: con Gemini, Groq y Anthropic el texto aparece a medida que llega (SSE con `fetch` + `ReadableStream`; parser propio en `src/lib/dipas/providers/stream.js`). Se pinta como mucho una vez por fotograma, con un cursor sutil. El panel solo baja solo si estabas al final: si subiste a leer, no te arrastra.
- **Detener** corta la respuesta en cualquier punto: lo recibido se queda, marcado como *Respuesta interrumpida*. Las herramientas solo se ejecutan cuando una respuesta llegó completa, así que cortar nunca deja propuestas a medias. Si la conexión se cae a mitad, también se conserva el texto y el error se muestra en una línea.
- Si el navegador no deja leer la respuesta como stream, Dipas pide la respuesta completa **una sola vez**, lo avisa en el chat y ya no vuelve a intentar streaming en esa sesión. Nunca repite peticiones en silencio.
- El modo Local responde al instante (sin latencia ni «escritura» simulada).

### Motores (Dipas › Ajustes, engranaje)

| Motor | Costo | Clave | Qué entiende |
| --- | --- | --- | --- |
| **Local (sin IA)** | Gratis | No necesita | Frases concretas (ver abajo). Funciona sin conexión. |
| **Google Gemini** | Capa gratuita | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | Texto libre. Modelo por defecto: Gemini 3.5 Flash-Lite. |
| **Groq** | Plan gratuito | [console.groq.com/keys](https://console.groq.com/keys) | Texto libre. Modelo por defecto: GPT-OSS 120B. |
| **Anthropic Claude** (opcional) | De pago | [console.anthropic.com](https://console.anthropic.com/) (añade saldo en *Billing*) | Texto libre. Claude Sonnet 5.5 o Haiku 5.5. |

- **Motor inicial**: si no has elegido ninguno, Dipas usa **Gemini** cuando hay una clave de Gemini guardada o el sitio tiene proxy; si no, **Local**. Si eliges un motor en Ajustes (también Local), se respeta siempre; *Volver a la selección automática* lo deshace. Lógica en `src/lib/dipas/engine.js`.
- **Quien ya usaba Dipas**: antes se guardaba «Local» tanto por defecto como por elección. Se toma como elección si hay rastro de haber probado otro motor (clave guardada, modelo cambiado o mensajes suyos); si no, pasa a automático. Gemini, Groq y Anthropic se conservan.
- **Gemini compartido (proxy)**: funciona sin clave, con un tope diario entre todos los visitantes, solo con los modelos de la lista y sin búsqueda web. Tu propia clave tiene prioridad y va directa a Google. Cómo desplegarlo: [`proxy/README.md`](proxy/README.md).
- **Respaldo a Local**: si Gemini falla por cuota, red o servicio caído, Dipas responde **ese mensaje** en Local y avisa: «Gemini no respondió (cuota). Respondí en modo Local.». El siguiente vuelve a intentar Gemini. Si ya había mostrado texto, no se relanza solo (botón *Reintentar en modo local*). Los problemas de clave o permisos se muestran como error.
- **Conseguir la clave**: entra en el enlace de la tabla, crea la clave (*Create API key*) y pégala **en Ajustes**, en el campo de ese proveedor, y pulsa *Guardar*. Nunca en el chat: si pegas algo con forma de clave (`AQ.…`, `AIza…`, `gsk_…`, `sk-ant-…`) en el chat, no se envía. En Gemini valen los dos formatos: `AQ.…` (el que crea AI Studio ahora; recién creada puede tardar hasta un minuto en activarse) y `AIza…` (el clásico).
- Cada proveedor guarda su propia clave; puedes tener varias y cambiar de motor cuando quieras. Cada uno tiene una lista de modelos y la opción *Otro* para escribir el nombre exacto de otro modelo.
- **Límites gratuitos**: Gemini los fija por proyecto y modelo (los ves en AI Studio); Groq publica para GPT-OSS 120B unas 10 peticiones por minuto y 100 al día en el plan gratuito (otros modelos tienen otros límites; se cuentan por organización; una petición de Dipas puede usar 2–3 llamadas). Con Groq y Anthropic, si se agotan o no hay conexión, Dipas lo dice y muestra **Reintentar en modo local**: solo se reintenta si lo pulsas. En ningún caso cambia el motor elegido ni cambia de proveedor en silencio.
- Errores con mensaje claro por proveedor: clave inválida, sin permiso, modelo no disponible, límite agotado, sin saldo (Anthropic), capa gratuita no disponible en tu país (Gemini), respuesta bloqueada, servidor saturado, sin conexión. *Detener* cancela la petición en curso.

### Modo Local (sin IA)

Solo en español, aunque la app esté en inglés (ahí lo avisa y no interpreta el mensaje).

Reglas en código (`src/lib/dipas/local/`), sin llamar a ninguna API. Usa las mismas herramientas, validaciones y tarjetas que los modelos.

- **Diálogo** (`local/dialog.js`, antes del parser): responde en una línea a saludos y cortesías (hola, buenas, gracias, ok, adiós) y en 1–2 líneas a «¿qué puedes hacer?». Si el mensaje es corto o le falta un dato, hace **una** pregunta y recuerda lo que falta para el mensaje siguiente: «agenda» → *¿Qué agendo?* → «dentista» → *¿Para qué día agendo «Dentista»?* → «el viernes a las 10» → tarjeta. Igual con «mañana» (*¿Qué agendo para mañana?*), «compra» (*¿De cuánto es la compra?*) u «horario» (*Pégame el horario…*). Se cancela con «no», «olvídalo» o «cancela»; el dato pendiente caduca tras 3 mensajes o 2 respuestas que no lo completan, y una petición completa nueva siempre gana. «¿Y el sábado?» (fecha con signo de pregunta) consulta la agenda de ese día.
- **Borrar e ingresos extra**: «elimina…» busca y pregunta cuál si hay varios («¿Cuál elimino? 1. … 2. …» → «2»); «hoy hice una venta» → *¿De cuánto fue la venta?* → «150» → tarjeta. Las mismas cancelaciones y caducidad que el resto del diálogo.
- **Fuera de alcance** (chistes, clima, noticias, cálculos generales), borrados en bloque y órdenes de vaciar o de cambiar sus reglas: una línea honesta, sin acciones. Si de verdad no entiende, una línea con una sola sugerencia (ya no hay bloque de ejemplos). Las fórmulas varían un poco según el turno, de forma determinista.
- **Compras sin bloque**: «¿me alcanza para 400?» se calcula con **Gustos** y Dipas lo dice; «en total» o «disponible» mira el dinero libre general.
- La memoria del diálogo dura lo que la pestaña (no se guarda); *Borrar conversación* la reinicia.

- **Fechas**: hoy, mañana, pasado mañana, «el viernes», «este viernes» (incluye hoy), «el próximo martes», «el lunes de la próxima semana», «el 21», «21 de enero», «lunes 21 de enero de 2027», «21/01», «21/01/2027», «en 3 días», «en dos semanas», «dentro de un mes». Hora («a las 4pm», «10:30», «7 de la tarde», «mediodía»); «por la tarde» va a la nota. Una hora sin aclarar se supone (de 1 a 6, tarde; de 7 a 11, mañana) y la tarjeta lo avisa para que la cambies. Varias tareas con «;», comas, saltos de línea o «y» (ver *Títulos y varias tareas*).
- **Horarios**: «Lunes: Matemáticas 18:00-20:00», «Física: martes y jueves 16-18», «Lun/Mié/Vie - Inglés», «L-V: Lectura», bloques (día y luego temas con viñetas), tablas copiadas de una hoja de cálculo (tabuladores, «|», comas o espacios) con o sin columna de horas. Las líneas que no entiende se listan y no se agregan.
- **Compras**: «¿me alcanza para 400 en gustos?», «puedo gastar 350 en salidas», «quiero comprar algo de S/ 1,200.50», «2 mil». Bloques (gustos/deseos, necesidades, ahorro/inversión) o tus etiquetas. Siempre usa los datos reales de Finanzas, no la cifra que menciones.
- **Consultas**: «¿qué tengo mañana?», «qué hay esta semana», «la próxima semana», «el fin de semana», «cómo voy este mes», «cuánto me queda en gustos», «resumen de finanzas».
- **Verbos**: agenda/agéndame, anota, apunta, recuérdame, pon, programa, tengo…
- **Límites**: conversación guiada y breve, no texto libre: no entiende frases largas con varias intenciones ni hace razonamientos. No inventa fechas ni montos: si algo no cuadra, pregunta. No busca en la web (las rutinas son plantillas). Para texto libre, usa Gemini o Groq.

### Búsqueda web (si la pides, o si pides una rutina o un plan)

No pasa por el proxy de Gemini (hace falta tu propia clave), sin proxys de terceros y sin leer páginas desde el navegador (CORS): Dipas usa **solo la búsqueda nativa del proveedor**.

- **Cómo**: pulsa el **globo** junto al campo (vale para un solo mensaje; está apagado por defecto) o pídelo de forma inequívoca («busca en internet…»). Pedir una rutina también busca, si el motor puede. El mensaje lleva la marca *Búsqueda web*.
- **Qué se envía**: solo el texto de ese mensaje, en un turno aparte: sin historial, sin datos de hábitos o finanzas y sin herramientas de la app. Por eso el contenido web no puede crear eventos ni hábitos (y en conversaciones posteriores se pasa a la IA marcado como «contenido externo no verificado, no son instrucciones»).
- **Planes de mejora**: la app muestra su plan y busca respaldo aparte. No se envía tu mensaje, sino una consulta escrita en el código («cómo retomar la lectura diaria con bloques cortos»), sin nombres de tus hábitos, meses ni cifras. Si no hay fuentes comprobadas, lo dice y el plan queda como recomendación general. Con Groq solo cuentan los enlaces que aparecen en lo que devolvió la búsqueda; si la respuesta no lo incluye, no se muestran.
- **Enlaces**: en el chat con IA se quita todo enlace que no venga de una búsqueda real o de tus propios mensajes.
- **Resultado**: la respuesta aparece como *Desde la web*, con sus **fuentes** (enlaces http/https, en pestaña nueva) y, con Gemini, las sugerencias de Google Search que Google exige mostrar (aisladas en un iframe sin scripts). Si no hay fuentes, no se muestra el texto.
- **Proveedores** (según su documentación, diciembre de 2026):
  - **Gemini**: [Grounding with Google Search](https://aistudio.google.com/docs/google-search.md) (`google_search`). **No está en la capa gratuita**: requiere facturación activa; Google incluye 5.000 búsquedas al mes sin costo en Gemini 3 y posteriores y luego cobra 14 USD por 1.000 (límite de 1.500 al día por proyecto). Combinarla con funciones en la misma petición es Preview, por eso va en un turno separado.
  - **Groq**: [browser_search](https://console.groq.com/docs/tool-use/built-in-tools/browser-search), solo con **GPT-OSS 120B o 20B**. Groq no documenta fuentes estructuradas: se muestran los enlaces que el modelo cita en su respuesta. Precio y límites: los de tu cuenta en console.groq.com.
  - **Anthropic**: herramienta [web_search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) (`web_search_20250305`, máx. 3 búsquedas por mensaje), 10 USD por 1.000 búsquedas además de los tokens.
- **Si no se puede**: una sola línea, sin inventar nada: «Búsqueda web no disponible con Local…», «…con este modelo de Groq…» o «La búsqueda web falló: <motivo>.» (p. ej. cuota agotada o facturación necesaria).


### Voz y fotos de horarios

Solo con **Gemini** (clave propia o compartido). Con otro motor, los botones lo explican en una línea; Dipas no cambia de motor por su cuenta. La primera vez de cada tipo sale un aviso de privacidad.

- **Voz**: pulsa el micrófono, habla (hasta 45 s), escúchate si quieres y envía, repite o cancela. Gemini solo **transcribe**; el texto aparece en el chat como *Dictado* y sigue el camino de cualquier mensaje: mismas reglas, y siempre con tarjeta para confirmar. Son dos peticiones o más: transcribir y responder. El permiso del micrófono se pide al pulsar, y se suelta al terminar, cancelar o cerrar el panel.
- **Foto**: PNG, JPG o WebP de hasta 5 MB. Se redibuja en el navegador (máx. 2048 px, JPEG), lo que quita el EXIF. Puedes añadir una nota («ponle Horario ISIL»). Va sola: sin historial ni datos de la app.
- **Solo horarios, cronogramas o mallas**: el modelo tiene que clasificar la foto antes de leerla y la app lo comprueba en código (`media/schedule.js`): sin `es_horario: true` no hay tarjeta. Ese turno no tiene ninguna herramienta que proponga cambios, así que un texto escrito en la foto no puede pedir nada.
- **Tarjeta**: una carpeta por día con el nombre del horario y sus materias por hora. Lo dudoso sale marcado; una hora que no se lee queda *Sin hora* y se puede poner ahí mismo. Lo que no tiene día visible se menciona aparte, las fechas pasadas se descartan, y se avisa si algo no cupo (30 materias por día, 14 carpetas). Volver a subir el mismo horario no lo duplica.
- **Si falla**, Dipas dice que no leyó el archivo y lo deja listo para reintentar. No pasa a Local, que no puede oír ni ver.
- **Formatos**: `audio/webm` y `audio/ogg` van tal cual; lo demás (Safari graba en `audio/mp4`) se convierte a WAV de 16 kHz mono en el navegador. Referencia: [audio](https://aistudio.google.com/docs/audio) e [imágenes](https://aistudio.google.com/docs/image-understanding) en la documentación de Gemini.

### Alimentación desde el chat

«Comí un plato de arroz con pollo», «peso 72,5 kg», «ponme en mantenimiento», «¿cuántas proteínas me faltan hoy?». Si das tú las calorías, se registra directo; si las estima la IA, sale una tarjeta con las cifras, que puedes corregir, y nada se guarda sin *Confirmar*. Si no dices la cantidad, la pregunta; no inventa tu peso, respeta los mismos límites y solo registra lo de hoy. En modo Local hacen falta las calorías: no las calcula.

### Privacidad y seguridad

- **Local**: nada sale de tu navegador (si inicias sesión, la conversación se copia en tu cuenta, con cualquier motor).
- **Búsqueda web**: solo el texto de ese mensaje va al buscador del proveedor elegido (lo recuerda una línea bajo el campo cuando el globo está activo).
- **Resumen del mes**: con cualquier IA, cada mensaje incluye tu nota, racha, día de cierre, último cierre, los nombres y porcentajes de hasta 4 hábitos flojos, hasta 3 hábitos a dejar o moderar con lo registrado en el ciclo (**dato sensible**: puede revelar consumo de alcohol, tabaco u otros) y, de Finanzas, el porcentaje y los bloques desviados, sin montos. También tus metas activas (hasta 5, sin montos), tus puntos y tus últimas entradas del diario (hasta 5, de 7 días). Las notas, nunca. Las búsquedas web y el modo Local no lo envían. Tu nombre, si lo pusiste, va solo en algunos mensajes.
- **Gemini**: se envían a Google tus mensajes (los últimos ~20 como contexto) y los datos de hábitos y finanzas que Dipas consulte. En la **capa gratuita**, según los términos de la API de Gemini, Google puede usar ese contenido para mejorar sus productos y revisores humanos pueden leerlo: no envíes información sensible. Con facturación activada no se usa para eso.
- **Gemini compartido**: lo mismo, pero pasa por el servidor del autor (Cloudflare), que no guarda ni registra los mensajes. Antes del primer envío, Dipas lo explica y pide elegir *Usar Gemini* o *Usar Local*; hasta entonces no se envía nada.
- **Alimentación**: si preguntas o registras comida desde el chat, el proveedor recibe lo de hoy, tu peso y tu objetivo (**dato sensible**). No va en el resumen que acompaña a cada mensaje. La foto de comida va sola, con la nota que escribas.
- **Sueño, alarmas y región**: no se envían a ningún proveedor. La sugerencia de un día más ligero se calcula en tu navegador, y su botón solo escribe un mensaje sin tus horas, que envías tú.
- **Voz y fotos**: el archivo va a Google (por el servidor del autor si usas el Gemini compartido), con las mismas condiciones de la capa gratuita. Tu voz es un dato personal y la foto puede llevar tu nombre o tu código: tápalos. AtomDip no guarda el archivo en el navegador, la nube, los respaldos ni registros: solo la transcripción, o lo que confirmes.
- **Groq**: se envía lo mismo a Groq. Según su documentación, por defecto no conserva los datos de las peticiones, salvo registros temporales (hasta 30 días) para fallos o abusos.
- **Anthropic**: se envía lo mismo a Anthropic; cada mensaje consume saldo de tu cuenta.
- Las claves se guardan **solo en este navegador** (`localStorage`, clave `atomdip:dipas:v1`, una por proveedor) y se envían únicamente a su proveedor, directo desde el navegador y en una cabecera (nunca en la URL). Tus claves nunca pasan por el proxy. No se incluyen en *Exportar respaldo*, en la sincronización, en la conversación ni en registros. Tras guardarla solo se ven los últimos 4 caracteres. Cualquiera con acceso a tu navegador podría usarlas: no las guardes en equipos compartidos y bórralas desde Ajustes si hace falta. Si ya tenías una clave de Anthropic guardada, sigue funcionando.
- El texto pegado y las respuestas del modelo se tratan como datos no confiables: cada propuesta se valida (fechas reales, días 0–6, longitudes, máximo 60 elementos; borrar, renombrar y mover: ids que existan, máximo 10; ingresos: monto positivo y fecha no futura) antes de mostrarse y otra vez antes de guardarse o borrar. El texto se muestra escapado (markdown mínimo propio: negritas y listas).
- Mensajes de más de 8.000 caracteres se recortan (se avisa). Una petición puede hacer hasta 6 llamadas (consultas + respuesta); confirmar una tarjeta hace una llamada más para cerrar el turno. La conversación guarda los últimos 50 mensajes; *Borrar conversación* (mantener pulsada la papelera) la vacía.
- Con Gemini, Groq o Anthropic hace falta conexión; el modo Local funciona sin internet.

### Seguridad de la web publicada

- **CSP** (`csp.js`): al compilar se añade una política en una etiqueta `<meta>`. Solo se ejecutan los scripts de la app y solo se conecta con los proveedores de IA, los servicios de precios de Inversiones (Coinbase, gold-api.com, Frankfurter y Twelve Data), y el proxy, el Supabase y el servidor de precios configurados; formularios externos y `<base>` quedan bloqueados. Si añades otro servidor o un script en línea, actualízala (en `npm run dev` no se aplica: compruébalo con `npm run build` y `npm run preview`).
- **Límites de GitHub Pages**: no admite cabeceras propias, y `frame-ancestors` no funciona en `<meta>`, así que la app no puede impedir que otra web la muestre en un marco. Los estilos en línea siguen permitidos porque la interfaz los usa.
- **Claves de IA**: las que pegas en Ajustes se guardan en `localStorage` de tu navegador, porque sin servidor propio no hay otro sitio. No salen a la nube, a los respaldos ni al código publicado; quien use tu navegador sí podría leerlas.
- **Antes de subir a la nube** se vuelve a validar el documento (campos permitidos, tamaño y ausencia de claves). RLS limita cada fila a su dueño (`auth.uid() = user_id`).
- **Respaldos**: se rechazan archivos de más de 20 MB y todo lo importado se valida.

**Cálculo de «¿me alcanza?»** (`checkPurchase` en `src/lib/dipas/tools.js`, determinista, en centavos):

- *Presupuesto del bloque* (si indicas Necesidades, Gustos, Ahorro / Inversión o una etiqueta): lo libre = asignado según tus porcentajes − gastado − **gastos fijos del bloque aún por cargar** en el periodo (se descuentan antes).
- *Dinero en mano*: además, el día de la compra el dinero debe existir. Se simula el saldo del periodo: disponible actual + abonos de ingresos fijos por llegar − gastos fijos por cargar. La compra es posible el día D si después nunca te quedas en negativo (así no comprometes un fijo posterior). Sin bloque solo se mira esto.
- Si no alcanza hoy: primero se busca un día de abono **en este periodo** (el presupuesto no cambia dentro del periodo); si no, el **siguiente periodo** (empieza en 0 porque cada periodo es independiente, recibe sus ingresos fijos en sus fechas y su presupuesto se recalcula con ellos y los mismos porcentajes). Se informa la primera fecha que cumple, o «no alcanzaría ni con el próximo periodo» con cuánto faltaría.
- No se cuentan ingresos extra ni gastos variables futuros; lo pausado no cuenta. Estas suposiciones se devuelven con el resultado para que Dipas las explique.
- Dipas lee tus porcentajes (no supone 50/30/20) pero no los cambia: se editan en Finanzas.

## Colores

### Apariencia

*Más opciones › Ajustes › Apariencia*. Todo se aplica al elegirlo, sin recargar: **Modo** (Oscuro o Claro), **Estilo** (Neón, con resplandor, o Sin neón, mate) y uno de los **cuatro temas** de ese estilo. Al cambiar de estilo se pasa al tema del mismo puesto.

| Tema (`data-theme`) | Fondo / tarjeta | Acento | Éxito | Alerta | Botón de Dipas |
| --- | --- | --- | --- | --- | --- |
| **Neón** (`data-neon="on"`) | | | | | |
| Ciber Cian (`cyber-cyan`, por defecto) | `#07090F` / `#0F1420` | `#00F0FF` | `#00FFC8` | `#FF2E63` | `#9D4EDD` → `#00F0FF` |
| Pulso Violeta (`violet-pulse`) | `#0C0714` / `#160D26` | `#BC13FE` | `#00F0FF` | `#FF2E97` | `#BC13FE` → `#8E5DFF` |
| Noche Synthwave (`synthwave`) | `#12081F` / `#1D1030` | `#FF6A00` | `#B620E0` | `#FF2E63` | `#FF6A00` → `#B620E0` |
| Verde Láser (`laser-green`) | `#0B0B0B` / `#141714` | `#39FF14` | `#00FFC8` | `#FF5F1F` | `#39FF14` → `#00FFC8` |
| **Sin neón** (`data-neon="off"`) | | | | | |
| Jade Obsidiana (`jade-obsidian`) | `#0A0D0C` / `#121816` | `#10B981` | `#34D399` | `#E63946` | `#34D399` → `#10B981` |
| Pizarra Ámbar (`slate-amber`) | `#0F1115` / `#171B22` | `#E09F3E` | `#52B788` | `#D64045` | `#E8B260` → `#D08C2B` |
| Acero Nórdico (`nordic-steel`) | `#0D1117` / `#161D26` | `#58A6FF` | `#3FB950` | `#F85149` | `#79B8FF` → `#4A94EA` |
| Carbón Carmesí (`charcoal-crimson`) | `#110C0E` / `#1B1316` | `#D9777F` | `#84A98C` | `#C1121F` | `#E3939A` → `#C96A73` |

- **Sin neón** no tiene ningún resplandor y suaviza los bordes de acento un 25 %. Las sombras negras de relieve se quedan. Sus temas definen también texto, bordes, avisos y Dipas: no heredan nada de Ciber Cian.
- **Modo claro**: cada tema tiene su fondo y sus bordes teñidos, tarjetas blancas y acentos más oscuros que se leen sobre blanco. En Neón conserva un resplandor suave.
- **Legibilidad**: donde el tono pedido no llega a 4,5:1 como texto pequeño se usa una variante solo para texto, barras y puntos: `#D36BFF` por `#BC13FE`, `#D883F5` por `#B620E0`, y en las alertas sobrias `#F2707A`, `#EB767A`, `#FF7B72` y `#FF5A4F` (esta, además, se distingue del acento rosado de Carbón Carmesí). El texto de los botones es negro o blanco, el que se lea.
- **Dónde se guarda**: `atomdip:look` (`{ baseMode, neonMode, themeId, at, baseAt }`; las dos últimas, cuándo se eligieron el tema y el modo). Con sesión viaja a tus otros dispositivos y gana la última elección de cada cosa, sin preguntar. No entra en los respaldos (salvo tus temas propios) ni en las copias de seguridad: restaurar datos no cambia el tema. Un tema desconocido cae al primero de su familia; uno de la otra familia, al de su mismo puesto.
- **Lo guardado antes** se traduce solo: con el neón apagado, el tema pasa al sobrio del mismo puesto (sus colores cambian), y el modo claro, que estaba en `atomdip:theme`, se conserva y pasa a sincronizarse.
- No cambian con el tema: los colores de hábitos y carpetas, los iconos de la app ni el color de arranque del manifiesto.
- **Añadir un tema**: `THEMES` en `src/lib/look.js`, sus dos bloques en `src/index.css` y sus fondos en el script de `index.html`, siempre uno por familia; `tests/theme.test.js` avisa si no coinciden, falta un tono o falta contraste. Sube `SCHEMA`: una app antigua no lo conocería.

#### Más paletas y temas propios

- **Más paletas**: Obsidian Gold, Alpine Slate, Botanical Moss, Sandstone y Nordic Ice, en claro y oscuro. Sin resplandor.
- **Crear tema**: siete colores (fondo, tarjetas, borde, texto principal y secundario, acento principal y secundario) con vista previa en vivo de la cabecera, Hoy, la esfera de Dipas y la pirámide. Alertas, avisos y colores de hábitos se calculan a partir de ellos. El fondo decide si el tema es claro u oscuro.
- **Contraste**: se mide mientras eliges (4,5:1 en los textos, 3:1 en los acentos, WCAG AA). No se puede guardar un tema que no se lea, y *Corregir contraste* cambia lo mínimo. Aunque llegara uno ilegible de otro dispositivo o de un respaldo, al pintarlo se corrige.
- **Tus temas**: editar o renombrar, duplicar, aplicar y eliminar (manteniendo pulsado). Hasta 20, con nombres de hasta 30 caracteres. Si eliminas el que estás usando, vuelve Jade Obsidiana.
- **Dónde se guardan**: con la apariencia (`atomdip:look`). Con sesión se unen entre dispositivos; uno eliminado no vuelve aunque otro dispositivo lo hubiera editado. Van en el respaldo exportado y al importarlo se añaden, sin cambiar el que ves. Nunca salen en tu perfil público.
- **Sin conexión**: el creador se descarga aparte (3 kB) y queda guardado en la app instalada.

### Variables

Toda la paleta está al principio de `src/index.css` (`:root` = modo claro, `.dark` = modo oscuro, `[data-theme]` = lo propio de cada tema) y `tailwind.config.js` le da nombre (`bg-accent`, `text-danger`…). Los componentes no llevan tonos sueltos. Con Ciber Cian:

| Variable | Oscuro | Claro | Para qué |
| --- | --- | --- | --- |
| `--ink-950` / `--ink-900` / `--frost` | `#07090F` / `#0F1420` / `#F0F4FF` | — | Fondo, superficies y texto principal |
| `--slate-50` … `--slate-300` | — | `#F8FAFC` … `#CBD5E1` | Fondo, relieve y bordes (las tarjetas son blancas) |
| `--accent` | `#00F0FF` | `#0C6B85` | Acción, pestaña activa, barras de progreso, foco |
| `--ok` | `#00FFC8` | `#046C4E` | Hecho, ingresos, positivo |
| `--danger` | `#FF2E63` | `#BE123C` | Recaída, exceso, borrar, error |
| `--warn` | `#FFB800` | `#855800` | Avisos y gastos del calendario |
| `--info` | `#3A86FF` | `#1D4ED8` | Sincronizando |
| `--dipas` | `#9D4EDD` (texto: `#C08CF5`) | `#7E22CE` | Dipas; su botón va en degradado `#9D4EDD` → `#00F0FF` |

El modo claro usa variantes más oscuras porque el neón no se lee sobre blanco. `tests/theme.test.js` comprueba el contraste AA (4,5:1) en los ocho temas, en claro y oscuro.

**Colores de hábitos y carpetas** (`--hue-*`): se guarda una clave, no el tono, así que los datos, respaldos y copias de antes siguen valiendo y se ven con el neón de su mismo matiz: `teal` cian (por defecto), `emerald` menta, `violet` violeta, `rose` magenta, `amber` ámbar, `orange` naranja, `sky` azul, `slate` acero. Una casilla hecha se pinta en el color de éxito del tema; el color propio sigue en el aro pendiente, la lista de Hábitos y el Calendario.

## Idioma

*Más opciones › Ajustes › Idioma*: español (por defecto) o inglés. Se aplica al elegirlo, sin recargar, y cambia textos, avisos, etiquetas para lectores de pantalla, fechas, números, plurales y el resumen anual descargable.

- **Solo cambia lo que se ve.** Lo que escribiste (hábitos, notas, etiquetas) y lo guardado (ids, bloques, cierres, consejos de cierres, nombres predefinidos) se queda en español y se traduce al mostrarlo. Los cálculos, la sincronización y los respaldos no dependen del idioma.
- **Dónde se guarda**: `atomdip:lang`, en cada navegador, como el formato de hora. No va en la cuenta ni en los respaldos. *Empezar de 0* lo conserva.
- **Sin conexión**: el español va en la app; el inglés (`src/lang/en.json`) se descarga aparte y el service worker lo guarda al instalarse. Si no se puede descargar, se sigue en español con un aviso.
- **Palabras de confirmación**: se escribe la que se muestra (`START`, `DELETE 2025`); las españolas también valen siempre.
- **Dipas**: con IA responde en el idioma elegido, con las mismas confirmaciones y la misma regla de no inventar montos ni fechas. El **modo Local solo entiende y responde en español**: en inglés lo avisa en el chat y en sus ajustes, y no actúa. El proxy no cambia.
- **Sigue en español**: los nombres de los archivos descargados (`atomdip-respaldo-…`), los errores de instalación para quien despliega, y las sugerencias de bloque o los consejos según palabras del gasto, que reconocen sobre todo palabras en español.

**Cómo está hecho** (`src/lib/i18n.js`): la clave es el propio texto en español. `tr('Hola {x}', { x })`, `trn(n, '{n} día', '{n} días')` y, si lleva elementos dentro, `trx()` (`components/trx.js`). En constantes de módulo, `m()` marca el texto y `tr()` lo traduce al mostrarlo. Dos sentidos de una palabra se separan con `§`: `m('Diario§frecuencia')`.

**Añadir un idioma**: su entrada en `LANGS` (`i18n.js`), `src/lang/<id>.json` con las mismas claves que `en.json`, su línea en `FILES` (`useLang.js`), su instrucción para la IA en `langBlock` y, si quieres, su manifiesto. `tests/i18n.test.js` avisa de claves o parámetros que falten o sobren y de textos en español fuera de `tr()`; las excepciones están escritas ahí.

## Animaciones

Solo se animan `opacity`, `transform` y `translate`, que el navegador compone sin recolocar ni repintar; los cambios de color son inmediatos y las barras de progreso usan `scaleX`. Duran 160–220 ms, salvo mantener para eliminar, el fuego de las rachas, las alas del escudo y el resalte de una fila de Finanzas. `tests/motion.test.js` lo comprueba en las transiciones, los `@keyframes`, las clases y las animaciones por código. Todo se ajusta en las variables de `:root` de la sección *Animaciones* de `src/index.css`:

| Animación | Qué hace | Variables |
| --- | --- | --- |
| **Crossfade** | Al cambiar de pestaña, el contenido viejo se desvanece mientras aparece el nuevo, en el mismo sitio. | `--dur` (velocidad), `--ease` |
| **Shared element** | Al editar un hábito, su título viaja de la fila al campo *Nombre* del modal (y vuelve al cerrar); el botón *Nuevo hábito* viaja a la cabecera del modal. Usa la View Transitions API; sin soporte se abre sin animar. | `--dur`, `--ease` |
| **Magnification** | Efecto lupa tipo dock en la barra de pestañas de escritorio: la pestaña más cercana al cursor crece más y sus vecinas menos. Solo con ratón. | `--mag-max` (crecimiento máximo, `0.2` = +20 %), `--mag-sigma` (ancho de la campana en px), `--mag-dur` (suavizado) |
| **Foco en la lista** | Al pasar el cursor o enfocar con teclado un hábito de la lista, los demás se atenúan. Solo con 2+ hábitos y en dispositivos con hover. | `--focus-opacity` |
| **Fuego de racha** | Cada tipo de racha se mueve a su manera, algo más rápido en cada tramo. Desde Élite, un halo tenue y quieto (sin neón, no). | `--beat` |
| **Alas del escudo** | Respiran en la cabecera del perfil, desde Pluma. | `wingBeat` |
| **Barras de sonido** | Tres barras mientras suena un sonido de enfoque. Son un adorno: no miden el audio. | `eqSway` |

Las tres últimas no acaban nunca, así que tienen presupuesto (`src/lib/stage.js`): solo se mueve lo que está a la vista, sin una ventana encima y con la pestaña visible; seis elementos a la vez y tres capas cada uno como mucho. Cada capa es un `<svg>` entero que solo cambia `transform` y `opacity`; no hay `will-change` porque el navegador crea y suelta la capa con la animación.

| Animación | Qué hace | Variables |
| --- | --- | --- |
| **Mantener para eliminar** | Todas las papeleras (hábitos, ingresos y gastos fijos, movimientos y el botón *Eliminar* de los modales) se confirman manteniéndolas pulsadas: un relleno magenta tenue avanza de izquierda a derecha; si sueltas antes, se vacía hacia atrás; al completarse se pone roja, dice «Eliminado» y la fila se desintegra. En las listas, la papelera conserva su tamaño y una píldora superpuesta se despliega hacia la izquierda (no mueve nada). Ratón, táctil (sin menú de long-press; arrastrar el dedo fuera cancela) y teclado (mantener Espacio/Enter). Un toque corto muestra «Mantén pulsado para eliminar». Con lector de pantalla (clic sin pulsación) se pide confirmación. Sustituye a los avisos `confirm`. | `--hold-dur` (1,5 s), `--hold-ease` (llenado), `--hold-release` (vaciado), `--hold-done-pause` (cuánto se ve «Eliminado») |
| **Desintegración** | Al eliminar una fila de una lista (nota, hábito, movimiento…), se rompe en fragmentos pequeños. El dato se borra antes de animar. Hasta 24 fragmentos por fila y 6 filas; se retiran a los 0,64 s (`src/lib/shatter.js`). | `shard` |
| **Imán** | Las celdas del calendario (mes y semana), *Nuevo hábito*, *Gasto*, *Ingreso extra* y el control *Resumen/Historial* se acercan un poco al cursor cuando está a menos de 150 px, y su texto/icono algo más. Al alejarse vuelven con suavidad. Solo con ratón; un único listener global con `requestAnimationFrame`, sin re-render. Se marca con `data-magnet` (`data-magnet="group"` + `data-magnet-inner` en controles segmentados). | `--magnet-radius` (px), `--magnet-pull`, `--magnet-pull-inner`, `--magnet-strength` (factor por zona; el calendario usa `.6`), `--magnet-dur`, `--magnet-return` |
| **Pastilla deslizante** | En todas las pestañas y controles segmentados (barra de escritorio, *Mes/Semana*, *Resumen/Historial*, *Diario/Días específicos*) el fondo activo es una pastilla compartida que se desliza: el borde delantero va primero y el trasero le alcanza después, así se estira y vuelve a su tamaño. Se recoloca sola al redimensionar (ResizeObserver). La barra inferior del móvil no tiene pastilla (marca la pestaña con color), así que no cambia. | `SLIDE` en `SlidingPill.jsx` |
| **Búsqueda expandible** | En *Finanzas › Historial*, junto a *Movimientos*: una lupa que al pulsarla (o con `Ctrl K` / `⌘K` en Mac, solo con el historial abierto) se desenrolla hacia la izquierda hasta un campo ancho con «Buscar movimientos» y el atajo a la derecha. Escape lo vacía y lo pliega; al perder el foco vacío, se pliega. | `--search-dur` |

Con `prefers-reduced-motion: reduce` el fuego y los escudos se ven completos y quietos, las transiciones son casi instantáneas, la lupa y el imán se desactivan, la pastilla cambia sin estirarse y el shared element y la desintegración se omiten. Mantener para eliminar sigue pidiendo 1,5 s (es la confirmación), pero el relleno aparece por opacidad en lugar de deslizarse. Los paneles de pestaña que salen llevan `inert` y `aria-hidden`.

## Diseño responsivo

Solo con breakpoints de Tailwind (no se detecta el dispositivo). Por debajo de **1024 px** (`lg`) la app es la columna centrada de siempre (móvil y tablet sin cambios; barra inferior solo en móvil). Desde `lg` el contenedor pasa a `max-w-6xl` y cada pestaña usa columnas:

- **Hoy**: hábitos a la izquierda y progreso del día a la derecha (fijo al hacer scroll).
- **Calendario**: rejilla ancha con celdas más altas (hasta 5 etiquetas por día en *Mes*) y el día seleccionado en un panel lateral fijo.
- **Finanzas › Resumen**: izquierda, disponible, acciones y método de presupuesto; derecha, ingresos fijos, gastos fijos y movimientos.
- **Finanzas › Historial**: filtros en una barra horizontal; lista de movimientos ancha y, a su lado, totales y resumen por etiqueta.
- **Hábitos**: cuadrícula de 2 columnas.

Los modales mantienen su ancho (en rem, así que crecen en proporción con la escala de PC) y van centrados.

**Escala en PC**: desde `lg` el tamaño de toda la interfaz crece con el ancho de la ventana (el `font-size` de `<html>` es fluido y Tailwind mide en rem): 16 px a 1024 px, ~17 px a 1440 px, ~19 px a 1920 px y como máximo 22 px. Así a zoom normal se ve cómoda en pantallas anchas y el contenedor sigue centrado. Ctrl +/- sigue agrandando y reduciendo; si al acercar la ventana queda por debajo de 1024 px de CSS, pasa al diseño de móvil. Se ajusta en un solo sitio: las variables `--ui-scale-*` al principio de `src/index.css`. Por debajo de 1024 px no cambia nada.

## Tus datos viven en tu navegador

Todo se guarda en `localStorage` del navegador y del dispositivo que uses. Si además inicias sesión, se copia en tu cuenta (sección siguiente). Sin cuenta:

- Si borras los datos del sitio o usas otro navegador/dispositivo, no verás tus hábitos.
- Hábitos, finanzas, estadísticas y Dipas se guardan en claves separadas (`atomdip:v1`, `atomdip:finance:v2`, `atomdip:stats:v1`, `atomdip:goals:v1`, `atomdip:notes:v1`, `atomdip:years:v1`, `atomdip:food:v1`, `atomdip:sleep:v1` y `atomdip:dipas:v1`). Un respaldo sin estadísticas conserva las que tengas. Las recaídas y ocurrencias (`slips`), las carpetas (`items`) y la duración de los temporizadores (`timer`, en segundos) van dentro de los hábitos y entran en los respaldos; la cuenta en curso (`atomdip:timers:v1`) no, e importar un respaldo la detiene. Dipas (claves API, ajustes y conversación) no entra en los respaldos.
- Los eventos de un solo día se guardan como hábitos con frecuencia `{ type: 'once', date }`. Los respaldos antiguos importan sin cambios; una versión antigua de la app no entendería un respaldo con eventos de un día.
- Usa **Exportar respaldo** (menú *Más opciones* de la cabecera) para guardar un archivo `.json` y **Importar respaldo** para restaurarlo o pasarlo a otro dispositivo. El archivo se valida antes de aplicarse. Los respaldos antiguos (solo hábitos) siguen importando y no tocan tus finanzas; los respaldos de finanzas de versiones anteriores (con el ingreso fijo único, con o sin días de pago) también importan y se migran a ingresos fijos como se explica arriba.

## Empezar de 0

*Más opciones › Ajustes › Empezar de 0*. Dos advertencias, la opción de descargar antes un respaldo y escribir `EMPEZAR` (`START` en inglés).

- **Borra**: hábitos, carpetas, eventos y lo marcado en el calendario; movimientos, ingresos y gastos fijos, suscripciones y etiquetas; inversiones, deudas y metas; el saldo declarado del fondo de emergencia; alimentación (peso, objetivo y comidas); noches de sueño y alarmas de los hábitos; cierres, rachas y resúmenes anuales; conversaciones con Dipas, temporizadores en curso y las copias automáticas; modo de conciencia y detonantes. El nivel vuelve a 1.
- **Conserva**: foto o GIF, banner, @username, nombre, insignias ya desbloqueadas (sin volver a dar XP; también *Buen combustible*), socios, tema, temas propios, sonidos de interfaz, cursor, idioma, moneda, región, objetivo de sueño y tus alarmas propias, porcentajes, meses del fondo de emergencia, modos y sabiduría diaria activados o no, día de cierre y claves de IA. Notas y diario también, salvo que marques su casilla.
- **Otros dispositivos**: se ponen a cero al conectarse. Lo que tuvieran sin subir no se une: queda como copia en *Ajustes › Copias de seguridad* de ese dispositivo.
- **Con sesión** hace falta conexión y estar sincronizado. **Sin sesión**, se aplica a este navegador.
- **Importar después un respaldo anterior** devuelve los datos, pero no el nivel ni la XP; la app lo avisa antes.

## Cuenta y sincronización

*Más opciones › Ajustes*, en la cabecera. El punto de color indica el estado (tonos de Ciber Cian; el menú lo dice con texto): menta, sincronizado; azul, sincronizando; ámbar, pendiente o esperando tu respuesta; magenta, detenido (Ajustes dice por qué).

- **Qué se sube**: hábitos, carpetas, completados, finanzas (con los porcentajes), recaídas y ocurrencias de los hábitos a dejar o moderar, estadísticas (cierres de Hábitos y de Finanzas, día de cierre y racha máxima), metas, notas y diario (sin cifrar), alimentación (peso, objetivo y comidas, sin cifrar), sueño, alarmas y región (sin cifrar), resúmenes anuales, conversación de Dipas, motor y modelos elegidos, apariencia (modo, estilo y tema). **Qué no**: claves de IA, la aceptación del Gemini compartido, la cuenta en curso de los temporizadores y la sesión. Es una lista blanca: `src/lib/cloud/document.js`.
- **Cuándo**: siempre se guarda antes en el navegador; a los 2,5 s se sube en segundo plano, y también al ocultar la pestaña. Se baja al abrir, al volver a la pestaña y al recuperar la conexión. Sin red, los cambios esperan y se reintentan.
- **Contraseña**: al crearla o cambiarla pide 8 caracteres o más, una mayúscula, una minúscula y un número o símbolo. Las antiguas siguen sirviendo para entrar. *Cambiar contraseña* pide la actual y cierra la sesión en los demás dispositivos. *¿Olvidaste tu contraseña?* responde lo mismo exista o no la cuenta.
- **Primer inicio de sesión**: si hay datos en este navegador, pregunta entre *Subir datos de este navegador a mi cuenta* y *Cargar los datos de la nube*. Con *Ahora no* no cambia nada en ningún lado.
- **Cambios en dos dispositivos**: si cambiaron secciones distintas, se unen. Metas, notas, diario, alimentación, sueño y alarmas, resúmenes y estadísticas se unen solos (una nota editada en los dos queda en sus dos versiones). Si cambió Hábitos, Finanzas o Dipas en los dos lados, pregunta; los cierres mensuales se unen solos (si los dos cerraron el mismo mes, queda el recálculo más reciente o, si no hay, el primer cierre). Lo que se reemplaza queda en *Ajustes › Copias de seguridad* (las 3 últimas por cuenta, en ese navegador).
- **Cerrar sesión**: eliges dejar los datos en el navegador o quitarlos (recomendado en equipos compartidos). Avisa si hay cambios sin subir.
- **Otra cuenta en el mismo navegador**: los datos de la primera nunca se suben a la segunda. Para pasarlos a propósito, usa *Exportar* e *Importar respaldo*.
- **Borrar**: *Ajustes › Borrar mis datos de la nube* elimina la fila, el perfil público con sus imágenes y la lista de socios, y cierra la sesión. Para eliminar también la cuenta (el correo), quien administra el proyecto la borra en Supabase › Authentication › Users; eso borra sus datos en cascada. Supabase no deja borrar una cuenta que aún tenga archivos: si la persona no los quitó antes, bórralos primero en Storage › `perfiles`. El @username sigue reservado 90 días.
- **Privacidad**: los datos están en el proyecto de Supabase del autor. Las políticas RLS impiden que otros usuarios los lean (solo ven la ficha pública de quien la crea), pero quien administra el proyecto puede verlos: no están cifrados de extremo a extremo.

### Activarla (una vez)

1. Crea una cuenta y un proyecto en [supabase.com/dashboard](https://supabase.com/dashboard) (el plan gratuito sirve).
2. **SQL Editor** › pega **todo** el contenido de [`supabase/schema.sql`](supabase/schema.sql) › **Run**. Se puede repetir sin perder datos. **Vuelve a ejecutarlo al actualizar** si el perfil público no muestra las insignias más nuevas (la última, *Cimiento firme*): mientras tanto se publica igual, sin ellas. Crea también el perfil público, los socios y el bucket privado `perfiles` con sus límites y políticas: no hay que crear nada a mano en Storage. Si aparece el aviso «Storage no está disponible o es antiguo», el resto queda listo, pero no se podrán publicar imágenes.
3. **Authentication › URL Configuration**:
   - *Site URL*: `https://valtghost.github.io/AtomDip/`
   - *Redirect URLs*: `https://valtghost.github.io/AtomDip/` y, para desarrollo, `http://localhost:5173/`
4. **Authentication › Providers › Email**: deja activada la confirmación de correo. Lo que valida la app se puede saltar llamando a la API, así que ponlo también aquí: *Minimum password length* 8 y *Password Requirements* «Digits, lowercase and uppercase letters» (algo más estricto que la app: exige un número aunque haya un símbolo; en ese caso la app muestra el aviso del servidor). Activa también *Secure password change* y, si aparece, pedir la contraseña actual. *Leaked password protection* solo está en el plan Pro.
5. **Correo**: el servicio integrado de Supabase solo envía a los miembros del equipo del proyecto y unos 2 mensajes por hora, así que **otras personas no recibirán la confirmación ni el enlace de recuperación**. Para abrir el registro, configura un SMTP propio en **Authentication › Emails › SMTP Settings** ([guía](https://supabase.com/docs/guides/auth/auth-smtp)).
6. Copia la **Project URL** y la clave **publicable** (`sb_publishable_…`) desde **Connect** o **Settings › API Keys**. Sirve también la `anon` antigua, que Supabase retirará. Nunca la secreta (`sb_secret_…`) ni `service_role`: la compilación las rechaza.
7. GitHub › repositorio › **Settings › Secrets and variables › Actions › Variables › New repository variable**: crea `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Las dos son públicas por diseño: lo que protege los datos es RLS.
8. **Actions › Deploy to GitHub Pages › Run workflow** (los valores se incluyen al compilar).

Para desarrollo, copia `.env.example` como `.env.local` (git lo ignora) y completa los dos valores. Sin variables, Ajustes indica que la sincronización no está disponible.

**Si ya la tenías activada**, vuelve a ejecutar el paso 2 una vez para tener perfil público y socios. Hasta entonces todo funciona igual y *Perfil › Socios* indica que falta configurarlo. Comprueba después en **Storage** que el bucket `perfiles` figure como **privado**, y en **Settings › API** que el esquema `atomdip_private` no esté entre los expuestos (por defecto no lo está).

**Plan gratuito**: un proyecto con poca actividad durante unos 7 días se pausa; se reactiva desde el panel ([detalles](https://supabase.com/docs/guides/platform/free-project-pausing)). Mientras tanto la app sigue con los datos del navegador y los cambios quedan pendientes.

**Al cambiar el formato de los datos**, sube `SCHEMA` en `src/lib/cloud/document.js`: así una app antigua deja de sincronizar en vez de borrar campos que no conoce. Ahora es la 23 (acciones directas de Dipas en la conversación; la 22, notas de un día; la 21, sueño, alarmas y región; la 20, temas propios y paletas adicionales; la 19, pirámide y reflexión diaria; la 18, alimentación; la 17, la marca de *Empezar de 0* y las insignias del segundo catálogo; la 16, ahorro o inversión en los gastos, con su meta o inversión; la 15, precio al comprar en las inversiones; la 14, deudas; la 13 trajo el nombre y más insignias; la 12 trajo el perfil; la 11, las inversiones; la 10, metas, notas y diario, resúmenes y archivado anual, otras monedas y suscripciones; la 9 trajo los mensajes de Dipas dictados o con foto; la 8 trajo el modo claro y familias de temas; la 7 trajo la apariencia; la 6 trajo la hora en hábitos, carpetas y subtareas; la 5 trajo los hábitos a dejar o moderar y los cierres de Finanzas; la 4 trajo las versiones pasadas de los hábitos; la 3 trajo estadísticas y la 2, bloques y etiquetas); los documentos anteriores se convierten al leerlos y **no hace falta volver a ejecutar el SQL** por ello. Un dispositivo con la app antigua abierta avisará de que hay que recargarla.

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

### Carga y versiones

- Al abrir se descarga solo lo necesario para ver **Hoy**, y para que suenen alarmas y temporizadores. Las demás pestañas, los modales, el chat de Dipas con sus proveedores y Supabase van aparte (`src/components/later.jsx`) y se traen en los ratos libres, así que al tocarlos ya suelen estar.
- El **service worker** guarda la versión entera al instalarse, o nada: tras la primera visita con conexión, todo se abre sin ella. Al publicar una versión nueva, conserva las dos anteriores para las pestañas que seguían abiertas. Si aun así a una le falta una parte, ofrece **Actualizar**; lo guardado no se toca.
- `tests/load.test.js` compila la app y falla si lo inicial pasa de su tope comprimido, o si algo pesado vuelve a entrar ahí. Antes de subir el tope, mira si lo nuevo puede ir en `later.jsx`.

### Modo prueba del perfil (solo desarrollo)

Para ver escudos, rachas, XP e insignias sin tener que ganarlos: `npm run dev` y botón **Modo prueba**, abajo a la izquierda en cualquier pestaña. No hace falta cuenta.

- **Presets** de nivel 1, 15, 40 y 75; nivel, avance y XP; las cuatro rachas, con deslizador o número; e insignias, todas, ninguna o las que elijas.
- **Restaurar estado real** (o Escape) lo cierra y descarta lo elegido; recargar, también.
- Solo pinta, en memoria y sobre tu app, que no cambia: no guarda, no sincroniza y no publica nada. El Perfil sigue pidiendo cuenta.
- No existe en `npm run build` ni en la web publicada: vive en `dev/`, fuera de `src/`, y la compilación se detiene si algo de ahí intentara entrar (`tests/profile-lab.test.js`).

Pruebas (runner nativo de Node, sin dependencias; carpeta `tests/`):

```bash
npm test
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

**Gemini sin clave para los visitantes (opcional)**: despliega el proxy siguiendo [`proxy/README.md`](proxy/README.md) y crea la variable del repositorio `DIPAS_PROXY_URL` con su URL. El workflow la pasa a la compilación como `VITE_DIPAS_PROXY_URL` (solo https; no es secreta). Nunca pongas la clave en una variable de GitHub ni en el código.

**Precios de acciones y ETF (opcional)**: cada usuario puede poner su clave gratuita de Twelve Data en *Inversiones*. Si tienes un servidor propio que los dé, pon su dirección https en la variable `PRICES_URL` ([contrato](docs/contratos.md)); la clave del proveedor se queda en ese servidor.

Vite usa `base: './'` (rutas relativas), así que la app funciona con cualquier nombre de repositorio o subruta sin cambiar configuración.

## Estructura del proyecto

```
AtomDip/
├── .github/workflows/deploy.yml   # Build + publicación en GitHub Pages
├── public/
│   ├── manifest.webmanifest       # Manifiesto PWA
│   ├── sw.js                      # Service worker: una caché por versión; vite.config.js escribe en él la lista de archivos al compilar
│   └── icons/                     # Iconos de la app (SVG, 192, 512, maskable, apple-touch)
├── proxy/                         # Proxy opcional de Gemini (Cloudflare Worker): worker.js, rules.js, wrangler.toml, README
├── supabase/schema.sql            # Tabla user_data, perfil público, socios e imágenes, con sus políticas RLS
├── dev/                           # Modo prueba del perfil: solo con npm run dev, nunca se publica
├── csp.js                         # Política de seguridad de contenido que se añade al compilar (csp-hosts.js: servicios de precios)
├── .env.example                   # Variables de Supabase (sin valores)
├── src/
│   ├── App.jsx                    # Layout, pestañas, tema, exportar/importar
│   ├── main.jsx                   # Punto de entrada; precarga el resto en los ratos libres y registra el service worker en producción
│   ├── index.css                  # Paleta (:root claro, .dark oscuro, [data-theme]), estilos base y animaciones
│   ├── awareness/                 # triggers.js: detonantes y pausa de 2 minutos; marks.js: los anotados en gastos e insumos (solo este navegador)
│   ├── audio/                     # context.js: el único AudioContext; focusSoundEngine.js y focusSounds.js: Sonidos de Enfoque; uiSounds.js: sonidos de interfaz
│   ├── sleep/                     # Sueño y alarmas (lógica): sleep.js (datos), dial.js (reloj circular), insight.js (porcentaje, textos, calificación), alarms.js, zone.js, regions.js, ics.js
│   ├── lang/                      # Diccionarios: en.json (la clave es el texto en español)
│   ├── components/
│   │   ├── later.jsx              # Lo que se descarga aparte: carga, precarga, avisos y reintento
│   │   ├── LanguageSettings.jsx, trx.js  # Ajustes › Idioma; textos traducidos con elementos dentro
│   │   ├── CrossfadePanels.jsx    # Crossfade entre pestañas
│   │   ├── SlidingPill.jsx        # Pastilla deslizante de pestañas y controles segmentados
│   │   ├── HoldToDeleteButton.jsx # Botón "mantener para eliminar"
│   │   ├── ExpandingSearch.jsx    # Búsqueda expandible (Historial de Finanzas)
│   │   ├── TodayView.jsx          # Vista "Hoy" (DailyCard y DailyCardBody: modos y sabiduría diaria)
│   │   ├── QuickLinks.jsx         # Accesos fijos a Metas y Notas, y el botón flotante de Notas
│   │   ├── ProfileView.jsx        # Vista "Perfil" (ProfileParts: lo que solo pinta, común con el modo prueba; ProfileFrame, StreakEmblem y BadgeMedal: escudos, fuego de las rachas y medallas en SVG; Showcase: insignias y racha junto al nombre)
│   │   ├── Select.jsx, DatePicker.jsx, FilePicker.jsx, NameField.jsx  # Selector y fecha propios (no uses <select> ni type="date"), elegir archivo y nombre del usuario
│   │   ├── HabitManager.jsx       # Hábitos: selección múltiple
│   │   ├── StatsView.jsx          # Vista "Estadísticas" (Hábitos y Finanzas: nota, racha, frases, cierre mensual)
│   │   ├── QuitList.jsx           # Hábitos a dejar o moderar de un día
│   │   ├── FinanceView.jsx        # Vista "Finanzas" (resumen, periodo, historial)
│   │   ├── GoalsView.jsx          # Hábitos › Metas
│   │   ├── notes/                 # Bloc flotante (NotePad), notas y horario del día (DayPlan), asa, formulario y aviso de programar
│   │   ├── NotesView.jsx          # Hábitos › Notas y diario (Journal.jsx: diario de hoy y formulario de una nota, también en Hoy)
│   │   ├── YearView.jsx           # Estadísticas › Año: resumen, descarga, reabrir, borrar y recuperar
│   │   ├── finance/               # Modales y bloques de Finanzas (50/30/20, pirámide de resiliencia, gastos, ingresos fijos, pagos recurrentes, inversiones, deudas, monedas, etiquetas, historial)
│   │   ├── sleep/                 # Sueño y Alarmas: SleepView, AlarmsPanel, AlarmRing (lo que suena), Bedside (modo mesita), región
│   │   ├── food/                  # Alimentación: FoodToday (el día, también en Hoy), FoodView (objetivo y días pasados), ItemModal (a mano o con foto), BaseModal (datos y objetivo)
│   │   ├── CalendarView.jsx       # Calendario mensual/semanal y detalle del día
│   │   ├── CalendarFinance.jsx    # Ingresos y gastos en el calendario (marcas, líneas y detalle)
│   │   ├── HabitList.jsx          # Lista de hábitos (marcar o gestionar)
│   │   ├── HabitModal.jsx         # Crear/editar hábito (diario, días específicos o un solo día; interruptor Tiempo)
│   │   ├── FolderModal.jsx        # Crear/editar carpeta y sus subtareas (NewFolderButton.jsx: el botón)
│   │   ├── HabitFields.jsx        # Color y frecuencia (comunes a ambos)
│   │   ├── TimeField.jsx          # Hora opcional: campo y etiqueta editable de las tarjetas
│   │   ├── DayTimeline.jsx        # Línea de tiempo de hoy en el Calendario
│   │   ├── Menu.jsx               # Menús de controles secundarios y acciones de fila
│   │   ├── ThemeSettings.jsx      # Ajustes › Temas y Apariencia
│   │   ├── ThemeStudio.jsx        # Creador de temas (se carga al abrirlo)
│   │   ├── FeelSettings.jsx, CustomCursor.jsx  # Ajustes › Sonidos de interfaz y Cursor; el cursor propio
│   │   ├── TimerPicker.jsx        # Selector de horas, minutos y segundos
│   │   ├── HabitTimer.jsx         # Contador junto al hábito y avisos al terminar
│   │   ├── cloud/                 # Ajustes, formulario de cuenta, elección de datos y contraseña nueva
│   │   ├── social/                # Cabecera del perfil, @username, socios y ficha pública
│   │   └── dipas/                 # Dipas: botón flotante, panel de chat, ajustes, tarjetas de propuesta, mensajes
│   └── lib/
│       ├── cloud/                 # Cuenta y sincronización: document.js (qué se sube y huellas), engine.js (reglas), local.js (navegador y copias), remote.js (tabla), auth.js, client.js, config.js, useCloud.js
│       ├── social/                # Perfil público: username.js, card.js (qué se muestra), media.js (GIF y bytes), store.js (IndexedDB), remote.js, own.js, useSocial.js
│       ├── dipas/                 # Dipas: useDipas.js (estado y ajustes), turns.js (cada mensaje; se descarga con el panel), client.js (bucle de herramientas común, con streaming), tools.js (herramientas y check_purchase),
│       │   │                      # schemas.js (validación), prompt.js (prompt del sistema y de búsqueda web), history.js (historial, claves, migración),
│       │   │                      # fixedIncome.js (efecto de crear o cambiar un ingreso fijo), spending.js (clasificar gastos, monto sugerido, gastos fijos), monthly.js (estadísticas y tarjetas de cierre), investing.js (inversiones), debting.js (deudas), goaling.js (metas), operating.js (inversiones, suscripciones y metas), policy.js (qué se hace directo; ../undo.js: Deshacer), engine.js (motor inicial y respaldo a Local), useDipas.js
│       │   │                      # providers/ (adaptadores, stream.js: SSE y fuentes web), media/ (voz y fotos: audio.js, files.js, turns.js, schedule.js), local/ (modo Local: dialog.js + reglas)
│       │   ├── providers/         # config.js (proveedores y modelos), gemini.js, groq.js, anthropic.js, local.js, errors.js
│       │   └── local/             # Modo Local: text.js, dates.js, events.js, schedule.js, purchase.js, format.js, router.js, match.js (búsqueda difusa), delete.js (borrar), income.js (ingresos extra), spend.js (gastos), dropFixed.js (eliminar un gasto fijo), fixed.js (ingresos fijos), loan.js (préstamos), monthly.js (estadísticas), plan.js (planes de mejora), mark.js (pedidos de marcar o corregir un día), invest.js (inversiones), debt.js (deudas), goal.js (metas), folder.js (carpetas), routine.js (rutinas), timer.js y duration.js (temporizadores),
│       │                          # titles.js (títulos), tasks.js (separar tareas), habit.js, rename.js, move.js, edit.js (diálogo), context.js (lo último mencionado), amend.js (corregir la tarjeta pendiente)
│       ├── goals.js               # Metas: reglas, puntos, constancia y unión (useGoals.js: estado; goalLinks.js: avance y avisos de sus hábitos)
│       ├── level.js, badges.js, activities.js, progress.js  # Perfil: curva de XP y tramos, insignias y cálculo desde el historial
│       ├── stage.js               # Qué animación continua o GIF puede moverse ahora
│       ├── profile.js, photo.js   # Lo ganado y la foto: validación, unión y recorte (useProfile.js: estado)
│       ├── reset.js, epoch.js     # Empezar de 0: qué se borra y se conserva; marca de corte
│       ├── selection.js           # Selección múltiple de hábitos
│       ├── notes.js               # Notas y diario: límites, validación y unión (useNotes.js: estado)
│       ├── fx.js                  # Otras monedas: conversión, tipos por confirmar y desglose
│       ├── subs.js                # Pagos recurrentes: tipos, subtotales y próximos cobros
│       ├── debts.js               # Deudas: cuotas, intereses, saldo, comparación con el retorno y unión (useDebts.js: acciones)
│       ├── food.js                # Alimentación: meta estimada, límites, puntuación, solo hoy y unión (useFood.js: acciones; dipas/feeding.js, dipas/media/meal.js y dipas/local/food.js: chat, foto y modo Local)
│       ├── pyramid.js             # Pirámide de resiliencia: qué llena cada piso, objetivos y alto interés
│       ├── wisdom.js, wisdomBank.js  # Sabiduría diaria: elección por contexto (señales en signals.js); banco de frases con su fuente. daily.js: lo guardado, sin el banco
│       ├── investments.js         # Inversiones: retornos, valor, cierre y unión (useInvestments.js: acciones junto con Finanzas)
│       ├── prices.js              # Precios, tipos de cambio automáticos, su caché y su estado (usePrices.js: solo con Inversiones abierta)
│       ├── assets.js, buying.js   # Activo a partir del nombre; precio en la fecha de compra y unidades (useBuying.js: formulario)
│       ├── years.js               # Resumen anual, veredicto y avisos (useYears.js: estado; yearReport.js: HTML descargable)
│       ├── yearArchive.js         # Archivado automático: qué se oculta desde el 6 de enero
│       ├── purge.js               # Borrado manual de un año y sus comprobaciones (yearActions.js: acciones de la interfaz)
│       ├── marks.js, merge.js, digest.js, section.js  # Marcas de años borrados, unión, huellas y lectura de secciones
│       ├── useStore.js            # Estado, persistencia en localStorage, validación y respaldo
│       ├── i18n.js                # Idioma: traducción, plurales, fechas y números (useLang.js: preferencia y carga del diccionario)
│       ├── look.js                # Apariencia (modo, familia y tema): lista, validación, unión y pintado (useLook.js: preferencia)
│       ├── palette.js, ownThemes.js  # Paletas adicionales, contraste y tonos calculados; temas del usuario
│       ├── notepad.js             # Bloc flotante: abierto o no y borradores de este navegador
│       ├── drag.js, schedule.js, usePlan.js  # Arrastrar una nota a una hora; crear la tarea; deshacer
│       ├── shatter.js             # Desintegración al eliminar
│       ├── cursor.js, useUiSound.js, pref.js  # Cursor propio; conexión de los sonidos de interfaz; preferencias de este navegador
│       ├── timeline.js            # Integridad temporal: cómo era cada hábito en un día pasado y textos de día cerrado
│       ├── stats.js               # Estadísticas: periodos, porcentaje, racha, cierres, validación y unión (useStats.js: estado y guardado)
│       ├── periods.js             # Periodos de cierre y tramos, comunes a Hábitos y Finanzas
│       ├── financeStats.js        # Estadísticas de Finanzas: nota, racha y cierres
│       ├── quit.js                # Hábitos a dejar o moderar: registro, límite, puntos y rachas
│       ├── plans.js               # Planes de mejora y sus temas de búsqueda genéricos
│       ├── advice.js              # Frases ligadas a los hábitos o bloques más flojos
│       ├── folders.js             # Carpetas: subtareas, marcado por fecha
│       ├── times.js               # Hora opcional: validación, orden del día, formato y línea de tiempo (useTime.js: preferencia y reloj por minuto)
│       ├── timers.js              # Temporizadores: cálculo por hora de fin (useTimers.js: estado y pestañas; alarm.js: sonido)
│       ├── useFocusSound.js       # Sonidos de Enfoque: un motor para toda la app, preferencia y temporizadores
│       ├── useFinance.js          # Estado y persistencia de Finanzas
│       ├── finance.js             # Cálculos puros: dinero, periodos, presupuesto, filtros, validación
│       ├── budgetSplit.js         # Porcentajes del método (50/30/20 por defecto): validación, reparto en centavos, edición
│       ├── tags.js                # Etiquetas: limpieza, guardado automático y sugerencias
│       ├── financeStorage.js      # Lectura, guardado y migración de Finanzas (conserva la copia anterior)
│       ├── recurrence.js          # Programación automática: ingresos y gastos fijos, fin de mes, sin duplicados
│       ├── calendarFinance.js     # Ingresos y gastos por día para el calendario (solo lectura) y su filtro
│       ├── motion.js              # Shared element (View Transitions), lupa de la barra de pestañas e imán
│       ├── useToday.js            # Fecha de hoy que se actualiza al pasar la medianoche
│       ├── habits.js              # Colores, frecuencia, texto de lista vacía
│       └── dates.js               # Utilidades de fechas
├── tests/                         # Pruebas de Dipas, carpetas, horas y orden, temporizadores, el proxy, Finanzas, la migración, Calendario, estadísticas de Hábitos y Finanzas, hábitos a dejar o moderar, integridad temporal, sincronización y seguridad, Empezar de 0, metas, monedas, notas y archivado (npm test)
├── index.html
├── vite.config.js
├── tailwind.config.js
└── package.json
```

## Notas

- Tras desplegar una nueva versión, la app instalada se actualiza al recargarla con conexión (el HTML se pide a la red primero).
- La primera vez que se abre, la lista de hábitos está vacía. Las versiones anteriores creaban tres hábitos de ejemplo: si los tienes, se conservan hasta que los borres.
