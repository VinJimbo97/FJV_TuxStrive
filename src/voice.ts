// Voz: leer en voz alta (speechSynthesis) y dictar (webkitSpeechRecognition).
// Pensado para Android + Chrome. El dictado necesita HTTPS (o localhost).

// --- Leer en voz alta ---

let voz: SpeechSynthesisVoice | null = null;

function elegirVoz(): void {
  if (!puedeHablar()) return;
  const voces = speechSynthesis.getVoices();
  const lang = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace("_", "-");
  // Preferimos español de Chile; si no hay, español latino; al final, cualquier español.
  voz =
    voces.find((v) => lang(v) === "es-cl") ??
    voces.find((v) => lang(v) === "es-419") ??
    voces.find((v) => lang(v) === "es-us") ??
    voces.find((v) => lang(v) === "es-mx") ??
    voces.find((v) => lang(v) === "es-es") ??
    voces.find((v) => lang(v).startsWith("es")) ??
    null;
}

export function puedeHablar(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

if (puedeHablar()) {
  elegirVoz();
  speechSynthesis.addEventListener?.("voiceschanged", elegirVoz);
}

/** Quita emojis y signos que el lector pronuncia mal. */
function limpiarParaVoz(texto: string): string {
  return texto
    .replace(/[\p{Extended_Pictographic}️]/gu, "")
    .replace(/[«»"“”]/g, "")
    .replace(/•+-?•*/g, " dato oculto ")
    .replace(/\s+/g, " ")
    .trim();
}

let hablando: { onFin?: () => void } | null = null;

/**
 * Lee el texto en voz alta. Se divide en frases porque Chrome corta
 * las lecturas largas (unos 15 segundos) en algunos equipos.
 */
export function hablar(texto: string, onFin?: () => void): void {
  if (!puedeHablar()) return;
  callar();
  const frases = limpiarParaVoz(texto).match(/[^.!?¿¡]+[.!?]*|[¿¡][^?!]+[?!]/g) ?? [];
  if (!frases.length) {
    onFin?.();
    return;
  }
  const actual = { onFin };
  hablando = actual;
  frases.forEach((frase, i) => {
    const u = new SpeechSynthesisUtterance(frase.trim());
    u.lang = voz?.lang ?? "es-CL";
    if (voz) u.voice = voz;
    u.rate = 0.9; // un poco más lento que lo normal
    if (i === frases.length - 1) {
      u.onend = u.onerror = () => {
        if (hablando === actual) {
          hablando = null;
          onFin?.();
        }
      };
    }
    speechSynthesis.speak(u);
  });
}

export function callar(): void {
  if (!puedeHablar()) return;
  const anterior = hablando;
  hablando = null;
  speechSynthesis.cancel();
  anterior?.onFin?.();
}

// --- Dictar ---

interface ResultadoReconocimiento {
  readonly transcript: string;
}
interface EventoReconocimiento {
  readonly results: ArrayLike<ArrayLike<ResultadoReconocimiento> & { isFinal: boolean }>;
}
interface Reconocedor {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: EventoReconocimiento) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type ConstructorReconocedor = new () => Reconocedor;

function constructorReconocedor(): ConstructorReconocedor | null {
  const w = window as unknown as {
    SpeechRecognition?: ConstructorReconocedor;
    webkitSpeechRecognition?: ConstructorReconocedor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function puedeDictar(): boolean {
  return typeof window !== "undefined" && constructorReconocedor() !== null;
}

export interface OpcionesDictado {
  onParcial?: (texto: string) => void;
  onResultado: (texto: string) => void;
  onError: (mensaje: string) => void;
  onFin: () => void;
}

const ERRORES_DICTADO: Record<string, string> = {
  "not-allowed": "No tengo permiso para usar el micrófono. Toque el candado de arriba, junto a la dirección, y permita el micrófono.",
  "service-not-allowed": "No tengo permiso para usar el micrófono. Toque el candado de arriba, junto a la dirección, y permita el micrófono.",
  "no-speech": "No alcancé a escucharle. Toque el micrófono e intente de nuevo, hablando cerca del celular.",
  "audio-capture": "No encontré el micrófono del celular. Puede escribir su mensaje.",
  network: "Para dictar se necesita internet. Puede escribir su mensaje.",
};

/** Empieza a escuchar. Devuelve una función para detener. */
export function dictar(op: OpcionesDictado): () => void {
  const Ctor = constructorReconocedor();
  if (!Ctor) {
    op.onError("Este navegador no permite dictar. Puede escribir su mensaje.");
    op.onFin();
    return () => {};
  }
  callar(); // que el bot no se escuche a sí mismo
  const rec = new Ctor();
  rec.lang = "es-CL";
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let final = "";
  rec.onresult = (e) => {
    let parcial = "";
    final = "";
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else parcial += r[0].transcript;
    }
    op.onParcial?.((final + parcial).trim());
  };
  rec.onerror = (e) => {
    if (e.error === "aborted") return;
    op.onError(ERRORES_DICTADO[e.error] ?? "No pude escucharle bien. Intente de nuevo o escriba su mensaje.");
  };
  rec.onend = () => {
    if (final.trim()) op.onResultado(final.trim());
    op.onFin();
  };
  try {
    rec.start();
  } catch {
    op.onError("No pude encender el micrófono. Intente de nuevo.");
    op.onFin();
  }
  return () => rec.stop();
}
