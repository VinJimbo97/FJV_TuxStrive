// Pinta la interfaz con aspecto de app de mensajería (sin logos ni marcas de terceros):
// encabezado con AYUDA fija, burbujas con hora, botones de respuesta, notas de voz y barra de escritura.
// No conoce la lógica de los flujos: main.ts le dice qué mostrar.
import { enlacePermitido } from "./flowEngine";
import { callar, hablar, puedeDictar, puedeHablar } from "./voice";

export interface BotonOpcion {
  texto: string;
  accion: () => void;
  estilo?: "primario" | "secundario";
}

export interface MensajeBot {
  encabezado?: string; // "Paso 2 de 6 · Escribir su RUT"
  texto: string;
  lista?: string[];
  alerta?: string;
  enlace?: string;
  imagen?: { src: string; alt: string };
  nota?: string; // texto chico al final (aviso de IA, función simulada)
  tono?: "normal" | "seguridad" | "exito";
  opciones?: BotonOpcion[];
}

export interface AccionesUI {
  onEnviar: (texto: string) => void;
  onRepetir: () => void;
  onAtras: () => void;
  onMenu: () => void;
  onMicrofono: () => void;
  onCamara: () => void;
  onAgrandar: () => void;
  onContraste: () => void;
  onAvisarFamiliar: () => void;
}

// Íconos propios, dibujados simple. Todos decorativos: el nombre accesible va en el botón.
const ICONOS = {
  atras: '<path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/>',
  mic: '<path d="M12 14.5a3.5 3.5 0 0 0 3.5-3.5V5a3.5 3.5 0 0 0-7 0v6a3.5 3.5 0 0 0 3.5 3.5zm6-3.5a6 6 0 0 1-12 0H4a8 8 0 0 0 7 7.9V22h2v-3.1a8 8 0 0 0 7-7.9z"/>',
  enviar: '<path d="M3.4 20.4 21.5 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/>',
  detener: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  camara: '<path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  externo: '<path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
  responder: '<path d="M10 8.5V4.5L3 11.5l7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/>',
  contraste: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2.2v15.6a7.8 7.8 0 0 1 0-15.6z"/>',
  candado: '<path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z"/>',
  ticks: '<path d="M15.6 5.3 14.4 4 7.7 11.4 4.9 8.5 3.7 9.8l4 4zm4.7 0L19.1 4l-6.7 7.4-.9-.9-1.2 1.3 2.1 2.1z"/>',
  avatar:
    '<circle cx="12" cy="12" r="12" fill="currentColor"/><path d="M6.5 7.5h11a1.8 1.8 0 0 1 1.8 1.8v5.2a1.8 1.8 0 0 1-1.8 1.8H11l-3.2 2.5v-2.5H6.5a1.8 1.8 0 0 1-1.8-1.8V9.3a1.8 1.8 0 0 1 1.8-1.8z" fill="#fff"/><circle cx="9" cy="11.9" r="1.1" fill="currentColor"/><circle cx="12" cy="11.9" r="1.1" fill="currentColor"/><circle cx="15" cy="11.9" r="1.1" fill="currentColor"/>',
} as const;
type NombreIcono = keyof typeof ICONOS;

function icono(nombre: NombreIcono, clase = "icono"): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = clase;
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = `<svg viewBox="0 0 24 24" focusable="false">${ICONOS[nombre]}</svg>`;
  return s;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { clase?: string; attrs?: Record<string, string> } = {},
  ...hijos: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const { clase, attrs, ...resto } = props;
  const nodo = Object.assign(document.createElement(tag), resto);
  if (clase) nodo.className = clase;
  for (const [k, v] of Object.entries(attrs ?? {})) nodo.setAttribute(k, v);
  for (const h of hijos) if (h != null) nodo.append(h);
  return nodo;
}

const sr = (texto: string) => el("span", { clase: "sr-only" }, texto);

function horaActual(): string {
  return new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Texto que se lee en voz alta para un mensaje del bot. */
export function textoParaVoz(m: MensajeBot): string {
  const partes = [m.encabezado, m.texto, ...(m.lista ?? []), m.alerta ? `Atención: ${m.alerta}` : ""];
  if (m.opciones?.length) partes.push("Opciones: " + m.opciones.map((o) => o.texto).join(". ") + ".");
  return partes
    .filter(Boolean)
    .map((p) => (/[.!?:]$/.test(p!.trim()) ? p : p + "."))
    .join(" ");
}

/** Alturas de las barras de la "onda" de la nota de voz (decorativas). */
const ONDA = [5, 9, 14, 8, 12, 18, 10, 6, 13, 17, 9, 5, 11, 16, 12, 7, 14, 9, 6, 11, 15, 8, 5, 10];

export class ChatUI {
  private registro: HTMLElement;
  private entrada: HTMLInputElement;
  private botonPrincipal: HTMLButtonElement;
  private estado: HTMLElement;
  private botonAtras: HTMLButtonElement;
  private botonAgrandar: HTMLButtonElement;
  private botonContraste: HTMLButtonElement;
  private dialogoAyuda: HTMLDialogElement;
  private grupoActivo: HTMLElement | null = null;
  private escribiendo: HTMLElement | null = null;
  private notaActiva: HTMLButtonElement | null = null;
  private escuchando = false;

  constructor(raiz: HTMLElement, private acciones: AccionesUI) {
    // ----- Encabezado (AYUDA siempre en el mismo lugar, WCAG 3.2.6) -----
    const botonVolver = el(
      "button",
      { clase: "cab-boton cab-volver", type: "button", onclick: () => acciones.onMenu(), attrs: { "aria-label": "Volver al menú" } },
      icono("atras"),
    );
    this.estado = el("p", { clase: "cab-estado" }, "Copiloto Mayor");
    const cabecera = el(
      "header",
      { clase: "cabecera" },
      botonVolver,
      icono("avatar", "avatar"),
      el("div", { clase: "cab-titulo" }, el("h1", { clase: "cab-nombre" }, "CoMa"), this.estado),
    );

    // ----- Botones fijados bajo el encabezado: AYUDA, letra y contraste -----
    // Con el mismo estilo de los botones de respuesta, pero anclados: nunca se van con el scroll,
    // así AYUDA está siempre visible y en el mismo lugar (WCAG 3.2.6).
    this.botonAgrandar = el(
      "button",
      { clase: "fijado", type: "button", onclick: () => acciones.onAgrandar() },
      el("span", { clase: "fijado-icono", attrs: { "aria-hidden": "true" } }, "A+"),
      " Letra",
    );
    this.botonContraste = el(
      "button",
      { clase: "fijado", type: "button", onclick: () => acciones.onContraste() },
      icono("contraste", "icono fijado-icono"),
      " Contraste",
    );
    const botonAyuda = el(
      "button",
      { clase: "fijado fijado-ayuda", type: "button", onclick: () => this.abrirAyuda() },
      el("span", { clase: "fijado-icono", attrs: { "aria-hidden": "true" } }, "🆘"),
      " AYUDA",
    );
    const fijados = el(
      "nav",
      { clase: "fijados", attrs: { "aria-label": "Ayuda y ajustes de lectura" } },
      botonAyuda,
      this.botonAgrandar,
      this.botonContraste,
    );

    // ----- Conversación: role="log" + aria-live anuncia los mensajes nuevos (WCAG 4.1.3) -----
    this.registro = el("main", {
      clase: "registro",
      id: "conversacion",
      attrs: { role: "log", "aria-live": "polite", "aria-label": "Conversación con CoMa", tabindex: "-1" },
    });
    this.registro.append(
      el("p", { clase: "chip-sistema chip-fecha" }, "Hoy"),
      el(
        "p",
        { clase: "chip-sistema chip-aviso" },
        icono("candado", "icono icono-chico"),
        " CoMa no es un servicio del Gobierno. Nunca le va a pedir su RUT, su clave ni su código.",
      ),
    );

    // ----- Atajos fijos: Repetir / Atrás / Menú -----
    this.botonAtras = el("button", { clase: "atajo", type: "button", onclick: () => acciones.onAtras() }, "← Atrás");
    const atajos = el(
      "nav",
      { clase: "atajos", attrs: { "aria-label": "Controles de la conversación" } },
      el("button", { clase: "atajo", type: "button", onclick: () => acciones.onRepetir() }, "↺ Repetir"),
      this.botonAtras,
      el("button", { clase: "atajo", type: "button", onclick: () => acciones.onMenu() }, "☰ Menú"),
    );

    // ----- Barra de escritura: caja redondeada + botón verde (micrófono o enviar) -----
    this.entrada = el("input", {
      clase: "entrada",
      type: "text",
      id: "entrada",
      placeholder: "Mensaje",
      autocomplete: "off",
      spellcheck: true,
      enterKeyHint: "send",
      maxLength: 300,
      attrs: { "aria-label": "Escriba su mensaje", autocapitalize: "sentences", autocorrect: "on" },
    });
    const botonCamara = el(
      "button",
      { clase: "campo-boton", type: "button", onclick: () => acciones.onCamara(), attrs: { "aria-label": "Mandar una foto de su pantalla" } },
      icono("camara"),
    );
    this.botonPrincipal = el("button", { clase: "boton-redondo", type: "submit" });
    const formulario = el(
      "form",
      { clase: "barra", attrs: { "aria-label": "Escribir mensaje" } },
      el("div", { clase: "campo" }, this.entrada, botonCamara),
      this.botonPrincipal,
    );
    this.entrada.addEventListener("input", () => this.actualizarBotonPrincipal());
    formulario.addEventListener("submit", (e) => {
      e.preventDefault();
      const texto = this.entrada.value.trim();
      if (texto) {
        this.entrada.value = ""; // nunca queda escrito un dato sensible en la caja
        this.actualizarBotonPrincipal();
        acciones.onEnviar(texto);
      } else if ((e as SubmitEvent).submitter === this.botonPrincipal && (puedeDictar() || this.escuchando)) {
        acciones.onMicrofono();
      }
    });
    this.actualizarBotonPrincipal();

    this.dialogoAyuda = this.crearDialogoAyuda();

    raiz.append(el("div", { clase: "app" }, cabecera, fijados, this.registro, atajos, formulario), this.dialogoAyuda);
  }

  // ---------- Mensajes ----------

  agregarBot(m: MensajeBot): HTMLElement {
    this.quitarEscribiendo();
    const lectura = textoParaVoz(m);
    const burbuja = el("div", { clase: `burbuja bot tono-${m.tono ?? "normal"}` });

    if (m.encabezado) burbuja.append(el("p", { clase: "remitente" }, m.encabezado));
    if (m.imagen) burbuja.append(this.crearImagen(m.imagen.src, m.imagen.alt));
    burbuja.append(el("p", { clase: "texto" }, m.texto));
    if (m.lista?.length) burbuja.append(el("ul", { clase: "lista" }, ...m.lista.map((x) => el("li", {}, x))));
    if (m.alerta) {
      burbuja.append(el("p", { clase: "alerta" }, el("strong", {}, "⚠️ Atención: "), m.alerta));
    }
    if (m.nota) burbuja.append(el("p", { clase: "nota" }, m.nota));
    // 🔊 Cada mensaje se puede escuchar, como una nota de voz (WCAG 1.1.1 / 1.2.1).
    const notaVoz = puedeHablar() ? this.crearNotaVoz(lectura) : null;
    if (notaVoz) burbuja.append(notaVoz);
    burbuja.append(el("span", { clase: "hora" }, sr("Enviado a las "), horaActual()));

    const mensaje = el("article", { clase: "mensaje entrante", attrs: { "aria-label": "Mensaje de CoMa" } }, burbuja);

    // Botones bajo el mensaje: enlace oficial + respuestas.
    const enlaceValido = m.enlace && enlacePermitido(m.enlace);
    if (enlaceValido || m.opciones?.length) {
      const grupo = el("div", { clase: "acciones", attrs: { role: "group", "aria-label": "Opciones de respuesta" } });
      if (enlaceValido) {
        const url = new URL(m.enlace!);
        grupo.append(
          el(
            "a",
            { clase: "accion accion-enlace", href: m.enlace!, target: "_blank", rel: "noopener noreferrer" },
            icono("externo"),
            el(
              "span",
              { clase: "accion-texto" },
              "Abrir página oficial",
              el("span", { clase: "accion-url" }, url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "")),
            ),
            sr(" (se abre en otra pestaña)"),
          ),
        );
      }
      if (m.opciones?.length) {
        this.desactivarGrupo(); // solo el último grupo de respuestas queda activo
        for (const op of m.opciones) {
          const b = el("button", { clase: "accion", type: "button" }, icono("responder"), el("span", { clase: "accion-texto" }, op.texto));
          b.onclick = () => {
            if (b.disabled) return;
            this.agregarUsuario(op.texto);
            op.accion();
          };
          grupo.append(b);
        }
        this.grupoActivo = grupo;
      }
      mensaje.append(grupo);
    }

    if (notaVoz) (mensaje as HTMLElement & { leer?: () => void }).leer = () => this.reproducir(notaVoz, lectura, true);
    this.registro.append(mensaje);
    this.mostrar(mensaje);
    return mensaje;
  }

  /** Lee en voz alta un mensaje ya pintado (para "Repetir"). */
  leer(mensaje: HTMLElement): void {
    (mensaje as HTMLElement & { leer?: () => void }).leer?.();
  }

  agregarUsuario(texto: string): void {
    this.quitarEscribiendo();
    const burbuja = el(
      "div",
      { clase: "burbuja yo" },
      el("p", { clase: "texto" }, texto),
      el("span", { clase: "hora" }, sr("Enviado a las "), horaActual(), icono("ticks", "icono ticks")),
    );
    const mensaje = el("div", { clase: "mensaje saliente", attrs: { "aria-label": "Su mensaje" } }, burbuja);
    this.registro.append(mensaje);
    this.mostrar(mensaje);
  }

  mostrarEscribiendo(): void {
    this.quitarEscribiendo();
    this.estado.textContent = "escribiendo…";
    this.estado.classList.add("activo");
    this.escribiendo = el(
      "div",
      { clase: "mensaje entrante", attrs: { role: "status" } },
      el(
        "div",
        { clase: "burbuja bot escribiendo" },
        el("span", { clase: "puntos", attrs: { "aria-hidden": "true" } }, el("i"), el("i"), el("i")),
        sr("CoMa está escribiendo"),
      ),
    );
    this.registro.append(this.escribiendo);
    this.mostrar(this.escribiendo);
  }

  quitarEscribiendo(): void {
    this.escribiendo?.remove();
    this.escribiendo = null;
    this.estado.textContent = "Copiloto Mayor";
    this.estado.classList.remove("activo");
  }

  enfocarOpciones(): void {
    this.grupoActivo?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }

  private desactivarGrupo(): void {
    if (!this.grupoActivo) return;
    this.grupoActivo.querySelectorAll("button").forEach((b) => (b.disabled = true));
    this.grupoActivo.classList.add("usado");
    this.grupoActivo = null;
  }

  private mostrar(nodo: HTMLElement): void {
    // Muestra el comienzo del mensaje nuevo (no el final), para leerlo de arriba hacia abajo.
    requestAnimationFrame(() => nodo.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  private crearImagen(src: string, alt: string): HTMLElement {
    const figura = el("figure", { clase: "captura" });
    const img = el("img", { src, alt, loading: "lazy", decoding: "async" });
    img.onerror = () => {
      if (import.meta.env.DEV) {
        figura.replaceChildren(el("div", { clase: "captura-pendiente" }, `Falta la captura: ${src}`));
      } else {
        figura.remove(); // en la demo no se muestra un recuadro vacío
      }
    };
    figura.append(img);
    return figura;
  }

  // ---------- Nota de voz (leer en voz alta) ----------

  private crearNotaVoz(lectura: string): HTMLButtonElement {
    const segundos = Math.max(2, Math.round(lectura.split(/\s+/).length / 2.4));
    const duracion = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
    const boton = el(
      "button",
      { clase: "nota-voz", type: "button", attrs: { "aria-label": `Escuchar este mensaje (${segundos} segundos)` } },
      el("span", { clase: "voz-play" }, icono("play"), icono("detener")),
      el(
        "span",
        { clase: "voz-cuerpo", attrs: { "aria-hidden": "true" } },
        el("span", { clase: "voz-onda" }, ...ONDA.map((h) => el("i", { attrs: { style: `--h:${h}` } }))),
        el("span", { clase: "voz-duracion" }, duracion),
      ),
    );
    boton.onclick = () => this.reproducir(boton, lectura);
    return boton;
  }

  private reproducir(boton: HTMLButtonElement, lectura: string, forzar = false): void {
    const estabaSonando = this.notaActiva === boton;
    callar();
    if (estabaSonando && !forzar) return;
    this.notaActiva = boton;
    boton.classList.add("sonando");
    const etiqueta = boton.getAttribute("aria-label")!;
    boton.setAttribute("aria-label", "Detener la lectura");
    hablar(lectura, () => {
      boton.classList.remove("sonando");
      boton.setAttribute("aria-label", etiqueta);
      if (this.notaActiva === boton) this.notaActiva = null;
    });
  }

  // ---------- Botón verde: micrófono o enviar ----------

  private actualizarBotonPrincipal(): void {
    const hayTexto = this.entrada.value.trim().length > 0;
    const b = this.botonPrincipal;
    b.classList.toggle("escuchando", this.escuchando);
    if (this.escuchando) {
      b.replaceChildren(icono("detener"));
      b.setAttribute("aria-label", "Dejar de escuchar");
    } else if (hayTexto || !puedeDictar()) {
      b.replaceChildren(icono("enviar"));
      b.setAttribute("aria-label", "Enviar mensaje");
    } else {
      b.replaceChildren(icono("mic"));
      b.setAttribute("aria-label", "Hablar: dictar un mensaje");
    }
  }

  setEscuchando(activo: boolean): void {
    this.escuchando = activo;
    this.entrada.placeholder = activo ? "Le escucho… hable ahora" : "Mensaje";
    this.actualizarBotonPrincipal();
  }

  setTextoEntrada(texto: string): void {
    this.entrada.value = texto;
    this.actualizarBotonPrincipal();
  }

  // ---------- Estado de los controles ----------

  setPuedeVolver(puede: boolean): void {
    this.botonAtras.disabled = !puede;
  }

  setPrefs(escala: number, altoContraste: boolean): void {
    const raiz = document.documentElement;
    raiz.style.setProperty("--escala", String(escala));
    raiz.dataset.contraste = altoContraste ? "alto" : "normal";
    const porcentaje = Math.round(escala * 100);
    // El nombre accesible empieza con el texto visible ("Letra", "Contraste"), WCAG 2.5.3.
    this.botonAgrandar.setAttribute("aria-label", `Letra: agrandar. Tamaño actual ${porcentaje} por ciento`);
    this.botonAgrandar.title = `Letra al ${porcentaje}%`;
    this.botonContraste.setAttribute("aria-label", "Contraste alto");
    this.botonContraste.setAttribute("aria-pressed", String(altoContraste));
    this.botonContraste.title = altoContraste ? "Alto contraste: activado" : "Alto contraste: desactivado";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", altoContraste ? "#000000" : "#ffffff");
  }

  // ---------- Panel de AYUDA ----------

  private crearDialogoAyuda(): HTMLDialogElement {
    const cerrar = () => this.dialogoAyuda.close();
    const opcion = (contenido: HTMLElement) => contenido;
    const dialogo = el(
      "dialog",
      { clase: "dialogo-ayuda", attrs: { "aria-labelledby": "titulo-ayuda" } },
      el("h2", { id: "titulo-ayuda" }, "¿Necesita ayuda de una persona?"),
      el("p", {}, "Elija una opción. Siempre puede volver al chat y seguir donde quedó."),
      opcion(
        el(
          "a",
          { clase: "ayuda-opcion", href: "tel:101" },
          el("span", { clase: "ayuda-emoji", attrs: { "aria-hidden": "true" } }, "📞"),
          "Llamar al 101 (ChileAtiende)",
        ),
      ),
      opcion(
        el(
          "a",
          { clase: "ayuda-opcion", href: "https://www.registrocivil.cl", target: "_blank", rel: "noopener noreferrer" },
          el("span", { clase: "ayuda-emoji", attrs: { "aria-hidden": "true" } }, "🏢"),
          "Buscar una oficina del Registro Civil",
          sr(" (se abre en otra pestaña)"),
        ),
      ),
      opcion(
        el(
          "button",
          {
            clase: "ayuda-opcion",
            type: "button",
            onclick: () => {
              cerrar();
              this.acciones.onAvisarFamiliar();
            },
          },
          el("span", { clase: "ayuda-emoji", attrs: { "aria-hidden": "true" } }, "👪"),
          "Avisar a un familiar",
        ),
      ),
      el("button", { clase: "ayuda-cerrar", type: "button", onclick: cerrar }, "Volver al chat"),
      el("p", { clase: "nota" }, "CoMa no es un servicio del Gobierno. Nunca le vamos a pedir su RUT, su clave ni su código."),
    );
    // Tocar fuera del panel también lo cierra.
    dialogo.addEventListener("click", (e) => {
      if (e.target === dialogo) cerrar();
    });
    return dialogo;
  }

  abrirAyuda(): void {
    callar();
    if (!this.dialogoAyuda.open) this.dialogoAyuda.showModal();
  }
}
