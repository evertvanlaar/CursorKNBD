#!/usr/bin/env node
/**
 * Bouwt alles wat uit de bedrijvenlijst volgt, uit één bron: data/local-businesses.json
 * (de Google Sheet, gepubliceerd door n8n "kalanera-localbusiness-publish-json").
 *
 *   business/{slug}.html + {slug}-el.html   Status "Active" en "Preview"
 *   index.html / index-el.html              LD+JSON ItemList en verborgen lijst (alleen "Active")
 *   sitemap.xml                             vaste pagina's + bedrijven (alleen "Active")
 *
 * Status "Preview": de pagina staat op het echte adres om te bekijken, met noindex,
 * zonder kaart in de app (app.js toont alleen "Active") en zonder link vanaf de homepage.
 * Goedkeuren = Status op "Active" zetten en publish-json draaien.
 *
 *   node tools/build/build-site.mjs           schrijf de bestanden
 *   node tools/build/build-site.mjs --check   schrijf niets; exit 1 als er iets zou veranderen
 *   --origin=https://…                        ander domein (standaard https://kalanera.gr)
 *
 * Paginabestanden zonder rij met Status Active/Preview worden gemeld, niet verwijderd.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBusinessPages } from './business-page.mjs';
import { buildIndexBlocks, replaceBetweenMarkers } from './index-seo.mjs';
import { buildSitemap, readLastmods } from './sitemap.mjs';
import { validateRows, photoFile } from './validate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const ORIGIN = (args.find((a) => a.startsWith('--origin=')) || '--origin=https://kalanera.gr').slice(9).replace(/\/$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const abs = (p) => path.join(ROOT, p);
const read = (p) => (fs.existsSync(abs(p)) ? fs.readFileSync(abs(p), 'utf8') : null);
// Volg de regeleinden van het bestaande bestand (Windows-checkout: CRLF, GitHub Action: LF), nieuw = LF.
const sameEol = (prev, s) => {
  const lf = s.replace(/\r\n/g, '\n');
  return prev && prev.includes('\r\n') ? lf.replace(/\n/g, '\r\n') : lf;
};
// Een nieuwe asset-versie (?v=) is geen inhoudelijke wijziging voor de sitemap.
const sansVersion = (s) => String(s ?? '').replace(/\?v=[\w.-]+/g, '').replace(/\r\n/g, '\n');

const appVersion = read('asset-version.txt').trim();
const payload = JSON.parse(read('data/local-businesses.json'));
const rows = Array.isArray(payload) ? payload : payload.rows;
const focusData = JSON.parse(read('data/photo-focus.json')).photos || {};

const status = (r) => String(r.Status ?? '').trim().toLowerCase();
const active = rows.filter((r) => status(r) === 'active');
const preview = rows.filter((r) => status(r) === 'preview');

// 0. Controle (fouten: exit 1; de pagina's worden toch gebouwd, zodat je het resultaat kunt zien)
const check = validateRows([...active, ...preview], { root: ROOT, origin: ORIGIN, focusPhotos: focusData });

const writes = []; // { file, content, status }
const queue = (file, raw) => {
  const prev = read(file);
  const content = sameEol(prev, raw);
  if (prev === content) return false;
  writes.push({ file, content, status: prev === null ? 'nieuw' : 'gewijzigd' });
  return prev === null || sansVersion(prev) !== sansVersion(content);
};

// 1. Bedrijfspagina's
const pageFiles = new Set();
const changedPaths = new Set();
for (const biz of [...active, ...preview]) {
  const isPreview = status(biz) === 'preview';
  const focus = (focusData[photoFile(biz.PhotoURL)] || {}).detail || null;
  const { slug, en, el } = renderBusinessPages(biz, { origin: ORIGIN, appVersion, focus, preview: isPreview });
  for (const [file, html] of [[`business/${slug}.html`, en], [`business/${slug}-el.html`, el]]) {
    if (pageFiles.has(file)) throw new Error(`Twee bedrijven met dezelfde slug: ${file} ("${biz.Name}")`);
    pageFiles.add(file);
    if (queue(file, html) && !isPreview) changedPaths.add(`/${file}`);
  }
}
const orphans = fs.readdirSync(abs('business')).filter((f) => f.endsWith('.html') && !pageFiles.has(`business/${f}`));

// 2. Homepage-blokken (alleen Active)
const blocks = buildIndexBlocks(active, ORIGIN);
for (const [file, section] of [['index.html', blocks.sectionEN], ['index-el.html', blocks.sectionEL]]) {
  let html = read(file);
  html = replaceBetweenMarkers(html, 'N8N_SCHEMA_START', 'N8N_SCHEMA_END', blocks.schemaScript);
  html = replaceBetweenMarkers(html, 'N8N_SEO_START', 'N8N_SEO_END', section);
  queue(file, html);
}

// 3. Sitemap (alleen Active)
const sitemap = buildSitemap(active, { origin: ORIGIN, previous: readLastmods(read('sitemap.xml')), changedPaths, today: TODAY });
queue('sitemap.xml', sitemap.xml);

// Uitvoer
if (!CHECK) for (const w of writes) fs.writeFileSync(abs(w.file), w.content);
console.log(`${active.length} actief · ${preview.length} preview · ${pageFiles.size} pagina's · index ${blocks.count} bedrijven · sitemap ${sitemap.urls} adressen`);
console.log(`${writes.length} bestand(en) ${CHECK ? 'zouden wijzigen' : 'geschreven'}${changedPaths.size ? ` · ${changedPaths.size} pagina's inhoudelijk anders (nieuwe lastmod)` : ''}`);
for (const w of writes.slice(0, 40)) console.log(`  ${w.status.padEnd(9)} ${w.file}`);
if (writes.length > 40) console.log(`  … en nog ${writes.length - 40}`);
if (preview.length) console.log('Preview (noindex, niet op de homepage):');
for (const r of preview) {
  const v = check.byName.get(String(r.Name).trim()) || { errors: [], warnings: [] };
  const n = v.errors.length + v.warnings.length;
  console.log(`  ${n ? '✗' : '✓'} ${String(r.Name).trim()}: ${n ? `${n} punt(en) open, zie hieronder` : 'klaar om op Active te zetten'}`);
}
if (orphans.length) console.log(`Pagina's zonder rij met Status Active/Preview (niet aangeraakt):\n  ${orphans.join('\n  ')}`);
if (check.warnings.length) console.log(`Waarschuwingen (${check.warnings.length}):\n  ${check.warnings.join('\n  ')}`);
if (check.errors.length) console.log(`FOUTEN (${check.errors.length}):\n  ${check.errors.join('\n  ')}`);
if (!check.errors.length && !check.warnings.length) console.log('Controle: alle bedrijven compleet.');
if (check.errors.length || (CHECK && writes.length)) process.exitCode = 1;
