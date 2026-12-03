// Carga los flujos JSON y avanza por sus pasos. No sabe nada de la interfaz.
import { ESPECIALES, type Flujo, type Modo, type Paso } from "./types";

export const ARCHIVOS_FLUJOS: Record<string, string> = {
  sacar: "/flows/sacar-claveunica.json",
  recuperar: "/flows/recuperar-claveunica.json",
};

/** Solo se muestran enlaces a estos dominios (y sus subdominios). */
const DOMINIOS_PERMITIDOS = ["claveunica.gob.cl", "registrocivil.cl", "chileatiende.gob.cl"];

export function enlacePermitido(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      DOMINIOS_PERMITIDOS.some((d) => u.hostname === d || u.hostname.endsWith("." + d))
    );
  } catch {
    return false;
  }
}

const cache = new Map<string, Flujo>();

export async function cargarFlujo(id: string): Promise<Flujo> {
  const enCache = cache.get(id);
  if (enCache) return enCache;
  const archivo = ARCHIVOS_FLUJOS[id];
  if (!archivo) throw new Error(`No existe el flujo "${id}"`);
  const resp = await fetch(archivo);
  if (!resp.ok) throw new Error(`No se pudo cargar ${archivo} (${resp.status})`);
  const flujo = (await resp.json()) as Flujo;
  validarFlujo(flujo);
  cache.set(id, flujo);
  return flujo;
}

/** Revisa el JSON y avisa en consola de errores típicos al editarlo a mano. */
function validarFlujo(f: Flujo): void {
  const ids = new Set(f.pasos.map((p) => p.id));
  const problemas: string[] = [];
  if (!ids.has(f.inicio)) problemas.push(`"inicio" apunta a "${f.inicio}", que no existe`);
  for (const p of f.pasos) {
    if (!p.opciones?.length) problemas.push(`El paso "${p.id}" no tiene opciones`);
    for (const o of p.opciones ?? []) {
      if (!ids.has(o.siguiente) && !(ESPECIALES as readonly string[]).includes(o.siguiente)) {
        problemas.push(`En "${p.id}", la opción "${o.texto}" lleva a "${o.siguiente}", que no existe`);
      }
    }
    if (p.enlace && !enlacePermitido(p.enlace)) {
      problemas.push(`En "${p.id}", el enlace ${p.enlace} no está en la lista blanca (no se mostrará)`);
    }
  }
  if (problemas.length) console.warn(`[CoMa] Problemas en el flujo "${f.id}":\n- ` + problemas.join("\n- "));
}

export interface EstadoMotor {
  pasoId: string;
  historial: string[];
  pistas: number;
}

export class Motor {
  readonly flujo: Flujo;
  readonly modo: Modo;
  pistas: number;
  pasoId: string;
  private historial: string[];
  private porId: Map<string, Paso>;
  private contados: string[];

  constructor(flujo: Flujo, modo: Modo, estado?: EstadoMotor, inicioAlternativo?: string) {
    this.flujo = flujo;
    this.modo = modo;
    this.porId = new Map(flujo.pasos.map((p) => [p.id, p]));
    this.contados = flujo.pasos.filter((p) => p.cuentaComoPaso !== false).map((p) => p.id);
    const valido = (id?: string | null): id is string => !!id && this.porId.has(id);
    this.pasoId = valido(estado?.pasoId) ? estado.pasoId : valido(inicioAlternativo) ? inicioAlternativo : flujo.inicio;
    this.historial = (estado?.historial ?? []).filter((id) => this.porId.has(id));
    this.pistas = estado?.pistas ?? 0;
  }

  get paso(): Paso {
    return this.porId.get(this.pasoId)!;
  }

  /** Total de pasos "reales" (sin contar desvíos ni preguntas previas). */
  get total(): number {
    return this.contados.length;
  }

  /** Número del paso actual (1..total), o null si es un desvío que no cuenta. */
  get numero(): number | null {
    const i = this.contados.indexOf(this.pasoId);
    return i === -1 ? null : i + 1;
  }

  get puedeVolver(): boolean {
    return this.historial.length > 0;
  }

  esPaso(id: string): boolean {
    return this.porId.has(id);
  }

  esDesvio(id: string): boolean {
    const p = this.porId.get(id);
    return !!p && p.cuentaComoPaso === false && id !== this.flujo.inicio;
  }

  avanzar(id: string): void {
    if (!this.porId.has(id)) throw new Error(`Paso desconocido: ${id}`);
    this.historial.push(this.pasoId);
    this.pasoId = id;
  }

  atras(): boolean {
    const anterior = this.historial.pop();
    if (!anterior) return false;
    this.pasoId = anterior;
    return true;
  }

  sumarPista(): void {
    this.pistas++;
  }

  estado(): EstadoMotor {
    return { pasoId: this.pasoId, historial: [...this.historial], pistas: this.pistas };
  }
}
