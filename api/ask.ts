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

Datos oficiales (verificados con capturas de las páginas, diciembre 2026):
SACAR LA CLAVEÚNICA POR PRIMERA VEZ (gratis). Requisitos: cédula vigente y en buen estado y un correo electrónico personal.
Camino en oficina (el que enseña CoMa): 1) En registrocivil.cl, página "Nuestras oficinas", buscador "Busca tu oficina". 2) Elegir la región en "Seleccione region". 3) Elegir la oficina en "Seleccione oficina" y tocar "Buscar". 4) Aparece la dirección y el horario (por ejemplo, lunes a viernes de 08:30 a 14:00) y "Ver Mapa". 5) Ir a la oficina con la cédula y pedir un código de activación de ClaveÚnica.
Camino por videollamada: en el sitio del Registro Civil se agenda una videollamada, ahí se muestra la cédula y después llega por correo el código de activación.
ACTIVAR (con el código): en claveunica.gob.cl/activar, página "ACTIVA Tu ClaveÚnica", son 4 pasos: 1) escribir el RUN sin puntos y con guion y tocar "Continuar"; 2) escribir el "Número de serie o Número de documento" de la cédula; 3) escribir el código de activación; 4) crear la contraseña.
RECUPERAR LA CLAVEÚNICA OLVIDADA. Requisitos: cédula de identidad y acceso al correo registrado en ClaveÚnica.
1) Entrar a claveunica.gob.cl/recuperar, página "RECUPERA Tu ClaveÚnica". 2) Escribir el RUN sin puntos y con guion y tocar "Continuar". 3) Escribir el "Número de serie o Número de documento" de la cédula (la página muestra un dibujo de dónde está) y tocar "Continuar". 4) Elegir "Por correo electrónico" y tocar "Continuar". 5) Abrir el correo (revisar también spam) y copiar el código. 6) Escribir el código en la página. 7) Crear la nueva contraseña (mayúsculas, minúsculas, números y símbolos) y confirmarla.
Sin acceso al correo registrado: hay que reactivar la ClaveÚnica pidiendo un código de activación en una oficina del Registro Civil, con la cédula.
Número de serie o de documento: según el modelo de cédula, al frente dice "Número documento" o atrás dice "N° de Serie".
Teléfono de consultas: 101 (ChileAtiende).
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
