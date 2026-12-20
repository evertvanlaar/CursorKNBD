// service-worker.js
const VERSION = '3.1.152'; // Dit sturen we naar de Sheet
const CACHE_NAME = 'kalanera-cache-v3.1.152'; // Dit dwingt de code-update af
const IMAGE_CACHE = 'kalanera-images-v3.1.152'; // Afbeeldingen apart cachen voor snelheid
// Foto's onder /pix/: vaste naam (niet per versie), zodat bekeken foto's na een deploy offline blijven werken.
// Network-first houdt ze online actueel. Bij een wijziging van de cache-opbouw: -v1 ophogen.
const PIX_CACHE = 'kalanera-pix-v1';
const PIX_CACHE_MAX_ENTRIES = 600; // originelen + kaart-varianten (w480/w960)
// Klein en overal nodig: bij installatie alvast ophalen (best effort, mag de installatie niet breken).
const PIX_PRECACHE = [
  '/pix/nophoto.jpg',
  '/pix/flags/gr.svg',
  '/pix/flags/gb.svg',
  '/pix/google-play-badge-en.png',
  '/pix/google-play-badge-el.png'
];

/** Houd een cache onder maxEntries: oudste (eerst toegevoegde) items eerst weg. */
function trimCache(cache, maxEntries) {
  return cache.keys().then((keys) => {
    if (keys.length <= maxEntries) return;
    return Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  });
}

// VOEG DIT TOE: Luister naar vragen van de app
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: VERSION });
  }
});

// manifest.json niet pre-cachen: oude background_color bleef anders "vast" in splash/PWA-metadata
const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/icon-192.png',
  '/icon-512.png'
];

// Single install handler: precache + immediate activation.
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)),
      caches.open(PIX_CACHE).then(cache =>
        Promise.all(PIX_PRECACHE.map(u => cache.add(u).catch(() => {})))
      )
    ])
  );
  self.skipWaiting();
});

// Single activate handler: cleanup + claim.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.filter(key => key !== CACHE_NAME && key !== IMAGE_CACHE && key !== PIX_CACHE)
            .map(key => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Alleen exact dezelfde origin (niet apex vs www: includes('kalanera.gr') matcht ook www.kalanera.gr).
  if (url.origin !== self.location.origin) return;

  // Businessfoto's (/pix/): network-first, offline uit PIX_CACHE.
  // Voorheen niet via de SW (parallelle loads liepen vast op mobiel bij foto's van 3–5 MB, met arrayBuffer-kopie).
  // Nu: foto's ≤ ~0,5 MB (3.1.148) en een streamende clone() i.p.v. arrayBuffer.
  if (url.pathname.startsWith('/pix/')) {
    if (event.request.method !== 'GET') return;
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.ok && networkResponse.type === 'basic') {
            const copy = networkResponse.clone(); // meteen clonen, vóór de pagina de body leest
            event.waitUntil(
              caches.open(PIX_CACHE)
                .then((cache) => cache.put(url.pathname, copy).then(() => trimCache(cache, PIX_CACHE_MAX_ENTRIES)))
                .catch(() => {})
            );
          }
          return networkResponse;
        })
        .catch(() =>
          caches.open(PIX_CACHE).then((cache) =>
            cache.match(url.pathname)
              .then((hit) => hit || (event.request.destination === 'image' ? cache.match('/pix/nophoto.jpg') : undefined))
              .then((hit) => hit || Response.error())
          )
        )
    );
    return;
  }

  // Manifest: network-first zodat background_color / icons altijd actueel zijn (geen witte splash uit oude cache)
  if (url.pathname === '/manifest.json') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.status === 200) {
            const copy = networkResponse.clone();
            event.waitUntil(
              copy
                .arrayBuffer()
                .then((body) =>
                  caches.open(CACHE_NAME).then((cache) =>
                    cache.put(
                      event.request,
                      new Response(body, {
                        status: networkResponse.status,
                        statusText: networkResponse.statusText,
                        headers: networkResponse.headers
                      })
                    )
                  )
                )
                .catch(() => {})
            );
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // 1. AFBEELDINGEN: network-first (PWA/mobiel: geen kapotte cache-first meer → lege/icon placeholders)
  if (event.request.destination === 'image' || url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg)$/i)) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.status === 200) {
            // Clone immediately: waitUntil/caches.open is async; cloning later races the page reading the body.
            const copy = networkResponse.clone();
            event.waitUntil(
              copy
                .arrayBuffer()
                .then((body) =>
                  caches.open(IMAGE_CACHE).then((cache) =>
                    cache.put(
                      event.request,
                      new Response(body, {
                        status: networkResponse.status,
                        statusText: networkResponse.statusText,
                        headers: networkResponse.headers,
                      })
                    )
                  )
                )
                .catch(() => {})
            );
            return networkResponse;
          }
          return caches.open(IMAGE_CACHE).then((cache) =>
            cache.match(event.request).then((cached) => cached || networkResponse)
          );
        })
        .catch(() =>
          caches.open(IMAGE_CACHE).then((cache) =>
            cache.match(event.request).then(
              (cached) => cached || caches.match('/pix/nophoto.jpg') || caches.match('/icon-512.png')
            )
          )
        )
    );
    return;
  }

  // Gefingerprinte CSS/JS (?v=): network-first zodat cache-first hier geen oude style/app na deploy serveert (PWA).
  const pathname = url.pathname || '';
  if (
    /[?&]v=/.test(url.search) &&
    /\.(css|js)$/i.test(pathname || '')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.status === 200) {
            const copy = networkResponse.clone();
            event.waitUntil(
              copy
                .arrayBuffer()
                .then((body) =>
                  caches.open(CACHE_NAME).then((cache) =>
                    cache.put(
                      event.request,
                      new Response(body, {
                        status: networkResponse.status,
                        statusText: networkResponse.statusText,
                        headers: networkResponse.headers,
                      }),
                    ),
                  ),
                )
                .catch(() => {}),
            );
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }

  // 2. HTML-documenten: Network-first zodat ingesloten app.js?v= / style.css?v= niet vast blijven
  //    hangen aan oude cache van index*.html (typisch na deploy); offline → nog steeds cached pagina.
  if (event.request.destination === 'document') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.status === 200) {
            const copy = networkResponse.clone();
            event.waitUntil(
              copy
                .arrayBuffer()
                .then((body) =>
                  caches.open(CACHE_NAME).then((cache) =>
                    cache.put(
                      event.request,
                      new Response(body, {
                        status: networkResponse.status,
                        statusText: networkResponse.statusText,
                        headers: networkResponse.headers,
                      }),
                    ),
                  ),
                )
                .catch(() => {}),
            );
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then((cached) => cached || caches.match('/offline.html'))
        ),
    );
    return;
  }

  // Statische datasets (/data/*.json): network-first — na rooster-wissel geen oude bus-schedule.json uit SW-cache (vooral PWA/mobiel).
  if (url.pathname.startsWith('/data/') && /\.json$/i.test(pathname)) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.status === 200) {
            const copy = networkResponse.clone();
            event.waitUntil(
              copy
                .arrayBuffer()
                .then((body) =>
                  caches.open(CACHE_NAME).then((cache) =>
                    cache.put(
                      event.request,
                      new Response(body, {
                        status: networkResponse.status,
                        statusText: networkResponse.statusText,
                        headers: networkResponse.headers,
                      }),
                    ),
                  ),
                )
                .catch(() => {}),
            );
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request)),
    );
    return;
  }

  // 3. CSS, JS & overige: Cache First (voor snelheid) en op de achtergrond updaten
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      if (cachedResponse) {
        event.waitUntil(
          fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse.status !== 200) return;
              const copy = networkResponse.clone();
              return copy.arrayBuffer().then((body) =>
                caches.open(CACHE_NAME).then((cache) =>
                  cache.put(
                    event.request,
                    new Response(body, {
                      status: networkResponse.status,
                      statusText: networkResponse.statusText,
                      headers: networkResponse.headers
                    })
                  )
                )
              );
            })
            .catch(() => {})
        );
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        if (networkResponse.status !== 200) return networkResponse;
        const copy = networkResponse.clone();
        event.waitUntil(
          copy
            .arrayBuffer()
            .then((body) =>
              caches.open(CACHE_NAME).then((cache) =>
                cache.put(
                  event.request,
                  new Response(body, {
                    status: networkResponse.status,
                    statusText: networkResponse.statusText,
                    headers: networkResponse.headers
                  })
                )
              )
            )
            .catch(() => {})
        );
        return networkResponse;
      });
    })
  );
});