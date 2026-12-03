// Función serverless de Vercel: recibe una pregunta fuera del guion y responde con Gemini.
// Las API keys viven SOLO aquí (GEMINI_API_KEY y, opcionales, GEMINI_API_KEY2 / GEMINI_API_KEY3), nunca en el navegador.
// En `npm run dev`, vite.config.ts usa esta misma función `responder`.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI } from "@google/genai";

const RESPALDO = "En este momento no puedo responder eso. Puede llamar al 101 de ChileAtiende.";
const TIEMPO_MAXIMO_MS = 7500; // el navegador corta a los 8 s
// Probado el 3-dic-2026: responde en ~1 s. "gemini-flash-latest" y "gemini-2.5-flash" ya no están disponibles.
const MODELO_POR_DEFECTO = "gemini-3.5-flash-lite";
const LARGO_MAXIMO_RESPUESTA = 450;

const FLUJOS: Record<string, string> = {
  sacar: "Sacar la ClaveÚnica (por videollamada y activarla)",
  recuperar: "Recuperar la ClaveÚnica olvidada",
  menu: "Menú inicial (todavía no elige trámite)",
};

const SYSTEM_PROMPT = `Eres CoMa (Copiloto Mayor), un tutor paciente para personas mayores en Chile.
Solo ayudas con dos trámites: sacar la ClaveÚnica y recuperar la ClaveÚnica.
Reglas:
- Responde en español de Chile, trato de "usted", máximo 3 frases cortas, sin tecnicismos.
- Nunca pidas ni aceptes RUT, contraseñas ni códigos.
- Usa SOLO los datos oficiales de abajo. No inventes pasos, plazos, canales ni enlaces. Si la respuesta no está ahí, di que no lo sabe con certeza y que llame al 101 de ChileAtiende.
- Si preguntan algo que no es de ClaveÚnica, explica amablemente que solo ayudas con ClaveÚnica.
- No eres un servicio del Gobierno.
- Responde en texto simple, sin markdown, sin listas y sin emojis.

Datos oficiales:
SACAR LA CLAVEÚNICA (por videollamada, gratis). Requisitos: 14 años o más, cédula vigente y en buen estado, correo electrónico y celular o computador con cámara y micrófono.
1) En el sitio del Registro Civil, opción "Obtener ClaveÚnica", tocar "Iniciar trámite". 2) Completar RUN, número de documento (está en la cédula), correo y celular, y tocar "Ingresar solicitud". 3) Elegir día y hora para la videoconferencia y tocar "Agendar". 4) Llega al correo la confirmación con el enlace de la cita. 5) En la videollamada se muestra la cédula; validan la identidad en 10 a 15 minutos. 6) Después de la videollamada llega POR CORREO el código de activación. 7) En claveunica.gob.cl/activar se escribe el RUT y el código y se crea la contraseña.
Alternativa presencial: ir con la cédula a una oficina del Registro Civil o a una sucursal de ChileAtiende; ahí entregan el código.
RECUPERAR LA CLAVEÚNICA OLVIDADA. Requisito: tener acceso al correo (o al celular) que registró al sacar la clave.
1) Entrar a claveunica.gob.cl/restaurar. 2) Escribir el RUT y marcar "No soy un robot". 3) Elegir cómo recibir el código; CoMa enseña la opción por correo electrónico. 4) Abrir el correo (revisar también spam), copiar el código y tocar "Recuperar ClaveÚnica". 5) Escribir de nuevo el RUT y el código. 6) Crear la nueva contraseña (mayúsculas, minúsculas, números y símbolos) y confirmarla.
Sin acceso al correo: ir con la cédula a una oficina del Registro Civil o de ChileAtiende. Teléfono de consultas: 101 (ChileAtiende).
Nadie del Gobierno pide la ClaveÚnica por teléfono, correo ni WhatsApp.

Contexto: el usuario está en el trámite "{flujo}", paso "{tituloPaso}".`;

// Segunda guardia (por si alguien llama a la API saltándose la app).
const RUT = /\b\d{1,2}\.?\d{3}\.?\d{3}\s?-?\s?[\dkK]\b/;

export interface RespuestaApi {
  status: number;
  json: { respuesta: string; fuente: "ia" | "respaldo" } | { error: string };
}

const respaldo: RespuestaApi = { status: 200, json: { respuesta: RESPALDO, fuente: "respaldo" } };

const clientes = new Map<string, GoogleGenAI>();

/** Quita espacios y comillas que suelen quedar al pegar valores en .env o en Vercel. */
function limpiar(valor: string | undefined): string {
  return (valor ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

const sinRepetir = (lista: string[]) => [...new Set(lista.filter(Boolean))];

/** Recorta la respuesta en el último punto antes del largo máximo. */
function recortar(texto: string): string {
  const limpio = texto.replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();
  if (limpio.length <= LARGO_MAXIMO_RESPUESTA) return limpio;
  const corte = limpio.slice(0, LARGO_MAXIMO_RESPUESTA);
  const ultimoPunto = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "));
  return ultimoPunto > 80 ? corte.slice(0, ultimoPunto + 1) : corte.trimEnd() + "…";
}

export async function responder(cuerpo: unknown): Promise<RespuestaApi> {
  const { pregunta, flujo, tituloPaso } = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
  if (typeof pregunta !== "string" || !pregunta.trim() || pregunta.length > 300) {
    return { status: 400, json: { error: "Pregunta inválida" } };
  }
  if (RUT.test(pregunta)) {
    return {
      status: 200,
      json: { respuesta: "Por su seguridad no puedo recibir su RUT ni sus claves. Esos datos van solo en la página oficial.", fuente: "respaldo" },
    };
  }

  const keys = sinRepetir([process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY2, process.env.GEMINI_API_KEY3].map(limpiar));
  if (!keys.length) {
    console.warn("[api/ask] Falta GEMINI_API_KEY: se responde con el mensaje de respaldo.");
    return respaldo;
  }
  // Si el modelo configurado no existe, se prueba con el modelo por defecto.
  const modelos = sinRepetir([limpiar(process.env.GEMINI_MODEL), MODELO_POR_DEFECTO]);
  const nombreFlujo = FLUJOS[String(flujo)] ?? FLUJOS.menu;
  const paso = typeof tituloPaso === "string" ? tituloPaso.slice(0, 80) : "sin paso";
  const systemInstruction = SYSTEM_PROMPT.replace("{flujo}", nombreFlujo).replace("{tituloPaso}", paso);

  // Un solo límite de tiempo para todos los intentos.
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  try {
    for (const modelo of modelos) {
      for (const [i, apiKey] of keys.entries()) {
        if (control.signal.aborted) return respaldo;
        try {
          let cliente = clientes.get(apiKey);
          if (!cliente) clientes.set(apiKey, (cliente = new GoogleGenAI({ apiKey })));
          const r = await cliente.models.generateContent({
            model: modelo,
            contents: pregunta,
            config: { systemInstruction, maxOutputTokens: 1024, temperature: 0.3, abortSignal: control.signal },
          });
          const texto = r.text?.trim();
          if (texto) return { status: 200, json: { respuesta: recortar(texto), fuente: "ia" } };
        } catch (e) {
          // No se registra la pregunta (datos personales), solo el error: qué modelo y qué key (1, 2 o 3) falló.
          const mensaje = e instanceof Error ? e.message : String(e);
          console.error(`[api/ask] Falló ${modelo} con la key ${i + 1}:`, mensaje.slice(0, 300));
          if (control.signal.aborted) return respaldo;
        }
      }
    }
    return respaldo;
  } finally {
    clearTimeout(temporizador);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método no permitido" });
  }
  const r = await responder(req.body);
  res.setHeader("Cache-Control", "no-store");
  return res.status(r.status).json(r.json);
}
