// Pestañas Coros y Dúos (30-nov-2026).
// Usa las ayudas de app.js (el, icono, estado, reproductor…). Se
// carga antes que app.js, pero solo define funciones: las ayudas ya
// existen cuando se llaman. Tiene más interacción que el resto de la
// app porque el coro ensaya con estas pantallas.

// ---------- cuerdas del coro ----------
const CUERDAS = [
  { voz: "Soprano", letra: "S", quien: "Mujeres, la más aguda" },
  { voz: "Contralto", letra: "C", quien: "Mujeres, más grave" },
  { voz: "Tenor", letra: "T", quien: "Varones, la más aguda" },
  { voz: "Bajo", letra: "B", quien: "Varones, la más grave" },
];
const miVoz = () => {
  const v = leer("himnario-voz");
  return CUERDAS.some((c) => c.voz === v) ? v : null;
};
const vozGrabada = (h, voz) =>
  (h.voces || []).find((v) => v.voz === voz) || null;

// Selector «Mi voz»: cuatro botones grandes; se recuerda en el celular.
function selectorVoz(alCambiar) {
  const caja = el("div", {
    class: "mi-voz",
    role: "radiogroup",
    "aria-label": "Mi voz",
  });
  const pintar = () =>
    caja
      .querySelectorAll("button")
      .forEach((b) =>
        b.setAttribute(
          "aria-checked",
          String(b.dataset.voz === miVoz()),
        ),
      );
  for (const c of CUERDAS)
    caja.append(
      el(
        "button",
        {
          class: "cuerda c-" + c.letra,
          role: "radio",
          "data-voz": c.voz,
          onclick: () => {
            guardar("himnario-voz", miVoz() === c.voz ? "" : c.voz);
            pintar();
            alCambiar?.();
          },
        },
        el("span", { class: "cuerda-letra", text: c.letra }),
        el("strong", { text: c.voz }),
        el("small", { text: c.quien }),
      ),
    );
  pintar();
  return caja;
}

// Cinco puntitos: coro completo y cada cuerda, llenos si ya hay audio.
function puntosVoces(h) {
  const items = [
    { letra: "♪", nombre: "Coro completo", hay: Boolean(h.armonia) },
    ...CUERDAS.map((c) => ({
      letra: c.letra,
      nombre: c.voz,
      hay: Boolean(vozGrabada(h, c.voz)),
      mia: c.voz === miVoz(),
    })),
  ];
  return el(
    "span",
    { class: "puntos" },
    items.map((i) =>
      el("span", {
        class:
          "punto" +
          (i.letra !== "♪" ? " c-" + i.letra : "") +
          (i.hay ? " hay" : "") +
          (i.mia ? " mia" : ""),
        title: i.nombre + (i.hay ? "" : ": por grabar"),
        text: i.letra,
      }),
    ),
  );
}

// ---------- pestaña Coros ----------
function pintarCoros() {
  modoHimno(false);
  const coros = estado.himnos.filter(esCoral).sort(alfabetico);
  const lista = el("ul", { class: "tarjetas" });
  const resumen = el("p", { class: "resumen-voz" });
  function refrescar() {
    const v = miVoz();
    const conMia = coros.filter((h) => v && vozGrabada(h, v)).length;
    resumen.textContent = v
      ? `Tu voz (${v.toLowerCase()}) está grabada en ${conMia} de ` +
        `${coros.length} coros.`
      : "Elige tu voz para ver en qué coros ya está grabada tu parte.";
    lista.replaceChildren(
      ...coros.map((h) =>
        el(
          "li",
          {},
          el(
            "button",
            {
              class: "tarjeta",
              onclick: () => (location.hash = "#/coro/" + h.id),
            },
            el("strong", { class: "tarjeta-titulo", text: h.titulo }),
            puntosVoces(h),
            el("span", {
              class: "tarjeta-sub",
              text: !tieneCoro(h)
                ? "Por grabar"
                : v && vozGrabada(h, v)
                  ? "Tu voz está grabada"
                  : h.voces?.length
                    ? h.voces.map((x) => x.voz).join(" · ")
                    : "Solo el coro completo",
            }),
          ),
        ),
      ),
    );
  }
  refrescar();
  vista.replaceChildren(
    pestanas("coros"),
    el(
      "div",
      { class: "intro-especial coros" },
      el("h1", { text: "Coros" }),
      el("p", {
        text:
          "Cantos a tres o más voces, en tonos o con letras " +
          "distintas al mismo tiempo. " +
          "Elige tu voz y ensaya tu parte " +
          "sola, al frente o con todo el coro.",
      }),
    ),
    el("div", { class: "seccion" }, el("span", { text: "Mi voz" })),
    selectorVoz(refrescar),
    resumen,
    el(
      "div",
      { class: "seccion" },
      el("span", { text: `Coros · ${coros.length}` }),
      el("button", {
        class: "enlace",
        text: "Guardar sin internet",
        onclick: () => descargarAudios(coros.map((h) => h.id)),
      }),
    ),
    el(
      "p",
      { class: "leyenda" },
      el("span", { class: "punto hay", text: "♪" }),
      " grabado  ",
      el("span", { class: "punto", text: "S" }),
      " por grabar  ",
      el("span", { class: "punto hay mia", text: "T" }),
      " tu voz",
    ),
    lista,
  );
}

// ---------- mezclador de voces ----------
// Cada voz es un <audio> propio. Suenan juntas y se mantienen al mismo
// tiempo corrigiendo la que se adelante o se atrase. El volumen va por
// Web Audio (en el iPhone, audio.volume no hace nada). La velocidad
// lenta conserva el tono (preservesPitch): no desafina al ensayar.
function mezclador(h) {
  const pistas = CUERDAS.map((c) => ({
    ...c,
    grab: vozGrabada(h, c.voz),
    nivel: 1,
    mute: false,
  }));
  const hay = pistas.filter((p) => p.grab);
  let ctx = null;
  let listo = false;
  let separadas = false; // grabaciones de distinto largo: de a una
  let solo = null; // voz que suena sola, si hay
  let tramo = null; // { ini, fin } para repetir un pedazo
  let velocidad = 1;

  for (const p of hay) {
    p.audio = new Audio();
    p.audio.preload = "metadata";
    p.audio.preservesPitch = true;
    audios.add(p.audio);
  }
  const maestro = () =>
    (solo ? hay.find((p) => p.voz === solo) : hay.find(suena))?.audio ||
    hay[0].audio;
  const suena = (p) => (solo ? p.voz === solo : !p.mute && p.nivel > 0);

  async function preparar() {
    if (listo) return;
    listo = true;
    await Promise.all(
      hay.map(async (p) => {
        p.audio.src = await urlAudio(p.grab.archivo);
        await new Promise((ok) => {
          if (p.audio.readyState >= 1) ok();
          else
            p.audio.addEventListener("loadedmetadata", ok, {
              once: true,
            });
        });
      }),
    );
    const largos = hay.map((p) => p.audio.duration);
    separadas = Math.max(...largos) - Math.min(...largos) > 2;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      for (const p of hay) {
        p.gain = ctx.createGain();
        ctx.createMediaElementSource(p.audio).connect(p.gain);
        p.gain.connect(ctx.destination);
      }
    } catch (_) {
      ctx = null; // sin Web Audio: se usa audio.volume
    }
    if (separadas && !solo)
      solo = (hay.find((p) => p.voz === miVoz()) || hay[0]).voz;
    aplicar();
    pintar();
  }

  // Lleva el estado (mute, solo, nivel) a cada pista.
  function aplicar() {
    for (const p of hay) {
      const v = suena(p) ? p.nivel : 0;
      if (p.gain) p.gain.gain.value = v;
      else p.audio.volume = v;
      p.audio.playbackRate = velocidad;
      // Las separadas no suenan juntas: se pausan las demás.
      if (separadas && p.voz !== solo) p.audio.pause();
    }
  }
  const activas = () =>
    separadas ? hay.filter((p) => p.voz === solo) : hay;

  async function tocar() {
    await preparar();
    if (ctx?.state === "suspended") await ctx.resume();
    jugador.audio.pause();
    for (const a of audios)
      if (!hay.some((p) => p.audio === a)) a.pause();
    const t = maestro().currentTime;
    for (const p of activas()) {
      p.audio.currentTime = t;
      p.audio.play().catch(() => {});
    }
  }
  function pausar() {
    for (const p of hay) p.audio.pause();
  }
  const sonando = () => !maestro().paused;
  function ir(t) {
    for (const p of hay) p.audio.currentTime = t;
  }

  // ---- controles ----
  const play = el(
    "button",
    { class: "play grande", "aria-label": "Reproducir las voces" },
    icono(ICONO.play),
  );
  play.addEventListener("click", () =>
    sonando() ? pausar() : tocar(),
  );
  const barra = el("input", {
    type: "range",
    min: "0",
    max: "100",
    step: "0.1",
    value: "0",
    "aria-label": "Avance",
  });
  barra.addEventListener("input", async () => {
    await preparar();
    const d = maestro().duration;
    if (d) ir((barra.value / 100) * d);
  });
  const tAct = el("span", { text: "0:00" });
  const tTot = el("span", { text: "" });
  const marcaTramo = el("div", { class: "marca-tramo", hidden: "" });

  // El maestro marca el tiempo; las demás se corrigen si se desfasan.
  for (const p of hay) {
    p.audio.addEventListener("timeupdate", () => {
      if (p.audio !== maestro()) return;
      const t = p.audio.currentTime;
      const d = p.audio.duration || 0;
      tAct.textContent = minSeg(t);
      if (d) {
        tTot.textContent = minSeg(d);
        barra.value = (100 * t) / d;
      }
      if (tramo && t >= tramo.fin) ir(tramo.ini);
      if (!separadas)
        for (const o of hay)
          if (
            o !== p &&
            !o.audio.paused &&
            Math.abs(o.audio.currentTime - t) > 0.12
          )
            o.audio.currentTime = t;
    });
    p.audio.addEventListener("play", pintarPlay);
    p.audio.addEventListener("pause", pintarPlay);
    p.audio.addEventListener("ended", () => {
      if (p.audio === maestro()) {
        pausar();
        ir(0);
      }
    });
  }
  function pintarPlay() {
    const s = hay.some((p) => !p.audio.paused);
    play.replaceChildren(icono(s ? ICONO.pausa : ICONO.play));
    play.setAttribute(
      "aria-label",
      s ? "Pausar" : "Reproducir las voces",
    );
  }

  // Ajustes rápidos según «Mi voz».
  function ajuste(modo) {
    const v = miVoz();
    if (!v || !vozGrabada(h, v)) {
      if (modo !== "todas") {
        avisar(
          v
            ? "Tu voz todavía no está grabada en este coro"
            : "Primero elige tu voz arriba",
        );
        return;
      }
    }
    if (separadas && modo !== "sola") {
      avisar("Estas voces se grabaron por separado: suenan de a una");
      return;
    }
    const iba = sonando(); // antes de cambiar cuál es el maestro
    solo = modo === "sola" ? v : null;
    for (const p of hay) {
      p.mute = false;
      p.nivel = modo === "frente" ? (p.voz === v ? 1 : 0.25) : 1;
    }
    aplicar();
    if (iba) tocar();
    pintar();
  }
  const ajustes = el(
    "div",
    { class: "ajustes" },
    [
      ["sola", "Solo mi voz"],
      ["frente", "Mi voz al frente"],
      ["todas", "Todas iguales"],
    ].map(([k, t]) =>
      el("button", {
        class: "ajuste",
        "data-k": k,
        text: t,
        onclick: () => ajuste(k),
      }),
    ),
  );

  const velocidades = el(
    "div",
    { class: "velocidad", role: "group", "aria-label": "Velocidad" },
    el("span", { text: "Velocidad" }),
    [0.75, 0.9, 1].map((v) =>
      el("button", {
        class: "vel",
        "data-v": String(v),
        text: v === 1 ? "Normal" : v + "×",
        onclick: () => {
          velocidad = v;
          aplicar();
          pintar();
        },
      }),
    ),
  );

  const botonTramo = el("button", { class: "tramo-btn" });
  botonTramo.addEventListener("click", async () => {
    await preparar();
    const t = maestro().currentTime;
    if (!tramo) tramo = { ini: t, fin: Infinity };
    else if (tramo.fin === Infinity) {
      if (t - tramo.ini < 1)
        return avisar(
          "Deja sonar un poco más antes de marcar el final",
        );
      tramo.fin = t;
      ir(tramo.ini);
    } else tramo = null;
    pintar();
  });

  // Una fila por cuerda: silenciar, escuchar sola y volumen.
  const filas = el("div", { class: "filas-voz" });
  function fila(p) {
    if (!p.grab)
      return el(
        "div",
        { class: "fila-voz falta c-" + p.letra },
        el("span", { class: "cuerda-letra", text: p.letra }),
        el("span", { class: "fila-voz-nombre", text: p.voz }),
        el("small", { text: "por grabar" }),
      );
    const vol = el("input", {
      type: "range",
      min: "0",
      max: "1",
      step: "0.05",
      value: String(p.nivel),
      "aria-label": "Volumen de " + p.voz,
      disabled: separadas ? "" : null,
    });
    vol.addEventListener("input", () => {
      p.nivel = Number(vol.value);
      p.mute = false;
      aplicar();
      marcar();
    });
    const bMute = el("button", {
      class: "mini-btn",
      text: "Silenciar",
      disabled: separadas ? "" : null,
      onclick: () => {
        p.mute = !p.mute;
        aplicar();
        marcar();
      },
    });
    const bSolo = el("button", {
      class: "mini-btn",
      text: "Sola",
      onclick: async () => {
        const iba = sonando(); // antes de cambiar cuál es el maestro
        solo = solo === p.voz && !separadas ? null : p.voz;
        aplicar();
        if (iba) tocar();
        pintar();
      },
    });
    const caja = el(
      "div",
      {
        class:
          "fila-voz c-" + p.letra + (p.voz === miVoz() ? " mia" : ""),
      },
      el("span", { class: "cuerda-letra", text: p.letra }),
      el(
        "span",
        { class: "fila-voz-nombre" },
        el("strong", { text: p.voz }),
        p.voz === miVoz() ? el("small", { text: "tu voz" }) : null,
      ),
      vol,
      el("span", { class: "mini-btns" }, bSolo, bMute),
    );
    function marcar() {
      caja.classList.toggle("callada", !suena(p));
      bMute.setAttribute("aria-pressed", String(p.mute));
      bSolo.setAttribute("aria-pressed", String(solo === p.voz));
    }
    marcar();
    return caja;
  }

  const avisoSeparadas = el("p", {
    class: "nota",
    hidden: "",
    text:
      "Estas voces se grabaron por separado y no van al mismo " +
      "tiempo: " +
      "se escuchan de a una. Cuando el coro las grabe juntas, " +
      "se podrán " +
      "mezclar.",
  });

  function pintar() {
    filas.replaceChildren(...pistas.map(fila));
    avisoSeparadas.hidden = !separadas;
    velocidades
      .querySelectorAll(".vel")
      .forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String(Number(b.dataset.v) === velocidad),
        ),
      );
    ajustes.querySelectorAll(".ajuste").forEach((b) => {
      const k = b.dataset.k;
      const activo =
        k === "sola"
          ? solo && solo === miVoz()
          : k === "frente"
            ? !solo && hay.some((p) => p.nivel < 1)
            : !solo && hay.every((p) => p.nivel === 1 && !p.mute);
      b.setAttribute("aria-pressed", String(Boolean(activo)));
    });
    botonTramo.textContent = !tramo
      ? "Repetir un pedazo: marcar inicio"
      : tramo.fin === Infinity
        ? `Inicio en ${minSeg(tramo.ini)} · marcar final`
        : `Repitiendo ${minSeg(tramo.ini)}–${minSeg(tramo.fin)}` +
          " · quitar";
    botonTramo.setAttribute("aria-pressed", String(Boolean(tramo)));
    marcaTramo.hidden = !tramo || !maestro().duration;
    if (tramo && maestro().duration) {
      const d = maestro().duration;
      const fin = tramo.fin === Infinity ? d : tramo.fin;
      marcaTramo.style.left = (100 * tramo.ini) / d + "%";
      marcaTramo.style.width = (100 * (fin - tramo.ini)) / d + "%";
    }
  }
  pintar();

  return el(
    "section",
    { class: "mezclador" },
    el("h2", { text: "Ensayo por voces" }),
    el(
      "div",
      { class: "transporte" },
      play,
      el(
        "div",
        { class: "pista" },
        el("div", { class: "barra-tramo" }, marcaTramo, barra),
        el("div", { class: "tiempos" }, tAct, tTot),
      ),
    ),
    ajustes,
    filas,
    avisoSeparadas,
    velocidades,
    botonTramo,
  );
}

// ---------- un coro ----------
function pintarCoro(id) {
  const h = estado.porId.get(id);
  if (!h || !esCoral(h)) {
    location.hash = "#/coros";
    return;
  }
  modoHimno(true);
  const zona = el("div");
  // replaceChildren escribe «null» como texto: se filtran los vacíos.
  const armar = () =>
    zona.replaceChildren(
      ...[
        h.armonia
          ? el(
              "section",
              { class: "coro-completo" },
              el("h2", { text: "Coro completo" }),
              el("p", {
                class: "nota",
                text:
                  "Todas las voces juntas, como suena el día " +
                  "del culto.",
              }),
              reproductor(h.armonia.archivo, null),
            )
          : null,
        h.voces?.length
          ? mezclador(h)
          : el(
              "section",
              { class: "mezclador vacio-voces" },
              el("h2", { text: "Ensayo por voces" }),
              el("p", {
                class: "nota",
                text:
                  "Las voces por separado todavía no están grabadas. " +
                  "Cuando el coro las grabe, aquí cada uno podrá " +
                  "escuchar su parte sola o al frente.",
              }),
              el(
                "div",
                { class: "filas-voz" },
                CUERDAS.map((c) =>
                  el(
                    "div",
                    { class: "fila-voz falta c-" + c.letra },
                    el("span", {
                      class: "cuerda-letra",
                      text: c.letra,
                    }),
                    el("span", {
                      class: "fila-voz-nombre",
                      text: c.voz,
                    }),
                    el("small", { text: "por grabar" }),
                  ),
                ),
              ),
            ),
        h.melodia
          ? el(
              "p",
              { class: "nota" },
              "¿Quieres aprender primero la melodía? ",
              el("button", {
                class: "enlace",
                text: "Escúchala aquí",
                onclick: () => (location.hash = "#/himno/" + h.id),
              }),
            )
          : null,
      ].filter(Boolean),
    );
  armar();
  vista.replaceChildren(
    el(
      "article",
      { class: "himno especial-coro " + colorDe(h) },
      el(
        "div",
        { class: "cabeza" },
        el("span", { class: "etiqueta coro-et", text: "Coro" }),
        botonCorazon(h),
      ),
      el("h1", { text: h.titulo }),
      puntosVoces(h),
      el("div", { class: "seccion" }, el("span", { text: "Mi voz" })),
      selectorVoz(() => {
        detenerAudio();
        armar();
      }),
      zona,
      h.borrador
        ? el("p", {
            class: "borrador",
            text:
              "Letra en revisión: se tomó del audio " +
              "y puede tener algún error.",
          })
        : null,
      el("div", { class: "seccion" }, el("span", { text: "Letra" })),
      pintarLetra(h),
    ),
  );
  window.scrollTo(0, 0);
}

// ---------- dúos ----------
// Quién canta cada frase. En la letra, lo que va entre /barras/ se
// repite: en un dúo eso es el eco (lo cantan los varones y lo responden
// las mujeres). Una línea puede marcarse a mano con «V:», «M:» o «T:».
const PARTES_DUO = {
  V: { nombre: "Varones", clase: "v" },
  M: { nombre: "Mujeres", clase: "m" },
  T: { nombre: "Todos", clase: "t" },
};
const miParteDuo = () => {
  const p = leer("himnario-duo-parte");
  return p === "V" || p === "M" ? p : null;
};
function frasesDuo(linea) {
  const marca = linea.match(/^([VMT]):\s*(.*)$/);
  if (marca) return [{ quien: marca[1], texto: marca[2] }];
  const frases = [];
  let resto = linea;
  const re = /\/([^/]+)\//g;
  let m;
  let ultimo = 0;
  while ((m = re.exec(linea))) {
    const antes = linea.slice(ultimo, m.index).trim();
    if (antes) frases.push({ quien: "T", texto: antes });
    frases.push({ quien: "V", texto: m[1].trim() });
    frases.push({ quien: "M", texto: m[1].trim(), eco: true });
    ultimo = re.lastIndex;
  }
  resto = linea.slice(ultimo).trim();
  if (resto) frases.push({ quien: "T", texto: resto });
  return frases;
}
// Recorre el canto en el orden en que se canta (sin repetir coros).
function bloquesDuo(h) {
  const vistos = new Set();
  const bloques = [];
  for (const item of h.orden) {
    const clave = item.split("*")[0];
    if (vistos.has(clave) || !h.partes[clave]) continue;
    vistos.add(clave);
    bloques.push({
      coro: clave.startsWith("c"),
      frases: h.partes[clave].flatMap(frasesDuo),
    });
  }
  return bloques;
}
const tieneEco = (h) =>
  bloquesDuo(h).some((b) => b.frases.some((f) => f.quien !== "T"));

function selectorParte(alCambiar) {
  const caja = el("div", {
    class: "parte-duo",
    role: "radiogroup",
    "aria-label": "Yo canto con",
  });
  const pintar = () =>
    caja
      .querySelectorAll("button")
      .forEach((b) =>
        b.setAttribute(
          "aria-checked",
          String(b.dataset.p === miParteDuo()),
        ),
      );
  for (const k of ["V", "M"])
    caja.append(
      el(
        "button",
        {
          class: "lado " + PARTES_DUO[k].clase,
          role: "radio",
          "data-p": k,
          onclick: () => {
            guardar("himnario-duo-parte", miParteDuo() === k ? "" : k);
            pintar();
            alCambiar?.();
          },
        },
        el("strong", { text: PARTES_DUO[k].nombre }),
        el("small", {
          text: k === "V" ? "Empiezan cada frase" : "Responden el eco",
        }),
      ),
    );
  pintar();
  return caja;
}

function pintarDuos() {
  modoHimno(false);
  const duos = estado.himnos.filter(esDuo).sort(alfabetico);
  const lista = el("ul", { class: "tarjetas" });
  function refrescar() {
    lista.replaceChildren(
      ...duos.map((h) => {
        const ej = bloquesDuo(h)
          .flatMap((b) => b.frases)
          .find((f) => f.quien === "V");
        return el(
          "li",
          {},
          el(
            "button",
            {
              class: "tarjeta",
              onclick: () => (location.hash = "#/duo/" + h.id),
            },
            el("strong", { class: "tarjeta-titulo", text: h.titulo }),
            ej
              ? el(
                  "span",
                  { class: "eco-mini" },
                  el("span", { class: "burbuja v", text: ej.texto }),
                  el("span", { class: "burbuja m", text: ej.texto }),
                )
              : el("span", {
                  class: "tarjeta-sub",
                  text: "Falta marcar quién canta cada frase",
                }),
            el("span", {
              class: "tarjeta-sub",
              text: tieneAudio(h) ? "Con audio" : "Solo letra",
            }),
          ),
        );
      }),
    );
  }
  refrescar();
  vista.replaceChildren(
    pestanas("duos"),
    el(
      "div",
      { class: "intro-especial duos" },
      el("h1", { text: "Dúos" }),
      el("p", {
        text:
          "Cantos en eco: los varones cantan una frase y las mujeres " +
          "la responden. Elige con quién cantas y la app te " +
          "marca tu parte.",
      }),
    ),
    el(
      "div",
      { class: "seccion" },
      el("span", { text: "Yo canto con" }),
    ),
    selectorParte(refrescar),
    el(
      "div",
      { class: "seccion" },
      el("span", { text: `Dúos · ${duos.length}` }),
    ),
    lista,
  );
}

function pintarDuo(id) {
  const h = estado.porId.get(id);
  if (!h || !esDuo(h)) {
    location.hash = "#/duos";
    return;
  }
  modoHimno(true);
  let ocultar = leer("himnario-duo-ocultar") === "1";
  const letra = el("div", { class: "conversacion" });
  const conteo = el("p", { class: "nota" });
  const bOcultar = el("button", {
    class: "ajuste",
    onclick: () => {
      ocultar = !ocultar;
      guardar("himnario-duo-ocultar", ocultar ? "1" : "0");
      pintar();
    },
  });

  function pintar() {
    const mia = miParteDuo();
    const bloques = bloquesDuo(h);
    let mias = 0;
    letra.replaceChildren(
      ...bloques.map((b) =>
        el(
          "div",
          { class: "bloque-duo" + (b.coro ? " coro" : "") },
          b.coro
            ? el("span", { class: "coro-et", text: "Coro" })
            : null,
          b.frases.map((f) => {
            const esMia = mia && (f.quien === mia || f.quien === "T");
            if (mia && f.quien === mia) mias++;
            const tapada = ocultar && mia && f.quien === mia;
            const burbuja = el(
              "button",
              {
                class:
                  "burbuja " +
                  PARTES_DUO[f.quien].clase +
                  (mia ? (esMia ? " mia" : " otra") : "") +
                  (tapada ? " tapada" : ""),
                "aria-label":
                  PARTES_DUO[f.quien].nombre + ": " + f.texto,
                onclick: (e) =>
                  e.currentTarget.classList.remove("tapada"),
              },
              el("small", {
                text:
                  PARTES_DUO[f.quien].nombre + (f.eco ? " · eco" : ""),
              }),
              el("span", { text: f.texto }),
            );
            return burbuja;
          }),
        ),
      ),
    );
    conteo.textContent = !tieneEco(h)
      ? "Este dúo todavía no tiene marcado quién canta cada frase: " +
        "por ahora se muestra todo como «Todos»."
      : mia
        ? `Te tocan ${mias} frases solas; ` +
          "las de «Todos» las cantan juntos."
        : "Elige arriba con quién cantas para resaltar tu parte.";
    bOcultar.textContent = ocultar
      ? "Mostrar mi parte"
      : "Practicar: tapar mi parte";
    bOcultar.setAttribute("aria-pressed", String(ocultar));
    bOcultar.disabled = !mia || !tieneEco(h);
  }
  pintar();

  vista.replaceChildren(
    el(
      "article",
      { class: "himno especial-duo " + colorDe(h) },
      el(
        "div",
        { class: "cabeza" },
        el("span", { class: "etiqueta duo-et", text: "Dúo" }),
        botonCorazon(h),
      ),
      el("h1", { text: h.titulo }),
      bloqueAudio(h),
      el(
        "div",
        { class: "seccion" },
        el("span", { text: "Yo canto con" }),
      ),
      selectorParte(pintar),
      el("div", { class: "ajustes" }, bOcultar),
      conteo,
      h.borrador
        ? el("p", {
            class: "borrador",
            text:
              "Letra en revisión: se tomó del audio " +
              "y puede tener algún error.",
          })
        : null,
      letra,
      el(
        "p",
        { class: "nota" },
        el("button", {
          class: "enlace",
          text: "Ver la letra normal",
          onclick: () => (location.hash = "#/himno/" + h.id),
        }),
      ),
    ),
  );
  window.scrollTo(0, 0);
}
