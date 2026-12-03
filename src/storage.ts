// Progreso y preferencias en localStorage.
// Nunca se guarda lo que la persona escribe: solo en qué paso va y sus preferencias.
import type { Modo } from "./types";

const CLAVE_PREFS = "coma.prefs";
const CLAVE_PROGRESO = "coma.progreso";
const CLAVE_RESPUESTAS = "coma.respuestas";
const CLAVE_AYUDAS = "coma.ayudasGuiado";

export const ESCALAS = [1, 1.25, 1.5, 1.75, 2] as const;

export interface Prefs {
  escala: number;
  altoContraste: boolean;
}

export interface Progreso {
  flujoId: string;
  pasoId: string;
  modo: Modo;
  pistas: number;
  historial: string[];
}

function leerJSON<T>(clave: string): T | null {
  try {
    const valor = localStorage.getItem(clave);
    return valor ? (JSON.parse(valor) as T) : null;
  } catch {
    return null;
  }
}

function escribirJSON(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Modo privado o almacenamiento lleno: la app sigue funcionando sin guardar.
  }
}

export function leerPrefs(): Prefs {
  const p = leerJSON<Partial<Prefs>>(CLAVE_PREFS) ?? {};
  const escala = ESCALAS.includes(p.escala as (typeof ESCALAS)[number]) ? (p.escala as number) : 1;
  return { escala, altoContraste: p.altoContraste === true };
}

export function guardarPrefs(prefs: Prefs): void {
  escribirJSON(CLAVE_PREFS, prefs);
}

export function leerProgreso(): Progreso | null {
  const p = leerJSON<Progreso>(CLAVE_PROGRESO);
  if (!p || typeof p.flujoId !== "string" || typeof p.pasoId !== "string") return null;
  return {
    flujoId: p.flujoId,
    pasoId: p.pasoId,
    modo: p.modo === "practica" ? "practica" : "guiado",
    pistas: Number.isFinite(p.pistas) ? p.pistas : 0,
    historial: Array.isArray(p.historial) ? p.historial.filter((x) => typeof x === "string") : [],
  };
}

export function guardarProgreso(p: Progreso): void {
  escribirJSON(CLAVE_PROGRESO, p);
}

export function borrarProgreso(): void {
  try {
    localStorage.removeItem(CLAVE_PROGRESO);
  } catch {
    /* sin almacenamiento */
  }
}

/** Respuestas a preguntas previas (p. ej. "¿Tiene su correo?") para no volver a preguntarlas (WCAG 3.3.7). */
export function leerRespuesta(flujoId: string, pasoId: string): string | null {
  const todas = leerJSON<Record<string, Record<string, string>>>(CLAVE_RESPUESTAS) ?? {};
  return todas[flujoId]?.[pasoId] ?? null;
}

export function guardarRespuesta(flujoId: string, pasoId: string, siguiente: string): void {
  const todas = leerJSON<Record<string, Record<string, string>>>(CLAVE_RESPUESTAS) ?? {};
  todas[flujoId] = { ...(todas[flujoId] ?? {}), [pasoId]: siguiente };
  escribirJSON(CLAVE_RESPUESTAS, todas);
}

/** Ayudas usadas en el modo guiado, para compararlas con el modo práctica (métrica estrella). */
export function leerAyudasGuiado(flujoId: string): number | null {
  const todas = leerJSON<Record<string, number>>(CLAVE_AYUDAS) ?? {};
  return Number.isFinite(todas[flujoId]) ? todas[flujoId] : null;
}

export function guardarAyudasGuiado(flujoId: string, n: number): void {
  const todas = leerJSON<Record<string, number>>(CLAVE_AYUDAS) ?? {};
  todas[flujoId] = n;
  escribirJSON(CLAVE_AYUDAS, todas);
}
