/**
 * sitemap.xml: vaste pagina's + EN/EL-pagina van elk actief bedrijf.
 * Opmaak als CursorKNBD-intern/scripts/sync-sitemap.mjs.
 *
 * lastmod per bedrijfspagina: blijft staan zoals in de huidige sitemap, tenzij de pagina
 * in deze build inhoudelijk verandert (dan: vandaag). Bestandsdatums zeggen in een
 * GitHub Action niets (na een checkout is alles "vandaag").
 */
import { businessSlug } from './business-page.mjs';

export const STATIC_PAGES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/wishlist.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/index-el.html', changefreq: 'daily', priority: '1.0' },
  { path: '/install.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/install-el.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/wishlist-el.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/bus.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/bus-el.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/beaches.html', changefreq: 'monthly', priority: '0.7' },
  { path: '/beaches-el.html', changefreq: 'monthly', priority: '0.7' },
  { path: '/beach-kala-nera.html', changefreq: 'monthly', priority: '0.7' },
  { path: '/beach-kala-nera-el.html', changefreq: 'monthly', priority: '0.7' },
  { path: '/t-form.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/t-form-el.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/info.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/info-el.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/privacy.html', changefreq: 'yearly', priority: '0.4' },
  { path: '/privacy-el.html', changefreq: 'yearly', priority: '0.4' },
  { path: '/about.html', changefreq: 'yearly', priority: '0.4' },
  { path: '/about-el.html', changefreq: 'yearly', priority: '0.4' },
  { path: '/events.html', changefreq: 'weekly', priority: '0.7' },
  { path: '/events-el.html', changefreq: 'weekly', priority: '0.7' },
  { path: '/flights.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/flights-el.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/useful-numbers.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/useful-numbers-el.html', changefreq: 'monthly', priority: '0.5' },
  { path: '/gallery.html', changefreq: 'monthly', priority: '0.6' },
  { path: '/gallery-el.html', changefreq: 'monthly', priority: '0.6' },
];

/** Bestaande sitemap → Map("/business/x.html" → "YYYY-MM-DD"), ongeacht www of niet. */
export function readLastmods(xml) {
  const map = new Map();
  for (const m of String(xml ?? '').matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
    map.set(m[1], m[2].trim());
  }
  return map;
}

/** Sheet-kolom Datum "24-03-2026 17:31:08" → "2026-03-24" */
const parseDatum = (raw) => {
  const m = String(raw ?? '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/**
 * @param {object[]} activeRows
 * @param {{origin:string, previous:Map<string,string>, changedPaths:Set<string>, today:string}} o
 *   changedPaths: "/business/x.html" voor pagina's die in deze build inhoudelijk veranderden
 */
export function buildSitemap(activeRows, { origin, previous, changedPaths, today }) {
  const slugs = [...new Set(activeRows.map((b) => businessSlug(b.Name)))].sort((a, b) => a.localeCompare(b, 'en'));
  const byS = new Map(activeRows.map((b) => [businessSlug(b.Name), b]));
  const lastmod = (p, biz) => (changedPaths.has(p) ? today : previous.get(p) || parseDatum(biz.Datum) || today);

  const parts = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (const p of STATIC_PAGES) {
    parts.push('  <url>', `    <loc>${origin}${p.path}</loc>`, `    <changefreq>${p.changefreq}</changefreq>`, `    <priority>${p.priority}</priority>`, '  </url>');
  }
  for (const slug of slugs) {
    for (const p of [`/business/${slug}.html`, `/business/${slug}-el.html`]) {
      parts.push('    <url>', `        <loc>${origin}${p}</loc>`, `        <lastmod>${lastmod(p, byS.get(slug))}</lastmod>`, '        <priority>0.8</priority>', '    </url>');
    }
  }
  parts.push('</urlset>', '');
  return { xml: parts.join('\n'), urls: STATIC_PAGES.length + slugs.length * 2 };
}
