// Service worker: guarda la app y las letras en el celular para que
// funcione sin internet. Los audios los guarda app.js (caché
// "himnario-audios-v1") la primera vez que se escuchan.
const VERSION = "himnario-app-v10";
const ARCHIVOS = [
  "./",
  "index.html",
  "app.css",
  "lista.js",
  "app.js",
  "coros.js",
  "manifest.webmanifest",
  "datos/himnos.json",
  "datos/congregacion.json",
  "iconos/icono.svg",
  "iconos/icono-180.png",
  "iconos/icono-192.png",
  "iconos/icono-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(ARCHIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(
          claves
            .filter(
              (k) => k.startsWith("himnario-app-") && k !== VERSION,
            )
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== "GET" ||
    url.origin !== location.origin ||
    url.pathname.includes("/audios/")
  )
    return;
  // Letras y app: se muestra lo guardado al instante y, si hay
  // internet, se actualiza por detrás para la próxima vez.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const guardado = await cache.match(e.request, {
        ignoreSearch: true,
      });
      const red = fetch(e.request)
        .then((r) => {
          if (r.ok) cache.put(e.request, r.clone());
          return r;
        })
        .catch(() => guardado);
      return guardado || red;
    }),
  );
});
