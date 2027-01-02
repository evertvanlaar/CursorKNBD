#!/usr/bin/env node
/**
 * Stap 8: zet het nieuwe ontwerp (kop, desktopmenu, footer, css/v2.css, js/v2.js) op de vaste pagina's
 * in de hoofdmap. Mag opnieuw draaien: bestaande v2-onderdelen worden vervangen, niet verdubbeld.
 *
 *   node tools/build/apply-v2-chrome.mjs          pas toe
 *   node tools/build/apply-v2-chrome.mjs --check  meld alleen welke pagina's afwijken (exit 1 bij verschil)
 *
 * Bedrijfspagina's krijgen hetzelfde via tools/build/business-page.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2Nav, v2Footer, v2BottomNav, v2FavLink, v2LangLabel, V2_THEME_SCRIPT } from './v2-chrome.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECK = process.argv.includes('--check');
const VERSION = fs.readFileSync(path.join(ROOT, 'asset-version.txt'), 'utf8').trim();

/** Pagina's die al helemaal (ook inhoud) op licht én donker zijn ingericht. */
const DARK_READY = new Set(['index', 'bus', 'wishlist', 'info', 'events', 'gallery', 'flights', 'useful-numbers', 'about', 'privacy', 't-form', 'install', 'beaches', 'beach-kala-nera']);
/** Welk menu-item hoort bij welke pagina. */
const CURRENT = { bus: 'bus', events: 'events', flights: 'flights', beaches: 'beaches', 'beach-kala-nera': 'beaches', info: 'guide', gallery: 'photos', 'useful-numbers': 'numbers', wishlist: 'fav' };
/** Welk tabblad in de mobiele onderbalk oplicht. */
const TAB = { index: 'home', bus: 'bus', events: 'events', info: 'guide', beaches: 'guide', 'beach-kala-nera': 'guide' };
const SKIP = new Set(['offline.html']);

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && !SKIP.has(f));
let changed = 0;
for (const file of files) {
  const full = path.join(ROOT, file);
  const raw = fs.readFileSync(full, 'utf8');
  const nl = raw.includes('\r\n') ? '\r\n' : '\n';
  let c = raw.replace(/\r\n/g, '\n');
  if (!c.includes('id="nav-list"')) continue;

  const el = /<html[^>]*\blang="el"/.test(c);
  const base = file.replace(/(-el)?\.html$/, '');
  const dark = DARK_READY.has(base);
  const altMatch = c.match(/<a href="([^"]+)" class="lang-link(?:-mobile)?"/);
  const langAltHref = altMatch ? altMatch[1] : (el ? file.replace('-el.html', '.html') : file.replace('.html', '-el.html'));

  // menu
  const ulStart = c.indexOf('<ul class="nav-links');
  const ulEnd = c.indexOf('</ul>', ulStart) + 5;
  const indent = (c.slice(0, ulStart).match(/[ \t]*$/) || [''])[0];
  c = c.slice(0, ulStart) + v2Nav({ el, current: CURRENT[base] || '', langAltHref, indent }) + c.slice(ulEnd);

  // footer
  const fStart = c.indexOf('<footer class="site-footer');
  if (fStart >= 0) {
    const fEnd = c.indexOf('</footer>', fStart) + 9;
    c = c.slice(0, fStart) + v2Footer({ el }) + c.slice(fEnd);
  }

  // mobiele taalknop als tekst (EL / EN)
  c = c.replace(/(<a [^>]*class="lang-link-mobile"[^>]*>)[\s\S]*?<\/a>/, `$1${v2LangLabel(el)}</a>`);

  // mobiel: hartje (favorieten) links van de taalknop, en de onderbalk
  c = c.replace(/<a [^>]*class="fav-link-mobile"[\s\S]*?<\/a>\s*(?=<a [^>]*class="lang-link-mobile")/g, '');
  c = c.replace(/([ \t]*)(<a [^>]*class="lang-link-mobile")/, `$1${v2FavLink({ el, current: CURRENT[base] || '' })}\n$1$2`);
  const bStart = c.indexOf('<nav class="bottom-nav"');
  if (bStart >= 0) {
    const bEnd = c.indexOf('</nav>', bStart) + 6;
    c = c.slice(0, bStart) + v2BottomNav({ el, current: TAB[base] || '' }) + c.slice(bEnd);
  }

  // weer in de kop opent het weervenster
  if (!c.includes('id="weather-open"')) c = c.replace('<a href="https://www.meteoblue.com', '<a id="weather-open" href="https://www.meteoblue.com');

  // body-klassen
  c = c.replace(/<body([^>]*)>/, (m, attrs) => {
    const cls = (attrs.match(/class="([^"]*)"/) || [, ''])[1].split(/\s+/).filter(Boolean).filter((k) => k !== 'v2' && k !== 'v2-dark');
    cls.push('v2'); if (dark) cls.push('v2-dark');
    const rest = attrs.replace(/\s*class="[^"]*"/, '');
    return `<body${rest} class="${cls.join(' ')}">`;
  });

  // stylesheet na style.css
  c = c.replace(/\n[ \t]*<link rel="stylesheet" href="css\/v2\.css\?v=[^"]*">/g, '');
  c = c.replace(/(<link id="main-stylesheet"[^>]*>)/, `$1\n    <link rel="stylesheet" href="css/v2.css?v=${VERSION}">`);

  // licht/donker vóór de eerste weergave (alleen op pagina's die donker aankunnen)
  c = c.split(V2_THEME_SCRIPT).join('');
  c = c.replace(/\n[ \t]*\n(?=[ \t]*<link id="main-stylesheet")/, '\n');
  if (dark) c = c.replace(/([ \t]*)(<link id="main-stylesheet")/, `$1${V2_THEME_SCRIPT}\n$1$2`);

  // script na app.js
  c = c.replace(/\n[ \t]*<script src="js\/v2\.js\?v=[^"]*"><\/script>/g, '');
  c = c.replace(/([ \t]*)(<script src="app\.js\?v=[^"]*"><\/script>)/, `$1$2\n$1<script src="js/v2.js?v=${VERSION}"></script>`);

  const out = c.replace(/\n/g, nl);
  if (out !== raw) {
    changed++;
    if (CHECK) console.log('wijkt af:', file);
    else fs.writeFileSync(full, out);
  }
}
console.log(CHECK ? `${changed} pagina('s) wijken af` : `${changed} pagina('s) bijgewerkt`);
if (CHECK && changed) process.exit(1);
