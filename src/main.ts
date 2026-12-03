// Arranque de CoMa: menú inicial y conexión entre el motor de pasos, la interfaz, la guardia, la voz y la IA.
import "./styles.css";
import { preguntarIA } from "./aiClient";
import { ChatUI, type BotonOpcion, type MensajeBot } from "./chatUI";
import { cargarFlujo, Motor } from "./flowEngine";
import { AVISO_GUARDIA, revisar } from "./guard";
import { interpretar, interpretarMenu } from "./intent";
import {
  borrarProgreso,
  guardarAyudasGuiado,
  guardarProgreso,
  guardarRespuesta,
  leerAyudasGuiado,
  leerProgreso,
  leerRespuesta,
} from "./storage";
import type { Modo, Opcion } from "./types";
import { dictar } from "./voice";

type Vista = "menu" | "paso" | "cierre";

let vista: Vista = "menu";
let motor: Motor | null = null;
let opcionesActuales: BotonOpcion[] = [];
let ultimoMensaje: MensajeBot | null = null;
let detenerDictado: (() => void) | null = null;

const ui = new ChatUI(document.querySelector<HTMLElement>("#app")!, {
  onEnviar: (texto) => void manejarTexto(texto),
  onRepetir: () => repetir(),
  onAtras: () => atras(),
  onMenu: () => irAlMenu(),
  onMicrofono: () => alternarDictado(),
  onCamara: () =>
    decir({
      texto:
        "En la versión final podrá mandarme una foto de la pantalla de su celular y le diré qué botón tocar. Antes de mandarla, tape su RUT y sus datos.",
      nota: "Función simulada en esta demo.",
    }),
});

// Tamaño de letra y alto contraste vienen de la configuración del celular, como en las apps de mensajería:
// el texto usa unidades relativas (crece con el tamaño de fuente de Android) y el contraste sigue a prefers-contrast.
const contrasteSistema = window.matchMedia("(prefers-contrast: more)");
ui.setAltoContraste(contrasteSistema.matches);
contrasteSistema.addEventListener("change", (e) => ui.setAltoContraste(e.matches));

/** Muestra un mensaje del bot. Si trae opciones, pasan a ser las opciones activas. */
function decir(m: MensajeBot): HTMLElement {
  const burbuja = ui.agregarBot(m);
  if (m.opciones?.length) {
    opcionesActuales = m.opciones;
    ultimoMensaje = m;
  }
  return burbuja;
}

// ---------- Ayuda (mensaje del chat con botones que nunca se desactivan) ----------

function mostrarAyuda(alInicio = false): void {
  decir({
    texto: alInicio
      ? "Si en algún momento necesita ayuda de una persona, toque una de estas opciones. También puede escribir «ayuda» cuando quiera."
      : "¿Necesita ayuda de una persona? Elija una opción. Después puede seguir donde quedó.",
    permanentes: [
      { emoji: "📞", texto: "Llamar al 101 (ChileAtiende)", href: "tel:101" },
      { emoji: "🏢", texto: "Oficinas del Registro Civil", href: "https://www.registrocivil.cl", externo: true },
      { emoji: "👪", texto: "Avisar a un familiar", accion: avisarFamiliar },
    ],
    opciones: alInicio ? undefined : opcionesParaSeguir(),
  });
}

function avisarFamiliar(): void {
  decir({
    texto: "Listo. Le avisé a su familiar que necesita ayuda con la ClaveÚnica.",
    nota: "Esto es una simulación: en la versión final, su familiar recibiría un mensaje.",
    tono: "exito",
  });
}

// ---------- Menú ----------

function irAlMenu(): void {
  vista = "menu";
  motor = null;
  ui.setPuedeVolver(false);
  const opciones: BotonOpcion[] = [
    { texto: "🪪 Sacar mi ClaveÚnica", accion: () => void empezar("sacar", "guiado"), estilo: "primario" },
    { texto: "🔑 Olvidé mi ClaveÚnica", accion: () => void empezar("recuperar", "guiado"), estilo: "primario" },
  ];
  const progreso = leerProgreso();
  if (progreso) {
    const nombre = progreso.flujoId === "sacar" ? "Sacar mi ClaveÚnica" : "Olvidé mi ClaveÚnica";
    opciones.push({ texto: `↪ Seguir donde quedé (${nombre})`, accion: () => void continuar(), estilo: "secundario" });
  }
  decir({
    texto:
      "Hola, soy CoMa, su Copiloto Mayor. Le enseño a usar su ClaveÚnica desde el celular, un paso a la vez. Nunca le voy a pedir su clave. ¿Qué quiere hacer?",
    opciones,
  });
}

// ---------- Flujos ----------

async function empezar(flujoId: string, modo: Modo): Promise<void> {
  ui.mostrarEscribiendo();
  let flujo;
  try {
    flujo = await cargarFlujo(flujoId);
  } catch (e) {
    console.error(e);
    ui.quitarEscribiendo();
    decir({
      texto: "No pude cargar los pasos. Revise que tenga internet y toque de nuevo la opción.",
      tono: "seguridad",
      opciones: [{ texto: "Intentar de nuevo", accion: () => void empezar(flujoId, modo) }, { texto: "Volver al menú", accion: irAlMenu }],
    });
    return;
  }
  // En práctica no se vuelve a preguntar lo que ya respondió (p. ej. "¿Tiene su correo?").
  const inicio = flujo.pasos.find((p) => p.id === flujo.inicio);
  const yaRespondido = modo === "practica" && inicio?.cuentaComoPaso === false ? leerRespuesta(flujo.id, flujo.inicio) : null;
  motor = new Motor(flujo, modo, undefined, yaRespondido ?? undefined);
  vista = "paso";

  if (modo === "guiado") {
    decir({ texto: flujo.bienvenida, lista: flujo.requisitos.length ? flujo.requisitos : undefined });
  } else {
    decir({ texto: "Ahora practiquemos. Le voy a dar solo una pista en cada paso. Si no se acuerda, toque «No me acuerdo» y le muestro el paso completo." });
  }
  mostrarPaso();
}

async function continuar(): Promise<void> {
  const p = leerProgreso();
  if (!p) return irAlMenu();
  try {
    const flujo = await cargarFlujo(p.flujoId);
    motor = new Motor(flujo, p.modo, p);
    vista = "paso";
    decir({ texto: "Muy bien, seguimos donde quedó." });
    mostrarPaso();
  } catch {
    borrarProgreso();
    irAlMenu();
  }
}

function mostrarPaso(leerEnVoz = false, completo = false): void {
  if (!motor) return;
  const { paso, modo } = motor;
  const numero = motor.numero;
  const encabezado = numero ? `Paso ${numero} de ${motor.total} · ${paso.titulo}` : paso.titulo;
  // Los desvíos de ayuda siempre se muestran completos, también en práctica.
  const guiado = modo === "guiado" || completo || numero === null;

  const opciones: BotonOpcion[] = paso.opciones.map((op) => ({ texto: op.texto, accion: () => elegir(op) }));
  if (!guiado) {
    opciones.push({ texto: "No me acuerdo, muéstreme", accion: () => verCompleto(), estilo: "secundario" });
  }

  const burbuja = decir({
    encabezado,
    texto: guiado ? paso.texto : paso.pista,
    alerta: paso.alerta,
    enlace: paso.enlace,
    imagen: guiado && paso.imagen ? { src: paso.imagen, alt: paso.imagenAlt ?? `Captura de referencia: ${paso.titulo}` } : undefined,
    opciones,
  });
  ui.setPuedeVolver(motor.puedeVolver);
  guardarProgreso({ flujoId: motor.flujo.id, modo, ...motor.estado() });
  if (leerEnVoz) ui.leer(burbuja);
}

function verCompleto(): void {
  if (!motor) return;
  motor.sumarPista();
  mostrarPaso(false, true);
}

function elegir(op: Opcion): void {
  if (!motor) return;
  const { flujo } = motor;
  // Guarda la respuesta a la pregunta inicial para no repetirla en la práctica.
  if (motor.pasoId === flujo.inicio && motor.paso.cuentaComoPaso === false) {
    guardarRespuesta(flujo.id, flujo.inicio, op.siguiente);
  }
  switch (op.siguiente) {
    case "fin":
      return mostrarCierre();
    case "ayuda":
      motor.sumarPista();
      return mostrarAyuda();
    case "menu":
      // No se borra el progreso: el menú ofrecerá "Seguir donde quedé" (la conversación nunca caduca).
      return irAlMenu();
    default:
      if (!motor.esPaso(op.siguiente)) {
        console.error(`[CoMa] El paso "${op.siguiente}" no existe`);
        return;
      }
      if (motor.esDesvio(op.siguiente)) motor.sumarPista();
      motor.avanzar(op.siguiente);
      mostrarPaso();
      ui.enfocarOpciones();
  }
}

function pistasEnPalabras(n: number): string {
  if (n === 0) return "no necesitó pistas";
  if (n === 1) return "usó solo 1 pista";
  return `usó ${n} pistas`;
}

function mostrarCierre(): void {
  if (!motor) return;
  const { flujo, modo, pistas } = motor;
  vista = "cierre";
  borrarProgreso();
  ui.setPuedeVolver(false);

  if (modo === "guiado") {
    guardarAyudasGuiado(flujo.id, pistas);
    decir({
      texto: flujo.cierre.guiado,
      tono: "exito",
      opciones: [
        { texto: "🔁 Practicar de nuevo", accion: () => void empezar(flujo.id, "practica"), estilo: "primario" },
        { texto: "Volver al menú", accion: irAlMenu },
      ],
    });
  } else {
    const antes = leerAyudasGuiado(flujo.id);
    const comparacion = antes !== null ? ` La primera vez pidió ayuda ${antes === 1 ? "1 vez" : `${antes} veces`}; esta vez, ${pistas === 1 ? "1 vez" : `${pistas} veces`}.` : "";
    decir({
      texto: flujo.cierre.practica.replace("{pistas}", pistasEnPalabras(pistas)) + comparacion,
      tono: "exito",
      opciones: [
        { texto: "Volver al menú", accion: irAlMenu, estilo: "primario" },
        { texto: "Practicar otra vez", accion: () => void empezar(flujo.id, "practica") },
      ],
    });
  }
}

// ---------- Controles ----------

function repetir(): void {
  if (vista === "paso" && motor) {
    motor.sumarPista();
    mostrarPaso(true);
  } else if (ultimoMensaje) {
    ui.leer(decir(ultimoMensaje));
  } else {
    irAlMenu();
  }
}

function atras(): void {
  if (vista === "paso" && motor?.atras()) {
    mostrarPaso();
  } else {
    decir({ texto: "Este es el primer paso. Si quiere, puede volver al menú." });
  }
}

// ---------- Texto escrito o dictado ----------

async function manejarTexto(texto: string): Promise<void> {
  // 1. Guardia: se oculta lo sensible ANTES de mostrarlo o enviarlo.
  const { limpio, bloqueado } = revisar(texto);
  ui.agregarUsuario(limpio);
  if (bloqueado) {
    decir({ texto: AVISO_GUARDIA, tono: "seguridad", opciones: opcionesParaSeguir() });
    return;
  }

  // 2. En el menú, reconocer el trámite por palabras clave.
  if (vista === "menu") {
    const tramite = interpretarMenu(limpio);
    if (tramite) return empezar(tramite, "guiado");
  }

  // 3. Intenciones conocidas (sin IA).
  const intencion = interpretar(limpio, opcionesActuales.map((o) => o.texto));
  switch (intencion.tipo) {
    case "opcion":
      return opcionesActuales[intencion.indice]?.accion();
    case "repetir":
      return repetir();
    case "atras":
      return atras();
    case "menu":
      return irAlMenu();
    case "ayuda":
      return mostrarAyuda();
    case "noRecuerdo":
      if (vista === "paso" && motor?.modo === "practica") return verCompleto();
      return repetir();
    case "faq":
      motor?.sumarPista();
      decir({ texto: intencion.respuesta, opciones: opcionesParaSeguir() });
      return;
    case "desconocida":
      return preguntarFueraDelGuion(limpio);
  }
}

/** Después de una respuesta suelta, ofrece volver a donde estaba. */
function opcionesParaSeguir(): BotonOpcion[] {
  if (vista === "paso" && motor) return [{ texto: "Seguir con el paso", accion: () => mostrarPaso() }];
  return [{ texto: "Volver al menú", accion: irAlMenu }];
}

async function preguntarFueraDelGuion(pregunta: string): Promise<void> {
  motor?.sumarPista();
  ui.mostrarEscribiendo();
  const { respuesta, fuente } = await preguntarIA(pregunta, motor?.flujo.id ?? "menu", motor?.paso.titulo ?? "Menú inicial");
  decir({
    texto: respuesta,
    nota: fuente === "ia" ? "Respuesta automática: puede equivocarse. Ante la duda, llame al 101." : undefined,
    opciones: opcionesParaSeguir(),
  });
}

// ---------- Dictado ----------

function alternarDictado(): void {
  if (detenerDictado) {
    detenerDictado();
    return;
  }
  ui.setEscuchando(true);
  detenerDictado = dictar({
    // Lo que se va escuchando también pasa por la guardia antes de mostrarse.
    onParcial: (t) => ui.setTextoEntrada(revisar(t).limpio),
    onResultado: (t) => {
      ui.setTextoEntrada("");
      void manejarTexto(t);
    },
    onError: (mensaje) => decir({ texto: mensaje, tono: "seguridad" }),
    onFin: () => {
      detenerDictado = null;
      ui.setEscuchando(false);
      ui.setTextoEntrada("");
    },
  });
}

// ---------- Arranque ----------

mostrarAyuda(true);
irAlMenu();
ui.mostrarDesdeArriba();
