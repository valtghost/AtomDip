# Proxy de Gemini para Dipas

Worker de Cloudflare que guarda la clave de Gemini en el servidor, para que Dipas use Gemini sin que cada visitante ponga la suya. Es opcional: sin él, AtomDip funciona igual.

`worker.js` atiende las peticiones, `rules.js` define qué se admite y `wrangler.toml` tiene la configuración. Pruebas: `npm test` en la raíz (`tests/proxy.test.js`).

## Desplegar (PowerShell)

Necesitas Node 22.19 o posterior.

1. Crea una cuenta gratuita en [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) y verifica el correo.
2. Crea una clave en [aistudio.google.com/apikey](https://aistudio.google.com/apikey), en un **proyecto nuevo y sin facturación**. Así, el peor caso de un abuso es quedarte sin cuota, no una factura.
3. Desde la carpeta del proyecto:

   ```powershell
   cd C:\Users\joaqu\Desktop\AtomDip\proxy
   npx wrangler@4.176.2 login
   npx wrangler@4.176.2 secret put GEMINI_API_KEY
   npx wrangler@4.176.2 deploy
   ```

   - `login` abre el navegador para autorizar.
   - `secret put` pregunta si crear el Worker `dipas-proxy` (responde `y`) y luego pide la clave: pégala en el terminal. No la pongas en el chat, en un archivo ni en GitHub.
   - `deploy` puede pedirte la primera vez un subdominio `workers.dev`. Al final muestra la URL, del tipo `https://dipas-proxy.TU-SUBDOMINIO.workers.dev`.
4. Sube a GitHub los commits que tengas pendientes (`git push`).
5. En GitHub, repositorio **AtomDip** › **Settings** › **Secrets and variables** › **Actions** › pestaña **Variables** › **New repository variable**. Nombre: `DIPAS_PROXY_URL`. Valor: la URL del paso 3 (no es secreta).
6. **Actions** › **Deploy to GitHub Pages** › **Run workflow**. La URL se incluye al compilar, así que hay que relanzarlo cada vez que cambie.

## Comprobar

```powershell
$u = 'https://dipas-proxy.TU-SUBDOMINIO.workers.dev/v1beta/models/gemini-3.5-flash-lite:generateContent'
$b = '{"contents":[{"role":"user","parts":[{"text":"Di hola"}]}]}'

# Debe responder Gemini:
(Invoke-RestMethod -Method Post -Uri $u -Headers @{ Origin = 'https://valtghost.github.io' } -ContentType 'application/json' -Body $b).candidates[0].content.parts[0].text

# Debe fallar con 403:
Invoke-RestMethod -Method Post -Uri $u -Headers @{ Origin = 'https://otro.example' } -ContentType 'application/json' -Body $b
```

En la web: abre <https://valtghost.github.io/AtomDip/> en una ventana de incógnito, abre Dipas, elige *Usar Gemini* y escribe algo. En las herramientas del navegador (F12 › Red), la petición va a `workers.dev` y no lleva ninguna clave.

Para ver el respaldo: en F12 › Red elige *Sin conexión* y envía otro mensaje. Dipas avisa «Gemini no respondió (red). Respondí en modo Local.».

## Qué protege y qué no

**`Origin` no autentica.** Un navegador no deja que otra web lo falsifique, pero un script sí puede. Además, todo lo publicado en `valtghost.github.io` (cualquier repositorio) comparte ese origen. Quien conozca la URL puede, por tanto, gastar la cuota. Lo que acota el daño:

| Defensa | Valor |
| --- | --- |
| Rutas | Solo POST a `generateContent` y `streamGenerateContent?alt=sse` |
| Modelos | Los cuatro de la lista de la app (`rules.js`) |
| Contenido | Texto y funciones de la app. Sin búsqueda web, URL, archivos de Google ni ejecución de código |
| Voz y fotos | Un solo archivo por petición, en un único mensaje: `image/jpeg`, `audio/webm`, `audio/ogg` o `audio/wav`, de hasta 1,5 MB |
| Tamaño | 256 KB de entrada (sin contar ese archivo) y 8.192 tokens de salida |
| Por IP | 20 peticiones por minuto. Es aproximado y se cuenta por centro de datos; quienes comparten IP comparten límite |
| Por día (UTC) | 300 peticiones entre todos (`DAILY_LIMIT` en `wrangler.toml`). Un mensaje usa de 1 a 6 |

- El tope diario usa un Durable Object con SQLite, disponible en el plan gratuito de Workers. Ese plan admite 100.000 peticiones al día; si se superan, Dipas responde en Local.
- Una foto cuenta como una petición; un mensaje dictado, como una más que escrito. El Worker lee hasta 2,2 MB en esos casos; el plan gratuito limita la CPU por petición (10 ms), y Dipas reduce las fotos a unos 300 KB por eso. Los navegadores que graban en WAV (Safari antiguo) envían hasta 1,5 MB y pueden pasarlo: error 1102.
- Si falta la clave o alguno de los límites, el proxy no atiende.
- El Worker no escribe registros y los de Cloudflare están desactivados. De los errores de Google solo pasa el tipo, nunca el mensaje original.
- **Condiciones de Google** ([términos](https://aistudio.google.com/docs/terms)): si la app está disponible para usuarios del Espacio Económico Europeo, Suiza o el Reino Unido, Google exige usar el servicio **de pago**. Tampoco permite apps dirigidas a menores de 18 o a las que probablemente accedan. El proxy no filtra por país ni por edad.

## Mantenimiento

**Si ya lo tenías desplegado**, vuelve a hacer `deploy` para admitir voz y fotos. Hasta entonces las rechaza y Dipas lo dice; el resto sigue igual.

```powershell
cd C:\Users\joaqu\Desktop\AtomDip\proxy
npx wrangler@4.176.2 deploy                       # tras cambiar límites o código
npx wrangler@4.176.2 secret put GEMINI_API_KEY    # cambiar la clave
npx wrangler@4.176.2 delete                       # borrar el proxy
```

Para apagarlo sin borrarlo, pon `DAILY_LIMIT = "0"` y vuelve a desplegar. Para quitarlo de la web, borra la variable `DIPAS_PROXY_URL` y relanza el workflow.
