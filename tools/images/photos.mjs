#!/usr/bin/env node
/**
 * Foto's van bedrijven klaarmaken voor de site. Doet alleen iets met foto's die het nodig hebben:
 * nieuw, vervangen (andere inhoud dan in data/photo-focus.json), of zonder kaartvarianten.
 *
 *   1. verkleinen   max. 1600 px lange zijde, EXIF-rotatie toegepast, metadata (o.a. GPS) eruit,
 *                   JPEG mozjpeg 78 / PNG palet 80; alleen als het ≥ 10 % scheelt en de foto ≥ 150 KB is.
 *                   Bestandsnaam blijft gelijk, dus PhotoURL in de Sheet blijft kloppen.
 *   2. varianten    pix/w480/<naam>.webp en pix/w960/<naam>.webp (srcset van de kaartjes in app.js),
 *                   pix/w1600/<naam>.webp (bedrijfspagina op telefoons met hoge pixeldichtheid; volle maat),
 *                   en dezelfde drie maten als .avif (bedrijfspagina, <picture>; ±30 % kleiner)
 *   3. focuspunt    in data/photo-focus.json. De echte site draait in headless Chrome; app.js rekent
 *                   met smartcrop zoals altijd, en dit script leest per schermbreedte de object-position
 *                   af (kaartje op de homepage én bedrijfspagina). De regels staan dus alleen in app.js.
 *                   Bedrijven met Status "Preview" worden daarvoor tijdelijk als "Active" geserveerd
 *                   en hun pagina's ter plekke gebouwd: er hoeft vooraf niets gebouwd te zijn.
 *
 *   4. vervangen    een foto die onder dezelfde naam een nieuwe inhoud kreeg, komt in PIX_REPLACED in service-worker.js.
 *                   De app haalt de oude dan bij de eerstvolgende keer openen uit zijn cache.
 *
 * Daarna: node tools/build/build-site.mjs (zet het focuspunt in de bedrijfspagina's).
 *
 *   node tools/images/photos.mjs            doen
 *   node tools/images/photos.mjs --dry      alleen laten zien wat er zou gebeuren
 *   node tools/images/photos.mjs --all      focuspunt van álle bedrijfsfoto's opnieuw meten (~2 min)
 *
 * Eenmalig: npm install --prefix tools (sharp, puppeteer-core, smartcrop). Chrome: CHROME_PATH of standaardpad.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { renderBusinessPages } from '../build/business-page.mjs';
import { photoFile, photoSha, photoTodo, variantName, avifName, VARIANT_WIDTHS } from '../build/validate.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const ALL = args.includes('--all');
const PIX = path.join(ROOT, 'pix');
const FOCUS_FILE = path.join(ROOT, 'data', 'photo-focus.json');
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => fs.existsSync(p));

const MAX_SIDE = 1600;
const MIN_BYTES = 150 * 1024;
const MIN_GAIN = 0.10;
const kb = (n) => `${Math.round(n / 1024)} KB`;

const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'local-businesses.json'), 'utf8'));
const rows = (Array.isArray(payload) ? payload : payload.rows);
const status = (r) => String(r.Status ?? '').trim().toLowerCase();
const shown = rows.filter((r) => ['active', 'preview'].includes(status(r)));
const focusJson = JSON.parse(fs.readFileSync(FOCUS_FILE, 'utf8'));
const focusPhotos = focusJson.photos || {};

// Welke foto's? file → bedrijven die hem gebruiken
const usage = new Map();
for (const r of shown) {
  const f = photoFile(r.PhotoURL);
  if (!f || !fs.existsSync(path.join(PIX, f))) continue; // ontbrekend: meldt build-site als fout
  if (!usage.has(f)) usage.set(f, []);
  usage.get(f).push(r);
}
const targets = [...usage.keys()].filter((f) => ALL || photoTodo(ROOT, f, focusPhotos).length).sort();

if (!targets.length) {
  console.log(`Alle ${usage.size} bedrijfsfoto's zijn klaar (verkleind, varianten, focuspunt). Niets te doen.`);
  process.exit(0);
}
console.log(`${targets.length} foto('s) te doen${ALL ? ' (--all)' : ''}:`);
for (const f of targets) console.log(`  pix/${f}  (${usage.get(f).map((r) => String(r.Name).trim()).join(', ')})${ALL ? '' : `: ${photoTodo(ROOT, f, focusPhotos).join(', ')}`}`);
// Vervangen: stond al in photo-focus.json, maar met een andere inhoud
const replaced = targets.filter((f) => focusPhotos[f]?.sha && photoTodo(ROOT, f, focusPhotos).includes('focuspunt') && focusPhotos[f].sha !== photoSha(path.join(PIX, f)));
if (DRY) { console.log('\n--dry: niets geschreven.'); process.exit(0); }

// 1 + 2. Verkleinen en varianten (bij --all alleen wat echt nodig is)
for (const f of targets) {
  const abs = path.join(PIX, f);
  const todo = photoTodo(ROOT, f, focusPhotos);
  const isNewVersion = todo.includes('focuspunt'); // nieuw of vervangen
  const input = fs.readFileSync(abs);
  if (isNewVersion && input.length >= MIN_BYTES) {
    const meta = await sharp(input).metadata();
    let img = sharp(input).rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
    img = /\.png$/i.test(f)
      ? img.png({ compressionLevel: 9, effort: 10, palette: true, quality: 80 })
      : img.jpeg({ quality: 78, mozjpeg: true, progressive: true });
    const out = await img.toBuffer({ resolveWithObject: true });
    if (1 - out.data.length / input.length >= MIN_GAIN) {
      fs.writeFileSync(abs, out.data);
      console.log(`  ✓ verkleind pix/${f}: ${kb(input.length)} → ${kb(out.data.length)} (${meta.width}x${meta.height} → ${out.info.width}x${out.info.height})`);
    }
  }
  for (const w of VARIANT_WIDTHS) {
    const out = path.join(PIX, `w${w}`, variantName(f));
    if (!isNewVersion && fs.existsSync(out)) continue;
    const buf = await sharp(fs.readFileSync(abs)).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: w >= 1600 ? 76 : 72, effort: 5 }).toBuffer();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buf);
    console.log(`  ✓ variant pix/w${w}/${variantName(f)} (${kb(buf.length)})`);
  }
  for (const w of VARIANT_WIDTHS) {
    const out = path.join(PIX, `w${w}`, avifName(f));
    if (!isNewVersion && fs.existsSync(out)) continue;
    const buf = await sharp(fs.readFileSync(abs)).rotate().resize({ width: w, withoutEnlargement: true }).avif({ quality: 50, effort: 4 }).toBuffer();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buf);
    console.log(`  ✓ variant pix/w${w}/${avifName(f)} (${kb(buf.length)})`);
  }
}

// 3. Focuspunt meten
if (!CHROME) throw new Error('Chrome niet gevonden: zet CHROME_PATH.');
const targetSet = new Set(targets);
const targetRows = targets.flatMap((f) => usage.get(f));
const pages = new Map(); // "/business/slug.html" → html (zonder focus, Preview als Active)
for (const r of targetRows) {
  const { slug, en } = renderBusinessPages(r, { origin: 'https://kalanera.gr', appVersion: fs.readFileSync(path.join(ROOT, 'asset-version.txt'), 'utf8').trim() });
  pages.set(`/business/${slug}.html`, en);
}
const servedJson = JSON.stringify({ ...payload, rows: rows.map((r) => (targetRows.includes(r) ? { ...r, Status: 'Active' } : r)) });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  if (p === '/data/local-businesses.json') return send(TYPES['.json'], servedJson);
  if (pages.has(p)) return send(TYPES['.html'], pages.get(p));
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const SMARTCROP_JS = fs.readFileSync(require.resolve('smartcrop/smartcrop.js'), 'utf8'); // = CDN-versie 2.0.5

// Zelfde breedtes als photo-focus.json "breakpoints": mobiel <768, tablet 768–991, desktop ≥992
const VIEWPORTS = [
  { name: 'mobiel', width: 393, height: 851, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 820, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1366, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(browser, vp) {
  const page = await browser.newPage();
  // Zonder service worker: die herlaadt de pagina bij een nieuwe versie, en dan valt de meting weg (Chrome 159+)
  await page.setBypassServiceWorker(true);
  await page.setViewport(vp);
  await page.evaluateOnNewDocument(() => { window.__KALANERA_FOCUS_OFF = true; });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('smartcrop')) return req.respond({ status: 200, contentType: 'text/javascript', body: SMARTCROP_JS });
    if (u.startsWith(BASE) || u.startsWith('data:')) return req.continue();
    return req.respond({ status: 204, body: '' }); // geen analytics/fonts/webcam/n8n tijdens het meten
  });
  return page;
}

/** Wacht tot de foto's in `sel` een smartcrop-positie hebben (of tot de time-out); alleen doelfoto's. */
async function harvest(page, sel) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    window.scrollTo(0, 0);
  });
  const deadline = Date.now() + 20000;
  let found = [];
  while (Date.now() < deadline) {
    const rowsNow = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((i) => ({
      file: decodeURIComponent((i.getAttribute('src') || '').split('/').pop().split('?')[0]),
      pos: i.dataset.smartcropApplied === '1' ? i.style.objectPosition : null,
      skip: /nophoto/.test(i.currentSrc || i.getAttribute('src') || '') || (i.complete && i.naturalWidth === 0),
    })), sel);
    found = rowsNow.filter((r) => targetSet.has(r.file));
    if (found.every((r) => r.pos || r.skip)) break;
    await sleep(400);
  }
  return found.filter((r) => r.pos);
}

const measured = {}; // file → { magazine: [m,t,d], detail: [m,t,d] }
const put = (file, kind, idx, pos) => {
  measured[file] ??= {};
  measured[file][kind] ??= [null, null, null];
  measured[file][kind][idx] = pos;
};
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  for (const [idx, vp] of VIEWPORTS.entries()) {
    const page = await newPage(browser, vp);
    await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle0' });
    const cats = await page.evaluate(() => [...document.querySelectorAll('#hero-category-tiles button')]
      .filter((b) => b.offsetParent && b.querySelector('i') && b.textContent.trim().length < 12).map((b) => b.textContent.trim()));
    for (const cat of cats) {
      await page.evaluate((cat) => [...document.querySelectorAll('#hero-category-tiles button')].find((b) => b.textContent.trim() === cat)?.click(), cat);
      await sleep(600);
      // kaartjes van het nieuwe ontwerp (3.2.0+); categorieknoppen staan in #hero-category-tiles
      (await harvest(page, '.v2-biz__photo img')).forEach((r) => put(r.file, 'magazine', idx, r.pos));
    }
    await page.close();
    const queue = [...pages.keys()];
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => { // 4 tegelijk
      const p = await newPage(browser, vp);
      while (queue.length) {
        const url = queue.shift();
        await p.goto(`${BASE}${url}`, { waitUntil: 'networkidle0' }).catch(() => {});
        (await harvest(p, '.biz-detail-card__image')).forEach((r) => put(r.file, 'detail', idx, r.pos));
      }
      await p.close();
    }));
    console.log(`  gemeten: ${vp.name}`);
  }
} finally {
  await browser.close();
  server.close();
}

// Alleen volledige reeksen (alle drie de breedtes) opslaan, met de hash van de foto zoals hij nu is.
let ok = 0;
const failed = [];
for (const f of targets) {
  const m = measured[f] || {};
  const entry = { sha: photoSha(path.join(PIX, f)) };
  for (const kind of ['magazine', 'detail']) if (m[kind]?.every(Boolean)) entry[kind] = m[kind];
  if (entry.magazine && entry.detail) { focusPhotos[f] = entry; ok++; } else failed.push(f);
}
const sorted = Object.fromEntries(Object.entries(focusPhotos).filter(([f]) => fs.existsSync(path.join(PIX, f))).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(FOCUS_FILE, JSON.stringify({
  _comment: 'Gegenereerd door tools/images/photos.mjs — niet met de hand bewerken.',
  version: 1,
  breakpoints: focusJson.breakpoints,
  photos: sorted,
}) + '\n');
console.log(`\nphoto-focus.json: ${ok} focuspunt(en) vastgelegd · ${Object.keys(sorted).length} foto's in totaal`);

// 4. Vervangen foto's: laat de app de oude weggooien (service worker, bij activeren)
if (replaced.length) {
  const SW_FILE = path.join(ROOT, 'service-worker.js');
  const sw = fs.readFileSync(SW_FILE, 'utf8');
  const m = sw.match(/^const PIX_REPLACED = \[(.*)\];/m);
  if (!m) throw new Error('PIX_REPLACED niet gevonden in service-worker.js');
  const base = (f) => f.replace(/\.[^.]+$/, '');
  const names = replaced.map(base);
  const old = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).filter((x) => !names.includes(x.split(':')[0]));
  // Hooguit 20: wie een update zo ver mist, krijgt de foto alsnog bij het tweede bezoek (revalidate).
  const list = [...replaced.map((f) => `${base(f)}:${photoSha(path.join(PIX, f))}`), ...old].slice(0, 20);
  fs.writeFileSync(SW_FILE, sw.replace(m[0], () => `const PIX_REPLACED = [${list.map((x) => `'${x}'`).join(', ')}];`));
  console.log(`Vervangen, app gooit de oude weg: ${replaced.join(', ')}`);
  const creditsFile = path.join(ROOT, 'data', 'photo-credits.json');
  const credits = fs.existsSync(creditsFile) ? JSON.parse(fs.readFileSync(creditsFile, 'utf8')) : {};
  for (const f of replaced) if (credits[f]) console.log(`  LET OP pix/${f}: onder de foto staat "${credits[f].en}". Klopt die fotograaf nog? Zie data/photo-credits.json`);
}
if (failed.length) {
  console.log(`Niet gelukt (de app rekent die dan zelf uit in de browser):\n  ${failed.map((f) => `pix/${f}`).join('\n  ')}`);
  process.exitCode = 1;
}
console.log('Volgende stap: node tools/build/build-site.mjs');
