// Pinta la interfaz: encabezado con AYUDA fija, burbujas, botones, controles y barra de escritura.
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
  nota?: string; // texto chico al final (aviso de IA, "no es un servicio del Gobierno")
  tono?: "normal" | "seguridad" | "exito";
  opciones?: BotonOpcion[];
}

export interface AccionesUI {
  onEnviar: (texto: string) => void;
  onRepetir: () => void;
  onAtras: () => void;
  onMenu: () => void;
  onMicrofono: () => void;
  onAgrandar: () => void;
  onContraste: () => void;
  onAvisarFamiliar: () => void;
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

/** Texto que se lee en voz alta para un mensaje del bot. */
export function textoParaVoz(m: MensajeBot): string {
  const partes = [m.encabezado, m.texto, ...(m.lista ?? []), m.alerta ? `Atención: ${m.alerta}` : ""];
  if (m.opciones?.length) partes.push("Opciones: " + m.opciones.map((o) => o.texto).join(". ") + ".");
  return partes
    .filter(Boolean)
    .map((p) => (/[.!?:]$/.test(p!.trim()) ? p : p + "."))
    .join(" ");
}

export class ChatUI {
  private registro: HTMLElement;
  private entrada: HTMLInputElement;
  private botonMic: HTMLButtonElement;
  private botonAtras: HTMLButtonElement;
  private botonAgrandar: HTMLButtonElement;
  private botonContraste: HTMLButtonElement;
  private dialogoAyuda: HTMLDialogElement;
  private grupoActivo: HTMLElement | null = null;
  private escribiendo: HTMLElement | null = null;
  private botonVozActivo: HTMLButtonElement | null = null;

  constructor(raiz: HTMLElement, private acciones: AccionesUI) {
    // Encabezado: nombre + A+ + contraste + AYUDA (siempre en el mismo lugar, WCAG 3.2.6).
    this.botonAgrandar = el("button", { clase: "boton-icono", type: "button", onclick: () => acciones.onAgrandar() }, "A+");
    this.botonContraste = el(
      "button",
      { clase: "boton-icono", type: "button", onclick: () => acciones.onContraste() },
      el("span", { attrs: { "aria-hidden": "true" } }, "◐"),
    );
    const botonAyuda = el(
      "button",
      { clase: "boton-ayuda", type: "button", onclick: () => this.abrirAyuda() },
      el("span", { attrs: { "aria-hidden": "true" } }, "🆘 "),
      "AYUDA",
    );
    const cabecera = el(
      "header",
      { clase: "cabecera" },
      el(
        "div",
        { clase: "marca" },
        el("h1", { clase: "marca-nombre" }, "CoMa"),
        el("p", { clase: "marca-sub" }, "Copiloto Mayor"),
      ),
      el("div", { clase: "cabecera-botones" }, this.botonAgrandar, this.botonContraste, botonAyuda),
    );

    // Conversación: role="log" + aria-live para que el lector de pantalla anuncie los mensajes nuevos (WCAG 4.1.3).
    this.registro = el("main", {
      clase: "registro",
      id: "conversacion",
      attrs: { role: "log", "aria-live": "polite", "aria-label": "Conversación con CoMa", tabindex: "-1" },
    });

    // Controles fijos: Repetir / Atrás / Menú.
    this.botonAtras = el("button", { clase: "boton-control", type: "button", onclick: () => acciones.onAtras() }, "← Atrás");
    const controles = el(
      "nav",
      { clase: "controles", attrs: { "aria-label": "Controles de la conversación" } },
      el("button", { clase: "boton-control", type: "button", onclick: () => acciones.onRepetir() }, "↺ Repetir"),
      this.botonAtras,
      el("button", { clase: "boton-control", type: "button", onclick: () => acciones.onMenu() }, "☰ Menú"),
    );

    // Barra de escritura con micrófono.
    this.entrada = el("input", {
      clase: "entrada",
      type: "text",
      id: "entrada",
      placeholder: "Escriba aquí…",
      autocomplete: "off",
      spellcheck: true,
      enterKeyHint: "send",
      maxLength: 300,
      attrs: { "aria-label": "Escriba su mensaje", autocapitalize: "sentences", autocorrect: "on" },
    });
    this.botonMic = el(
      "button",
      { clase: "boton-mic", type: "button", onclick: () => acciones.onMicrofono(), attrs: { "aria-label": "Hablar: dictar un mensaje" } },
      el("span", { attrs: { "aria-hidden": "true" } }, "🎤"),
    );
    if (!puedeDictar()) this.botonMic.hidden = true;
    const formulario = el(
      "form",
      { clase: "barra", attrs: { "aria-label": "Escribir mensaje" } },
      this.entrada,
      this.botonMic,
      el("button", { clase: "boton-enviar", type: "submit", attrs: { "aria-label": "Enviar mensaje" } }, "Enviar"),
    );
    formulario.addEventListener("submit", (e) => {
      e.preventDefault();
      const texto = this.entrada.value.trim();
      this.entrada.value = ""; // nunca se queda escrito un dato sensible en la caja
      if (texto) acciones.onEnviar(texto);
    });

    this.dialogoAyuda = this.crearDialogoAyuda();

    raiz.append(el("div", { clase: "app" }, cabecera, this.registro, controles, formulario), this.dialogoAyuda);
  }

  // ---------- Mensajes ----------

  agregarBot(m: MensajeBot): HTMLElement {
    this.quitarEscribiendo();
    const burbuja = el("article", { clase: `burbuja bot tono-${m.tono ?? "normal"}`, attrs: { "aria-label": "Mensaje de CoMa" } });

    if (m.encabezado) burbuja.append(el("p", { clase: "encabezado-paso" }, m.encabezado));
    burbuja.append(el("p", { clase: "texto" }, m.texto));
    if (m.lista?.length) burbuja.append(el("ul", { clase: "lista" }, ...m.lista.map((x) => el("li", {}, x))));
    if (m.alerta) {
      burbuja.append(
        el("p", { clase: "alerta" }, el("span", { attrs: { "aria-hidden": "true" } }, "⚠️ "), el("strong", {}, "Atención: "), m.alerta),
      );
    }
    if (m.enlace && enlacePermitido(m.enlace)) {
      const url = new URL(m.enlace);
      burbuja.append(
        el(
          "a",
          { clase: "enlace-oficial", href: m.enlace, target: "_blank", rel: "noopener noreferrer" },
          el("span", { clase: "enlace-titulo" }, "Abrir página oficial"),
          el("span", { clase: "enlace-url" }, url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "")),
          el("span", { clase: "sr-only" }, " (se abre en otra pestaña)"),
        ),
      );
    }
    if (m.imagen) burbuja.append(this.crearImagen(m.imagen.src, m.imagen.alt));
    if (m.nota) burbuja.append(el("p", { clase: "nota" }, m.nota));

    // Botón para escuchar el mensaje (WCAG 1.1.1 / 1.2.1: texto + audio).
    if (puedeHablar()) {
      const lectura = textoParaVoz(m);
      const boton = el(
        "button",
        { clase: "boton-escuchar", type: "button", attrs: { "aria-label": "Escuchar este mensaje" } },
        el("span", { attrs: { "aria-hidden": "true" } }, "🔊"),
        " Escuchar",
      );
      boton.onclick = () => this.alternarVoz(boton, lectura);
      burbuja.append(boton);
      (burbuja as HTMLElement & { leer?: () => void }).leer = () => this.alternarVoz(boton, lectura, true);
    }

    if (m.opciones?.length) {
      // Solo el último grupo de botones queda activo.
      this.desactivarGrupo();
      const grupo = el("div", { clase: "opciones", attrs: { role: "group", "aria-label": "Opciones de respuesta" } });
      m.opciones.forEach((op, i) => {
        const b = el(
          "button",
          { clase: `boton boton-${op.estilo ?? (i === 0 ? "primario" : "secundario")}`, type: "button" },
          op.texto,
        );
        b.onclick = () => {
          if (b.disabled) return;
          this.agregarUsuario(op.texto);
          op.accion();
        };
        grupo.append(b);
      });
      burbuja.append(grupo);
      this.grupoActivo = grupo;
    }

    this.registro.append(burbuja);
    this.mostrar(burbuja);
    return burbuja;
  }

  /** Lee en voz alta un mensaje ya pintado (para "Repetir"). */
  leer(burbuja: HTMLElement): void {
    (burbuja as HTMLElement & { leer?: () => void }).leer?.();
  }

  agregarUsuario(texto: string): void {
    this.quitarEscribiendo();
    const burbuja = el("div", { clase: "burbuja yo", attrs: { "aria-label": "Su mensaje" } }, el("p", { clase: "texto" }, texto));
    this.registro.append(burbuja);
    this.mostrar(burbuja);
  }

  mostrarEscribiendo(): void {
    this.quitarEscribiendo();
    this.escribiendo = el(
      "div",
      { clase: "burbuja bot escribiendo", attrs: { role: "status" } },
      el("span", { clase: "puntos", attrs: { "aria-hidden": "true" } }, el("i"), el("i"), el("i")),
      el("span", { clase: "sr-only" }, "CoMa está escribiendo"),
    );
    this.registro.append(this.escribiendo);
    this.mostrar(this.escribiendo);
  }

  quitarEscribiendo(): void {
    this.escribiendo?.remove();
    this.escribiendo = null;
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
    figura.append(img, el("figcaption", {}, "Así se ve la página (referencia)"));
    return figura;
  }

  // ---------- Voz ----------

  private alternarVoz(boton: HTMLButtonElement, lectura: string, forzar = false): void {
    const estabaLeyendo = this.botonVozActivo === boton;
    callar();
    if (estabaLeyendo && !forzar) return;
    this.botonVozActivo = boton;
    boton.classList.add("leyendo");
    boton.lastChild!.textContent = " Detener";
    boton.setAttribute("aria-label", "Detener la lectura");
    hablar(lectura, () => {
      boton.classList.remove("leyendo");
      boton.lastChild!.textContent = " Escuchar";
      boton.setAttribute("aria-label", "Escuchar este mensaje");
      if (this.botonVozActivo === boton) this.botonVozActivo = null;
    });
  }

  setEscuchando(activo: boolean): void {
    this.botonMic.classList.toggle("escuchando", activo);
    this.botonMic.setAttribute("aria-pressed", String(activo));
    this.botonMic.setAttribute("aria-label", activo ? "Dejar de escuchar" : "Hablar: dictar un mensaje");
    this.entrada.placeholder = activo ? "Le escucho… hable ahora" : "Escriba aquí…";
  }

  setTextoEntrada(texto: string): void {
    this.entrada.value = texto;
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
    this.botonAgrandar.setAttribute("aria-label", `Agrandar letra. Tamaño actual: ${porcentaje} por ciento`);
    this.botonAgrandar.title = `Letra al ${porcentaje}%`;
    this.botonContraste.setAttribute("aria-label", "Alto contraste");
    this.botonContraste.setAttribute("aria-pressed", String(altoContraste));
    this.botonContraste.title = altoContraste ? "Alto contraste: activado" : "Alto contraste: desactivado";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", altoContraste ? "#000000" : "#0B4A82");
  }

  // ---------- Panel de AYUDA ----------

  private crearDialogoAyuda(): HTMLDialogElement {
    const cerrar = () => this.dialogoAyuda.close();
    const dialogo = el(
      "dialog",
      { clase: "dialogo-ayuda", attrs: { "aria-labelledby": "titulo-ayuda" } },
      el("h2", { id: "titulo-ayuda" }, "¿Necesita ayuda de una persona?"),
      el("p", {}, "Elija una opción. Siempre puede volver al chat y seguir donde quedó."),
      el(
        "a",
        { clase: "boton boton-primario boton-grande", href: "tel:101" },
        el("span", { attrs: { "aria-hidden": "true" } }, "📞 "),
        "Llamar al 101 (ChileAtiende)",
      ),
      el(
        "a",
        { clase: "boton boton-secundario boton-grande", href: "https://www.registrocivil.cl", target: "_blank", rel: "noopener noreferrer" },
        el("span", { attrs: { "aria-hidden": "true" } }, "🏢 "),
        "Buscar una oficina del Registro Civil",
        el("span", { clase: "sr-only" }, " (se abre en otra pestaña)"),
      ),
      el(
        "button",
        {
          clase: "boton boton-secundario boton-grande",
          type: "button",
          onclick: () => {
            cerrar();
            this.acciones.onAvisarFamiliar();
          },
        },
        el("span", { attrs: { "aria-hidden": "true" } }, "👪 "),
        "Avisar a un familiar",
      ),
      el("button", { clase: "boton boton-cerrar boton-grande", type: "button", onclick: cerrar }, "Volver al chat"),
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
