// service-worker.js
const VERSION = '3.2.22'; // Dit sturen we naar de Sheet
const CACHE_NAME = 'kalanera-cache-v3.2.22'; // Per versie: app.js/style.css?v=…, manifest, iconen

// Vaste namen (niet per versie): blijven na een deploy staan, zodat de app offline blijft werken.
// Network-first houdt ze online actueel. Bij een wijziging van de cache-opbouw: -v1 ophogen.
const PAGES_CACHE = 'kalanera-pages-v1';   // HTML (EN + EL, ook business/*), data/*.json, locales/*
const PIX_CACHE = 'kalanera-pix-v1';       // /pix/ (bedrijfsfoto's + kaart-varianten)
const IMAGE_CACHE = 'kalanera-images-v1';  // overige eigen afbeeldingen (galerij, hero, logo's)
const EXT_CACHE = 'kalanera-ext-v1';       // eigen lettertypen /fonts/ (naam uit de tijd van Google Fonts/cdnjs)
const KEEP_CACHES = [CACHE_NAME, PAGES_CACHE, PIX_CACHE, IMAGE_CACHE, EXT_CACHE];

// Foto's die onder dezelfde naam vervangen zijn ("naam:sha", nieuwste eerst): bij de update uit de cache, zodat de nieuwe
// meteen zichtbaar is. Automatisch bijgehouden door tools/images/photos.mjs; niet met de hand bewerken. Door deze regel
// verandert dit bestand, en dat is genoeg voor een update van de app: VERSION hoeft er niet voor omhoog.
const PIX_REPLACED = ['gialoparmeno:9f5932c97367', 'naftilos072026:d2c9b6e476d3'];
const PIX_REPLACED_NAMES = PIX_REPLACED.map((x) => x.split(':')[0]);
const PIX_CACHE_MAX_ENTRIES = 600;   // originelen + kaart-varianten (w480/w960)
const IMAGE_CACHE_MAX_ENTRIES = 300;
const EXT_CACHE_MAX_ENTRIES = 60;
// Haperend bereik (stap 6c): na zoveel ms de bewaarde pagina/gegevens tonen; het netwerk werkt de kopie op de achtergrond bij.
const NET_TIMEOUT_MS = 3000;
// Is de grens net verstreken, dan de volgende verzoeken (gegevens van dezelfde pagina) niet opnieuw laten wachten:
// zolang het netwerk hapert meteen de bewaarde kopie, verversen op de achtergrond.
const SLOW_NET_HOLD_MS = 30000;
let slowNetUntil = 0;

// Bij installatie (moet lukken): de basis die elke pagina nodig heeft, voor deze versie.
const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/icon-192.png',
  '/icon-512.png',
  `/app.js?v=${VERSION}`,
  `/style.css?v=${VERSION}`
];
// Bij installatie (best effort, mag de installatie niet breken).
const PIX_PRECACHE = [
  '/pix/nophoto.jpg',
  '/pix/flags/gr.svg',
  '/pix/flags/gb.svg',
  '/pix/google-play-badge-en.png',
  '/pix/google-play-badge-el.png'
];

// Offline-voorraad (stap 4b): na het laden vraagt app.js de SW om dit op de achtergrond op te halen.
// Pagina's komen uit /sitemap.xml (alle hoofdpagina's + business/*, EN en EL); dit komt erbij:
const WARM_EXTRA_PAGES = ['/index.html', '/offline.html'];
const WARM_DATA = [
  '/data/local-businesses.json',
  '/data/bus-schedule.json',
  '/data/bus-schedule.meta.json',
  '/data/pelion-cultural-events.json',
  '/data/flights-2026.json',
  '/data/photo-focus.json',
  '/locales/bus-strings.json'
];
const WARM_SCRIPTS = [`/events-page.js?v=${VERSION}`, `/flights-page.js?v=${VERSION}`, `/css/v2.css?v=${VERSION}`, `/js/v2.js?v=${VERSION}`, `/css/home-v2.css?v=${VERSION}`, `/js/home-v2.js?v=${VERSION}`, `/js/bus-page.js?v=${VERSION}`, `/css/beaches.css?v=${VERSION}`, `/js/beaches.js?v=${VERSION}`];
// Afbeeldingen uit style.css (hero, achtergrond). Eigen <img> op de pagina's worden er tijdens het ophalen bij gezocht.
const WARM_IMAGES = ['/pix/hero/villageoverview-1600.webp', '/pix/hero/villageoverview-2048.webp', '/pix/bg.webp', '/logo.png', '/favicon.png'];
const WARM_MARKER = '/__offline-warm';   // in PAGES_CACHE: welke versie is al volledig opgehaald
const WARM_CONCURRENCY = 3;

// ---------------------------------------------------------------- helpers

/** Houd een cache onder maxEntries: oudste (eerst toegevoegde) items eerst weg. */
function trimCache(cache, maxEntries) {
  return cache.keys().then((keys) => {
    if (keys.length <= maxEntries) return;
    return Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  });
}

/** Sla een kopie op. clone() meteen (vóór de pagina de body leest), opslaan op de achtergrond. */
function store(event, cacheName, key, response, maxEntries) {
  const copy = response.clone();
  const job = caches.open(cacheName)
    .then((cache) => cache.put(key, copy).then(() => (maxEntries ? trimCache(cache, maxEntries) : undefined)))
    .catch(() => {});
  if (event) event.waitUntil(job);
  return job;
}

/** Eerste treffer in de gegeven caches, voor de gegeven sleutels (in volgorde). */
async function matchFirst(cacheNames, keys, options) {
  for (const name of cacheNames) {
    const cache = await caches.open(name);
    for (const key of keys) {
      const hit = await cache.match(key, options);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Network-first: online altijd vers (en kopie in de cache), offline uit de cache.
 * Met o.timeout (haperend bereik): is er na zoveel ms nog geen antwoord en wel een bewaarde kopie, dan die;
 * het netwerk loopt door en werkt de kopie bij voor de volgende keer. Zonder kopie wachten we gewoon op het netwerk.
 * @param {FetchEvent} event
 * @param {object} o  cacheName, key (opslagsleutel), fallback (async () => Response|undefined), maxEntries, okTypes, timeout
 */
function networkFirst(event, o) {
  const key = o.key || event.request;
  const network = fetch(event.request).then((res) => {
    if (res.ok && (!o.okTypes || o.okTypes.includes(res.type))) store(event, o.cacheName, key, res, o.maxEntries);
    return res;
  });
  event.waitUntil(network.then(() => {}, () => {})); // netwerk mag afmaken, ook als de kopie al getoond is
  const fromCache = () => caches.open(o.cacheName).then((c) => c.match(key));
  const fallback = async () => (await fromCache()) || (o.fallback && (await o.fallback())) || Response.error();
  if (!o.timeout) {
    event.respondWith(network.catch(fallback));
    return;
  }
  event.respondWith(new Promise((resolve) => {
    let done = false;
    const finish = (res) => { if (!done) { done = true; resolve(res); } };
    const started = Date.now();
    const wait = Date.now() < slowNetUntil ? 0 : o.timeout;
    const timer = setTimeout(() => {
      fromCache().then((hit) => { if (hit) { slowNetUntil = Date.now() + SLOW_NET_HOLD_MS; finish(hit); } });
    }, wait);
    network.then(
      (res) => { clearTimeout(timer); if (Date.now() - started < o.timeout) slowNetUntil = 0; finish(res); },
      async () => { clearTimeout(timer); finish(await fallback()); }
    );
  }));
}

/**
 * Cache-first voor bestanden met ?v= (onveranderlijk: een nieuwe versie heeft een nieuwe naam).
 * Niet in de cache: van het netwerk en bewaren. Offline en niet bewaard: een andere versie van hetzelfde bestand
 * (een offline bewaarde pagina kan nog naar een vorige ?v= verwijzen).
 */
function cacheFirstVersioned(event) {
  const req = event.request;
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(req)).then((hit) => hit || fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') store(event, CACHE_NAME, req, res);
        return res;
      })
      .catch(() => matchFirst([CACHE_NAME], [req], { ignoreSearch: true }).then((old) => old || Response.error())))
  );
}

/**
 * Bewaarde kopie direct tonen en op de achtergrond verversen (foto's: veranderen zelden; een vervangen foto
 * is bij het volgende bezoek zichtbaar). Niet bewaard: van het netwerk; lukt dat niet: o.fallback.
 * o.revalidate: bij de server navragen (304 als er niets veranderd is). Zonder dit geeft de browser zelf tot een dag
 * lang (max-age van /pix/) de oude foto terug en ververst de bewaarde kopie dus niet echt.
 * @param {object} o  cacheName, key, maxEntries, okTypes, fallback, revalidate
 */
function cacheThenRefresh(event, o) {
  const key = o.key || event.request;
  event.respondWith(
    caches.open(o.cacheName).then((cache) => cache.match(key)).then((hit) => {
      const update = fetch(o.revalidate ? new Request(event.request, { cache: 'no-cache' }) : event.request).then((res) => {
        if (res.ok && (!o.okTypes || o.okTypes.includes(res.type))) store(event, o.cacheName, key, res, o.maxEntries);
        return res;
      });
      if (hit) {
        event.waitUntil(update.catch(() => {}));
        return hit;
      }
      return update.catch(async () => (o.fallback && (await o.fallback())) || Response.error());
    })
  );
}

/**
 * Foto offline niet in deze maat bewaard? Dan een andere maat van dezelfde foto: kaart-varianten
 * (w960/w1600/w480, .avif en .webp) of het origineel; anders de placeholder. Geldt voor /pix/naam.jpg én /pix/w960/naam.webp:
 * welke maat de browser kiest (srcset) hangt af van scherm en pixeldichtheid.
 */
function pixFallback(pathname, isImage) {
  // Hoofdfoto homepage (stap 8a-3): offline de andere bewaarde maat, nooit nophoto als achtergrond.
  if (pathname.startsWith('/pix/hero/')) {
    return matchFirst([PIX_CACHE], ['/pix/hero/villageoverview-1320.webp', '/pix/hero/villageoverview-1440.webp', '/pix/hero/villageoverview-960.webp', '/pix/hero/villageoverview-1600.webp', '/pix/hero/villageoverview-2048.webp']);
  }
  const m = pathname.match(/^\/pix\/(?:w\d+\/)?([^/]+)\.(jpe?g|png|webp|avif)$/i);
  const keys = m
    ? [`/pix/w960/${m[1]}.avif`, `/pix/w960/${m[1]}.webp`, `/pix/w1600/${m[1]}.avif`, `/pix/w1600/${m[1]}.webp`, `/pix/w480/${m[1]}.avif`, `/pix/w480/${m[1]}.webp`, `/pix/${m[1]}.jpg`, `/pix/${m[1]}.jpeg`, `/pix/${m[1]}.png`, `/pix/${m[1]}.webp`]
    : [];
  if (isImage) keys.push('/pix/nophoto.jpg');
  return matchFirst([PIX_CACHE], keys);
}

/** Pad-sleutel voor pagina's: zonder query (?_vercel_share, utm_…), zodat één kopie per pagina volstaat. */
function pageKey(url) {
  return url.pathname === '' ? '/' : url.pathname;
}

// ---------------------------------------------------------------- offline-voorraad

/** Ophaal-opdracht voor een eigen afbeelding: /pix/ in PIX_CACHE, de rest in IMAGE_CACHE (op pad). */
function imageJob(pathname) {
  return { url: pathname, cache: pathname.startsWith('/pix/') ? PIX_CACHE : IMAGE_CACHE, optional: true };
}

let warming = null;

async function warmOffline() {
  if (self.navigator && self.navigator.connection && self.navigator.connection.saveData) return 'savedata';
  const pages = await caches.open(PAGES_CACHE);
  const marker = await pages.match(WARM_MARKER);
  if (marker && (await marker.text()) === VERSION) return 'done';

  const urls = new Set(WARM_EXTRA_PAGES);
  const sitemap = await fetch('/sitemap.xml', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : ''));
  for (const m of sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    try { urls.add(new URL(m[1]).pathname); } catch { /* ignore */ }
  }
  if (urls.size < 20) throw new Error('sitemap onvolledig');

  const jobs = [];
  for (const u of urls) jobs.push({ url: u, cache: PAGES_CACHE });
  for (const u of WARM_DATA) jobs.push({ url: u, cache: PAGES_CACHE });
  for (const u of WARM_SCRIPTS) jobs.push({ url: u, cache: CACHE_NAME });
  for (const u of WARM_IMAGES) jobs.push(imageJob(u));

  // Kaartfoto's (klein, ~30 KB) van alle bedrijven: offline valt /pix/x.jpg hierop terug.
  try {
    const biz = await fetch('/data/local-businesses.json', { cache: 'no-cache' }).then((r) => r.json());
    for (const row of biz.rows || []) {
      const m = String(row.PhotoURL || '').match(/\/pix\/([^/?#]+)\.(jpe?g|png|webp)$/i);
      if (m) jobs.push({ url: `/pix/w480/${m[1]}.webp`, cache: PIX_CACHE, optional: true });
    }
  } catch { /* geen foto's, pagina's wel */ }

  // Galerij-miniaturen (de grote versie wordt bij openen bewaard).
  try {
    const gallery = await fetch('/gallery.html', { cache: 'no-cache' }).then((r) => r.text());
    for (const m of new Set(gallery.match(/photogallery\/thumbs\/[^"'\s)]+/g) || [])) {
      jobs.push({ url: '/' + m, cache: IMAGE_CACHE, optional: true });
    }
  } catch { /* ignore */ }

  const seenImages = new Set(jobs.map((j) => j.url));
  const laterImages = [];     // gevonden in de HTML; na de pagina's ophalen
  let failed = 0;
  let i = 0;
  async function worker() {
    while (i < jobs.length) {
      const job = jobs[i++];
      try {
        // no-cache: revalideren (304 is goedkoop als de browser hem al heeft).
        const res = await fetch(job.url, { cache: 'no-cache', credentials: 'same-origin' });
        if (res.ok) {
          const key = job.cache === CACHE_NAME ? job.url : new URL(job.url, self.location.origin).pathname;
          // Na een redirect opnieuw verpakken: een "redirected" antwoord mag niet voor een navigatie dienen.
          const body = res.redirected
            ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers })
            : res;
          if (/\.html$/.test(key) || key === '/') {
            const html = await body.clone().text();
            // Eigen afbeeldingen op de pagina (logo, vlaggen, badges, bedrijfsfoto): ook bewaren.
            for (const m of html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)) {
              let u;
              try { u = new URL(m[1].replace(/&amp;/g, '&'), self.location.origin + key); } catch { continue; }
              if (u.origin !== self.location.origin || u.pathname.startsWith('/photogallery/full/')) continue;
              if (!/\.(jpe?g|png|gif|webp|svg|avif)$/i.test(u.pathname)) continue;
              if (!seenImages.has(u.pathname)) { seenImages.add(u.pathname); laterImages.push(imageJob(u.pathname)); }
            }
            // Eigen stylesheets/scripts met ?v= (o.a. css/<pagina>.css sinds 3.1.158): in de versie-cache.
            for (const m of html.matchAll(/(?:href|src)="([^"]+\.(?:css|js)\?v=[^"]+)"/g)) {
              let u;
              try { u = new URL(m[1].replace(/&amp;/g, '&'), self.location.origin + key); } catch { continue; }
              if (u.origin !== self.location.origin) continue;
              const rel = u.pathname + u.search;
              if (!seenImages.has(rel)) { seenImages.add(rel); laterImages.push({ url: rel, cache: CACHE_NAME, optional: true }); }
            }
          }
          await caches.open(job.cache).then((c) => c.put(key, body));
        } else if (!job.optional) failed++;
      } catch {
        if (!job.optional) failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: WARM_CONCURRENCY }, worker));
  // Tweede ronde: afbeeldingen die in de pagina's stonden.
  jobs.push(...laterImages);
  await Promise.all(Array.from({ length: WARM_CONCURRENCY }, worker));
  // Lettertypen uit style.css en css/v2.css (Literata, stap 8): eigen /fonts/*.woff2 (sinds 3.1.157).
  try {
    const css = (await Promise.all([`/style.css?v=${VERSION}`, `/css/v2.css?v=${VERSION}`].map((u) => fetch(u).then((x) => x.text()).catch(() => '')))).join('\n');
    const ext = await caches.open(EXT_CACHE);
    for (const font of new Set([...css.matchAll(/url\(\s*['"]?(\/fonts\/[^'")]+\.woff2)['"]?\s*\)/g)].map((m) => m[1]))) {
      const res = await fetch(font, { cache: 'no-cache' }).catch(() => null);
      if (res && res.ok) await ext.put(font, res); else failed++;
    }
  } catch { failed++; }
  await caches.open(PIX_CACHE).then((c) => trimCache(c, PIX_CACHE_MAX_ENTRIES));
  await caches.open(IMAGE_CACHE).then((c) => trimCache(c, IMAGE_CACHE_MAX_ENTRIES));

  // Alleen als alles gelukt is markeren; anders bij het volgende bezoek opnieuw (wat er al is, blijft).
  if (failed === 0) await pages.put(WARM_MARKER, new Response(VERSION));
  return failed === 0 ? 'ok' : `failed:${failed}`;
}

// ---------------------------------------------------------------- lifecycle

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: VERSION });
  } else if (type === 'WARM_OFFLINE') {
    if (!warming) warming = warmOffline().catch((e) => 'error:' + (e && e.message)).finally(() => { warming = null; });
    const reply = event.ports && event.ports[0];
    event.waitUntil(warming.then((status) => { if (reply) reply.postMessage({ status, version: VERSION }); }));
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
      caches.open(PIX_CACHE).then((cache) =>
        Promise.all(PIX_PRECACHE.map((u) => cache.add(u).catch(() => {})))
      )
    ])
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP_CACHES.includes(k)).map((k) => caches.delete(k))))
      .then(() => caches.open(PIX_CACHE)).then((c) => c.keys().then((reqs) => Promise.all(reqs
        .filter((r) => PIX_REPLACED_NAMES.includes(new URL(r.url).pathname.split('/').pop().replace(/\.[^.]+$/, '')))
        .map((r) => c.delete(r)))))
      // Sinds 3.1.157 eigen lettertypen: oude Google Fonts-/cdnjs-bestanden uit de lettertype-cache halen.
      .then(() => caches.open(EXT_CACHE)).then((c) => c.keys().then((reqs) => Promise.all(reqs.filter((r) => new URL(r.url).origin !== self.location.origin).map((r) => c.delete(r)))))
      .then(() => self.clients.claim())
  );
});

// ---------------------------------------------------------------- fetch

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Externe adressen (n8n, weer, webcam, analytics…): niet via de SW. Lettertypen en iconen staan sinds 3.1.157 op de eigen site.
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isImage = req.destination === 'image';

  // Bedrijfsfoto's: bewaarde kopie direct, verversen op de achtergrond; offline een andere maat (op pad, zonder query).
  if (path.startsWith('/pix/')) {
    cacheThenRefresh(event, {
      cacheName: PIX_CACHE,
      key: path,
      maxEntries: PIX_CACHE_MAX_ENTRIES,
      okTypes: ['basic'],
      revalidate: true,
      fallback: () => pixFallback(path, isImage)
    });
    return;
  }

  // Manifest: network-first zodat background_color / icons altijd actueel zijn.
  if (path === '/manifest.json') {
    networkFirst(event, { cacheName: CACHE_NAME });
    return;
  }

  // HTML: network-first (nieuwe app.js?v= na deploy); haperend bereik: na NET_TIMEOUT_MS de bewaarde pagina;
  // offline de bewaarde pagina, anders offline.html.
  if (req.mode === 'navigate' || req.destination === 'document') {
    const key = pageKey(url);
    networkFirst(event, {
      cacheName: PAGES_CACHE,
      key,
      timeout: NET_TIMEOUT_MS,
      fallback: () => {
        const alt = [];
        if (key === '/') alt.push('/index.html');
        if (key === '/index.html') alt.push('/');
        if (!/\.html$/.test(key) && key !== '/') alt.push(key.replace(/\/$/, '') + '.html');
        return matchFirst([PAGES_CACHE, CACHE_NAME], alt).then((hit) => hit || matchFirst([CACHE_NAME, PAGES_CACHE], ['/offline.html']));
      }
    });
    return;
  }

  // Gegevens: network-first (na roosterwissel geen oude bus-schedule.json); haperend bereik: na NET_TIMEOUT_MS
  // de bewaarde kopie (de nieuwe komt op de achtergrond binnen); offline de bewaarde kopie.
  if ((path.startsWith('/data/') || path.startsWith('/locales/')) && /\.json$/i.test(path)) {
    networkFirst(event, { cacheName: PAGES_CACHE, key: path, timeout: NET_TIMEOUT_MS });
    return;
  }

  // CSS/JS met ?v=: onveranderlijk, dus direct uit de cache (geen rondje naar de server per pagina).
  if (/[?&]v=/.test(url.search) && /\.(css|js)$/i.test(path)) {
    cacheFirstVersioned(event);
    return;
  }

  // Overige eigen afbeeldingen (galerij, hero, logo's): bewaarde kopie direct, verversen op de achtergrond.
  // Galerij groot niet bewaard en offline? Dan de miniatuur.
  if (isImage || /\.(jpe?g|png|gif|webp|svg|avif)$/i.test(path)) {
    cacheThenRefresh(event, {
      cacheName: IMAGE_CACHE,
      key: path,
      maxEntries: IMAGE_CACHE_MAX_ENTRIES,
      okTypes: ['basic'],
      fallback: () => {
        const keys = [];
        if (path.startsWith('/photogallery/full/')) keys.push(path.replace('/full/', '/thumbs/'));
        return matchFirst([IMAGE_CACHE, CACHE_NAME], keys)
          .then((hit) => hit || (isImage ? matchFirst([PIX_CACHE, CACHE_NAME], ['/pix/nophoto.jpg', '/icon-512.png']) : undefined));
      }
    });
    return;
  }

  // Eigen lettertypen (/fonts/, sinds 3.1.157): vaste cache, verversen op de achtergrond.
  if (path.startsWith('/fonts/')) {
    cacheThenRefresh(event, { cacheName: EXT_CACHE, key: req.url, maxEntries: EXT_CACHE_MAX_ENTRIES });
    return;
  }

  // Overig (o.a. JS/CSS zonder ?v=, sitemap): cache-first met verversen op de achtergrond.
  cacheThenRefresh(event, { cacheName: CACHE_NAME, key: req.url });
});
