// Herramientas de Dipas (lógica pura, sin React ni red).
//
// - Lectura (se ejecutan al momento): get_schedule, get_finance_snapshot, check_purchase, find_items,
//   get_month_stats, get_improvement_plan, get_investments, get_debts (debting.js), get_food_today (feeding.js).
// - Escritura (SOLO PROPONEN; si se hace al momento o espera Confirmar lo decide policy.js): propose_investment, propose_subscription y
//   propose_goal_change (operating.js), propose_events, propose_habits, rename_habit, propose_move,
//   propose_delete, propose_folders, propose_timer, propose_extra_income, propose_expense,
//   propose_delete_fixed_expense, propose_fixed_income, propose_loan, propose_month_closing,
//   propose_closing_day, propose_investment_return y propose_close_investment (investing.js), propose_debt_payment (debting.js), propose_goal (goaling.js),
//   propose_food y propose_food_profile (feeding.js). Devuelven una "propuesta" que turns.js aplica
//   (lo pequeño, claro y reversible) o muestra en una tarjeta con Confirmar / Cancelar. Ninguna herramienta escribe por sí misma.
//   propose_delete solo puede borrar hábitos y eventos de un día (ids reales del store);
//   rename_habit y propose_move solo cambian el nombre o la fecha/días (id, historial y color siguen);
//   propose_extra_income solo AÑADE un ingreso extra; propose_fixed_income crea un ingreso fijo o cambia
//   su día o monto; propose_loan propone SOLO lo que el usuario eligió (dinero y/o recordatorio);
//   propose_expense AÑADE un gasto puntual y propose_delete_fixed_expense elimina gastos fijos, sin tocar
//   lo ya registrado. No hay ninguna para marcar hábitos, y ninguna cambia un día que ya pasó
//   (lib/timeline.js): editar, mover o eliminar vale desde hoy. Nada puede borrar ingresos fijos ni movimientos, ni cambiar porcentajes.
import { buildOperation, OPERATE_TOOLS, validateGoalChange, validateInvestment, validateSubscription } from './operating.js'
import { addDays, DAY_NAMES, fromKey, toKey, weekdayIndex } from '../dates.js'
import { COLOR_LABELS, DEFAULT_COLOR, fmtOnceLong, freqLabel, isScheduled, uid } from '../habits.js'
import { scheduledOn } from '../timeline.js'
import { isQuit, limitText, quitFields } from '../quit.js'
import { pastGuard } from './local/mark.js'
import { allocate, isDefaultSplit, splitOf, splitText } from '../budgetSplit.js'
import { foreignIn } from '../fx.js'
import { BLOCK_IDS, BLOCKS, blockOf, dateError, formatMoney, periodLabel, periodOf, periodSummary, shiftPeriod } from '../finance.js'
import { expenseRule, incomeRule, nextKey, nextOccurrence, projectedBetween } from '../recurrence.js'
import { cleanText, COLOR_NAMES, MAX_CONCEPT, MAX_DELETE, MAX_FOLDERS, MAX_ITEMS, MAX_NOTE, MAX_QUERY, MAX_TITLE, normName, validateClosingDay, validateDelete, validateDeleteFixed, validateEvents, validateExpense, validateExtraIncome, validateFind, validateFixedIncome, validateFolders, validateHabits, validateLoan, validateMonth, validateMove, validatePurchase, validateRange, validateRename, validateTimer } from './schemas.js'
import { fixedPreview } from './fixedIncome.js'
import { fixedDeletePreview, isDuplicateExpense, matchFixedExpenses, placeExpense } from './spending.js'
import { describeItem, findMatches } from './local/match.js'
import { loanChoice, parseLoan } from './local/loan.js'
import { isInstructionTitle, quotedTexts } from './local/titles.js'
import { nameTokens, words } from './local/match.js'
import { parseReply } from './local/duration.js'
import { parseTimer } from './local/timer.js'
import { digitize, parseExpense } from './local/spend.js'
import { parseDropFixed } from './local/dropFixed.js'
import { parseIncome } from './local/income.js'
import { findAmounts } from './local/purchase.js'
import { wantsRoutine } from './local/routine.js'
import { isFolder, kindOf, MAX_SUBTASK_NAME, MAX_SUBTASKS } from '../folders.js'
import { fmtDuration } from '../timers.js'
import { fmtTime, noteOf, readFormat, sortItems, timeOf } from '../times.js'
import { assumedTime } from './local/schedule.js'
import { cleanTag, MAX_TAG } from '../tags.js'
import { linkError } from '../investments.js'
import { debtError, DEFAULT_BLOCK } from '../debts.js'
import { defaultFood } from '../food.js'
import { buildGoalProposal, goalGuard, validateGoalInput } from './goaling.js'
import { buildFoodProposal, FOOD_TOOLS, foodGuard, foodToday, validateFoodProfile, validateFoods } from './feeding.js'
import { buildPaymentProposal, debtGuard, debtsBrief, debtsReport, validatePayment } from './debting.js'
import { buildCloseProposal, investGuard, investmentsReport, validateClose, validateReturn } from './investing.js'
import { buildClosingDayProposal, buildClosingProposal, financeReport, monthReport, planReport, StatsError } from './monthly.js'
import { langOf, locale, tr, trSaved, trn, quoted } from '../i18n.js'

// ---------- Definiciones para la API (tools) ----------

const dateProp = { type: 'string', description: 'Fecha YYYY-MM-DD (ya resuelta por ti a partir de la fecha de hoy).' }

const TIME_PROP = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: 'Hora de inicio en HH:MM de 24 h ("15:00"), solo si la dijo. Nunca en el título ni en la nota.' }
const TIMER_PROP = { type: 'number', exclusiveMinimum: 0, description: 'Duración en minutos, si la dijo ("15 minutos" = 15): es su temporizador. Nunca en el título ni en la nota.' }

// Las claves son históricas: se explica qué tono pinta cada una.
const COLOR_PROP = { type: 'string', enum: COLOR_NAMES, description: `Color opcional: ${COLOR_NAMES.map((c) => `${c} = ${COLOR_LABELS[c].toLowerCase()}`).join(', ')}.` }

const SCOPE = { type: 'string', enum: ['habits', 'finance'], description: '"finance" para Finanzas (cumplimiento del presupuesto). Omítelo para hábitos.' }

export const TOOL_DEFS = [
  {
    name: 'propose_events',
    description:
      'Propone agendar tareas o actividades de UN SOLO DÍA (citas, entregas, cumpleaños...). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta. ' +
      'Resuelve tú las fechas relativas usando la fecha de hoy del prompt. Si el usuario dijo un día de la semana junto a la fecha ("el lunes 21 de enero"), pon ese día en stated_weekday: el sistema comprobará que coincide. ' +
      `UNA entrada por tarea: "actualizar mi CV y hacer videos" son dos eventos, no uno. NUNCA lo uses para una orden de mover algo ("pásalo para mañana"): eso es propose_move. Máximo ${MAX_ITEMS} eventos.`,
    input_schema: {
      type: 'object',
      properties: {
        events: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_ITEMS,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', maxLength: MAX_TITLE, description: 'Título corto y limpio, sin la frase del usuario: "Dentista", "Actualizar CV". Nada de "hoy tengo que…".' },
              date: dateProp,
              note: { type: 'string', maxLength: MAX_NOTE, description: 'Nota corta opcional (lugar, con quién). Sin hora ni duración.' },
              time: TIME_PROP,
              timer_minutes: TIMER_PROP,
              color: COLOR_PROP,
              stated_weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana que mencionó el usuario: 0 = lunes … 6 = domingo. Omítelo si no lo mencionó.' },
            },
            required: ['title', 'date'],
          },
        },
      },
      required: ['events'],
    },
  },
  {
    name: 'propose_habits',
    description:
      'Propone crear hábitos RECURRENTES por días de la semana (p. ej. a partir de un horario de estudio: un hábito por tema con los días que le tocan). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta. ' +
      'Si ya existe un hábito con el mismo nombre, el sistema lo detecta y propone actualizar sus días u omitirlo. "Tengo tenis los lunes a las 3pm" = name "Tenis", days [0], time "15:00". Con horas distintas según el día, una entrada por hora con sus días. Un rango ("8 a 10"): time es el inicio y el final va en goal ("hasta las 10:00"). ' +
      `Máximo ${MAX_ITEMS} hábitos.`,
    input_schema: {
      type: 'object',
      properties: {
        habits: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_ITEMS,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre corto y limpio, p. ej. "Salir a correr" (no "Crea un hábito para salir a correr por las mañanas"; el momento va en goal).' },
              goal: { type: 'string', maxLength: MAX_NOTE, description: 'Meta o nota corta opcional ("20 páginas"). Sin hora ni duración.' },
              time: TIME_PROP,
              color: COLOR_PROP,
              days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Días: 0 = lunes, 1 = martes, … 6 = domingo.' },
              daily: { type: 'boolean', description: 'true si es todos los días (en lugar de days).' },
              timer_minutes: TIMER_PROP,
              kind: { type: 'string', enum: ['build', 'quit_strict', 'quit_limit'], description: 'Omítelo o "build" para construir. "quit_strict": dejar algo del todo (fumar). "quit_limit": moderarlo con un límite mensual (alcohol). En estos dos no van days ni timer_minutes.' },
              monthly_limit: { type: 'integer', minimum: 0, description: 'Solo quit_limit: veces al mes que dijo el usuario. Si no lo dijo, omítelo (se usa 4, una referencia editable; no es consejo médico ni una cantidad segura).' },
              max_monthly_limit: { type: 'integer', minimum: 1, description: 'Solo quit_limit: tope que no podrá superar su límite, si lo dijo.' },
            },
            required: ['name'],
          },
        },
      },
      required: ['habits'],
    },
  },
  {
    name: 'propose_folders',
    description:
      'Propone crear CARPETAS: un nombre, sus días y dentro subtareas que se marcan (rutina de gym: una carpeta por día con el grupo muscular y sus ejercicios; ingredientes para cocinar algo; un horario de clases: una carpeta por día con los cursos y su hora). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta donde puede desmarcar. ' +
      'Si ya existe una con el mismo nombre y los mismos días, solo se añaden las subtareas que falten o su hora. ' +
      `Máximo ${MAX_FOLDERS} carpetas de ${MAX_SUBTASKS} subtareas.`,
    input_schema: {
      type: 'object',
      properties: {
        folders: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_FOLDERS,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre corto: "Brazo", "Ingredientes para pasta".' },
              days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Días de cada semana: 0 = lunes … 6 = domingo.' },
              daily: { type: 'boolean', description: 'true si es todos los días.' },
              date: { ...dateProp, description: 'YYYY-MM-DD si es para un solo día (en lugar de days).' },
              stated_weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana que dijo para date.' },
              time: { ...TIME_PROP, description: 'Hora HH:MM de toda la carpeta, solo si la dijo. Las de cada subtarea van en items.' },
              items: {
                type: 'array', minItems: 1, maxItems: MAX_SUBTASKS, description: 'Subtareas cortas: { name: "Curl con barra 3×10" }, { name: "Cálculo", time: "08:00" }.',
                items: { type: 'object', properties: { name: { type: 'string', maxLength: MAX_SUBTASK_NAME }, time: TIME_PROP }, required: ['name'] },
              },
              color: COLOR_PROP,
            },
            required: ['name', 'items'],
          },
        },
      },
      required: ['folders'],
    },
  },
  {
    name: 'propose_timer',
    description:
      'Propone poner un TEMPORIZADOR a una actividad. NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta y, si es para hoy, la cuenta atrás empieza al confirmar. Solo si el usuario dio la duración: si no, pregúntale. ' +
      'Usa "id" (de find_items) si ya existe el hábito o evento; si no, "name": se usa el que ya tenga ese nombre ese día o se crea un evento.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto devuelto por find_items.' },
        name: { type: 'string', maxLength: MAX_TITLE, description: 'Actividad: "Leer un libro".' },
        hours: { type: 'number', minimum: 0 },
        minutes: { type: 'number', minimum: 0 },
        seconds: { type: 'number', minimum: 0 },
        date: { ...dateProp, description: 'YYYY-MM-DD; por defecto hoy.' },
      },
    },
  },
  {
    name: 'get_schedule',
    description: 'Lee qué hábitos y eventos tiene el usuario en un rango de fechas (máximo 62 días), con si ya están completados. Úsalo para responder "¿qué tengo el viernes?" o para evitar choques antes de proponer.',
    input_schema: {
      type: 'object',
      properties: { from: dateProp, to: { ...dateProp, description: 'Fecha final YYYY-MM-DD (inclusive). Si se omite, solo "from".' } },
      required: ['from'],
    },
  },
  {
    name: 'get_finance_snapshot',
    description:
      'Lee Finanzas del periodo actual (solo lectura): moneda, disponible actual y proyectado, el método de presupuesto del usuario (budget_method, porcentajes editables) y cada bloque (porcentaje, asignado, gastado, por cargar, libre), próximos abonos de ingresos fijos y gastos fijos aún por cargar, con fechas; también los ingresos y gastos fijos con su id y las etiquetas (tags) que ya usa, con su bloque habitual.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'check_purchase',
    description:
      'Calcula de forma determinista si al usuario le alcanza para una compra y, si no, desde qué fecha podría hacerla (considera próximos abonos y el siguiente periodo). ' +
      'Úsalo SIEMPRE para preguntas de "¿me alcanza?" en lugar de calcular tú. Indica block (needs = Necesidades, wants = Gustos, savings = Ahorro / Inversión) o una tag que el usuario ya use; sin ninguno se mira el disponible general. ' +
      'Monto en unidades normales de la moneda (400, no centavos).',
    input_schema: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0 },
        block: { type: 'string', enum: BLOCKS.map((b) => b.id) },
        tag: { type: 'string', description: 'Etiqueta existente de tags en get_finance_snapshot.' },
        description: { type: 'string', maxLength: 120 },
      },
      required: ['amount'],
    },
  },
  {
    name: 'find_items',
    description:
      'Busca hábitos y eventos de un solo día por nombre (búsqueda aproximada: "correr" encuentra "Salir a correr") y, opcionalmente, por fecha (eventos de ese día y hábitos que caen ese día). ' +
      'Devuelve TODOS los candidatos plausibles con su id, tipo, días o fecha, meta y días completados. Úsalo SIEMPRE antes de propose_delete, rename_habit y propose_move: los ids solo salen de aquí. ' +
      'Si devuelve más de un candidato plausible, pregunta al usuario cuál (o cuáles) antes de proponer nada; no elijas tú.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: MAX_QUERY, description: 'Nombre o parte del nombre, p. ej. "correr" o "dentista".' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD opcional si el usuario la mencionó ("el dentista del lunes 21").' },
      },
    },
  },
  {
    name: 'rename_habit',
    description:
      'Propone cambiar el NOMBRE de un hábito o evento existente, por su id (de find_items; busca también con el nombre cortado o parcial que dijo el usuario). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta "nombre actual → nuevo nombre". ' +
      'Conserva historial, días, color y meta. No crees un hábito nuevo para renombrar.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto devuelto por find_items.' },
        new_name: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre nuevo, corto y limpio. Si el usuario lo puso entre comillas, exactamente ese texto.' },
      },
      required: ['id', 'new_name'],
    },
  },
  {
    name: 'propose_move',
    description:
      'Propone MOVER o reprogramar hábitos o eventos existentes, por su id (de find_items): "pásalo para mañana", "muévelo al viernes", "mejor el sábado". NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta. ' +
      'Evento de un solo día: indica "date". Hábito recurrente: indica "days" (o "daily") con TODOS los días que le tocarán; si el usuario dio una fecha suelta ("para mañana"), pregunta antes si cambia sus días o se agenda solo esa vez. ' +
      `Máximo ${MAX_DELETE} elementos.`,
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_DELETE,
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'id exacto devuelto por find_items.' },
              date: { ...dateProp, description: 'Nueva fecha YYYY-MM-DD (solo eventos de un día).' },
              stated_weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana que mencionó el usuario: 0 = lunes … 6 = domingo. Omítelo si no lo mencionó.' },
              days: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'Nuevos días (solo hábitos recurrentes): 0 = lunes … 6 = domingo.' },
              daily: { type: 'boolean', description: 'true si pasa a ser todos los días.' },
              note: { type: 'string', maxLength: MAX_NOTE, description: 'Nota completa nueva, solo si cambia. Omítela para conservar la actual.' },
              time: { type: 'string', description: 'Hora nueva HH:MM de 24 h, o "" para quitarla. Omítela para conservar la actual.' },
            },
            required: ['id'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'propose_delete',
    description:
      'Propone ELIMINAR hábitos o eventos de un solo día ya existentes, por su id (de find_items). NO borra nada: el usuario verá una tarjeta y decidirá si confirma. ' +
      'Desaparece desde hoy; los días pasados y sus marcas se conservan. Solo hábitos y eventos: un gasto fijo se elimina con propose_delete_fixed_expense. ' +
      `Máximo ${MAX_DELETE} elementos; nunca propongas borrar todo sin que el usuario haya elegido cada elemento.`,
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_DELETE,
          items: { type: 'object', properties: { id: { type: 'string', description: 'id exacto devuelto por find_items.' } }, required: ['id'] },
        },
        date: { ...dateProp, description: 'Fecha que mencionó el usuario, si la dijo (para avisar si un hábito semanal se borra entero).' },
      },
      required: ['items'],
    },
  },
  {
    name: 'propose_extra_income',
    description:
      'Propone registrar un INGRESO ADICIONAL (extra) en Finanzas: una venta, un cachuelo, una propina, una comisión… NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta que muestra el efecto en su disponible. ' +
      'Solo si el usuario dio el monto: si no lo dijo, pregúntale de cuánto fue antes de llamar a esta herramienta. No lo uses para gastos (propose_expense), para el sueldo u otros ingresos fijos (esos se registran solos) ni para dinero prestado (propose_loan). ' +
      'Monto en unidades normales de la moneda (150, no centavos).',
    input_schema: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0 },
        description: { type: 'string', maxLength: MAX_CONCEPT, description: 'Concepto breve, p. ej. "Venta" o "Cachuelo de pintura". Si no hay, "Ingreso extra".' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD del ingreso; por defecto hoy. Nunca futura.' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'propose_expense',
    description:
      'Propone registrar un GASTO PUNTUAL ya hecho ("gasté 20 en cerveza", "tuve un accidente y gasté 300"). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta donde puede cambiar monto, concepto, bloque y etiqueta. Una llamada por gasto. ' +
      'Monto: el que dijo, en unidades normales (300, no centavos). Si no lo dijo pero acaba de confirmar un ingreso extra en este chat, omite amount y usa use_recent_income: el sistema calcula el monto y lo marca como sugerido; si no, pregunta cuánto gastó. Nunca lo inventes ni uses el disponible total. ' +
      'Bloque: ocio, alcohol, antojos y extras van en Gustos; salud, emergencias, vivienda, transporte y comida básica en Necesidades; ahorro e inversión en Ahorro / Inversión. Si es ambiguo, omite block: el usuario lo elige en la tarjeta. No sirve para gastos fijos ni para dinero que el usuario prestó.',
    input_schema: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto que dijo el usuario. Omítelo si no lo dijo.' },
        use_recent_income: { type: 'string', enum: ['all', 'half'], description: 'Solo si no dijo el monto: todo ("lo gasté") o la mitad del ingreso extra que acaba de confirmar.' },
        description: { type: 'string', maxLength: MAX_CONCEPT, description: 'En qué lo gastó, con sus palabras: "Cerveza", "Accidente".' },
        tag: { type: 'string', maxLength: MAX_TAG, description: 'Etiqueta breve y coherente ("Bebidas", "Salud"): mejor una de tags en get_finance_snapshot; si ninguna encaja, una nueva. Omítela si no aporta.' },
        block: { type: 'string', enum: BLOCKS.map((b) => b.id), description: 'needs = Necesidades, wants = Gustos, savings = Ahorro / Inversión.' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD del gasto; por defecto hoy. Nunca futura.' },
      },
      required: ['description'],
    },
  },
  {
    name: 'propose_delete_fixed_expense',
    description:
      'Propone ELIMINAR gastos fijos de Finanzas ("me salí del gym, elimina ese gasto fijo", "cancelé Netflix"). NO borra nada: el usuario confirma en una tarjeta. Los cargos ya registrados se conservan; los próximos dejan de cargarse. ' +
      'Usa los ids de fixed_expenses en get_finance_snapshot (míralo SIEMPRE antes). Si coincide más de uno, pregunta cuál y no elijas tú; si ninguno, dilo y lista los que hay. Nunca todos de golpe.',
    input_schema: {
      type: 'object',
      properties: { ids: { type: 'array', minItems: 1, maxItems: MAX_DELETE, items: { type: 'string' }, description: 'ids exactos de fixed_expenses.' } },
      required: ['ids'],
    },
  },
  {
    name: 'propose_fixed_income',
    description:
      'Propone CREAR un ingreso fijo (sueldo, abono, alquiler cobrado… un monto que llega el mismo día cada mes) o CAMBIAR el día o el monto de uno existente. NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta que muestra día actual → nuevo, el próximo abono y sus efectos. ' +
      'Para cambiar: "id" de fixed_incomes en get_finance_snapshot (míralo SIEMPRE antes; si hay varios posibles, pregunta cuál). Para crear: name, amount y day (pregunta lo que falte). ' +
      'payment_date: si además dijo la fecha de un pago suelto ("el lunes me pagan y desde ahora será los 20"), pásala: si no coincide con el día nuevo, la tarjeta añade un recordatorio de cobro (no suma dinero). No sirve para borrar ni pausar.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto del ingreso fijo que cambia. Omítelo para crear uno.' },
        name: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre del ingreso nuevo, p. ej. "Sueldo".' },
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto en unidades normales de la moneda. Al cambiar, solo si cambia.' },
        day: { type: 'integer', minimum: 1, maximum: 31, description: 'Día del mes en que se paga (31 = último día). Un ingreso fijo tiene un solo día.' },
        start_date: { ...dateProp, description: 'Solo si el usuario dijo desde cuándo ("a partir de febrero"): YYYY-MM-DD, nunca pasada.' },
        payment_date: { ...dateProp, description: 'Fecha YYYY-MM-DD del próximo pago suelto que mencionó, si la dijo. Hoy o futura.' },
        stated_weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana que dijo para payment_date: 0 = lunes … 6 = domingo.' },
        separate: { type: 'boolean', description: 'true solo si quiere OTRO ingreso con el mismo nombre que uno existente.' },
      },
    },
  },
  {
    name: 'propose_loan',
    description:
      'Dinero que LE PRESTARON al usuario y debe devolver. Primero PREGUNTA qué quiere (agregar el dinero a Finanzas, agendar la devolución o registrarla en Deudas; puede combinar el dinero con una de las otras dos) y llama a esta herramienta solo cuando haya elegido, con exactamente eso. NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta. ' +
      'No la uses si el dinero lo prestó él.',
    input_schema: {
      type: 'object',
      properties: {
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto prestado, en unidades normales de la moneda.' },
        add_money: { type: 'boolean', description: 'true si eligió agregar el dinero a Finanzas.' },
        add_reminder: { type: 'boolean', description: 'true si eligió agendar la devolución.' },
        add_debt: { type: 'boolean', description: 'true si eligió registrarla en Deudas. Sustituye al recordatorio: la fecha ya se ve en el Calendario.' },
        due_date: { ...dateProp, description: 'Fecha de devolución YYYY-MM-DD (obligatoria con add_reminder o add_debt).' },
        stated_weekday: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana que dijo para la devolución: 0 = lunes … 6 = domingo.' },
        received_date: { ...dateProp, description: 'Fecha en que lo recibió; por defecto hoy. Nunca futura.' },
        repay_amount: { type: 'number', exclusiveMinimum: 0, description: 'Solo si devuelve un monto distinto (intereses).' },
        lender: { type: 'string', maxLength: 30, description: 'Quién se lo prestó, si lo dijo.' },
      },
      required: ['amount', 'add_money', 'add_reminder'],
    },
  },
  {
    name: 'get_month_stats',
    description:
      'Lee el cumplimiento de hábitos de un mes (solo lectura): porcentaje (la nota), rango, rachas, cada hábito con lo cumplido y lo programado (los más flojos primero), un plan sugerido, qué meses están cerrados y cuál falta cerrar. Úsalo para "¿en qué me fue mal?", "mi nota", "el resumen de noviembre". Las cifras son exactas: no las recalcules.',
    input_schema: { type: 'object', properties: { month: { type: 'string', description: 'YYYY-MM. Omítelo para el periodo en curso.' }, scope: SCOPE } },
  },
  {
    name: 'get_improvement_plan',
    description: 'Lee un plan de mejora ya preparado (solo lectura) para lo más flojo de un mes o para un hábito: situación, principio de cambio de conducta, pasos y, si procede, una nota de apoyo profesional. Úsalo cuando pidan un plan, un consejo para su cierre, retomar un hábito o reducir algo.',
    input_schema: {
      type: 'object',
      properties: {
        scope: SCOPE,
        month: { type: 'string', description: 'YYYY-MM. Omítelo para el último mes terminado.' },
        habit: { type: 'string', maxLength: MAX_TITLE, description: 'Nombre del hábito, si pide uno concreto.' },
      },
    },
  },
  {
    name: 'propose_month_closing',
    description:
      'Propone CERRAR un mes: guardar su resumen con la nota final. NO guarda nada: el usuario confirma en una tarjeta. Solo meses que ya terminaron y una vez por mes. recalculate: true SOLO si el usuario pide expresamente recalcular uno ya cerrado; reemplaza su nota.',
    input_schema: {
      type: 'object',
      properties: {
        scope: SCOPE,
        month: { type: 'string', description: 'YYYY-MM. Omítelo para el último mes terminado sin cerrar.' },
        recalculate: { type: 'boolean' },
      },
    },
  },
  {
    name: 'propose_closing_day',
    description: 'Propone cambiar el día en que termina cada mes de Estadísticas. NO cambia nada: el usuario confirma en una tarjeta. Los meses ya cerrados no se tocan.',
    input_schema: { type: 'object', properties: { day: { type: 'string', description: 'Un número del "1" al "28", o "last" para el último día del mes.' } }, required: ['day'] },
  },
  {
    name: 'get_investments',
    description: 'Lee las inversiones del usuario (solo lectura): costo, lo que le han devuelto, cuánto falta para recuperarla, valor actual si hay precio (con su fecha) y resultado; y las últimas terminadas con su resultado. Úsalo para "¿cómo va mi inversión en oro?" o "¿ya la recuperé?", y SIEMPRE antes de propose_investment_return y propose_close_investment: los ids salen de aquí. No consulta precios nuevos.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_investment_return',
    description: 'Propone registrar dinero que YA devolvió una inversión activa ("mi inversión Oro me generó 20"): dividendos, intereses, venta parcial, ganancias de un proyecto. NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta. Se registra como ingreso extra vinculado a esa inversión, así que no uses además propose_extra_income. Solo con el monto que dijo; si hay varias y no está claro cuál, pregunta.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto de get_investments.' },
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto recibido, en unidades normales de la moneda principal.' },
        description: { type: 'string', maxLength: MAX_CONCEPT, description: 'Concepto breve opcional ("Dividendos").' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD en que lo recibió; por defecto hoy. Nunca futura.' },
      },
      required: ['id', 'amount'],
    },
  },
  {
    name: 'propose_close_investment',
    description: 'Propone TERMINAR una inversión activa ("cierra mi inversión Oro, la vendí por 150"). NO guarda nada: el usuario confirma en una tarjeta con el resultado (pérdida, sin ganancia ni pérdida o ganancia). Lo cobrado al vender entra como ingreso extra. Si no dijo cuánto recibió, pregúntaselo antes (0 si nada).',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto de get_investments.' },
        sale_amount: { type: 'number', minimum: 0, description: 'Lo que recibió al venderla o liquidarla, en unidades de la moneda principal, sin contar lo ya registrado. 0 solo si dijo que no recibió nada.' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD en que terminó; por defecto hoy. Nunca futura.' },
      },
      required: ['id', 'sale_amount'],
    },
  },
  {
    name: 'get_debts',
    description: 'Lee las deudas del usuario (solo lectura): cuánto falta por pagar, cuota estimada, cuotas pagadas, intereses, próxima fecha, cuotas vencidas, si es deuda buena o mala y, en una buena, su avance frente al retorno de la inversión que financia. Úsalo para "¿cuánto debo?" o "¿cuánto me falta pagar de la laptop?", y SIEMPRE antes de propose_debt_payment: los ids salen de aquí.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_debt_payment',
    description: 'Propone registrar un abono que el usuario YA pagó a una deuda activa ("aboné 100 a la laptop", "pagué la cuota del préstamo"). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta que muestra cuotas, saldo y próxima fecha. Se registra como gasto, así que no uses además propose_expense. Con el monto que dijo (amount), o con pay si dijo que pagó la cuota o todo. Si no lo dijo, o hay varias deudas y no está claro cuál, pregunta.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id exacto de get_debts.' },
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Monto abonado, en la moneda de la deuda. Solo si el usuario lo dijo.' },
        pay: { type: 'string', enum: ['installment', 'all'], description: 'Sin amount: installment si pagó lo que faltaba de la cuota, all si pagó todo lo que faltaba.' },
        date: { ...dateProp, description: 'Fecha YYYY-MM-DD en que pagó; por defecto hoy. Nunca futura.' },
      },
      required: ['id'],
    },
  },
  {
    name: 'propose_goal',
    description: 'Propone crear una meta con fecha límite: ahorrar un monto (type "saving") o lograr algo sostenido por hábitos que YA existen (type "habits"). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta con título, tipo, monto o hábitos y fecha límite. La fecha límite no se puede cambiar después, y vencer sin cumplirla resta puntos. Usa solo el monto y la fecha que dijo el usuario; si falta algo, pregunta antes. Los ids de hábitos salen de find_items.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['saving', 'habits'], description: 'saving: ahorrar un monto. habits: un objetivo que depende de sus hábitos.' },
        title: { type: 'string', description: 'Qué quiere lograr, corto y con sus palabras: "Fondo para el viaje", "Terminar el curso de inglés".' },
        deadline: { type: 'string', description: 'Fecha límite YYYY-MM-DD, desde mañana. Solo la que dijo el usuario; si dijo un mes, el último día de ese mes.' },
        amount: { type: 'number', exclusiveMinimum: 0, description: 'Solo en saving: cuánto quiere ahorrar, en su moneda principal, tal como lo dijo.' },
        tag: { type: 'string', description: 'Solo en saving y si lo pidió: contar únicamente lo ahorrado con esta etiqueta.' },
        habit_ids: { type: 'array', items: { type: 'string' }, maxItems: 5, description: 'Solo en habits: de 1 a 5 ids exactos de find_items.' },
      },
      required: ['type', 'title', 'deadline'],
    },
  },
  ...OPERATE_TOOLS,
  ...FOOD_TOOLS,
]

// ---------- Utilidades ----------

const units = (cents) => Math.round(cents) / 100
const longDate = (k) => fmtOnceLong(k)
const weekdayOf = (k) => DAY_NAMES[weekdayIndex(fromKey(k))].toLowerCase()

// ---------- get_schedule ----------

// isDone(habitId, date: Date) -> boolean (el de useStore). Los días pasados, con los hábitos de entonces.
export function getSchedule(habits, isDone, { from, to }, { archive = [], today = '' } = {}) {
  const days = []
  for (let d = fromKey(from), k = from; k <= to; d = addDays(d, 1), k = toKey(d)) {
    const items = scheduledOn(habits, archive, d, today)
      .map((h) => ({ name: h.name, ...(timeOf(h) ? { time: timeOf(h) } : {}), ...(noteOf(h) ? { note: noteOf(h) } : {}), kind: kindOf(h), done: !!isDone(h.id, d), ...(h.timer ? { timer: fmtDuration(h.timer) } : {}), ...(isFolder(h) ? { subtasks: sortItems(h.items).map((i) => ({ name: i.name, ...(i.time ? { time: i.time } : {}), done: !!isDone(i.id, d) })) } : {}) }))
    if (items.length) days.push({ date: k, weekday: weekdayOf(k), items })
  }
  return { from, to, days, empty_days_omitted: true }
}

// Días de un año archivado (yearArchive.js): no se listan, igual que en el Calendario.
function hideArchived(schedule, yearOf) {
  const days = schedule.days.filter((d) => !yearOf?.('habits', d.date))
  return days.length === schedule.days.length ? schedule : { ...schedule, days, archived_note: 'Hay días de un año archivado que no se muestran. El usuario puede reabrirlo en Estadísticas › Año.' }
}

// ---------- get_finance_snapshot ----------

export function financeSnapshot(finance, todayKey) {
  const money = (c) => formatMoney(c, finance.currency)
  const period = periodOf(finance.period, fromKey(todayKey))
  const s = periodSummary(finance, period, todayKey)
  const horizon = toKey(addDays(fromKey(todayKey), 62))
  const upcomingIncomes = finance.fixedIncomes
    .flatMap((r) => projectedBetween(incomeRule(r), nextKey(todayKey), horizon, todayKey).map((o) => ({ name: r.name, date: o.date, amount: units(o.amount), amount_text: money(o.amount) })))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  const pendingFixedExpenses = finance.fixedExpenses
    .flatMap((r) => projectedBetween(expenseRule(r), period.start, period.end, todayKey).map((o) => ({ name: r.name, date: o.date, amount: units(o.amount), amount_text: money(o.amount), block: blockOf(r.block).label })))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  return {
    currency: finance.currency,
    today: todayKey,
    period: { type: finance.period === 'biweekly' ? 'quincenal' : 'mensual', label: periodLabel(period), start: period.start, end: period.end },
    available_now: units(s.available),
    available_now_text: money(s.available),
    projected_available_after_pending_fixed: units(s.projectedAvailable),
    closing_available_end_of_period: units(s.closingAvailable),
    expected_income_period: units(s.total),
    budget_method: splitText(s.split),
    budget_method_custom: !isDefaultSplit(s.split),
    blocks: s.blocks.map((b) => ({ id: b.id, label: b.label, pct: b.pct, assigned: units(b.assigned), spent: units(b.spent), pending_fixed: units(b.pending), free: units(b.free), free_text: money(b.free) })),
    upcoming_fixed_incomes_next_62_days: upcomingIncomes.slice(0, 20),
    pending_fixed_expenses_this_period: pendingFixedExpenses.slice(0, 30),
    fixed_incomes: finance.fixedIncomes.slice(0, 30).map((r) => ({ id: r.id, name: r.name, day: r.day, amount: units(r.amount), amount_text: money(r.amount), active: r.active, next_date: nextOccurrence(incomeRule(r), todayKey)?.date || null })),
    fixed_expenses: finance.fixedExpenses.slice(0, 40).map((r) => ({ id: r.id, name: r.name, day: r.day, amount: units(r.amount), amount_text: money(r.amount), block: blockOf(r.block).label, tag: r.tag, active: r.active, ...(r.sub ? { subscription: r.sub.cycle === 'yearly' ? `anual, mes ${r.sub.month}` : 'mensual' } : {}) })),
    tags: finance.tags.slice(-40).map((t) => ({ name: t.name, block: t.block })),
    has_fixed_incomes: finance.fixedIncomes.some((r) => r.active),
    notes: 'free = asignado − gastado − gastos fijos por cargar. Cada periodo es independiente (lo que sobra no pasa al siguiente). Montos en unidades de la moneda.',
  }
}

// ---------- check_purchase (cálculo determinista) ----------
//
// SUPOSICIONES (se devuelven también en el resultado para que Dipas las explique):
//  1. Presupuesto del bloque: su porcentaje del método (budgetSplit del usuario) sobre el ingreso esperado del periodo. Lo libre
//     de un bloque = asignado − gastado − gastos fijos de ese bloque aún por cargar en el periodo
//     (los fijos pendientes se descuentan ANTES de la compra).
//  2. Dinero en mano: además del presupuesto, el día de la compra el dinero debe existir. Se simula
//     el saldo del periodo día a día: disponible actual + abonos de ingresos fijos por llegar − gastos
//     fijos por cargar. La compra en el día D es posible si, tras restarla, el saldo nunca queda por
//     debajo de 0 desde D hasta el fin del periodo (así no te quedas sin dinero para un fijo posterior).
//  3. Cada periodo es independiente, como en la app: lo que sobra no pasa al siguiente. El siguiente
//     periodo empieza con saldo 0 y recibe sus abonos de ingresos fijos activos en sus fechas; su
//     presupuesto es ese mismo porcentaje de esos ingresos menos sus gastos fijos del bloque.
//  4. No se suponen ingresos extra ni otros gastos variables futuros; los ingresos o gastos fijos
//     pausados no cuentan; los días 29–31 siguen la regla de fin de mes de la app.
//  5. Sin bloque ni etiqueta solo se mira el dinero (disponible), sin límite de presupuesto.
// Candidatos a fecha: hoy, y cada día con un abono de ingreso fijo (solo ahí sube el saldo); en el
// siguiente periodo, su primer día y sus días de abono. Se informa la primera fecha que cumple.

const PURCHASE_ASSUMPTIONS = (method) => [
  `Lo libre de un bloque es su parte del método ${method} sobre el ingreso esperado del periodo, menos lo gastado y menos los gastos fijos que aún se cargarán: los fijos pendientes se descuentan antes de la compra.`,
  'Además del presupuesto, se exige tener el dinero ese día y que, tras la compra, alcance para los gastos fijos que vienen después en el periodo.',
  'Cada periodo es independiente (como en la app): lo que sobra no pasa al siguiente; el siguiente empieza en 0 y recibe sus ingresos fijos en sus fechas.',
  'No se cuentan ingresos extra ni otros gastos futuros que no sean fijos; lo pausado no cuenta.',
]

// Eventos de caja (centavos) de las reglas activas, posteriores a hoy, dentro de [from, to]:
// abonos (+) y gastos fijos (−) de todos los bloques (la caja es común), agrupados por fecha.
function cashEvents(finance, from, to, todayKey) {
  const map = new Map()
  const add = (date, delta, isIncome) => {
    const e = map.get(date) || { date, delta: 0, income: false }
    e.delta += delta
    e.income = e.income || isIncome
    map.set(date, e)
  }
  for (const r of finance.fixedIncomes) for (const o of projectedBetween(incomeRule(r), from, to, todayKey)) add(o.date, o.amount, true)
  for (const r of finance.fixedExpenses) for (const o of projectedBetween(expenseRule(r), from, to, todayKey)) add(o.date, -o.amount, false)
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

// Primera fecha candidata en [start, end] en la que se puede gastar `amount` sin que el saldo quede
// negativo después. startCash = saldo al empezar (antes de los eventos de `start` en adelante).
// Devuelve { date, cash } (cash = saldo mínimo garantizado desde esa fecha) o null; y bestCash.
function firstCashDate(startCash, events, start, amount) {
  const candidates = [start, ...events.filter((e) => e.income && e.date > start).map((e) => e.date)]
  let best = -Infinity
  for (const d of candidates) {
    // saldo al final del día d, y mínimo de ahí en adelante
    let bal = startCash
    for (const e of events) if (e.date <= d) bal += e.delta
    let min = bal
    for (const e of events) if (e.date > d) { bal += e.delta; min = Math.min(min, bal) }
    best = Math.max(best, min)
    if (min >= amount) return { date: d, minCash: min, bestCash: best }
  }
  return { date: null, bestCash: best }
}

export function checkPurchase(finance, todayKey, { amount, block, tag, description }) {
  const money = (c) => formatMoney(c, finance.currency)
  const target = block ? blockOf(block) : null
  const targetLabel = target ? target.label : 'Disponible'
  const period = periodOf(finance.period, fromKey(todayKey))
  const s = periodSummary(finance, period, todayKey)
  const method = splitText(s.split)
  const assumptions = PURCHASE_ASSUMPTIONS(method)
  const hasIncome = finance.fixedIncomes.some((r) => r.active && r.amount > 0)

  // --- Periodo actual ---
  const budgetFree = target ? s.blocks.find((b) => b.id === target.id).free : null
  const budgetOk = !target || budgetFree >= amount
  const events = cashEvents(finance, period.start, period.end, todayKey)
  const cashNow = firstCashDate(s.available, events, todayKey, amount)
  const cashToday = cashNow.date === todayKey
  // Dinero libre hoy sin poner en riesgo los fijos que vienen (mínimo del saldo desde hoy).
  let bal = s.available
  let minFromToday = bal
  for (const e of events) { bal += e.delta; minFromToday = Math.min(minFromToday, bal) }

  const base = {
    amount: units(amount),
    amount_text: money(amount),
    currency: finance.currency,
    target: targetLabel,
    ...(tag ? { tag } : {}),
    ...(description ? { description } : {}),
    budget_method: method,
    ...(target ? { block_pct: s.split[target.id] } : {}),
    today: todayKey,
    current_period: { label: periodLabel(period), start: period.start, end: period.end },
    now: {
      ...(target ? { block_free: units(budgetFree), block_free_text: money(budgetFree), block_assigned: units(s.blocks.find((b) => b.id === target.id).assigned) } : {}),
      available_now: units(s.available),
      cash_free_after_pending_fixed: units(minFromToday),
      cash_free_after_pending_fixed_text: money(minFromToday),
    },
    assumptions: target ? assumptions : [...assumptions.slice(1), `Sin bloque indicado: solo se mira el dinero disponible, sin límite de presupuesto ${method}.`],
  }
  const budgetShort = target ? Math.max(0, amount - budgetFree) : 0
  const cashShort = Math.max(0, amount - Math.max(minFromToday, 0))

  if (budgetOk && cashToday) {
    const leftBlock = target ? budgetFree - amount : null
    return { ...base, verdict: 'alcanza_hoy', can_buy_now: true, shortfall: 0, ...(target ? { block_free_after: units(leftBlock), block_free_after_text: money(leftBlock) } : {}), suggestion: null }
  }

  const shortNow = Math.max(budgetShort, cashShort)
  const shortInfo = { shortfall: units(shortNow), shortfall_text: money(shortNow), shortfall_reason: budgetShort >= cashShort && target ? `presupuesto de ${targetLabel}` : 'dinero disponible' }

  // Más adelante en este mismo periodo (el presupuesto no cambia dentro del periodo; solo llega dinero).
  if (budgetOk && cashNow.date) {
    const payer = events.find((e) => e.date === cashNow.date && e.income)
    return {
      ...base, ...shortInfo, verdict: 'alcanza_mas_adelante_este_periodo', can_buy_now: false,
      suggestion: { date: cashNow.date, date_text: longDate(cashNow.date), reason: payer ? 'ese día llega un abono de ingreso fijo' : 'saldo suficiente ese día' },
    }
  }

  // --- Siguiente periodo ---
  const next = shiftPeriod(period, 1)
  const nextEvents = cashEvents(finance, next.start, next.end, todayKey)
  const nextIncome = finance.fixedIncomes.reduce((acc, r) => acc + projectedBetween(incomeRule(r), next.start, next.end, todayKey).reduce((a, o) => a + o.amount, 0), 0)
  const nextAlloc = allocate(nextIncome, splitOf(finance))
  let nextBudgetFree = null
  if (target) {
    let pendingBlock = 0
    for (const r of finance.fixedExpenses) {
      if (r.block !== target.id) continue
      pendingBlock += projectedBetween(expenseRule(r), next.start, next.end, todayKey).reduce((a, o) => a + o.amount, 0)
    }
    nextBudgetFree = nextAlloc[target.id] - pendingBlock
  }
  const nextBudgetOk = !target || nextBudgetFree >= amount
  const nextCash = firstCashDate(0, nextEvents, next.start, amount)
  const nextInfo = {
    label: periodLabel(next), start: next.start, end: next.end,
    expected_fixed_income: units(nextIncome),
    ...(target ? { block_free: units(nextBudgetFree), block_free_text: money(nextBudgetFree) } : {}),
  }

  if (nextBudgetOk && nextCash.date) {
    const payer = nextEvents.find((e) => e.date === nextCash.date && e.income)
    return {
      ...base, ...shortInfo, verdict: 'alcanza_proximo_periodo', can_buy_now: false, next_period: nextInfo,
      suggestion: { date: nextCash.date, date_text: longDate(nextCash.date), reason: payer ? 'ese día llega un abono de ingreso fijo del siguiente periodo' : 'inicio del siguiente periodo' },
    }
  }

  const nextShort = Math.max(target ? amount - nextBudgetFree : 0, amount - Math.max(nextCash.bestCash, 0))
  return {
    ...base, ...shortInfo, verdict: 'no_alcanza', can_buy_now: false, next_period: { ...nextInfo, shortfall: units(nextShort), shortfall_text: money(nextShort) },
    suggestion: null,
    note: hasIncome ? 'No alcanzaría ni con el próximo periodo.' : 'No hay ingresos fijos activos: no se puede estimar cuándo alcanzaría.',
  }
}

// ---------- Propuestas (escritura con confirmación) ----------

// Al confirmar, un dato ya no vale. Los validadores escriben para el modelo y en español: se quitan sus indicaciones y, en otro idioma, si la
// frase no tiene traducción se dice en general.
function rejected(error) {
  const text = error.replace(/ (?:Si el usuario|Usa los ids|No propongas).*$/, '')
  const shown = trSaved(text)
  return new Error(langOf() !== 'es' && shown === text ? tr('Eso ya no se puede aplicar con tus datos de ahora. Pídemelo de nuevo.') : shown)
}

let seq = 0
const itemKey = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`

// Hora como la escribe la app (la preferencia de 12/24 h es de este navegador).
const showTime = (t) => fmtTime(t, readFormat())

// Aviso de un evento propuesto: ya agendado (mismo nombre, fecha y, si la trae, hora).
const twinEvents = (e, habits) => habits.filter((h) => h.freq.type === 'once' && h.freq.date === e.date && normName(h.name) === normName(e.title))
const isDupEvent = (e, habits) => twinEvents(e, habits).some((h) => !e.time || timeOf(h) === e.time)
export const eventWarning = (e, habits) => {
  const other = twinEvents(e, habits)[0]
  return !other ? '' : isDupEvent(e, habits) ? tr('Ya está agendado ese día.') : timeOf(other) ? tr('Ya tienes otro igual ese día ({time}): este será aparte.', { time: showTime(timeOf(other)) }) : tr('Ya tienes otro igual ese día, sin hora: este será aparte.')
}

// Eventos: marca los que ya existen idénticos (mismo nombre y fecha) para que no se dupliquen.
export function buildEventsProposal(items, habits) {
  return {
    kind: 'events',
    items: items.map((e) => {
      const warning = eventWarning(e, habits)
      return { key: itemKey(), ...e, include: !isDupEvent(e, habits), ...(warning ? { warning } : {}) }
    }),
  }
}

const sameFreq = (a, b) => a.type === b.type && (a.type === 'once' ? a.date === b.date : a.type !== 'weekly' || a.days.join() === b.days.join())

// Cuándo es un hábito guardado: «Lun · 15:00».
const slotText = (h) => [freqLabel(h.freq), timeOf(h) && showTime(timeOf(h))].filter(Boolean).join(' · ')
const allDays = (f) => (f.type === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : f.days)

// Hábitos: une repetidos dentro del mismo lote (días combinados; con horas distintas son hábitos aparte) y
// detecta los que ya existen con el mismo nombre (sin contar eventos de un día): si algo cambia se propone
// actualizarlos; si son iguales se omite (desmarcado). Otra hora en otros días es uno nuevo, no un cambio.
export function buildHabitsProposal(items, habits) {
  const merged = []
  for (const h of items) {
    const prev = merged.find((m) => normName(m.name) === normName(h.name) && (!m.time || !h.time || m.time === h.time))
    if (!prev) { merged.push({ ...h }); continue }
    if (prev.freq.type === 'daily' || h.freq.type === 'daily') prev.freq = { type: 'daily' }
    else {
      const days = [...new Set([...prev.freq.days, ...h.freq.days])].sort((a, b) => a - b)
      prev.freq = days.length === 7 ? { type: 'daily' } : { type: 'weekly', days }
    }
    for (const k of ['goal', 'time', 'timer']) if (!prev[k] && h[k]) prev[k] = h[k]
  }
  const used = new Set()
  return {
    kind: 'habits',
    items: merged.map((h) => {
      const twins = habits.filter((x) => x.freq.type !== 'once' && !isFolder(x) && normName(x.name) === normName(h.name) && !used.has(x.id))
      const apart = (x) => !isQuit(x) && !isQuit(h) && h.time && timeOf(x) && timeOf(x) !== h.time && !allDays(x.freq).some((d) => allDays(h.freq).includes(d))
      const ex = twins.find((x) => h.time && timeOf(x) === h.time) || twins.find((x) => !apart(x))
      if (ex) used.add(ex.id)
      if (ex && (isQuit(ex) || isQuit(h))) return { key: itemKey(), ...h, include: false, action: 'skip', existing: { id: ex.id, name: ex.name, freq: isQuit(ex) ? limitText(ex) : freqLabel(ex.freq) }, warning: tr('Ya existe «{name}»: se omitirá. Su tipo y su límite se cambian en Hábitos.', { name: ex.name }) }
      if (!ex) return { key: itemKey(), ...h, include: true, action: 'create', ...(twins.length ? { warning: tr('Ya tienes «{name}» ({when}); este será aparte.', { name: twins[0].name, when: slotText(twins[0]) }) } : {}) }
      const sameTimer = !h.timer || h.timer === ex.timer
      const sameTime = !h.time || h.time === timeOf(ex)
      const same = sameFreq(ex.freq, h.freq) && sameTimer && sameTime
      const changes = [!sameFreq(ex.freq, h.freq) && tr('sus días'), !sameTime && tr('su hora'), !sameTimer && (ex.timer ? tr('su temporizador (ahora: {timer})', { timer: fmtDuration(ex.timer) }) : tr('su temporizador'))].filter(Boolean)
      return {
        key: itemKey(), ...h, include: !same, action: same ? 'skip' : 'update',
        existing: { id: ex.id, name: ex.name, freq: slotText(ex) },
        warning: same ? tr('Ya existe «{name}» con los mismos días: se omitirá.', { name: ex.name }) : trn(changes.length, 'Ya existe «{name}» ({when}): se actualizará {what}.', 'Ya existe «{name}» ({when}): se actualizarán {what}.', { name: ex.name, when: slotText(ex), what: changes.join(tr(' y ')) }),
      }
    }),
  }
}

const asIs = () => true // al confirmar, los nombres quedan como los muestra la tarjeta
const timing = (x) => ({ ...(x.time ? { time: x.time } : {}), ...(x.timer ? { timer: x.timer } : {}) })
const timingInput = (i) => ({ ...(i.time ? { time: i.time } : {}), ...(i.timer ? { timer_minutes: i.timer / 60 } : {}) })

// Convierte una propuesta confirmada (con los elementos que el usuario dejó marcados) en las
// operaciones para el store, validándolas otra vez. Devuelve { ops, summary } o lanza Error.
export function proposalOps(proposal, habits, todayKey) {
  const chosen = proposal.items.filter((i) => i.include)
  if (proposal.kind === 'events') {
    const v = validateEvents({ events: chosen.map((i) => ({ title: i.title, date: i.date, note: i.note, color: i.color, ...timingInput(i) })) }, todayKey, { keep: asIs })
    if (!v.ok) throw rejected(v.error)
    const ops = v.value.map((e) => ({ name: e.title, goal: e.note, color: e.color, freq: { type: 'once', date: e.date }, ...timing(e) }))
    return { ops, summary: { scheduled: v.value.map((e) => ({ title: e.title, date: e.date, ...(e.time ? { time: e.time } : {}) })), skipped: proposal.items.filter((i) => !i.include).map((i) => i.title) } }
  }
  const v = validateHabits({ habits: chosen.map((i) => ({ name: i.name, goal: i.goal, color: i.color, ...(i.habitKind ? { kind: i.habitKind, monthly_limit: i.monthlyLimit, max_monthly_limit: i.maxMonthlyLimit } : i.freq.type === 'daily' ? { daily: true } : { days: i.freq.days }), ...timingInput(i) })) }, { keep: asIs })
  if (!v.ok) throw rejected(v.error)
  const ops = []
  const created = []
  const updated = []
  const when = (h) => [freqLabel(h.freq), h.time].filter(Boolean).join(' · ')
  v.value.forEach((h, idx) => {
    const item = chosen[idx]
    const ex = item.existing && habits.find((x) => x.id === item.existing.id)
    if (ex && (isQuit(ex) || isQuit(h))) throw new Error(tr('Ya existe «{name}»: su tipo y su límite se cambian en Hábitos.', { name: ex.name }))
    if (ex) {
      ops.push({ id: ex.id, freq: h.freq, ...(h.goal ? { goal: h.goal } : {}), ...timing(h) })
      updated.push({ name: ex.name, days: when(h) })
    } else {
      ops.push({ name: h.name, goal: h.goal, color: h.color, freq: h.freq, ...timing(h), ...quitFields(h) })
      created.push({ name: h.name, days: isQuit(h) ? limitText(h) : when(h) })
    }
  })
  return { ops, summary: { created, updated, skipped: proposal.items.filter((i) => !i.include).map((i) => i.name) } }
}

// ---------- Carpetas ----------

// Existente con el mismo nombre y los mismos días: solo se añaden las subtareas que falten y las horas nuevas.
const twinFolder = (f, habits) => habits.find((h) => isFolder(h) && normName(h.name) === normName(f.name) && sameFreq(h.freq, f.freq))
function folderDiff(folder, f) {
  const own = (n) => folder.items.find((i) => normName(i.name) === normName(n.name))
  return {
    fresh: f.items.filter((n) => !own(n)),
    retimed: f.items.filter((n) => own(n) && n.time && own(n).time !== n.time),
    time: f.time && f.time !== timeOf(folder) ? f.time : '',
  }
}

export function buildFoldersProposal(list, habits) {
  return {
    kind: 'folders',
    items: list.map((f) => {
      const ex = twinFolder(f, habits)
      const d = ex && folderDiff(ex, f)
      const news = ex ? [...d.fresh, ...d.retimed] : f.items
      const action = !ex ? 'create' : news.length || d.time ? 'update' : 'skip'
      const other = !ex && habits.find((h) => isFolder(h) && normName(h.name) === normName(f.name))
      const warning = action === 'skip' ? tr('Ya la tienes con esas subtareas: se omitirá.')
        : ex ? tr('Ya existe: {what}.', { what: [d.fresh.length && trn(d.fresh.length, 'solo se añade la subtarea que falta', 'solo se añaden las que faltan'), d.retimed.length && tr('se actualiza la hora de las que ya estaban'), d.time && tr('cambia su hora')].filter(Boolean).join(tr(' y ')) })
        : other ? tr('Ya tienes otra carpeta «{name}» ({freq}); esta será aparte.', { name: other.name, freq: freqLabel(other.freq) }) : ''
      return {
        key: itemKey(), name: ex?.name || f.name, color: ex?.color || f.color, freq: f.freq, ...(f.time ? { time: f.time } : {}), include: action !== 'skip', action,
        subs: sortItems(news.length ? news : f.items).map((x) => ({ key: itemKey(), name: x.name, ...(x.time ? { time: x.time } : {}), ...(x.assumed ? { assumed: true } : {}), ...(x.doubt ? { doubt: true } : {}), include: true })), ...(warning ? { warning } : {}),
      }
    }),
  }
}

export function folderOps(proposal, habits, todayKey) {
  const chosen = proposal.items.filter((i) => i.include)
  const empty = chosen.find((i) => !i.subs.some((s) => s.include))
  if (empty) throw new Error(tr('«{name}» no tiene subtareas marcadas: marca alguna o desmarca la carpeta.', { name: empty.name }))
  const v = validateFolders({
    folders: chosen.map((i) => ({ name: i.name, color: i.color, ...(i.time ? { time: i.time } : {}), items: i.subs.filter((s) => s.include).map((s) => ({ name: s.name, time: s.time || '' })), ...(i.freq.type === 'once' ? { date: i.freq.date } : i.freq.type === 'daily' ? { daily: true } : { days: i.freq.days }) })),
  }, todayKey)
  if (!v.ok) throw rejected(v.error)
  const ops = []
  const summary = { carpetas_creadas: [], carpetas_ampliadas: [], omitidas: proposal.items.filter((i) => !i.include).map((i) => i.name) }
  for (const f of v.value) {
    const ex = twinFolder(f, habits)
    if (!ex) {
      ops.push({ name: f.name, goal: '', color: f.color, freq: f.freq, ...(f.time ? { time: f.time } : {}), items: f.items })
      summary.carpetas_creadas.push({ nombre: f.name, cuando: [whenOf(f.freq), f.time].filter(Boolean).join(' · '), subtareas: f.items.length })
      continue
    }
    const { fresh, retimed, time } = folderDiff(ex, f)
    if (ex.items.length + fresh.length > MAX_SUBTASKS) throw new Error(tr('«{name}» pasaría de {max} subtareas.', { name: ex.name, max: MAX_SUBTASKS }))
    if (!fresh.length && !retimed.length && !time) { summary.omitidas.push(ex.name); continue }
    const hour = (i) => retimed.find((n) => normName(n.name) === normName(i.name))?.time
    ops.push({ id: ex.id, ...(time ? { time } : {}), items: [...ex.items.map((i) => (hour(i) ? { ...i, time: hour(i) } : i)), ...fresh] })
    summary.carpetas_ampliadas.push({ nombre: ex.name, subtareas_nuevas: fresh.length, ...(retimed.length ? { horas_cambiadas: retimed.length } : {}) })
  }
  if (!ops.length) throw new Error(tr('no hay nada nuevo que guardar.'))
  return { ops, summary }
}

// ---------- Temporizador ----------

// «Leer un libro» usa el hábito de ese día llamado igual o, si solo hay uno, el que se nombra con parte
// de esas palabras («Leer»).
function timerTarget(name, habits, dateKey) {
  const pool = habits.filter((h) => !isFolder(h) && isScheduled(h, fromKey(dateKey)))
  const exact = pool.find((h) => normName(h.name) === normName(name))
  if (exact) return exact
  const said = words(name)
  const part = pool.filter((h) => { const t = nameTokens(h.name); return t.length > 0 && t.every((w) => said.includes(w)) })
  return part.length === 1 ? part[0] : null
}

export function buildTimerProposal(v, habits, todayKey) {
  const habit = v.habit || timerTarget(v.name, habits, v.date)
  const freq = habit ? habit.freq : { type: 'once', date: v.date }
  const today = v.date === todayKey && (!habit || isScheduled(habit, fromKey(todayKey)))
  return {
    kind: 'timer',
    items: [{
      key: itemKey(), id: habit?.id || '', name: habit?.name || v.name, color: habit?.color || DEFAULT_COLOR, freq, seconds: v.seconds, prev: habit?.timer || 0, include: true, now: today, start: today,
      ...(habit && !today && v.date === todayKey ? { warning: tr('Hoy no te toca: el temporizador queda listo para sus días.') } : {}),
    }],
  }
}

// -> { ops, start: { id, seconds } | null, summary }
export function timerOps(proposal, habits, todayKey) {
  const item = proposal.items.find((i) => i.include)
  if (!item) return { ops: [], start: null, summary: null }
  const habit = item.id ? habits.find((h) => h.id === item.id) : null
  if (item.id && !habit) throw new Error(tr('«{name}» ya no existe.', { name: item.name }))
  const v = validateTimer({ ...(habit ? { id: habit.id } : { name: item.name, date: item.freq.date }), seconds: item.seconds }, habits, todayKey)
  if (!v.ok) throw rejected(v.error)
  const id = habit?.id || uid()
  const op = habit ? { id, timer: item.seconds } : { newId: id, name: v.value.name, goal: '', color: item.color, freq: item.freq, timer: item.seconds }
  const start = item.start && isScheduled(habit || { freq: item.freq }, fromKey(todayKey)) ? { id, seconds: item.seconds } : null
  return { ops: [op], start, summary: { temporizador: { actividad: habit?.name || v.value.name, duracion: fmtDuration(item.seconds), en_marcha: !!start } } }
}

// Salvaguardas frente a los modelos: presentar la rutina antes de proponerla, y preguntar por el
// temporizador (y su duración) en lugar de suponerlos.
export function flowGuard(name, input, { turnText = '', userText = '', today }) {
  if (['propose_folders', 'propose_habits', 'propose_events'].includes(name) && wantsRoutine(turnText)) return 'Pidió una rutina: primero preséntala en texto y pregunta si quiere agregarla como carpetas. No propongas nada hasta que diga que sí.'
  if (name !== 'propose_timer' && name !== 'propose_events') return ''
  const t = parseTimer(turnText, fromKey(today))
  if (t && !t.seconds && !t.line) return t.explicit ? (name === 'propose_timer' ? 'Falta la duración: pregúntale cuánto tiempo.' : '') : 'No dijo cuánto tiempo: pregúntale primero si quiere un temporizador para esa actividad y, si dice que sí, la duración.'
  if (name === 'propose_timer' && !userText.split('\n').slice(-6).some((l) => /\d/.test(l) || parseReply(l))) return 'El usuario no dijo la duración: pregúntasela, no la supongas.'
  return ''
}

// ---------- Renombrar / mover ----------

export function buildRenameProposal({ habit, newName }, habits) {
  const dup = habits.some((h) => h.id !== habit.id && normName(h.name) === normName(newName) && (h.freq.type === 'once') === (habit.freq.type === 'once'))
  return {
    kind: 'rename',
    items: [{ key: itemKey(), id: habit.id, name: habit.name, newName, freq: habit.freq, color: habit.color, include: true, ...(isFolder(habit) ? { folder: true } : {}), ...(dup ? { warning: tr('Ya tienes otro con ese nombre.') } : {}) }],
  }
}

// list: [{ habit, freq, goal, time }] ya validada.
export function buildMoveProposal(list) {
  return {
    kind: 'move',
    items: list.map(({ habit, freq, goal, time }) => ({ key: itemKey(), id: habit.id, name: habit.name, color: habit.color, freq: habit.freq, newFreq: freq, goal: noteOf(habit), newGoal: goal, time: timeOf(habit), newTime: time, include: true })),
  }
}

export const whenOf = (freq) => (freq.type === 'once' ? fmtOnceLong(freq.date) : freqLabel(freq))

// Al confirmar: revalidan contra los datos actuales. saveHabits({ id, name }) o ({ id, freq, goal, time })
// solo cambia esos campos: el id, el historial, el color y lo demás se conservan.
export function renameOps(proposal, habits, todayKey) {
  const item = proposal.items.find((i) => i.include)
  if (!item) return { ops: [], summary: null }
  const v = validateRename({ id: item.id, new_name: item.newName }, habits, todayKey)
  if (!v.ok) throw habits.some((h) => h.id === item.id) ? rejected(v.error) : new Error(tr('«{name}» ya no existe.', { name: item.name }))
  return { ops: [{ id: v.value.habit.id, name: v.value.newName }], summary: { renombrado: { antes: v.value.habit.name, ahora: v.value.newName } } }
}

export function moveOps(proposal, habits, todayKey) {
  const chosen = proposal.items.filter((i) => i.include)
  if (!chosen.length) return { ops: [], summary: null }
  const gone = chosen.find((i) => !habits.some((h) => h.id === i.id))
  if (gone) throw new Error(chosen.length > 1 ? tr('«{name}» ya no existe: desmárcalo para seguir.', { name: gone.name }) : tr('«{name}» ya no existe.', { name: gone.name }))
  const v = validateMove({
    items: chosen.map((i) => ({
      id: i.id,
      ...(i.newFreq.type === 'once' ? { date: i.newFreq.date } : i.newFreq.type === 'daily' ? { daily: true } : { days: i.newFreq.days }),
      ...(i.newGoal !== i.goal ? { note: i.newGoal } : {}),
      ...(typeof i.newTime === 'string' ? { time: i.newTime } : {}), // las tarjetas antiguas la llevan en la nota
    })),
  }, habits, todayKey)
  if (!v.ok) throw rejected(v.error)
  return {
    ops: v.value.map(({ habit, freq, goal, time }) => ({ id: habit.id, freq, goal, time })),
    summary: { movido: v.value.map(({ habit, freq, goal, time }) => ({ nombre: habit.name, antes: whenOf(habit.freq), ahora: [whenOf(freq), time !== timeOf(habit) && (time ? showTime(time) : tr('sin hora')), goal !== noteOf(habit) && goal].filter(Boolean).join(' · ') })) },
  }
}

// Defensa en código (también frente a los modelos): un título que en realidad es una orden («Pásalo
// para mejor», «Crea un hábito para…») se rechaza. Excepciones: el usuario lo escribió entre comillas,
// o es el nombre de un hábito que ya existe (p. ej. para actualizar sus días).
export function instructionTitleError(titles, { userText = '', habits = [] } = {}) {
  const literal = quotedTexts(userText).map(normName)
  for (const t of titles) {
    const why = isInstructionTitle(t)
    if (!why || literal.includes(normName(t)) || habits.some((h) => normName(h.name) === normName(t))) continue
    return why === 'reschedule'
      ? `«${t}» es una orden de mover algo, no un título: no crees nada. Busca con find_items el último hábito o evento mencionado y usa propose_move; si no está claro cuál es, pregunta al usuario.`
      : `«${t}» copia la instrucción del usuario. Usa un título corto y limpio con lo que hay que hacer, p. ej. «Salir a correr» o «Actualizar CV», una entrada por tarea.`
  }
  return ''
}

// ---------- Borrar hábitos / eventos ----------

// Días completados de un hábito (su historial, que se conserva al eliminarlo).
export function countDone(completions, id) {
  let n = 0
  for (const list of Object.values(completions || {})) if (Array.isArray(list) && list.includes(id)) n++
  return n
}

export const historyWarning = (n) => (n > 0 ? trn(n, 'Se elimina desde hoy: el día que cumpliste se conserva en el Calendario y en tu nota.', 'Se elimina desde hoy: los {n} días que cumpliste se conservan en el Calendario y en tu nota.') : '')

export function findItems(habits, completions, { query, date }) {
  const r = findMatches(habits, query, { date })
  const candidates = r.candidates.map((h) => describeItem(h, countDone(completions, h.id)))
  return {
    query, ...(date ? { date } : {}),
    count: candidates.length,
    candidates,
    ...(r.dateMiss ? { note_date: 'Ese día no hay coincidencias; estos son de otros días.' } : {}),
    ...(!candidates.length && r.closest ? { closest: describeItem(r.closest, countDone(completions, r.closest.id)) } : {}),
    instructions: candidates.length > 1
      ? 'Hay varios candidatos: pregunta al usuario cuál (o cuáles) antes de proponer nada.'
      : candidates.length === 1 ? 'Un candidato: puedes proponer el cambio que pidió (propose_delete, rename_habit o propose_move).' : 'Sin coincidencias: dilo en una línea (sugiere "closest" si existe).',
  }
}

// list: hábitos (ya validados). date: fecha que mencionó el usuario (avisa si un hábito se borra entero).
export function buildDeleteProposal(list, completions, date = '') {
  return {
    kind: 'delete',
    items: list.map((h) => {
      const doneCount = countDone(completions, h.id)
      const notes = []
      if (date && h.freq.type !== 'once') notes.push(tr('Se repite: se elimina entero (todos sus días), no solo el {date}.', { date: fromKey(date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) }))
      const hist = historyWarning(doneCount)
      if (hist) notes.push(hist)
      return {
        key: itemKey(), id: h.id, name: h.name, color: h.color, goal: h.goal || '', freq: h.freq, doneCount, include: true, ...(isFolder(h) ? { folder: true } : {}),
        ...(notes.length ? { warning: notes.join(' ') } : {}),
      }
    }),
  }
}

// Al confirmar: revalida que cada elemento marcado siga existiendo. Devuelve { ids, summary }.
export function deleteOps(proposal, habits) {
  const chosen = proposal.items.filter((i) => i.include)
  const ids = []
  const deleted = []
  const missing = []
  for (const i of chosen) {
    const h = habits.find((x) => x.id === i.id)
    if (h) { ids.push(h.id); deleted.push({ name: h.name, type: kindOf(h) }) } else missing.push(i.name)
  }
  return { ids, summary: { deleted, missing, skipped: proposal.items.filter((i) => !i.include).map((i) => i.name) } }
}

// ---------- Ingreso adicional ----------

export const isDuplicateExtra = (finance, { amount, date, description }) =>
  (finance?.extras || []).some((x) => x.date === date && x.amount === amount && normName(x.description) === normName(description))

export function buildIncomeProposal(value, finance) {
  const dup = isDuplicateExtra(finance, value)
  return {
    kind: 'income',
    items: [{ key: itemKey(), amount: value.amount, description: value.description, date: value.date, currency: finance?.currency, include: true, ...(value.inv ? { investmentId: value.inv.id, investment: value.inv.name } : {}), ...(dup ? { warning: tr('Ya registraste uno igual ese día (mismo monto y concepto).') } : {}) }],
  }
}

// Efecto previsto (centavos), con el MISMO periodSummary que usa Finanzas, sobre el periodo de la
// fecha del ingreso: disponible y base del presupuesto antes y después, y aviso de duplicado.
export function incomePreview(finance, todayKey, { amount, date, description }) {
  const period = periodOf(finance.period, fromKey(date))
  const before = periodSummary(finance, period, todayKey)
  const sim = { ...finance, extras: [...finance.extras, { id: '__preview__', amount, date, description, createdAt: 0 }] }
  const after = periodSummary(sim, period, todayKey)
  return {
    currency: finance.currency,
    budget_method: splitText(after.split),
    period_label: periodLabel(period),
    current_period: todayKey >= period.start && todayKey <= period.end,
    available_before: before.available,
    available_after: after.available,
    base_before: before.total,
    base_after: after.total,
    blocks: after.blocks.map((b, i) => ({ id: b.id, label: b.label, delta: b.assigned - before.blocks[i].assigned, free_after: b.free })),
    duplicate: isDuplicateExtra(finance, { amount, date, description }),
  }
}

// Al confirmar: revalida (monto, concepto, fecha). Devuelve { extra, summary } o lanza Error.
// investments: para comprobar que la inversión vinculada sigue activa.
export function incomeOps(proposal, finance, todayKey, investments = { items: [] }) {
  const item = proposal.items.find((i) => i.include)
  if (!item) return { extra: null, summary: null }
  const v = validateExtraIncome({ amount: item.amount / 100, description: item.description, date: item.date }, todayKey)
  if (!v.ok) throw rejected(v.error)
  if (dateError(finance, v.value.date)) throw new Error(dateError(finance, v.value.date))
  const extra = { amount: v.value.amount, date: v.value.date, description: v.value.description, ...(item.investmentId ? { investmentId: item.investmentId } : {}) }
  const link = linkError(null, extra, investments, todayKey)
  if (link) throw new Error(link)
  return { extra, summary: { registrado: { amount: units(extra.amount), amount_text: formatMoney(extra.amount, finance.currency), description: extra.description, date: extra.date, ...(item.investmentId ? { inversion: item.investment } : {}) } } }
}

// ---------- Gasto puntual ----------

// v: de validateExpense. suggested: el monto no lo dijo el usuario, sale de `income` (ver recentIncome).
export function buildExpenseProposal(v, finance, { text = '', suggested = null } = {}) {
  const { block, tag, note } = placeExpense({ description: v.description, text, tag: v.tag, block: v.block }, finance.tags)
  return {
    kind: 'expense',
    items: [{
      key: itemKey(), amount: v.amount, description: v.description, date: v.date, currency: finance.currency, block, tag, include: true,
      ...(suggested ? { suggested: suggested.amount === suggested.total && v.amount === suggested.total ? tr('Monto sugerido: es tu ingreso «{name}» de {amount}.', { name: suggested.description, amount: formatMoney(suggested.total, finance.currency) }) : tr('Monto sugerido: sale de tu ingreso «{name}» de {amount}.', { name: suggested.description, amount: formatMoney(suggested.total, finance.currency) }) } : {}),
      ...(note ? { warning: note } : {}),
    }],
  }
}

// Al confirmar: revalida monto, fecha y bloque. -> { expense, summary } o Error.
export function expenseOps(proposal, finance, todayKey) {
  const item = proposal.items.find((i) => i.include)
  if (!item) return { expense: null, summary: null }
  const v = validateExpense({ amount: item.amount / 100, description: item.description, date: item.date }, todayKey)
  if (!v.ok) throw rejected(v.error)
  if (!BLOCK_IDS.includes(item.block)) throw new Error(tr('Elige un bloque para el gasto.'))
  if (dateError(finance, v.value.date)) throw new Error(dateError(finance, v.value.date))
  const tag = cleanTag(item.tag)
  const { amount, date, description } = v.value
  return {
    expense: { amount, date, description, block: item.block, tag },
    summary: { gasto: { amount: units(amount), amount_text: formatMoney(amount, finance.currency), description, date, block: blockOf(item.block).label, tag }, duplicado: isDuplicateExpense(finance, v.value) },
  }
}

// ---------- Eliminar gastos fijos ----------

export function buildDeleteFixedProposal(rules, finance) {
  return {
    kind: 'delete_fixed',
    items: rules.map((r) => ({ key: itemKey(), id: r.id, name: r.name, amount: r.amount, day: r.day, active: r.active, place: [blockOf(r.block).label, r.tag].filter(Boolean).join(' · '), currency: finance.currency, include: true })),
  }
}

// Al confirmar: solo se borra lo que sigue existiendo TAL COMO lo mostró la tarjeta.
export function deleteFixedOps(proposal, finance, todayKey) {
  const ids = []
  const out = { fijos_eliminados: [], ya_no_existian: [], cambiaron: [] }
  for (const i of proposal.items.filter((x) => x.include)) {
    const now = fixedDeletePreview(finance, todayKey, i)
    if (now.missing) out.ya_no_existian.push(i.name)
    else if (now.changed) out.cambiaron.push(now.changed)
    else { ids.push(i.id); out.fijos_eliminados.push(i.name) }
  }
  return { ids, summary: out }
}

// Salvaguarda en código frente a los modelos: el monto sale del usuario (o de su último ingreso, que se
// calcula aquí), un gasto no es un ingreso y nunca se elige por él entre varios gastos fijos.
export function spendGuard(name, input, { turnText = '', userText = '', today, finance }) {
  const day = fromKey(today)
  if (name === 'propose_extra_income') return parseExpense(turnText, day)?.items && !parseIncome(turnText, day) ? 'El usuario cuenta un gasto, no un ingreso: usa propose_expense.' : ''
  const drop = parseDropFixed(turnText, day)
  if (name === 'propose_delete_fixed_expense') {
    if (drop?.mass) return 'No se borran todos los gastos fijos de golpe: lístalos y pregunta cuáles exactamente.'
    const hits = drop ? matchFixedExpenses(turnText, finance.fixedExpenses, drop.explicit) : []
    const ids = Array.isArray(input?.ids) ? input.ids : []
    if (hits.length > 1 && ids.length < hits.length) return `Coinciden varios gastos fijos (${hits.map((r) => `${r.name}, día ${r.day}`).join('; ')}): pregunta cuál, no elijas tú.`
    return ''
  }
  if (name !== 'propose_expense') return ''
  if (drop?.explicit) return 'El usuario quiere eliminar un gasto fijo, no registrar un gasto: usa propose_delete_fixed_expense.'
  const told = parseExpense(turnText, day)
  if (told?.line) return told.line
  if (!told && parseIncome(turnText, day)?.confidence === 'high') return 'El usuario cuenta un ingreso, no un gasto: usa propose_extra_income.'
  if (input?.amount == null) return ''
  // Montos dichos en los últimos mensajes. Si hay varios sin separar, se acepta cualquiera de ellos.
  const said = findAmounts(digitize(userText).split('\n').slice(-6).join(' ; '), null).map((a) => a.cents)
  const cents = Math.round(Number(input.amount) * 100)
  if (said.includes(cents)) return told?.total ? 'Hay varios montos o cantidades: pregunta cuánto gastó en total.' : ''
  return 'El usuario no dijo ese monto. Si acaba de confirmar un ingreso extra, usa use_recent_income sin amount; si no, pregúntale cuánto gastó.'
}

// ---------- Ingresos fijos y préstamos: tarjeta 'finance' ----------
//
// Una tarjeta con uno o dos elementos independientes (se pueden desmarcar), cada uno con su `type`:
//   fixed: { id ('' = nuevo), name, day, amount, prevDay, prevAmount, startDate, skipSecond, currency }
//   event: { title, date, note, color }          recordatorio en el Calendario
//   extra: { amount, description, date, currency, loan }
//   debt:  { name, amount, date (devolución), currency, debtType }     préstamo de un solo pago, sin interés, en Deudas

const eventItem = (title, date, note, habits) => {
  const [item] = buildEventsProposal([{ title: title.slice(0, MAX_TITLE), date, note, color: 'amber' }], habits).items
  return { ...item, type: 'event' }
}

export function buildFixedProposal(v, finance, habits, todayKey) {
  const { rule, name, amount, day, startDate, payment } = v
  const twin = !rule && finance.fixedIncomes.some((r) => normName(r.name) === normName(name))
  const fixed = {
    key: itemKey(), type: 'fixed', id: rule?.id || '', name, day, amount, prevDay: rule?.day || 0, prevAmount: rule?.amount || 0,
    startDate, skipSecond: false, currency: finance.currency, include: true, ...(twin ? { warning: tr('Ya tienes otro ingreso fijo con ese nombre.') } : {}),
  }
  const items = [fixed]
  // Un pago suelto que no es el próximo abono: solo recordatorio, porque ese dinero aún no llega.
  if (payment && payment !== fixedPreview(finance, todayKey, fixed)?.next) items.push(eventItem(tr('Cobro de {name}', { name }), payment, formatMoney(amount, finance.currency), habits))
  return { kind: 'finance', items }
}

export function buildLoanProposal(v, finance, habits) {
  const dup = { amount: v.amount, date: v.received, description: v.lender ? tr('Préstamo de {lender}', { lender: v.lender }) : tr('Préstamo') }
  const event = () => eventItem(v.lender ? tr('Devolver préstamo a {lender}', { lender: v.lender }) : tr('Devolver préstamo'), v.due, formatMoney(v.repay, finance.currency), habits)
  if (v.addDebt) {
    const debt = { key: itemKey(), type: 'debt', include: true, name: dup.description, amount: v.repay, date: v.due, currency: finance.currency, debtType: 'bad' }
    return { kind: 'finance', items: [...(v.addMoney ? [{ ...buildIncomeProposal(dup, finance).items[0], loan: true, type: 'extra' }] : []), debt] }
  }
  if (!v.addMoney) { const { type: _t, ...e } = event(); return { kind: 'events', items: [e] } }
  const income = buildIncomeProposal(dup, finance)
  income.items[0].loan = true
  return v.addReminder ? { kind: 'finance', items: [{ ...income.items[0], type: 'extra' }, event()] } : income
}

// Al confirmar: revalida TODO lo marcado con los datos actuales antes de devolver nada.
// -> { rule, extra, events, debt, done: [textos] } o lanza Error.
export function financeOps(proposal, finance, habits, todayKey) {
  const out = { rule: null, extra: null, events: [], debt: null, done: [] }
  for (const i of proposal.items.filter((x) => x.include)) {
    if (i.type === 'fixed') {
      const current = i.id && finance.fixedIncomes.find((r) => r.id === i.id)
      if (i.id && !current) throw new Error(tr('El ingreso fijo «{name}» ya no existe.', { name: i.name }))
      const start = i.startDate > todayKey ? i.startDate : '' // una fecha de inicio que ya pasó no cambia nada
      const v = validateFixedIncome({ ...(i.id ? { id: i.id } : { name: i.name, separate: true }), day: i.day, amount: i.amount / 100, ...(start ? { start_date: start } : {}) }, finance.fixedIncomes, todayKey)
      if (!v.ok) throw rejected(v.error)
      out.rule = { ...(current ? { id: current.id, ...(start ? { startDate: start } : {}) } : { startDate: start || todayKey }), name: v.value.name, amount: v.value.amount, day: v.value.day }
      const changes = [i.prevDay !== i.day && tr('día {before} → {day}', { before: i.prevDay, day: i.day }), i.prevAmount !== i.amount && `${formatMoney(i.prevAmount, finance.currency)} → ${formatMoney(i.amount, finance.currency)}`].filter(Boolean)
      const next = fixedPreview(finance, todayKey, { ...i, startDate: start })?.next
      out.done.push(`${current ? `${quoted(v.value.name)}: ${changes.join(', ') || tr('actualizado')}` : tr('ingreso fijo «{name}», día {day}, {amount}', { name: v.value.name, day: i.day, amount: formatMoney(i.amount, finance.currency) })}${next ? ` ${tr('(próximo abono: {date})', { date: longDate(next) })}` : ''}`)
    } else if (i.type === 'debt') {
      if (i.currency !== finance.currency) throw new Error(tr('Tu moneda principal cambió desde esta propuesta. Pídemelo de nuevo.'))
      if (i.date < todayKey) throw new Error(tr('La fecha de devolución ya pasó. Pídemelo de nuevo con otra fecha.'))
      const draft = { name: i.name, principal: i.amount, currency: finance.currency, interestRate: 0, ratePeriod: 'annual', installmentsTotal: 1, installmentsPaid: 0, nextDueDate: i.date, debtType: i.debtType, block: DEFAULT_BLOCK[i.debtType] }
      const wrong = debtError(draft, { finance })
      if (wrong) throw new Error(wrong)
      out.debt = draft
      out.done.push(tr('deuda «{name}» de {amount}, vence el {date}', { name: i.name, amount: formatMoney(i.amount, finance.currency), date: longDate(i.date) }))
    } else if (i.type === 'extra') {
      const r = incomeOps({ items: [i] }, finance, todayKey)
      out.extra = r.extra
      out.done.push(`+${r.summary.registrado.amount_text} · ${r.extra.description}`)
    } else {
      const { ops } = proposalOps({ kind: 'events', items: [i] }, habits, todayKey)
      out.events.push(...ops)
      out.done.push(tr('recordatorio «{name}» el {date}', { name: ops[0].name, date: longDate(ops[0].freq.date) }))
    }
  }
  return out
}

// Salvaguarda en código frente a los modelos: ante un préstamo no se propone nada hasta que el usuario
// elija, y solo lo que eligió. turnText: último mensaje del usuario; userText: los últimos.
const WRITES_LOAN = new Set(['propose_loan', 'propose_extra_income', 'propose_expense', 'propose_events'])
export function loanGuard(name, input, { turnText = '', userText = '', today }) {
  if (!WRITES_LOAN.has(name)) return ''
  const day = fromKey(today)
  const told = parseLoan(turnText, day)
  if (told?.dir === 'out') return name === 'propose_events' ? '' : 'El usuario prestó dinero (es una salida que le devolverán): no lo registres como ingreso ni como gasto. Dilo y ofrece agendar un recordatorio para cobrarlo.'
  if (told?.future) return 'El usuario aún no recibió ese préstamo: no registres nada. Dile que te avise cuando lo reciba.'
  const recent = told || userText.split('\n').some((l) => parseLoan(l, day)?.dir === 'in')
  const choice = told ? told.choice : recent ? loanChoice(turnText, day) : null
  if (told && !choice) return 'Le prestaron dinero y aún no eligió qué hacer. No propongas nada: pregunta si quiere (1) agregar el dinero a Finanzas, (2) agendar el recordatorio de devolución en el Calendario, o (3) registrarla en Deudas en vez del recordatorio. Puede elegir 1 y 2, o 1 y 3.'
  if (name === 'propose_extra_income' && /\bprest(?:amo|ad[oa]s?)\b/.test(normName(input?.description))) return 'Para dinero prestado usa propose_loan, con lo que eligió el usuario.'
  if (!choice) return ''
  const wantsMoney = name === 'propose_extra_income' || (name === 'propose_loan' && input?.add_money === true)
  const wantsReminder = name === 'propose_events' || (name === 'propose_loan' && input?.add_reminder === true)
  const wantsDebt = name === 'propose_loan' && input?.add_debt === true
  if ((wantsMoney && !choice.money) || (wantsReminder && !choice.reminder) || (wantsDebt && !choice.debt)) return `El usuario eligió solo ${[choice.money && 'agregar el dinero', choice.reminder && 'agendar la devolución', choice.debt && 'registrarla en Deudas'].filter(Boolean).join(' y ')}: propón únicamente eso.`
  return ''
}

// Marca las horas que se supusieron («a las 3») para que la tarjeta lo diga y deje corregirlo.
function withAssumed(proposal, text) {
  if (!['events', 'habits', 'folders', 'move'].includes(proposal.kind)) return proposal
  const mark = (x, t) => (t && assumedTime(text, t) ? { ...x, assumed: true } : x)
  return { ...proposal, items: proposal.items.map((i) => (proposal.kind === 'move' ? (i.newTime !== i.time ? mark(i, i.newTime) : i) : { ...mark(i, i.time), ...(i.subs ? { subs: i.subs.map(({ assumed: _a, doubt: _d, ...x }) => mark(x, x.time)) } : {}) })) }
}

// Dipas trabaja en la moneda principal: un monto en otra se registra en Finanzas, donde el usuario da el tipo de cambio.
const MONEY_TOOLS = new Set(['check_purchase', 'propose_extra_income', 'propose_expense', 'propose_fixed_income', 'propose_loan', 'propose_investment_return', 'propose_close_investment'])
function currencyGuard(name, { turnText = '', userText = '', finance }) {
  if (!MONEY_TOOLS.has(name)) return ''
  const code = foreignIn(/\d/.test(turnText) ? turnText : userText.split('\n').slice(-3).join('\n'), finance.currency)
  return code ? `Ese monto está en ${code} y tu moneda principal es ${finance.currency}. No lo conviertas ni lo propongas: regístralo en Finanzas, donde escribes el tipo de cambio que te aplicaron.` : ''
}

// ---------- Ejecutor ----------
// ctx: { getRecentIncome() (opcional: ver recentIncome en spending.js), getTurnText() (opcional: mensaje del usuario de este turno), getUserText() (opcional: últimos mensajes del usuario, para respetar títulos entre comillas), getHabits(), getArchive() (opcional), getCompletions(), isDone(id, date), getFinance(), getInvestments(), getDebts() y quoteOf(inv) (opcionales), getPicked() (opcional: id que el usuario eligió de una lista de Local en este turno), getToday(), getStats(): { habits, completions, archive, slips, finance, today, stats } } — se leen en cada llamada (datos actuales).
// Devuelve { type: 'result', content, isError } o { type: 'proposal', proposal }.
export function createToolRunner(ctx) {
  const err = (message) => ({ type: 'result', content: { error: message }, isError: true })
  // Un nombre entre comillas o de un hábito que ya existe se respeta aunque lleve una duración.
  const keep = (name) => quotedTexts(ctx.getUserText?.() || '').map(normName).includes(normName(name)) || ctx.getHabits().some((h) => normName(h.name) === normName(name))
  const investments = () => ctx.getInvestments?.() || { items: [] }
  const debts = () => ctx.getDebts?.() || { items: [] }
  const food = () => ctx.getFood?.() || defaultFood()
  const brief = (finance, today) => { const debt = debtsBrief(debts(), finance, today, periodOf(finance.period, fromKey(today))); return debt ? { deudas: debt } : {} }
  const run = (name, input) => {
    const today = ctx.getToday()
    try {
      const loan = loanGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today })
      if (loan) return err(loan)
      const flow = flowGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today })
      if (flow) return err(flow)
      const spend = spendGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today, finance: ctx.getFinance() })
      if (spend) return err(spend)
      const invest = investGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today, investments: investments(), picked: ctx.getPicked?.() })
      if (invest) return err(invest)
      const debt = debtGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today, debts: debts(), finance: ctx.getFinance(), picked: ctx.getPicked?.() })
      if (debt) return err(debt)
      const goal = goalGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), today, finance: ctx.getFinance() })
      if (goal) return err(goal)
      const eat = foodGuard(name, input, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.() })
      if (eat) return err(eat)
      const money = currencyGuard(name, { turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), finance: ctx.getFinance() })
      if (money) return err(money)
      const closed = pastGuard(name, ctx.getTurnText?.(), fromKey(today))
      if (closed) return err(closed)
      switch (name) {
        case 'get_schedule': {
          const v = validateRange(input, today)
          return v.ok ? { type: 'result', content: hideArchived(getSchedule(ctx.getHabits(), ctx.isDone, v.value, { archive: ctx.getArchive?.() || [], today }), ctx.getArchivedYear) } : err(v.error)
        }
        case 'get_finance_snapshot':
          return { type: 'result', content: { ...financeSnapshot(ctx.getFinance(), today), ...brief(ctx.getFinance(), today) } }
        case 'check_purchase': {
          const finance = ctx.getFinance()
          const v = validatePurchase(input, finance.tags)
          return v.ok ? { type: 'result', content: { ...checkPurchase(finance, today, v.value), ...brief(finance, today) } } : err(v.error)
        }
        case 'propose_events': {
          const v = validateEvents(input, today, { keep })
          const bad = v.ok && instructionTitleError(v.value.map((e) => e.title), { userText: ctx.getUserText?.() })
          if (bad) return err(bad)
          return v.ok ? { type: 'proposal', proposal: buildEventsProposal(v.value, ctx.getHabits()) } : err(v.error)
        }
        case 'propose_habits': {
          const v = validateHabits(input, { keep })
          const bad = v.ok && instructionTitleError(v.value.map((h) => h.name), { userText: ctx.getUserText?.(), habits: ctx.getHabits() })
          if (bad) return err(bad)
          return v.ok ? { type: 'proposal', proposal: buildHabitsProposal(v.value, ctx.getHabits()) } : err(v.error)
        }
        case 'propose_folders': {
          const v = validateFolders(input, today)
          const bad = v.ok && instructionTitleError(v.value.map((f) => f.name), { userText: ctx.getUserText?.(), habits: ctx.getHabits() })
          if (bad) return err(bad)
          return v.ok ? { type: 'proposal', proposal: buildFoldersProposal(v.value, ctx.getHabits()) } : err(v.error)
        }
        case 'propose_timer': {
          const v = validateTimer(input, ctx.getHabits(), today)
          const bad = v.ok && instructionTitleError([v.value.name], { userText: ctx.getUserText?.(), habits: ctx.getHabits() })
          if (bad) return err(bad)
          return v.ok ? { type: 'proposal', proposal: buildTimerProposal(v.value, ctx.getHabits(), today) } : err(v.error)
        }
        case 'find_items': {
          const v = validateFind(input, today)
          return v.ok ? { type: 'result', content: findItems(ctx.getHabits(), ctx.getCompletions?.() || {}, v.value) } : err(v.error)
        }
        case 'rename_habit': {
          const v = validateRename(input, ctx.getHabits(), today)
          const bad = v.ok && instructionTitleError([v.value.newName], { userText: ctx.getUserText?.() })
          if (bad) return err(bad)
          return v.ok ? { type: 'proposal', proposal: buildRenameProposal(v.value, ctx.getHabits()) } : err(v.error)
        }
        case 'propose_move': {
          const v = validateMove(input, ctx.getHabits(), today)
          return v.ok ? { type: 'proposal', proposal: buildMoveProposal(v.value) } : err(v.error)
        }
        case 'propose_delete': {
          const v = validateDelete(input, ctx.getHabits(), today)
          return v.ok ? { type: 'proposal', proposal: buildDeleteProposal(v.value.habits, ctx.getCompletions?.() || {}, v.value.date) } : err(v.error)
        }
        case 'propose_extra_income': {
          const v = validateExtraIncome(input, today)
          return v.ok ? { type: 'proposal', proposal: buildIncomeProposal(v.value, ctx.getFinance()) } : err(v.error)
        }
        case 'propose_expense': {
          const finance = ctx.getFinance()
          let suggested = null
          let amount = input?.amount
          if (amount == null && input?.use_recent_income) {
            suggested = ctx.getRecentIncome?.() || null
            if (!suggested) return err('No hay ningún ingreso extra reciente confirmado en este chat: pregunta al usuario cuánto gastó.')
            amount = (input.use_recent_income === 'half' ? Math.round(suggested.amount / 2) : suggested.amount) / 100
          }
          const v = validateExpense({ ...input, amount }, today)
          return v.ok ? { type: 'proposal', proposal: buildExpenseProposal(v.value, finance, { text: ctx.getTurnText?.() || '', suggested }) } : err(v.error)
        }
        case 'propose_delete_fixed_expense': {
          const finance = ctx.getFinance()
          const v = validateDeleteFixed(input, finance.fixedExpenses)
          return v.ok ? { type: 'proposal', proposal: buildDeleteFixedProposal(v.value, finance) } : err(v.error)
        }
        case 'propose_fixed_income': {
          const finance = ctx.getFinance()
          const v = validateFixedIncome(input, finance.fixedIncomes, today)
          return v.ok ? { type: 'proposal', proposal: buildFixedProposal(v.value, finance, ctx.getHabits(), today) } : err(v.error)
        }
        case 'propose_loan': {
          const v = validateLoan(input, today)
          return v.ok ? { type: 'proposal', proposal: buildLoanProposal(v.value, ctx.getFinance(), ctx.getHabits()) } : err(v.error)
        }
        case 'get_month_stats': {
          const v = validateMonth(input)
          const r = v.ok && (input?.scope === 'finance' ? financeReport : monthReport)(ctx.getStats(), v.value)
          return v.ok ? (r.error ? err(r.error) : { type: 'result', content: r }) : err(v.error)
        }
        case 'get_improvement_plan': {
          const v = validateMonth(input)
          if (!v.ok) return err(v.error)
          const { temas: _t, ...r } = planReport(ctx.getStats(), { scope: input?.scope === 'finance' ? 'finance' : 'habits', month: v.value, habit: cleanText(input?.habit, MAX_TITLE) })
          return r.error ? err(r.error) : { type: 'result', content: r }
        }
        case 'propose_month_closing': {
          const v = validateMonth(input)
          return v.ok ? { type: 'proposal', proposal: buildClosingProposal(ctx.getStats(), v.value, input?.recalculate === true, input?.scope === 'finance' ? 'finance' : 'habits') } : err(v.error)
        }
        case 'propose_closing_day': {
          const v = validateClosingDay(input)
          return v.ok ? { type: 'proposal', proposal: buildClosingDayProposal(ctx.getStats(), v.value) } : err(v.error)
        }
        case 'get_investments':
          return { type: 'result', content: investmentsReport(investments(), (ctx.getMarketFinance || ctx.getFinance)(), ctx.quoteOf || (() => null), today, debts()) }
        case 'propose_investment_return': {
          const v = validateReturn(input, investments(), today)
          return v.ok ? { type: 'proposal', proposal: buildIncomeProposal(v.value, ctx.getFinance()) } : err(v.error)
        }
        case 'propose_close_investment': {
          const v = validateClose(input, investments(), ctx.getFinance(), today)
          return v.ok ? { type: 'proposal', proposal: buildCloseProposal(v.value, ctx.getFinance(), itemKey()) } : err(v.error)
        }
        case 'get_debts': {
          const finance = ctx.getFinance()
          const period = periodOf(finance.period, fromKey(today))
          return { type: 'result', content: debtsReport(debts(), finance, investments(), today, { summary: periodSummary(finance, period, today), period }) }
        }
        case 'propose_goal': {
          const v = validateGoalInput(input, { goals: ctx.getGoals?.() || { items: [] }, habits: ctx.getHabits(), today, finance: ctx.getFinance() })
          return v.ok ? { type: 'proposal', proposal: buildGoalProposal(v.value, itemKey()) } : err(v.error)
        }
        case 'propose_investment':
        case 'propose_subscription':
        case 'propose_goal_change': {
          const [kind, validate] = { propose_investment: ['invest', validateInvestment], propose_subscription: ['sub', validateSubscription], propose_goal_change: ['goalset', validateGoalChange] }[name]
          const v = validate(input, { today, finance: ctx.getFinance(), investments: investments(), goals: ctx.getGoals?.() || { items: [] }, turnText: ctx.getTurnText?.(), userText: ctx.getUserText?.(), picked: ctx.getPicked?.() })
          const bad = v.ok && ['create', 'edit'].includes(v.value.type) && instructionTitleError([v.value.name], { userText: ctx.getUserText?.() })
          return v.ok && !bad ? { type: 'proposal', proposal: buildOperation(kind, v.value, itemKey()) } : err(bad || v.error)
        }
        case 'get_food_today':
          return { type: 'result', content: foodToday(food(), today) }
        case 'propose_food': {
          const v = validateFoods(input, { today, text: `${ctx.getUserText?.() || ''}\n${ctx.getTurnText?.() || ''}` })
          return v.ok ? { type: 'proposal', proposal: buildFoodProposal('food', v.value, itemKey) } : err(v.error)
        }
        case 'propose_food_profile': {
          const v = validateFoodProfile(input, food())
          return v.ok ? { type: 'proposal', proposal: buildFoodProposal('foodbase', [v.value], itemKey) } : err(v.error)
        }
        case 'propose_debt_payment': {
          const turn = ctx.getTurnText?.() || ''
          const v = validatePayment(input, debts(), ctx.getFinance(), today, /\d/.test(turn) ? turn : (ctx.getUserText?.() || '').split('\n').slice(-3).join('\n'))
          return v.ok ? { type: 'proposal', proposal: buildPaymentProposal(v.value, itemKey()) } : err(v.error)
        }
        default:
          return err(`Herramienta desconocida: ${String(name).slice(0, 40)}.`)
      }
    } catch (e) {
      if (e instanceof StatsError) return err(e.message)
      return err(`Error interno al ejecutar ${name}: ${String(e?.message || e).slice(0, 200)}`)
    }
  }
  return (name, input) => {
    const r = run(name, input)
    return r.type === 'proposal' ? { ...r, proposal: withAssumed(r.proposal, ctx.getUserText?.() || ctx.getTurnText?.()) } : r
  }
}
