// Interpreta lo que escribe (o dicta) la persona SIN usar IA.
// Solo si nada calza, el texto pasa a la IA de respaldo.

export type Intencion =
  | { tipo: "opcion"; indice: number }
  | { tipo: "repetir" }
  | { tipo: "atras" }
  | { tipo: "menu" }
  | { tipo: "ayuda" }
  | { tipo: "noRecuerdo" }
  | { tipo: "faq"; respuesta: string }
  | { tipo: "desconocida" };

/** Minúsculas, sin tildes, sin emojis ni signos, espacios simples. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PRIMERA = new Set([
  "listo", "lista", "ya", "si", "ok", "okay", "oki", "dale", "bueno", "ya esta", "ya lo hice", "hecho",
  "siguiente", "seguir", "sigamos", "continuar", "si listo", "listo ya", "ya listo", "lo hice",
]);
const SEGUNDA = new Set([
  "no", "no me resulto", "no resulto", "no puedo", "no pude", "no funciona", "no funciono", "no sale",
  "no me sale", "no se abrio", "no me resulta",
]);
const REPETIR = new Set([
  "repetir", "repita", "repite", "otra vez", "de nuevo", "no entendi", "no le entendi", "no entiendo",
  "como", "que", "mande", "repitame", "repitalo",
]);
const ATRAS = new Set(["atras", "volver", "anterior", "paso anterior", "volver atras", "devolverse"]);
const MENU = new Set(["menu", "inicio", "volver al menu", "al inicio", "empezar de nuevo", "comenzar de nuevo"]);
const AYUDA = new Set(["ayuda", "101", "socorro", "auxilio", "necesito ayuda", "ayudame", "ayudeme"]);
const NO_RECUERDO = new Set([
  "no me acuerdo", "no recuerdo", "no se", "pista", "una pista", "muestreme", "muestrame",
  "no me acuerdo muestreme", "ver paso completo", "ver el paso completo",
]);

/** Respuestas fijas para dudas frecuentes: no gastan IA y funcionan sin internet. */
const FAQ: { patron: RegExp; respuesta: string }[] = [
  {
    patron: /\bcorreo\b.*\b(olvid|no me acuerdo|no recuerdo|no se cual|no tengo|perdi|no puedo entrar)|\b(olvid|no me acuerdo|no recuerdo|no se cual|no tengo|perdi)\w*\b.*\bcorreo\b/,
    respuesta:
      "Si no puede entrar al correo que registró, no se puede recuperar por internet. Vaya con su cédula a una oficina del Registro Civil y pida un código de activación. También puede llamar al 101.",
  },
  {
    patron: /\b(cuesta|cobran|cobra|pagar|pago|precio|gratis|vale)\b/,
    respuesta: "Sacar y recuperar la ClaveÚnica es gratis. Si alguien le cobra por eso, desconfíe.",
  },
  {
    patron: /\b(estafa|estafar|me llamaron|me pidieron|me piden|me escribieron|es seguro|confiar|fraude|robar)\b/,
    respuesta:
      "Nadie del Gobierno le va a pedir su ClaveÚnica por teléfono, correo o WhatsApp. Si alguien se la pide, no la entregue y corte la llamada.",
  },
  {
    patron: /\b(oficina|presencial|en persona|sucursal)\b/,
    respuesta:
      "Puede hacerlo en persona: vaya con su cédula a una oficina del Registro Civil y pida un código de activación de ClaveÚnica. En «Sacar mi ClaveÚnica» le enseño a buscar la oficina más cercana.",
  },
  {
    patron: /\b(vencid[ao]|caducad[ao]|carnet viejo|cedula vieja)\b/,
    respuesta:
      "Para la videollamada necesita su cédula vigente y en buen estado. Si está vencida, primero debe renovarla en el Registro Civil.",
  },
  {
    patron: /\b(que es|para que sirve|para que es)\b.*\bclave ?unica\b/,
    respuesta:
      "La ClaveÚnica es una contraseña que entrega el Estado para hacer trámites por internet, como pedir certificados, sin ir a una oficina.",
  },
];

export function interpretar(texto: string, opciones: string[]): Intencion {
  const t = normalizar(texto);
  if (!t) return { tipo: "desconocida" };

  // 1. Coincide con el texto de un botón ("Sí, lo tengo").
  const exacta = opciones.findIndex((o) => normalizar(o) === t);
  if (exacta !== -1) return { tipo: "opcion", indice: exacta };

  // 2. Número de opción ("1", "2"...). En dictado puede llegar como palabra.
  const numeros: Record<string, number> = { "1": 0, uno: 0, "2": 1, dos: 1, "3": 2, tres: 2, "4": 3, cuatro: 3 };
  if (t in numeros && numeros[t] < opciones.length) return { tipo: "opcion", indice: numeros[t] };

  // 3. Comandos de control.
  if (REPETIR.has(t)) return { tipo: "repetir" };
  if (ATRAS.has(t)) return { tipo: "atras" };
  if (MENU.has(t)) return { tipo: "menu" };
  if (AYUDA.has(t)) return { tipo: "ayuda" };
  if (NO_RECUERDO.has(t)) return { tipo: "noRecuerdo" };

  // 4. Respuestas genéricas de sí / no.
  if (opciones.length >= 1 && PRIMERA.has(t)) return { tipo: "opcion", indice: 0 };
  if (opciones.length >= 2 && SEGUNDA.has(t)) return { tipo: "opcion", indice: 1 };

  // 5. Dudas frecuentes.
  const faq = FAQ.find((f) => f.patron.test(t));
  if (faq) return { tipo: "faq", respuesta: faq.respuesta };

  return { tipo: "desconocida" };
}

/** En el menú inicial, reconoce qué trámite quiere la persona. */
export function interpretarMenu(texto: string): "sacar" | "recuperar" | null {
  const t = normalizar(texto);
  if (/\b(olvid\w*|recuper\w*|perdi|no me acuerdo|no recuerdo|restaur\w*|cambiar)\b/.test(t)) return "recuperar";
  if (/\b(sacar|obtener|nueva|no tengo|activar|pedir|crear)\b/.test(t)) return "sacar";
  return null;
}
