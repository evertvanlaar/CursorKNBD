/**
 * Stap 8: gedeelde kop (desktopmenu) en footer van het nieuwe ontwerp.
 * Gebruikt door tools/build/business-page.mjs (bedrijfspagina's) en door
 * tools/build/apply-v2-chrome.mjs (de vaste pagina's in de hoofdmap).
 */

const TXT = {
  en: {
    bus: 'Bus', events: 'Events', flights: 'Flights', guide: 'Pelion guide', photos: 'Photos', fav: 'Favorites',
    beaches: 'Beaches', numbers: 'Useful numbers', numbersNav: 'Useful numbers', biz: 'List your business', about: 'About', privacy: 'Privacy', contact: 'Contact',
    install: 'Install App', navLabel: 'Main menu', brand: 'Kala Nera Guide',
    lead: 'Where to eat, stay and shop in Kala Nera and the wider Pelion area, with the local bus times and events.',
    discover: 'Discover', practical: 'Practical', owners: 'For businesses',
    ownersText: 'Run a taverna, shop or rental in the area? Your business can be in the guide too.',
    busLong: 'Bus timetable', flightsLong: 'Flights Volos (VOL)', social: 'Social',
    getApp: 'Get the app', playAria: 'Get Kala Nera Guide on Google Play', playAlt: 'Get it on Google Play',
    qrAria: 'Scan QR code — open Kala Nera Guide on Google Play', qrAlt: 'QR code: Google Play — Kala Nera Guide',
    iosAria: 'Install Kala Nera Guide on iPhone via Safari', iosTitle: 'Add via Safari', iosNote: 'Free · No App Store',
    fbAria: 'Kala Nera on Facebook',
    legal: '© 2027 Kala Nera Guide. E-Project all rights reserved',
    creditBy: 'Developed by', creditAsk: 'interested in a digital solution for your business too?',
    creditUrl: 'https://kanteklik.gr/?lang=en',
    tabsLabel: 'Primary', tabHome: 'Home', tabGuide: 'Guide', tabMore: 'More',
    langOther: '<span lang="el" aria-label="Ελληνικά">EL</span>',
  },
  el: {
    bus: 'Λεωφορείο', events: 'Εκδηλώσεις', flights: 'Πτήσεις', guide: 'Οδηγός Πηλίου', photos: 'Φωτογραφίες', fav: 'Αγαπημένα',
    beaches: 'Παραλίες', numbers: 'Χρήσιμα τηλέφωνα', numbersNav: 'Τηλέφωνα', biz: 'Προσθήκη επιχείρησης', about: 'Σχετικά', privacy: 'Απόρρητο', contact: 'Επικοινωνία',
    install: 'Εγκατάσταση Εφαρμογής', navLabel: 'Κύριο μενού', brand: 'Οδηγός Καλών Νερών',
    lead: 'Πού θα φάτε, θα μείνετε και θα ψωνίσετε στα Καλά Νερά και στο Πήλιο, με τα δρομολόγια του λεωφορείου και τις εκδηλώσεις.',
    discover: 'Ανακαλύψτε', practical: 'Πρακτικά', owners: 'Για επιχειρήσεις',
    ownersText: 'Έχετε ταβέρνα, κατάστημα ή ενοικιαζόμενα στην περιοχή; Η επιχείρησή σας μπορεί να μπει στον οδηγό.',
    busLong: 'Δρομολόγια λεωφορείου', flightsLong: 'Πτήσεις Βόλου (VOL)', social: 'Κοινωνικά',
    getApp: 'Λήψη εφαρμογής', playAria: 'Λήψη Οδηγού Καλών Νερών από το Google Play', playAlt: 'Διαθέσιμο στο Google Play',
    qrAria: 'Σάρωση QR — Google Play Οδηγός Καλών Νερών', qrAlt: 'QR κωδικός: Google Play — Kala Nera Guide',
    iosAria: 'Εγκατάσταση στο iPhone μέσω Safari', iosTitle: 'Μέσω Safari', iosNote: 'Δωρεάν · Χωρίς App Store',
    fbAria: 'Καλά Νερά στο Facebook',
    legal: '© 2027 Οδηγός Καλών Νερών. E-Project όλα τα δικαιώματα διατηρούνται',
    creditBy: 'Ανάπτυξη από την', creditAsk: 'θέλετε κι εσείς μια ψηφιακή λύση για την επιχείρησή σας;',
    creditUrl: 'https://kanteklik.gr/?lang=el',
    tabsLabel: 'Κύρια πλοήγηση', tabHome: 'Αρχική', tabGuide: 'Οδηγός', tabMore: 'Περισσότερα',
    langOther: '<span lang="en" aria-label="English">EN</span>',
  },
};

const page = (base, el) => `${base}${el ? '-el' : ''}.html`;

/** Pagina-adressen voor de taal, met voorvoegsel ('' of '../'). */
function hrefs(el, prefix) {
  const p = (b) => prefix + page(b, el);
  return {
    home: prefix + (el ? 'index-el.html' : 'index.html'),
    bus: p('bus'), events: p('events'), flights: p('flights'), beaches: p('beaches'), guide: p('info'), photos: p('gallery'),
    fav: p('wishlist'), numbers: p('useful-numbers'), biz: p('t-form'), about: p('about'), privacy: p('privacy'),
    install: p('install'),
  };
}

/** Tekst voor de mobiele taalknop (EL of EN). */
export function v2LangLabel(el) {
  return TXT[el ? 'el' : 'en'].langOther;
}

/**
 * Desktopmenu (vervangt <ul class="nav-links" id="nav-list">…</ul>).
 * current: bus | events | flights | beaches | guide | photos | numbers | fav | '' (actieve pagina krijgt aria-current)
 */
export function v2Nav({ el = false, prefix = '', current = '', langAltHref, indent = '            ' }) {
  const t = TXT[el ? 'el' : 'en'];
  const h = hrefs(el, prefix);
  const cur = (k) => (current === k ? ' aria-current="page"' : '');
  const li = (k, cls = '', label = t[k]) => `<li${cls ? ` class="${cls}"` : ''}><a href="${h[k]}"${cur(k)}>${label}</a></li>`;
  return [
    `<ul class="nav-links v2-nav" id="nav-list" aria-label="${t.navLabel}">`,
    `    ${li('bus')}`,
    `    ${li('events')}`,
    `    ${li('flights')}`,
    `    ${li('beaches')}`,
    `    ${li('guide')}`,
    `    ${li('photos', 'v2-nav__photos')}`,
    `    ${li('numbers', 'v2-nav__numbers', t.numbersNav)}`,
    `    <li class="v2-nav__fav"><a href="${h.fav}"${cur('fav')} title="${t.fav}"><i class="fa-solid fa-heart menu-heart" aria-hidden="true"></i><span class="v2-sr">${t.fav}</span></a></li>`,
    `    <li id="menu-install-item" class="mobile-only-item"><a href="#" onclick="triggerManualInstall(event)"><i class="fa fa-download" style="color: var(--install-color) !important;" aria-hidden="true"></i> ${t.install}</a></li>`,
    `    <li class="v2-nav__lang"><a href="${langAltHref}" class="lang-link">${t.langOther}</a></li>`,
    `</ul>`,
  ].join('\n' + indent);
}

/** Hartje in de mobiele kop, links van de taalknop (Favorieten staat niet meer in de onderbalk). app.js zet het aantal erbij. */
export function v2FavLink({ el = false, prefix = '', current = '' }) {
  const t = TXT[el ? 'el' : 'en'];
  return `<a href="${hrefs(el, prefix).fav}" class="fav-link-mobile"${current === 'fav' ? ' aria-current="page"' : ''} aria-label="${t.fav}"><i class="fa-solid fa-heart" aria-hidden="true"></i></a>`;
}

/**
 * Onderbalk op mobiel: Home, Bus, Events, Gids, More.
 * current: home | bus | events | guide | ''
 */
export function v2BottomNav({ el = false, prefix = '', current = '', indent = '' }) {
  const t = TXT[el ? 'el' : 'en'];
  const h = hrefs(el, prefix);
  const tab = (k, icon, label) => `        <a href="${h[k]}"${current === k ? ' aria-current="page"' : ''}><i class="fa-solid ${icon}"></i><span>${label}</span></a>`;
  return [
    `<nav class="bottom-nav" aria-label="${t.tabsLabel}">`,
    `    <div class="bottom-nav-inner">`,
    tab('home', 'fa-house', t.tabHome),
    tab('bus', 'fa-bus', t.bus),
    tab('events', 'fa-calendar-days', t.events),
    tab('guide', 'fa-compass', t.tabGuide),
    `        <a href="#" data-more><i class="fa-solid fa-ellipsis"></i><span>${t.tabMore}</span></a>`,
    `    </div>`,
    `</nav>`,
  ].join('\n' + indent);
}

/** Footer (vervangt <footer class="site-footer">…</footer>). */
export function v2Footer({ el = false, prefix = '' }) {
  const t = TXT[el ? 'el' : 'en'];
  const h = hrefs(el, prefix);
  const link = (k, label = t[k]) => `<li><a href="${h[k]}">${label}</a></li>`;
  const badge = `${prefix}pix/google-play-badge-${el ? 'el' : 'en'}.png`;
  const qr = `${prefix}pix/play-store-qr-${el ? 'el' : 'en'}.png`;
  const play = 'https://play.google.com/store/apps/details?id=com.kalanera.app';
  return `<footer class="site-footer v2-footer">
    <div class="v2-footer__inner">
        <div class="v2-footer__brand">
            <a href="${h.home}" class="v2-footer__logo"><img src="${prefix}logo.png" alt="" width="40" height="40" loading="lazy"><span>${t.brand}</span></a>
            <p class="footer-lead">${t.lead}</p>
            <div class="footer-install-strip footer-install-strip--compact">
                <div class="footer-install-strip__stack">
                    <span class="footer-install-strip__label">${t.getApp}</span>
                    <div class="footer-install-strip__actions">
                        <a href="${play}" class="play-store-badge play-store-badge--footer js-play-store-promo js-play-store-android" target="_blank" rel="noopener noreferrer" aria-label="${t.playAria}"><img src="${badge}" width="135" height="40" alt="${t.playAlt}" loading="lazy"></a>
                        <a href="${play}" class="footer-install-qr footer-install-qr--play footer-install-qr--icon-only js-play-store-promo js-play-store-android" aria-label="${t.qrAria}"><img src="${qr}" width="76" height="76" alt="${t.qrAlt}" loading="lazy"></a>
                    </div>
                </div>
                <a href="${h.install}" class="install-badge install-badge--footer install-badge--ios-only js-install-ios-promo" aria-label="${t.iosAria}"><span class="install-badge__icon" aria-hidden="true"><i class="fa-brands fa-safari"></i></span><span class="install-badge__text"><span class="install-badge__title">${t.iosTitle}</span><span class="install-badge__note">${t.iosNote}</span></span><i class="fa-solid fa-chevron-right install-badge__chevron" aria-hidden="true"></i></a>
            </div>
        </div>
        <nav class="v2-footer__group" aria-label="${t.discover}">
            <h3>${t.discover}</h3>
            <ul>
                ${link('events')}
                ${link('guide')}
                ${link('photos')}
            </ul>
        </nav>
        <nav class="v2-footer__group" aria-label="${t.practical}">
            <h3>${t.practical}</h3>
            <ul>
                ${link('bus', t.busLong)}
                ${link('flights', t.flightsLong)}
                ${link('numbers')}
                ${link('fav')}
            </ul>
        </nav>
        <div class="v2-footer__group v2-footer__owners">
            <h3>${t.owners}</h3>
            <p>${t.ownersText}</p>
            <a class="v2-footer__cta" href="${h.biz}">${t.biz}</a>
        </div>
    </div>
    <div class="v2-footer__bottom">
        <ul class="v2-footer__links">
            <li><a href="${h.about}">${t.about}</a></li>
            <li><a href="mailto:info@kanteklik.nl">${t.contact}</a></li>
            <li><a href="${h.privacy}">${t.privacy}</a></li>
            <li class="footer-column"><h3 class="v2-sr">${t.social}</h3><span class="social-icons"><a href="https://www.facebook.com/kalanera.info" target="_blank" rel="noopener noreferrer" class="social-icon" aria-label="${t.fbAria}"><i class="fab fa-facebook-f" aria-hidden="true"></i></a></span></li>
        </ul>
        <p class="footer-legal">${t.legal}</p>
        <p class="v2-footer__credit">${t.creditBy} <a class="v2-footer__maker" href="${t.creditUrl}" target="_blank" rel="noopener">Kanteklik.gr</a> — <a class="v2-footer__ask" href="${t.creditUrl}#contact" target="_blank" rel="noopener">${t.creditAsk}</a></p>
    </div>
</footer>`;
}

/** Scriptje in <head>: zet licht/donker vóór de eerste weergave (alleen op pagina's die donker aankunnen). */
export const V2_THEME_SCRIPT = `<script>try{var p=localStorage.getItem('kalanera_theme')||'auto';document.documentElement.setAttribute('data-theme',p==='dark'||(p==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light')}catch(e){}</script>`;
