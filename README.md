# CoMa · Copiloto Mayor

App web móvil tipo chat que enseña a personas mayores a **sacar** y **recuperar** su ClaveÚnica, un paso a la vez.
Hackathon Tertulias 2026 · «Aprender sin barreras». Plan completo en [`../Coma_Fases.md`](../Coma_Fases.md).

> CoMa no es un servicio del Gobierno. Demo solo con datos ficticios.

## Correr en el computador

```bash
npm install
npm run dev          # http://localhost:5173
```

- La IA de respaldo funciona también en `npm run dev` (no hace falta la CLI de Vercel): copie `.env.example` como `.env.local` y ponga su `GEMINI_API_KEY`. Sin la key, la app funciona igual y la IA responde con el mensaje de respaldo.
- Para verla en el celular por wifi, abra la dirección «Network» que muestra `npm run dev`. El **micrófono solo funciona con HTTPS** (o sea, en el enlace de Vercel), no por wifi local.

## Publicar en Vercel

1. Subir esta carpeta a un repositorio de GitHub.
2. En vercel.com → *Add New Project* → importar el repo. Vercel detecta Vite solo (build `npm run build`, salida `dist`).
3. *Settings → Environment Variables*: `GEMINI_API_KEY` (y opcional `GEMINI_MODEL`). Volver a desplegar.
4. Revisar que no haya key en el navegador: `npm run build` y buscar `AIza` en `dist/` (no debe aparecer).

## Dónde está cada cosa

| Archivo | Qué hace |
|---|---|
| `public/flows/*.json` | **Los pasos de cada trámite.** Para cambiar un texto, edite aquí; no hace falta tocar código. |
| `public/capturas/` | Imágenes de referencia de cada paso (ver `LEEME.md` ahí mismo). |
| `src/main.ts` | Arranque, menú y conexión de todo. |
| `src/flowEngine.ts` | Carga los JSON, avanza pasos, «Paso X de Y», lista blanca de enlaces. |
| `src/chatUI.ts` | Interfaz con estilo de app de mensajería: burbujas, botones de respuesta, notas de voz y barra de escritura. |
| `src/guard.ts` | Oculta RUT, claves, códigos y correos antes de mostrarlos o enviarlos. |
| `src/intent.ts` | Entiende «listo», «sí», «1», «repetir», «atrás»… y dudas frecuentes, sin IA. |
| `src/voice.ts` | Leer en voz alta (🔊) y dictar (🎤). |
| `src/aiClient.ts` | Llama a `/api/ask`: máximo 5 preguntas por sesión y 8 s de espera. |
| `api/ask.ts` | Función de Vercel que llama a Gemini. La API key vive solo aquí. |
| `src/storage.ts` | Progreso en el celular (nunca lo que la persona escribe). |

## Accesibilidad, como en una app de mensajería

- **Ayuda:** el primer mensaje del chat trae los botones «Llamar al 101», «Oficinas del Registro Civil» y «Avisar a un familiar», que nunca se desactivan. Al escribir «ayuda», o al tocar «No me resultó» o «Necesito ayuda», el bot vuelve a mandar ese mensaje.
- **Tamaño de letra:** usa el del celular. El texto está en unidades relativas, así que crece con *Ajustes → Accesibilidad → Tamaño de fuente* de Android (o con el escalado de texto de Chrome).
- **Alto contraste:** se activa solo si el celular lo tiene activado (`prefers-contrast: more`).

## Cómo se cuentan las pistas (métrica estrella)

Se suma 1 ayuda cada vez que la persona: toca «No me acuerdo, muéstreme» (práctica), entra a un desvío de ayuda («No se abrió», «No me llegó»…), pide ayuda desde un paso, toca «Repetir» o hace una pregunta fuera del guion. El cierre de la práctica compara con el modo guiado: «La primera vez pidió ayuda 3 veces; esta vez, 1 vez».

## Editar los JSON

- `siguiente` puede ser el `id` de otro paso, o `"fin"`, `"ayuda"` o `"menu"`.
- `"cuentaComoPaso": false` para preguntas previas y desvíos (no suman al «Paso X de Y»).
- Solo se muestran enlaces `https://` de `claveunica.gob.cl`, `registrocivil.cl` y `chileatiende.gob.cl`.
- Si algo queda mal enlazado, la consola del navegador (F12) muestra un aviso «[CoMa] Problemas en el flujo…».
