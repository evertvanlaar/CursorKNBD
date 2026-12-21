/**
 * Homepage-blokken uit dezelfde bedrijfsgegevens als de pagina's:
 *   <!-- N8N_SCHEMA_START/END -->  ItemList LD+JSON, in index.html én index-el.html
 *   <!-- N8N_SEO_START/END -->     verborgen lijst met links (EN in index.html, EL in index-el.html)
 * Overgenomen uit CursorKNBD-intern/scripts/sync-index-seo.mjs (zelfde opmaak en volgorde).
 */
import { businessSlug } from './business-page.mjs';

const LOC_DICT = {
  'Kala Nera': 'Καλά Νερά',
  'Kato Gatzea': 'Κάτω Γατζέα',
  'Ano Gatzea': 'Άνω Γατζέα',
  Koropi: 'Κορώπη',
  Milies: 'Μηλιές',
  Vizitsa: 'Βυζίτσα',
  Afissos: 'Αφήσσος',
};

const categoryLabelEN = {
  Camp: 'Camping & Caravan site',
  Drink: 'Bar & Café',
  Eat: 'Restaurant & Taverna',
  Other: 'Local Business',
  Rent: 'Rental Service',
  Shop: 'Local Shop & Boutique',
  Sleep: 'Hotel & Accommodation',
  Travel: 'Travel Agency & Tours',
};

const categoryLabelEL = {
  Camp: 'Κάμπινγκ',
  Drink: 'Μπαρ & Καφετέρια',
  Eat: 'Εστιατόριο & Ταβέρνα',
  Other: 'Τοπική Επιχείρηση',
  Rent: 'Υπηρεσία Ενοικίασης',
  Shop: 'Τοπικό Κατάστημα',
  Sleep: 'Ξενοδοχείο & Διαμονή',
  Travel: 'Ταξιδιωτικό Γραφείο',
};

const CATEGORY_ORDER = ['Camp', 'Drink', 'Eat', 'Other', 'Rent', 'Shop', 'Sleep', 'Travel'];

const jsonLdEmbed = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const str = (v) => String(v ?? '').trim();
const locEn = (raw) => str(raw) || 'Kala Nera';
const locEl = (raw) => LOC_DICT[locEn(raw)] ?? locEn(raw);

const categoryRank = (cat) => {
  const idx = CATEGORY_ORDER.indexOf(str(cat) || 'Other');
  return idx === -1 ? CATEGORY_ORDER.indexOf('Other') : idx;
};

const absoluteAssetUrl = (photoField, origin) => {
  const raw = str(photoField);
  if (!raw) return `${origin}/pix/nophoto.jpg`;
  if (/^https?:\/\//i.test(raw)) return raw.replace(/^https?:\/\/(www\.)?kalanera\.gr\b/i, origin);
  let p = raw.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
  if (!p.startsWith('pix/')) p = `pix/${p.replace(/^pix\/?/, '')}`;
  return `${origin}/${p}`;
};

/** @returns {{schemaScript:string, sectionEN:string, sectionEL:string, count:number}} */
export function buildIndexBlocks(activeRows, origin) {
  const rows = [...activeRows].sort((a, b) =>
    categoryRank(a.Category) - categoryRank(b.Category) || str(a.Name).localeCompare(str(b.Name), 'en'));

  const itemListElement = [];
  const liEN = [];
  const liEL = [];
  rows.forEach((biz, i) => {
    const nameEN = str(biz.Name);
    const nameEL = str(biz.Name_EL) || nameEN;
    const slug = businessSlug(nameEN);
    const cat = str(biz.Category) || 'Other';
    const pageEN = `${origin}/business/${slug}.html`;
    const pageEL = `${origin}/business/${slug}-el.html`;
    const tel = str(biz.Phone) === '-' ? '' : str(biz.Phone);

    const lb = {
      '@type': 'LocalBusiness',
      name: nameEN,
      url: pageEN,
      image: absoluteAssetUrl(biz.PhotoURL, origin),
      address: { '@type': 'PostalAddress', addressLocality: locEn(biz.Location), addressRegion: 'Pelion', postalCode: '37010', addressCountry: 'GR' },
    };
    if (nameEL !== nameEN) lb.alternateName = nameEL;
    if (tel) lb.telephone = tel;
    itemListElement.push({ '@type': 'ListItem', position: i + 1, item: lb });

    const phraseEN = `${escapeHtml(nameEN)} — ${categoryLabelEN[cat] ?? categoryLabelEN.Other} in ${escapeHtml(locEn(biz.Location))}, Pelion.`;
    const phraseEL = `«${escapeHtml(nameEL)}» · ${escapeHtml(categoryLabelEL[cat] ?? categoryLabelEL.Other)} · ${escapeHtml(locEl(biz.Location))}, Πήλιο.`;
    liEN.push(`<li><h3 style="display:inline; font-size:inherit; margin:0;"><a href="${escapeHtml(pageEN)}">${escapeHtml(nameEN)}</a></h3><span> - ${phraseEN}</span></li>`);
    liEL.push(`<li><h3 style="display:inline; font-size:inherit; margin:0;"><a href="${escapeHtml(pageEL)}">${escapeHtml(nameEL)}</a></h3><span> — ${phraseEL}</span></li>`);
  });

  return {
    schemaScript: `<script type="application/ld+json">${jsonLdEmbed({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement })}</script>`,
    sectionEN: `<section id="seo-directory" style="display:none;" aria-hidden="true"><h2>Local Businesses in Kala Nera</h2><ul>${liEN.join('')}</ul></section>`,
    sectionEL: `<section id="seo-directory" style="display:none;" aria-hidden="true"><h2>Επιχειρήσεις στα Καλά Νερά</h2><ul>${liEL.join('')}</ul></section>`,
    count: rows.length,
  };
}

/** Vervang de inhoud tussen <!-- START --> en <!-- END --> (inspringing en regeleinden blijven). */
export function replaceBetweenMarkers(source, startTag, endTag, content) {
  const start = `<!-- ${startTag} -->`;
  const end = `<!-- ${endTag} -->`;
  const s = source.indexOf(start);
  const e = source.indexOf(end);
  if (s === -1 || e === -1 || e < s) throw new Error(`Markers ${startTag} / ${endTag} niet gevonden`);
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  // Behoud de inspringing van de END-marker (index-el.html springt 4 spaties in).
  const lineStart = source.lastIndexOf('\n', e) + 1;
  const indent = source.slice(lineStart, e);
  return `${source.slice(0, s + start.length)}${nl}${content}${nl}${indent}${source.slice(e)}`;
}
