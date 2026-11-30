"use strict";
// Himnario Iglesia de Cristo — prototipo PWA.
// Todo el texto se inserta con textContent (nunca innerHTML con datos):
// así la letra jamás se ejecuta como código.

const $ = (sel) => document.querySelector(sel);
const vista = $("#vista");
const estado = {
  himnos: [],
  porId: new Map(),
  categorias: {},
  congregacion: { hoy: [] },
  filtro: null,
  division: null, // "alabanza", "adoracion" o null (todos)
  busqueda: "",
};

// ---------- utilidades ----------
function el(etiqueta, props = {}, ...hijos) {
  const n = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false)
      n.setAttribute(k, v === true ? "" : v);
  }
  for (const h of hijos.flat(Infinity)) if (h) n.append(h);
  return n;
}
function icono(d) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}
const ICONO = {
  nota:
    "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" +
    "m11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  play: "M7 4v16l13-8z",
  pausa: "M6 4h4v16H6zM14 4h4v16h-4z",
  lupa: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.3-4.3",
  // Corazón, flechas y triángulos dibujados aquí a mano: sin derechos.
  corazon:
    "M12 20s-7.5-4.6-9.3-9.2A5 5 0 0 1 12 6.3a5 5 0 0 1 " +
    "9.3 4.5C19.5 15.4 12 20 12 20z",
  anterior: "M18 5 8 12l10 7zM6 5v14",
  siguiente: "M6 5l10 7-10 7zM18 5v14",
  aleatorio: "M3 7h4l10 10h4M3 17h4l10-10h4M18 4l3 3-3 3M18 14l3 3-3 3",
  repetir: "M4 11V9a3 3 0 0 1 3-3h13l-3-3M20 13v2a3 3 0 0 1-3 3H4l3 3",
  agregar: "M12 5v14M5 12h14",
  quitar: "M6 6l12 12M18 6 6 18",
};
// Quita tildes y mayúsculas para que «cuan» encuentre «Cuán».
const normal = (t) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const colorDe = (h) =>
  "c-" + (estado.categorias[h.categoria]?.color || "dorado");
function minSeg(s) {
  if (!isFinite(s)) return "0:00";
  const min = Math.floor(s / 60);
  const seg = String(Math.floor(s % 60)).padStart(2, "0");
  return `${min}:${seg}`;
}

function avisar(texto) {
  const a = $("#aviso");
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => (a.hidden = true), 2600);
}
function guardar(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch (_) {}
}
function leer(clave) {
  try {
    return localStorage.getItem(clave);
  } catch (_) {
    return null;
  }
}

// ---------- audio: se guarda en el celular al escucharlo ----------
const CACHE_AUDIOS = "himnario-audios-v1";
async function urlAudio(ruta) {
  try {
    const cache = await caches.open(CACHE_AUDIOS);
    let resp = await cache.match(ruta);
    if (!resp) {
      resp = await fetch(ruta);
      if (!resp.ok) throw new Error("audio no disponible");
      await cache.put(ruta, resp.clone());
    }
    return URL.createObjectURL(await resp.blob());
  } catch (_) {
    // Sin Cache API (p. ej. un navegador viejo): se reproduce directo.
    return ruta;
  }
}
// Todos los archivos de audio de un canto: el general y las voces.
const archivosDe = (h) =>
  [
    h.audio?.archivo,
    h.audio2?.archivo,
    ...(h.voces || []).map((v) => v.archivo),
  ].filter(Boolean);
// Coro: tres o más voces con tonos o letras distintas (soprano,
// contralto, tenor y bajo). Dúo: canto en eco, los varones cantan una
// frase y las mujeres la responden (como Padre Dios).
const esCoral = (h) => Boolean(h.coral || h.voces);
const esDuo = (h) => Boolean(h.duo);
// Los cantos «ambas» (semis) cuentan como alabanza y como adoración.
const enDivision = (h, k) =>
  !k || h.categoria === k || h.categoria === "ambas";
const nombreCat = (h) => estado.categorias[h.categoria]?.nombre || "";
// Sin números: la iglesia pidió ordenar por orden alfabético. Se ignoran
// los signos iniciales (¡, ¿, «) y las tildes.
const claveAlfa = (t) =>
  normal(t).replace(/^[^a-z0-9ñ]+/, "");
const alfabetico = (a, b) =>
  claveAlfa(a.titulo).localeCompare(claveAlfa(b.titulo), "es");
const inicial = (h) => claveAlfa(h.titulo).charAt(0).toUpperCase() || "#";
async function descargarAudios(ids) {
  const rutas = ids.flatMap((id) => {
    const h = estado.porId.get(id);
    return h ? archivosDe(h) : [];
  });
  let ok = 0;
  avisar("Guardando " + rutas.length + " audios…");
  const cache = await caches.open(CACHE_AUDIOS);
  for (const ruta of rutas) {
    try {
      if (!(await cache.match(ruta))) {
        const r = await fetch(ruta);
        if (r.ok) await cache.put(ruta, r);
        else continue;
      }
      ok++;
    } catch (_) {}
  }
  avisar(
    ok === rutas.length
      ? "Listo: estos audios ya se escuchan sin internet"
      : "Algunos audios no se pudieron bajar",
  );
}

// ---------- pantalla de inicio ----------
function filaHimno(h) {
  return el(
    "li",
    {},
    el(
      "button",
      {
        class: "fila " + colorDe(h),
        onclick: () => (location.hash = "#/himno/" + h.id),
      },
      el(
        "span",
        { class: "num", "aria-hidden": "true" },
        icono(ICONO.nota),
      ),
      el(
        "span",
        {},
        el("div", { class: "fila-titulo", text: h.titulo }),
        el("div", {
          class: "fila-sub",
          text: nombreCat(h),
        }),
      ),
      // Marca visible: si el canto se puede escuchar o solo trae letra.
      tieneAudio(h)
        ? el(
            "span",
            { class: "marca-audio" },
            icono(ICONO.nota),
            el("span", {
              text: esDuo(h) ? "Dúo" : esCoral(h) ? "Coral" : "Audio",
            }),
          )
        : el("span", { class: "marca-letra", text: "Solo letra" }),
    ),
  );
}

// Filtros que no son categorías: por lo que tiene el canto.
const tieneAudio = (h) => Boolean(h.audio || h.voces);
const FILTROS_AUDIO = {
  "@fav": "♥ Favoritos",
  "@audio": "Con audio",
  "@letra": "Solo letra",
};
function pasaFiltro(h, f) {
  if (!f) return true;
  if (f === "@fav") return favoritos.has(h.id);
  if (f === "@audio") return tieneAudio(h);
  return !tieneAudio(h); // "@letra"
}

function coincide(h, q) {
  if (!q) return true;
  const texto = normal(
    h.titulo + " " + Object.values(h.partes).flat().join(" "),
  );
  return normal(q)
    .split(/\s+/)
    .every((p) => texto.includes(p));
}

function pintarInicio() {
  modoHimno(false);
  const listaHoy = el("ul", { class: "lista" });
  const listaTodos = el("ul", { class: "lista" });
  const hoyBloque = el(
    "section",
    {},
    el(
      "div",
      { class: "seccion" },
      el("span", { text: "Cantos de hoy" }),
      el("button", {
        class: "enlace",
        text: "Guardar para escuchar sin internet",
        onclick: () => descargarAudios(estado.congregacion.hoy),
      }),
    ),
    listaHoy,
  );
  const tituloTodos = el(
    "div",
    { class: "seccion" },
    el("span", { text: "Todos los cantos" }),
    el("span", { class: "cuenta" }),
  );

  // Un separador con la letra cada vez que cambia la inicial, como en
  // un índice alfabético.
  function conLetras(cantos) {
    let antes = "";
    return cantos.flatMap((h) => {
      const l = inicial(h);
      const filas = l !== antes
        ? [el("li", { class: "letra-sep", text: l }), filaHimno(h)]
        : [filaHimno(h)];
      antes = l;
      return filas;
    });
  }
  function refrescar() {
    const q = estado.busqueda.trim();
    const visibles = estado.himnos
      .filter((h) => enDivision(h, estado.division))
      .filter((h) => pasaFiltro(h, estado.filtro))
      .filter((h) => coincide(h, q))
      .sort(alfabetico);
    hoyBloque.hidden = Boolean(q || estado.filtro || estado.division);
    tituloTodos.lastChild.textContent = String(visibles.length);
    listaHoy.replaceChildren(
      ...estado.congregacion.hoy
        .map((id) => estado.porId.get(id))
        .filter(Boolean)
        .map(filaHimno),
    );
    listaTodos.replaceChildren(
      ...(visibles.length
        ? conLetras(visibles)
        : [
            el("li", {
              class: "vacio",
              text: "No hay cantos con esa búsqueda",
            }),
          ]),
    );
  }

  const entrada = el("input", {
    type: "search",
    placeholder: "Buscar por título o por una frase",
    "aria-label": "Buscar canto",
    value: estado.busqueda,
    oninput: (e) => {
      estado.busqueda = e.target.value;
      refrescar();
    },
  });
  const filtros = el(
    "div",
    {
      class: "filtros",
      role: "group",
      "aria-label": "Filtrar por tipo",
    },
    el("button", {
      class: "filtro",
      "aria-pressed": String(!estado.filtro),
      text: "Todos",
      onclick: () => elegir(null),
    }),
    Object.entries(FILTROS_AUDIO).map(([k, nombre]) =>
      el("button", {
        class: "filtro",
        "data-cat": k,
        "aria-pressed": String(estado.filtro === k),
        text:
          nombre +
          ` (${estado.himnos.filter((h) => pasaFiltro(h, k)).length})`,
        onclick: () => elegir(k),
      }),
    ),
  );
  // División principal: Alabanza | Adoración. Va aparte de los filtros
  // de audio para poder combinarlos («adoración con audio»).
  const division = el(
    "div",
    { class: "division", role: "group", "aria-label": "División" },
    [["", { nombre: "Todos", color: "" }]]
      .concat(
        Object.entries(estado.categorias).filter(([k]) => k !== "ambas"),
      )
      .map(([k, c]) => {
        const n = estado.himnos.filter((h) => enDivision(h, k)).length;
        return el(
          "button",
          {
            class: "div-btn" + (c.color ? " c-" + c.color : ""),
            "data-div": k,
            "aria-pressed": String((estado.division || "") === k),
            onclick: () => dividir(k || null),
          },
          el("span", { text: c.nombre }),
          el("small", { text: String(n) }),
        );
      }),
  );
  function dividir(k) {
    estado.division = k;
    division
      .querySelectorAll(".div-btn")
      .forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String(b.dataset.div === (k || "")),
        ),
      );
    refrescar();
  }
  function elegir(k) {
    estado.filtro = estado.filtro === k ? null : k;
    filtros
      .querySelectorAll(".filtro")
      .forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String((b.dataset.cat || null) === estado.filtro),
        ),
      );
    refrescar();
  }

  vista.replaceChildren(
    pestanas("himnario"),
    division,
    el("div", { class: "buscador" }, icono(ICONO.lupa), entrada),
    filtros,
    hoyBloque,
    tituloTodos,
    listaTodos,
  );
  refrescar();
}

// ---------- pestañas: Himnario | Dúo y coros | Escuchar ----------
function pestanas(activa) {
  const boton = (clave, texto, hash) =>
    el("button", {
      class: "pestana",
      role: "tab",
      "aria-selected": String(activa === clave),
      text: texto,
      onclick: () => (location.hash = hash),
    });
  return el(
    "nav",
    { class: "pestanas", role: "tablist", "aria-label": "Secciones" },
    boton("himnario", "Himnario", ""),
    boton("coral", "Dúo y coros", "#/coral"),
    boton("escuchar", "Escuchar", "#/escuchar"),
  );
}

// ---------- favoritos ----------
// Un Set de ids: saber si un canto es favorito es O(1). Se guarda en el
// celular como arreglo (localStorage solo guarda texto).
const favoritos = new Set(
  (() => {
    try {
      return JSON.parse(leer("himnario-favoritos")) || [];
    } catch (_) {
      return [];
    }
  })(),
);
function alternarFavorito(id) {
  if (favoritos.has(id)) favoritos.delete(id);
  else favoritos.add(id);
  guardar("himnario-favoritos", JSON.stringify([...favoritos]));
  return favoritos.has(id);
}
function botonCorazon(h, alCambiar) {
  const b = el(
    "button",
    { class: "corazon", "aria-label": "Favorito: " + h.titulo },
    icono(ICONO.corazon),
  );
  const pintar = () =>
    b.setAttribute("aria-pressed", String(favoritos.has(h.id)));
  pintar();
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    const ahora = alternarFavorito(h.id);
    pintar();
    avisar(ahora ? "Agregado a favoritos" : "Quitado de favoritos");
    alCambiar?.();
  });
  return b;
}

// ---------- reproductor de lista (sigue al cambiar de vista) ---
const audioPrincipal = (h) => h.audio?.archivo || null;
const conAudio = () =>
  estado.himnos.filter(audioPrincipal).sort(alfabetico);
const FUENTES = {
  todos: { nombre: "Todos los audios", lista: conAudio },
  favoritos: {
    nombre: "Favoritos",
    lista: () => conAudio().filter((h) => favoritos.has(h.id)),
  },
  alabanza: {
    nombre: "Alabanza",
    lista: () => conAudio().filter((h) => enDivision(h, "alabanza")),
  },
  adoracion: {
    nombre: "Adoración",
    lista: () => conAudio().filter((h) => enDivision(h, "adoracion")),
  },
  coral: {
    nombre: "Dúo y coros",
    lista: () => conAudio().filter((h) => esCoral(h) || esDuo(h)),
  },
};
const MODOS_REPETIR = ["no", "todo", "uno"];
const jugador = {
  audio: new Audio(),
  lista: new ListaReproduccion(),
  fuente: null,
  aleatorio: leer("himnario-aleatorio") === "1",
  repetir: MODOS_REPETIR.includes(leer("himnario-repetir"))
    ? leer("himnario-repetir")
    : "no",
  get actual() {
    return this.lista.actual?.valor || null;
  },
};
jugador.lista.setCircular(jugador.repetir === "todo");

async function sonar(h) {
  if (!h) return;
  const viejo = jugador.audio.src;
  jugador.audio.src = await urlAudio(audioPrincipal(h));
  if (viejo.startsWith("blob:")) URL.revokeObjectURL(viejo);
  jugador.audio.play().catch(() => avisar("No se pudo reproducir"));
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: h.titulo,
      artist: "Himnario Iglesia de Cristo",
      artwork: [
        {
          src: "iconos/icono-512.png",
          sizes: "512x512",
          type: "image/png",
        },
      ],
    });
  }
  refrescarJugador();
}

function reproducirFuente(clave, desde = null) {
  const himnos = FUENTES[clave].lista();
  if (!himnos.length) {
    avisar(
      clave === "favoritos"
        ? "Marca con el corazón los cantos que tienen audio"
        : "No hay cantos con audio",
    );
    return;
  }
  jugador.fuente = clave;
  let inicio = desde ? himnos.indexOf(desde) : 0;
  if (jugador.aleatorio && !desde)
    inicio = Math.floor(Math.random() * himnos.length);
  jugador.lista.cargar(himnos, Math.max(0, inicio));
  if (jugador.aleatorio) jugador.lista.barajar();
  sonar(jugador.actual);
}

function siguienteCanto() {
  const h = jugador.lista.siguiente();
  if (h) sonar(h);
  else refrescarJugador(); // se acabó la lista
}
function cantoAnterior() {
  // Como en cualquier reproductor: si ya avanzó, vuelve al inicio.
  if (jugador.audio.currentTime > 3 || !jugador.lista.actual?.ant) {
    jugador.audio.currentTime = 0;
    return;
  }
  sonar(jugador.lista.anterior());
}
function alternarPausa() {
  if (!jugador.actual) return reproducirFuente("todos");
  if (jugador.audio.paused) jugador.audio.play().catch(() => {});
  else jugador.audio.pause();
}
function alternarAleatorio() {
  jugador.aleatorio = !jugador.aleatorio;
  guardar("himnario-aleatorio", jugador.aleatorio ? "1" : "0");
  if (jugador.lista.tamano) {
    if (jugador.aleatorio) jugador.lista.barajar();
    else jugador.lista.ordenar();
  }
  avisar(
    jugador.aleatorio ? "Aleatorio activado" : "Aleatorio apagado",
  );
  refrescarJugador();
}
function cambiarRepetir() {
  const i = MODOS_REPETIR.indexOf(jugador.repetir);
  jugador.repetir = MODOS_REPETIR[(i + 1) % MODOS_REPETIR.length];
  guardar("himnario-repetir", jugador.repetir);
  jugador.lista.setCircular(jugador.repetir === "todo");
  avisar(
    {
      no: "Sin repetir",
      todo: "Repetir toda la lista",
      uno: "Repetir este canto",
    }[jugador.repetir],
  );
  refrescarJugador();
}
function agregarALista(h) {
  if (!audioPrincipal(h)) return;
  const yaEsta = jugador.lista.toArray().includes(h);
  if (yaEsta) jugador.lista.quitar((v) => v === h);
  const vacia = !jugador.actual;
  jugador.lista.insertarDespues(h);
  if (vacia) sonar(jugador.actual);
  else avisar("Sonará a continuación");
  refrescarJugador();
}

jugador.audio.addEventListener("ended", () => {
  if (jugador.repetir === "uno") {
    jugador.audio.currentTime = 0;
    jugador.audio.play().catch(() => {});
  } else siguienteCanto();
});
jugador.audio.addEventListener("play", () => {
  for (const a of audios) a.pause(); // calla los de la página
  refrescarJugador();
});
jugador.audio.addEventListener("pause", () => refrescarJugador());
jugador.audio.addEventListener("timeupdate", () => pintarAvance());
if ("mediaSession" in navigator) {
  // Botones de la pantalla bloqueada y de los audífonos.
  const ms = navigator.mediaSession;
  ms.setActionHandler("play", () => jugador.audio.play());
  ms.setActionHandler("pause", () => jugador.audio.pause());
  ms.setActionHandler("previoustrack", cantoAnterior);
  ms.setActionHandler("nexttrack", siguienteCanto);
}

// Botón con icono para los controles.
function control(nombre, etiqueta, accion, extra = {}) {
  return el(
    "button",
    {
      class: "ctrl",
      "aria-label": etiqueta,
      onclick: accion,
      ...extra,
    },
    icono(ICONO[nombre]),
  );
}

// Barra fija de abajo: aparece en todas las vistas mientras hay lista.
const barraJugador = el("div", {
  class: "mini",
  role: "region",
  "aria-label": "Reproductor",
  hidden: true,
});
document.body.append(barraJugador);
const avanceMini = el("div", { class: "mini-avance" });

function pintarAvance() {
  const a = jugador.audio;
  const pct = a.duration ? (100 * a.currentTime) / a.duration : 0;
  avanceMini.style.width = pct + "%";
  const grande = document.querySelector("#avance-grande");
  if (grande && a.duration) {
    grande.value = pct;
    document.querySelector("#t-actual").textContent = minSeg(
      a.currentTime,
    );
    document.querySelector("#t-total").textContent = minSeg(a.duration);
  }
}

function botonPausa(clase) {
  const sonando = !jugador.audio.paused;
  return el(
    "button",
    {
      class: clase,
      "aria-label": sonando ? "Pausar" : "Reproducir",
      onclick: alternarPausa,
    },
    icono(sonando ? ICONO.pausa : ICONO.play),
  );
}

function refrescarJugador() {
  const h = jugador.actual;
  // En la pestaña Escuchar ya están los controles grandes.
  const visible = Boolean(h) && location.hash !== "#/escuchar";
  barraJugador.hidden = !visible;
  document.body.classList.toggle("con-mini", visible);
  if (h) {
    barraJugador.className = "mini " + colorDe(h);
    barraJugador.replaceChildren(
      avanceMini,
      el(
        "button",
        {
          class: "mini-titulo",
          onclick: () => (location.hash = "#/escuchar"),
        },
        el("span", { text: h.titulo }),
        el("small", {
          text: jugador.fuente
            ? FUENTES[jugador.fuente].nombre
            : "Lista de reproducción",
        }),
      ),
      control("anterior", "Anterior", cantoAnterior),
      botonPausa("mini-play"),
      control("siguiente", "Siguiente", siguienteCanto),
    );
  }
  if (location.hash === "#/escuchar") pintarEscuchar(true);
}

// ---------- pestaña Escuchar ----------
function pintarEscuchar(soloRefrescar = false) {
  const y = window.scrollY;
  modoHimno(false);
  const h = jugador.actual;
  const ahora = h
    ? el(
        "section",
        { class: "ahora " + colorDe(h) },
        el("div", { class: "ahora-et", text: "Suena ahora" }),
        el(
          "div",
          { class: "ahora-cabeza" },
          el("button", {
            class: "ahora-titulo",
            text: h.titulo,
            onclick: () => (location.hash = "#/himno/" + h.id),
          }),
          botonCorazon(h, () => refrescarJugador()),
        ),
        el("input", {
          id: "avance-grande",
          type: "range",
          min: "0",
          max: "100",
          step: "0.1",
          value: "0",
          "aria-label": "Avance del canto",
          oninput: (e) => {
            const a = jugador.audio;
            if (a.duration)
              a.currentTime = (e.target.value / 100) * a.duration;
          },
        }),
        el(
          "div",
          { class: "tiempos" },
          el("span", { id: "t-actual", text: "0:00" }),
          el("span", { id: "t-total", text: "" }),
        ),
        el(
          "div",
          { class: "controles" },
          control("aleatorio", "Aleatorio", alternarAleatorio, {
            "aria-pressed": String(jugador.aleatorio),
          }),
          control("anterior", "Anterior", cantoAnterior),
          botonPausa("play grande"),
          control("siguiente", "Siguiente", siguienteCanto),
          el(
            "button",
            {
              class: "ctrl repetir",
              "aria-label": "Repetir: " + jugador.repetir,
              "aria-pressed": String(jugador.repetir !== "no"),
              onclick: cambiarRepetir,
            },
            icono(ICONO.repetir),
            jugador.repetir === "uno"
              ? el("span", { class: "uno", text: "1" })
              : null,
          ),
        ),
      )
    : el("p", {
        class: "vacio",
        text: "Elige qué escuchar: los cantos suenan uno tras otro.",
      });

  const fuentes = el(
    "div",
    { class: "fuentes" },
    Object.entries(FUENTES).map(([k, f]) =>
      el(
        "button",
        {
          class: "fuente" + (jugador.fuente === k ? " activa" : ""),
          onclick: () => reproducirFuente(k),
        },
        k === "favoritos" ? icono(ICONO.corazon) : icono(ICONO.play),
        el("span", { text: f.nombre }),
        el("small", { text: String(f.lista().length) }),
      ),
    ),
  );

  const enCola = jugador.lista.toArray();
  const cola = el(
    "ol",
    { class: "cola" },
    enCola.map((c, i) =>
      el(
        "li",
        {
          class: colorDe(c) + (c === h ? " sonando" : ""),
        },
        el(
          "button",
          {
            class: "cola-titulo",
            onclick: () => sonar(jugador.lista.irA((v) => v === c)),
          },
          el("span", { class: "cola-num", text: String(i + 1) }),
          el("span", { text: c.titulo }),
        ),
        botonCorazon(c),
        control("quitar", "Quitar de la lista", () => {
          const eraActual = c === h;
          jugador.lista.quitar((v) => v === c);
          if (eraActual) {
            if (jugador.actual) sonar(jugador.actual);
            else jugador.audio.pause();
          }
          refrescarJugador();
        }),
      ),
    ),
  );

  vista.replaceChildren(
    pestanas("escuchar"),
    ahora,
    el("div", { class: "seccion" }, el("span", { text: "Escuchar" })),
    fuentes,
    enCola.length
      ? el(
          "div",
          { class: "seccion" },
          el("span", {
            text:
              "Lista de reproducción · " +
              enCola.length +
              (jugador.aleatorio ? " · en aleatorio" : ""),
          }),
        )
      : null,
    cola,
  );
  pintarAvance();
  if (soloRefrescar) window.scrollTo(0, y);
}

// ---------- pestaña Dúo y coros ----------
// Dos apartados, en orden alfabético: los dúos (cantos en eco) y los
// coros (tres o más voces), con cada voz por separado para ensayar.
function pintarCoral() {
  modoHimno(false);
  const deCoral = estado.himnos.filter(esCoral).sort(alfabetico);
  const deDuo = estado.himnos.filter(esDuo).sort(alfabetico);
  const apartado = (titulo, explica, cantos, vacio) => [
    el(
      "div",
      { class: "seccion" },
      el("span", { text: `${titulo} · ${cantos.length}` }),
      cantos.some(tieneAudio)
        ? el("button", {
            class: "enlace",
            text: "Guardar sin internet",
            onclick: () => descargarAudios(cantos.map((h) => h.id)),
          })
        : null,
    ),
    el("p", { class: "explica", text: explica }),
    el(
      "ul",
      { class: "lista" },
      cantos.length
        ? cantos.map(fila)
        : el("li", { class: "vacio", text: vacio }),
    ),
  ];
  // En los coros, la fila dice qué voces ya están grabadas.
  const fila = (h) => {
    const li = filaHimno(h);
    if (esCoral(h)) {
      const hay = [...pistasCoro(h)]
        .filter(([c, a]) => a && c !== "Melodía")
        .map(([c]) => c);
      li.querySelector(".fila-sub").textContent = hay.length
        ? hay.join(" · ")
        : "Voces por grabar";
    }
    return li;
  };
  vista.replaceChildren(
    pestanas("coral"),
    el(
      "div",
      { class: "coral-intro" },
      el("h1", { text: "Dúo y coros" }),
      el("p", {
        text:
          "Cantos en los que las voces se dividen. Cada coro trae " +
          "su armonía completa y, cuando ya están grabadas, la voz " +
          "de soprano, contralto, tenor y bajo por separado.",
      }),
    ),
    ...apartado(
      "Dúos",
      "Cantos en eco: los varones cantan una frase y las mujeres " +
        "la responden.",
      deDuo,
      "Todavía no hay dúos.",
    ),
    ...apartado(
      "Coros",
      "Tres o más voces cantando en tonos distintos o con letras " +
        "distintas al mismo tiempo.",
      deCoral,
      "Todavía no hay coros.",
    ),
  );
}

// ---------- pantalla de un himno ----------
// Puede haber varios reproductores (general + una voz por cuerda);
// solo suena uno a la vez.
const audios = new Set();
function detenerAudio() {
  for (const a of audios) {
    a.pause();
    if (a.src.startsWith("blob:")) URL.revokeObjectURL(a.src);
  }
  audios.clear();
}

function reproductor(archivo, etiqueta) {
  const audio = new Audio();
  audio.preload = "metadata";
  audios.add(audio);
  let cargado = false;
  const boton = el(
    "button",
    {
      class: "play",
      "aria-label": "Reproducir" + (etiqueta ? " " + etiqueta : ""),
    },
    icono(ICONO.play),
  );
  const barra = el("input", {
    type: "range",
    min: "0",
    max: "100",
    step: "0.1",
    value: "0",
    "aria-label": "Avance del audio",
  });
  const tActual = el("span", { text: "0:00" });
  const tTotal = el("span", { text: "" });

  boton.addEventListener("click", async () => {
    if (!cargado) {
      audio.src = await urlAudio(archivo);
      cargado = true;
    }
    if (audio.paused)
      audio
        .play()
        .catch(() => avisar("No se pudo reproducir el audio"));
    else audio.pause();
  });
  audio.addEventListener("play", () => {
    for (const otro of audios) if (otro !== audio) otro.pause();
    jugador.audio.pause(); // la lista se calla mientras suena este
    boton.replaceChildren(icono(ICONO.pausa));
    boton.setAttribute("aria-label", "Pausar");
  });
  audio.addEventListener("pause", () => {
    boton.replaceChildren(icono(ICONO.play));
    boton.setAttribute("aria-label", "Reproducir");
  });
  audio.addEventListener(
    "loadedmetadata",
    () => (tTotal.textContent = minSeg(audio.duration)),
  );
  audio.addEventListener("timeupdate", () => {
    tActual.textContent = minSeg(audio.currentTime);
    if (audio.duration)
      barra.value = (100 * audio.currentTime) / audio.duration;
  });
  barra.addEventListener("input", () => {
    if (audio.duration)
      audio.currentTime = (barra.value / 100) * audio.duration;
  });

  return el(
    "div",
    { class: "reproductor" },
    boton,
    el(
      "div",
      { class: "pista" },
      etiqueta ? el("div", { class: "voz", text: etiqueta }) : null,
      barra,
      el("div", { class: "tiempos" }, tActual, tTotal),
    ),
  );
}

// El audio principal y, si hay, una segunda grabación (p. ej. la
// melodía sola, que sirve para aprenderse el canto).
function bloqueAudio(h) {
  const lista = [h.audio, h.audio2].filter(Boolean);
  if (!lista.length) return null;
  const varios = lista.length > 1;
  return el(
    "div",
    { class: varios ? "audios" : "" },
    lista.map((a) => [
      reproductor(a.archivo, varios ? a.fuente : null),
      a.cubre && a.cubre !== "Completo."
        ? el("p", { class: "nota", text: "Audio: " + a.cubre })
        : null,
    ]),
  );
}

// Cantos de coro: como en un ensayo, cada quien elige su cuerda («Mi
// voz») y escucha su parte sola, o la armonía completa con todas las
// voces juntas. La voz elegida se recuerda para los demás cantos.
const CUERDAS = ["Armonía", "Soprano", "Contralto", "Tenor", "Bajo"];
function pistasCoro(h) {
  const pistas = new Map(CUERDAS.map((c) => [c, null]));
  if (h.audio) pistas.set("Armonía", h.audio);
  for (const v of h.voces || []) pistas.set(v.voz, v);
  if (h.audio2) pistas.set("Melodía", h.audio2);
  return pistas;
}
function bloqueCoro(h) {
  const pistas = pistasCoro(h);
  const hay = [...pistas].filter(([, a]) => a).map(([c]) => c);
  const guardada = leer("himnario-voz");
  let elegida = hay.includes(guardada) ? guardada : hay[0];
  const zona = el("div", { class: "voz-pista" });
  const chips = el("div", {
    class: "chips-voz",
    role: "group",
    "aria-label": "Mi voz",
  });
  function mostrar() {
    detenerAudio();
    chips.querySelectorAll("button").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.voz === elegida)),
    );
    const a = pistas.get(elegida);
    // replaceChildren no ignora null (lo escribiría como texto).
    const hijos = [
      a
        ? reproductor(a.archivo, elegida === "Armonía"
            ? "Armonía completa (todas las voces)"
            : elegida === "Melodía"
              ? "Melodía (grabación de la iglesia)"
              : "Voz de " + elegida.toLowerCase())
        : el("p", { class: "nota", text: "Todavía no hay grabaciones." }),
      a?.cubre && a.cubre !== "Completo."
        ? el("p", { class: "nota", text: "Audio: " + a.cubre })
        : null,
    ];
    zona.replaceChildren(...hijos.filter(Boolean));
  }
  for (const [c, a] of pistas) {
    chips.append(
      el(
        "button",
        {
          class: "chip-voz",
          "data-voz": c,
          disabled: a ? null : "",
          title: a ? c : c + ": por grabar",
          onclick: () => {
            elegida = c;
            guardar("himnario-voz", c);
            mostrar();
          },
        },
        el("span", { text: c }),
        a ? null : el("small", { text: "por grabar" }),
      ),
    );
  }
  mostrar();
  return el(
    "section",
    { class: "voces", "aria-label": "Voces del coro" },
    el("h2", { text: "Mi voz" }),
    el("p", {
      class: "nota",
      text: "Elige tu cuerda para escuchar tu parte sola, o la armonía " +
        "completa con todas las voces juntas.",
    }),
    chips,
    zona,
  );
}

function pintarLetra(h) {
  const cont = el("div", { class: "letra" });
  const vistas = new Set();
  let estrofa = 0;
  for (const item of h.orden) {
    const [clave, vecesTxt] = item.split("*");
    const veces = Number(vecesTxt || 1);
    const lineas = h.partes[clave];
    if (!lineas) continue;
    const esCoro = clave.startsWith("c");
    if (esCoro && vistas.has(clave)) {
      // El coro ya se mostró: en las repeticiones queda solo un botón
      // para desplegarlo.
      const caja = el("div", { class: "coro-repite" });
      const parteOculta = parte(lineas, true, veces);
      parteOculta.hidden = true;
      caja.append(
        el("button", {
          text: "↻ Coro",
          "aria-expanded": "false",
          onclick: (e) => {
            parteOculta.hidden = !parteOculta.hidden;
            e.target.setAttribute(
              "aria-expanded",
              String(!parteOculta.hidden),
            );
          },
        }),
        parteOculta,
      );
      cont.append(caja);
      continue;
    }
    vistas.add(clave);
    if (!esCoro) estrofa++;
    cont.append(parte(lineas, esCoro, veces, esCoro ? null : estrofa));
  }
  return cont;
}
function parte(lineas, esCoro, veces, numero) {
  const p = el("p");
  lineas.forEach((l, i) => {
    if (i) p.append(el("br"));
    p.append(l);
  });
  if (veces > 1)
    p.append(el("span", { class: "veces", text: `×${veces}` }));
  return el(
    "div",
    { class: "parte" + (esCoro ? " coro" : "") },
    el("span", {
      class: "parte-num" + (esCoro ? " coro-et" : ""),
      text: esCoro ? "Coro" : String(numero),
    }),
    p,
  );
}

function pintarHimno(id) {
  const h = estado.porId.get(id);
  if (!h) {
    location.hash = "";
    return;
  }
  modoHimno(true);
  const lista = [...estado.himnos].sort(alfabetico);
  const i = lista.indexOf(h);
  const ant = lista[i - 1],
    sig = lista[i + 1];
  vista.replaceChildren(
    el(
      "article",
      { class: "himno " + colorDe(h) },
      el(
        "div",
        { class: "cabeza" },
        el("span", {
          class: "himno-num",
          text: inicial(h),
        }),
        el(
          "span",
          { class: "cabeza-der" },
          el("span", {
            class: "etiqueta",
            text: nombreCat(h),
          }),
          botonCorazon(h),
        ),
      ),
      el("h1", { text: h.titulo }),
      audioPrincipal(h)
        ? el(
            "button",
            { class: "a-lista", onclick: () => agregarALista(h) },
            icono(ICONO.agregar),
            el("span", { text: "Agregar a la lista de reproducción" }),
          )
        : null,
      h.nota ? el("p", { class: "nota", text: h.nota }) : null,
      esDuo(h)
        ? el("p", {
            class: "aviso-duo",
            text:
              "Dúo: los varones cantan cada frase y las mujeres " +
              "la responden como un eco.",
          })
        : null,
      esCoral(h) ? bloqueCoro(h) : bloqueAudio(h),
      tieneAudio(h)
        ? null
        : el("p", {
            class: "nota",
            text: "Este canto todavía no tiene audio: solo la letra.",
          }),
      h.borrador
        ? el("p", {
            class: "borrador",
            text:
              "Letra en revisión: se tomó del audio " +
              "y puede tener algún error.",
          })
        : null,
      pintarLetra(h),
      Object.values(h.partes)
        .flat()
        .some((l) => l.includes("/"))
        ? el("p", {
            class: "nota",
            text: "Lo que está entre barras / … / se repite.",
          })
        : null,
      el(
        "nav",
        { class: "pie-himno", "aria-label": "Otros cantos" },
        ant
          ? el("button", {
              text: "‹ " + ant.titulo,
              onclick: () => (location.hash = "#/himno/" + ant.id),
            })
          : el("span"),
        sig
          ? el("button", {
              text: sig.titulo + " ›",
              onclick: () => (location.hash = "#/himno/" + sig.id),
            })
          : el("span"),
      ),
    ),
  );
  window.scrollTo(0, 0);
}

function modoHimno(activo) {
  $("#atras").hidden = !activo;
  $("#letra-menos").hidden = !activo;
  $("#letra-mas").hidden = !activo;
}

// ---------- navegación (y el botón «atrás» del celular) ----------
function ruta() {
  detenerAudio();
  const m = location.hash.match(/^#\/himno\/([\w-]+)$/);
  if (m) pintarHimno(m[1]);
  else if (location.hash === "#/coral") pintarCoral();
  else if (location.hash === "#/escuchar") pintarEscuchar();
  else pintarInicio();
  refrescarJugador();
  vista.focus({ preventScroll: true });
}

// ---------- tamaño de letra y tema ----------
function aplicarLetra(px) {
  px = Math.min(32, Math.max(16, px));
  document.documentElement.style.setProperty("--tam-letra", px + "px");
  guardar("himnario-letra", String(px));
  return px;
}
let tamLetra = aplicarLetra(Number(leer("himnario-letra")) || 20);
$("#letra-mas").addEventListener(
  "click",
  () => (tamLetra = aplicarLetra(tamLetra + 2)),
);
$("#letra-menos").addEventListener(
  "click",
  () => (tamLetra = aplicarLetra(tamLetra - 2)),
);

function temaActual() {
  const guardado = document.documentElement.dataset.tema;
  if (guardado) return guardado;
  return matchMedia("(prefers-color-scheme: dark)").matches
    ? "oscuro"
    : "claro";
}
function aplicarTema(t) {
  if (t) document.documentElement.dataset.tema = t;
  $("#tema").setAttribute(
    "aria-label",
    temaActual() === "oscuro"
      ? "Cambiar a modo claro"
      : "Cambiar a modo oscuro",
  );
}
aplicarTema(leer("himnario-tema"));
$("#tema").addEventListener("click", () => {
  const nuevo = temaActual() === "oscuro" ? "claro" : "oscuro";
  guardar("himnario-tema", nuevo);
  aplicarTema(nuevo);
});
$("#atras").addEventListener("click", () =>
  history.length > 1 ? history.back() : (location.hash = ""),
);
$("#marca").addEventListener("click", () => (location.hash = ""));

// ---------- arranque ----------
async function iniciar() {
  try {
    const [himnos, cong] = await Promise.all([
      fetch("datos/himnos.json").then((r) => r.json()),
      fetch("datos/congregacion.json").then((r) => r.json()),
    ]);
    estado.himnos = himnos.himnos;
    estado.categorias = himnos.categorias;
    estado.congregacion = cong;
    estado.porId = new Map(himnos.himnos.map((h) => [h.id, h]));
    $("#congregacion").textContent = cong.nombre;
  } catch (_) {
    vista.replaceChildren(
      el("p", {
        class: "vacio",
        text:
          "No se pudieron cargar los cantos. " +
          "Revisa la conexión e inténtalo de nuevo.",
      }),
    );
    return;
  }
  addEventListener("hashchange", ruta);
  ruta();
}
iniciar();

if ("serviceWorker" in navigator) {
  addEventListener("load", () =>
    navigator.serviceWorker.register("sw.js").catch(() => {}),
  );
}
