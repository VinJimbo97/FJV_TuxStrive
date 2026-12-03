export type Modo = "guiado" | "practica";

export interface Opcion {
  texto: string; // lo que dice el botón: "Listo", "No me resultó"
  siguiente: string; // id del paso al que lleva, o "fin" / "ayuda" / "menu"
}

export interface Paso {
  id: string;
  titulo: string; // corto: "Entrar al sitio"
  texto: string; // modo guiado: instrucción completa (máx. 3 líneas)
  pista: string; // modo práctica: solo una pista
  enlace?: string; // solo dominios de la lista blanca
  imagen?: string; // /capturas/xxx.png (referencia visual)
  imagenAlt?: string; // descripción de la imagen para lector de pantalla
  alerta?: string; // aviso de seguridad para este paso
  opciones: Opcion[];
  cuentaComoPaso?: boolean; // false para pasos de ayuda o desvío (no suman al "Paso X de Y")
}

export interface Flujo {
  id: string; // "sacar" | "recuperar"
  titulo: string;
  bienvenida: string;
  requisitos: string[];
  inicio: string; // id del primer paso
  pasos: Paso[];
  // En "practica", {pistas} se reemplaza por "no necesitó pistas" / "usó solo 1 pista" / "usó N pistas".
  cierre: { guiado: string; practica: string };
}

/** Ids especiales que puede tener `siguiente`. */
export const ESPECIALES = ["fin", "ayuda", "menu"] as const;
