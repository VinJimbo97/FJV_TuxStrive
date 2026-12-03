// Guardia de seguridad: detecta y oculta RUT, claves, códigos y correos
// ANTES de mostrar el texto en pantalla o enviarlo a la IA. Nada de esto se guarda.

export const AVISO_GUARDIA =
  "Por su seguridad oculté ese dato. Su RUT y su clave van solo en la página oficial, nunca en un chat. Ni siquiera a mí me los tiene que dar.";

const OCULTO = "••••••";

// Correo electrónico.
const CORREO = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// RUT chileno, con o sin puntos y guion: 12.345.678-9, 12345678-K, 123456789.
const RUT = /\b\d{1,2}\.?\d{3}\.?\d{3}\s?-?\s?[\dkK]\b/g;
// Frases que suelen anteceder una clave o un código: "mi clave es X", "el código: X".
const CLAVE =
  /((?:mi|la|el|su)\s+(?:clave(?:\s*[uú]nica)?|contrase[ñn]a|c[oó]digo(?:\s+de\s+activaci[oó]n)?|password|pass)\s*(?:es|era|ser[ií]a|ser[aá]|:|=)?\s*)([^\s,.;!?]+)/gi;
// Palabras que pueden venir después de "mi clave es..." sin ser una clave.
const NO_ES_CLAVE = new Set([
  "muy", "la", "el", "los", "las", "un", "una", "que", "de", "del", "mi", "su", "para", "no", "si", "sí",
  "demasiado", "dificil", "difícil", "facil", "fácil", "larga", "corta", "nueva", "vieja", "antigua",
  "igual", "otra", "esa", "esta", "como", "cómo", "cual", "cuál", "y", "o", "pero", "porque", "por",
  "se", "me", "lo", "con", "sin", "en", "a", "al", "ya", "tan", "algo", "qué",
]);
// Palabras sueltas que mezclan letras y números (Rosa2024, AB12CD): parecen claves o códigos.
const MEZCLA = /(?<![\w•])(?=[^\s]*[A-Za-zÁÉÍÓÚáéíóúÑñ])(?=[^\s]*\d)[^\s,.;!?]{6,}/g;
// Números largos (códigos o teléfonos).
const NUMERO_LARGO = /\b\d{6,}\b/g;

export interface ResultadoGuardia {
  limpio: string;
  bloqueado: boolean;
}

export function revisar(texto: string): ResultadoGuardia {
  let bloqueado = false;
  const ocultar = () => {
    bloqueado = true;
    return OCULTO;
  };

  let limpio = texto.replace(CORREO, ocultar);
  limpio = limpio.replace(RUT, () => {
    bloqueado = true;
    return "••••••••-•";
  });
  limpio = limpio.replace(CLAVE, (todo, prefijo: string, valor: string) => {
    if (NO_ES_CLAVE.has(valor.toLowerCase()) || valor.startsWith("•")) return todo;
    bloqueado = true;
    return prefijo + OCULTO;
  });
  limpio = limpio.replace(MEZCLA, ocultar);
  limpio = limpio.replace(NUMERO_LARGO, ocultar);

  return { limpio, bloqueado };
}
