/**
 * app.js - De "hersenen" van de Kala Nera Guide
 */

/** Live site — analytics/webhooks die CORS-ruis op LAN willen vermijden. */
function isKalaneraProductionOrigin() {
    const h = (window.location.hostname || '').toLowerCase();
    return h === 'www.kalanera.gr' || h === 'kalanera.gr';
}

/** LAN / localhost testserver (eigen localStorage, niet kalanera.gr). */
function isLocalDevHost() {
    const h = (window.location.hostname || '').toLowerCase();
    return h === 'localhost'
        || h === '127.0.0.1'
        || h.endsWith('.local')
        || /^192\.168\./.test(h)
        || /^10\./.test(h)
        || /^172\.(1[6-9]|2\d|3[0-1])\./.test(h);
}

let devWebhookSkipLogged = false;
function logDevWebhookSkipOnce(featureLabel) {
    if (devWebhookSkipLogged) return;
    devWebhookSkipLogged = true;
    console.info(`[Kalanera] ${featureLabel}`);
}

/** Zelfde origin als 192.168:5501 — werkt wél op echte telefoon (n8n cross-origin vaak geblokkeerd). */
function devSnapshotUrl(relativePath) {
    return new URL(String(relativePath || '').replace(/^\//, ''), location.origin).href;
}

async function loadLocalDevBusinessSnapshot() {
    if (!isLocalDevHost()) return false;
    try {
        const res = await fetch(devSnapshotUrl('dev/local-businesses.json'), { cache: 'no-store' });
        if (!res.ok) return false;
        const payload = await res.json();
        const rawData = normalizeBusinessWebhookPayload(payload);
        if (!Array.isArray(rawData)) return false;
        const freshData = activeBusinessRows(rawData);
        if (!freshData.length) return false;
        allBusinesses = freshData;
        if (businessSearchText.cache) businessSearchText.cache.clear();
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(freshData));
            const now = new Date();
            const locale = (currentLang === 'el') ? 'el-GR' : 'en-GB';
            const timeString = now.toLocaleDateString(locale) + ' '
                + now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
            localStorage.setItem('kalanera_last_sync', `${timeString} (dev snapshot)`);
        } catch { /* ignore */ }
        console.info('[Kalanera] Bedrijven via dev/local-businesses.json (LAN-mobiel fallback).');
        return true;
    } catch (e) {
        console.warn('[Kalanera] Dev-snapshot bedrijven mislukt', e);
        return false;
    }
}

/** LAN-mobiel: zelfde origin als de pagina (n8n cross-origin vaak geblokkeerd). */
async function loadLocalDevBusSnapshot(dir, dayOffset) {
    if (!isLocalDevHost()) return null;
    const d = String(dir || BUS_DEFAULT_DIR).toLowerCase();
    const off = busClampDayOffset(dayOffset);
    try {
        const res = await fetch(devSnapshotUrl('dev/bus-schedule.json'), { cache: 'no-store' });
        if (res.ok) {
            const payload = await res.json();
            const rows = normalizeBusScheduleRawRows(payload);
            if (rows && rows.length) {
                const meta = parseBusScheduleEnvelopeMeta(payload);
                console.info('[Kalanera] Bus via dev/bus-schedule.json (LAN-mobiel fallback).');
                return busFilterRawRowsToResponse(rows, d, off, {
                    generatedAt: meta.generatedAt,
                    source: 'dev-json',
                });
            }
        }
    } catch (e) {
        console.warn('[Kalanera] Dev-snapshot bus (raw JSON) mislukt', e);
    }
    if (d !== 'volos' || off !== 0) return null;
    try {
        const res = await fetch(devSnapshotUrl('dev/bus-schedule-next-volos.json'), { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data && data.items ? data.items : []);
        if (!list.length) return null;
        console.info('[Kalanera] Bus via dev/bus-schedule-next-volos.json (LAN legacy fallback).');
        return data;
    } catch (e) {
        console.warn('[Kalanera] Dev-snapshot bus mislukt', e);
        return null;
    }
}

const N8N_WEBHOOK_URL = 'https://n8n.vanlaar.cloud/webhook/local-businesses';

/**
 * Bedrijven-databron (zie CursorKNBD-intern/docs/static-business-json-rollout.md).
 * - 'auto'    — productiestandaard: /data/local-businesses.json, webhook als fallback.
 * - 'json'    — altijd statische JSON (zelfde pad), webhook als fallback.
 * - 'webhook' — alleen n8n-webhook (debug of als JSON ontbreekt).
 *
 * Override voor testen (zet ook localStorage kalanera_biz_data_source):
 *   ?bizData=json | ?bizData=webhook
 *   ?bizData=reset — verwijdert override, terug naar BUSINESS_DATA_SOURCE_DEFAULT
 */
const BUSINESS_DATA_SOURCE_DEFAULT = 'auto';
const BUSINESS_JSON_RELATIVE_PATH = 'data/local-businesses.json';
const BUSINESS_JSON_STAGING_RELATIVE_PATH = 'data/local-businesses.staging.json';

function getBusinessDataSourceMode() {
    try {
        const q = new URLSearchParams(location.search);
        const qMode = String(q.get('bizData') || q.get('bizSource') || '').trim().toLowerCase();
        if (qMode === 'reset' || qMode === 'default') {
            try { localStorage.removeItem('kalanera_biz_data_source'); } catch { /* ignore */ }
            console.info('[Kalanera] bizData=reset — databron terug naar standaard:', BUSINESS_DATA_SOURCE_DEFAULT);
            return BUSINESS_DATA_SOURCE_DEFAULT;
        }
        if (qMode === 'json' || qMode === 'static') {
            try { localStorage.setItem('kalanera_biz_data_source', 'json'); } catch { /* ignore */ }
            return 'json';
        }
        if (qMode === 'webhook' || qMode === 'n8n') {
            try { localStorage.setItem('kalanera_biz_data_source', 'webhook'); } catch { /* ignore */ }
            return 'webhook';
        }
        if (qMode === 'auto') {
            try { localStorage.setItem('kalanera_biz_data_source', 'auto'); } catch { /* ignore */ }
            return 'auto';
        }
        const ls = localStorage.getItem('kalanera_biz_data_source');
        if (ls === 'json' || ls === 'webhook' || ls === 'auto') return ls;
    } catch { /* ignore */ }
    return BUSINESS_DATA_SOURCE_DEFAULT;
}

/** @returns {string[]} volgorde van bronnen om te proberen */
function businessDataSourceTryOrder(mode) {
    if (mode === 'json') return ['json', 'webhook'];
    if (mode === 'auto') return ['json', 'webhook'];
    return ['webhook'];
}

function businessJsonFetchUrls() {
    const urls = [sameOriginDataUrl(BUSINESS_JSON_RELATIVE_PATH)];
    try {
        const q = new URLSearchParams(location.search);
        if (q.get('bizStaging') === '1') {
            urls.unshift(sameOriginDataUrl(BUSINESS_JSON_STAGING_RELATIVE_PATH));
        }
    } catch { /* ignore */ }
    if (isLocalDevHost()) {
        urls.push(devSnapshotUrl('dev/local-businesses.json'));
    }
    return urls;
}

function sameOriginDataUrl(relativePath) {
    return new URL(String(relativePath || '').replace(/^\//, ''), location.origin).href;
}

async function parseBusinessDirectoryHttpResponse(response, sourceLabel) {
    if (!response.ok) {
        const bodySnippet = await response.text().catch(() => '');
        console.warn(
            `Businesses ${sourceLabel} niet OK:`,
            response.status,
            bodySnippet.slice(0, 400)
        );
        return null;
    }
    const bodyText = await response.text();
    const trimmed = bodyText.trim();
    let payload;
    if (!trimmed) {
        console.warn(
            `Businesses ${sourceLabel}: lege body (HTTP ${response.status})`
        );
        payload = [];
    } else {
        try {
            payload = JSON.parse(trimmed);
        } catch (parseErr) {
            console.warn(
                `Businesses ${sourceLabel}: geen geldige JSON`,
                parseErr,
                '| snippet:',
                trimmed.slice(0, 400)
            );
            return null;
        }
    }
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload);
        } catch (parseErr) {
            console.warn(`Businesses ${sourceLabel}: dubbele JSON-parse mislukt`, parseErr);
            return null;
        }
    }
    const rawData = normalizeBusinessWebhookPayload(payload);
    if (!Array.isArray(rawData)) {
        console.warn(
            `Businesses ${sourceLabel}: verwacht array of rows[], ontving:`,
            typeof payload,
            payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 15) : payload
        );
        return null;
    }
    return rawData;
}

async function fetchBusinessDirectoryRawRows() {
    const mode = getBusinessDataSourceMode();
    const order = businessDataSourceTryOrder(mode);
    let lastError = null;

    for (const kind of order) {
        if (kind === 'json') {
            const urls = businessJsonFetchUrls();
            for (const url of urls) {
                try {
                    const res = await fetch(url, { cache: 'no-cache' });
                    const raw = await parseBusinessDirectoryHttpResponse(res, `JSON ${url}`);
                    if (raw && raw.length > 0) {
                        console.info('[Kalanera] Bedrijven geladen via statische JSON:', url);
                        return { rawData: raw, source: 'json', mode };
                    }
                    if (raw && raw.length === 0) {
                        console.warn('[Kalanera] Statische JSON leeg — volgende bron:', url);
                    }
                } catch (e) {
                    lastError = e;
                    console.warn('[Kalanera] Statische JSON fetch mislukt:', url, e?.message || e);
                }
            }
            continue;
        }
        if (kind === 'webhook') {
            try {
                const res = await fetch(N8N_WEBHOOK_URL);
                const raw = await parseBusinessDirectoryHttpResponse(res, 'n8n webhook');
                if (raw) {
                    return { rawData: raw, source: 'webhook', mode };
                }
            } catch (e) {
                lastError = e;
                console.warn('Businesses webhook fetch mislukt:', e?.message || e);
            }
        }
    }

    if (lastError) throw lastError;
    return null;
}

/**
 * @param {object[]} rawData
 * @param {{ source?: string }} meta
 * @param {() => void} showData
 */
function applyBusinessDirectoryRows(rawData, meta, showData) {
    const freshData = activeBusinessRows(rawData);
    if (rawData.length > 0 && freshData.length === 0) {
        const sample = rawData[0];
        console.warn(
            'Businesses: alle rijen uitgefilterd op Status≠Active. Voorbeeld Status-waarde:',
            sheetLikeStatusValue(sample),
            '| sleutels:',
            sample && typeof sample === 'object' ? Object.keys(sample).slice(0, 20) : sample
        );
    }
    if (rawData.length === 0) {
        console.warn('Businesses: lege array — check Sheet/tab, n8n of /data/local-businesses.json.');
    }

    if (freshData.length === 0 && allBusinesses.length > 0) {
        console.warn('Businesses: lege lijst genegeerd — bestaande cache behouden.');
        showData();
        return;
    }

    allBusinesses = freshData;

    if (businessSearchText.cache) businessSearchText.cache.clear();

    const now = new Date();
    const locale = (currentLang === 'el') ? 'el-GR' : 'en-GB';
    const timeString = now.toLocaleDateString(locale) + ' '
        + now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const sourceTag = meta && meta.source === 'json' ? ' (static JSON)' : '';

    try {
        if (freshData.length > 0) {
            localStorage.setItem('kalanera_last_sync', timeString + sourceTag);
            localStorage.setItem('kalanera_last_sync_at', now.toISOString());
            localStorage.setItem(STORAGE_KEY, JSON.stringify(freshData));
        }
    } catch (storageErr) {
        console.warn('Bedrijven-cache opslaan mislukt (localStorage):', storageErr);
    }

    showData();
}

/** client-side slots: sleutel dir + Athens kalenderdatum doeldag (niet alleen offset), sync met n8n dayOffset-filter. */
const BUS_STORAGE_KEY = 'kalanera_bus_schedule_cache_v3';
const BUS_JSON_GENERATED_AT_KEY = 'kalanera_bus_json_generated_at';
/** Today + 6 days: seven consecutive Athens calendar days */
const BUS_DAY_OFFSET_MAX = 6;


const BUS_DEFAULT_DIR = 'volos';
/** All `dir` slugs accepted from UI + n8n (must match Google Sheet Direction values). */
const BUS_VALID_DIRS = [
    'volos', 'milies', 'argalasti', 'afissos',
    'vyzitsa', 'pinakates', 'neochori', 'siki', 'promiri', 'katigiorgis', 'milina', 'platanias', 'trikeri',
];


/**
 * Bus-databron (zie CursorKNBD-intern/docs/static-bus-json-rollout.md).
 * - 'auto'    — productiestandaard: /data/bus-schedule.json, n8n-webhook als fallback.
 * - 'json'    — altijd statische JSON (zelfde pad), webhook als fallback.
 * - 'webhook' — alleen n8n-webhook (debug of als JSON ontbreekt).
 *
 * Override voor testen (zet ook localStorage kalanera_bus_data_source):
 *   ?busData=json | ?busData=webhook
 *   ?busData=reset — verwijdert override, terug naar BUS_DATA_SOURCE_DEFAULT
 */
const BUS_DATA_SOURCE_DEFAULT = 'auto';
const BUS_JSON_RELATIVE_PATH = 'data/bus-schedule.json';
const BUS_JSON_STAGING_RELATIVE_PATH = 'data/bus-schedule.staging.json';
const BUS_JSON_WINTER_RELATIVE_PATH = 'data/bus-schedule.winter.json';
const BUS_JSON_SUMMER_RELATIVE_PATH = 'data/bus-schedule.summer.json';

function getBusDataSourceMode() {
    try {
        const q = new URLSearchParams(location.search);
        const qMode = String(q.get('busData') || q.get('busSource') || '').trim().toLowerCase();
        if (qMode === 'reset' || qMode === 'default') {
            try { localStorage.removeItem('kalanera_bus_data_source'); } catch { /* ignore */ }
            console.info('[Kalanera] busData=reset — databron terug naar standaard:', BUS_DATA_SOURCE_DEFAULT);
            return BUS_DATA_SOURCE_DEFAULT;
        }
        if (qMode === 'json' || qMode === 'static') {
            try { localStorage.setItem('kalanera_bus_data_source', 'json'); } catch { /* ignore */ }
            return 'json';
        }
        if (qMode === 'webhook' || qMode === 'n8n') {
            try { localStorage.setItem('kalanera_bus_data_source', 'n8n'); } catch { /* ignore */ }
            return 'webhook';
        }
        if (qMode === 'auto') {
            try { localStorage.setItem('kalanera_bus_data_source', 'auto'); } catch { /* ignore */ }
            return 'auto';
        }
        const ls = localStorage.getItem('kalanera_bus_data_source');
        if (ls === 'json' || ls === 'webhook' || ls === 'auto' || ls === 'n8n') {
            return ls === 'n8n' ? 'webhook' : ls;
        }
    } catch { /* ignore */ }
    return BUS_DATA_SOURCE_DEFAULT;
}

/** @returns {string[]} volgorde van bronnen om te proberen */
function busDataSourceTryOrder(mode) {
    if (mode === 'json') return ['json', 'webhook'];
    if (mode === 'auto') return ['json', 'webhook'];
    return ['webhook'];
}

function busJsonFetchUrls() {
    const urls = [];
    let seasonOverride = '';
    try {
        const q = new URLSearchParams(location.search);
        seasonOverride = String(q.get('busSeason') || q.get('busRoster') || '').trim().toLowerCase();
        if (q.get('busStaging') === '1') {
            urls.push(sameOriginDataUrl(BUS_JSON_STAGING_RELATIVE_PATH));
        }
        if (seasonOverride === 'summer') {
            urls.push(sameOriginDataUrl(BUS_JSON_SUMMER_RELATIVE_PATH));
        } else if (seasonOverride === 'winter') {
            urls.push(sameOriginDataUrl(BUS_JSON_WINTER_RELATIVE_PATH));
        }
    } catch { /* ignore */ }
    urls.push(sameOriginDataUrl(BUS_JSON_RELATIVE_PATH));
    if (isLocalDevHost()) {
        if (seasonOverride === 'summer') {
            urls.push(devSnapshotUrl('dev/bus-schedule.summer.json'));
        } else if (seasonOverride === 'winter') {
            urls.push(devSnapshotUrl('dev/bus-schedule.winter.json'));
        }
        urls.push(devSnapshotUrl('dev/bus-schedule.json'));
    }
    return urls;
}

function normalizeBusScheduleRawRows(payload) {
    if (payload == null) return null;
    if (Array.isArray(payload)) return payload;
    if (typeof payload === 'object' && Array.isArray(payload.rows)) return payload.rows;
    if (typeof payload === 'object' && Array.isArray(payload.data)) return payload.data;
    if (typeof payload === 'object' && Array.isArray(payload.items)) return payload.items;
    return null;
}

function parseBusScheduleEnvelopeMeta(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { generatedAt: null, source: null, scheduleId: null, scheduleLabel: null, validFrom: null, validUntil: null };
    }
    return {
        generatedAt: payload.generatedAt || null,
        source: payload.source || null,
        scheduleId: payload.scheduleId || null,
        scheduleLabel: payload.scheduleLabel || null,
        validFrom: payload.validFrom || null,
        validUntil: payload.validUntil || null,
    };
}


const STORAGE_KEY = 'kalanera_offline_data';

// Check de taal van de huidige pagina
const currentLang = document.documentElement.lang || 'en'; // Nu is Engels de fallback

const translations = {
    'el': {
        'all': 'Όλα',
        'all_locations': 'Όλες οι τοποθεσίες',
        // Categorieën
        'Camp': 'Καμπινγκ',
        'Drink': 'Ποτό',
        'Eat': 'Φαγητό',
        'Other': 'Άλλο',
        'Rent' : 'Ενοικιάσεις',
        'Shop': 'Ψώνια',
        'Sleep': 'Διαμονή',
        'Travel': 'Ταξίδια',
        // Locaties
        'Kala Nera': 'Καλά Νερά',
        'Kato Gatzea': 'Κάτω Γατζέα',
        'Ano Gatzea': 'Άνω Γατζέα',
        'Koropi': 'Κορώπη',
        'Milies': 'Μηλιές',
        'Vizitsa': 'Βυζίτσα',
        'Afissos': 'Άφησσος',
        // Voeg hier de rest van je categorieën en locaties toe
        'pwa_msg': 'Εγκαταστήστε την εφαρμογή για καλύτερη εμπειρία.',
        'pwa_btn': 'Εγκατάσταση',
        // Bus
        'bus_last_updated': 'Τελευταία ενημέρωση',
        'bus_today_none': 'Δεν υπάρχουν άλλα δρομολόγια σήμερα.',
        'bus_unavailable': 'Το πρόγραμμα λεωφορείων δεν είναι διαθέσιμο αυτή τη στιγμή.',
        'bus_arrival_prefix': 'Άφιξη',
        'bus_from': 'Από',
        'bus_stop_label': 'Στάση',
        'bus_stop_highway_bakery': 'Κεντρικός δρόμος',
        'bus_stop_village_butcher': 'Κέντρο/παραλία',
        'bus_showing': 'Εμφάνιση',
        'bus_runs': 'Δρομολόγια',
        'bus_frequency': 'Συχνότητα',
        'bus_departure_el_l1': 'Ώρα στη στάση',
        'bus_departure_el_l2': 'Καλά Νερά',
        'bus_low_freq': 'Ρωτήστε τον οδηγό για επιστροφή',
        'bus_also_prefix': 'Επίσης:',
        'bus_line_berg': 'Ορεινή γραμμή — καθημερινά, στάση στο κέντρο του χωριού.',
        'bus_line_coast': 'Παράκτια γραμμή — καθημερινά, ιδανική για παραλίες.',
        'bus_line_south': 'Νότια γραμμή — καθημερινά.',
        'bus_line_south_east': 'Νότια γραμμή (ανατολικά) — Δευ–Παρ.',
        'bus_heading_today': 'ΣΗΜΕΡΑ',
        'bus_heading_tomorrow_upper': 'ΑΎΡΙΟ',
        'bus_heading_tomorrow': 'Αύριο',
        'bus_heading_weekday_date': '{weekday} {date}',
        'bus_full_title_date': 'Αναχωρήσεις · {date}',
        'bus_full_title_today': 'Αναχωρήσεις σήμερα',
        'bus_timeline_list_aria_date': 'Αναχωρήσεις {date} σε χρονική σειρά',
        'bus_first_departure_title': 'Πρώτο',
        'bus_day_none': 'Δεν υπάρχουν δρομολόγια αυτή την ημέρα.',
        'bus_day_strip_aria': 'Επιλογή ημέρας (Αθήνα, έως 7 ημέρες)',
        'bus_day_strip_hint': '7 ημέρες · τοπικά',
        'bus_pick_day': 'Επιλογή ημέρας',
        'bus_day_input_aria': 'Επιλογή ημέρας για το πρόγραμμα — σήμερα έως έξι ημέρες μπροστά (τοπικό ημερολόγιο Πηλίου)',
        'bus_trust_about_times': 'Για τις ώρες',
        'bus_trust_sheet_title': 'Σχετικά με τις εκτιμήσεις ωρών',
        'bus_trust_dialog_close': 'Κλείσιμο',
        'bus_trust_open_sheet_hint': 'Ανοίγει λεπτομέρειες και επίσημο σύνδεσμο ΚΤΕΛ.',
        'bus_next_heading': 'Επόμενο',
        'bus_origin_kala_nera': 'Καλά Νερά',
        'bus_route_from_to': 'Από: {origin} προς: {dest}',
        'bus_route_origin_only': 'Από {origin}'
    }
};

// Helper functie om tekst te vertalen
function t(text) {
    if (currentLang === 'el' && translations['el'][text]) {
        return translations['el'][text];
    }
    return text; // Fallback naar Engels
}

let allBusinesses = []; 
/** Geselecteerde gebieden (Sheet-waarden Location). Leeg, of alles uit SITE_LOCATION_FILTERS aangevinkt = geen filter. */
let activeLocations = new Set();
/** Home hub (?cat=): null = no category filter (after user clears); default Eat on first load */
let activeCategory = null;
const HUB_DEFAULT_CATEGORY = 'Eat';
let hubCategoryScrollPending = false;
/** Category to restore when hub search is cleared (undefined = not searching). */
let hubCategoryBeforeSearch;
let deferredPrompt; // Global variabele voor PWA
let listMode = (localStorage.getItem('kalanera_list_mode') || 'categories'); // 'categories' | 'az'

/** Webhook: platte array óf `{ rows|data|items: [...] }` (cache-/Respond-node verschillen). */
function normalizeBusinessWebhookPayload(parsed) {
    if (parsed == null) return [];
    if (typeof parsed === 'string') return null;
    if (Array.isArray(parsed)) return parsed;
    if (typeof parsed === 'object') {
        if (Array.isArray(parsed.rows)) return parsed.rows;
        if (Array.isArray(parsed.data)) return parsed.data;
        if (Array.isArray(parsed.items)) return parsed.items;
    }
    return null;
}

function sheetLikeStatusValue(biz) {
    if (!biz || typeof biz !== 'object') return '';
    let s = biz.Status ?? biz.status ?? biz.STATUS;
    if (s != null && String(s).trim() !== '') return s;
    const key = Object.keys(biz).find(
        (k) => String(k).replace(/^\ufeff/, '').trim().toLowerCase() === 'status'
    );
    return key ? biz[key] : '';
}

function businessRowIsActive(biz) {
    return String(sheetLikeStatusValue(biz) ?? '').trim().toLowerCase() === 'active';
}

/** Trim Sheet-velden zodat locatie-/categoriefilters exact matchen (bijv. "Kato Gatzea "). */
function normalizeBusinessDirectoryRow(biz) {
    if (!biz || typeof biz !== 'object') return biz;
    const row = { ...biz };
    if (row.Location != null) row.Location = String(row.Location).trim();
    if (row.Category != null) row.Category = String(row.Category).trim() || 'Other';
    if (row.HighlightUntil != null) row.HighlightUntil = String(row.HighlightUntil).trim();
    if (row.IsNew != null) row.IsNew = String(row.IsNew).trim();
    return row;
}

/** Calendar date YYYY-MM-DD in Europe/Athens (Sheet dates are local Greece). */
let athensYmdFormat = null; // één keer maken: een nieuwe Intl.DateTimeFormat per kaartje kostte op de homepage merkbaar rekentijd
function todayYmdAthens() {
    try {
        if (!athensYmdFormat) {
            athensYmdFormat = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Europe/Athens',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
        }
        return athensYmdFormat.format(new Date());
    } catch (e) {
        return new Date().toISOString().slice(0, 10);
    }
}

/** Parse Sheet date cells: ISO, DD-MM-YYYY, or D/M/YYYY (+ optional time). */
function parseSheetDate(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
        return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    }
    const eu = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (!eu) return null;
    const [, day, month, year] = eu;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function sheetTruthyFlag(raw) {
    const s = String(raw ?? '').trim().toLowerCase();
    return s === 'yes' || s === 'y' || s === 'true' || s === '1' || s === 'x';
}

/**
 * Editorial highlight from Google Sheet (via n8n JSON, no code change per business):
 * - HighlightUntil: last day inclusive (DD-MM-YYYY or YYYY-MM-DD)
 * - IsNew: yes/true while set (optional; prefer HighlightUntil so it expires)
 */
function businessIsHighlighted(biz) {
    if (!biz) return false;
    const until = parseSheetDate(biz.HighlightUntil);
    if (until) return until >= todayYmdAthens();
    return sheetTruthyFlag(biz.IsNew);
}

function businessDirectorySlug(biz) {
    return String(biz && biz.Name ? biz.Name : '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}

function getJustAddedBusinesses() {
    let list = allBusinesses.filter(businessIsHighlighted);
    if (!locationFilterShowsAllBusinesses()) {
        list = list.filter((biz) => activeLocations.has(biz.Location));
    }
    list.sort((a, b) => {
        const ua = parseSheetDate(a.HighlightUntil) || '';
        const ub = parseSheetDate(b.HighlightUntil) || '';
        if (ua !== ub) return ub.localeCompare(ua);
        return compareBusinessDisplayNames(a, b);
    });
    return list.slice(0, 8);
}

function renderJustAddedStrip() {
    const host = document.getElementById('just-added');
    if (!host) return;
    if (!isHomeHubPage()) {
        host.hidden = true;
        host.innerHTML = '';
        return;
    }

    const items = getJustAddedBusinesses();
    if (!items.length) {
        host.hidden = true;
        host.innerHTML = '';
        return;
    }

    const isEl = currentLang === 'el';
    const title = isEl ? 'Πρόσφατα' : 'Just added';
    const labelNew = isEl ? 'Νέο' : 'New';
    const cards = items.map((biz) => {
        const displayName = (isEl && biz.Name_EL) ? biz.Name_EL : biz.Name;
        const bizId = businessDirectorySlug(biz);
        const detailHref = `business/${bizId}${isEl ? '-el' : ''}.html`;
        const img = absolutePhotoUrl(biz.PhotoURL);
        const safeName = String(biz.Name || '').replace(/'/g, "\\'");
        return `
            <a class="just-added-card" href="${detailHref}" onclick="gtag('event', 'click_just_added', {'biz_name': '${safeName}'})">
                <span class="just-added-card__media">
                    <img ${cardImgAttrs(img, '', '200px')} loading="lazy" decoding="async">
                    <span class="biz-new-badge" aria-hidden="true">${labelNew}</span>
                </span>
                <span class="just-added-card__name">${escapeHtml(displayName)}</span>
            </a>`;
    }).join('');

    host.hidden = false;
    host.setAttribute('aria-label', title);
    host.innerHTML = `
        <div class="just-added__head">
            <h2 class="just-added__title">${title}</h2>
        </div>
        <div class="just-added__rail" role="list">${cards}</div>`;
}

function activeBusinessRows(rawData) {
    return rawData.filter(businessRowIsActive).map(normalizeBusinessDirectoryRow);
}

// Icon Map voor categorieën
const iconMap = {
    'Bakery': 'fa-bread-slice', 'Bakker': 'fa-bread-slice', 'Coffee': 'fa-coffee', 'Koffie': 'fa-coffee',
    'Eat': 'fa-utensils', 'Eten': 'fa-utensils', 'Drink': 'fa-glass-cheers', 'Pub': 'fa-beer',
    'Shop': 'fa-shopping-cart', 'Other': 'fa-shopping-bag', 'Supermarket': 'fa-shopping-basket',
    'Sleep': 'fa-bed', 'B&B': 'fa-hotel', 'Camp': 'fa-campground', 'Beauty': 'fa-spa',
    'Kapper': 'fa-cut', 'Sport': 'fa-running', 'Pharmacy': 'fa-pills', 'Garage': 'fa-car',
    'Rent': 'fa-car', 'Travel': 'fa-route'
};

const SITE_ORIGIN = location.origin;

/** Same-origin /pix/ path — avoids apex↔www cross-origin blocks (Edge, Play Store TWA on kalanera.gr). */
function sameOriginPixUrl(photoField) {
    const fallback = '/pix/nophoto.jpg';
    const raw = String(photoField ?? '').trim();
    if (!raw) return fallback;
    if (/^https?:\/\//i.test(raw)) {
        const m = raw.match(/\/pix\/[^?#'"\s]+/i);
        if (m && /kalanera\.gr\b/i.test(raw)) return m[0];
        if (/kalanera\.gr\b/i.test(raw)) return fallback;
        return raw;
    }
    let path = raw.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
    if (!path.startsWith('pix/')) {
        path = path.replace(/^pix\/?/, '');
        path = 'pix/' + path;
    }
    return '/' + path;
}

/** Zelfde logica als n8n-business-page-template: consistente /pix/ URLs in listings. */
function absolutePhotoUrl(photoField) {
    return sameOriginPixUrl(photoField);
}

/**
 * Kaart-foto: kleine WebP-varianten (pix/w480, pix/w960; gemaakt door tools/images in intern) via srcset.
 * Ontbreekt een variant → cardImgError valt terug op het origineel, daarna op nophoto.jpg.
 */
const CARD_IMG_SIZES = '(min-width: 768px) 50vw, 100vw';

/**
 * Vooraf vastgelegde zwaartepunten (data/photo-focus.json, gemaakt door tools/images/compute-focus.mjs in intern).
 * Bekende foto's krijgen hun object-position direct → geen verspringen, geen smartcrop-download/rekenwerk.
 * Onbekende foto's (bv. nieuwe upload) gaan nog via smartcrop in de browser.
 */
const PHOTO_FOCUS_URL = '/data/photo-focus.json';
let photoFocusMap = null;
let photoFocusPromise = null;
function loadPhotoFocus() {
    if (typeof window !== 'undefined' && window.__KALANERA_FOCUS_OFF) return Promise.resolve(null); // meten in intern
    if (!photoFocusPromise) {
        photoFocusPromise = fetch(PHOTO_FOCUS_URL)
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => { photoFocusMap = (j && j.photos) || null; return photoFocusMap; })
            .catch(() => null);
    }
    return photoFocusPromise;
}
loadPhotoFocus();
/** 0 = mobiel (<768), 1 = tablet (768–991), 2 = desktop (≥992) — zelfde breakpoints als de CSS. */
function photoFocusBreakpoint() {
    if (!window.matchMedia) return 0;
    if (window.matchMedia('(min-width:992px)').matches) return 2;
    if (window.matchMedia('(min-width:768px)').matches) return 1;
    return 0;
}
function photoFileFromSrc(src) {
    return String(src || '').split('/').pop().split(/[?#]/)[0];
}
/** kind: 'magazine' | 'detail' */
function precomputedPhotoFocus(src, kind) {
    const entry = photoFocusMap && photoFocusMap[photoFileFromSrc(src)];
    const arr = entry && entry[kind];
    return (arr && arr[photoFocusBreakpoint()]) || null;
}

function cardImgAttrs(url, altText, sizes = CARD_IMG_SIZES, focusKind = '') {
    const m = /^\/pix\/([^/?#]+)\.(jpe?g|png)$/i.exec(url || '');
    const variants = m && !/^(nophoto|.*qr.*|google-play-badge.*)$/i.test(m[1]);
    const srcset = variants
        ? ` srcset="/pix/w480/${m[1]}.webp 480w, /pix/w960/${m[1]}.webp 960w" sizes="${sizes}"`
        : '';
    const pos = focusKind ? precomputedPhotoFocus(url, focusKind) : null;
    const focus = pos ? ` style="object-position:${pos}" data-smartcrop-applied="1"` : '';
    return `src="${url}"${srcset}${focus} onerror="cardImgError(this)" alt="${altText}"`;
}
function cardImgError(img) {
    if (img.hasAttribute('srcset')) {
        // Variant ontbreekt of faalt: srcset weg → browser laadt src (origineel) opnieuw.
        img.removeAttribute('srcset');
        img.removeAttribute('sizes');
        return;
    }
    img.onerror = null;
    if (!(img.getAttribute('src') || '').includes('nophoto')) img.src = '/pix/nophoto.jpg';
}
window.cardImgError = cardImgError;

/** Static business HTML may still ship https://www.kalanera.gr/pix/… — rewrite before Smart Crop / display. */
function rewriteDomPixImagesToSameOrigin(root = document) {
    root.querySelectorAll('img[src*="kalanera.gr/pix/"]').forEach((img) => {
        const next = sameOriginPixUrl(img.getAttribute('src') || '');
        if (next && img.getAttribute('src') !== next) img.setAttribute('src', next);
    });
}

// --- STAP 2: VERSIE-BEHEER (SLECHTS OP 1 PLEK AANPASSEN) ---
const APP_VERSION = '3.2.11'; // <--- Pas VOORTAAN alleen nog maar dit getal aan!
let CURRENT_APP_VERSION = APP_VERSION; 

if ('serviceWorker' in navigator) {
    // We plakken de variabele automatisch achter de URL
    const swUrl = `/service-worker.js?v=${APP_VERSION}`;

    // --- Auto-update: open app pikt een nieuwe deploy op en herlaadt (SW doet al skipWaiting + clients.claim) ---
    const SW_CHECK_MS = 60000;
    const SW_RELOAD_DELAY_MS = 900;
    const SW_EDIT_RETRY_MS = 1500;
    // Eerste installatie heeft nog geen controller: dan niet herladen.
    const swHadController = Boolean(navigator.serviceWorker.controller);
    let swReloadStarted = false;

    /** Niet herladen terwijl de gebruiker in een veld typt of kiest. */
    const swIsEditing = () => {
        const el = document.activeElement;
        if (!el) return false;
        const tag = el.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const swShowUpdateBanner = () => {
        if (!document.body || document.querySelector('.pwa-update-banner')) return;
        const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
        const banner = document.createElement('div');
        banner.className = 'pwa-update-banner';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        banner.textContent = isEl ? 'Νέα έκδοση — επαναφόρτωση' : 'New version — reloading';
        document.body.prepend(banner);
    };

    const swScheduleReload = () => {
        swShowUpdateBanner();
        if (swReloadStarted) return;
        swReloadStarted = true;
        const tryReload = () => {
            if (swIsEditing() && document.visibilityState === 'visible') {
                window.setTimeout(tryReload, SW_EDIT_RETRY_MS);
                return;
            }
            window.location.reload();
        };
        window.setTimeout(tryReload, SW_RELOAD_DELAY_MS);
    };

    // Bestaande registratie hergebruiken: opnieuw register() met een nieuwe ?v= telt voor de browser als
    // een andere SW → na de update-herlaad nóg een installatie → banner + herlaad 2x. update() vergelijkt
    // de bytes van het geregistreerde script; dat is genoeg om een deploy te zien.
    navigator.serviceWorker.getRegistration('/')
        .then(existing => {
            const ours = existing && [existing.active, existing.waiting, existing.installing]
                .some(w => w && new URL(w.scriptURL).pathname === '/service-worker.js');
            return ours ? existing : navigator.serviceWorker.register(swUrl);
        })
        .then(reg => {
            console.log(`Service Worker registratie gepusht naar v${APP_VERSION}`);

            reg.addEventListener('updatefound', () => {
                const installing = reg.installing;
                if (!installing) return;
                installing.addEventListener('statechange', () => {
                    // Update terwijl deze pagina al door een SW werd bediend → nieuwe versie
                    if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                        swScheduleReload();
                    }
                });
            });

            const check = () => { reg.update().catch(() => {}); };
            check();
            window.setInterval(check, SW_CHECK_MS);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') check();
            });
        })
        .catch(() => { /* insecure origin (LAN HTTP) of geblokkeerd */ });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swHadController) swScheduleReload();
    });

    // Offline-voorraad: na het laden (niet tijdens) de SW alle pagina's EN+EL, data en kaartfoto's laten ophalen.
    // De SW onthoudt per versie of dat gelukt is; bij een volgende versie alleen verversen (meestal 304).
    const SW_WARM_DELAY_MS = 4000;
    const swRequestWarm = () => {
        if (!navigator.onLine) return;
        navigator.serviceWorker.ready.then(reg => {
            if (!reg.active) return;
            const mc = new MessageChannel();
            mc.port1.onmessage = (e) => {
                if (e.data && e.data.status && e.data.status !== 'done') {
                    console.info('[Kalanera] Offline-voorraad:', e.data.status, e.data.version);
                }
            };
            reg.active.postMessage({ type: 'WARM_OFFLINE' }, [mc.port2]);
        }).catch(() => {});
    };
    const swScheduleWarm = () => window.setTimeout(swRequestWarm, SW_WARM_DELAY_MS);
    if (document.readyState === 'complete') swScheduleWarm();
    else window.addEventListener('load', swScheduleWarm, { once: true });
    window.addEventListener('online', swScheduleWarm);

    navigator.serviceWorker.ready.then(reg => {
        if (!navigator.serviceWorker.controller) return;

        const mc = new MessageChannel();
        mc.port1.onmessage = (e) => {
            if (e.data && e.data.version) {
                CURRENT_APP_VERSION = e.data.version;
                console.log("Versie bevestigd door SW:", CURRENT_APP_VERSION);
            }
        };
        navigator.serviceWorker.controller.postMessage({type: 'GET_VERSION'}, [mc.port2]);
    });
}

/** Unregister leftover OneSignal worker from earlier tester builds. */
function unregisterLegacyOneSignalWorker() {
    try {
        const sw = navigator.serviceWorker;
        if (!sw || typeof sw.getRegistrations !== 'function') return;
        sw.getRegistrations().then((regs) => {
            regs.forEach((reg) => {
                const url = (reg.active && reg.active.scriptURL)
                    || (reg.waiting && reg.waiting.scriptURL)
                    || (reg.installing && reg.installing.scriptURL)
                    || '';
                const scope = reg.scope || '';
                if (/onesignal/i.test(url) || /\/push\/onesignal/i.test(scope)) {
                    void reg.unregister();
                }
            });
        }).catch(() => {});
    } catch { /* insecure origin (LAN HTTP) has no SW */ }
}

// --- INITIALISATIE ---
async function init() {
    const businessList = document.getElementById('business-list');
    const cachedData = localStorage.getItem(STORAGE_KEY);
    
    // --- STAP 1: Check op welke pagina we zijn ---
    const isWishlistPage = document.getElementById('empty-wishlist') !== null;

    // Functie om de juiste weergave te kiezen
    /** Voorkom eeuwig “loading…” als fetch faalt zonder geldige cache of bij alleen !response.ok */
    let directoryUiRendered = false;
    const showData = () => {
        if (!isWishlistPage) directoryUiRendered = true;
        if (isWishlistPage) {
            renderWishlist(); 
        } else {
            renderEverything(); 
        }

        // --- NIEUW: Vertel Analytics dat de pagina (inclusief anker #) geladen is ---
        if (typeof gtag === 'function') {
            gtag('config', 'G-12LDX13JG6', {
                'page_path': window.location.pathname + window.location.hash
            });
        }
    };

    // --- STAP 2: Laad data uit Cache ---
    if (cachedData) {
        try {
            allBusinesses = JSON.parse(cachedData);
            showData(); 
        } catch (e) {
            console.error("Cache corrupt.");
        }
    }

// --- STAP 3: Verse data (statische JSON en/of n8n — zie getBusinessDataSourceMode) ---
    try {
        const bizMode = getBusinessDataSourceMode();
        if (isLocalDevHost()) {
            logDevWebhookSkipOnce(
                `LAN: bizData-modus="${bizMode}" (webhook|json|auto via ?bizData= of localStorage)`
            );
        } else if (bizMode !== BUSINESS_DATA_SOURCE_DEFAULT) {
            console.info('[Kalanera] Bedrijven-databron (override):', bizMode);
        }
        const loaded = await fetchBusinessDirectoryRawRows();
        if (loaded && Array.isArray(loaded.rawData)) {
            applyBusinessDirectoryRows(loaded.rawData, { source: loaded.source }, showData);
        }
    } catch (error) {
        console.warn('Bedrijven ophalen mislukt — cache gebruikt indien aanwezig.', error?.message || error);
    }

    if (!isWishlistPage && businessList && !directoryUiRendered) {
        showData();
    }

    if (!isWishlistPage && isHomeHubPage() && allBusinesses.length === 0) {
        const fromSnapshot = await loadLocalDevBusinessSnapshot();
        if (fromSnapshot) {
            showData();
        } else {
            renderHubDirectoryLoadError();
        }
    }

    // --- STAP 4: Overige extra's ---
    updateOnlineStatus();
    updateWeather(); 

    // --- NIEUW: Luister naar hash-veranderingen voor Analytics ---
    // (Als mensen op een link naar een specifiek bedrijf klikken)
    window.addEventListener('hashchange', () => {
        if (typeof gtag === 'function') {
            gtag('event', 'page_view', {
                page_path: window.location.pathname + window.location.hash
            });
        }
    });
}

// --- UI RENDERING & FILTERS ---
function renderEverything() {
    generateLocationButtons();
    generateHeroCategoryTiles();
    syncHeroCategoryTilesUI();
    syncHubFilterBar();
    applyFilters();
}

function isHomeHubPage() {
    return document.body.classList.contains('page-home-hub');
}

function isWishlistPage() {
    return document.getElementById('empty-wishlist') !== null;
}

function isInstallLandingPage() {
    return document.body.classList.contains('page-install-landing');
}

function wantsInstallDeepLink() {
    const q = new URLSearchParams(window.location.search);
    const v = (q.get('install') || '').toLowerCase();
    return v === '1' || v === 'true' || v === 'yes';
}

const TWA_ANDROID_PACKAGE = 'com.kalanera.app';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.kalanera.app';
const PWA_INSTALLED_STORAGE_KEY = 'kalanera_pwa_installed';
/** QR install page: show success panel after Install accepted in this tab (session only). */
const PWA_INSTALL_SUCCESS_SESSION_KEY = 'kalanera_pwa_install_success';

/** @type {'browser-can-install'|'running-twa'|'running-pwa'|'browser-play-installed'|'install-success'} */
let _installSituation = 'browser-can-install';
let _installDetectReady = false;

function isAppStandalone() {
    // True when opened as installed PWA (home screen) or inside the Play Store TWA shell.
    return window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

/** Only our Play package — not Google Lens / other apps (android-app://…). */
function isOpenedFromKalaneraTwa() {
    const ref = document.referrer || '';
    return ref.includes(`android-app://${TWA_ANDROID_PACKAGE}`);
}

function isInstallLandingSuccessShown() {
    try {
        return sessionStorage.getItem(PWA_INSTALL_SUCCESS_SESSION_KEY) === '1';
    } catch (e) {
        return false;
    }
}

function markInstallLandingSuccess() {
    try {
        sessionStorage.setItem(PWA_INSTALL_SUCCESS_SESSION_KEY, '1');
    } catch (e) { /* ignore */ }
}

function clearInstallLandingSuccess() {
    try {
        sessionStorage.removeItem(PWA_INSTALL_SUCCESS_SESSION_KEY);
    } catch (e) { /* ignore */ }
}

function markPwaInstalledInBrowser() {
    try {
        localStorage.setItem(PWA_INSTALLED_STORAGE_KEY, '1');
    } catch (e) { /* ignore */ }
}

async function probeInstalledRelatedApps() {
    if (!navigator.getInstalledRelatedApps) {
        return { playStore: false, webapp: false };
    }
    try {
        const apps = await navigator.getInstalledRelatedApps();
        const playStore = apps.some(
            (a) => a.platform === 'play' && a.id === TWA_ANDROID_PACKAGE
        );
        const webapp = apps.some((a) => a.platform === 'webapp');
        return { playStore, webapp };
    } catch (e) {
        return { playStore: false, webapp: false };
    }
}

async function resolveInstallSituation() {
    if (isAppStandalone()) {
        return isOpenedFromKalaneraTwa() ? 'running-twa' : 'running-pwa';
    }

    if (isInstallLandingPage()) {
        if (isInstallLandingSuccessShown()) return 'install-success';
        const related = await probeInstalledRelatedApps();
        if (related.playStore) return 'browser-play-installed';
        return 'browser-can-install';
    }

    const related = await probeInstalledRelatedApps();
    if (related.playStore) return 'browser-play-installed';
    return 'browser-can-install';
}

async function refreshInstallSituation() {
    _installSituation = await resolveInstallSituation();
    _installDetectReady = true;
    return _installSituation;
}

function installSituationBlocksBrowserInstall() {
    return _installSituation !== 'browser-can-install';
}

function getInstallDoneMessageHtml(situation) {
    const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
    const icon = '<i class="fa fa-check-circle" aria-hidden="true"></i> ';
    const copy = isEl ? {
        'running-twa': 'Χρησιμοποιείτε ήδη την εφαρμογή <strong>Καλά Νερά</strong> από το Google Play. Την επόμενη φορά ανοίξτε την από το μενού εφαρμογών.',
        'running-pwa': 'Χρησιμοποιείτε ήδη την εφαρμογή από την <strong>αρχική οθόνη</strong>. Την επόμενη φορά ανοίξτε την από το εικονίδιο.',
        'browser-play-installed': 'Η εφαρμογή <strong>Καλά Νερά</strong> είναι ήδη εγκατεστημένη μέσω <strong>Google Play</strong>. Ανοίξτε την από το μενού εφαρμογών — δεν χρειάζεται εγκατάσταση μέσω Chrome.',
        'install-success': 'Η εγκατάσταση ολοκληρώθηκε. Ανοίξτε την εφαρμογή από το εικονίδιο <strong>Καλά Νερά</strong> στην αρχική οθόνη.'
    } : {
        'running-twa': 'You are already using the <strong>Kala Nera</strong> app from <strong>Google Play</strong>. Next time, open it from your app drawer.',
        'running-pwa': 'You are already using the app from your <strong>home screen</strong>. Next time, open it from that icon.',
        'browser-play-installed': 'The <strong>Kala Nera</strong> app is already installed via <strong>Google Play</strong>. Open it from your app drawer — no browser install needed.',
        'install-success': 'Installation complete. Open the app from the <strong>Kala Nera</strong> icon on your home screen.'
    };
    const text = copy[situation] || copy['running-pwa'];
    let html = icon + text;
    if (situation === 'install-success') {
        const reinstallLabel = isEl ? 'Εγκατάσταση ξανά' : 'Install again';
        const reinstallHint = isEl
            ? 'Αφαιρέσατε το εικονίδιο από την αρχική οθόνη;'
            : 'Removed the icon from your home screen?';
        html += `<p class="install-landing-reinstall-wrap">`
            + `<button type="button" class="install-landing-reinstall-btn" id="install-landing-reinstall">${reinstallLabel}</button>`
            + `<span class="install-landing-reinstall-hint">${reinstallHint}</span></p>`;
    }
    return html;
}

function resetInstallLandingToOfferInstall() {
    clearInstallLandingSuccess();
    _installSituation = 'browser-can-install';
    _installDetectReady = true;
    applyInstallPlatformUi();
    enableInstallMenuItem();
}

function wireInstallLandingReinstallButton() {
    const btn = document.getElementById('install-landing-reinstall');
    if (!btn || btn.dataset.installWired === '1') return;
    btn.dataset.installWired = '1';
    btn.addEventListener('click', () => {
        resetInstallLandingToOfferInstall();
    });
}

function renderInstallLandingDoneMessage() {
    const el = document.getElementById('install-landing-done-msg');
    if (!el || !_installDetectReady) return;
    el.innerHTML = getInstallDoneMessageHtml(_installSituation);
    wireInstallLandingReinstallButton();
}

function isIOSInstallDevice() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function shouldPromoteInstall() {
    if (isAppStandalone()) return false;
    if (_installDetectReady && installSituationBlocksBrowserInstall()) return false;
    return isInstallLandingPage() || wantsInstallDeepLink();
}

function isAndroidDevice() {
    return /Android/i.test(navigator.userAgent);
}

function isChromeOnAndroid() {
    return isAndroidDevice()
        && /Chrome/i.test(navigator.userAgent)
        && !/EdgA|Edg\/|OPR\/|SamsungBrowser/i.test(navigator.userAgent);
}

/** Chrome or Edge (Chromium) on Android — both support PWA install. */
function isChromiumInstallBrowserOnAndroid() {
    return isAndroidDevice()
        && (/Chrome/i.test(navigator.userAgent) || /EdgA/i.test(navigator.userAgent))
        && !/OPR\/|SamsungBrowser/i.test(navigator.userAgent);
}

let hadDeferredInstallPrompt = false;

/** Desktop of DevTools-emulatie: mobiele UA maar geen echte touch/PWA-install. */
function isLikelyDesktopInstallContext() {
    if (!/Mobi|Android/i.test(navigator.userAgent)) return true;
    if (window.innerWidth > 820) return true;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    return finePointer && !coarsePointer;
}

/** Shared copy: QR page, hub banner, More sheet — do not block install on stale storage. */
function getInstallAwarenessHtml() {
    const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
    if (isEl) {
        return 'Έχετε ήδη το εικονίδιο <strong>Καλά Νερά</strong> στην αρχική οθόνη; Ανοίξτε την εφαρμογή από εκεί. Πατήστε <strong>Εγκατάσταση</strong> μόνο για πρώτη εγκατάσταση ή αν αφαιρέσατε το εικονίδιο.';
    }
    return 'Already have the <strong>Kala Nera</strong> icon on your home screen? Open the app from there. Tap <strong>Install</strong> only for a first install, or if you removed the icon.';
}

function getMoreInstallPlatform() {
    if (isAppStandalone() || isOpenedFromKalaneraTwa()) return 'installed';
    if (_installDetectReady && installSituationBlocksBrowserInstall()) return 'installed';
    if (isIOSInstallDevice()) return 'ios';
    if (isAndroidDevice()) return 'android';
    if (isLikelyDesktopInstallContext()) return 'desktop';
    return 'unknown';
}

function isPwaInstallTrigger(event) {
    return Boolean(event?.target?.closest?.('[data-install-mode="pwa"]'));
}

const N8N_INSTALL_TRACKING_WEBHOOK_URL = 'https://n8n.vanlaar.cloud/webhook/kalanera-install-tracking';
/** Optioneel: zelfde waarde als n8n Webhook Header Auth (X-Kalanera-Token). */
const N8N_INSTALL_TRACKING_TOKEN = '';

function isInstallTrackingExcludedPage() {
    return /privacy(?:-el)?\.html$/i.test(window.location.pathname || '');
}

function getInstallTrackingPagePath() {
    const p = window.location.pathname || '/';
    return p.endsWith('/') && p.length > 1 ? p.slice(0, -1) : p;
}

function getInstallTrackingOs() {
    const ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    return 'Desktop';
}

function getInstallTrackingDevice() {
    return /Mobi|Android/i.test(navigator.userAgent || '') ? 'Mobile' : 'Desktop';
}

function getInstallTrackingDisplayMode() {
    if (isOpenedFromKalaneraTwa()) return 'twa';
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
        return 'standalone';
    }
    return 'browser';
}

function getInstallTrackingReferrerInfo() {
    const ref = document.referrer || '';
    if (!ref) return { referrer: 'direct', referrer_host: '' };
    try {
        return { referrer: ref, referrer_host: new URL(ref).hostname };
    } catch (e) {
        return { referrer: ref, referrer_host: '' };
    }
}

function getInstallTrackingUtmParams() {
    const q = new URLSearchParams(window.location.search);
    return {
        utm_source: q.get('utm_source') || '',
        utm_medium: q.get('utm_medium') || '',
        utm_campaign: q.get('utm_campaign') || '',
    };
}

function buildInstallTrackingPayload(event, extra = {}) {
    const refInfo = getInstallTrackingReferrerInfo();
    const now = new Date();
    return {
        event,
        page_path: getInstallTrackingPagePath(),
        page_title: document.title || '',
        lang: (document.documentElement.lang || 'en').slice(0, 2),
        os: getInstallTrackingOs(),
        device: getInstallTrackingDevice(),
        display_mode: getInstallTrackingDisplayMode(),
        referrer: refInfo.referrer,
        referrer_host: refInfo.referrer_host,
        ...getInstallTrackingUtmParams(),
        click_source: extra.click_source || '',
        install_method: extra.install_method || '',
        app_version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown',
        screen: `${window.innerWidth}x${window.innerHeight}`,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        timestamp_iso: now.toISOString(),
        timestamp_local: now.toLocaleString('nl-NL', { timeZone: 'Europe/Athens' }),
    };
}

function shouldDedupeInstallTracking(event) {
    if (event !== 'landing_install' && event !== 'pwa_install') return false;
    const key = `kn_install_track_${event}_${getInstallTrackingPagePath()}`;
    const ttl = event === 'pwa_install' ? 60000 : 180000;
    try {
        const raw = sessionStorage.getItem(key);
        if (raw && Date.now() - Number(raw) < ttl) return true;
        sessionStorage.setItem(key, String(Date.now()));
    } catch (e) { /* ignore */ }
    return false;
}

function sendInstallTrackingWebhook(payload) {
    if (!isKalaneraProductionOrigin() || shouldDedupeInstallTracking(payload.event)) return;

    const headers = { 'Content-Type': 'application/json' };
    if (N8N_INSTALL_TRACKING_TOKEN) headers['X-Kalanera-Token'] = N8N_INSTALL_TRACKING_TOKEN;

    fetch(N8N_INSTALL_TRACKING_WEBHOOK_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        keepalive: true,
    }).catch(() => { /* ignore */ });
}

function trackInstallGa4Event(eventName, params = {}) {
    if (!isKalaneraProductionOrigin() || typeof gtag !== 'function') return;
    gtag('event', eventName, {
        page_path: getInstallTrackingPagePath(),
        os: getInstallTrackingOs(),
        device: getInstallTrackingDevice(),
        display_mode: getInstallTrackingDisplayMode(),
        app_version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown',
        ...params,
    });
}

function resolvePlayStoreClickSource(el) {
    if (!el) return 'unknown';
    if (el.classList.contains('play-store-badge--footer') || el.classList.contains('footer-install-qr')) {
        return 'footer';
    }
    if (el.classList.contains('play-store-badge--landing')) return 'install_landing';
    if (el.classList.contains('play-store-badge--hero')) return 'hero';
    return 'unknown';
}

function trackPlayStoreClick(clickSource) {
    const payload = buildInstallTrackingPayload('play_store_click', { click_source: clickSource });
    trackInstallGa4Event('play_store_click', { click_source: clickSource });
    sendInstallTrackingWebhook(payload);
}

function trackPwaInstall(installMethod = 'browser_prompt') {
    const payload = buildInstallTrackingPayload('pwa_install', { install_method: installMethod });
    trackInstallGa4Event('pwa_install', { install_method: installMethod });
    sendInstallTrackingWebhook(payload);
}

function trackInstallLandingIfRelevant() {
    const path = getInstallTrackingPagePath();
    if (path !== '/install.html' && path !== '/install-el.html') return;

    const payload = buildInstallTrackingPayload('landing_install');
    trackInstallGa4Event('landing_install', {
        referrer_type: payload.referrer === 'direct' ? 'direct' : 'referral',
    });
    sendInstallTrackingWebhook(payload);
}

function wireInstallTrackingClickCapture() {
    if (document.documentElement.dataset.installTrackingClick === '1') return;
    document.documentElement.dataset.installTrackingClick = '1';
    document.addEventListener('click', (e) => {
        const el = e.target.closest('.js-play-store-promo');
        if (!el || el.hidden) return;
        trackPlayStoreClick(resolvePlayStoreClickSource(el));
    }, true);
}

function openPlayStoreListing(clickSource = 'menu_android') {
    trackPlayStoreClick(clickSource);
    window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
}

function syncInstallMenuItemLabel() {
    const item = document.getElementById('menu-install-item');
    if (!item) return;

    const platform = getMoreInstallPlatform();
    if (platform === 'installed') {
        hideInstallMenuItem();
        return;
    }

    const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
    let label;
    let iconClass;
    if (platform === 'ios') {
        label = isEl ? 'Μέσω Safari' : 'Add via Safari';
        iconClass = 'fa-brands fa-safari';
    } else if (platform === 'android') {
        label = isEl ? 'Λήψη εφαρμογής' : 'Get the app';
        iconClass = 'fa-brands fa-google-play';
    } else {
        label = isEl ? 'Εγκατάσταση Εφαρμογής' : 'Install App';
        iconClass = 'fa fa-download';
    }

    const link = item.querySelector('a');
    if (!link) return;
    link.innerHTML = `<i class="${iconClass}" style="color: var(--install-color) !important;"></i> ${escapeHtml(label)}`;
    link.onclick = (e) => {
        if (typeof window.triggerManualInstall === 'function') window.triggerManualInstall(e);
    };
    enableInstallMenuItem();
}

/** Cookiemelding: huidige keuze voor Analytics, als bijtekst bij 'Cookies' in het More-menu. */
function getConsentStateLabel(isEl) {
    let v = null;
    try { v = localStorage.getItem('kalanera_consent'); } catch (e) { /* ignore */ }
    if (v === 'granted') return isEl ? 'Στατιστικά: ενεργά' : 'Analytics: on';
    if (v === 'denied') return isEl ? 'Στατιστικά: ανενεργά' : 'Analytics: off';
    return isEl ? 'Επιλέξτε' : 'Choose';
}

function getMoreInstallSectionHtml() {
    const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
    const sectionTitle = isEl ? 'Εγκατάσταση εφαρμογής' : 'Install App';
    const platform = getMoreInstallPlatform();

    if (platform === 'installed') {
        const situation = _installDetectReady && _installSituation !== 'browser-can-install'
            ? _installSituation
            : (isOpenedFromKalaneraTwa() ? 'running-twa' : 'running-pwa');
        return `
        <section class="more-section more-section--install more-section--install-done">
            <h3>${sectionTitle}</h3>
            <p class="more-install-done">${getInstallDoneMessageHtml(situation)}</p>
        </section>`;
    }

    const copy = platform === 'ios'
        ? (isEl ? {
            awareness: 'Δωρεάν στην <strong>αρχική οθόνη</strong> μέσω Safari — χωρίς App Store.',
            label: 'Μέσω Safari',
            sub: 'Δωρεάν · Χωρίς App Store',
            icon: 'fa-brands fa-safari'
        } : {
            awareness: 'Free on your <strong>home screen</strong> via Safari — no App Store.',
            label: 'Add via Safari',
            sub: 'Free · No App Store',
            icon: 'fa-brands fa-safari'
        })
        : platform === 'android'
            ? (isEl ? {
                awareness: 'Δωρεάν εφαρμογή στο <strong>Google Play</strong>. Πατήστε <strong>Εγκατάσταση</strong> στο Play Store.',
                label: 'Λήψη εφαρμογής',
                sub: 'Google Play',
                icon: 'fa-brands fa-google-play'
            } : {
                awareness: 'Free app on <strong>Google Play</strong>. Tap <strong>Install</strong> in the store.',
                label: 'Get the app',
                sub: 'Google Play',
                icon: 'fa-brands fa-google-play'
            })
            : (isEl ? {
                awareness: 'Η εφαρμογή εγκαθίσταται στο <strong>κινητό</strong> — όχι στον υπολογιστή.',
                label: 'Οδηγίες εγκατάστασης',
                sub: 'Android & iPhone',
                icon: 'fa fa-download'
            } : {
                awareness: 'Install on your <strong>phone</strong> — not on a desktop computer.',
                label: 'Install instructions',
                sub: 'Android & iPhone',
                icon: 'fa fa-download'
            });

    return `
        <section class="more-section more-section--install">
            <h3>${sectionTitle}</h3>
            <p class="install-aware more-install-aware">${copy.awareness}</p>
            <div class="more-links">
                <button type="button" onclick="if(typeof triggerManualInstall === 'function'){ triggerManualInstall(event); }">
                    <span class="more-link-leading"><i class="${copy.icon}"></i><span class="more-link-label">${copy.label}</span></span>
                    <small>${copy.sub}</small>
                </button>
            </div>
        </section>`;
}

const INSTALL_GUIDANCE_NO_AWARENESS = new Set([
    'runningTwa', 'runningPwa', 'browserPlayInstalled', 'browserPwaInstalled',
    'browserBothInstalled', 'alreadyInstalled'
]);

function setInstallBannerAwarenessVisible(show) {
    const el = document.getElementById('install-banner-aware');
    if (el) el.hidden = !show;
}

function getInstallGuidance(scenario) {
    const isEl = (document.documentElement.lang || '').toLowerCase().startsWith('el');
    const liveUrl = isEl ? 'https://kalanera.gr/install-el.html' : 'https://kalanera.gr/install.html';

    const copy = isEl ? {
        alreadyInstalled: {
            title: 'Η εφαρμογή είναι ήδη εγκατεστημένη.',
            steps: ['Ανοίξτε την από το εικονίδιο στην αρχική οθόνη σας.']
        },
        runningTwa: {
            title: 'Χρησιμοποιείτε ήδη την εφαρμογή από το Google Play.',
            steps: ['Την επόμενη φορά ανοίξτε την από το μενού εφαρμογών του κινητού.']
        },
        runningPwa: {
            title: 'Χρησιμοποιείτε ήδη την εφαρμογή από την αρχική οθόνη.',
            steps: ['Την επόμενη φορά ανοίξτε την από το εικονίδιο Kala Nera.']
        },
        browserPlayInstalled: {
            title: 'Η εφαρμογή είναι ήδη εγκατεστημένη μέσω Google Play.',
            steps: [
                'Ανοίξτε την από το μενού εφαρμογών — όχι ξανά μέσω Chrome.',
                'Δεν χρειάζεται δεύτερη εγκατάσταση.'
            ]
        },
        browserPwaInstalled: {
            title: 'Η εφαρμογή είναι ήδη στην αρχική οθόνη.',
            steps: ['Ανοίξτε το εικονίδιο <strong>Kala Nera</strong> στην αρχική οθόνη σας.']
        },
        browserBothInstalled: {
            title: 'Έχετε ήδη την εφαρμογή (Play Store ή αρχική οθόνη).',
            steps: ['Αρκεί ένα εικονίδιο — ανοίξτε ό,τι προτιμάτε.']
        },
        desktop: {
            title: 'Εγκαταστήστε την εφαρμογή <strong>Καλά Νερά</strong> Guide στο κινητό σας.',
            steps: [
                '<strong>Android:</strong> σαρώστε τον QR Google Play στη σελίδα εγκατάστασης ή ανοίξτε το Google Play.',
                '<strong>iPhone:</strong> Safari → <strong>' + liveUrl.replace('https://', '') + '</strong> → Κοινή χρήση → Προσθήκη στην αρχική οθόνη.',
                'Η εφαρμογή δεν εγκαθίσταται στον υπολογιστή.'
            ],
            landingHint: 'Ανοίξτε <strong>' + liveUrl.replace('https://', '') + '</strong> στο κινητό για οδηγίες.'
        },
        localDev: {
            title: 'Δοκιμή από υπολογιστή — η εγκατάσταση λειτουργεί μόνο στο live site.',
            steps: [
                `Στο κινητό ανοίξτε <strong>${liveUrl.replace('https://', '')}</strong> (όχι διεύθυνση 192.168…).`,
                'Πατήστε <strong>Εγκατάσταση τώρα</strong>.',
                'Εναλλακτικά: μενού Chrome (⋮) → <strong>Εγκατάσταση εφαρμογής</strong>.'
            ],
            landingHint: `Για πραγματική εγκατάσταση ανοίξτε <strong>${liveUrl.replace('https://', '')}</strong> στο τηλέφωνό σας.`
        },
        androidOtherBrowser: {
            title: 'Χρησιμοποιήστε το <strong>Chrome</strong> στο Android.',
            steps: [
                'Αντιγράψτε τη διεύθυνση και επικολλήστε την στο Chrome.',
                'Πατήστε ξανά <strong>Εγκατάσταση τώρα</strong>.',
                'Ή: <strong>Περισσότερα</strong> (···) κάτω → <strong>Εγκατάσταση</strong>.'
            ]
        },
        androidManual: {
            title: 'Πατήστε <strong>Εγκατάσταση τώρα</strong> ξανά σε λίγα δευτερόλεπτα.',
            steps: [
                'Αν δεν εμφανιστεί παράθυρο: <strong>Περισσότερα</strong> (···) στο κάτω μενού.',
                'Επιλέξτε <strong>Εγκατάσταση</strong>.',
                'Το εικονίδιο εμφανίζεται στην αρχική οθόνη.'
            ],
            landingHint: 'Δεν εμφανίστηκε παράθυρο; <strong>Περισσότερα</strong> (···) κάτω → <strong>Εγκατάσταση</strong>.'
        },
        promptFailed: {
            title: 'Η αυτόματη εγκατάσταση δεν ξεκίνησε.',
            steps: [
                '<strong>Περισσότερα</strong> (···) κάτω → <strong>Εγκατάσταση</strong>.',
                `Ή ανοίξτε <strong>${liveUrl.replace('https://', '')}</strong> και δοκιμάστε ξανά.`
            ]
        }
    } : {
        alreadyInstalled: {
            title: 'The app is already installed.',
            steps: ['Open it from the icon on your home screen.']
        },
        runningTwa: {
            title: 'You are already using the app from Google Play.',
            steps: ['Next time, open it from your phone app drawer.']
        },
        runningPwa: {
            title: 'You are already using the app from your home screen.',
            steps: ['Next time, open it from the Kala Nera icon.']
        },
        browserPlayInstalled: {
            title: 'The app is already installed via Google Play.',
            steps: [
                'Open it from your app drawer — not again through Chrome.',
                'No second install needed.'
            ]
        },
        browserPwaInstalled: {
            title: 'The app is already on your home screen.',
            steps: ['Open the <strong>Kala Nera</strong> icon on your home screen.']
        },
        browserBothInstalled: {
            title: 'You already have the app (Play Store or home screen).',
            steps: ['One icon is enough — open whichever you prefer.']
        },
        desktop: {
            title: 'Install the <strong>Kala Nera Guide</strong> mobile app on your phone.',
            steps: [
                '<strong>Android:</strong> scan the Google Play QR on the install page, or open Google Play and search Kala Nera Guide.',
                '<strong>iPhone:</strong> open Safari → <strong>' + liveUrl.replace('https://', '') + '</strong> → Share → Add to Home Screen.',
                'The app does not install on a desktop computer.'
            ],
            landingHint: 'Open <strong>' + liveUrl.replace('https://', '') + '</strong> on your phone for step-by-step help.'
        },
        localDev: {
            title: 'You are testing locally — install only works on the live site.',
            steps: [
                `On your phone open <strong>${liveUrl.replace('https://', '')}</strong> (not a 192.168… address).`,
                'Tap <strong>Install now</strong>.',
                'Or: Chrome menu (⋮) → <strong>Install app</strong>.'
            ],
            landingHint: `For a real install, open <strong>${liveUrl.replace('https://', '')}</strong> on your phone.`
        },
        androidOtherBrowser: {
            title: 'Please use <strong>Chrome</strong> on Android.',
            steps: [
                'Copy this page address and open it in Chrome.',
                'Tap <strong>Install now</strong> again.',
                'Or: <strong>More</strong> (···) at the bottom → <strong>Install</strong>.'
            ]
        },
        androidManual: {
            title: 'Tap <strong>Install now</strong> again in a few seconds.',
            steps: [
                'If no popup appears: tap <strong>More</strong> (···) in the bottom menu.',
                'Choose <strong>Install</strong>.',
                'The icon appears on your home screen.'
            ],
            landingHint: 'No popup? <strong>More</strong> (···) at the bottom → <strong>Install</strong>.'
        },
        promptFailed: {
            title: 'Automatic install did not start.',
            steps: [
                '<strong>More</strong> (···) at the bottom → <strong>Install</strong>.',
                `Or open <strong>${liveUrl.replace('https://', '')}</strong> and try again.`
            ]
        }
    };

    return copy[scenario] || copy.androidManual;
}

function installSituationToGuidanceKey(situation) {
    const map = {
        'running-twa': 'runningTwa',
        'running-pwa': 'runningPwa',
        'browser-play-installed': 'browserPlayInstalled',
        'browser-pwa-installed': 'browserPwaInstalled',
        'install-success': 'installSuccess'
    };
    return map[situation] || null;
}

function resolveInstallGuidanceScenario() {
    if (_installDetectReady) {
        const key = installSituationToGuidanceKey(_installSituation);
        if (key) return key;
    } else if (isAppStandalone()) {
        return isOpenedFromKalaneraTwa() ? 'runningTwa' : 'runningPwa';
    }
    if (!isKalaneraProductionOrigin()) return 'localDev';
    if (isLikelyDesktopInstallContext()) return 'desktop';
    if (isAndroidDevice() && !isChromiumInstallBrowserOnAndroid()) return 'androidOtherBrowser';
    return 'androidManual';
}

function resolveGuidanceWhenNoInstallPrompt() {
    if (installSituationBlocksBrowserInstall()) {
        const key = installSituationToGuidanceKey(_installSituation);
        if (key) return key;
    }
    return resolveInstallGuidanceScenario();
}

function showInstallGuidance(scenario) {
    closeMoreSheet();
    if (isIOSInstallDevice()) {
        revealIosInstallPanel();
        return;
    }

    const content = getInstallGuidance(scenario);
    const banner = document.getElementById('install-banner');
    const useBanner = banner && (isAndroidDevice() || isLikelyDesktopInstallContext());

    if (useBanner) {
        document.body.classList.add('install-promo-active');
        banner.hidden = false;
        banner.classList.add('is-visible', 'install-banner--guidance');

        let titleEl = document.getElementById('install-banner-message');
        if (!titleEl) {
            titleEl = banner.querySelector('p');
            if (titleEl) titleEl.id = 'install-banner-message';
        }
        if (titleEl) titleEl.innerHTML = content.title;

        let stepsEl = document.getElementById('install-banner-steps');
        if (!stepsEl) {
            stepsEl = document.createElement('ol');
            stepsEl.id = 'install-banner-steps';
            stepsEl.className = 'install-banner-steps';
            const anchor = banner.querySelector('.banner-buttons');
            banner.insertBefore(stepsEl, anchor || null);
        }
        if (content.steps && content.steps.length) {
            stepsEl.hidden = false;
            stepsEl.innerHTML = content.steps.map((line) => `<li>${line}</li>`).join('');
        } else {
            stepsEl.hidden = true;
        }

        try {
            banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } catch (e) { /* ignore */ }
    }

    const landingHint = document.getElementById('install-landing-android-hint');
    if (landingHint && content.landingHint) {
        landingHint.innerHTML = content.landingHint;
        landingHint.hidden = false;
        landingHint.classList.add('install-landing-hint--active');
    }

    if (!banner && !landingHint) {
        const plain = [content.title.replace(/<[^>]+>/g, ''), ...(content.steps || [])].join('\n• ');
        window.alert(plain);
    }

    setInstallBannerAwarenessVisible(!INSTALL_GUIDANCE_NO_AWARENESS.has(scenario));
}

function useMagazineCardLayout() {
    return (isHomeHubPage() && activeCategory) || isWishlistPage();
}

function resolveCategoryParam(raw) {
    if (!raw || !String(raw).trim()) return null;
    const norm = String(raw).trim().toLowerCase();
    return SITE_CATEGORY_TILES.find(
        (c) => c.toLowerCase() === norm || categorySectionSlug(c) === norm
    ) || null;
}

function readCategoryFromUrl() {
    return resolveCategoryParam(new URLSearchParams(window.location.search).get('cat'));
}

function setActiveCategory(cat, { updateUrl = true, scrollToList = false } = {}) {
    activeCategory = cat && SITE_CATEGORY_TILES.includes(cat) ? cat : null;
    if (updateUrl && isHomeHubPage()) {
        const url = new URL(window.location.href);
        if (activeCategory) url.searchParams.set('cat', categorySectionSlug(activeCategory));
        else url.searchParams.delete('cat');
        history.replaceState(null, '', url);
    }
    syncHeroCategoryTilesUI();
    syncHubFilterBar();
    syncLangSwitchLinks();
    applyFilters();
    if (scrollToList) scrollToBusinessList();
}

function syncHeroCategoryTilesUI() {
    const container = document.getElementById('hero-category-tiles');
    if (!container) return;
    container.querySelectorAll('.hero-category-tile').forEach((btn) => {
        const cat = btn.getAttribute('data-cat');
        const on = !!(cat && activeCategory === cat);
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
}

function generateHeroCategoryTiles() {
    const container = document.getElementById('hero-category-tiles');
    if (!container || container.dataset.ready === '1') return;

    let html = '';

    SITE_CATEGORY_TILES.forEach((cat) => {
        const iconHtml = getIcon(cat);
        const label = escapeHtml(t(cat));
        html += `<button type="button" class="hero-category-tile" data-cat="${escapeHtml(cat)}" aria-pressed="false"><span class="hero-category-tile__icon" aria-hidden="true">${iconHtml}</span><span class="hero-category-tile__label">${label}</span></button>`;
    });

    container.innerHTML = html;
    container.dataset.ready = '1';

    container.querySelectorAll('.hero-category-tile').forEach((btn) => {
        btn.addEventListener('click', () => {
            const cat = btn.getAttribute('data-cat');
            if (!cat || activeCategory === cat) return;
            setActiveCategory(cat, { updateUrl: true, scrollToList: true });
        });
    });
}

function locationBtnAppearsOn(loc) {
    return activeLocations.size === 0 || activeLocations.has(loc);
}

function hubLocationLabel(loc) {
    if (currentLang === 'el') {
        const short = { 'Kala Nera': 'Καλά Νερά', 'Kato Gatzea': 'Γατζέα', Koropi: 'Κορώπη' };
        return short[loc] || t(loc);
    }
    return t(loc);
}

function hubFilterResetLabels() {
    const isEl = currentLang === 'el';
    return {
        areas: isEl ? 'Όλες' : (document.body.classList.contains('home-v2') ? 'All' : 'All areas'),
        areasTitle: isEl ? 'Όλες οι περιοχές' : 'Show businesses in all areas',
        categories: isEl ? 'Καθαρισμός' : 'Clear',
        categoriesTitle: isEl ? 'Αφαίρεση επιλογής κατηγορίας' : 'Clear category filter',
    };
}

function syncHubFilterBar() {
    const catBtn = document.getElementById('clear-category-filter');
    const areasBtn = document.getElementById('clear-location-filter');
    const labels = hubFilterResetLabels();
    if (catBtn) {
        catBtn.hidden = !activeCategory;
        catBtn.textContent = labels.categories;
        catBtn.title = labels.categoriesTitle;
    }
    if (areasBtn) {
        const allOn = locationFilterShowsAllBusinesses();
        areasBtn.hidden = allOn;
        areasBtn.textContent = labels.areas;
        areasBtn.title = labels.areasTitle;
        areasBtn.setAttribute('aria-pressed', allOn ? 'true' : 'false');
        areasBtn.classList.toggle('is-active', allOn);
    }
}

function hubListUnlocked() {
    if (!isHomeHubPage()) return true;
    const searchInput = document.getElementById('search-input');
    const searchTerm = searchInput ? searchInput.value.trim() : '';
    return !!(activeCategory || searchTerm);
}

function renderHubIdlePrompt() {
    const container = document.getElementById('business-list');
    if (!container) return;
    container.innerHTML = '';
    const existing = document.querySelector('.alpha-index');
    if (existing) existing.remove();
}

function renderHubDirectoryLoadError() {
    const container = document.getElementById('business-list');
    if (!container || !isHomeHubPage() || allBusinesses.length > 0) return;

    const isEl = currentLang === 'el';
    let hint;
    if (isLocalDevHost()) {
        hint = isEl
            ? 'Δοκιμαστικός server: αν δεν φορτώνει, βεβαιωθείτε ότι υπάρχουν dev/local-businesses.json και dev/bus-schedule-next-volos.json στο project.'
            : 'Test server: if loading fails, ensure dev/local-businesses.json and dev/bus-schedule-next-volos.json are in the project folder.';
    } else if (isKalaneraProductionOrigin()) {
        hint = isEl
            ? 'Ελέγξτε τη σύνδεσή σας και δοκιμάστε ξανά.'
            : 'Check your connection and try again.';
    } else {
        hint = isEl
            ? 'Δοκιμάστε ξανά ή ανοίξτε https://kalanera.gr.'
            : 'Try again, or open https://kalanera.gr.';
    }

    container.innerHTML = `
        <p class="status-msg hub-load-error">
            ${isEl ? 'Δεν ήταν δυνατή η φόρτωση των επιχειρήσεων.' : 'Could not load businesses.'}
            ${hint}
            <button type="button" class="hub-load-retry">${isEl ? 'Δοκιμή ξανά' : 'Try again'}</button>
        </p>`;

    const btn = container.querySelector('.hub-load-retry');
    if (btn && btn.dataset.wired !== '1') {
        btn.dataset.wired = '1';
        btn.addEventListener('click', () => { void init(); });
    }
}

function syncHubResultsLine(count) {
    const line = document.getElementById('hub-results-line');
    const countEl = document.getElementById('hub-results-count');
    if (!line || !countEl || !isHomeHubPage()) return;

    const isEl = currentLang === 'el';
    const unlocked = hubListUnlocked();
    const n = unlocked ? (Number(count) || 0) : 0;
    const bizWord = n === 1 ? (isEl ? 'επιχείρηση' : 'business') : (isEl ? 'επιχειρήσεις' : 'businesses');
    const parts = [`<strong>${n}</strong> ${bizWord}`];

    if (!unlocked) {
        parts.push(
            isEl
                ? '<span class="hub-results-hint">— επιλέξτε κατηγορία παραπάνω</span>'
                : '<span class="hub-results-hint">— select a category above</span>'
        );
    } else {
        const searchInput = document.getElementById('search-input');
        const searchTermRaw = searchInput ? searchInput.value.trim() : '';
        if (searchTermRaw) {
            parts.push(
                isEl
                    ? `για «<em>${escapeHtml(searchTermRaw)}</em>»`
                    : `for “<em>${escapeHtml(searchTermRaw)}</em>”`
            );
        } else if (activeCategory) {
            parts.push(isEl ? `στην <em>${escapeHtml(t(activeCategory))}</em>` : `in <em>${escapeHtml(t(activeCategory))}</em>`);
        }
        if (!locationFilterShowsAllBusinesses()) {
            const locs = SITE_LOCATION_FILTERS.filter((loc) => activeLocations.has(loc)).map((loc) => t(loc));
            if (locs.length) {
                parts.push(isEl ? `στην ${escapeHtml(locs.join(', '))}` : `in ${escapeHtml(locs.join(', '))}`);
            }
        }
    }

    countEl.innerHTML = parts.join(' · ');
    line.hidden = false;
}

function scrollToBusinessList() {
    if (!isHomeHubPage()) {
        const target = document.getElementById('business-list')
            || document.querySelector('.directory-toolbar--below-hero');
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }
    const header = document.querySelector('.site-header');
    // Proefontwerp (8b): categorieën bovenaan houden, zodat je meteen kunt wisselen
    const anchor = (document.body.classList.contains('home-v2') && document.querySelector('.v2-chips'))
        || document.getElementById('hub-results-line') || document.getElementById('business-list');
    if (!anchor) return;
    const headerH = header ? header.offsetHeight : 0;
    const top = anchor.getBoundingClientRect().top + window.scrollY - headerH - 6;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function expandActiveCategorySection() {
    if (!activeCategory || listMode === 'az') return;
    const el = document.getElementById(`section-${categorySectionSlug(activeCategory)}`);
    if (el && el.tagName === 'DETAILS') el.open = true;
}

function updateOnlineStatus() {
    const offlineIndicator = document.getElementById('offline-indicator');
    
    if (navigator.onLine) {
        // We zijn ONLINE
        document.body.classList.remove('is-offline');
        if (offlineIndicator) offlineIndicator.style.display = 'none';
    } else {
        // We zijn OFFLINE
        document.body.classList.add('is-offline');
        if (offlineIndicator) offlineIndicator.style.display = 'block';
    }
}

// Zorg dat de browser luistert naar veranderingen in de verbinding
window.addEventListener('online', () => {
    updateOnlineStatus();
    if (!isInstallLandingPage() && allBusinesses.length === 0 && document.getElementById('business-list')) {
        void init();
    }
});
window.addEventListener('offline', updateOnlineStatus);

// Voer het ook direct uit als de pagina laadt
document.addEventListener('DOMContentLoaded', updateOnlineStatus);

/** Vaste gebieden in de UI (matcht Sheet-waarden Location). Uitbreiden: array aanpassen. */
const SITE_LOCATION_FILTERS = ['Kala Nera', 'Kato Gatzea', 'Koropi'];

/** Categorie-tegels op home hub (index). Volgorde = UI. */
const SITE_CATEGORY_TILES = ['Eat', 'Drink', 'Sleep', 'Shop', 'Rent', 'Travel', 'Camp', 'Other'];

/** Stabiele id voor ankers / #fragment (alleen a-z, 0-9, hyphen). */
function categorySectionSlug(cat) {
    return String(cat || 'other')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'other';
}

/** Display name used for sorting / alpha index (EL prefers Name_EL when set). */
function businessDisplayName(biz) {
    if (!biz) return '';
    if (currentLang === 'el') {
        const el = String(biz.Name_EL || '').trim();
        if (el) return el;
    }
    return String(biz.Name || '').trim();
}

function nameHasGreekScript(name) {
    return /[\u0370-\u03FF\u1F00-\u1FFF]/.test(String(name || ''));
}

/**
 * Sort for listings:
 * - EL UI: Greek-script names first (α–ω), then Latin (A–Z)
 * - EN UI: Latin/English names first (A–Z), then Greek (α–ω)
 */
function compareBusinessDisplayNames(a, b) {
    const nameA = businessDisplayName(a);
    const nameB = businessDisplayName(b);
    const greekA = nameHasGreekScript(nameA);
    const greekB = nameHasGreekScript(nameB);
    const greekFirst = currentLang === 'el';
    const bucketA = greekA ? (greekFirst ? 0 : 1) : (greekFirst ? 1 : 0);
    const bucketB = greekB ? (greekFirst ? 0 : 1) : (greekFirst ? 1 : 0);
    if (bucketA !== bucketB) return bucketA - bucketB;
    const locale = greekA || greekB ? 'el' : 'en';
    return nameA.localeCompare(nameB, locale, { sensitivity: 'base', numeric: true });
}

/** Keep ?cat= when switching EN ↔ EL on the home hub. */
function syncLangSwitchLinks() {
    if (!isHomeHubPage()) return;
    const links = document.querySelectorAll('a.lang-link, a.lang-link-mobile');
    if (!links.length) return;

    const catSlug =
        activeCategory && SITE_CATEGORY_TILES.includes(activeCategory)
            ? categorySectionSlug(activeCategory)
            : '';

    links.forEach((a) => {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('mailto:') || href.startsWith('http')) return;
        let url;
        try {
            url = new URL(href, window.location.href);
        } catch {
            return;
        }
        const path = (url.pathname || '').toLowerCase();
        const isHubTarget =
            path.endsWith('/index.html') ||
            path.endsWith('/index-el.html') ||
            path.endsWith('/') ||
            /(^|\/)index(-el)?\.html$/i.test(path);
        if (!isHubTarget) return;
        if (catSlug) url.searchParams.set('cat', catSlug);
        else url.searchParams.delete('cat');
        const next = url.pathname.split('/').pop() + url.search + url.hash;
        a.setAttribute('href', next || href);
    });
}

function locationFilterShowsAllBusinesses() {
    if (activeLocations.size === 0) return true;
    if (SITE_LOCATION_FILTERS.length === 0) return true;
    return SITE_LOCATION_FILTERS.every((loc) => activeLocations.has(loc));
}

function generateLocationButtons() {
    const container = document.getElementById('location-buttons');
    if (!container) return;

    let html = '';
    SITE_LOCATION_FILTERS.forEach((loc) => {
        const display = isHomeHubPage() ? hubLocationLabel(loc) : t(loc);
        const label = escapeHtml(display);
        const title = escapeHtml(isHomeHubPage() && currentLang === 'el' ? t(loc) : display);
        const isOn = locationBtnAppearsOn(loc);
        const isOff = activeLocations.size > 0 && !activeLocations.has(loc);
        html += `<button type="button" class="loc-btn${isOn ? ' active' : ''}${isOff ? ' loc-btn--off' : ''}" data-location="${escapeHtml(loc)}" aria-pressed="${isOn ? 'true' : 'false'}" title="${title}"><span class="loc-btn__text">${label}</span></button>`;
    });

    container.innerHTML = html;
    container.querySelectorAll('.loc-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            const targetBtn = e.target.closest('.loc-btn');
            if (!targetBtn) return;
            const loc = targetBtn.getAttribute('data-location');
            if (!loc) return;
            if (isHomeHubPage()) {
                if (activeLocations.size === 1 && activeLocations.has(loc)) return;
                activeLocations.clear();
                activeLocations.add(loc);
            } else {
                if (activeLocations.has(loc)) activeLocations.delete(loc);
                else activeLocations.add(loc);
                if (SITE_LOCATION_FILTERS.every((l) => activeLocations.has(l))) activeLocations.clear();
            }
            generateLocationButtons();
            applyFilters();
        });
    });
}

function syncHubCategoryForSearch(filtered, isSearching) {
    if (!isHomeHubPage()) return;

    if (!isSearching) {
        if (hubCategoryBeforeSearch === undefined) return;
        activeCategory = hubCategoryBeforeSearch;
        hubCategoryBeforeSearch = undefined;
        const url = new URL(window.location.href);
        if (activeCategory) url.searchParams.set('cat', categorySectionSlug(activeCategory));
        else url.searchParams.delete('cat');
        history.replaceState(null, '', url);
        syncHeroCategoryTilesUI();
        syncHubFilterBar();
        syncLangSwitchLinks();
        return;
    }

    if (hubCategoryBeforeSearch === undefined) hubCategoryBeforeSearch = activeCategory;
    if (!filtered.length) return;

    const cats = [...new Set(filtered.map((b) => b.Category || 'Other'))];
    const nextCat = cats.length === 1 ? cats[0] : null;
    if (activeCategory === nextCat) return;

    activeCategory = nextCat;
    const url = new URL(window.location.href);
    if (activeCategory) url.searchParams.set('cat', categorySectionSlug(activeCategory));
    else url.searchParams.delete('cat');
    history.replaceState(null, '', url);
    syncHeroCategoryTilesUI();
    syncHubFilterBar();
    syncLangSwitchLinks();
}

/** Kleine letters, zonder accenten (ά→α, é→e), Griekse ς als σ: zo vindt "ταβερνα" ook "Ταβέρνα". */
function normalizeSearchText(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');
}

/** Doorzoekbare tekst van één bedrijf, per taal één keer opgebouwd. */
function businessSearchText(biz) {
    const isEl = currentLang === 'el';
    const key = `${isEl ? 'el' : 'en'}|${biz.row_number || ''}|${biz.Name || ''}`;
    // aan de functie gehangen: werkt ongeacht de opstartvolgorde van app.js
    const cache = businessSearchText.cache || (businessSearchText.cache = new Map());
    let text = cache.get(key);
    if (text === undefined) {
        const summary = isEl ? biz.Summary_el_imp : biz.Summary_en_imp;
        text = normalizeSearchText([
            biz.Name, biz.Name_EL, biz.Category, t(biz.Category), biz.Location, t(biz.Location),
            summary && summary !== '-' ? summary : '',
        ].filter(Boolean).join(' '));
        cache.set(key, text);
    }
    return text;
}

function applyFilters() {
    const searchInput = document.getElementById('search-input');
    const searchTermRaw = searchInput ? searchInput.value.trim() : '';
    // Zoeken (8): naam, categorie, plaats en de omschrijving in de taal van de pagina;
    // hoofdletters en accenten tellen niet mee, elk woord moet ergens voorkomen
    const searchWords = normalizeSearchText(searchTermRaw).split(/\s+/).filter(Boolean);
    const isSearching = searchWords.length > 0;

    const filtered = allBusinesses.filter((biz) => {
        const haystack = isSearching ? businessSearchText(biz) : '';
        const matchesSearch = !isSearching || searchWords.every((w) => haystack.includes(w));

        const matchesLocation =
            locationFilterShowsAllBusinesses() || activeLocations.has(biz.Location);

        const matchesCategory =
            isSearching || !activeCategory || (biz.Category || 'Other') === activeCategory;

        return matchesSearch && matchesLocation && matchesCategory;
    });

    syncHubCategoryForSearch(filtered, isSearching);
    syncHubFilterBar();
    renderJustAddedStrip();
    if (isHomeHubPage() && !hubListUnlocked()) {
        syncHubResultsLine(0);
        renderHubIdlePrompt();
        return;
    }
    syncHubResultsLine(filtered.length);
    renderBusinesses(filtered);
}

// --- DE HOOFDLIJST RENDEREN ---

/** Regel onder de lijst: wanneer de bedrijfsgegevens voor het laatst zijn opgehaald, in gewone taal (8b). */
function syncInfoText() {
    const el = currentLang === 'el';
    let iso = null;
    let old = '';
    try {
        iso = localStorage.getItem('kalanera_last_sync_at');
        old = (localStorage.getItem('kalanera_last_sync') || '').replace(/\s*\((static JSON|dev snapshot)\)\s*$/, '');
    } catch { /* ignore */ }
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) {
        if (!old) return '';
        return el ? `Ενημέρωση: ${old}` : `Updated: ${old}`;
    }
    const locale = el ? 'el-GR' : 'en-GB';
    const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return el ? `Ενημερώθηκε σήμερα στις ${time}` : `Updated today at ${time}`;
    if (d.toDateString() === yesterday.toDateString()) return el ? `Ενημερώθηκε χθες στις ${time}` : `Updated yesterday at ${time}`;
    const date = d.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
    return el ? `Ενημερώθηκε ${date}, ${time}` : `Updated ${date}, ${time}`;
}

function renderBusinesses(data) {
    const container = document.getElementById('business-list');
    if (!container) return;
    container.innerHTML = '';

    if (!data || data.length === 0) {
            if (isHomeHubPage() && !hubListUnlocked()) return;
            if (isHomeHubPage() && allBusinesses.length === 0) {
                renderHubDirectoryLoadError();
                return;
            }
            const noResultsMsg = (currentLang === 'el') ? 'Δεν βρέθηκαν επιχειρήσεις.' : 'No businesses found matching your criteria.';
            container.innerHTML = `<p class="status-msg">${noResultsMsg}</p>`;
            return;
        }

    // Veilig de wishlist ophalen
    let wishlist = [];
    try {
        if (typeof getWishlist === 'function') {
            wishlist = getWishlist();
        } else {
            const saved = localStorage.getItem('kalanera_wishlist');
            wishlist = saved ? JSON.parse(saved) : [];
        }
    } catch (e) { wishlist = []; }

    const renderCardInto = (grid, biz, categoryForColor) => {

// --- NIEUW: DE NAAM LOGICA ---
            const displayName = (currentLang === 'el' && biz.Name_EL) ? biz.Name_EL : biz.Name;
            // -----------------------------

            const rawUrl = biz.Website || '';
            const cleanUrl = rawUrl.startsWith('http') ? rawUrl : 'https://' + rawUrl;
            const catColor = getColor(categoryForColor || biz.Category || 'Other');
            const safeBizName = String(biz.Name || '').replace(/'/g, "\\'"); // Veilig voor JS strings
            
            const locForSearch = String(biz.Location || 'Kala Nera').trim();
            const reviewUrl = `https://www.google.com/search?q=${encodeURIComponent(biz.Name + ' ' + locForSearch + ' reviews')}`;
            const mapsUrl = biz.GoogleMapsLink || `https://www.google.com/maps/search/${encodeURIComponent(biz.Name + ' ' + locForSearch)}`;
            
            // Email HTML
            const emailHtml = (biz.Email && biz.Email.trim() !== "" && biz.Email !== "-") 
            ? `<a href="mailto:${biz.Email}" class="btn-icon mail-btn" title="E-mail" onclick="gtag('event', 'click_email', {'biz_name': '${safeBizName}'})"><i class="fa fa-envelope"></i></a>` 
            : '';

            const isFavorite = wishlist.includes(biz.Name);
            const finalImageUrl = absolutePhotoUrl(biz.PhotoURL);

            // 1. Website knop met tracking
            const webHtml = biz.Website && biz.Website.trim() !== "" 
                ? `<a href="${cleanUrl}" target="_blank" class="btn-icon web-btn" onclick="gtag('event', 'exit_to_website', {'biz_name': '${safeBizName}'})"><i class="fa fa-globe"></i></a>` 
                : '';
                
            // 2. Unieke ID voor deep-linking en AI-vindbaarheid
            const bizId = biz.Name.toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '');

            const locDisplay = t(biz.Location) || t('Kala Nera');
            const locDisplaySafe = escapeHtml(locDisplay);
            const detailHref = `business/${bizId}${currentLang === 'el' ? '-el' : ''}.html`;
            const shareHtml = renderShareButton(businessSharePayload(biz), 'home_card');
            const phoneHtml = (biz.Phone && biz.Phone.trim() !== "" && biz.Phone !== "-")
                ? `<a href="tel:${biz.Phone}" class="btn-icon phone-btn" title="${escapeHtml(biz.Phone)}" onclick="gtag('event', 'click_phone', {'biz_name': '${safeBizName}'})"><i class="fa fa-phone"></i></a>`
                : '';
            const highlighted = businessIsHighlighted(biz);
            const newBadgeHtml = highlighted
                ? `<span class="biz-new-badge">${currentLang === 'el' ? 'Νέο' : 'New'}</span>`
                : '';
            const highlightClass = highlighted ? ' is-highlighted' : '';

            // Stap 8b (proefontwerp homepage): rij met foto, naam, soort en plaats, twee knoppen met tekst.
            if (document.body.classList.contains('v2-cards')) {
                const catLabel = escapeHtml(t(biz.Category || categoryForColor || 'Other'));
                const callLabel = currentLang === 'el' ? 'Κλήση' : 'Call';
                const routeLabel = currentLang === 'el' ? 'Διαδρομή' : 'Route';
                const callBtn = (biz.Phone && biz.Phone.trim() !== '' && biz.Phone !== '-')
                    ? `<a href="tel:${biz.Phone}" class="v2-btn v2-btn--primary" onclick="gtag('event', 'click_phone', {'biz_name': '${safeBizName}'})"><i class="fa fa-phone" aria-hidden="true"></i>${callLabel}</a>`
                    : '';
                grid.innerHTML += `
    <article class="v2-biz${highlightClass}" id="${bizId}">
        <a class="v2-biz__photo magazine-link" href="${detailHref}" tabindex="-1" aria-hidden="true" onclick="gtag('event', 'click_image', {'biz_name': '${safeBizName}'})">
            <img ${cardImgAttrs(finalImageUrl, '', '(max-width: 767px) 120px, 33vw', 'magazine')} loading="lazy" decoding="async">
        </a>
        <div class="v2-biz__body">
            ${newBadgeHtml}
            <h3 class="v2-biz__name"><a href="${detailHref}">${escapeHtml(displayName)}</a></h3>
            <p class="v2-biz__meta"><span>${catLabel}</span><span>${locDisplaySafe}</span></p>
            <div class="v2-biz__actions">
                ${callBtn}
                <a href="${mapsUrl}" target="_blank" rel="noopener" class="v2-btn" onclick="gtag('event', 'open_maps', {'biz_name': '${safeBizName}'})"><i class="fa fa-location-dot" aria-hidden="true"></i>${routeLabel}</a>
            </div>
        </div>
        <button class="wishlist-btn ${isFavorite ? 'active' : ''}" onclick="toggleWishlist('${safeBizName}', this)" aria-label="${currentLang === 'el' ? 'Αγαπημένο' : 'Favorite'}">
            <i class="${isFavorite ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
        </button>
    </article>`;
                return;
            }

            if (useMagazineCardLayout()) {
                grid.innerHTML += `
    <div class="biz-card-mini biz-card-mini--magazine${highlightClass}" id="${bizId}">
        <div class="magazine-preview">
            <a class="magazine-link" href="${detailHref}" onclick="gtag('event', 'click_image', {'biz_name': '${safeBizName}'})">
                <img ${cardImgAttrs(finalImageUrl, escapeHtml(displayName), CARD_IMG_SIZES, 'magazine')} loading="lazy" decoding="async">
            </a>
            ${newBadgeHtml}
            ${shareHtml}
            <button class="wishlist-btn ${isFavorite ? 'active' : ''}" onclick="toggleWishlist('${safeBizName}', this)" aria-label="Toggle favorite">
                <i class="${isFavorite ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
            </button>
        </div>
        <div class="magazine-body">
            <h3 class="magazine-title"><a href="${detailHref}">${escapeHtml(displayName)}</a></h3>
            <div class="magazine-actions">
                ${phoneHtml}
                ${webHtml}
                ${emailHtml}
                <a href="${reviewUrl}" target="_blank" rel="noopener" class="btn-icon review-btn" onclick="gtag('event', 'click_reviews', {'biz_name': '${safeBizName}'})"><i class="fa fa-star"></i></a>
                <a href="${mapsUrl}" target="_blank" rel="noopener" class="btn-icon nav-btn-action" onclick="gtag('event', 'open_maps', {'biz_name': '${safeBizName}'})"><i class="fa fa-location-dot"></i></a>
            </div>
            <p class="magazine-location" title="${locDisplaySafe}"><i class="fa fa-map-marker-alt" aria-hidden="true"></i> ${locDisplaySafe}</p>
        </div>
    </div>`;
                return;
            }

  // 3. De Grid HTML
grid.innerHTML += `
    <div class="biz-card-mini is-media${highlightClass}" id="${bizId}" style="border-left: 4px solid ${catColor}">
        <div class="mini-preview">
            <a class="media-link" href="business/${bizId}${currentLang === 'el' ? '-el' : ''}.html" onclick="gtag('event', 'click_image', {'biz_name': '${safeBizName}'})">
                <img ${cardImgAttrs(finalImageUrl, displayName)} loading="lazy" decoding="async">
            </a>
            ${newBadgeHtml}
            <div class="media-overlay">
                <div class="media-title">${displayName}</div>
                <div class="mini-actions mini-actions-media">
                ${(biz.Phone && biz.Phone.trim() !== "" && biz.Phone !== "-")
                    ? `<a href="tel:${biz.Phone}" class="btn-icon phone-btn is-media-icon" title="${escapeHtml(biz.Phone)}" onclick="gtag('event', 'click_phone', {'biz_name': '${safeBizName}'})"><i class="fa fa-phone"></i></a>`
                    : ''
                }
                <div class="action-right">
                    ${webHtml}
                    ${emailHtml}
                    <a href="${reviewUrl}" target="_blank" rel="noopener" class="btn-icon review-btn" onclick="gtag('event', 'click_reviews', {'biz_name': '${safeBizName}'})">
                        <i class="fa fa-star"></i>
                    </a>
                    <a href="${mapsUrl}" target="_blank" rel="noopener" class="btn-icon nav-btn-action" onclick="gtag('event', 'open_maps', {'biz_name': '${safeBizName}'})">
                        <i class="fa fa-location-dot"></i>
                    </a>
                </div>
                </div>
            </div>
            ${shareHtml}
            <button class="wishlist-btn ${isFavorite ? 'active' : ''}" onclick="toggleWishlist('${safeBizName}', this)" aria-label="Toggle favorite">
                <i class="${isFavorite ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
            </button>
        </div>
        <p class="media-location-caption" title="${locDisplaySafe}"><span class="media-location-inner"><i class="fa fa-map-marker-alt" aria-hidden="true"></i><span class="media-location-txt">${locDisplaySafe}</span></span></p>
    </div>`;
    };

    if (isWishlistPage()) {
        const grid = document.createElement('div');
        grid.className = 'business-grid hub-category-grid';
        const sorted = [...data].sort(compareBusinessDisplayNames);
        sorted.forEach((biz) => renderCardInto(grid, biz, biz.Category || 'Other'));
        container.appendChild(grid);
        syncWishlistToolbar(data.length);
        setTimeout(() => {
            document.querySelectorAll('.biz-card-mini').forEach((card, index) => {
                setTimeout(() => { card.classList.add('show'); }, index * 30);
            });
        }, 50);
        scheduleSmartCropForListing(container);
        return;
    }

    if (isHomeHubPage() && activeCategory && listMode !== 'az') {
        const grid = document.createElement('div');
        grid.className = 'business-grid hub-category-grid';
        const sorted = [...data].sort(compareBusinessDisplayNames);
        sorted.forEach((biz) => renderCardInto(grid, biz, activeCategory));
        container.appendChild(grid);
        if (hubCategoryScrollPending && activeCategory) {
            hubCategoryScrollPending = false;
            requestAnimationFrame(() => scrollToBusinessList());
        }
                        const syncDiv = document.createElement('div');
        syncDiv.className = 'sync-info';
        syncDiv.innerHTML = `<small style="display:block; text-align:center; margin-top:20px; color:var(--kn-ink-600); font-size:12px;">${syncInfoText()}</small>`;
        container.appendChild(syncDiv);
        setTimeout(() => {
            document.querySelectorAll('.biz-card-mini').forEach((card, index) => {
                setTimeout(() => { card.classList.add('show'); }, index * 30);
            });
        }, 50);
        scheduleSmartCropForListing(container);
        return;
    }
    // Mode A: grouped by category (default)
    if (listMode !== 'az') {
        const grouped = data.reduce((acc, biz) => {
            const cat = biz.Category || 'Other';
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(biz);
            return acc;
        }, {});

        Object.keys(grouped).sort().forEach((category, catIndex) => {
            const details = document.createElement('details');
            details.className = 'category-disclosure';
            details.id = `section-${categorySectionSlug(category)}`;
            if (activeCategory) {
                if (category === activeCategory) details.setAttribute('open', '');
            } else if (catIndex === 0) {
                details.setAttribute('open', '');
            }

            const summary = document.createElement('summary');
            summary.className = 'category-section-summary';
            const accent = isHomeHubPage() ? '#64748b' : getColor(category);
            summary.style.setProperty('--cat-accent', accent);
            const iconWrap = document.createElement('span');
            iconWrap.className = 'category-summary-icon';
            iconWrap.innerHTML = getIcon(category);
            const labelEl = document.createElement('span');
            labelEl.className = 'category-summary-label';
            labelEl.textContent = t(category);
            const countEl = document.createElement('span');
            countEl.className = 'category-summary-count';
            countEl.textContent = String(grouped[category].length);
            const chev = document.createElement('i');
            chev.className = 'fa-solid fa-chevron-down category-summary-chevron';
            chev.setAttribute('aria-hidden', 'true');
            summary.append(iconWrap, labelEl, countEl, chev);

            const grid = document.createElement('div');
            grid.className = 'business-grid category-section-grid';
            grouped[category]
                .sort(compareBusinessDisplayNames)
                .forEach(biz => renderCardInto(grid, biz, category));

            details.appendChild(summary);
            details.appendChild(grid);
            container.appendChild(details);
        });
        expandActiveCategorySection();
    } else {
        // Mode B: global A–Z list (best for alpha index)
        const grid = document.createElement('div');
        grid.className = 'business-grid';

        const sorted = [...data].sort(compareBusinessDisplayNames);

        sorted.forEach(biz => renderCardInto(grid, biz, biz.Category || 'Other'));
        container.appendChild(grid);
    }

    if (hubCategoryScrollPending && activeCategory) {
        hubCategoryScrollPending = false;
        requestAnimationFrame(() => scrollToBusinessList());
    }

    // Fast-scroll A–Z index (mobile): build after list is in DOM
    buildAlphaIndex();

    // NIEUW: Vertaal "Last sync"
            const syncDiv = document.createElement('div');
    syncDiv.className = 'sync-info';
    syncDiv.innerHTML = `<small style="display:block; text-align:center; margin-top:20px; color:var(--kn-ink-600); font-size:12px;">${syncInfoText()}</small>`;
    container.appendChild(syncDiv);

 
    // Animatie
    setTimeout(() => {
        document.querySelectorAll('.biz-card-mini').forEach((card, index) => {
            setTimeout(() => { card.classList.add('show'); }, index * 30);
        });
    }, 50);

    scheduleSmartCropForListing(container);

    // Schema.org update voor SEO
     // updateSchemaOrg(data); // sitemap.xml wordt nu via n8n ingevuld
}

function buildAlphaIndex() {
    // Remove existing
    const existing = document.querySelector('.alpha-index');
    if (existing) {
        try { existing._observer && existing._observer.disconnect(); } catch (e) {}
        existing.remove();
    }
    const existingToast = document.querySelector('.alpha-toast');
    if (existingToast) existingToast.remove();

    // Only on the directory page (not wishlist/forms) and only in A–Z mode
    if (listMode !== 'az') return;
    if (!document.getElementById('business-list')) return;

    const cards = Array.from(document.querySelectorAll('#business-list .biz-card-mini'));
    if (cards.length < 15) return; // avoid clutter on short lists

    // Map first letter -> first card element
    const letterToEl = new Map();
    for (const el of cards) {
        const titleEl = el.querySelector('.media-title') || el.querySelector('.biz-name');
        const name = (titleEl && titleEl.textContent ? titleEl.textContent : '').trim();
        if (!name) continue;
        const ch = name[0].toUpperCase();
        const letter = ch.match(/[A-Z]/) ? ch : '#';
        if (!letterToEl.has(letter)) letterToEl.set(letter, el);
    }

    const letters = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

    const index = document.createElement('div');
    index.className = 'alpha-index';
    index.setAttribute('aria-label', 'Alphabetical quick scroll');
    index.innerHTML = letters.map(l => {
        const enabled = letterToEl.has(l);
        return `<button type="button" class="alpha-letter ${enabled ? '' : 'is-disabled'}" data-letter="${l}" ${enabled ? '' : 'disabled'}>${l}</button>`;
    }).join('');

    const toast = document.createElement('div');
    toast.className = 'alpha-toast';
    toast.setAttribute('aria-hidden', 'true');
    toast.style.display = 'none';
    document.body.appendChild(toast);
    document.body.appendChild(index);

    // Only show index once the directory list is in view (below hero)
    const anchor = document.getElementById('business-list');
    if (anchor && 'IntersectionObserver' in window) {
        const obs = new IntersectionObserver((entries) => {
            const entry = entries[0];
            // show when list is entering viewport; hide when above it (hero region)
            if (entry && entry.isIntersecting) {
                index.classList.add('is-visible');
            } else {
                index.classList.remove('is-visible');
            }
        }, {
            root: null,
            threshold: 0.01,
            // account for sticky header + toolbar height so it doesn't appear too early
            rootMargin: '-140px 0px -40% 0px'
        });
        obs.observe(anchor);
        // store on element for cleanup on rerender
        index._observer = obs;
    } else {
        // fallback: always visible
        index.classList.add('is-visible');
    }

    let toastTimer = null;
    const showToast = (letter) => {
        toast.textContent = letter;
        toast.style.display = 'grid';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.style.display = 'none'; }, 500);
    };

    const scrollToLetter = (letter) => {
        const target = letterToEl.get(letter);
        if (!target) return;
        showToast(letter);
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    index.addEventListener('click', (e) => {
        const btn = e.target.closest('.alpha-letter');
        if (!btn || btn.disabled) return;
        scrollToLetter(btn.getAttribute('data-letter'));
    });

    // Swipe support (touch / pointer)
    const handlePoint = (clientY) => {
        const rect = index.getBoundingClientRect();
        const y = Math.min(Math.max(clientY - rect.top, 0), rect.height - 1);
        const itemH = rect.height / letters.length;
        const idx = Math.floor(y / itemH);
        const letter = letters[Math.min(Math.max(idx, 0), letters.length - 1)];
        if (letterToEl.has(letter)) scrollToLetter(letter);
        else showToast(letter);
    };

    let tracking = false;
    index.addEventListener('pointerdown', (e) => { tracking = true; index.setPointerCapture(e.pointerId); handlePoint(e.clientY); });
    index.addEventListener('pointermove', (e) => { if (tracking) handlePoint(e.clientY); });
    index.addEventListener('pointerup', () => { tracking = false; });
    index.addEventListener('pointercancel', () => { tracking = false; });
}

function initHubWebcam() {
    const wrap = document.getElementById('floating-webcam');
    const trigger = document.getElementById('webcam-hub-trigger');
    const panel = document.getElementById('webcam-hub-panel');
    const closeBtn = wrap?.querySelector('.webcam-hub-close');
    if (!wrap || !trigger || !panel) return;

    const mobileMq = window.matchMedia('(max-width: 767px)');

    const syncLayout = () => {
        if (mobileMq.matches) return;
        panel.hidden = false;
        wrap.classList.remove('is-open', 'is-zoomed');
        trigger.setAttribute('aria-expanded', 'false');
    };

    const setOpen = (open) => {
        wrap.classList.toggle('is-open', open);
        if (!open) wrap.classList.remove('is-zoomed');
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        panel.hidden = !open;
        if (open) refreshWebcam(); // mobiel: pas bij openen het eerste beeld laden
    };

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(true);
    });

    closeBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(false);
    });

    panel.addEventListener('click', (e) => {
        if (e.target.closest('.webcam-hub-close')) return;
        e.stopPropagation();
        wrap.classList.toggle('is-zoomed');
    });

    document.addEventListener('click', (e) => {
        if (!mobileMq.matches || !wrap.classList.contains('is-open')) return;
        if (wrap.contains(e.target)) return;
        setOpen(false);
    });

    mobileMq.addEventListener('change', syncLayout);
    syncLayout();
}

function setListMode(mode) {
    listMode = mode === 'az' ? 'az' : 'categories';
    localStorage.setItem('kalanera_list_mode', listMode);

    const btnCat = document.getElementById('view-mode-categories');
    const btnAz = document.getElementById('view-mode-az');
    if (btnCat && btnAz) {
        btnCat.setAttribute('aria-selected', listMode === 'categories' ? 'true' : 'false');
        btnAz.setAttribute('aria-selected', listMode === 'az' ? 'true' : 'false');
    }

    applyFilters();
}


// --- HULPFUNCTIES (Zorg dat deze eronder staan!) ---

function getIcon(cat) {
    if (typeof iconMap === 'undefined') return '<i class="fa fa-tag"></i>';
    const key = Object.keys(iconMap).find(k => (cat || "").toLowerCase().includes(k.toLowerCase()));
    return `<i class="fa ${key ? iconMap[key] : 'fa-tag'}"></i>`;
}

function getColor(str) {
    if (!str) return '#4A6C4A';
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    return `hsl(${Math.abs(hash) % 360}, 60%, 45%)`;
}

function copyToClipboard(text, el) {
    if (!text || text === '-') return;
    navigator.clipboard.writeText(text).then(() => {
        const icon = el.querySelector('i');
        const oldClass = icon.className;
        icon.className = 'fa fa-check';
        setTimeout(() => { icon.className = oldClass; }, 2000);
    });
}

function absolutePageUrl(relativePath) {
    try {
        return new URL(relativePath, window.location.href).href;
    } catch {
        return relativePath;
    }
}

function getCurrentPageSharePayload() {
    const url = document.querySelector('link[rel="canonical"]')?.href || window.location.href;
    const title = document.querySelector('meta[property="og:title"]')?.content || document.title;
    const text = document.querySelector('meta[property="og:description"]')?.content
        || document.querySelector('meta[name="description"]')?.content
        || '';
    return { title, text: String(text).trim(), url };
}

function businessSharePayload(biz) {
    const displayName = (currentLang === 'el' && biz.Name_EL) ? biz.Name_EL : biz.Name;
    const bizId = String(biz.Name || '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    const detailPath = `business/${bizId}${currentLang === 'el' ? '-el' : ''}.html`;
    const summary = (currentLang === 'el' && biz.Summary_el_imp) ? biz.Summary_el_imp : biz.Summary_en_imp;
    return {
        title: displayName,
        text: String(summary || '').trim(),
        url: absolutePageUrl(detailPath),
    };
}

function renderShareButton(payload, source = 'home_card') {
    const label = currentLang === 'el' ? 'Κοινοποίηση' : 'Share';
    return `<button type="button" class="share-btn" data-share-title="${escapeHtml(payload.title)}" data-share-text="${escapeHtml(payload.text)}" data-share-url="${escapeHtml(payload.url)}" data-share-source="${escapeHtml(source)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><i class="fa-solid fa-share-nodes" aria-hidden="true"></i></button>`;
}

function showShareToast(message) {
    let toast = document.getElementById('share-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'share-toast';
        toast.className = 'share-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(showShareToast._timer);
    showShareToast._timer = setTimeout(() => toast.classList.remove('is-visible'), 2500);
}

function normalizeShareUrl(url) {
    const raw = String(url || window.location.href).trim();
    try {
        return new URL(raw, window.location.href).href;
    } catch {
        return raw;
    }
}

function canWebSharePayload(payload) {
    if (typeof navigator.canShare !== 'function') return true;
    try {
        return navigator.canShare(payload);
    } catch {
        return false;
    }
}

function buildSharePayloadVariants(title, text, url) {
    const shareUrl = normalizeShareUrl(url);
    const shareTitle = String(title || document.title || '').trim();
    const shareText = String(text || '').trim();
    const candidates = [
        { url: shareUrl },
        shareTitle ? { title: shareTitle, url: shareUrl } : null,
        shareText ? { text: shareText, url: shareUrl } : null,
        shareTitle && shareText ? { title: shareTitle, text: shareText, url: shareUrl } : null,
        shareTitle && shareText
            ? { text: `${shareTitle}\n\n${shareText}\n\n${shareUrl}`.trim() }
            : { text: shareUrl },
    ].filter(Boolean);

    const seen = new Set();
    return candidates.filter((payload) => {
        const key = JSON.stringify(payload);
        if (seen.has(key)) return false;
        seen.add(key);
        return canWebSharePayload(payload);
    });
}

async function sharePage({ title, text, url, source } = {}) {
    const shareUrl = normalizeShareUrl(url);
    const hasWebShare = typeof navigator.share === 'function';

    if (hasWebShare) {
        const variants = buildSharePayloadVariants(title, text, shareUrl);
        const payloads = variants.length ? variants : [{ url: shareUrl }];

        for (const payload of payloads) {
            try {
                await navigator.share(payload);
                if (typeof gtag === 'function') {
                    gtag('event', 'share', { method: 'web_share_api', page_type: source || 'unknown' });
                }
                return true;
            } catch (err) {
                if (err && err.name === 'AbortError') return false;
            }
        }

        showShareToast(currentLang === 'el' ? 'Αποτυχία κοινοποίησης' : 'Could not open share menu');
        return false;
    }

    try {
        await navigator.clipboard.writeText(shareUrl);
        showShareToast(currentLang === 'el' ? 'Ο σύνδεσμος αντιγράφηκε' : 'Link copied');
        if (typeof gtag === 'function') {
            gtag('event', 'share', { method: 'clipboard', page_type: source || 'unknown' });
        }
        return true;
    } catch {
        showShareToast(currentLang === 'el' ? 'Αποτυχία κοινοποίησης' : 'Could not share');
        return false;
    }
}

function wireShareButtons() {
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('.share-btn');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        void sharePage({
            title: btn.dataset.shareTitle,
            text: btn.dataset.shareText,
            url: btn.dataset.shareUrl,
            source: btn.dataset.shareSource,
        });
    });
}

/** Nieuw ontwerp (stap 8): pagina's met <header data-v2-share> krijgen de deelknop rechts naast de titel. */
function initV2HeadShareButton() {
    const head = document.querySelector('header[data-v2-share]');
    if (!head || head.querySelector('.share-btn')) return;
    const { title, text, url } = getCurrentPageSharePayload();
    const label = currentLang === 'el' ? 'Κοινοποίηση' : 'Share';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'share-btn share-btn--v2-head';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.dataset.shareTitle = title;
    btn.dataset.shareText = text;
    btn.dataset.shareUrl = url;
    btn.dataset.shareSource = 'page_header';
    btn.innerHTML = '<i class="fa-solid fa-share-nodes" aria-hidden="true"></i>';
    head.prepend(btn);
}

function initPageHeaderShareButton() {
    if (document.body.classList.contains('page-home-hub')) return;
    if (document.body.classList.contains('biz-detail-page')) return;

    const headMain = document.querySelector('.flights-page-head .flights-page-head-main');
    if (!headMain) { initV2HeadShareButton(); return; }
    if (headMain.querySelector('.share-btn--page-head')) return;

    const badge = headMain.querySelector('.flights-iata-badge');
    if (!badge) return;

    const { title, text, url } = getCurrentPageSharePayload();
    const label = currentLang === 'el' ? 'Κοινοποίηση' : 'Share';

    let actionsWrap = headMain.querySelector('.flights-page-head-actions');
    if (!actionsWrap) {
        actionsWrap = document.createElement('div');
        actionsWrap.className = 'flights-page-head-actions';
        badge.parentNode.insertBefore(actionsWrap, badge);
        actionsWrap.appendChild(badge);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'share-btn share-btn--page-head';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.dataset.shareTitle = title;
    btn.dataset.shareText = text;
    btn.dataset.shareUrl = url;
    btn.dataset.shareSource = 'page_header';
    btn.innerHTML = '<i class="fa-solid fa-share-nodes" aria-hidden="true"></i>';
    actionsWrap.appendChild(btn);
}

function initBizDetailShareButton() {
    if (!document.body.classList.contains('biz-detail-page')) return;
    const actions = document.querySelector('.biz-detail-actions');
    if (!actions || actions.querySelector('.share-btn')) return;

    const { title, text, url } = getCurrentPageSharePayload();
    const label = currentLang === 'el' ? 'Κοινοποίηση' : 'Share';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'share-btn btn-icon share-btn-action';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.dataset.shareTitle = title;
    btn.dataset.shareText = text;
    btn.dataset.shareUrl = url;
    btn.dataset.shareSource = 'biz_detail';
    btn.innerHTML = '<i class="fa-solid fa-share-nodes" aria-hidden="true"></i>';

    actions.prepend(btn);
}

/** Bedrijfspagina (stap 8d): hartje op de foto toont of het bedrijf al bij de favorieten staat. */
function initBizDetailSaveButton() {
    const btn = document.querySelector('.biz-v2__save');
    if (!btn) return;
    const saved = getWishlist().includes(btn.dataset.bizName);
    btn.classList.toggle('active', saved);
    const icon = btn.querySelector('i');
    if (icon) icon.className = saved ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
}

// --- EVENT LISTENERS ---

document.addEventListener('DOMContentLoaded', () => {
    applyPlayStorePromoUi();
    wireInstallTrackingClickCapture();
    wireShareButtons();

    rewriteDomPixImagesToSameOrigin();

    // 1. Dark Mode
    if (typeof initDarkMode === 'function') {
        initDarkMode();
    }

    // 2. Zoekbalk listener
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.addEventListener('input', applyFilters);

    if (isWishlistPage()) {
        bindClearWishlistButton();
    }

    if (isHomeHubPage()) {
        listMode = 'categories';
        const urlCat = readCategoryFromUrl();
        activeCategory = urlCat || HUB_DEFAULT_CATEGORY;
        // Proefontwerp (8b): filters staan direct onder het Vandaag-blok, dus niet wegscrollen bij laden of taalwissel
        if (urlCat && !document.body.classList.contains('home-v2')) hubCategoryScrollPending = true;
        generateHeroCategoryTiles();
        syncHeroCategoryTilesUI();
        syncHubFilterBar();
        syncLangSwitchLinks();
        initHubWebcam();
        const clearCatBtn = document.getElementById('clear-category-filter');
        if (clearCatBtn) {
            clearCatBtn.addEventListener('click', () => setActiveCategory(null, { updateUrl: true, scrollToList: true }));
        }
        const clearLocBtn = document.getElementById('clear-location-filter');
        if (clearLocBtn) {
            clearLocBtn.addEventListener('click', () => {
                activeLocations.clear();
                generateLocationButtons();
                applyFilters();
            });
        }
        window.addEventListener('popstate', () => {
            activeCategory = readCategoryFromUrl() || HUB_DEFAULT_CATEGORY;
            syncHeroCategoryTilesUI();
            syncHubFilterBar();
            syncLangSwitchLinks();
            applyFilters();
        });
    }

    // 2a. View mode toggle (Categories / A-Z)
    const btnCat = document.getElementById('view-mode-categories');
    const btnAz = document.getElementById('view-mode-az');
    if (btnCat && btnAz) {
        // Initialize UI from stored mode
        btnCat.setAttribute('aria-selected', listMode === 'categories' ? 'true' : 'false');
        btnAz.setAttribute('aria-selected', listMode === 'az' ? 'true' : 'false');

        btnCat.addEventListener('click', () => setListMode('categories'));
        btnAz.addEventListener('click', () => setListMode('az'));
    }

    // 3. Mobiel menu
    const menu = document.querySelector('#mobile-menu');
    const menuLinks = document.querySelector('#nav-list');
    if (menu && menuLinks) {
        menu.addEventListener('click', () => {
            menuLinks.classList.toggle('active');
            menu.classList.toggle('is-active');
        });
    }

    // 3a. Bottom nav: vaste volgorde Home → Bus → Favorites → Guide → More
    ensureBottomNavOrder();

    // 3b. Mobile "More" tab (bottom nav)
    initMoreTab();
    unregisterLegacyOneSignalWorker();

    // 3c. Business detail: smart crop + enlarge photo on tap
    initSmartCropForBizDetail();
    initBizDetailPhotoLightbox();
    initPhotoGalleryLightbox();
    initBizDetailShareButton();
    initBizDetailSaveButton();
    initPageHeaderShareButton();

    // 4. Wishlist teller bijwerken
    updateWishlistCount();

    // 5. De data-fetching starten (niet op install-landingspagina)
    if (!isInstallLandingPage()) {
        init();
        if (typeof initBusSchedule === 'function') void initBusSchedule(); // alleen op de buspagina (js/bus-page.js)
    } else if (document.getElementById('weather-temp')) {
        updateWeather();
    }

    initInstallPromo();

    // 6. EXTRA: Google Maps Button logica (optioneel, voor analytics of effect)
    const mapFab = document.querySelector('.map-fab');
    if (mapFab) {
        console.log("Map button is ready");
    }
});

function ensureBottomNavOrder() {
    const inner = document.querySelector('.bottom-nav .bottom-nav-inner');
    if (!inner) return;

    const lang = (document.documentElement.lang || 'en').toLowerCase();
    const isEl = lang === 'el' || lang.startsWith('el');
    const isNl = lang === 'nl' || lang.startsWith('nl');
    const path = (location.pathname || '').toLowerCase();
    const isInSubdir = path.includes('/business/') || path.includes('/n8n/');

    const homeHref = isInSubdir
        ? (isEl ? '../index-el.html' : '../index.html')
        : (isEl ? 'index-el.html' : 'index.html');

    const busHref = isInSubdir
        ? (isEl ? '../bus-el.html' : '../bus.html')
        : (isEl ? 'bus-el.html' : 'bus.html');

    const favHref = isInSubdir
        ? (isEl ? '../wishlist-el.html' : '../wishlist.html')
        : (isEl ? 'wishlist-el.html' : 'wishlist.html');

    const guideHref = isInSubdir
        ? (isEl ? '../info-el.html' : '../info.html')
        : (isEl ? 'info-el.html' : 'info.html');

    const busLabel = isEl ? 'Λεωφορείο' : (isNl ? 'Busschema' : 'Bus');

    const getByExactHref = (href) => Array.from(inner.querySelectorAll('a[href]'))
        .find(a => (a.getAttribute('href') || '').toLowerCase() === href.toLowerCase());

    const homeA = getByExactHref(homeHref) || inner.querySelector('a[aria-current="page"]') || inner.querySelector('a[href]');
    let busA =
        inner.querySelector('a[data-tab="bus"]') ||
        getByExactHref(busHref) ||
        inner.querySelector('a[href$="bus.html"], a[href$="bus-el.html"]');

    const favA = getByExactHref(favHref) || inner.querySelector('a[href$="wishlist.html"], a[href$="wishlist-el.html"]');
    const guideA =
        getByExactHref(guideHref) ||
        inner.querySelector('a[href$="info.html"], a[href$="info-el.html"]');
    const moreA = inner.querySelector('a[data-more]');

    if (!busA) {
        busA = document.createElement('a');
        busA.href = busHref;
        busA.setAttribute('data-tab', 'bus');
        busA.innerHTML = `<i class="fa-solid fa-bus"></i><span>${busLabel}</span>`;
    } else {
        // Ensure label stays consistent per language
        const span = busA.querySelector('span');
        if (span) span.textContent = busLabel;
    }

    // Force exact order (Guide must be included — old code targeted t-form and left Guide first in DOM)
    const ordered = [homeA, busA, favA, guideA, moreA].filter(Boolean);
    ordered.forEach(a => inner.appendChild(a));

    // Mark current tab for bus pages
    if (path.endsWith('/bus.html') || path.endsWith('/bus-el.html') || path.endsWith('bus.html') || path.endsWith('bus-el.html')) {
        busA.setAttribute('aria-current', 'page');
    }
}





























function busNowAthensParts(date = new Date()) {
    // Use Europe/Athens so "today" and time comparisons match local reality.
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Athens',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).formatToParts(date);
    const map = {};
    parts.forEach(p => { if (p.type !== 'literal') map[p.type] = p.value; });
    return {
        ymd: `${map.year}-${map.month}-${map.day}`,
        hm: `${map.hour}:${map.minute}`
    };
}

function busClampDayOffset(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return Math.max(0, Math.min(BUS_DAY_OFFSET_MAX, Math.floor(x)));
}

/** Athens kalenderdatum YYYY-MM-DD voor strip-offset — zelfde civil-logica als n8n (addDaysToGregorianYmd). */
function busScheduleTargetYmd(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    const today = busNowAthensParts();
    const [y, m, d] = today.ymd.split('-').map(Number);
    const x = new Date(Date.UTC(y, m - 1, d + off));
    const ys = x.getUTCFullYear();
    const ms = String(x.getUTCMonth() + 1).padStart(2, '0');
    const ds = String(x.getUTCDate()).padStart(2, '0');
    return `${ys}-${ms}-${ds}`;
}









function busParseHHMMToMinutes(hhmm) {
    if (!hhmm) return null;
    const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
}









const BUS_DIR_LABELS = {
    volos: { en: 'Volos', el: 'Βόλος' },
    milies: { en: 'Milies', el: 'Μηλιές' },
    argalasti: { en: 'Argalasti', el: 'Αργαλαστή' },
    afissos: { en: 'Afissos', el: 'Άφησσος' },
    vyzitsa: { en: 'Vyzitsa', el: 'Βυζίτσα' },
    pinakates: { en: 'Pinakates', el: 'Πινακάτες' },
    neochori: { en: 'Neochori', el: 'Νεοχώρι' },
    siki: { en: 'Siki', el: 'Σήκι' },
    promiri: { en: 'Promiri', el: 'Προμήρι' },
    katigiorgis: { en: 'Katigiorgis', el: 'Κατηγιώργης' },
    milina: { en: 'Milina', el: 'Μηλίνα' },
    platanias: { en: 'Platanias', el: 'Πλατανιάς' },
    trikeri: { en: 'Trikeri', el: 'Τρίκερι' },
};


/** Normaliseer voor vergelijk EN/EL namen met sheet (zonder accenten). */
function busFold(s) {
    return String(s || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}










function busNormSheetKey(k) {
    return String(k || '')
        .replace(/^\ufeff/, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
}

/** Sheet-kolom vinden ongeacht header-casing/spaties/BOM (zelfde logica als n8n). */
function busSheetField(row, aliases) {
    if (!row || typeof row !== 'object') return undefined;
    const wanted = new Set(aliases.map((a) => busNormSheetKey(a)));
    for (const key of Object.keys(row)) {
        if (wanted.has(busNormSheetKey(key))) return row[key];
    }
    return undefined;
}

/** Map één token uit Destinations_Served naar een `dir`-slug. */
function busSlugFromDestinationToken(token) {
    const raw = String(token || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    if (BUS_VALID_DIRS.includes(lower)) return lower;
    const f = busFold(raw);
    const typos = { vizitsa: 'vyzitsa', pinakes: 'pinakates' };
    if (typos[f] && BUS_VALID_DIRS.includes(typos[f])) return typos[f];
    for (const slug of BUS_VALID_DIRS) {
        if (busFold(slug) === f) return slug;
        const row = BUS_DIR_LABELS[slug];
        if (row && (busFold(row.en) === f || busFold(row.el) === f)) return slug;
    }
    return '';
}

function busNormalizeJsonQuotes(s) {
    return String(s || '')
        .replace(/\u201c|\u201d/g, '"')
        .replace(/\u2018|\u2019/g, "'");
}

function busParseDirsServedField(raw) {
    if (raw == null) return [];
    if (Array.isArray(raw)) {
        return [...new Set(raw.map(t => busSlugFromDestinationToken(String(t))).filter(Boolean))];
    }
    const s = String(raw).trim();
    if (!s) return [];
    if (s.startsWith('[')) {
        try {
            const arr = JSON.parse(busNormalizeJsonQuotes(s));
            if (Array.isArray(arr)) {
                return [...new Set(arr.map(t => busSlugFromDestinationToken(String(t))).filter(Boolean))];
            }
        } catch (e) { /* CSV-fallback */ }
    }
    return [...new Set(s.split(/[,;|]/).map(part => busSlugFromDestinationToken(part.trim())).filter(Boolean))];
}






























/** 1 = maandag .. 7 = zondag (zelfde als n8n matchesDays). */
function busWeekdayNumFromGregorianYmd(ymdStr) {
    const parts = String(ymdStr || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
    const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
    return dow === 0 ? 7 : dow;
}

function busMatchesDays(daysValue, weekdayNum) {
    const raw = String(daysValue || '').trim();
    if (!raw) return true;
    if (!weekdayNum) return true;
    const days = raw.toLowerCase();
    if (days === 'daily') return true;
    if (days === 'weekdays') return weekdayNum >= 1 && weekdayNum <= 5;
    if (days === 'weekend') return weekdayNum === 6 || weekdayNum === 7;
    if (days === 'saturday' || days === 'sat') return weekdayNum === 6;
    if (days === 'sunday' || days === 'sun') return weekdayNum === 7;
    if (days === '1-7') return true;
    if (days === '1-5') return weekdayNum <= 5;
    if (days === '1-6') return weekdayNum <= 6;
    if (days === '7') return weekdayNum === 7;
    if (/^[1-7]$/.test(days)) return Number(days) === weekdayNum;
    return true;
}

function busDepTimeRaw(row) {
    return busSheetField(row, ['time_kalanera', 'Time_KalaNera', 'departure', 'Departure', 'Time'])
        ?? row.Time_KalaNera ?? row.departure ?? row.Departure ?? row.Time ?? '';
}

function busRowMatchesDirLegacy(row, dir) {
    const d = String(
        busSheetField(row, ['dir', 'direction', 'route']) ?? row.dir ?? row.Direction ?? row.Route ?? '',
    ).toLowerCase().trim();
    if (d && BUS_VALID_DIRS.includes(d)) return d === dir;
    const dest = String(busSheetField(row, ['destination', 'Destination']) ?? row.destination ?? row.Destination ?? '').toLowerCase();
    const labels = BUS_DIR_LABELS[dir];
    if (!labels) return false;
    if (dest.includes(labels.en.toLowerCase())) return true;
    if (dest.includes(busFold(labels.el))) return true;
    const fe = busFold(labels.en);
    const fel = busFold(labels.el);
    const routeName = busFold(busSheetField(row, ['route_name', 'Route_Name']) ?? row.Route_Name ?? row.route_name ?? '');
    if (routeName && (routeName.includes(fe) || routeName.includes(fel))) return true;
    const destServed = busFold(busSheetField(row, ['destinations_served']) ?? row.Destinations_Served ?? row.destinations_served ?? '');
    if (destServed && (destServed.includes(fe) || destServed.includes(fel))) return true;
    return false;
}

function busRowMatchesDir(row, dir) {
    const slugCol = busSheetField(row, ['dirs_served', 'Dirs_Served']) ?? row.dirs_served ?? row.Dirs_Served;
    const nameCol = busSheetField(row, ['destinations_served', 'Destinations_Served']) ?? row.destinations_served ?? row.Destinations_Served;
    const slugStr = slugCol != null ? String(slugCol).trim() : '';
    const nameStr = nameCol != null ? String(nameCol).trim() : '';
    let slugs = slugStr ? busParseDirsServedField(slugCol) : [];
    if (!slugs.length && nameStr) slugs = busParseDirsServedField(nameCol);
    if (slugs.length > 0) return slugs.includes(dir);
    return busRowMatchesDirLegacy(row, dir);
}

function busParseHHMMToMinutes(hhmm) {
    const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
}

/**
 * Filter ruwe sheet-rijen client-side (zelfde logica als n8n Filter + Normalize + Sort).
 * @returns {{ meta: object, items: object[] }}
 */
function busFilterRawRowsToResponse(rawRows, dir, dayOffset, { generatedAt, source } = {}) {
    const tz = 'Europe/Athens';
    const requestedDir = BUS_VALID_DIRS.includes(String(dir || '').toLowerCase())
        ? String(dir).toLowerCase()
        : BUS_DEFAULT_DIR;
    const off = busClampDayOffset(dayOffset);
    const targetYmd = busScheduleTargetYmd(off);
    const clock = busNowAthensParts();
    const weekdayNum = busWeekdayNumFromGregorianYmd(targetYmd);
    const rows = Array.isArray(rawRows) ? rawRows : [];

    const filtered = rows
        .filter((raw) => {
            const daysVal = busSheetField(raw, ['days', 'Days']) ?? raw.Days ?? raw.days;
            if (!busMatchesDays(daysVal, weekdayNum)) return false;
            if (!busRowMatchesDir(raw, requestedDir)) return false;
            return true;
        })
        .sort((a, b) => {
            const am = busParseHHMMToMinutes(String(busDepTimeRaw(a)).trim());
            const bm = busParseHHMMToMinutes(String(busDepTimeRaw(b)).trim());
            if (am == null && bm == null) return 0;
            if (am == null) return 1;
            if (bm == null) return -1;
            return am - bm;
        });

    return {
        meta: {
            tz,
            now: { ymd: targetYmd, hm: clock.hm, todayNum: weekdayNum },
            query: {
                from: 'Kala Nera',
                dir: requestedDir,
                remaining: false,
                minutesEarly: 10,
                dayOffset: off,
            },
            generatedAt: generatedAt || new Date().toISOString(),
            source: source || 'static-json',
        },
        items: filtered,
    };
}

/** In-memory cache van het volledige bus-JSON-bestand (één fetch per pagina-load). */
let busScheduleRawBundleCache = null;

function busClearScheduleLocalCache() {
    try { localStorage.removeItem(BUS_STORAGE_KEY); } catch { /* ignore */ }
    busScheduleRawBundleCache = null;
}

function busSyncJsonGeneratedAt(generatedAt) {
    const epoch = generatedAt ? String(generatedAt) : '';
    if (!epoch) return;
    try {
        const prev = localStorage.getItem(BUS_JSON_GENERATED_AT_KEY);
        if (prev && prev !== epoch) busClearScheduleLocalCache();
        localStorage.setItem(BUS_JSON_GENERATED_AT_KEY, epoch);
    } catch { /* ignore */ }
}

async function parseBusScheduleHttpResponse(response, sourceLabel) {
    if (!response.ok) {
        const bodySnippet = await response.text().catch(() => '');
        console.warn(
            `Bus ${sourceLabel} niet OK:`,
            response.status,
            bodySnippet.slice(0, 400)
        );
        return null;
    }
    const bodyText = await response.text();
    const trimmed = bodyText.trim();
    if (!trimmed) {
        console.warn(`Bus ${sourceLabel}: lege body (HTTP ${response.status})`);
        return null;
    }
    let payload;
    try {
        payload = JSON.parse(trimmed);
    } catch (parseErr) {
        console.warn(`Bus ${sourceLabel}: geen geldige JSON`, parseErr, '| snippet:', trimmed.slice(0, 400));
        return null;
    }
    const rows = normalizeBusScheduleRawRows(payload);
    if (!rows || !rows.length) {
        console.warn(`Bus ${sourceLabel}: geen rijen in JSON`);
        return null;
    }
    const meta = parseBusScheduleEnvelopeMeta(payload);
    return {
        rows,
        generatedAt: meta.generatedAt,
        source: meta.source || 'json',
        scheduleId: meta.scheduleId,
        scheduleLabel: meta.scheduleLabel,
        validFrom: meta.validFrom,
        validUntil: meta.validUntil,
    };
}






async function loadBusScheduleRawBundle() {
    if (busScheduleRawBundleCache && busScheduleRawBundleCache.rows?.length) {
        return busScheduleRawBundleCache;
    }
    const mode = getBusDataSourceMode();
    const order = busDataSourceTryOrder(mode);
    let lastError = null;

    for (const kind of order) {
        if (kind === 'json') {
            const urls = busJsonFetchUrls();
            for (const url of urls) {
                try {
                    const res = await fetch(url, { cache: 'no-cache' });
                    const bundle = await parseBusScheduleHttpResponse(res, `JSON ${url}`);
                    if (bundle) {
                        busSyncJsonGeneratedAt(bundle.generatedAt);
                        busScheduleRawBundleCache = bundle;
                        const seasonHint = bundle.scheduleId ? ` [${bundle.scheduleId}]` : '';
                        console.info('[Kalanera] Bus-rijen geladen via statische JSON:', url, `(${bundle.rows.length} rijen)${seasonHint}`);
                        return bundle;
                    }
                } catch (e) {
                    lastError = e;
                    console.warn('[Kalanera] Statische bus-JSON fetch mislukt:', url, e?.message || e);
                }
            }
            continue;
        }
        if (kind === 'webhook') {
            break;
        }
    }

    if (lastError) throw lastError;
    return null;
}














/** Smart crop (trial): saliency-based object-position for cover crops */
const SMART_CROP_ENABLED = true;
/** Console logs crop result on these pages/cards (trial). */
const SMART_CROP_DEBUG_SLUGS = new Set(['pasta-la-vista', 'sikia-taverna']);
const SMART_CROP_SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/smartcrop@2.0.5/smartcrop.min.js';
const SMART_CROP_IMG_SELECTOR =
    '.biz-detail-card__image, .biz-card-mini--magazine .magazine-link img, .biz-card-mini.is-media .mini-preview img, .v2-biz__photo img';
let smartCropLoadPromise = null;
const SMART_CROP_MAX_CONCURRENT = 4;
let smartCropActive = 0;
const smartCropWaitQueue = [];

function shouldSkipSmartCrop(img) {
    const src = (img.currentSrc || img.getAttribute('src') || '').toLowerCase();
    return !src || src.includes('nophoto') || src.includes('placeholder');
}

function isSmartCropDebugTarget(img) {
    if (!SMART_CROP_DEBUG_SLUGS.size) return false;
    const card = img.closest('.biz-card-mini[id]');
    if (card && SMART_CROP_DEBUG_SLUGS.has(card.id)) return true;
    const path = (location.pathname || '').toLowerCase();
    for (const slug of SMART_CROP_DEBUG_SLUGS) {
        if (path.includes(`/business/${slug}`)) return true;
    }
    return false;
}

function loadSmartCropLibrary() {
    if (typeof smartcrop !== 'undefined') return Promise.resolve();
    if (smartCropLoadPromise) return smartCropLoadPromise;
    smartCropLoadPromise = new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-smartcrop]');
        if (existing) {
            if (typeof smartcrop !== 'undefined') {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('smartcrop load failed')), { once: true });
            return;
        }
        const script = document.createElement('script');
        script.src = SMART_CROP_SCRIPT_URL;
        script.async = true;
        script.dataset.smartcrop = '1';
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('smartcrop load failed'));
        document.head.appendChild(script);
    });
    return smartCropLoadPromise;
}

function isMagazinePreviewImage(img) {
    return !!img.closest('.magazine-preview');
}

/** Match CSS heights when layout is not ready yet (e.g. right after innerHTML). */
function getMagazinePreviewCssHeight() {
    if (typeof window === 'undefined' || !window.matchMedia) return 168;
    if (window.matchMedia('(min-width:992px)').matches) return 210;
    if (window.matchMedia('(min-width:768px)').matches) return 190;
    if (window.matchMedia('(max-width:767px)').matches) return 118;
    return 168;
}

function getSmartCropFrameSize(img) {
    const magazine = img.closest('.magazine-preview');
    if (magazine) {
        const rect = magazine.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width || img.clientWidth || 360));
        let h = Math.round(rect.height);
        if (h < 40) h = getMagazinePreviewCssHeight();
        return { width: w, height: Math.max(1, h) };
    }
    const frame =
        img.closest('.mini-preview') ||
        img.closest('.biz-detail-card__image-btn') ||
        img.parentElement;
    const rect = frame && frame.getBoundingClientRect ? frame.getBoundingClientRect() : null;
    const w = Math.max(1, Math.round((rect && rect.width) || img.clientWidth || 320));
    const h = Math.max(1, Math.round((rect && rect.height) || img.clientHeight || 200));
    return { width: w, height: h };
}

/** Portrait photos: if saliency sits too high (foliage/sky), boost lower band (tables, people, sea). */
function isPortraitImage(nw, nh) {
    return nh > nw * 1.05;
}

function getSmartCropFrameAspect(frame) {
    return frame.width / Math.max(1, frame.height);
}

function buildPortraitLowerBoosts(nw, nh, frame) {
    const aspect = getSmartCropFrameAspect(frame);
    if (aspect >= 2) {
        return [
            { x: 0, y: Math.floor(nh * 0.45), width: nw, height: Math.ceil(nh * 0.55), weight: 2 },
            { x: 0, y: Math.floor(nh * 0.58), width: nw, height: Math.ceil(nh * 0.42), weight: 2.8 },
        ];
    }
    return [
        { x: 0, y: Math.floor(nh * 0.4), width: nw, height: Math.ceil(nh * 0.6), weight: 1.5 },
        { x: 0, y: Math.floor(nh * 0.55), width: nw, height: Math.ceil(nh * 0.45), weight: 2 },
    ];
}

function getPortraitBoostThresholdY(frame, img) {
    const aspect = getSmartCropFrameAspect(frame);
    if (isMagazinePreviewImage(img) && aspect >= 2) return 58;
    return SMART_CROP_PORTRAIT_LOW_FOCUS_Y;
}

/** Wide magazine strips need a lower focal point than business detail (same photo). */
function refineMagazinePortraitFocus(img, frame, px, py, nw, nh) {
    if (!isMagazinePreviewImage(img) || !isPortraitImage(nw, nh)) {
        return { px, py };
    }
    const aspect = getSmartCropFrameAspect(frame);
    if (aspect < 1.85) return { px, py };
    const minPy = aspect >= 2.6 ? 56 : aspect >= 2 ? 52 : py;
    return { px, py: Math.max(py, minPy) };
}

function cropCenterPercent(crop, nw, nh) {
    return {
        px: Math.min(100, Math.max(0, ((crop.x + crop.width / 2) / nw) * 100)),
        py: Math.min(100, Math.max(0, ((crop.y + crop.height / 2) / nh) * 100)),
    };
}

/** When SmartCrop picks the upper half on portrait shots, re-run with a lower boost (Sikia-style). */
const SMART_CROP_PORTRAIT_LOW_FOCUS_Y = 42;

function runSmartCropAnalysis(analysisImg, frame, domImg) {
    const nw = analysisImg.naturalWidth;
    const nh = analysisImg.naturalHeight;
    const baseOpts = { width: frame.width, height: frame.height };
    const boostThreshold = getPortraitBoostThresholdY(frame, domImg);
    return smartcrop.crop(analysisImg, baseOpts).then((result) => {
        let crop = result && result.topCrop;
        if (!crop || !crop.width || !crop.height) return { crop: null, boosted: false };

        if (isPortraitImage(nw, nh)) {
            const { py } = cropCenterPercent(crop, nw, nh);
            if (py < boostThreshold) {
                return smartcrop
                    .crop(analysisImg, { ...baseOpts, boost: buildPortraitLowerBoosts(nw, nh, frame) })
                    .then((boosted) => {
                        const boostedCrop = boosted && boosted.topCrop;
                        if (boostedCrop && boostedCrop.width && boostedCrop.height) {
                            return { crop: boostedCrop, boosted: true };
                        }
                        return { crop, boosted: false };
                    });
            }
        }
        return { crop, boosted: false };
    });
}

function waitForImageReady(img) {
    if (img.complete) {
        return img.naturalWidth > 0
            ? Promise.resolve()
            : Promise.reject(new Error('image load failed'));
    }
    return new Promise((resolve, reject) => {
        const done = () => {
            img.removeEventListener('load', done);
            img.removeEventListener('error', fail);
            if (img.naturalWidth > 0) resolve();
            else reject(new Error('image has no dimensions'));
        };
        const fail = () => {
            img.removeEventListener('load', done);
            img.removeEventListener('error', fail);
            reject(new Error('image load failed'));
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', fail, { once: true });
    });
}

/** Cross-origin pix URLs break canvas (localhost → kalanera.gr). Prefer same-origin relative /pix/ path. */
function normalizeImageSrcForSmartCrop(src) {
    try {
        const url = new URL(src, location.href);
        const pixIdx = url.pathname.indexOf('/pix/');
        if (pixIdx === -1) return src;
        const pixPath = url.pathname.slice(pixIdx);
        if (url.origin === location.origin) return src;
        if (location.pathname.includes('/business/')) return `..${pixPath}`;
        return `.${pixPath}`;
    } catch (e) {
        return src;
    }
}

function isCrossOriginImageSrc(src) {
    try {
        return new URL(src, location.href).origin !== location.origin;
    } catch (e) {
        return false;
    }
}

const smartCropAnalysisCache = new Map();

/** Image safe for canvas (same-origin or CORS). Never rewrite visible <img src>. */
function loadImageForSmartCropAnalysis(domImg) {
    const rawSrc = domImg.currentSrc || domImg.getAttribute('src') || '';
    const src = normalizeImageSrcForSmartCrop(rawSrc);

    // Reuse the on-screen element only when its URL is already the analysis URL.
    if (src === rawSrc && !isCrossOriginImageSrc(rawSrc)) {
        return waitForImageReady(domImg).then(() => domImg);
    }

    if (smartCropAnalysisCache.has(src)) return smartCropAnalysisCache.get(src);

    const promise = new Promise((resolve, reject) => {
        const probe = new Image();
        const needsCors = isCrossOriginImageSrc(src);
        if (needsCors) probe.crossOrigin = 'anonymous';
        probe.onload = () => resolve(probe);
        probe.onerror = () => {
            smartCropAnalysisCache.delete(src);
            reject(
                new Error(
                    needsCors
                        ? 'smartcrop CORS: image blocked (need Access-Control-Allow-Origin on /pix/)'
                        : 'smartcrop: image load failed'
                )
            );
        };
        probe.src = src;
    });
    smartCropAnalysisCache.set(src, promise);
    return promise;
}

function applySmartCropObjectPosition(img) {
    if (!SMART_CROP_ENABLED || !img || img.dataset.smartcropApplied === '1') return Promise.resolve();
    if (shouldSkipSmartCrop(img)) return Promise.resolve();

    // Bedrijfspagina met zwaartepunt al in de HTML (--focus-m/t/d, CSS kiest per breedte)? Niets te doen.
    if (!window.__KALANERA_FOCUS_OFF && img.style.getPropertyValue('--focus-m')) {
        img.dataset.smartcropApplied = '1';
        img.classList.add('is-smartcrop-ready');
        return Promise.resolve();
    }
    // Vooraf vastgelegd zwaartepunt (data/photo-focus.json)? Dan geen smartcrop nodig.
    const focusKind = img.closest('.magazine-preview, .v2-biz__photo') ? 'magazine' // v2-kaartje (3.2.0+) gebruikt hetzelfde focuspunt
        : img.classList.contains('biz-detail-card__image') ? 'detail' : '';
    return loadPhotoFocus().then(() => {
        const pos = focusKind ? precomputedPhotoFocus(img.getAttribute('src'), focusKind) : null;
        if (pos) {
            img.style.objectPosition = pos;
            img.dataset.smartcropApplied = '1';
            img.classList.add('is-smartcrop-ready');
            return;
        }
        return runtimeSmartCropObjectPosition(img);
    });
}

/** Smartcrop in de browser — alleen nog voor foto's die niet in photo-focus.json staan. */
function runtimeSmartCropObjectPosition(img) {
    return loadSmartCropLibrary()
        .then(() => loadImageForSmartCropAnalysis(img))
        .then((analysisImg) => {
            if (typeof smartcrop === 'undefined' || !smartcrop.crop) {
                throw new Error('smartcrop unavailable');
            }
            const nw = analysisImg.naturalWidth;
            const nh = analysisImg.naturalHeight;
            if (nw < 8 || nh < 8) return;

            const frame = getSmartCropFrameSize(img);
            return runSmartCropAnalysis(analysisImg, frame, img).then(({ crop, boosted }) => {
                if (!crop || !crop.width || !crop.height) return;
                let { px, py } = cropCenterPercent(crop, nw, nh);
                ({ px, py } = refineMagazinePortraitFocus(img, frame, px, py, nw, nh));
                const pos = `${px.toFixed(1)}% ${py.toFixed(1)}%`;
                img.style.objectPosition = pos;
                img.dataset.smartcropApplied = '1';
                img.classList.add('is-smartcrop-ready');
                if (isSmartCropDebugTarget(img)) {
                    console.info('[smartcrop]', {
                        src: img.currentSrc || img.getAttribute('src'),
                        frame,
                        natural: { w: nw, h: nh },
                        crop,
                        objectPosition: pos,
                        portraitBoost: boosted,
                        frameAspect: Number(getSmartCropFrameAspect(frame).toFixed(2)),
                        fallback: 'center 28%',
                    });
                }
            });
        })
        .catch((err) => {
            if (isSmartCropDebugTarget(img)) console.warn('[smartcrop] failed', img.src, err);
        });
}

function drainSmartCropQueue() {
    while (smartCropActive < SMART_CROP_MAX_CONCURRENT && smartCropWaitQueue.length) {
        const img = smartCropWaitQueue.shift();
        smartCropActive++;
        applySmartCropObjectPosition(img).finally(() => {
            smartCropActive--;
            drainSmartCropQueue();
        });
    }
}

function queueSmartCropForImage(img) {
    if (!SMART_CROP_ENABLED || !img || img.dataset.smartcropApplied === '1' || shouldSkipSmartCrop(img)) {
        return;
    }
    // Lazy foto nog niet geladen: pas in de rij zetten na laden (anders haalt de analyse het 1600px-origineel op
    // en blokkeert een wachtende foto de rij).
    if (!img.complete) {
        if (!img.dataset.smartcropPending) {
            img.dataset.smartcropPending = '1';
            img.addEventListener('load', () => queueSmartCropForImage(img), { once: true });
        }
        return;
    }
    smartCropWaitQueue.push(img);
    drainSmartCropQueue();
}

function scheduleSmartCropForListing(container) {
    if (!SMART_CROP_ENABLED || !container) return;
    const run = () => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const imgs = container.querySelectorAll(SMART_CROP_IMG_SELECTOR);
                imgs.forEach((img) => {
                    ensurePhotoFallback(img);
                    queueSmartCropForImage(img);
                });
            });
        });
    };
    if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(run, { timeout: 2500 });
    } else {
        setTimeout(run, 120);
    }
}

function bizDetailPhotoFallbackSrc() {
    return '/pix/nophoto.jpg';
}

function ensurePhotoFallback(img) {
    if (!img || img.dataset.photoFallbackReady) return;
    img.dataset.photoFallbackReady = '1';
    img.addEventListener(
        'error',
        () => {
            const fallback = bizDetailPhotoFallbackSrc();
            if ((img.currentSrc || img.src || '').includes('nophoto')) return;
            // Met srcset of <picture> negeert de browser een nieuwe src: eerst die bronnen weghalen
            if (img.parentElement && img.parentElement.tagName === 'PICTURE') img.parentElement.querySelectorAll('source').forEach((s) => s.remove());
            img.removeAttribute('srcset');
            img.src = fallback;
        },
        { once: true }
    );
}

function ensureBizDetailPhotoFallback(img) {
    ensurePhotoFallback(img);
}

function initSmartCropForBizDetail() {
    if (!document.body.classList.contains('biz-detail-page')) return;
    document.querySelectorAll('.biz-detail-card__image').forEach((img) => {
        ensureBizDetailPhotoFallback(img);
        if (SMART_CROP_ENABLED) queueSmartCropForImage(img);
    });
}

/** Business detail: tap photo → full-size original in native <dialog> lightbox */
function initBizDetailPhotoLightbox() {
    if (!document.body.classList.contains('biz-detail-page')) return;

    const trigger =
        document.querySelector('.biz-detail-card__image-btn') ||
        document.querySelector('.biz-detail-card__image');
    if (!trigger || trigger.dataset.lightboxReady) return;
    trigger.dataset.lightboxReady = '1';

    const thumb = trigger.matches('img') ? trigger : trigger.querySelector('img');
    if (!thumb) return;

    const lang = (document.documentElement.lang || 'en').toLowerCase();
    const isEl = lang === 'el' || lang.startsWith('el');
    const labelOpen = isEl ? 'Προβολή πλήρους φωτογραφίας' : 'View full photo';
    const labelClose = isEl ? 'Κλείσιμο' : 'Close';

    let dialog = document.getElementById('biz-detail-photo-lightbox');
    if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'biz-detail-photo-lightbox';
        dialog.className = 'biz-detail-photo-lightbox';
        dialog.innerHTML = `
            <button type="button" class="biz-detail-photo-lightbox__close" aria-label="${labelClose}">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
            <figure class="biz-detail-photo-lightbox__figure">
                <img class="biz-detail-photo-lightbox__img" alt="">
            </figure>`;
        document.body.appendChild(dialog);
        dialog.querySelector('.biz-detail-photo-lightbox__close').addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) dialog.close();
        });
    }

    const fullImg = dialog.querySelector('.biz-detail-photo-lightbox__img');
    const closeBtn = dialog.querySelector('.biz-detail-photo-lightbox__close');
    closeBtn.setAttribute('aria-label', labelClose);

    const open = () => {
        // Origineel (src), niet de kleinere srcset-maat die het vak gebruikt: in het venster moet de foto scherp zijn
        const src = thumb.getAttribute('src') || thumb.currentSrc || '';
        if (!src) return;
        fullImg.src = src;
        fullImg.alt = thumb.alt || '';
        if (typeof dialog.showModal === 'function') dialog.showModal();
    };

    if (trigger.matches('button')) {
        trigger.setAttribute('aria-label', labelOpen);
    } else {
        trigger.setAttribute('role', 'button');
        trigger.setAttribute('tabindex', '0');
        trigger.setAttribute('aria-label', labelOpen);
    }

    trigger.addEventListener('click', open);
    trigger.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
        }
    });
}

/**
 * Soft nudge only: block right-click / drag-save on gallery images.
 * Does not prevent screenshots, DevTools, or direct URL access.
 */
function bindPhotoGallerySaveNudge(root) {
    if (!root || root.dataset.saveNudgeBound) return;
    root.dataset.saveNudgeBound = '1';
    const blockIfImage = (e) => {
        const t = e.target;
        if (t && t.tagName === 'IMG') e.preventDefault();
    };
    root.addEventListener('contextmenu', blockIfImage);
    root.addEventListener('dragstart', blockIfImage);
    root.querySelectorAll('img').forEach((img) => {
        img.setAttribute('draggable', 'false');
    });
}

/**
 * Multi-image lightbox for gallery.html / gallery-el.html.
 * Prev/next, keyboard arrows, and horizontal swipe.
 */
function initPhotoGalleryLightbox() {
    const grid = document.getElementById('photo-gallery-grid');
    if (!grid || grid.dataset.lightboxReady) return;
    const items = Array.from(grid.querySelectorAll('.photo-gallery-item'));
    if (!items.length) return;
    grid.dataset.lightboxReady = '1';

    bindPhotoGallerySaveNudge(grid);
    initPhotoGalleryReveal(items);

    const lang = (document.documentElement.lang || 'en').toLowerCase();
    const isEl = lang === 'el' || lang.startsWith('el');
    const labelClose = isEl ? 'Κλείσιμο' : 'Close';
    const labelPrev = isEl ? 'Προηγούμενη φωτογραφία' : 'Previous photo';
    const labelNext = isEl ? 'Επόμενη φωτογραφία' : 'Next photo';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const dialog = document.createElement('dialog');
    dialog.id = 'photo-gallery-lightbox';
    dialog.className = 'biz-detail-photo-lightbox photo-gallery-lightbox';
    dialog.innerHTML = `
        <button type="button" class="biz-detail-photo-lightbox__close" aria-label="${labelClose}">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
        <button type="button" class="photo-gallery-lightbox__nav photo-gallery-lightbox__nav--prev" aria-label="${labelPrev}">
            <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
        </button>
        <button type="button" class="photo-gallery-lightbox__nav photo-gallery-lightbox__nav--next" aria-label="${labelNext}">
            <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </button>
        <figure class="biz-detail-photo-lightbox__figure">
            <img class="biz-detail-photo-lightbox__img" alt="">
        </figure>
        <div class="photo-gallery-lightbox__footer">
            <p class="photo-gallery-lightbox__counter" aria-live="polite"></p>
            <div class="photo-gallery-lightbox__strip" role="tablist" aria-label="${isEl ? 'Miniaturen' : 'Thumbnails'}"></div>
        </div>`;
    document.body.appendChild(dialog);

    const fullImg = dialog.querySelector('.biz-detail-photo-lightbox__img');
    const counterEl = dialog.querySelector('.photo-gallery-lightbox__counter');
    const stripEl = dialog.querySelector('.photo-gallery-lightbox__strip');
    const closeBtn = dialog.querySelector('.biz-detail-photo-lightbox__close');
    const prevBtn = dialog.querySelector('.photo-gallery-lightbox__nav--prev');
    const nextBtn = dialog.querySelector('.photo-gallery-lightbox__nav--next');

    const stripBtns = items.map((item, i) => {
        const thumb = item.querySelector('img');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'photo-gallery-lightbox__strip-btn';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-label', isEl ? `Φωτογραφία ${i + 1}` : `Photo ${i + 1}`);
        btn.dataset.stripIndex = String(i);
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.draggable = false;
        img.src = thumb ? (thumb.getAttribute('src') || '') : '';
        btn.appendChild(img);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            showAt(i, true);
        });
        stripEl.appendChild(btn);
        return btn;
    });

    fullImg.draggable = false;
    bindPhotoGallerySaveNudge(dialog);

    let index = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let switchTimer = 0;

    const syncStrip = () => {
        stripBtns.forEach((btn, i) => {
            const active = i === index;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active) {
                try {
                    btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
                } catch (e) { /* ignore */ }
            }
        });
    };

    const applyImage = (thumb) => {
        const fullSrc =
            thumb.getAttribute('data-full-src') ||
            thumb.currentSrc ||
            thumb.getAttribute('src') ||
            '';
        fullImg.src = fullSrc;
        fullImg.alt = thumb.alt || '';
        counterEl.textContent = `${index + 1} / ${items.length}`;
        syncStrip();
    };

    const preloadFullAt = (i) => {
        const total = items.length;
        if (!total) return;
        const safe = ((i % total) + total) % total;
        const thumb = items[safe].querySelector('img');
        const src = thumb && thumb.getAttribute('data-full-src');
        if (!src) return;
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = src;
    };

    const showAt = (nextIndex, animate) => {
        const total = items.length;
        index = ((nextIndex % total) + total) % total;
        const btn = items[index];
        const thumb = btn.querySelector('img');
        if (!thumb) return;

        if (!animate || reduceMotion) {
            fullImg.classList.remove('is-switching');
            applyImage(thumb);
            preloadFullAt(index + 1);
            preloadFullAt(index - 1);
            return;
        }

        fullImg.classList.add('is-switching');
        window.clearTimeout(switchTimer);
        switchTimer = window.setTimeout(() => {
            applyImage(thumb);
            preloadFullAt(index + 1);
            preloadFullAt(index - 1);
            requestAnimationFrame(() => {
                fullImg.classList.remove('is-switching');
            });
        }, 120);
    };

    const openAt = (i) => {
        showAt(i, false);
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
        requestAnimationFrame(syncStrip);
    };

    const close = () => {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
    };

    const goPrev = () => showAt(index - 1, true);
    const goNext = () => showAt(index + 1, true);

    closeBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', (e) => { e.stopPropagation(); goPrev(); });
    nextBtn.addEventListener('click', (e) => { e.stopPropagation(); goNext(); });
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) close();
    });

    dialog.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
    });

    dialog.addEventListener('touchstart', (e) => {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        touchStartX = e.changedTouches[0].clientX;
        touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });

    dialog.addEventListener('touchend', (e) => {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
        if (dx > 0) goPrev();
        else goNext();
    }, { passive: true });

    items.forEach((btn, i) => {
        btn.addEventListener('click', () => openAt(i));
    });
}

/** Soft staggered reveal for gallery thumbs (respects reduced motion). */
function initPhotoGalleryReveal(items) {
    if (!items || !items.length) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
        items.forEach((el) => el.classList.add('is-visible'));
        return;
    }
    const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const el = entry.target;
            const delay = Math.min(Number(el.dataset.galleryIndex || 0) % 6, 5) * 40;
            window.setTimeout(() => el.classList.add('is-visible'), delay);
            io.unobserve(el);
        });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    items.forEach((el) => io.observe(el));
}

/**
 * Announce new items in the More sheet (mobile tip + New labels).
 *
 * Control (edit only this object, then bump asset-version):
 * - `id`     — change this to re-show the tip for everyone who already dismissed it
 * - `keys`   — which More rows get a New label (`bus`, `beaches`, `walking`, `gallery`)
 * - `until`  — optional last day (DD-MM-YYYY / YYYY-MM-DD, Athens). After that: no tip.
 *
 * The tip stays until the visitor taps a New-marked item (not merely opening More).
 * Local retest: localStorage.removeItem('kn_more_whats_new_seen')
 */
const MORE_WHATS_NEW = {
    id: '2026-09-bus-v1',
    keys: ['bus'],
    until: '30-09-2026',
};
const MORE_WHATS_NEW_STORAGE_KEY = 'kn_more_whats_new_seen';
const MORE_WHATS_NEW_LINK_KEYS = {
    beachatlas: 'beaches',
    walking_pelion: 'walking',
    gallery: 'gallery',
    bus: 'bus',
};

function trackExternalGuideClick(linkId, source) {
    if (typeof gtag === 'function') {
        try {
            gtag('event', 'click_external_guide', {
                link_id: linkId,
                source: source || 'unknown',
            });
        } catch (e) { /* ignore */ }
    }
    acknowledgeMoreWhatsNewForLink(linkId);
}

function getMoreWhatsNewSeenId() {
    try {
        return localStorage.getItem(MORE_WHATS_NEW_STORAGE_KEY) || '';
    } catch (e) {
        return '';
    }
}

function isMoreWhatsNewCampaignActive() {
    const cfg = MORE_WHATS_NEW;
    if (!cfg || !cfg.id) return false;
    const until = parseSheetDate(cfg.until);
    if (until && until < todayYmdAthens()) return false;
    return true;
}

function isMoreWhatsNewUnread() {
    if (!isMoreWhatsNewCampaignActive()) return false;
    return getMoreWhatsNewSeenId() !== MORE_WHATS_NEW.id;
}

function markMoreWhatsNewSeen() {
    const id = MORE_WHATS_NEW && MORE_WHATS_NEW.id;
    if (!id) return;
    try {
        localStorage.setItem(MORE_WHATS_NEW_STORAGE_KEY, id);
    } catch (e) { /* ignore */ }
}

function acknowledgeMoreWhatsNewForLink(linkId) {
    const key = MORE_WHATS_NEW_LINK_KEYS[linkId];
    if (!key || !isMoreWhatsNewKey(key) || !isMoreWhatsNewUnread()) return;
    markMoreWhatsNewSeen();
    updateMoreWhatsNewBadge();
}

function isMoreWhatsNewKey(key) {
    const keys = MORE_WHATS_NEW && Array.isArray(MORE_WHATS_NEW.keys) ? MORE_WHATS_NEW.keys : [];
    return keys.indexOf(key) !== -1;
}

function moreNewLabelHtml(isEl, show) {
    if (!show) return '';
    const label = isEl ? 'Νέο' : 'New';
    return `<span class="more-link-new">${label}</span>`;
}

function updateMoreWhatsNewBadge() {
    const moreBtn = document.querySelector('.bottom-nav a[data-more]');
    if (!moreBtn) return;

    const unread = isMoreWhatsNewUnread();
    moreBtn.classList.toggle('has-whats-new', unread);

    const isEl = (document.documentElement.lang || 'en') === 'el';
    if (unread) {
        moreBtn.setAttribute('aria-label', isEl ? 'Περισσότερα, νέες επιλογές' : 'More, new items');
    } else if (moreBtn.getAttribute('aria-label')) {
        moreBtn.removeAttribute('aria-label');
    }
}

function initMoreTab() {
    const moreBtn = document.querySelector('.bottom-nav a[data-more]');
    if (!moreBtn) return;

    updateMoreWhatsNewBadge();

    moreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        void openMoreSheet();
    });
}

async function openMoreSheet() {
    // Only relevant on mobile where bottom nav is shown
    if (window.innerWidth >= 992) return;

    let backdrop = document.getElementById('more-sheet-backdrop');
    let sheet = document.getElementById('more-sheet');

    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'more-sheet-backdrop';
        backdrop.className = 'more-sheet-backdrop';
        backdrop.hidden = true;
        document.body.appendChild(backdrop);
    }

    if (!sheet) {
        sheet = document.createElement('section');
        sheet.id = 'more-sheet';
        sheet.className = 'more-sheet';
        sheet.hidden = true;
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');

        const isEl = (document.documentElement.lang || 'en') === 'el';
        const title = isEl ? 'Περισσότερα' : 'More';

        sheet.innerHTML = `
            <div class="more-sheet-handle" aria-hidden="true"></div>
            <header class="more-sheet-header">
                <div class="more-sheet-title"><i class="fa-solid fa-ellipsis"></i> ${title}</div>
                <button type="button" class="more-sheet-close" id="more-sheet-close" aria-label="Close">✕</button>
            </header>
            <div class="more-sheet-content" id="more-sheet-content"></div>
        `;
        document.body.appendChild(sheet);
    }

    if (!isAppStandalone()) {
        await refreshInstallSituation();
    }

    // Keep tip until visitor taps a New-marked item (see acknowledgeMoreWhatsNewForLink).
    renderMoreSheetContent({ showWhatsNewLabels: isMoreWhatsNewUnread() });
    updateMoreWhatsNewBadge();

    backdrop.hidden = false;
    sheet.hidden = false;
    document.body.classList.add('sheet-open');

    const close = () => closeMoreSheet();
    backdrop.onclick = close;
    const closeBtn = document.getElementById('more-sheet-close');
    if (closeBtn) closeBtn.onclick = close;

    // ESC to close
    const onKey = (e) => {
        if (e.key === 'Escape') closeMoreSheet();
    };
    document.addEventListener('keydown', onKey, { once: true });
}

function closeMoreSheet() {
    const backdrop = document.getElementById('more-sheet-backdrop');
    const sheet = document.getElementById('more-sheet');
    if (backdrop) backdrop.hidden = true;
    if (sheet) sheet.hidden = true;
    document.body.classList.remove('sheet-open');
}

function renderMoreSheetContent(options) {
    const container = document.getElementById('more-sheet-content');
    if (!container) return;

    const showWhatsNewLabels = !!(options && options.showWhatsNewLabels);
    const isEl = (document.documentElement.lang || 'en') === 'el';
    const brandName = isEl ? 'ΚάντεΚλικ' : 'KanteKlik';
    const labels = {
        install: isEl ? 'Εγκατάσταση εφαρμογής' : 'Install App',
        about: isEl ? 'Σχετικά με εμάς' : 'About us',
        follow: isEl ? 'Ακολουθήστε μας' : 'Follow us',
        contact: isEl ? 'Επικοινωνία' : 'Contact',
        privacy: isEl ? 'Πολιτική απορρήτου' : 'Privacy policy',
        developer: isEl ? 'Με την υποστήριξη' : 'Powered by',
        travelTitle: isEl ? 'Οδηγός Πηλίου' : 'Pelion guide',
        travelHub: isEl ? 'Οδηγός Πηλίου' : 'Pelion guide',
        travelFlights: isEl ? 'Πτήσεις (αεροδρόμιο Βόλου - VOL)' : 'Flights (Volos airport - VOL)',
        travelEvents: isEl ? 'Τοπικές εκδηλώσεις' : 'Regional events',
        travelWalking: isEl ? 'Περπατήματα (αγγλικός οδηγός)' : 'Walking routes (English guide)',
        travelBeaches: isEl ? 'Παραλίες (BeachAtlas)' : 'Beaches (BeachAtlas)',
        travelExternal: isEl ? 'Εξωτερικός ιστότοπος' : 'External site',
        travelGallery: isEl ? 'Φωτογραφίες' : 'Photo gallery',
        travelGallerySub: isEl ? 'Καλά Νερά & περιοχή' : 'Kala Nera & area',
        travelNumbers: isEl ? 'Χρήσιμα τηλέφωνα' : 'Useful numbers',
        travelNumbersSub: isEl ? 'Τοπικοί & έκτακτοι' : 'Local & emergency',
        travelBus: isEl ? 'Λεωφορείο (Καλά Νερά)' : 'Bus (Kala Nera)',
        travelBusSub: isEl ? 'Δρομολόγια & κατευθύνσεις' : 'Timetables & directions',
        addBusiness: isEl ? 'Προσθέστε την επιχείρησή σας' : 'Add your Business',
        addBusinessSub: isEl ? 'Δωρεάν' : 'Free',
        discoverTitle: isEl ? 'Ανακαλύψτε' : 'Discover',
        practicalTitle: isEl ? 'Πρακτικά' : 'Practical',
        ownersTitle: isEl ? 'Για επιχειρήσεις' : 'For businesses',
    };
    const newBeaches = showWhatsNewLabels && isMoreWhatsNewKey('beaches');
    const newWalking = showWhatsNewLabels && isMoreWhatsNewKey('walking');
    const newGallery = showWhatsNewLabels && isMoreWhatsNewKey('gallery');
    const beachesAside = `${moreNewLabelHtml(isEl, newBeaches)}<span class="more-link-aside-meta">${labels.travelExternal}</span>`;
    const walkingAside = `${moreNewLabelHtml(isEl, newWalking)}<span class="more-link-aside-meta">${labels.travelExternal}</span>`;
    const galleryAside = `${moreNewLabelHtml(isEl, newGallery)}<span class="more-link-aside-meta">${labels.travelGallerySub}</span>`;

    const fb = getFooterFacebookLink();
    const fbHref = (fb && fb.href) ? fb.href : 'https://www.facebook.com/kalanera.info';
    const fbLabel = (fb && fb.label) ? fb.label : labels.follow;

    const year = new Date().getFullYear();
    const footerCopyright = getFooterCopyrightText();
    const copyrightFallback = isEl
        ? `${year} Οδηγός Καλών Νερών E-Project όλα τα δικαιώματα διατηρούνται\nDeveloped by Evert van Laar`
        : `${year} Kala Nera Guide E-Project all rights reserved\nDeveloped by Evert van Laar`;
    const copyrightRaw = (footerCopyright && footerCopyright.trim()) ? footerCopyright.trim() : copyrightFallback;

    const version = (typeof APP_VERSION !== 'undefined') ? APP_VERSION : '';
    const pathPrefix = (() => {
        try {
            const p = window.location.pathname || '';
            return p.includes('/business/') ? '../' : '';
        } catch (e) {
            return '';
        }
    })();
    const privacyHref = isEl ? 'privacy-el.html' : 'privacy.html';
    const aboutHref = isEl ? 'about-el.html' : 'about.html';
    const flightsHref = isEl ? 'flights-el.html' : 'flights.html';
    const eventsHref = isEl ? 'events-el.html' : 'events.html';
    const usefulNumbersHref = isEl ? 'useful-numbers-el.html' : 'useful-numbers.html';
    const galleryHref = isEl ? 'gallery-el.html' : 'gallery.html';
    const tFormHref = isEl ? 't-form-el.html' : 't-form.html';
    const walkingPelionHref = 'https://walking-pelion.blogspot.com/';
    const beachAtlasHref = 'https://www.beachatlas.com/kala-nera';

    const formattedCopyright = (() => {
        // Avoid double copyright symbol (some pages already include "©")
        const withoutLeading = copyrightRaw.replace(/^\s*©+\s*/g, '').trim();
        const withoutGuideDot = withoutLeading.replace(/(Kala Nera Guide|Οδηγός Καλών Νερών)\./g, '$1');
        const withDeveloperBreak = withoutGuideDot.replace(/\s*-\s*Developed by Evert van Laar/g, '\nDeveloped by Evert van Laar');
        const escaped = escapeHtml(withDeveloperBreak);
        return escaped
            .replace(/\n/g, '<br>')
            .replace(/\sE-Project\b/g, '<br>E-Project');
    })();

    // 8: één lijst zonder dubbelingen met de onderbalk (Home, Bus, Favorieten, Gids):
    // Ontdekken, Praktisch, app, Over ons, en onderaan Voor ondernemers
    container.innerHTML = `
        <section class="more-section">
            <h3>${labels.discoverTitle}</h3>
            <div class="more-links">
                <a href="${pathPrefix}${eventsHref}">
                    <span class="more-link-leading"><i class="fa-solid fa-calendar-days"></i><span class="more-link-label">${labels.travelEvents}</span></span>
                </a>
                <a href="${pathPrefix}${galleryHref}" onclick="acknowledgeMoreWhatsNewForLink('gallery')">
                    <span class="more-link-leading"><i class="fa-solid fa-images"></i><span class="more-link-label">${labels.travelGallery}</span></span>
                    <small class="more-link-aside">${galleryAside}</small>
                </a>
                <a href="${walkingPelionHref}" target="_blank" rel="noopener noreferrer" onclick="trackExternalGuideClick('walking_pelion','more_sheet')">
                    <span class="more-link-leading"><i class="fa-solid fa-person-hiking"></i><span class="more-link-label">${labels.travelWalking}</span></span>
                    <small class="more-link-aside">${walkingAside}</small>
                </a>
                <a href="${beachAtlasHref}" target="_blank" rel="noopener noreferrer" onclick="trackExternalGuideClick('beachatlas','more_sheet')">
                    <span class="more-link-leading"><i class="fa-solid fa-umbrella-beach"></i><span class="more-link-label">${labels.travelBeaches}</span></span>
                    <small class="more-link-aside">${beachesAside}</small>
                </a>
            </div>
        </section>

        <section class="more-section">
            <h3>${labels.practicalTitle}</h3>
            <div class="more-links">
                <a href="${pathPrefix}${flightsHref}">
                    <span class="more-link-leading"><i class="fa-solid fa-plane-departure"></i><span class="more-link-label">${labels.travelFlights}</span></span>
                </a>
                <a href="${pathPrefix}${usefulNumbersHref}">
                    <span class="more-link-leading"><i class="fa-solid fa-phone"></i><span class="more-link-label">${labels.travelNumbers}</span></span>
                    <small>${labels.travelNumbersSub}</small>
                </a>
            </div>
        </section>

        ${getMoreInstallSectionHtml()}

        <section class="more-section more-about">
            <h3>${labels.about}</h3>
            <div class="more-links">
                <a href="${pathPrefix}${aboutHref}">
                    <span class="more-link-leading"><i class="fa-solid fa-circle-info"></i><span class="more-link-label">${labels.about}</span></span>
                </a>
                <a href="${fbHref}" target="_blank" rel="noopener">
                    <span class="more-link-leading"><i class="fab fa-facebook-f"></i><span class="more-link-label">${fbLabel}</span></span>
                    <small>Facebook</small>
                </a>
                <a href="mailto:info@kanteklik.nl?">
                    <span class="more-link-leading"><i class="fa-solid fa-envelope"></i><span class="more-link-label">${labels.contact}</span></span>
                    <small>info@kanteklik.nl</small>
                </a>
                <a href="${pathPrefix}${privacyHref}">
                    <span class="more-link-leading"><i class="fa-solid fa-user-shield"></i><span class="more-link-label">${labels.privacy}</span></span>
                </a>
                <button type="button" data-kn-consent>
                    <span class="more-link-leading"><i class="fa-solid fa-check-circle"></i><span class="more-link-label">Cookies</span></span>
                    <small>${getConsentStateLabel(isEl)}</small>
                </button>
            </div>
        </section>

        <section class="more-section more-section--cta">
            <h3>${labels.ownersTitle}</h3>
            <div class="more-links">
                <a href="${pathPrefix}${tFormHref}" class="more-link--add-business">
                    <span class="more-link-leading"><i class="fa-solid fa-circle-plus"></i><span class="more-link-label">${labels.addBusiness}</span></span>
                    <small>${labels.addBusinessSub}</small>
                </a>
            </div>
        </section>

        <section class="more-section more-section--meta">
            <div class="more-links" style="margin-top:10px;">
                <div class="more-card is-meta">
                    <div class="meta-row">
                        <span class="more-link-label">${labels.developer}: ${brandName}</span>
                        <div class="meta-right" aria-label="Version and developer logo">
                            <div class="meta-version"><code>v${version}</code></div>
                        </div>
                    </div>
                    ${formattedCopyright ? `<div class="copyright-row"><span class="copyright-text">© ${formattedCopyright}</span><img class="meta-logo" src="${pathPrefix}logo-72x72.png" alt="Kalanera InPhoto" width="28" height="28" loading="lazy"></div>` : ``}
                </div>
            </div>
        </section>
    `;
}

function getFooterAboutText() {
    const footer = document.querySelector('footer.site-footer');
    if (!footer) return '';
    const col = footer.querySelector('.footer-container .footer-lead') || footer.querySelector('.footer-container .footer-column p');
    return col && col.textContent ? col.textContent.trim() : '';
}

function getFooterCopyrightText() {
    const footer = document.querySelector('footer.site-footer');
    if (!footer) return '';
    const p = footer.querySelector('.footer-legal') || footer.querySelector('.footer-bottom p');
    return p && p.textContent ? p.textContent.trim() : '';
}

function getFooterFacebookLink() {
    const footer = document.querySelector('footer.site-footer');
    if (!footer) return null;
    const link = footer.querySelector('.social-icons a[href*="facebook.com"]');
    if (!link) return null;
    const socialCol = link.closest('.footer-column');
    const heading = socialCol && socialCol.querySelector('h3');
    return {
        href: link.getAttribute('href'),
        label: heading ? heading.textContent.trim() : ''
    };
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}



const WEATHER_CACHE_KEY = 'kalanera_weather_cache_v1';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;

function weatherIconHtml(code) {
    const c = Number(code) || 0;
    if (c > 60) {
        return '<i class="fa-solid fa-cloud-rain" aria-hidden="true" style="color:#0ea5e9"></i>';
    }
    if (c >= 3) {
        return '<i class="fa-solid fa-cloud" aria-hidden="true" style="color:#64748b"></i>';
    }
    if (c > 0) {
        return '<i class="fa-solid fa-cloud-sun" aria-hidden="true" style="color:#f59e0b"></i>';
    }
    return '<i class="fa-solid fa-sun" aria-hidden="true" style="color:#f59e0b"></i>';
}

function applyWeatherUi(tempEl, iconEl, temp, code) {
    tempEl.innerText = `${temp}°C`;
    tempEl.style.display = '';
    if (iconEl) iconEl.innerHTML = weatherIconHtml(code);
}

function readWeatherCache() {
    try {
        const raw = sessionStorage.getItem(WEATHER_CACHE_KEY);
        if (!raw) return null;
        const o = JSON.parse(raw);
        if (!o || typeof o.temp !== 'number' || typeof o.ts !== 'number') return null;
        if (Date.now() - o.ts > WEATHER_CACHE_TTL_MS) return null;
        return o;
    } catch {
        return null;
    }
}

function writeWeatherCache(temp, code) {
    try {
        sessionStorage.setItem(
            WEATHER_CACHE_KEY,
            JSON.stringify({ temp, code: Number(code) || 0, ts: Date.now() })
        );
    } catch { /* ignore */ }
}

async function updateWeather() {
    const tempEl = document.getElementById('weather-temp');
    const iconEl = document.getElementById('weather-icon');
    if (!tempEl) return;

    const cached = readWeatherCache();
    if (cached) {
        applyWeatherUi(tempEl, iconEl, cached.temp, cached.code);
    }

    const url =
        'https://api.open-meteo.com/v1/forecast?latitude=39.30&longitude=23.12&current_weather=true';

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const temp = Math.round(data.current_weather.temperature);
        const code = data.current_weather.weathercode;
        writeWeatherCache(temp, code);
        applyWeatherUi(tempEl, iconEl, temp, code);
    } catch (e) {
        if (cached) {
            console.warn('Weer live mislukt — laatste cache getoond', e?.message || e);
            return;
        }
        console.warn('Weer kon niet worden geladen', e?.message || e);
        tempEl.innerText = '--°C';
        tempEl.style.display = '';
        if (iconEl) iconEl.innerHTML = weatherIconHtml(0);
    }
}

// --- WISHLIST LOGICA ---

function syncWishlistToolbar(count) {
    const toolbar = document.getElementById('wishlist-toolbar');
    const countEl = document.getElementById('wishlist-results-count');
    const clearBtn = document.getElementById('clear-wishlist');
    if (!toolbar || !countEl) return;

    const isEl = currentLang === 'el';
    const n = Number(count) || 0;
    const savedWord = n === 1 ? (isEl ? 'αγαπημένο' : 'saved place') : (isEl ? 'αγαπημένα' : 'saved places');
    countEl.innerHTML = `<strong>${n}</strong> ${savedWord}`;
    toolbar.hidden = n === 0;

    if (clearBtn) {
        clearBtn.hidden = n === 0;
        clearBtn.textContent = isEl ? 'Διαγραφή όλων' : 'Clear all';
        clearBtn.title = isEl ? 'Αφαίρεση όλων των αγαπημένων' : 'Remove all saved places';
    }
}

function bindClearWishlistButton() {
    const clearBtn = document.getElementById('clear-wishlist');
    if (!clearBtn || clearBtn.dataset.bound === '1') return;
    clearBtn.dataset.bound = '1';
    clearBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const isEl = currentLang === 'el';
        const msg = isEl
            ? 'Θέλετε σίγουρα να διαγράψετε όλα τα αγαπημένα;'
            : 'Are you sure you want to clear your entire wishlist?';
        if (!confirm(msg)) return;
        localStorage.setItem('kalanera_wishlist', JSON.stringify([]));
        renderWishlist();
        if (typeof updateWishlistCount === 'function') updateWishlistCount();
    });
}

function renderWishlist() {
    const container = document.getElementById('business-list');
    const emptyMsg = document.getElementById('empty-wishlist');
    const toolbar = document.getElementById('wishlist-toolbar');

    bindClearWishlistButton();

    const saved = localStorage.getItem('kalanera_wishlist');
    const wishlistNames = saved ? JSON.parse(saved) : [];
    const favoriteBusinesses = allBusinesses.filter(biz => wishlistNames.includes(biz.Name));

    if (favoriteBusinesses.length === 0) {
        if (emptyMsg) emptyMsg.hidden = false;
        if (container) container.innerHTML = '';
        if (toolbar) toolbar.hidden = true;
        syncWishlistToolbar(0);
        return;
    }

    if (emptyMsg) emptyMsg.hidden = true;
    renderBusinesses(favoriteBusinesses);
}

function updateWishlistCount() {
    const wishlist = getWishlist();
    const count = wishlist.length;
    
    // Check de taal (Engels is standaard, tenzij de pagina op 'el' staat)
    const isEl = (currentLang === 'el');
    const label = isEl ? 'Αγαπημένα' : 'Favorites';
    const path = (location.pathname || '').toLowerCase();
    const isInSubdir = path.includes('/business/') || path.includes('/n8n/');
    const targetPage = isInSubdir
        ? (isEl ? '../wishlist-el.html' : '../wishlist.html')
        : (isEl ? 'wishlist-el.html' : 'wishlist.html');

    // Alleen echte favorieten-navlinks (niet de taalvlag: die href ook "wishlist" bevat)
    const wishlistLinks = document.querySelectorAll(
        '#nav-list a[href*="wishlist"], .bottom-nav-inner a[href*="wishlist"]',
    );
    wishlistLinks.forEach((wishlistLink) => {
        if (
            wishlistLink.classList.contains('lang-link-mobile')
            || wishlistLink.classList.contains('lang-link')
        ) {
            return;
        }
        wishlistLink.href = targetPage;
        const countSuffix = count > 0 ? ` (${count})` : '';
        const inBottomNav = Boolean(wishlistLink.closest('.bottom-nav-inner'));
        if (inBottomNav) {
            wishlistLink.innerHTML = `<i class="fa-solid fa-heart"></i><span>${label}${countSuffix}</span>`;
        } else {
            wishlistLink.innerHTML = `<i class="fa-solid fa-heart menu-heart"></i> ${label}${countSuffix}`;
        }
    });
}

/**
 * Beheert het aan/uitzetten van favorieten
 */
function toggleWishlist(name, btn) {
    let saved = localStorage.getItem('kalanera_wishlist');
    let wishlist = saved ? JSON.parse(saved) : [];

    if (wishlist.includes(name)) {
        // Verwijderen uit lijst
        wishlist = wishlist.filter(n => n !== name);
        btn.classList.remove('active');
        const icon = btn.querySelector('i');
        if (icon) icon.className = 'fa-regular fa-heart';
        
        // Als we op de wishlist pagina zijn: haal het kaartje direct weg
        if (document.getElementById('empty-wishlist')) {
            renderWishlist(); 
        }
    } else {
        // Toevoegen aan lijst
        wishlist.push(name);
        btn.classList.add('active');
        const icon = btn.querySelector('i');
        if (icon) icon.className = 'fa-solid fa-heart';
    }

    localStorage.setItem('kalanera_wishlist', JSON.stringify(wishlist));

    // VOEG DEZE REGEL TOE:
    updateWishlistCount();

    if (document.getElementById('empty-wishlist')) renderWishlist();
}

/**
 * Hulpfunctie om de huidige wishlist op te halen
 */
function getWishlist() {
    try {
        const saved = localStorage.getItem('kalanera_wishlist');
        return saved ? JSON.parse(saved) : [];
    } catch (e) {
        return [];
    }
}

// Zorg dat deze functie wordt aangeroepen in je DOMContentLoaded event listener (die heb je al staan!)

// --- PWA INSTALL (unified: menu, ?install=1, /install.html) ---
function enableInstallMenuItem() {
    const installItem = document.getElementById('menu-install-item');
    if (installItem) {
        installItem.style.display = 'block';
        installItem.classList.add('show-install');
    }
    document.querySelectorAll('[data-install-trigger]').forEach((btn) => {
        btn.removeAttribute('disabled');
        btn.classList.remove('install-landing-btn--waiting');
    });
}

function hideInstallMenuItem() {
    const installItem = document.getElementById('menu-install-item');
    if (installItem) {
        installItem.style.setProperty('display', 'none', 'important');
    }
}

function dismissInstallPromoUi() {
    const banner = document.getElementById('install-banner');
    if (banner) {
        banner.classList.remove('is-visible', 'install-banner--guidance');
        banner.hidden = true;
        const steps = document.getElementById('install-banner-steps');
        if (steps) steps.remove();
    }
    const ios = document.getElementById('ios-install-instructions');
    if (ios) {
        ios.classList.remove('is-visible');
        ios.hidden = true;
        ios.style.display = 'none';
    }
    document.body.classList.remove('install-promo-active');
    if (isHomeHubPage() && typeof applyFilters === 'function') {
        applyFilters();
    }
}

function revealIosInstallPanel() {
    closeMoreSheet();
    applyInstallPlatformUi();
    const el = document.getElementById('ios-install-instructions');
    if (!el) return;
    el.hidden = false;
    el.style.display = 'block';
    el.classList.add('is-visible');
    document.body.classList.add('install-promo-active');
}

function wireInstallTriggerButtons() {
    const handler = (event) => {
        if (typeof window.triggerManualInstall === 'function') {
            window.triggerManualInstall(event);
        }
    };
    ['custom-install-button', 'install-landing-btn'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.installWired === '1') return;
        el.dataset.installWired = '1';
        el.addEventListener('click', handler);
    });
    document.querySelectorAll('[data-install-trigger]').forEach((el) => {
        if (el.dataset.installWired === '1') return;
        el.dataset.installWired = '1';
        el.addEventListener('click', handler);
    });
    const closeBanner = document.getElementById('close-banner');
    if (closeBanner && closeBanner.dataset.installWired !== '1') {
        closeBanner.dataset.installWired = '1';
        closeBanner.addEventListener('click', () => dismissInstallPromoUi());
    }
    const closeIos = document.getElementById('close-ios-banner');
    if (closeIos && closeIos.dataset.installWired !== '1') {
        closeIos.dataset.installWired = '1';
        closeIos.addEventListener('click', () => dismissInstallPromoUi());
    }
}

function getInstallPlatform() {
    if (_installDetectReady && installSituationBlocksBrowserInstall()) return 'installed';
    if (isAppStandalone()) return 'installed';
    if (isIOSInstallDevice()) return 'ios';
    if (isAndroidDevice()) return 'android';
    if (isLikelyDesktopInstallContext()) return 'desktop';
    return 'unknown';
}

function applyPlayStorePromoUi() {
    const hideInApp = isAppStandalone() || isOpenedFromKalaneraTwa();
    const onIos = isIOSInstallDevice();
    const onDesktop = isLikelyDesktopInstallContext();

    document.querySelectorAll('.js-play-store-promo').forEach((el) => {
        let hide = hideInApp || (onIos && el.classList.contains('js-play-store-android'));
        if (!hide && el.classList.contains('js-play-store-android')) {
            const isQr = el.classList.contains('footer-install-qr');
            const isFooterBadge = el.classList.contains('play-store-badge--footer');
            if (isQr) hide = !onDesktop;
            else if (isFooterBadge || el.classList.contains('play-store-badge--hero')) hide = false;
            else if (el.classList.contains('play-store-badge')) hide = onDesktop;
        }
        el.hidden = hide;
        el.setAttribute('aria-hidden', hide ? 'true' : 'false');
    });

    document.querySelectorAll('.js-install-ios-promo').forEach((el) => {
        const hide = hideInApp || !onIos;
        el.hidden = hide;
        el.setAttribute('aria-hidden', hide ? 'true' : 'false');
    });

    document.querySelectorAll('.footer-install-strip').forEach((strip) => {
        const promos = strip.querySelectorAll('.js-play-store-promo, .js-install-ios-promo');
        const hasVisibleChild = promos.length
            ? [...promos].some((child) => !child.hidden)
            : [...strip.children].some((child) => !child.hidden);
        const hide = hideInApp || !hasVisibleChild;
        strip.hidden = hide;
        strip.setAttribute('aria-hidden', hide ? 'true' : 'false');
    });

    const root = document.documentElement;
    root.classList.toggle('ua-ios', onIos);
    root.classList.toggle('ua-desktop', onDesktop && !onIos);
    root.classList.toggle('ua-mobile', !onDesktop && !onIos);
}

function applyInstallPlatformUi() {
    const platform = getInstallPlatform();
    const uiKey = platform === 'installed' ? null : (platform === 'unknown' ? 'desktop' : platform);

    document.body.classList.remove(
        'install-platform-android',
        'install-platform-ios',
        'install-platform-desktop',
        'install-platform-installed'
    );
    if (platform === 'installed') {
        document.body.classList.add('install-platform-installed');
    } else if (uiKey === 'android') {
        document.body.classList.add('install-platform-android');
    } else if (uiKey === 'ios') {
        document.body.classList.add('install-platform-ios');
    } else if (uiKey === 'desktop') {
        document.body.classList.add('install-platform-desktop');
    }

    document.querySelectorAll('[data-install-ui]').forEach((el) => {
        if (el.id === 'install-banner' || el.id === 'ios-install-instructions') return;

        const block = el.getAttribute('data-install-ui');
        if (!uiKey) {
            el.hidden = true;
            el.setAttribute('aria-hidden', 'true');
            return;
        }
        const show = block === uiKey;
        el.hidden = !show;
        el.setAttribute('aria-hidden', show ? 'false' : 'true');
    });

    const ready = document.getElementById('install-landing-ready');
    const done = document.getElementById('install-landing-done');
    // Stap 8l: staat de app er al op, dan is "zonder installeren" niet logisch; de link wordt "Naar de gids".
    const homeLink = document.querySelector('.install-landing-home');
    if (homeLink) {
        if (!homeLink.dataset.origHtml) homeLink.dataset.origHtml = homeLink.innerHTML;
        homeLink.innerHTML = platform === 'installed'
            ? '<i class="fa-solid fa-compass" aria-hidden="true"></i> ' + (currentLang === 'el' ? 'Μετάβαση στον οδηγό' : 'Go to the guide')
            : homeLink.dataset.origHtml;
    }
    if (ready) {
        if (platform === 'installed') {
            ready.hidden = true;
            if (done) done.hidden = false;
            renderInstallLandingDoneMessage();
        } else {
            ready.hidden = false;
            if (done) done.hidden = true;
        }
    }

    const installBanner = document.getElementById('install-banner');
    const iosBanner = document.getElementById('ios-install-instructions');
    if (!bodyWantsInstallPromo()) {
        if (installBanner) {
            installBanner.classList.remove('is-visible');
            installBanner.hidden = true;
        }
        if (iosBanner) {
            iosBanner.classList.remove('is-visible');
            iosBanner.hidden = true;
            iosBanner.style.display = 'none';
        }
    }

    applyPlayStorePromoUi();
}

function bodyWantsInstallPromo() {
    return document.body.classList.contains('install-promo-active');
}

function updateInstallLandingUi() {
    applyInstallPlatformUi();
}

function showInstallPromoForPlatform() {
    if (!shouldPromoteInstall() || isAppStandalone()) return;

    const platform = getInstallPlatform();
    if (platform === 'installed') return;

    document.body.classList.add('install-promo-active');
    applyInstallPlatformUi();

    if (platform === 'android') {
        const banner = document.getElementById('install-banner');
        if (banner) {
            banner.hidden = false;
            banner.classList.add('is-visible');
            setInstallBannerAwarenessVisible(true);
        }
    } else if (platform === 'ios') {
        revealIosInstallPanel();
    } else if (!isInstallLandingPage() && typeof openMoreSheet === 'function' && platform === 'desktop') {
        setTimeout(() => openMoreSheet(), 900);
    }
}

async function initInstallPromo() {
    wireInstallTriggerButtons();

    if (
        isInstallLandingPage()
        || wantsInstallDeepLink()
        || isAppStandalone()
        || (isKalaneraProductionOrigin() && /Mobi|Android/i.test(navigator.userAgent))
    ) {
        await refreshInstallSituation();
    }

    applyInstallPlatformUi();

    if (isAppStandalone() || installSituationBlocksBrowserInstall()) {
        hideInstallMenuItem();
    } else if (isAndroidDevice() || isIOSInstallDevice()) {
        syncInstallMenuItemLabel();
    }

    if (!shouldPromoteInstall()) return;

    if (wantsInstallDeepLink() && !isInstallLandingPage()) {
        showInstallPromoForPlatform();
    }
}

window.addEventListener('beforeinstallprompt', (e) => {
    if (!isInstallLandingPage() && window.innerWidth > 767) return;
    e.preventDefault();
    hadDeferredInstallPrompt = true;
    deferredPrompt = e;
    if (isInstallLandingPage()) {
        enableInstallMenuItem();
    }
});

window.triggerManualInstall = async function(event) {
    if (event) event.preventDefault();
    closeMoreSheet();

    await refreshInstallSituation();
    applyInstallPlatformUi();

    if (installSituationBlocksBrowserInstall() || isAppStandalone()) {
        showInstallGuidance(resolveInstallGuidanceScenario());
        return;
    }

    if (isIOSInstallDevice()) {
        revealIosInstallPanel();
        return;
    }

    if (isLikelyDesktopInstallContext() && !isAndroidDevice()) {
        showInstallGuidance('desktop');
        return;
    }

    if (isAndroidDevice() && !isPwaInstallTrigger(event)) {
        openPlayStoreListing();
        return;
    }

    if (!deferredPrompt) {
        showInstallGuidance(resolveGuidanceWhenNoInstallPrompt());
        return;
    }

    try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            markPwaInstalledInBrowser();
            if (isInstallLandingPage()) {
                markInstallLandingSuccess();
                deferredPrompt = null;
                _installSituation = 'install-success';
                _installDetectReady = true;
                applyInstallPlatformUi();
                return;
            }
            deferredPrompt = null;
            await refreshInstallSituation();
            applyInstallPlatformUi();
            return;
        }
        if (outcome === 'dismissed') {
            console.log('PWA install dismissed.');
        }
    } catch (err) {
        console.warn('PWA install prompt failed:', err);
        showInstallGuidance('promptFailed');
    }

    deferredPrompt = null;
};

function checkDisplayMode() {
    if (!isAppStandalone()) return;
    hideInstallMenuItem();
    refreshInstallSituation().then(updateInstallLandingUi);
}

window.addEventListener('load', checkDisplayMode);

window.addEventListener('appinstalled', () => {
    hadDeferredInstallPrompt = true;
    trackPwaInstall('appinstalled_event');
    markPwaInstalledInBrowser();
    deferredPrompt = null;
    if (isInstallLandingPage()) {
        markInstallLandingSuccess();
        _installSituation = 'install-success';
        _installDetectReady = true;
        applyInstallPlatformUi();
    } else {
        refreshInstallSituation().then(updateInstallLandingUi);
    }
});

/** Install-pad tracking: installpagina, Play Store-klik, PWA-install (geen homepage). */
(function initInstallPathTracking() {
    if (isInstallTrackingExcludedPage()) return;
    window.addEventListener('load', () => {
        setTimeout(trackInstallLandingIfRelevant, 800);
    });
})();

// Trace app versie, OS, Device, Scherm, Referrer, Theme, Install/Update en SOURCE (Web vs App)
(function() {
    if (/privacy(?:-el)?\.html$/i.test(window.location.pathname || '')) {
        return;
    }
    // n8n kdbd-app-tracking (app-stats) is deprecated: GA is now used.
    // Keep the implementation available for future diagnostics, but disable by default.
    const ENABLE_N8N_APP_STATS = false;
    if (!ENABLE_N8N_APP_STATS) return;
    const WEBHOOK_URL = 'https://n8n.vanlaar.cloud/webhook/app-stats';

    function checkStatusAndSend() {
        const savedVersion = localStorage.getItem('app_version');
        const currentVersion = typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown';
        
        let eventType = 'app_open';

        if (!savedVersion) {
            eventType = 'installatie';
        } else if (savedVersion !== currentVersion) {
            eventType = 'update';
        }

        sendStats(eventType, currentVersion);
        localStorage.setItem('app_version', currentVersion);
    }
    
    function sendStats(eventType, versionToSend) {
        const cssLink = document.getElementById('main-stylesheet');
        const cssVersion = cssLink && cssLink.href.includes('v=') ? cssLink.href.split('v=')[1] : 'geen-v';

        const isPWA = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        const source = isPWA ? "App (PWA)" : "Website (Browser)";

        const data = {
            event: eventType,
            source: source,
            version: versionToSend,
            css_version: cssVersion,
            os: /android/i.test(navigator.userAgent) ? "Android" : /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "iOS" : "Desktop",
            device: /Mobi|Android/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
            screen: window.innerWidth + 'x' + window.innerHeight,
            referrer: document.referrer || 'direct',
            theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
            datum: new Date().toLocaleString('nl-NL')
        };

        if (!isKalaneraProductionOrigin()) {
            return;
        }

        console.log("Stats verzenden:", data);

        fetch(WEBHOOK_URL, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        })
        .then(async (response) => {
            // Some webhooks respond with empty body or plain text; avoid JSON parse errors
            const text = await response.text();
            try {
                return text ? JSON.parse(text) : {};
            } catch (e) {
                return {};
            }
        })
        .catch(err => console.error("Stats Fetch error:", err));
    }

    window.addEventListener('load', () => {
        setTimeout(checkStatusAndSend, 1500);
    });
})();

/**
 * Core Web Vitals → GA4 event `web_vitals` (production only).
 * GA4 Admin → Custom definitions → event-scoped: metric_name, metric_rating, display_mode, app_version.
 * Exploration: event = web_vitals, metric = Average metric_value, breakdown metric_name + page_path.
 * CLS metric_value is score (0–1); LCP/INP/FCP/TTFB are milliseconds.
 */
(function initWebVitalsGa4() {
    if (/privacy(?:-el)?\.html$/i.test(window.location.pathname || '')) return;
    if (!isKalaneraProductionOrigin()) return;

    function sendWebVitalToGa(metric) {
        if (typeof gtag !== 'function' || !metric || !metric.name) return;
        const raw = metric.value;
        const valueForGa = metric.name === 'CLS'
            ? Math.round(raw * 1000)
            : Math.round(raw);
        gtag('event', 'web_vitals', {
            value: valueForGa,
            metric_name: metric.name,
            metric_value: raw,
            metric_rating: metric.rating || 'not-rated',
            page_path: window.location.pathname || '/',
            display_mode: (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone)
                ? 'standalone'
                : 'browser',
            app_version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown',
            non_interaction: true,
        });
    }

    function startWebVitals() {
        const wv = window.webVitals;
        if (!wv) return;
        wv.onLCP(sendWebVitalToGa);
        wv.onINP(sendWebVitalToGa);
        wv.onCLS(sendWebVitalToGa);
        wv.onFCP(sendWebVitalToGa);
        wv.onTTFB(sendWebVitalToGa);
    }

    if (window.webVitals) {
        startWebVitals();
        return;
    }

    const script = document.createElement('script');
    script.async = true;
    script.src = '/vendor/web-vitals-4.2.4.iife.js'; // zelf gehost (was cdn.jsdelivr.net)
    script.onload = startWebVitals;
    script.onerror = function () {
        console.warn('[Kalanera] web-vitals niet geladen — CWV-meting overgeslagen');
    };
    document.head.appendChild(script);
})();

// 1. DIRECT UITVOEREN (Tegen het flitsen van wit licht bij laden)
(function() {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
        document.body.classList.add('wotai-nightmode');
    }
})();


// MELDING ONDERAAN SCHERM 
/**
 * PWA Toast Loader
 * Toont een uitnodiging om de app te installeren zonder de kern-logica te breken.
 */
// --- Ã‰Ã‰N SCHONE EN WERKENDE TOAST FUNCTIE ---
function showInstallToast() {
    // Install is now integrated in the More menu
    return;

    // 1. Alleen tonen als we NIET in de app zelf zitten
    const isPWA = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isPWA) return;

    // 2. Voorkom dubbele toasts
    if (document.querySelector('.install-toast')) return;

    console.log("Toast wordt aangemaakt...");

    const toast = document.createElement('div');
    toast.className = 'install-toast';
    
    // --- VERTALING LOGICA ---
    const message = (currentLang === 'el') 
        ? translations.el.pwa_msg 
        : 'Install the Mobile APP for the best experience.';
    
    const buttonText = (currentLang === 'el') 
        ? translations.el.pwa_btn 
        : 'Install';
    // ------------------------

    toast.innerHTML = `
        <i class="fas fa-mobile-alt"></i>
        <p class="toast-text">${message}</p>
        <a href="#" onclick="if(typeof triggerManualInstall === 'function'){ triggerManualInstall(event); } return false;" class="toast-link">${buttonText}</a>
    `;

    document.body.appendChild(toast);

    // 3. Toon de toast (animatie via CSS class 'show')
    setTimeout(() => toast.classList.add('show'), 100);

    // 4. Verwijder automatisch na 10 seconden
    setTimeout(() => {
        if (toast && document.body.contains(toast)) {
            toast.classList.add('fade-out');
            setTimeout(() => toast.remove(), 500);
        }
    }, 10000);
}

// 5. Start de toast pas 4 seconden na het laden van de pagina
// Dit zorgt dat je data eerst rustig kan laden
window.addEventListener('load', () => {
    setTimeout(showInstallToast, 4000);
});



/**
 * Webcam (~350 KB per beeld): alleen verversen als het paneel echt zichtbaar is en de app op de voorgrond staat.
 * Mobiel: paneel is dicht tot de camera-knop → niets laden. Desktop: paneel altijd zichtbaar.
 */
function isWebcamVisible(img) {
    if (document.visibilityState !== 'visible') return false;
    const panel = document.getElementById('webcam-hub-panel');
    if (panel && panel.hidden) return false;
    return img.offsetParent !== null || img.getClientRects().length > 0;
}

function refreshWebcam() {
    const img = document.getElementById('webcamImage');
    const status = document.getElementById('cam-status');
    if (!img || !isWebcamVisible(img)) return;

    // Maak een unieke tijdstempel om caching te voorkomen
    const timestamp = new Date().getTime();

    // Update de bron van de afbeelding
    const base = img.dataset.webcamSrc || 'https://www.meteology.gr/cam/milina/index.php';
    img.src = base + '?t=' + timestamp;
    
    // Even een visuele hint dat hij ververst
    if (status) {
        status.style.opacity = "0.5";
        setTimeout(() => { status.style.opacity = "1"; }, 500);
    }
}

// Only enable the webcam refresh on pages that have it
if (document.getElementById('webcamImage')) {
    // Ververs elke 10 seconden (10000 milliseconden)
    setInterval(refreshWebcam, 10000);
    // Start de eerste keer direct bij laden (alleen als zichtbaar, bv. desktop)
    window.addEventListener('load', refreshWebcam);
    // Terug naar de app → meteen een vers beeld
    document.addEventListener('visibilitychange', refreshWebcam);
}





/**
 * Sitemap Export Functie
 * Gebruik dit eenmalig om sitemap.xml te genereren
 */
function exportSitemap(businesses) {
    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://kalanera.gr/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://kalanera.gr/wishlist.html</loc>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>`;

    businesses.forEach(biz => {
        const slug = biz.Name.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
        
        xml += `
    <url>
        <loc>https://kalanera.gr/business/${slug}.html</loc>
        <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>https://kalanera.gr/business/${slug}-el.html</loc>
        <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
        <priority>0.8</priority>
    </url>`;
    });
    xml += `\n</urlset>`;
    
    console.log("--- START SITEMAP XML ---");
    console.log(xml);
    console.log("--- EINDE SITEMAP XML ---");

    // Start download automatisch
    const blob = new Blob([xml], { type: 'text/xml' });
    const link = document.createElement('a');
    link.href = window.URL.createObjectURL(blob);
    link.download = 'sitemap.xml';
    link.click();
}

if (document.readyState !== 'loading') {
    applyPlayStorePromoUi();
}