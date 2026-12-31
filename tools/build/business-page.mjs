/**
 * Bedrijfspagina's: één sjabloon voor business/{slug}.html (EN) en business/{slug}-el.html (EL).
 * Bron: data/local-businesses.json (uit de Google Sheet). Aangeroepen door tools/build/build-site.mjs.
 * Voorheen de n8n Code-node "Generate HTML & Base64" (CursorKNBD-intern/n8n/n8n-business-page-template.js).
 * Hier wijzigen; daarna `node tools/build/build-site.mjs` draaien.
 */

import { v2Nav, v2Footer, v2LangLabel } from './v2-chrome.mjs';
import { CONSENT_COMMENT, CONSENT_GA_SCRIPT } from './consent-ga.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PHOTO_WIDTHS = [480, 960, 1600];
/** Naam van de fotograaf per bestand in pix/ (data/photo-credits.json); zonder vermelding komt er geen regel. */
const PHOTO_CREDITS = JSON.parse(fs.readFileSync(path.join(SITE_ROOT, 'data', 'photo-credits.json'), 'utf8'));
/**
 * Hoofdfoto in de maat die het scherm nodig heeft (pix/w480, w960, w1600; gemaakt door tools/images/photos.mjs):
 * AVIF via <picture>, anders WebP (srcset), anders het origineel (src). Alleen als alle drie de maten bestaan.
 * sizes: de foto vult het vak met object-fit: cover; bij een liggende foto bepaalt de hoogte van het vak de
 * benodigde breedte (mobiel vak 412×297 → ±1,3× de schermbreedte, desktop vak 531×398 → ±710 px).
 */
function photoSources(imgSrc) {
  const m = String(imgSrc).match(/^\.\.\/pix\/([^/]+)\.(jpe?g|png)$/i);
  if (!m) return null;
  const has = (ext) => PHOTO_WIDTHS.every((w) => fs.existsSync(path.join(SITE_ROOT, 'pix', `w${w}`, `${m[1]}.${ext}`)));
  const set = (ext) => PHOTO_WIDTHS.map((w) => `../pix/w${w}/${m[1]}.${ext} ${w}w`).join(', ');
  const sizes = '(max-width: 767px) 130vw, (max-width: 1023px) 110vw, 710px';
  return {
    avif: has('avif') ? `<source type="image/avif" srcset="${set('avif')}" sizes="${sizes}">` : '',
    webp: has('webp') ? ` srcset="${set('webp')}" sizes="${sizes}"` : '',
  };
}

let SITE_ORIGIN = 'https://kalanera.gr';

const dict = {
  Camp: 'Καμπινγκ',
  Drink: 'Ποτό',
  Eat: 'Φαγητό',
  Other: 'Άλλο',
  Rent: 'Ενοικιάσεις',
  Shop: 'Ψώνια',
  Sleep: 'Διαμονή',
  Travel: 'Ταξίδια',
  'Kala Nera': 'Καλά Νερά',
  'Kato Gatzea': 'Κάτω Γατζέα',
  'Ano Gatzea': 'Άνω Γατζέα',
  Koropi: 'Κορώπη',
  Milies: 'Μηλιές',
  Vizitsa: 'Βυζίτσα',
  Afissos: 'Αφησσος',
};

const t = (text, isGreek) => {
  if (!isGreek) return text;
  return dict[text] ?? text;
};

const categoryToSchemaType = (categoryRaw) => {
  const c = String(categoryRaw ?? '').trim();
  const m = {
    Camp: 'Campground',
    Eat: 'Restaurant',
    Drink: 'BarOrPub',
    Sleep: 'LodgingBusiness',
    Shop: 'Store',
    Rent: 'LocalBusiness',
    Travel: 'TravelAgency',
    Other: 'LocalBusiness',
  };
  return m[c] || 'LocalBusiness';
};

const categorySectionSlug = (cat) =>
  String(cat || 'other')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'other';

const categoryFaSolid = (categoryRaw) => {
  const m = {
    Eat: 'fa-utensils',
    Drink: 'fa-glass-cheers',
    Sleep: 'fa-bed',
    Shop: 'fa-shopping-cart',
    Rent: 'fa-car',
    Travel: 'fa-route',
    Camp: 'fa-campground',
    Other: 'fa-tag',
  };
  return m[String(categoryRaw ?? '').trim()] || 'fa-tag';
};

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const jsonLdEmbed = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

/** Relative ../pix/ for business/*.html — same origin on kalanera.gr and www (no cross-site img). */
const businessPixSrc = (photoField) => {
  const fallback = '../pix/nophoto.jpg';
  const raw = String(photoField ?? '').trim();
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw)) {
    const m = raw.match(/\/pix\/[^?#'"\s]+/i);
    if (m && /kalanera\.gr\b/i.test(raw)) return '..' + m[0];
    if (/kalanera\.gr\b/i.test(raw)) return fallback;
    return raw;
  }
  let path = raw.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
  if (!path.startsWith('pix/')) {
    path = path.replace(/^pix\/?/, '');
    path = 'pix/' + path;
  }
  return '../' + path;
};

/** Absolute URL for OG/Twitter/JSON-LD only. */
const absoluteAssetUrl = (photoField) => {
  const rel = businessPixSrc(photoField);
  if (/^https?:\/\//i.test(rel)) return rel;
  const pix = rel.replace(/^\.\./, '');
  return `${SITE_ORIGIN}${pix.startsWith('/') ? pix : '/' + pix}`;
};

const telForLd = (p) => {
  const s = String(p ?? '').trim();
  if (!s || s === '-') return '';
  return s;
};

const telHref = (p) => telForLd(p).replace(/\s+/g, '');

/**
 * Sheet-kolom AMA-MHTE-GEMI → één of meer contactrijen.
 * kind: mhte | ama | gemi | license — label EN/EL via regLabel().
 * Prefix in de waarde wordt weggelaten. Delen met | → meerdere rijen.
 */
const parseRegEntries = (raw) => {
  const text = String(raw ?? '').trim();
  if (!text || text === '-') return [];

  const parts = text
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((part) => {
    const isMhte =
      /MH\s*\.?\s*T\s*\.?\s*E/i.test(part) ||
      /Μ\s*\.?\s*Η\s*\.?\s*Τ\s*\.?\s*Ε/i.test(part) ||
      /\b0726[A-ZΑ-Ω0-9]/i.test(part) ||
      /\b0762[A-ZΑ-Ω0-9]/i.test(part);

    const isGemi = /(?:^|[\s|/])(?:GEMI|ΓΕΜΗ)\b/i.test(part);

    const isAma =
      /(?:^|[\s|/])(?:AMA|ΑΜΑ|ΜΑΓ|MAG)\b/i.test(part) ||
      /Αριθμός\s+Μητρώου\s+Ακινήτου/i.test(part) ||
      /^0{3,}\d{7,}$/.test(
        part.replace(/^(?:AMA|ΑΜΑ|ΜΑΓ|MAG|License|Licence)\s*:?\s*/i, '').trim(),
      );

    let kind = 'license';
    if (isMhte) kind = 'mhte';
    else if (isGemi) kind = 'gemi';
    else if (isAma) kind = 'ama';

    let value = part
      .replace(
        /^(?:MH\s*\.?\s*T\s*\.?\s*E\s*\.?|Μ\s*\.?\s*Η\s*\.?\s*Τ\s*\.?\s*Ε\s*\.?)\s*:?\s*/i,
        '',
      )
      .replace(/^(?:License|Licence)\s*:?\s*/i, '')
      .replace(/^(?:ΜΑΓ\/License|MAG\/License)\s*:?\s*/i, '')
      .replace(/^(?:AMA|ΑΜΑ|ΜΑΓ|MAG)\s*:?\s*/i, '')
      .replace(/^(?:GEMI|ΓΕΜΗ)\s*:?\s*/i, '')
      .trim();

    if (!value) value = part;
    return { kind, value };
  });
};

/** Contact-label voor registratienummer (EN of EL). */
const regLabel = (kind, isGreek) => {
  const labels = {
    mhte: 'MH.T.E.',
    ama: isGreek ? 'ΑΜΑ' : 'AMA',
    gemi: isGreek ? 'ΓΕΜΗ' : 'GEMI',
    license: isGreek ? 'Άδεια' : 'License',
  };
  return labels[kind] || labels.license;
};

/** Link text for Website row: "Facebook" instead of long profile.php URLs; own domains stay as hostname. */
const websiteDisplayLabel = (url) => {
  const raw = String(url ?? '').trim();
  if (!raw || raw === '-') return '';

  const labelFromHost = (host, path) => {
    const h = host.replace(/^(www|m|mobile)\./i, '').toLowerCase();
    const p = (path || '').toLowerCase();
    const known = [
      ['facebook.com', 'Facebook'],
      ['fb.com', 'Facebook'],
      ['instagram.com', 'Instagram'],
      ['tiktok.com', 'TikTok'],
      ['twitter.com', 'X'],
      ['x.com', 'X'],
      ['youtube.com', 'YouTube'],
      ['youtu.be', 'YouTube'],
      ['linkedin.com', 'LinkedIn'],
      ['pinterest.com', 'Pinterest'],
      ['tripadvisor.com', 'TripAdvisor'],
      ['tripadvisor.gr', 'TripAdvisor'],
      ['wa.me', 'WhatsApp'],
      ['api.whatsapp.com', 'WhatsApp'],
      ['whatsapp.com', 'WhatsApp'],
      ['t.me', 'Telegram'],
      ['telegram.me', 'Telegram'],
      ['linktr.ee', 'Linktree'],
      ['bit.ly', 'Link'],
    ];
    for (const [suffix, label] of known) {
      if (h === suffix || h.endsWith('.' + suffix)) return label;
    }
    if (h.includes('booking.com')) return 'Booking.com';
    if (h.includes('airbnb.')) return 'Airbnb';
    if (h === 'google.com' || h.endsWith('.google.com')) {
      return p.includes('/maps') ? 'Google Maps' : 'Google';
    }
    if (h === 'goo.gl' || h === 'maps.app.goo.gl') return 'Google Maps';
    return h;
  };

  try {
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(href);
    return labelFromHost(u.hostname, u.pathname);
  } catch {
    const lower = raw.toLowerCase();
    if (lower.includes('facebook.com') || lower.includes('fb.com')) return 'Facebook';
    if (lower.includes('instagram.com')) return 'Instagram';
    if (lower.includes('tripadvisor')) return 'TripAdvisor';
    if (raw.length > 36) return raw.slice(0, 33) + '…';
    return raw;
  }
};

const stripHtml = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const gtagSafeName = (name) => String(name ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");


/** Slug zoals altijd: Name in kleine letters, alles behalve a-z0-9 wordt '-'. */
export const businessSlug = (name) =>
  String(name ?? '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

/**
 * @param {object} biz rij uit local-businesses.json
 * @param {{origin:string, appVersion:string, focus?:string[]|null, preview?:boolean}} opts
 *   preview: Status "Preview" in de sheet — pagina bestaat al op het echte adres, maar met noindex
 *   en zonder link vanaf de homepage of in de sitemap (goedkeuren door Status op "Active" te zetten).
 * @returns {{en:string, el:string, slug:string}}
 */
export function renderBusinessPages(row, { origin, appVersion, focus = null, preview = false }) {
  SITE_ORIGIN = origin;
  // Spaties voor/achter een sheet-waarde ("Vergos Dimitrios ", "Kato Gatzea ") horen nergens in de pagina.
  const biz = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
  const slug = businessSlug(biz.Name);

  const generateHTML = (name, isGreek) => {
    const lang = isGreek ? 'el' : 'en';

    const summaryRaw = isGreek ? biz.Summary_el_imp : biz.Summary_en_imp;
    const summary = summaryRaw && String(summaryRaw).trim() !== '' && summaryRaw !== '-' ? String(summaryRaw).trim() : '';


    const catEn = String(biz.Category ?? 'Other').trim() || 'Other';
    const cat = t(catEn, isGreek);
    const loc = t(biz.Location, isGreek);
    const locEn = t(biz.Location, false);
    const catIcon = categoryFaSolid(catEn);

    const tabHome = isGreek ? 'Αρχική' : 'Home';
    const tabFav = isGreek ? 'Αγαπημένα' : 'Favorites';
    const tabGuide = isGreek ? 'Οδηγός' : 'Guide';
    const tabMore = isGreek ? 'Περισσότερα' : 'More';
    const tabBus = isGreek ? 'Λεωφορείο' : 'Bus';
    const navMenuAria = isGreek ? 'Άνοιγμα μενού' : 'Open menu';

    const lblCategory = isGreek ? 'Κατηγορία' : 'Category';
    const lblPelion = isGreek ? 'Πήλιο' : 'Pelion';
    const lblPhone = isGreek ? 'Τηλέφωνο' : 'Phone';
    const lblEmail = 'Email';
    const lblWebsite = isGreek ? 'Ιστοσελίδα' : 'Website';
    const lblViewPhoto = isGreek ? 'Προβολή πλήρους φωτογραφίας' : 'View full photo';
    const lblQuickActions = isGreek ? 'Γρήγορες ενέργειες' : 'Quick actions';
    const lblReviews = isGreek ? 'Κριτικές' : 'Reviews';
    const lblReviewsAria = isGreek ? 'Κριτικές στο Google' : 'Reviews on Google';
    const lblLocation = isGreek ? 'Τοποθεσία' : 'Location';
    const lblMapsAria = isGreek ? 'Άνοιγμα στο Google Maps' : 'Open in Google Maps';
    const lblCall = isGreek ? 'Κλήση' : 'Call';
    const lblRoute = isGreek ? 'Διαδρομή' : 'Route';
    const lblShare = isGreek ? 'Κοινοποίηση' : 'Share';
    const lblSave = isGreek ? 'Προσθήκη στα αγαπημένα' : 'Save to favorites';
    const lblContact = isGreek ? 'Στοιχεία επικοινωνίας' : 'Contact details';
    const bottomNavAria = isGreek ? 'Κύρια πλοήγηση' : 'Primary';

    const ix = isGreek ? 'index-el.html' : 'index.html';
    const langAltPath = isGreek ? `${slug}.html` : `${slug}-el.html`;
    const pageUrl = `${SITE_ORIGIN}/business/${slug}${isGreek ? '-el' : ''}.html`;
    const alternateEn = `${SITE_ORIGIN}/business/${slug}.html`;
    const alternateEl = `${SITE_ORIGIN}/business/${slug}-el.html`;

    const metaDescPlain =
      summary
        ? stripHtml(summary).slice(0, 160)
        : `${isGreek ? 'Ανακαλύψτε το ' + name : 'Discover ' + name} - ${cat} in ${loc}.`;
    const ogTitle = `${name} — Kala Nera Guide`;
    const pageTitle = `${name} | Kala Nera Guide`;

    const otherNameRaw = isGreek
      ? biz.Name && String(biz.Name).trim() && String(biz.Name).trim() !== String(name).trim()
        ? String(biz.Name).trim()
        : ''
      : biz.Name_EL && String(biz.Name_EL).trim() && String(biz.Name_EL).trim() !== String(name).trim()
        ? String(biz.Name_EL).trim()
        : '';

    const schemaType = categoryToSchemaType(catEn);
    const tel = telForLd(biz.Phone);
    const email = String(biz.Email ?? '').trim();
    const hasEmail = email && email !== '-';

    const safeWebsite = (biz.Website || '').trim();
    const websiteHref =
      safeWebsite && safeWebsite !== '-' && !safeWebsite.startsWith('http')
        ? `https://${safeWebsite}`
        : safeWebsite && safeWebsite !== '-'
          ? safeWebsite
          : '';

    const licenseRaw = [
      biz['AMA-MHTE-GEMI'],
      biz.AMA_MHTE_GEMI,
      biz['AMA MHTE GEMI'],
    ]
      .map((v) => String(v ?? '').trim())
      .find((v) => v && v !== '-');
    const licenseNo = licenseRaw || '';
    const regEntries = parseRegEntries(licenseNo);

    const imgSrc = businessPixSrc(biz.PhotoURL);
    const photoPic = photoSources(imgSrc);
    const credit = PHOTO_CREDITS[imgSrc.split('/').pop()];
    const creditName = credit ? escapeHtml(isGreek ? credit.el : credit.en) : '';
    const creditHtml = credit ? `\n        <p class="biz-v2__credit">${isGreek ? 'Φωτογραφία' : 'Photo'}: ${credit.url ? `<a href="${escapeHtml(credit.url)}" target="_blank" rel="noopener noreferrer">${creditName}</a>` : creditName}</p>` : '';
    const photoPicOpen = photoPic && photoPic.avif ? `<picture>${photoPic.avif}` : '';
    const photoPicClose = photoPicOpen ? '</picture>' : '';
    const imgSrcAbsolute = absoluteAssetUrl(biz.PhotoURL);
    const focusStyle = focus && focus.length === 3 ? ` style="--focus-m:${focus[0]};--focus-t:${focus[1]};--focus-d:${focus[2]}"` : '';
    const imgAlt = isGreek ? `${name} στα ${loc}` : `${name} in ${loc}`;

    const locForSearch = String(locEn || biz.Location || 'Kala Nera').trim();
    const reviewUrl = `https://www.google.com/search?q=${encodeURIComponent(biz.Name + ' ' + locForSearch + ' reviews')}`;
    const mapsUrl =
      (biz.GoogleMapsLink && String(biz.GoogleMapsLink).trim()) ||
      `https://www.google.com/maps/search/${encodeURIComponent(biz.Name + ' ' + locForSearch)}`;
    const gtagBiz = gtagSafeName(biz.Name);

    const breadcrumbLd = {
      '@type': 'BreadcrumbList',
      '@id': `${pageUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: isGreek ? 'Αρχική' : 'Home',
          item: `${SITE_ORIGIN}/${ix}`,
        },
        { '@type': 'ListItem', position: 2, name, item: pageUrl },
      ],
    };

    const businessLd = {
      '@type': schemaType,
      '@id': `${pageUrl}#business`,
      name,
      ...(otherNameRaw ? { alternateName: otherNameRaw } : {}),
      image: imgSrcAbsolute,
      url: pageUrl,
      description: metaDescPlain,
      address: {
        '@type': 'PostalAddress',
        addressLocality: locEn,
        addressRegion: 'Pelion',
        postalCode: '37010',
        addressCountry: 'GR',
      },
      ...(tel ? { telephone: tel } : {}),
      ...(websiteHref ? { sameAs: websiteHref } : {}),
      ...(regEntries.length
        ? {
            identifier: regEntries.map((e) => ({
              '@type': 'PropertyValue',
              name: regLabel(e.kind, isGreek),
              value: e.value,
            })),
          }
        : {}),
    };

    const ldGraph = { '@context': 'https://schema.org', '@graph': [breadcrumbLd, businessLd] };

    // Contactlijst (stap 8d): één rij per gegeven, label klein boven de waarde.
    const row = (icon, label, valueHtml, extraClass = '') =>
      `          <li class="biz-v2__row${extraClass}"><i class="fa-solid ${icon}" aria-hidden="true"></i><span class="biz-v2__row-text"><span class="biz-v2__row-label">${escapeHtml(label)}</span>${valueHtml}</span></li>`;
    const contactRows = [];
    if (tel) contactRows.push(row('fa-phone', lblPhone, `<a href="tel:${escapeHtml(telHref(tel))}" onclick="gtag('event', 'click_phone', {'biz_name': '${gtagBiz}'})">${escapeHtml(tel)}</a>`));
    if (hasEmail) contactRows.push(row('fa-envelope', lblEmail, `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`));
    if (websiteHref) contactRows.push(row('fa-globe', lblWebsite, `<a href="${escapeHtml(websiteHref)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(websiteHref)}" onclick="gtag('event', 'click_website', {'biz_name': '${gtagBiz}'})">${escapeHtml(websiteDisplayLabel(websiteHref))}</a>`));
    contactRows.push(row('fa-star', lblReviews, `<a href="${escapeHtml(reviewUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(lblReviewsAria)}" onclick="gtag('event', 'click_reviews', {'biz_name': '${gtagBiz}'})">Google</a>`));
    for (const entry of regEntries) {
      contactRows.push(row('fa-id-card', regLabel(entry.kind, isGreek), `<span class="biz-v2__row-value">${escapeHtml(entry.value)}</span>`, ' biz-v2__row--reg'));
    }
    const contactListHtml = `        <ul class="biz-v2__contact" aria-label="${escapeHtml(lblContact)}">\n${contactRows.join('\n')}\n        </ul>\n`;
    const descriptionHtml = summary ? `        <p class="biz-v2__desc">${escapeHtml(summary)}</p>\n` : '';
    const altNameHtml = otherNameRaw ? `        <p class="biz-v2__alt" lang="${isGreek ? 'en' : 'el'}">${escapeHtml(otherNameRaw)}</p>\n` : '';
    const sharePayloadText = escapeHtml(metaDescPlain);
    const callBtn = tel
      ? `<a href="tel:${escapeHtml(telHref(tel))}" class="biz-v2__btn biz-v2__btn--primary" onclick="gtag('event', 'click_phone', {'biz_name': '${gtagBiz}'})"><i class="fa-solid fa-phone" aria-hidden="true"></i>${escapeHtml(lblCall)}</a>`
      : '';
    const routeBtn = `<a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="biz-v2__btn${tel ? '' : ' biz-v2__btn--primary'}" aria-label="${escapeHtml(lblMapsAria)}" onclick="gtag('event', 'open_maps', {'biz_name': '${gtagBiz}'})"><i class="fa-solid fa-location-dot" aria-hidden="true"></i>${escapeHtml(lblRoute)}</a>`;
    const shareBtn = `<button type="button" class="biz-v2__btn biz-v2__btn--icon share-btn" aria-label="${escapeHtml(lblShare)}" title="${escapeHtml(lblShare)}" data-share-title="${escapeHtml(ogTitle)}" data-share-text="${sharePayloadText}" data-share-url="${escapeHtml(pageUrl)}" data-share-source="biz_detail"><i class="fa-solid fa-share-nodes" aria-hidden="true"></i></button>`;
    const siteLangScript = isGreek ? "  <script>window.SITE_LANGUAGE = 'el';</script>\n" : '';

    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
${siteLangScript}  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="theme-color" content="#4a6c4a">
${preview ? '  <meta name="robots" content="noindex, nofollow">\n' : ''}  ${CONSENT_COMMENT}\n  ${CONSENT_GA_SCRIPT}
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(metaDescPlain)}">
  <link rel="canonical" href="${pageUrl}">
  <link rel="alternate" hreflang="en" href="${alternateEn}" />
  <link rel="alternate" hreflang="el" href="${alternateEl}" />
  <link rel="alternate" hreflang="x-default" href="${alternateEn}" />
  <meta property="og:title" content="${escapeHtml(ogTitle)}">
  <meta property="og:description" content="${escapeHtml(metaDescPlain)}">
  <meta property="og:image" content="${escapeHtml(imgSrcAbsolute)}">
  <meta property="og:url" content="${pageUrl}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Kala Nera Guide">
  <meta property="og:locale" content="${isGreek ? 'el_GR' : 'en_GB'}">
  <meta property="og:locale:alternate" content="${isGreek ? 'en_GB' : 'el_GR'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(ogTitle)}">
  <meta name="twitter:description" content="${escapeHtml(metaDescPlain)}">
  <meta name="twitter:image" content="${escapeHtml(imgSrcAbsolute)}">
  <script type="application/ld+json">${jsonLdEmbed(ldGraph)}</script>
  <link rel="icon" type="image/png" href="../favicon.png">
  <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="../style.css?v=${appVersion}">
  <link rel="stylesheet" href="../css/v2.css?v=${appVersion}">
  <link rel="stylesheet" href="../css/business-v2.css?v=${appVersion}">
  <link rel="manifest" href="/manifest.json">
</head>
<body class="biz-detail-page v2 v2-dark">
  <header class="site-header"><nav class="main-nav"><div class="nav-container">
        <a href="../${escapeHtml(ix)}" class="logo logo--with-tag" aria-label="${isGreek ? 'Οδηγός Καλών Νερών — αρχική' : 'Kala Nera Guide — home'}"><span class="logo-main">${isGreek ? 'Καλά <span>Νερά</span>' : 'Kala <span>Nera</span>'}</span><span class="logo-tag" aria-hidden="true">Guide</span></a>
        <a href="${escapeHtml(langAltPath)}" class="lang-link-mobile">${v2LangLabel(isGreek)}</a>
        <a id="weather-open" href="https://www.meteoblue.com/en/weather/forecast/week/kal%c3%a1-ner%c3%a1_greece_261556" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><div class="weather-icon-container"><span id="weather-icon"></span><span id="weather-temp">--°C</span></div></a>
        <button class="menu-toggle" id="mobile-menu" type="button" aria-label="${escapeHtml(navMenuAria)}" title="${escapeHtml(navMenuAria)}"><span class="bar"></span><span class="bar"></span><span class="bar"></span><span class="bar"></span></button>
        ${v2Nav({ el: isGreek, prefix: '../', langAltHref: langAltPath, indent: '        ' })}
      </div></nav></header>
  <main class="biz-v2" id="top">
    <article class="biz-v2__wrap">
      <div class="biz-v2__media">
        <button type="button" class="biz-detail-card__image-btn biz-v2__photo" aria-label="${escapeHtml(lblViewPhoto)}">${photoPicOpen}<img src="${escapeHtml(imgSrc)}"${photoPic ? photoPic.webp : ''} alt="${escapeHtml(imgAlt)}" class="biz-detail-card__image" width="800" height="500" loading="eager" fetchpriority="high" onerror="this.onerror=null;if(this.parentNode.tagName==='PICTURE')this.parentNode.querySelectorAll('source').forEach(function(s){s.remove()});this.removeAttribute('srcset');this.src='../pix/nophoto.jpg'"${focusStyle}>${photoPicClose}</button>
        <button type="button" class="wishlist-btn biz-v2__save" data-biz-name="${escapeHtml(biz.Name)}" onclick="toggleWishlist('${gtagBiz}', this)" aria-label="${escapeHtml(lblSave)}" title="${escapeHtml(lblSave)}"><i class="fa-regular fa-heart" aria-hidden="true"></i></button>${creditHtml}
      </div>
      <div class="biz-v2__body">
        <h1 class="biz-v2__title">${escapeHtml(name)}</h1>
${altNameHtml}        <p class="biz-v2__meta"><span><i class="fa-solid ${catIcon}" aria-hidden="true"></i>${escapeHtml(cat)}</span><span>${escapeHtml(loc)}, ${escapeHtml(lblPelion)}</span></p>
        <div class="biz-v2__actions biz-detail-actions" aria-label="${escapeHtml(lblQuickActions)}">${callBtn}${routeBtn}${shareBtn}</div>
${descriptionHtml}${contactListHtml}      </div>
    </article>
  </main>
  ${v2Footer({ el: isGreek, prefix: '../' })}
  <nav class="bottom-nav" aria-label="${escapeHtml(bottomNavAria)}"><div class="bottom-nav-inner">
      <a href="../${escapeHtml(ix)}"><i class="fa-solid fa-house"></i><span>${escapeHtml(tabHome)}</span></a>
      <a href="../bus${isGreek ? '-el' : ''}.html"><i class="fa-solid fa-bus"></i><span>${escapeHtml(tabBus)}</span></a>
      <a href="../wishlist${isGreek ? '-el' : ''}.html"><i class="fa-solid fa-heart"></i><span>${escapeHtml(tabFav)}</span></a>
      <a href="../info${isGreek ? '-el' : ''}.html"><i class="fa-solid fa-compass"></i><span>${escapeHtml(tabGuide)}</span></a>
      <a href="#" data-more><i class="fa-solid fa-ellipsis"></i><span>${escapeHtml(tabMore)}</span></a>
    </div></nav>
  <script src="../app.js?v=${appVersion}"></script>
  <script src="../js/v2.js?v=${appVersion}"></script>
</body>
</html>`;
  };

  return { slug, en: generateHTML(biz.Name, false), el: generateHTML(biz.Name_EL || biz.Name, true) };
}
