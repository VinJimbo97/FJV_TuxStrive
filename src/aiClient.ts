// Llama a /api/ask (que a su vez llama a Gemini). La API key NUNCA está en el navegador.
// Límite de preguntas por sesión y tiempo máximo para no gastar tokens ni dejar esperando.

const MAX_PREGUNTAS = 5;
const TIEMPO_MAXIMO_MS = 8000;
const CLAVE_CONTADOR = "coma.preguntasIA";

export const RESPALDO_IA = "En este momento no puedo responder eso. Puede llamar al 101 de ChileAtiende.";
export const LIMITE_IA =
  "Ya respondí varias preguntas en esta conversación. Para más dudas, puede llamar al 101 de ChileAtiende.";

export type FuenteRespuesta = "ia" | "respaldo" | "limite";

function preguntasHechas(): number {
  try {
    return Number(sessionStorage.getItem(CLAVE_CONTADOR)) || 0;
  } catch {
    return 0;
  }
}

function sumarPregunta(): void {
  try {
    sessionStorage.setItem(CLAVE_CONTADOR, String(preguntasHechas() + 1));
  } catch {
    /* sin almacenamiento */
  }
}

/**
 * Envía SOLO la pregunta (ya revisada por la guardia), el id del flujo y el título del paso.
 * Nunca el historial de la conversación.
 */
export async function preguntarIA(
  pregunta: string,
  flujo: string,
  tituloPaso: string,
): Promise<{ respuesta: string; fuente: FuenteRespuesta }> {
  if (preguntasHechas() >= MAX_PREGUNTAS) return { respuesta: LIMITE_IA, fuente: "limite" };
  if (!navigator.onLine) return { respuesta: RESPALDO_IA, fuente: "respaldo" };

  sumarPregunta();
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  try {
    const resp = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pregunta: pregunta.slice(0, 300), flujo, tituloPaso }),
      signal: control.signal,
    });
    if (!resp.ok) throw new Error(String(resp.status));
    const datos = (await resp.json()) as { respuesta?: unknown; fuente?: unknown };
    if (typeof datos.respuesta !== "string" || !datos.respuesta.trim()) throw new Error("vacía");
    return { respuesta: datos.respuesta.trim(), fuente: datos.fuente === "ia" ? "ia" : "respaldo" };
  } catch {
    return { respuesta: RESPALDO_IA, fuente: "respaldo" };
  } finally {
    clearTimeout(temporizador);
  }
}
