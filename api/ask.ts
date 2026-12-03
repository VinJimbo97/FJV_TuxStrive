// Función serverless de Vercel: recibe una pregunta fuera del guion y responde con Gemini.
// La API key vive SOLO aquí (variable de entorno GEMINI_API_KEY), nunca en el navegador.
// En `npm run dev`, vite.config.ts usa esta misma función `responder`.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI } from "@google/genai";

const RESPALDO = "En este momento no puedo responder eso. Puede llamar al 101 de ChileAtiende.";
const TIEMPO_MAXIMO_MS = 7500; // el navegador corta a los 8 s
const MODELO_POR_DEFECTO = "gemini-flash-latest";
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
- No inventes pasos ni enlaces. Si no sabes, di que llame al 101 de ChileAtiende.
- Si preguntan algo que no es de ClaveÚnica, explica amablemente que solo ayudas con ClaveÚnica.
- No eres un servicio del Gobierno.
- Responde en texto simple, sin markdown, sin listas y sin emojis.
Contexto: el usuario está en el trámite "{flujo}", paso "{tituloPaso}".`;

// Segunda guardia (por si alguien llama a la API saltándose la app).
const RUT = /\b\d{1,2}\.?\d{3}\.?\d{3}\s?-?\s?[\dkK]\b/;

export interface RespuestaApi {
  status: number;
  json: { respuesta: string; fuente: "ia" | "respaldo" } | { error: string };
}

const respaldo: RespuestaApi = { status: 200, json: { respuesta: RESPALDO, fuente: "respaldo" } };

let cliente: GoogleGenAI | null = null;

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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("[api/ask] Falta GEMINI_API_KEY: se responde con el mensaje de respaldo.");
    return respaldo;
  }

  const modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO;
  const nombreFlujo = FLUJOS[String(flujo)] ?? FLUJOS.menu;
  const paso = typeof tituloPaso === "string" ? tituloPaso.slice(0, 80) : "sin paso";
  // Los modelos 2.5 Flash permiten apagar el "razonamiento" para responder rápido y gastar menos.
  // En otros modelos se deja más margen de tokens porque el razonamiento cuenta dentro de maxOutputTokens.
  const esFlash25 = /2\.5-flash/.test(modelo);

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  try {
    cliente ??= new GoogleGenAI({ apiKey });
    const r = await cliente.models.generateContent({
      model: modelo,
      contents: pregunta,
      config: {
        systemInstruction: SYSTEM_PROMPT.replace("{flujo}", nombreFlujo).replace("{tituloPaso}", paso),
        maxOutputTokens: esFlash25 ? 200 : 1024,
        temperature: 0.3,
        abortSignal: control.signal,
        ...(esFlash25 ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    });
    const texto = r.text?.trim();
    if (!texto) return respaldo;
    return { status: 200, json: { respuesta: recortar(texto), fuente: "ia" } };
  } catch (e) {
    // No se registra la pregunta (datos personales), solo el tipo de error.
    console.error("[api/ask] Error al llamar a Gemini:", e instanceof Error ? e.message : String(e));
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
