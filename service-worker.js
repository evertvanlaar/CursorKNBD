// service-worker.js
const VERSION = '3.1.158'; // Dit sturen we naar de Sheet
const CACHE_NAME = 'kalanera-cache-v3.1.158'; // Per versie: app.js/style.css?v=…, manifest, iconen

// Vaste namen (niet per versie): blijven na een deploy staan, zodat de app offline blijft werken.
// Network-first houdt ze online actueel. Bij een wijziging van de cache-opbouw: -v1 ophogen.
const PAGES_CACHE = 'kalanera-pages-v1';   // HTML (EN + EL, ook business/*), data/*.json, locales/*
const PIX_CACHE = 'kalanera-pix-v1';       // /pix/ (bedrijfsfoto's + kaart-varianten)
const IMAGE_CACHE = 'kalanera-images-v1';  // overige eigen afbeeldingen (galerij, hero, logo's)
const EXT_CACHE = 'kalanera-ext-v1';       // Google Fonts + Font Awesome (cdnjs): vaste, versiegebonden URL's
const KEEP_CACHES = [CACHE_NAME, PAGES_CACHE, PIX_CACHE, IMAGE_CACHE, EXT_CACHE];

const PIX_CACHE_MAX_ENTRIES = 600;   // originelen + kaart-varianten (w480/w960)
const IMAGE_CACHE_MAX_ENTRIES = 300;
const EXT_CACHE_MAX_ENTRIES = 60;
const EXT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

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
const WARM_SCRIPTS = [`/events-page.js?v=${VERSION}`, `/flights-page.js?v=${VERSION}`];
// Afbeeldingen uit style.css (hero, achtergrond). Eigen <img> op de pagina's worden er tijdens het ophalen bij gezocht.
const WARM_IMAGES = ['/villageoverview.jpg', '/pix/bg.webp', '/logo.png', '/favicon.png'];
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
 * @param {FetchEvent} event
 * @param {object} o  cacheName, key (opslagsleutel), fallback (async () => Response|undefined), maxEntries, okTypes
 */
function networkFirst(event, o) {
  const key = o.key || event.request;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && (!o.okTypes || o.okTypes.includes(res.type))) store(event, o.cacheName, key, res, o.maxEntries);
        return res;
      })
      .catch(async () => {
        const hit = await caches.open(o.cacheName).then((c) => c.match(key));
        return hit || (o.fallback && (await o.fallback())) || Response.error();
      })
  );
}

/**
 * Cache-first met verversen op de achtergrond (voor URL's die (bijna) nooit wijzigen).
 * asCors: een no-cors-verzoek (<link> zonder crossorigin) als CORS ophalen — de externe hosts staan dat toe,
 * en een gewoon antwoord kost in de cache veel minder opslagruimte dan een "opaque" antwoord.
 */
function staleWhileRevalidate(event, cacheName, maxEntries, asCors) {
  const req = event.request;
  const netReq = asCors && req.mode === 'no-cors' ? new Request(req.url, { mode: 'cors', credentials: 'omit' }) : req;
  event.respondWith(
    caches.open(cacheName).then((cache) =>
      cache.match(req.url).then((hit) => {
        const update = fetch(netReq).then((res) => {
          if (res.ok) store(event, cacheName, req.url, res, maxEntries);
          return res;
        });
        if (hit) {
          event.waitUntil(update.catch(() => {}));
          return hit;
        }
        return update.catch(() => Response.error());
      })
    )
  );
}

/**
 * Foto offline niet in deze maat bewaard? Dan een andere maat van dezelfde foto: kaart-varianten
 * (w960/w480 .webp) of het origineel; anders de placeholder. Geldt voor /pix/naam.jpg én /pix/w960/naam.webp:
 * welke maat de browser kiest (srcset) hangt af van scherm en pixeldichtheid.
 */
function pixFallback(pathname, isImage) {
  const m = pathname.match(/^\/pix\/(?:w\d+\/)?([^/]+)\.(jpe?g|png|webp)$/i);
  const keys = m
    ? [`/pix/w960/${m[1]}.webp`, `/pix/w480/${m[1]}.webp`, `/pix/${m[1]}.jpg`, `/pix/${m[1]}.jpeg`, `/pix/${m[1]}.png`, `/pix/${m[1]}.webp`]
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

  const extCss = new Set();   // stylesheets van Google Fonts / Font Awesome die de pagina's gebruiken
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
            for (const m of html.matchAll(/href="(https:\/\/(?:fonts\.googleapis\.com|cdnjs\.cloudflare\.com)\/[^"]+)"/g)) {
              extCss.add(m[1].replace(/&amp;/g, '&'));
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
  // Lettertypen uit style.css: eigen /fonts/*.woff2 (sinds 3.1.157) en eventueel nog een Google Fonts-@import.
  try {
    const css = await fetch(`/style.css?v=${VERSION}`).then((x) => x.text());
    for (const m of css.matchAll(/@import\s+url\(\s*['"]?(https:\/\/fonts\.googleapis\.com\/[^'")]+)['"]?\s*\)/g)) extCss.add(m[1]);
    const ext = await caches.open(EXT_CACHE);
    for (const font of new Set([...css.matchAll(/url\(\s*['"]?(\/fonts\/[^'")]+\.woff2)['"]?\s*\)/g)].map((m) => m[1]))) {
      const res = await fetch(font, { cache: 'no-cache' }).catch(() => null);
      if (res && res.ok) await ext.put(font, res); else failed++;
    }
  } catch { failed++; }
  if (!(await warmExternal(extCss))) failed++;
  await caches.open(PIX_CACHE).then((c) => trimCache(c, PIX_CACHE_MAX_ENTRIES));
  await caches.open(IMAGE_CACHE).then((c) => trimCache(c, IMAGE_CACHE_MAX_ENTRIES));

  // Alleen als alles gelukt is markeren; anders bij het volgende bezoek opnieuw (wat er al is, blijft).
  if (failed === 0) await pages.put(WARM_MARKER, new Response(VERSION));
  return failed === 0 ? 'ok' : `failed:${failed}`;
}

/**
 * Fonts + Font Awesome voor offline: de stylesheets én de woff2-bestanden die erin staan.
 * Beide hosts sturen CORS-headers, dus gewone (niet-opaque) antwoorden. true = gelukt.
 */
async function warmExternal(cssUrls) {
  const cache = await caches.open(EXT_CACHE);
  let ok = true;
  for (const cssUrl of cssUrls) {
    try {
      const res = await fetch(cssUrl, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) { ok = false; continue; }
      const css = await res.clone().text();
      await cache.put(cssUrl, res);
      const fonts = new Set();
      // Alle woff2-bronnen: ook Google's "/l/font?kit=…" (geen .woff2 in de naam, wel format('woff2')).
      for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)\s*format\(\s*['"]?woff2/g)) fonts.add(new URL(m[1], cssUrl).href);
      for (const m of css.matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)) fonts.add(new URL(m[1], cssUrl).href);
      for (const f of fonts) {
        if (await cache.match(f)) continue; // vaste URL: hebben we al
        const fr = await fetch(f, { mode: 'cors', credentials: 'omit' }).catch(() => null);
        if (fr && fr.ok) await cache.put(f, fr);
      }
    } catch {
      ok = false;
    }
  }
  return ok;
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
      .then(() => self.clients.claim())
  );
});

// ---------------------------------------------------------------- fetch

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts + Font Awesome: vaste URL's, dus uit de cache (ook offline iconen en letters).
  if (EXT_HOSTS.includes(url.hostname)) {
    staleWhileRevalidate(event, EXT_CACHE, EXT_CACHE_MAX_ENTRIES, true);
    return;
  }
  // Overige externe adressen (n8n, weer, webcam, analytics…): niet via de SW.
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isImage = req.destination === 'image';

  // Bedrijfsfoto's: network-first, offline uit PIX_CACHE (op pad, zonder query).
  if (path.startsWith('/pix/')) {
    networkFirst(event, {
      cacheName: PIX_CACHE,
      key: path,
      maxEntries: PIX_CACHE_MAX_ENTRIES,
      okTypes: ['basic'],
      fallback: () => pixFallback(path, isImage)
    });
    return;
  }

  // Manifest: network-first zodat background_color / icons altijd actueel zijn.
  if (path === '/manifest.json') {
    networkFirst(event, { cacheName: CACHE_NAME });
    return;
  }

  // HTML: network-first (nieuwe app.js?v= na deploy), offline de bewaarde pagina, anders offline.html.
  if (req.mode === 'navigate' || req.destination === 'document') {
    const key = pageKey(url);
    networkFirst(event, {
      cacheName: PAGES_CACHE,
      key,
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

  // Gegevens: network-first (na roosterwissel geen oude bus-schedule.json), offline de bewaarde kopie.
  if ((path.startsWith('/data/') || path.startsWith('/locales/')) && /\.json$/i.test(path)) {
    networkFirst(event, { cacheName: PAGES_CACHE, key: path });
    return;
  }

  // CSS/JS met ?v=: network-first. Offline: deze versie, of een andere versie van hetzelfde bestand
  // (een offline bewaarde pagina kan nog naar een vorige ?v= verwijzen).
  if (/[?&]v=/.test(url.search) && /\.(css|js)$/i.test(path)) {
    networkFirst(event, {
      cacheName: CACHE_NAME,
      fallback: () => matchFirst([CACHE_NAME], [req], { ignoreSearch: true })
    });
    return;
  }

  // Overige eigen afbeeldingen (galerij, hero, logo's): network-first, vaste cache.
  // Galerij groot niet bewaard? Dan de miniatuur.
  if (isImage || /\.(jpe?g|png|gif|webp|svg|avif)$/i.test(path)) {
    networkFirst(event, {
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

  // Eigen lettertypen (/fonts/, sinds 3.1.157): vaste cache, net als de externe lettertypen.
  if (path.startsWith('/fonts/')) {
    staleWhileRevalidate(event, EXT_CACHE, EXT_CACHE_MAX_ENTRIES);
    return;
  }

  // Overig (o.a. JS/CSS zonder ?v=, sitemap): cache-first met verversen op de achtergrond.
  staleWhileRevalidate(event, CACHE_NAME);
});
