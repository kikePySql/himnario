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
};
// Quita tildes y mayúsculas para que «cuan» encuentre «Cuán».
const normal = (t) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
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
const esCoral = (h) => Boolean(h.coral || h.voces);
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
  const num = h.numero ?? null;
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
        num !== null ? String(num) : icono(ICONO.nota),
      ),
      el(
        "span",
        {},
        el("div", { class: "fila-titulo", text: h.titulo }),
        el("div", {
          class: "fila-sub",
          text:
            (num !== null ? `Himno ${num} · ` : "Coro · ") +
            estado.categorias[h.categoria].nombre,
        }),
      ),
      // Marca visible: si el canto se puede escuchar o solo trae letra.
      tieneAudio(h)
        ? el(
            "span",
            { class: "marca-audio" },
            icono(ICONO.nota),
            el("span", { text: esCoral(h) ? "Coral" : "Audio" }),
          )
        : el("span", { class: "marca-letra", text: "Solo letra" }),
    ),
  );
}

// Filtros que no son categorías: por lo que tiene el canto.
const tieneAudio = (h) => Boolean(h.audio || h.voces);
const FILTROS_AUDIO = { "@audio": "Con audio", "@letra": "Solo letra" };
function pasaFiltro(h, f) {
  if (!f) return true;
  if (f === "@audio") return tieneAudio(h);
  if (f === "@letra") return !tieneAudio(h);
  return h.categoria === f;
}

function coincide(h, q) {
  if (!q) return true;
  if (/^\d+$/.test(q)) return String(h.numero ?? "").startsWith(q);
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

  function refrescar() {
    const q = estado.busqueda.trim();
    const visibles = estado.himnos
      .filter((h) => pasaFiltro(h, estado.filtro))
      .filter((h) => coincide(h, q))
      .sort(
        (a, b) =>
          (a.numero ?? 9999) - (b.numero ?? 9999) ||
          a.titulo.localeCompare(b.titulo, "es"),
      );
    hoyBloque.hidden = Boolean(q || estado.filtro);
    tituloTodos.lastChild.textContent = String(visibles.length);
    listaHoy.replaceChildren(
      ...estado.congregacion.hoy
        .map((id) => estado.porId.get(id))
        .filter(Boolean)
        .map(filaHimno),
    );
    listaTodos.replaceChildren(
      ...(visibles.length
        ? visibles.map(filaHimno)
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
    placeholder: "Buscar por número o por una frase",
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
    Object.entries(estado.categorias)
      .filter(([k]) => estado.himnos.some((h) => h.categoria === k))
      .map(([k, c]) =>
        el("button", {
          class: "filtro c-" + c.color,
          "data-cat": k,
          "aria-pressed": String(estado.filtro === k),
          text: c.nombre,
          onclick: () => elegir(k),
        }),
      ),
  );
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
    el("div", { class: "buscador" }, icono(ICONO.lupa), entrada),
    filtros,
    hoyBloque,
    tituloTodos,
    listaTodos,
  );
  refrescar();
}

// ---------- pestañas: Himnario | Coral ----------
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
    boton("coral", "Coral", "#/coral"),
  );
}

// ---------- pestaña de la coral ----------
// Cantos grabados por la coral y, cuando los hay, cada voz por separado
// para que cada cuerda ensaye su parte.
function pintarCoral() {
  modoHimno(false);
  const deCoral = estado.himnos.filter(esCoral);
  const fila = (h) => {
    const li = filaHimno(h);
    const voces = (h.voces || []).map((v) => v.voz);
    const tiene = [h.audio && "Coral completa", ...voces];
    li.querySelector(".fila-sub").textContent = tiene
      .filter(Boolean)
      .join(" · ");
    return li;
  };
  vista.replaceChildren(
    pestanas("coral"),
    el(
      "div",
      { class: "coral-intro" },
      el("h1", { text: "Coral" }),
      el("p", {
        text:
          "Cantos grabados por la coral. Algunos traen cada voz " +
          "por separado (soprano, contralto, tenor, bajo) para " +
          "que cada uno ensaye su parte.",
      }),
    ),
    el(
      "div",
      { class: "seccion" },
      el("span", { text: deCoral.length + " cantos" }),
      el("button", {
        class: "enlace",
        text: "Guardar para escuchar sin internet",
        onclick: () => descargarAudios(deCoral.map((h) => h.id)),
      }),
    ),
    el("ul", { class: "lista" }, deCoral.map(fila)),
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

// Voces de la coral: un reproductor por cuerda para ensayar cada parte.
function bloqueVoces(h) {
  if (!h.voces?.length) return null;
  return el(
    "section",
    { class: "voces", "aria-label": "Voces de la coral" },
    el("h2", { text: "Voces de la coral" }),
    el("p", {
      class: "nota",
      text: "Escucha tu cuerda sola para aprenderte la parte.",
    }),
    h.voces.map((v) => reproductor(v.archivo, v.voz)),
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
  const lista = [...estado.himnos].sort(
    (a, b) =>
      (a.numero ?? 9999) - (b.numero ?? 9999) ||
      a.titulo.localeCompare(b.titulo, "es"),
  );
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
          text: h.numero !== null ? String(h.numero) : "♪",
        }),
        el("span", {
          class: "etiqueta",
          text: estado.categorias[h.categoria].nombre,
        }),
      ),
      el("h1", { text: h.titulo }),
      h.nota ? el("p", { class: "nota", text: h.nota }) : null,
      bloqueAudio(h),
      bloqueVoces(h),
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
      Object.values(h.partes).flat().some((l) => l.includes("/"))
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
  else pintarInicio();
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
