/* Buspagina (bus.html, bus-el.html): het volledige rooster, de dagkeuze, filters en dialogen.
   Stap 6 van het verbeterplan: dit stond eerst in app.js en werd op elke pagina geladen.
   Gedeelde busgegevens (laden, filteren op dag en richting) blijven in app.js; die gebruikt ook het Vandaag-blok op de homepage.
   Laden: na app.js en js/v2.js; app.js roept initBusSchedule() aan zodra de pagina klaar is. */

// Bus timetable — primair /data/bus-schedule.json (zie CursorKNBD-intern/docs/static-bus-json-rollout.md); fallback n8n bus-schedule-next.
// Query fallback: from, dir, remaining=0|1, dayOffset=0..6 (Athens calendar).
const N8N_WEBHOOK_URL_BUS_SCHEDULE_NEXT = 'https://n8n.vanlaar.cloud/webhook/bus-schedule-next';
const BUS_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const BUS_DAY_OFFSET_STORAGE_KEY = 'kalanera_bus_day_offset';
/** Toon chauffeur-waarschuwing (lage frequentie) voor deze bestemmingen — uitbreidbaar. */
const BUS_LOW_FREQ_DIRS = new Set(['trikeri', 'katigiorgis', 'platanias']);

// <sync-bus-ui-strings>
const BUS_UI_STRINGS_EMBEDDED = {
  "en": {
    "tipBeEarly": "Tip: Be 10 min early at the stop",
    "trustStopDetail": "Departures listed are for the main-road stop (bakery).",
    "trustOfflineCached": "If you are offline, this page shows the last timetable cached from your last successful load.",
    "trustPrimary": "Times are estimates (Volos KTEL + ~30 min to this stop). Not an official timetable.",
    "trustUltraCompact": "Est. from Volos KTEL (+~30 min). Not official.",
    "trustPrimaryFromVolos": "Times shown are estimates for the Kala Nera stop — they apply to buses departing from Volos (KTEL) towards Kala Nera / Pelion (+~30 min to this stop). Not an official timetable.",
    "trustUltraCompactFromVolos": "Est. for Kala Nera stop (from Volos KTEL, +~30 min). Not official.",
    "trustPrimaryToVolos": "Times shown are for the Kala Nera stop. Not an official timetable.",
    "trustUltraCompactToVolos": "Times for Kala Nera stop. Not official.",
    "linkOfficialKtelShort": "Official KTEL",
    "linkOfficialKtelLong": "Open official KTEL timetables (in Greek)",
    "footnoteTimetablesLabel": "Timetables",
    "footnoteKtelLink": "Official KTEL timetables (in Greek)",
    "chipMoreStops": "+{n} stops",
    "chipMoreSuffix": "+{n} more",
    "ariaAdditionalDestinations": "{n} additional destinations on this departure",
    "sheetTitleDeparture": "This departure · {time}",
    "sheetTitleWhereBusGoes": "Where this bus goes · {time}",
    "sheetSubtitleStopFull": "From the main-road stop · Kala Nera · estimates only",
    "sheetSubtitleStopShort": "Kala Nera stop · estimates",
    "btnAllStops": "All stops",
    "btnClose": "Close",
    "btnDone": "Done",
    "sheetFooterPlansChange": "Plans change — double-check before you travel.",
    "nextDepartMinutes": "In ~{n} min",
    "nextDepartHours": "In ~{h} h {n} min",
    "nextDepartSoon": "Due soon",
    "nextMaybeLate": "May be running late",
    "nextThen": "then {time}",
    "timeBandMorning": "Morning",
    "timeBandMorningRange": "05:00–11:59",
    "timeBandMidday": "Afternoon",
    "timeBandMiddayRange": "12:00–17:59",
    "timeBandEvening": "Evening",
    "timeBandEveningRange": "18:00–23:59",
    "timeBandNight": "Night",
    "timeBandNightRange": "00:00–04:59"
  },
  "el": {
    "tipBeEarly": "Συμβουλή: 10 λεπτά νωρίτερα στη στάση",
    "trustStopDetail": "Οι ώρες αφορούν τη στάση στον κεντρικό δρόμο (φούρνος).",
    "trustOfflineCached": "Αν είστε offline, η σελίδα δείχνει το τελευταίο αποθηκευμένο πρόγραμμα από την τελευταία επιτυχή φόρτωση.",
    "trustPrimary": "Οι ώρες είναι εκτιμώμενες (δρομολόγιο ΚΤΕΛ Βόλου + ~30 λεπτά για τη στάση). Δεν είναι επίσημο πρόγραμμα.",
    "trustUltraCompact": "Εκτίμηση από ΚΤΕΛ Βόλου (+~30 λεπτά). Όχι επίσημο.",
    "trustPrimaryFromVolos": "Οι ώρες είναι εκτιμήσεις για τη στάση στα Καλά Νερά — ισχύουν για λεωφορεία που αναχωρούν από ΚΤΕΛ Βόλου προς Καλά Νερά / Πήλιο (+~30 λεπτά μέχρι τη στάση). Δεν είναι επίσημο πρόγραμμα.",
    "trustUltraCompactFromVolos": "Εκτίμηση για στάση Καλά Νερά (από ΚΤΕΛ Βόλου, +~30′). Όχι επίσημο.",
    "trustPrimaryToVolos": "Οι ώρες αφορούν τη στάση στα Καλά Νερά. Δεν είναι επίσημο πρόγραμμα.",
    "trustUltraCompactToVolos": "Ώρες για στάση Καλά Νερά. Όχι επίσημο.",
    "linkOfficialKtelShort": "Επίσημο ΚΤΕΛ",
    "linkOfficialKtelLong": "Άνοιγμα επίσημων δρομολογίων ΚΤΕΛ",
    "footnoteTimetablesLabel": "Δρομολόγια",
    "footnoteKtelLink": "Επίσημα δρομολόγια ΚΤΕΛ",
    "chipMoreStops": "+{n} στάσεις",
    "chipMoreSuffix": "+{n} ακόμη",
    "ariaAdditionalDestinations": "{n} επιπλέον προορισμοί σε αυτή την αναχώρηση",
    "sheetTitleDeparture": "Αυτή η αναχώρηση · {time}",
    "sheetTitleWhereBusGoes": "Πού πάει αυτό το λεωφορείο · {time}",
    "sheetSubtitleStopFull": "Από τη στάση στον κεντρικό δρόμο · Καλά Νερά · μόνο εκτιμήσεις",
    "sheetSubtitleStopShort": "Στάση Καλά Νερά · εκτιμήσεις",
    "btnAllStops": "Όλες οι στάσεις",
    "btnClose": "Κλείσιμο",
    "btnDone": "Έτοιμο",
    "sheetFooterPlansChange": "Τα δρομολόγια αλλάζουν — επιβεβαιώστε πριν ταξιδέψετε.",
    "nextDepartMinutes": "Σε ~{n} λ.",
    "nextDepartHours": "Σε ~{h} ώ. {n} λ.",
    "nextDepartSoon": "Σύντομα",
    "nextMaybeLate": "Ίσως καθυστερεί",
    "nextThen": "μετά {time}",
    "timeBandMorning": "Πρωί",
    "timeBandMorningRange": "05:00–11:59",
    "timeBandMidday": "Απόγευμα",
    "timeBandMiddayRange": "12:00–17:59",
    "timeBandEvening": "Βράδυ",
    "timeBandEveningRange": "18:00–23:59",
    "timeBandNight": "Νύχτα",
    "timeBandNightRange": "00:00–04:59"
  }
};
// </sync-bus-ui-strings>

// --- BUS SCHEDULE (Homepage) ---
function busT(key, fallback) {
    const isEl = (currentLang === 'el');
    if (!isEl) return fallback;
    const elMap = translations && translations.el ? translations.el : {};
    return elMap[key] || fallback;
}

function busLang() {
    const lang = (document.documentElement.lang || '').toLowerCase();
    if (lang.startsWith('el')) return 'el';
    if (lang.startsWith('nl')) return 'nl';
    return 'en';
}

function busText(key, { en, nl, el }) {
    const lang = busLang();
    if (lang === 'el') return (el || en || '');
    if (lang === 'nl') return (nl || en || '');
    return (en || '');
}

/** Officiële KTEL-routelijst — zelfde pad als bus.html / bus-el.html (fase 0.3). */
const BUS_KTEL_TIMETABLE_URL_EN = 'https://ktelvolou.gr/el/routes/map/&map=magnesia';
const BUS_KTEL_TIMETABLE_URL_EL = 'https://ktelvolou.gr/el/routes/map/&map=magnesia';

function busKtelTimetableUrl() {
    return busLang() === 'el' ? BUS_KTEL_TIMETABLE_URL_EL : BUS_KTEL_TIMETABLE_URL_EN;
}

/**
 * Fase 0.2 — trustteksten in locales/bus-strings.json (+ embedded fallback).
 * Zichtbaar: dialoog = trustPrimary; ⓘ title-tooltip = trustUltraCompact.
 */

let busUiStringsResolved = null;

async function ensureBusUiStrings() {
    if (busUiStringsResolved) return busUiStringsResolved;
    try {
        const res = await fetch('/locales/bus-strings.json', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (!data.busStrings || !data.busStrings.en) throw new Error('bad busStrings shape');
        busUiStringsResolved = data.busStrings;
    } catch {
        busUiStringsResolved = BUS_UI_STRINGS_EMBEDDED;
    }
    return busUiStringsResolved;
}

function busUiString(key, repl = {}) {
    const lang = busLang() === 'el' ? 'el' : 'en';
    const table = busUiStringsResolved || BUS_UI_STRINGS_EMBEDDED;
    const pack = (table && table[lang]) || {};
    let s = pack[key];
    if (s == null || s === '') {
        const fb = (BUS_UI_STRINGS_EMBEDDED && BUS_UI_STRINGS_EMBEDDED.en) || {};
        s = fb[key] != null ? fb[key] : key;
    }
    if (repl.n != null) s = String(s).replace(/\{n\}/g, String(repl.n));
    if (repl.h != null) s = String(s).replace(/\{h\}/g, String(repl.h));
    if (repl.time != null) s = String(s).replace(/\{time\}/g, String(repl.time));
    if (repl.destination != null) s = String(s).replace(/\{destination\}/g, String(repl.destination));
    return s;
}

/**
 * Fase 1 trust: dialoog + ⓘ-knop (volledige trustPrimary + KTEL); tooltip via title (trustUltraCompact).
 */
function refreshBusTrustUi() {
    const dialogCopy = document.getElementById('bus-trust-dialog-copy');
    const dialogTitle = document.getElementById('bus-trust-dialog-title');
    const btn = document.getElementById('bus-trust-info-open');
    const btnTxt = btn && btn.querySelector ? btn.querySelector('.bus-trust-info-btn__txt') : null;
    const dirRaw = (() => {
        try { return localStorage.getItem('kalanera_bus_dir') || BUS_DEFAULT_DIR; } catch { return BUS_DEFAULT_DIR; }
    })();
    const dir = BUS_VALID_DIRS.includes(String(dirRaw || '')) ? String(dirRaw || '') : BUS_DEFAULT_DIR;
    const isToVolos = dir === 'volos';
    const tip = busUiString(isToVolos ? 'trustUltraCompactToVolos' : 'trustUltraCompactFromVolos') || busUiString('trustUltraCompact');
    const openHint = busText('bus_trust_open_sheet_hint', {
        en: 'Opens details about these times.',
        nl: 'Opent uitleg over deze tijden.',
        el: busT('bus_trust_open_sheet_hint', 'Ανοίγει λεπτομέρειες για τις ώρες.'),
    });

    const primary = busUiString(isToVolos ? 'trustPrimaryToVolos' : 'trustPrimaryFromVolos') || busUiString('trustPrimary');

    const tipEl = document.getElementById('bus-next-tip');
    if (tipEl) tipEl.textContent = busUiString('tipBeEarly');

    const stopEl = document.getElementById('bus-trust-dialog-stop');
    if (stopEl) stopEl.textContent = busUiString('trustStopDetail');

    const offlineEl = document.getElementById('bus-trust-dialog-offline');
    if (offlineEl) offlineEl.textContent = busUiString('trustOfflineCached');

    if (dialogCopy) dialogCopy.textContent = primary;
    const footnoteKtelLine = document.getElementById('bus-footnote-ktel-line');
    if (footnoteKtelLine) {
        const ktelUrl = busKtelTimetableUrl();
        const ktelAria = busUiString('linkOfficialKtelLong');
        const ktelLabel = busUiString('footnoteTimetablesLabel');
        const ktelLinkText = busUiString('footnoteKtelLink');
        footnoteKtelLine.innerHTML =
            `<strong>${busEscapeHtml(ktelLabel)}:</strong> ` +
            `<a class="bus-page-footnote__link" href="${busEscapeHtml(ktelUrl)}" target="_blank" rel="noopener noreferrer" ` +
            `title="${busEscapeHtml(ktelAria)}" aria-label="${busEscapeHtml(ktelAria)}">${busEscapeHtml(ktelLinkText)}</a>`;
    }
    if (dialogTitle) {
        dialogTitle.textContent = busText('bus_trust_sheet_title', {
            en: 'About these times',
            nl: 'Over deze tijden',
            el: busT('bus_trust_sheet_title', 'Σχετικά με τις εκτιμήσεις ωρών'),
        });
    }
    if (btnTxt) {
        btnTxt.textContent = busText('bus_trust_about_times', {
            en: 'About times',
            nl: 'Over de tijden',
            el: busT('bus_trust_about_times', 'Για τις ώρες'),
        });
    }
    if (btn) {
        btn.title = tip;
        btn.setAttribute('aria-label', `${tip} ${openHint}`);
    }

    const doneBtn = document.getElementById('bus-trust-dialog-done');
    if (doneBtn) doneBtn.textContent = busUiString('btnDone');

    document.querySelectorAll('.bus-trust-dialog__close').forEach((el) => {
        el.setAttribute('aria-label', busText('bus_trust_dialog_close', {
            en: 'Close',
            nl: 'Sluiten',
            el: busT('bus_trust_dialog_close', 'Κλείσιμο'),
        }));
    });
}

function refreshBusTrustBanner() {
    refreshBusTrustUi();
}

function busInitTrustInfoDialog() {
    const dialog = document.getElementById('bus-trust-info-dialog');
    const btn = document.getElementById('bus-trust-info-open');
    if (!dialog || !btn) return;
    const close = () => {
        if (typeof dialog.close === 'function') dialog.close();
    };
    const open = () => {
        busCloseTripChooserDialog();
        refreshBusTrustUi();
        if (typeof dialog.showModal === 'function') dialog.showModal();
    };
    btn.addEventListener('click', open);
    dialog.querySelectorAll('.bus-trust-dialog__close, .bus-trust-dialog__done').forEach((b) => {
        b.addEventListener('click', close);
    });
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) close();
    });
}

function busStopLabel(stopKey) {
    const key = String(stopKey || '').trim().toLowerCase();
    if (!key) return '';
    if (key === 'highway_bakery') {
        return busText('stop_highway_bakery', {
            en: 'Highway stop (bakery)',
            nl: 'Hoofdweg (bij de bakker)',
            el: busT('bus_stop_highway_bakery', 'Κεντρικός δρόμος'),
        });
    }
    if (key === 'village_butcher') {
        return busText('stop_village_butcher', {
            en: 'Village stop (butcher)',
            nl: 'Dorp/kustweg (bij de slager)',
            el: busT('bus_stop_village_butcher', 'Κέντρο/παραλία'),
        });
    }
    // Unknown: show raw key
    return key;
}

function busDaysLabel(daysValue) {
    const raw = String(daysValue || '').trim();
    if (!raw) return '';

    const key = raw.toLowerCase();
    // Huidige sheet: weekdays | daily | weekend | saturday
    if (key === 'daily') {
        return busText('runs_daily', { en: 'Daily', nl: 'Dagelijks', el: 'Καθημερινά' });
    }
    if (key === 'weekdays') {
        return busText('runs_weekdays', { en: 'Weekdays', nl: 'Doordeweeks', el: 'Δευ–Παρ' });
    }
    if (key === 'weekend') {
        return busText('runs_weekend', { en: 'Weekend', nl: 'Weekend', el: 'Σαβ–Κυρ' });
    }
    if (key === 'saturday' || key === 'sat') {
        return busText('runs_saturday', { en: 'Saturday', nl: 'Zaterdag', el: 'Σάββατο' });
    }
    // Legacy patronen
    if (raw === '1-7') {
        return busText('runs_daily', { en: 'Daily', nl: 'Dagelijks', el: 'Καθημερινά' });
    }
    if (raw === '1-5') {
        return busText('runs_mon_fri', { en: 'Mon–Fri', nl: 'Ma–Vr', el: 'Δευ–Παρ' });
    }
    if (raw === '1-6') {
        return busText('runs_mon_sat', { en: 'Mon–Sat', nl: 'Ma–Za', el: 'Δευ–Σαβ' });
    }
    if (raw === '7') {
        return busText('runs_sun', { en: 'Sun', nl: 'Zo', el: 'Κυρ' });
    }

    return raw;
}

function busFrequencyLabel(freqValue) {
    const raw = String(freqValue || '').trim();
    if (!raw) return '';

    // Normalize a few common Dutch values used in the sheet
    const v = raw.toLowerCase();
    if (v === 'dagelijks') return busText('freq_daily', { en: 'Daily', nl: 'Dagelijks', el: 'Καθημερινά' });
    if (v === 'ma-vr' || v === 'ma–vr') return busText('freq_mon_fri', { en: 'Mon–Fri', nl: 'Ma–Vr', el: 'Δευ–Παρ' });
    if (v === 'ma-za' || v === 'ma–za') return busText('freq_mon_sat', { en: 'Mon–Sat', nl: 'Ma–Za', el: 'Δευ–Σαβ' });
    if (v === 'zo' || v === 'zondag') return busText('freq_sun', { en: 'Sun', nl: 'Zo', el: 'Κυρ' });
    if (v === 'za' || v === 'zat' || v === 'zaterdag' || v === 'saturday') {
        return busText('freq_saturday', { en: 'Saturday', nl: 'Zaterdag', el: 'Σάββατο' });
    }

    // Fallback: show as-is
    return raw;
}

/** Font Awesome (solid) icoon voor patronen uit de sheet — Daily / Mon–Fri / weekend / Saturday. */
function busScheduleFaIconClass(pattern) {
    const p = String(pattern || '').toLowerCase();
    if (p === 'daily') return 'fa-arrows-rotate';
    if (p === 'weekdays') return 'fa-briefcase';
    if (p === 'weekend') return 'fa-umbrella-beach';
    if (p === 'saturday') return 'fa-calendar-day';
    return '';
}

function busScheduleGlyphIconHtml(pattern) {
    const cls = busScheduleFaIconClass(pattern);
    if (!cls) return '';
    return `<span class="bus-sched-icon" aria-hidden="true"><i class="fa-solid ${cls}" aria-hidden="true"></i></span>`;
}

/** Normalises sheet `days` to a badge pattern slug, or '' when unknown/custom. */
function busNormalizeSchedulePattern(daysRaw) {
    const raw = String(daysRaw || '').trim();
    const key = raw.toLowerCase();
    if (key === 'daily' || raw === '1-7') return 'daily';
    if (key === 'weekdays' || raw === '1-5') return 'weekdays';
    if (key === 'weekend') return 'weekend';
    if (key === 'saturday' || key === 'sat') return 'saturday';
    if (raw === '1-6') return 'mon_sat';
    if (raw === '7') return 'sun';
    return '';
}

function busScheduleShortLabel(pattern) {
    switch (pattern) {
        case 'daily':
            return busText('runs_short_daily', { en: 'Daily', nl: 'Dagelijks', el: 'Καθημερινά' });
        case 'weekdays':
            return busText('runs_short_weekdays', { en: 'Mon–Fri', nl: 'Ma–vr', el: 'Δευ–Παρ' });
        case 'weekend':
            return busText('runs_short_weekend', { en: 'Sat–Sun', nl: 'Za–zo', el: 'Σαβ–Κυρ' });
        case 'saturday':
            return busText('runs_short_saturday', { en: 'Saturdays', nl: 'Alleen za', el: 'Σάββατα' });
        case 'mon_sat':
            return busText('runs_short_mon_sat', { en: 'Mon–Sat', nl: 'Ma–za', el: 'Δευ–Σαβ' });
        case 'sun':
            return busText('runs_short_sun', { en: 'Sundays', nl: 'Alleen zo', el: 'Κυριακές' });
        default:
            return '';
    }
}

function busScheduleLongPlain(pattern) {
    switch (pattern) {
        case 'daily':
            return busText('sched_plain_daily', {
                en: 'Every day',
                nl: 'Elke dag',
                el: 'Κάθε μέρα',
            });
        case 'weekdays':
            return busText('sched_plain_weekdays', {
                en: 'Mon to Fri',
                nl: 'Maandag t/m vrijdag',
                el: 'Δευτέρα έως Παρασκευή',
            });
        case 'weekend':
            return busText('sched_plain_weekend', {
                en: 'Saturday and Sunday',
                nl: 'Zaterdag en zondag',
                el: 'Σάββατο και Κυριακή',
            });
        case 'saturday':
            return busText('sched_plain_saturday', {
                en: 'Saturdays only',
                nl: 'Alleen op zaterdag',
                el: 'Μόνο τα Σάββατα',
            });
        case 'mon_sat':
            return busText('sched_plain_mon_sat', {
                en: 'Monday to Saturday',
                nl: 'Maandag t/m zaterdag',
                el: 'Δευτέρα έως Σάββατο',
            });
        case 'sun':
            return busText('sched_plain_sun', {
                en: 'Sundays only',
                nl: 'Alleen op zondag',
                el: 'Μόνο τις Κυριακές',
            });
        default:
            return '';
    }
}

/** Extra kolom frequency alleen als het geen dubbel is van dagpatroon. */
function busScheduleFqAddsInfo(pattern, daysRaw, frequency, longPlain) {
    const fqDisp = String(busFrequencyLabel(frequency) || '').trim();
    if (!fqDisp) return '';
    const short = busScheduleShortLabel(pattern);
    if (short && busFold(fqDisp) === busFold(short)) return '';
    if (longPlain && busFold(fqDisp) === busFold(longPlain)) return '';
    const dayL = String(busDaysLabel(daysRaw) || '').trim();
    if (dayL && busFold(fqDisp) === busFold(dayL)) return '';
    return fqDisp;
}

/** Platte beschrijving (aria, kopiëren): volledige zin waar mogelijk. */
function busScheduleDetailPlain(days, frequency) {
    const pattern = busNormalizeSchedulePattern(days);
    if (!pattern) {
        const dayL = busDaysLabel(days);
        const fqL = busFrequencyLabel(frequency);
        return [dayL, fqL].filter(Boolean).join(' · ') || '—';
    }
    const long = busScheduleLongPlain(pattern);
    const extra = busScheduleFqAddsInfo(pattern, days, frequency, long);
    return extra ? `${long} · ${extra}` : long;
}

/** Visueel: alleen pictogram bij de bestemming; legenda verklaart. Optioneel · extra kolom frequency. */
function busScheduleDetailHtml(days, frequency) {
    const pattern = busNormalizeSchedulePattern(days);
    if (!pattern) {
        return busEscapeHtml(busScheduleDetailPlain(days, frequency));
    }
    const tooltip = busScheduleDetailPlain(days, frequency);
    const extraFq = busScheduleFqAddsInfo(pattern, days, frequency, busScheduleLongPlain(pattern));
    const glyph = busScheduleGlyphIconHtml(pattern);
    let inner = glyph;
    if (extraFq) {
        if (glyph) {
            inner += `<span class="bus-runs-caption__sep" aria-hidden="true">\u00A0·\u00A0</span>`;
        }
        inner += `<span class="bus-runs-caption__extra">${busEscapeHtml(extraFq)}</span>`;
    }
    if (!inner) {
        return busEscapeHtml(busScheduleDetailPlain(days, frequency));
    }
    const titleEscaped = busEscapeHtml(tooltip);
    return `<span class="bus-runs-caption" aria-hidden="true" title="${titleEscaped}">${inner}</span>`;
}

function busOriginKalaNera() {
    return busText('bus_origin_kala_nera', {
        en: 'Kala Nera',
        nl: 'Kala Nera',
        el: busT('bus_origin_kala_nera', 'Καλά Νερά'),
    });
}

/** Regel naast TODAY: alleen vertrekplaats — bestemming staat al in picker + hero (geen dubbele «naar …»). */
function busRouteSummaryLine(_dir) {
    const tpl = busText('bus_route_origin_only', {
        en: 'From {origin}',
        nl: 'Van {origin}',
        el: busT('bus_route_origin_only', 'Από {origin}'),
    });
    return tpl.replace('{origin}', busOriginKalaNera());
}

/** Welke lijnbeschrijving hoort bij gekozen bestemming (Volos = geen extra hint). */
function busLineHintKey(dir) {
    const d = String(dir || '').toLowerCase();
    if (['milies', 'vyzitsa', 'pinakates'].includes(d)) return 'berg';
    if (d === 'afissos' || d === 'neochori') return 'coast';
    if (['siki', 'promiri', 'katigiorgis'].includes(d)) return 'south_east';
    if (['argalasti', 'milina', 'platanias', 'trikeri'].includes(d)) return 'south';
    return '';
}

function busLineHintText(dir) {
    const key = busLineHintKey(dir);
    if (!key) return '';
    const lines = {
        berg: {
            en: 'Mountain line — daily, village centre stops.',
            nl: 'Berglijn — dagelijks, halte in het dorpscentrum.',
            el: '',
        },
        coast: {
            en: 'Coast line — daily, ideal for beaches.',
            nl: 'Kustlijn — dagelijks, geschikt voor stranden.',
            el: '',
        },
        south: {
            en: 'South line — daily.',
            nl: 'Zuidlijn — dagelijks.',
            el: '',
        },
        south_east: {
            en: 'South line (east) — Mon–Fri.',
            nl: 'Zuidlijn (oost) — ma–vr.',
            el: '',
        },
    };
    const m = lines[key];
    if (!m) return '';
    const k = `bus_line_${key}`;
    return busText(k, { en: m.en, nl: m.nl, el: busT(k, m.el) });
}

function busUpdateRouteSubtitle(dir) {
    const el = document.getElementById('bus-route');
    if (el) el.textContent = busRouteSummaryLine(dir);
    const hintEl = document.getElementById('bus-line-hint');
    if (hintEl) {
        const hint = busLineHintText(dir);
        hintEl.textContent = hint;
        hintEl.hidden = !hint;
    }
}

function busScheduleSlotKey(dir, dayOffset) {
    return `${dir}:${busScheduleTargetYmd(dayOffset)}`;
}

/** Verschil in kalenderdagen tussen twee YYYY-MM-DD (Gregoriaans, UTC-middag niet nodig — alleen datum). */
function busGregorianYmdDiffDays(fromYmd, toYmd) {
    const parse = (ymd) => {
        const p = String(ymd || '').split('-').map(Number);
        if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return NaN;
        return Date.UTC(p[0], p[1] - 1, p[2]);
    };
    const a = parse(fromYmd);
    const b = parse(toYmd);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
    return Math.round((b - a) / 86400000);
}

/** Offset 0..6 van gekozen datum t.o.v. Athene-vandaag (zelfde referentie als day strip). */
function busDayOffsetFromPickedYmd(pickedYmd) {
    const today = busNowAthensParts().ymd;
    const diff = busGregorianYmdDiffDays(today, pickedYmd);
    if (!Number.isFinite(diff)) return 0;
    return busClampDayOffset(diff);
}

/** Instant for Athens calendar day = today + offset (0..6), from today's Athens ymd. */
function busAthensTargetInstant(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    const today = busNowAthensParts();
    const [y, m, d] = today.ymd.split('-').map(Number);
    const ms = Date.UTC(y, m - 1, d, 12, 0, 0) + off * 86400000;
    return new Date(ms);
}

function busAthensTargetLabels(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    const inst = busAthensTargetInstant(off);
    const loc = busLang() === 'el' ? 'el-GR' : 'en-GB';
    const weekday = new Intl.DateTimeFormat(loc, { timeZone: 'Europe/Athens', weekday: 'short' }).format(inst);
    const dayMonthCompact = new Intl.DateTimeFormat(loc, { timeZone: 'Europe/Athens', day: 'numeric', month: 'short' }).format(inst);
    const monthTitleFmt = busLang() === 'el' ? 'long' : 'short';
    const dayMonthTitle = new Intl.DateTimeFormat(loc, { timeZone: 'Europe/Athens', day: 'numeric', month: monthTitleFmt }).format(inst);
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Athens',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(inst);
    const map = {};
    parts.forEach(p => { if (p.type !== 'literal') map[p.type] = p.value; });
    const ymd = `${map.year}-${map.month}-${map.day}`;
    return { weekday, dayMonthCompact, dayMonthTitle, ymd, inst };
}

function busHeadingPrimaryLine(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    if (off === 0) {
        return busText('bus_heading_today', {
            en: 'TODAY',
            nl: 'VANDAAG',
            el: busT('bus_heading_today', 'ΣΗΜΕΡΑ'),
        });
    }
    if (off === 1) {
        return busText('bus_heading_tomorrow_upper', {
            en: 'TOMORROW',
            nl: 'MORGEN',
            el: busT('bus_heading_tomorrow_upper', 'ΑΎΡΙΟ'),
        });
    }
    const { weekday, dayMonthTitle } = busAthensTargetLabels(off);
    const tpl = busText('bus_heading_weekday_date', {
        en: '{weekday} {date}',
        nl: '{weekday} {date}',
        el: busT('bus_heading_weekday_date', '{weekday} {date}'),
    });
    return tpl.replace('{weekday}', weekday).replace('{date}', dayMonthTitle);
}

/** Korte datumtekst voor de compacte filterbalk (niet in ALL CAPS). */
function busFilterSummaryDatePhrase(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    if (off === 0) {
        return busText('bus_filter_summary_today', {
            en: 'Today',
            nl: 'Vandaag',
            el: busT('bus_filter_summary_today', 'Σήμερα'),
        });
    }
    if (off === 1) {
        return busText('bus_filter_summary_tomorrow', {
            en: 'Tomorrow',
            nl: 'Morgen',
            el: busT('bus_filter_summary_tomorrow', 'Αύριο'),
        });
    }
    const { weekday, dayMonthTitle } = busAthensTargetLabels(off);
    return `${weekday} ${dayMonthTitle}`;
}

function busFullTimetableTitle(dayOffset) {
    const off = busClampDayOffset(dayOffset);
    if (off === 0) {
        return busText('bus_full_title_today', {
            en: 'Departures today',
            nl: 'Vertrektijden vandaag',
            el: busT('bus_full_title_today', 'Αναχωρήσεις σήμερα'),
        });
    }
    const { weekday, dayMonthTitle } = busAthensTargetLabels(off);
    const dateStr = `${weekday} ${dayMonthTitle}`;
    const tpl = busText('bus_full_title_date', {
        en: 'Departures · {date}',
        nl: 'Vertrektijden · {date}',
        el: busT('bus_full_title_date', 'Αναχωρήσεις · {date}'),
    });
    return tpl.replace('{date}', dateStr);
}

/** Dagdeel voor tijdvak-koppen in de volledige tijdlijn. */
function busTimeBandForDeparture(rawDep) {
    const mins = busParseHHMMToMinutes(String(rawDep || '').trim());
    if (mins === null) return 'morning';
    if (mins < 5 * 60) return 'night';
    if (mins < 12 * 60) return 'morning';
    if (mins < 18 * 60) return 'midday';
    return 'evening';
}

function busTimeBandForNowAthens() {
    const nowParts = busNowAthensParts();
    const hm = nowParts && nowParts.hm ? nowParts.hm : '';
    if (!hm) return 'all';
    return busTimeBandForDeparture(hm);
}

function busTimeBandAnchorId(bandKey) {
    return `bus-timeband-${String(bandKey || '').toLowerCase()}`;
}

function busTimelineTimeSectionHtml(bandKey, isNow = false) {
    const titles = { morning: 'timeBandMorning', midday: 'timeBandMidday', evening: 'timeBandEvening', night: 'timeBandNight' };
    const ranges = { morning: 'timeBandMorningRange', midday: 'timeBandMiddayRange', evening: 'timeBandEveningRange', night: 'timeBandNightRange' };
    const tk = titles[bandKey];
    const rk = ranges[bandKey];
    if (!tk || !rk) return '';
    const anchorId = busEscapeHtml(busTimeBandAnchorId(bandKey));
    const titlePlain = busUiString(tk);
    const rangePlain = busUiString(rk);
    const sectionAria = busEscapeHtml(`${titlePlain} · ${rangePlain}`);
    const title = busEscapeHtml(titlePlain);
    const range = busEscapeHtml(rangePlain);
    return `<li class="bus-timeline__section${isNow ? ' bus-timeline__section--now' : ''}" id="${anchorId}" aria-label="${sectionAria}"><div class="bus-timeline__section-head" aria-hidden="true"><span class="bus-timeline__section-title">${title}</span><span class="bus-timeline__section-range">${range}</span></div></li>`;
}

function busTimelineTimeBandAllLabel() {
    return busText('bus_timeline_timeband_all', {
        en: 'All',
        nl: 'Alles',
        el: busT('bus_timeline_timeband_all', 'Όλα'),
    });
}

function busTimelineTimeBandNavLabel() {
    return busText('bus_timeline_timeband_nav', {
        en: 'Filter by time of day',
        nl: 'Filter op dagdeel',
        el: busT('bus_timeline_timeband_nav', 'Φίλτρο ανά ώρα ημέρας'),
    });
}

function busTimelineBandDisabledTitle(bandKey) {
    const titles = { morning: 'timeBandMorning', midday: 'timeBandMidday', evening: 'timeBandEvening', night: 'timeBandNight' };
    const name = titles[bandKey] ? busUiString(titles[bandKey]) : String(bandKey || '');
    return busText('bus_timeline_timeband_none', {
        en: `No departures in ${name}`,
        nl: `Geen ritten in ${name}`,
        el: busT('bus_timeline_timeband_none', 'Δεν υπάρχουν δρομολόγια σε αυτό το διάστημα'),
    });
}

function busTimelineJumpbarHtml(timeBandCounts, activeBandKey, { isAuto } = {}) {
    const titles = { morning: 'timeBandMorning', midday: 'timeBandMidday', evening: 'timeBandEvening', night: 'timeBandNight' };
    const allLabel = busEscapeHtml(busTimelineTimeBandAllLabel());
    const aria = busEscapeHtml(busTimelineTimeBandNavLabel());
    const active = String(activeBandKey || 'all');

    const allActive = active === 'all';
    const allPressed = allActive ? 'true' : 'false';
    const allClass = `bus-timeline-jumpbar__btn${allActive ? ' is-active' : ''}`;

    const counts = (timeBandCounts && typeof timeBandCounts === 'object') ? timeBandCounts : null;
    const bandOrder = ['night', 'morning', 'midday', 'evening'];
    const hasAnyBands = counts ? bandOrder.some((k) => (counts[k] || 0) > 0) : true;
    if (!hasAnyBands) return '';

    const allBtnHtml = `<button type="button" class="${allClass}" aria-pressed="${allPressed}" data-bus-band="all">${allLabel}</button>`;
    const bandBtnHtml = bandOrder.map((bandKey) => {
            const tk = titles[bandKey];
            const labelPlain = tk ? busUiString(tk) : String(bandKey);
            const label = busEscapeHtml(labelPlain);
            const isActive = active === String(bandKey);
            const pressed = isActive ? 'true' : 'false';
            const cls = `bus-timeline-jumpbar__btn${isActive ? ' is-active' : ''}`;
            const n = counts ? (counts[bandKey] || 0) : 1;
            const disabled = n <= 0;
            const disabledAttr = disabled ? ' disabled aria-disabled="true"' : '';
            const disabledTitle = disabled ? ` title="${busEscapeHtml(busTimelineBandDisabledTitle(bandKey))}"` : '';
            const autoIco = '';
            const autoTitle = (isAuto && isActive) ? ` title="${busEscapeHtml(busText('bus_timeline_timeband_auto', { en: 'Auto (based on current time)', nl: 'Auto (op basis van huidige tijd)', el: busT('bus_timeline_timeband_auto', 'Αυτόματα (με βάση την ώρα)') }))}"` : '';
            const titleAttr = disabled ? disabledTitle : autoTitle;
            return `<button type="button" class="${cls}" aria-pressed="${pressed}" data-bus-band="${busEscapeHtml(String(bandKey))}"${disabledAttr}${titleAttr}>${autoIco}${label}</button>`;
        }).join('');

    // Segmented UI (B): always render, but CSS can switch to menu-only on very small screens.
    const idxMap = { all: 0, night: 1, morning: 2, midday: 3, evening: 4 };
    const activeIdx = (idxMap[active] != null) ? idxMap[active] : 0;
    const segButtons = `${allBtnHtml}${bandBtnHtml}`;
    const segmented = `<div class="bus-timeline-jumpbar bus-timeband-seg" role="group" aria-label="${aria}" data-bus-band-auto="${isAuto ? '1' : '0'}" style="--active-idx:${activeIdx}"><span class="bus-timeband-seg__thumb" aria-hidden="true"></span>${segButtons}</div>`;

    // Menu UI (D): shown on very small screens via CSS. Uses the same band buttons for consistency.
    const menuLblPlain = active === 'all' ? busTimelineTimeBandAllLabel() : (titles[active] ? busUiString(titles[active]) : active);
    const menuLbl = busEscapeHtml(menuLblPlain);
    const menuOpenAria = busEscapeHtml(busText('bus_timeband_menu_open', {
        en: 'Choose time of day filter',
        nl: 'Kies dagdeel-filter',
        el: busT('bus_timeband_menu_open', 'Επιλογή φίλτρου ώρας ημέρας'),
    }));
    const menuOpen = `<button type="button" class="bus-timeband-menu__open" aria-haspopup="dialog" aria-controls="bus-timeband-menu-dialog" aria-label="${menuOpenAria}"><span class="bus-timeband-menu__open-label">${menuLbl}</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>`;
    const menuItems = [
        `<button type="button" class="bus-timeband-menu__item${allActive ? ' is-active' : ''}" data-bus-band="all"${allActive ? ' aria-current="true"' : ''}>${allLabel}</button>`,
        ...bandOrder.map((bandKey) => {
            const tk = titles[bandKey];
            const labelPlain = tk ? busUiString(tk) : String(bandKey);
            const label = busEscapeHtml(labelPlain);
            const isActive = active === String(bandKey);
            const n = counts ? (counts[bandKey] || 0) : 1;
            const disabled = n <= 0;
            const disabledAttr = disabled ? ' disabled aria-disabled="true"' : '';
            const disabledTitle = disabled ? ` title="${busEscapeHtml(busTimelineBandDisabledTitle(bandKey))}"` : '';
            const autoIco = '';
            const autoTitle = (isAuto && isActive) ? ` title="${busEscapeHtml(busText('bus_timeline_timeband_auto', { en: 'Auto (based on current time)', nl: 'Auto (op basis van huidige tijd)', el: busT('bus_timeline_timeband_auto', 'Αυτόματα (με βάση την ώρα)') }))}"` : '';
            const titleAttr = disabled ? disabledTitle : autoTitle;
            return `<button type="button" class="bus-timeband-menu__item${isActive ? ' is-active' : ''}" data-bus-band="${busEscapeHtml(String(bandKey))}"${disabledAttr}${titleAttr}${isActive ? ' aria-current="true"' : ''}>${autoIco}${label}</button>`;
        })
    ].join('');
    const menuDialog = `<dialog id="bus-timeband-menu-dialog" class="bus-timeband-menu__dialog" aria-label="${aria}"><div class="bus-timeband-menu__sheet">${menuItems}</div></dialog>`;

    return `<div class="bus-timeband-ui">${segmented}${menuOpen}${menuDialog}</div>`;
}

function busDirLabel(dir) {
    const key = String(dir || '').toLowerCase();
    const row = BUS_DIR_LABELS[key];
    if (!row) return dir;
    return busLang() === 'el' ? row.el : row.en;
}

/**
 * Sheet «origin» is usually the stop in Kala Nera — treat as repeated so we can show destination only.
 * Latin / Greek spellings; empty origin → default stop.
 */
function busIsKalaNeraOrigin(bus) {
    const raw = String(bus && bus.origin || '').trim();
    if (!raw) return true;
    const compact = busFold(raw).replace(/\s+/g, '');
    if (compact === 'kalanera' || (compact.includes('kala') && compact.includes('nera'))) return true;
    if (/καλ/.test(raw) && /νερ/.test(raw)) return true;
    return false;
}

/**
 * Primary direction line for timetable rows — destination only when origin is the Kala Nera stop.
 */
function busTripDestinationLine(bus) {
    const dest = String(bus && bus.destination || '').trim();
    const origin = String(bus && bus.origin || '').trim();
    if (busIsKalaNeraOrigin(bus)) {
        return dest || origin || '—';
    }
    if (origin && dest) return `${origin} ➔ ${dest}`;
    return dest || origin || '—';
}

function busFullTimetableOriginNoteText() {
    return busText('bus_full_timetable_origin', {
        en: 'Departures · Kala Nera stop',
        nl: 'Vertrek · halte Kala Nera',
        el: busT('bus_full_timetable_origin', 'Από στάση Καλά Νερά'),
    });
}

/** Per sheet-row: weekdays label + frequency label; merged splits when these differ between destinations */
function busComputeRunsMeta(rows, routeDirKey) {
    if (!rows || rows.length === 0) return null;
    const routeDir = String(routeDirKey || '').toLowerCase();
    const segments = rows.map((r) => {
        const d = String(r.dir || '').trim().toLowerCase();
        const label = String(r.destination || '').trim() || busDirLabel(d) || '';
        const detailPlain = busScheduleDetailPlain(r.days, r.frequency);
        const detailHtml = busScheduleDetailHtml(r.days, r.frequency);
        const sortPri = d === routeDir ? 0 : (d ? 1 : 2);
        return { label: label || '—', detailPlain, detailHtml, sortPri, d };
    }).sort((a, b) => {
        if (a.sortPri !== b.sortPri) return a.sortPri - b.sortPri;
        return String(a.label).localeCompare(String(b.label), undefined, { sensitivity: 'base' });
    });
    return { segments };
}

/**
 * destination_also (Also: …) lists extra passenger stops served on the same departure as the primary row —
 * repeat the same Runs detail for each listed place (sheet seldom has separate rows per Via-stop).
 */
function busExpandRunsMetaWithAlsoStops(bus, meta) {
    if (!meta || !meta.segments || !meta.segments.length) return meta;
    const alsoRaw = String(bus.destination_also || '').trim();
    if (!alsoRaw) return meta;

    const firstDetailNorm = String(meta.segments[0].detailPlain || '').trim();
    const allSegmentsSameFreq = meta.segments.every(
        (s) => String(s.detailPlain || '').trim() === firstDetailNorm
    );
    if (!(meta.segments.length === 1 || allSegmentsSameFreq)) return meta;

    const templatePlain = meta.segments[0].detailPlain;
    const detailTemplate = templatePlain ? String(templatePlain).trim() : '—';
    const templateHtml = meta.segments[0].detailHtml;

    const seenLabels = new Set();
    meta.segments.forEach((s) => {
        seenLabels.add(busFold(s.label || ''));
    });
    seenLabels.add(busFold(busTripDestinationLine(bus)));

    const extraSegs = [];
    alsoRaw.split(/[,;|]/).forEach((chunk) => {
        let lab = chunk.trim().replace(/^also\s*[:\uff1a]/i, '').trim();
        if (!lab) return;
        lab = lab.replace(/^επίσης\s*[:\uff1a]\s*/i, '').trim();
        const fk = busFold(lab);
        if (!fk || seenLabels.has(fk)) return;
        seenLabels.add(fk);
        extraSegs.push({
            label: lab,
            detailPlain: detailTemplate,
            detailHtml: templateHtml != null ? templateHtml : busEscapeHtml(detailTemplate),
            sortPri: 3,
            d: '',
        });
    });

    if (!extraSegs.length) return meta;

    const segments = [...meta.segments, ...extraSegs].sort((a, b) => {
        if ((a.sortPri ?? 99) !== (b.sortPri ?? 99)) return (a.sortPri ?? 99) - (b.sortPri ?? 99);
        return String(a.label).localeCompare(String(b.label), undefined, { sensitivity: 'base' });
    });

    return { segments };
}

function busResolveRunsMeta(bus, routeDirKey) {
    let meta = bus.runs_meta || busComputeRunsMeta([bus], routeDirKey);
    return busExpandRunsMetaWithAlsoStops(bus, meta);
}

/**
 * Elk {label, detailPlain, detailHtml} uit sheet-segmenten + Also-uitbreiding; dedupe op genormaliseerde naam.
 */
function busUnifiedDestinationsList(bus, routeDirKey) {
    const meta = busResolveRunsMeta(bus, routeDirKey);
    const segs = meta && meta.segments && meta.segments.length ? meta.segments : [];

    const map = new Map();
    for (const s of segs) {
        const lab = String(s.label || '').trim();
        const fk = busFold(lab);
        if (!fk) continue;
        const detailPlain = String(s.detailPlain || s.detail || '').trim() || '—';
        const detailHtml = s.detailHtml != null ? s.detailHtml : busEscapeHtml(detailPlain);
        if (!map.has(fk)) map.set(fk, { label: lab, detailPlain, detailHtml });
    }

    let list = [...map.values()];
    if (!list.length) {
        const p = String(busTripDestinationLine(bus)).trim();
        const detailPlain = busScheduleDetailPlain(bus.days, bus.frequency);
        const detailHtml = busScheduleDetailHtml(bus.days, bus.frequency);
        list = [{ label: p || '—', detailPlain, detailHtml }];
    }

    return list;
}

/** Platte tekst (aria-label, kopie): alleen bestemmingsnamen; rooster is al gefilterd op gekozen dag. */
function busUnifiedDestinationsPlain(bus, routeDirKey) {
    const list = busUnifiedDestinationsList(bus, routeDirKey);
    return list.map(({ label }) => String(label || '').trim()).filter(Boolean).join(' · ');
}

/** Bestemmingen als doorlopende tekst (geen pills, geen frequentie — dagfilter dekt dat al). */
function busUnifiedDestinationsHtml(bus, routeDirKey) {
    const list = busUnifiedDestinationsList(bus, routeDirKey);
    if (!list.length) return '';
    const labels = list.map(({ label }) => busEscapeHtml(label));
    return labels
        .map((esc, i) => {
            if (i === labels.length - 1) return `<span class="bus-route-compact-unit">${esc}</span>`;
            return `<span class="bus-route-compact-unit">${esc}<span class="bus-route-compact-sep" aria-hidden="true">\u00A0· </span></span>`;
        })
        .join('');
}

/**
 * Geconsolideerde sheet-rij: zet primary destination + Also:-lijst op basis van gekozen `routeDir`.
 * Rijen zonder dirs_served blijven ongewijzigd (legacy / n8n-expand).
 * Rijen waar routeDir niet in dirs_served zit worden weggefilterd (n8n zou ze al moeten weglaten).
 */
function busApplyConsolidatedList(buses, routeDir) {
    const key = String(routeDir || '').toLowerCase();
    if (!buses || !buses.length) return [];
    const out = [];
    for (const b of buses) {
        const slugs = b.dirs_served && b.dirs_served.length ? b.dirs_served : null;
        if (!slugs) {
            out.push(b);
            continue;
        }
        if (!slugs.includes(key)) continue;
        const primaryDest = busDirLabel(key);
        const alsoLabels = slugs.filter(d => d !== key).map(d => busDirLabel(d)).filter(Boolean);
        const alsoUnique = [...new Set(alsoLabels)].filter(l => l !== primaryDest);
        out.push({
            ...b,
            dir: key,
            destination: primaryDest,
            destination_also: alsoUnique.join(', '),
        });
    }
    return out;
}

function busLowFreqNoticeText() {
    return busText('bus_low_freq', {
        en: 'Check return times with the driver',
        nl: 'Controleer terugreis bij de chauffeur',
        el: busT('bus_low_freq', 'Ρωτήστε τον οδηγό για επιστροφή'),
    });
}

/** count: aantal grijze laadbalken; het blok "volgende bus" krijgt er één (anders verspringt de pagina, CLS). */
function busRenderSkeleton(container, count = 3) {
    if (!container) return;
    container.innerHTML = '<div class="bus-skeleton" aria-hidden="true"></div>'.repeat(count);
}

function busRenderError(container, retryBtn) {
    if (!container) return;
    container.innerHTML = `<div class="bus-error">${busT('bus_unavailable', 'Timetable currently unavailable.')}</div>`;
    if (retryBtn) retryBtn.hidden = false;
}

function busRenderEmpty(container, dayOffset = 0, routeDir = '') {
    if (!container) return;
    const off = busClampDayOffset(dayOffset);
    const msg = off === 0
        ? busT('bus_today_none', 'No more buses for today.')
        : busText('bus_day_none', {
            en: 'No departures on this day.',
            nl: 'Geen ritten op deze dag.',
            el: busT('bus_day_none', 'Δεν υπάρχουν δρομολόγια αυτή την ημέρα.'),
        });
    container.innerHTML = `<div class="bus-empty">${busEscapeHtml(msg)}</div>`;
    if (off === 0 && routeDir) busAppendFirstNextDay(container, routeDir);
}

/** "Eerste bus morgen: 6:15" onder de lege melding; zoekt tot 7 dagen vooruit (bv. na het weekend). */
async function busAppendFirstNextDay(container, routeDir) {
    try {
        const bundle = await loadBusScheduleRawBundle();
        if (!bundle || !Array.isArray(bundle.rows)) return;
        const box = container.querySelector('.bus-empty');
        if (!box || box.querySelector('.bus-empty__next')) return;
        for (let d = 1; d <= Math.min(7, BUS_DAY_OFFSET_MAX); d += 1) {
            const items = busFilterRawRowsToResponse(bundle.rows, routeDir, d).items;
            const first = items.map((r) => busPadTime(busDepTimeRaw(r))).find(Boolean);
            if (!first) continue;
            let when;
            if (d === 1) {
                when = busText('bus_first_tomorrow', { en: 'First bus tomorrow', nl: 'Eerste bus morgen', el: busT('bus_first_tomorrow', 'Πρώτο λεωφορείο αύριο') });
            } else {
                const ymd = busScheduleTargetYmd(d);
                const [y, m, dd] = ymd.split('-').map(Number);
                const locale = currentLang === 'el' ? 'el-GR' : 'en-GB';
                const day = new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' });
                when = busText('bus_first_on_day', { en: 'First bus on {day}', nl: 'Eerste bus op {day}', el: busT('bus_first_on_day', 'Πρώτο λεωφορείο: {day}') }).replace('{day}', day);
            }
            const p = document.createElement('p');
            p.className = 'bus-empty__next';
            p.innerHTML = `${busEscapeHtml(when)} <strong>${busEscapeHtml(first)}</strong>`;
            box.appendChild(p);
            return;
        }
    } catch { /* stil: de lege melding blijft gewoon staan */ }
}

function busEscapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/** 'json' = statisch /data/bus-schedule.json; 'webhook' = n8n fallback. */
function busClassifyDataSource(data) {
    const src = String((data && data.meta && data.meta.source) || '').toLowerCase();
    if (src === 'static-json' || src === 'json' || src === 'google-sheets' || src === 'dev-json') return 'json';
    return 'webhook';
}


function busSavedAtFromFetch(data) {
    const g = data && data.meta && data.meta.generatedAt;
    if (g) {
        const d = new Date(g);
        if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    return new Date().toISOString();
}

function busFormatLastUpdated(isoString, dataSource) {
    if (!isoString) return '';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    const isEl = (currentLang === 'el');
    const locale = isEl ? 'el-GR' : 'en-GB';
    const txt = d.toLocaleString(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const prefix = busT('bus_last_updated', 'Last updated');
    // 8c: gewone datum, zonder technische bronvermelding
    return `${prefix}: ${txt}`;
}

function busNormalizeItem(item) {
    // Accept either "stable API contract" OR raw sheet columns.
    const j = item && item.json ? item.json : item;
    const departure = busPadTime(busSheetField(j, ['time_kalanera', 'Time_KalaNera', 'departure', 'Departure', 'Time', 'Time_KalaNera_Departure'])
        || j.Time_KalaNera || j.departure || j.Departure || j.Time || j.Time_KalaNera_Departure || '');
    const origin = j.origin || j.Origin || 'Kala Nera';
    const destination = j.destination || j.Destination || j.Final || j.Arrival_Final || '';
    const arrival = j.arrival || j.Arrival || j.Arrival_Final || '';
    const note = (currentLang === 'el')
        ? (busSheetField(j, ['note_gr', 'Note_GR', 'note_el', 'Note_EL', 'Note']) ?? j.Note_GR ?? j.note_el ?? j.Note_EL ?? j.Note ?? '')
        : (busSheetField(j, ['note_en', 'Note_EN', 'note', 'Note']) ?? j.Note_EN ?? j.note_en ?? j.Note ?? '');
    const dir = j.dir || j.Direction || j.Route || '';
    const stop_kalanera = j.stop_kalanera || j.Stop_KalaNera || '';
    let days = busSheetField(j, ['days', 'Days']) ?? j.days ?? j.Days ?? '';
    let category = busSheetField(j, ['category', 'Category']) ?? j.category ?? j.Category ?? '';
    const categoryDaysJoined = j.CategoryDays || j.category_days;
    if ((!category || !days) && categoryDaysJoined != null && String(categoryDaysJoined).trim()) {
        const parts = String(categoryDaysJoined).split(/\s*[|/]\s*|\t+/);
        if (!category && parts[0]) category = parts[0].trim();
        if (!days && parts[1]) days = parts[1].trim();
    }
    const frequency = busSheetField(j, ['frequency', 'Frequency']) ?? j.frequency ?? j.Frequency ?? '';
    const trip_id = j.trip_id || j.Trip_ID || j.tripId || '';
    const slugCol = busSheetField(j, ['dirs_served', 'Dirs_Served']) ?? j.dirs_served ?? j.Dirs_Served;
    const nameCol = busSheetField(j, ['destinations_served', 'Destinations_Served']) ?? j.destinations_served ?? j.Destinations_Served;
    const slugStr = slugCol != null ? String(slugCol).trim() : '';
    const nameStr = nameCol != null ? String(nameCol).trim() : '';
    let dirs_served = slugStr ? busParseDirsServedField(slugCol) : [];
    if (!dirs_served.length && nameStr) dirs_served = busParseDirsServedField(nameCol);
    const route_name = busSheetField(j, ['route_name', 'Route_Name']) ?? j.route_name ?? j.Route_Name ?? '';
    const idRaw = busSheetField(j, ['id', 'ID']) ?? j.ID ?? j.id;
    const sheet_id = idRaw != null && idRaw !== '' ? String(idRaw) : '';
    return {
        departure,
        origin,
        destination,
        arrival,
        note,
        dir,
        stop_kalanera,
        days,
        frequency,
        trip_id,
        dirs_served,
        category,
        route_name,
        sheet_id,
    };
}

function busTripIdKey(raw) {
    const s = String(raw || '').trim();
    return s;
}

/**
 * Vouwt sheet-rijen met dezelfde Trip_ID samen tot één kaart (Kala Nera-perspectief).
 * Lege trip_id: rij blijft los staan (geen merge).
 */
function busMergeTripsByTripId(buses, routeDir) {
    if (!buses || buses.length === 0) return [];
    const dirKey = String(routeDir || '').toLowerCase();
    const withId = [];
    const withoutId = [];
    for (const b of buses) {
        if (busTripIdKey(b.trip_id)) withId.push(b);
        else withoutId.push(b);
    }
    const groups = new Map();
    for (const b of withId) {
        const k = busTripIdKey(b.trip_id);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(b);
    }
    const merged = [];
    for (const rows of groups.values()) {
        merged.push(busMergeTripGroup(rows, dirKey));
    }
    return busSortByDeparture([...merged, ...withoutId]);
}

function busMergeTripGroup(rows, dirKey) {
    if (!rows || rows.length === 0) return {};
    if (rows.length === 1) {
        const one = rows[0];
        const runs_meta = busComputeRunsMeta(rows, dirKey);
        return { ...one, destination_also: one.destination_also || '', runs_meta };
    }

    const sortedForPrimary = [...rows].sort((a, b) => {
        const am = String(a.dir || '').toLowerCase() === dirKey ? 0 : 1;
        const bm = String(b.dir || '').toLowerCase() === dirKey ? 0 : 1;
        return am - bm;
    });
    const primary = sortedForPrimary[0];

    const depVals = [...new Set(rows.map(r => String(r.departure || '').trim()).filter(Boolean))];
    const departure = depVals.length === 1 ? depVals[0] : String(primary.departure || '').trim();

    const seenDirs = [];
    const seenSet = new Set();
    for (const d of BUS_VALID_DIRS) {
        if (rows.some(r => String(r.dir || '').toLowerCase() === d) && !seenSet.has(d)) {
            seenSet.add(d);
            seenDirs.push(d);
        }
    }
    for (const r of rows) {
        const d = String(r.dir || '').toLowerCase();
        if (d && !seenSet.has(d)) {
            seenSet.add(d);
            seenDirs.push(d);
        }
    }

    const primaryDest = (String(primary.destination || '').trim())
        || busDirLabel(dirKey)
        || (seenDirs[0] ? busDirLabel(seenDirs[0]) : '');

    const alsoLabels = seenDirs
        .filter(d => d !== dirKey)
        .map(d => busDirLabel(d))
        .filter(Boolean);
    const alsoUnique = [...new Set(alsoLabels)].filter(l => l !== primaryDest);
    const destination_also = alsoUnique.join(', ');

    const daysVals = [...new Set(rows.map(r => String(r.days || '').trim()).filter(Boolean))];
    const days = daysVals.length === 1 ? daysVals[0] : primary.days;

    const stopVals = [...new Set(rows.map(r => String(r.stop_kalanera || '').trim()).filter(Boolean))];
    const stop_kalanera = stopVals.length === 1 ? stopVals[0] : primary.stop_kalanera;

    const arrVals = [...new Set(rows.map(r => String(r.arrival || '').trim()).filter(Boolean))];
    const arrival = arrVals.length === 1 ? arrVals[0] : String(primary.arrival || '').trim();

    const noteParts = [...new Set(rows.map(r => String(r.note || '').trim()).filter(Boolean))];
    const note = noteParts.join(' · ');

    const runs_meta = busComputeRunsMeta(rows, dirKey);

    return {
        departure,
        origin: primary.origin,
        destination: primaryDest,
        destination_also,
        arrival,
        note,
        dir: dirKey,
        stop_kalanera,
        days,
        frequency: primary.frequency,
        trip_id: primary.trip_id,
        runs_meta,
    };
}

function busFilterRemainingToday(buses, minMinutesNow) {
    const nowParts = busNowAthensParts();
    const nowMin = busParseHHMMToMinutes(nowParts.hm);
    if (nowMin === null) return buses;
    const cutoff = Math.max(0, nowMin - (minMinutesNow || 0));
    return buses.filter(b => {
        const depMin = busParseHHMMToMinutes(b.departure);
        if (depMin === null) return false;
        return depMin >= cutoff;
    });
}

/** Index van de eerste bus die nog niet gepasseerd is (zelfde buffer als „Next bus“). */
function busNextDepartureIndex(sortedBuses, minMinutesNow) {
    const nowParts = busNowAthensParts();
    const nowMin = busParseHHMMToMinutes(nowParts.hm);
    if (nowMin === null) return -1;
    const cutoff = Math.max(0, nowMin - (minMinutesNow || 0));
    for (let i = 0; i < sortedBuses.length; i++) {
        const depMin = busParseHHMMToMinutes(sortedBuses[i].departure);
        if (depMin === null) continue;
        if (depMin >= cutoff) return i;
    }
    return -1;
}

/** Minutes until departure (Athens "now" vs row time). Only meaningful when the picked day is today (`dayOffset === 0`). */
function busMinutesUntilDepartureToday(departureHHMM, dayOffset) {
    const off = busClampDayOffset(dayOffset);
    if (off !== 0) return null;
    const depMin = busParseHHMMToMinutes(departureHHMM);
    if (depMin === null) return null;
    const nowParts = busNowAthensParts();
    const nowMin = busParseHHMMToMinutes(nowParts.hm);
    if (nowMin === null) return null;
    const delta = depMin - nowMin;
    return delta >= 0 ? delta : null;
}

/** Vandaag, vertrektijd voorbij maar nog binnen BUS_LATE_GRACE_MIN. */
function busIsMaybeLateToday(departureHHMM, dayOffset) {
    if (busClampDayOffset(dayOffset) !== 0) return false;
    const depMin = busParseHHMMToMinutes(departureHHMM);
    const nowMin = busParseHHMMToMinutes(busNowAthensParts().hm);
    if (depMin === null || nowMin === null) return false;
    return depMin < nowMin && depMin >= nowMin - BUS_LATE_GRACE_MIN;
}

function busNextDepartEtaPlain(departureHHMM, dayOffset) {
    const mins = busMinutesUntilDepartureToday(departureHHMM, dayOffset);
    if (mins === null) return '';
    if (mins <= 10) return busUiString('nextDepartSoon');
    if (mins >= 60) return busUiString('nextDepartHours', { h: Math.floor(mins / 60), n: mins % 60 });
    return busUiString('nextDepartMinutes', { n: mins });
}

function busRefreshNextEtaDom() {
    document.querySelectorAll('.bus-next-eta[data-bus-departure]').forEach((el) => {
        const raw = el.getAttribute('data-bus-departure') || '';
        const offStr = el.getAttribute('data-bus-off');
        const parsed = parseInt(offStr, 10);
        const off = Number.isFinite(parsed) ? parsed : 0;
        const plain = busNextDepartEtaPlain(raw, off);
        if (!plain) {
            el.textContent = '';
            el.setAttribute('hidden', '');
            return;
        }
        el.removeAttribute('hidden');
        el.textContent = plain;
    });
}

let busEtaTickerId = null;
/** Gezet door de pagina: tekent opnieuw als de volgende bus (of 'misschien te laat') veranderd is. */
let busRerenderIfNextChanged = null;
function busEtaTick() {
    if (busRerenderIfNextChanged) busRerenderIfNextChanged();
    busRefreshNextEtaDom();
}
let busEtaHooksInstalled = false;

function busInitEtaDomHooks() {
    if (busEtaHooksInstalled) return;
    busEtaHooksInstalled = true;
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) busEtaTick();
    });
}

function busClearEtaTicker() {
    if (busEtaTickerId != null) {
        clearInterval(busEtaTickerId);
        busEtaTickerId = null;
    }
}

function busStartEtaTicker() {
    busClearEtaTicker();
    busEtaTickerId = setInterval(busEtaTick, 60000);
}

function busSortByDeparture(buses) {
    return buses.sort((a, b) => {
        const am = busParseHHMMToMinutes(a.departure);
        const bm = busParseHHMMToMinutes(b.departure);
        if (am === null && bm === null) return 0;
        if (am === null) return 1;
        if (bm === null) return -1;
        return am - bm;
    });
}

/** Label above departure time: always two short lines (stack) so card height matches across languages and avoids awkward wraps (e.g. «main-road») in narrow columns or after browser translation. */
function busDepartureCaptionParts() {
    let l1;
    let l2;
    if (busLang() === 'el') {
        l1 = busT('bus_departure_el_l1', 'Αναχώρηση');
        l2 = busT('bus_departure_el_l2', 'Καλά Νερά');
    } else {
        l1 = busText('bus_departure_l1', {
            en: 'Time at stop',
            nl: 'Tijd bij halte',
            el: '',
        });
        l2 = busText('bus_departure_l2', {
            en: 'Kala Nera',
            nl: 'Kala Nera',
            el: '',
        });
    }
    const aria = busEscapeHtml(`${l1} ${l2}`);
    const html = `<div class="bus-time-label bus-time-label--stack"><span class="bus-time-label-line">${busEscapeHtml(l1)}</span><span class="bus-time-label-line">${busEscapeHtml(l2)}</span></div>`;
    return { aria, html };
}

function busRenderList(container, buses, { limit, routeDir, dayOffset } = {}) {
    if (!container) return;
    const off = busClampDayOffset(dayOffset);
    if (!buses || buses.length === 0) return busRenderEmpty(container, off, routeDir);

    const arrivalPrefix = busT('bus_arrival_prefix', 'Est. arrival');
    const depCaption = busDepartureCaptionParts();
    const max = (typeof limit === 'number') ? limit : 8;
    const dirKey = String(routeDir || '').toLowerCase();
    const showLowFreq = BUS_LOW_FREQ_DIRS.has(dirKey);
    const lowFreqHtml = showLowFreq
        ? `<div class="bus-note bus-note--lowfreq" role="note"><i class="fa-solid fa-circle-info bus-note--lowfreq-icon" aria-hidden="true"></i><span class="bus-note--lowfreq-text">${busEscapeHtml(busLowFreqNoticeText())}</span></div>`
        : '';
    container.innerHTML = buses.slice(0, Math.max(0, max)).map(bus => {
        const dep = busEscapeHtml(bus.departure);
        const rawDep = String(bus.departure || '').trim();
        const minsUntilToday = max === 1 && off === 0 && rawDep ? busMinutesUntilDepartureToday(rawDep, off) : null;
        const capAria = max === 1 ? dep : depCaption.aria;
        const capHtml = max === 1 ? '' : depCaption.html;
        const showEtaSlot = minsUntilToday !== null;
        const etaPlainInit = showEtaSlot ? busNextDepartEtaPlain(rawDep, off) : '';
        const etaHiddenAttr = showEtaSlot && !etaPlainInit ? ' hidden' : '';
        const etaHtml = showEtaSlot
            ? `<span class="bus-next-eta" aria-live="polite"${etaHiddenAttr} data-bus-departure="${busEscapeHtml(rawDep)}" data-bus-off="${off}">${busEscapeHtml(etaPlainInit)}</span>`
            : '';
        const stopsHtml = busUnifiedDestinationsHtml(bus, dirKey);
        const note = busEscapeHtml(bus.note);
        const arr = bus.arrival ? busEscapeHtml(`${arrivalPrefix}: ${bus.arrival}`) : '';
        const stopText = busStopLabel(bus.stop_kalanera);
        const stopLabel = stopText
            ? busEscapeHtml(`${busText('stop_label', { en: 'Stop', nl: 'Halte', el: busT('bus_stop_label', 'Στάση') })}: ${stopText}`)
            : '';
        return `
            <div class="bus-card">
                <div class="bus-time-wrap" role="group" aria-label="${capAria}">
                    ${capHtml}
                    <div class="bus-time">${dep}</div>
                    ${etaHtml}
                </div>
                <div class="bus-info">
                    <div class="bus-route-stops${stopsHtml ? ' bus-route-stops--compact bus-route-stops--clamp' : ''}">${stopsHtml}</div>
                    ${note ? `<div class="bus-note">${note}</div>` : ``}
                    ${stopLabel ? `<div class="bus-stop">${stopLabel}</div>` : ``}
                    ${arr ? `<div class="bus-arrival">${arr}</div>` : ``}
                </div>
                ${lowFreqHtml}
            </div>
        `;
    }).join('');
}

function busRenderTimelineList(container, buses, {
    limit, routeDir, dayOffset,
    /** Live ETA span under time column (combined NEXT slot with limit 1) */
    showNextEta,
    /** Ol label + spacing for single NEXT row – same visuals as full timetable rows */
    nextPreview,
    /** Sticky Morning / Midday / Evening (etc.) koppen in de volledige lijst */
    timeSections = true,
    /** 'all' | 'night' | 'morning' | 'midday' | 'evening' */
    activeTimeBand = 'all',
    /** When true, show clock icon on active band */
    isAutoMode = false,
    /** Optional counts from full list so buttons stay visible when filtered */
    timeBandCounts,
    /** Optional: highlight this exact next departure (precomputed from full list). */
    nextDepartureKey,
} = {}) {
    if (!container) return;
    const off = busClampDayOffset(dayOffset);

    const detachNextTipEl = () => {
        if (!nextPreview) return null;
        const el = document.getElementById('bus-next-tip');
        if (el && el.parentNode) return el.parentNode.removeChild(el);
        return null;
    };
    const restoreNextTipAfterNextSlot = (tip) => {
        if (!nextPreview || !tip) return;
        tip.classList.remove('bus-timeline__next-tip');
        const host = document.querySelector('.bus-next-inline');
        const slot = document.getElementById('bus-next-container');
        if (host && slot) host.insertBefore(tip, slot.nextSibling);
    };
    const mountNextTipInPreviewRow = (tip) => {
        if (!nextPreview || !tip) return;
        const row = container.querySelector('.bus-timeline__item--next');
        if (row) {
            tip.classList.add('bus-timeline__next-tip');
            row.appendChild(tip);
        } else {
            restoreNextTipAfterNextSlot(tip);
        }
    };

    if (!buses || buses.length === 0) {
        const tipDetachedEmpty = detachNextTipEl();
        busRenderEmpty(container, off, routeDir);
        restoreNextTipAfterNextSlot(tipDetachedEmpty);
        return;
    }

    const tipDetached = detachNextTipEl();

    const arrivalPrefix = busT('bus_arrival_prefix', 'Est. arrival');
    const max = (typeof limit === 'number') ? limit : 8;
    const dirKey = String(routeDir || '').toLowerCase();
    const showLowFreq = BUS_LOW_FREQ_DIRS.has(dirKey);
    const lowFreqHtml = showLowFreq
        ? `<div class="bus-note bus-note--lowfreq bus-note--lowfreq--timeline" role="note"><i class="fa-solid fa-circle-info bus-note--lowfreq-icon" aria-hidden="true"></i><span class="bus-note--lowfreq-text">${busEscapeHtml(busLowFreqNoticeText())}</span></div>`
        : '';
    let listAriaPlain;
    if (nextPreview) {
        listAriaPlain = off === 0
            ? busText('bus_next_heading_verbose', {
                en: 'Next bus',
                nl: 'Volgende bus',
                el: 'Επόμενο λεωφορείο',
            })
            : busText('bus_first_departure_verbose', {
                en: 'First departure',
                nl: 'Eerste vertrek',
                el: 'Πρώτο δρομολόγιο',
            });
    } else {
        const { weekday, dayMonthTitle } = busAthensTargetLabels(off);
        const dateStr = `${weekday} ${dayMonthTitle}`;
        listAriaPlain = off === 0
            ? busText('bus_timeline_list_aria', {
                en: 'Today\'s departures in time order',
                nl: 'Vertrektijden van vandaag op volgorde',
                el: busT('bus_timeline_list_aria', 'Σημερινές αναχωρήσεις σε χρονική σειρά'),
            })
            : busText('bus_timeline_list_aria_date', {
                en: `Departures on ${dateStr} in time order`,
                nl: `Vertrektijden op ${dateStr} op volgorde`,
                el: busT('bus_timeline_list_aria_date', 'Αναχωρήσεις {date} σε χρονική σειρά').replace('{date}', dateStr),
            });
    }
    const listAria = busEscapeHtml(listAriaPlain);

    const makeKey = (bus) => {
        if (!bus) return '';
        const tid = String(bus.trip_id || '').trim();
        if (tid) return `trip:${tid}`;
        const dep = String(bus.departure || '').trim();
        const dest = String(bus.destination || '').trim();
        return `dep:${dep}::${dest}`;
    };

    /**
     * Highlight at most one row: match `nextDepartureKey` in this list when set
     * (today = global next departure; other days = first departure of that day).
     * Never use "index 0" on a filtered list — that marks the wrong trip for daypart views.
     */
    let nextIdx = -1;
    if (nextDepartureKey) {
        const k = String(nextDepartureKey || '');
        for (let i = 0; i < buses.length; i++) {
            if (makeKey(buses[i]) === k) { nextIdx = i; break; }
        }
    } else if (off === 0) {
        nextIdx = busNextDepartureIndex(buses, BUS_LATE_GRACE_MIN);
    }
    const nextLblPlain = busText('bus_timeline_next_badge', {
        en: 'Next bus',
        nl: 'Volgende bus',
        el: busT('bus_timeline_next_badge', 'Επόμενο'),
    });
    const firstDepartureAria = busText('bus_first_departure_verbose', {
        en: 'First departure',
        nl: 'Eerste vertrek',
        el: busT('bus_first_departure_verbose', 'Πρώτο δρομολόγιο'),
    });

    const list = buses.slice(0, Math.max(0, max));
    // Only show MORNING / AFTERNOON / EVENING dividers when a daypart filter is active.
    // In "All" mode, the list should be uninterrupted.
    const useTimeSections = timeSections !== false
        && !nextPreview
        && list.length > 1
        && (String(activeTimeBand || '') !== 'all' || document.body.classList.contains('v2'));
    // Stap 8j: in het nieuwe ontwerp ook bij "Alles" kopjes per dagdeel; vandaag krijgt het huidige dagdeel een blauwe lijn.
    const nowBand = useTimeSections && off === 0 ? busTimeBandForNowAthens() : null;
    let lastBand = null;
    const bandsSeen = [];
    const itemFragments = [];
    for (let idx = 0; idx < list.length; idx++) {
        const bus = list[idx];
        const rawDep = String(bus.departure || '').trim();
        if (useTimeSections) {
            const band = busTimeBandForDeparture(rawDep);
            if (band !== lastBand) {
                bandsSeen.push(band);
                itemFragments.push(busTimelineTimeSectionHtml(band, band === nowBand));
                lastBand = band;
            }
        }
        const inNowBand = nowBand !== null && busTimeBandForDeparture(rawDep) === nowBand;
        const dep = busEscapeHtml(bus.departure);
        const stopsPlain = busUnifiedDestinationsPlain(bus, dirKey);
        const stopsHtml = nextPreview ? '' : busUnifiedDestinationsHtml(bus, dirKey);
        const isLast = idx === list.length - 1;
        const isNext = nextIdx >= 0 && idx === nextIdx;
        const highlightAria = off === 0 ? nextLblPlain : firstDepartureAria;
        const itemAria = busEscapeHtml(
            `${isNext ? `${highlightAria}: ` : ''}${rawDep}: ${stopsPlain}`
        );
        const note = bus.note ? busEscapeHtml(bus.note) : '';
        const arrivalLine = bus.arrival ? busEscapeHtml(`${arrivalPrefix}: ${bus.arrival}`) : '';
        const stopText = busStopLabel(bus.stop_kalanera);
        const stopLabel = stopText
            ? busEscapeHtml(`${busText('stop_label', { en: 'Stop', nl: 'Halte', el: busT('bus_stop_label', 'Στάση') })}: ${stopText}`)
            : '';
        const metaLine = stopLabel || '';
        let etaTimelineHtml = '';
        if (showNextEta && off === 0 && isNext && rawDep) {
            const minsUntilToday = busMinutesUntilDepartureToday(rawDep, off);
            if (minsUntilToday !== null) {
                const etaPlainInit = busNextDepartEtaPlain(rawDep, off);
                const etaHiddenAttr = !etaPlainInit ? ' hidden' : '';
                const etaCls = nextPreview ? 'bus-next-eta bus-next-eta--inline' : 'bus-next-eta bus-next-eta--timeline';
                etaTimelineHtml = `<span class="${etaCls}" aria-live="polite"${etaHiddenAttr} data-bus-departure="${busEscapeHtml(rawDep)}" data-bus-off="${off}">${busEscapeHtml(etaPlainInit)}</span>`;
            }
        }
        // Vertrektijd net voorbij: de bus kan nog komen. Zeg dat erbij, met de bus daarna.
        const isMaybeLate = nextPreview && isNext && busIsMaybeLateToday(rawDep, off);
        if (isMaybeLate) {
            const after = busFilterRemainingToday([...buses], 0)[0];
            etaTimelineHtml = after
                ? `<span class="bus-next-eta bus-next-eta--inline">${busEscapeHtml(busUiString('nextThen', { time: String(after.departure).trim() }))}</span>`
                : '';
        }
        const nextBadgePlain = nextPreview && isNext
            ? (isMaybeLate ? busUiString('nextMaybeLate') : off === 0 ? busText('bus_next_heading', { en: 'Next', nl: 'Volgende', el: busT('bus_next_heading', 'Επόμενο') })
                : busText('bus_first_departure_title', { en: 'First', nl: 'Eerste', el: busT('bus_first_departure_title', 'Πρώτο') }))
            : '';
        const nextBadgeHtml = nextBadgePlain ? `<span class="bus-timeline__badge" aria-hidden="true">${busEscapeHtml(nextBadgePlain)}</span>` : '';
        const nextBadgeBodyHtml = nextBadgePlain ? `<span class="bus-timeline__badge bus-timeline__badge--col" aria-hidden="true">${busEscapeHtml(nextBadgePlain)}</span>` : '';
        const nextBadgeRowHtml = nextPreview && nextBadgePlain
            ? `<span class="bus-timeline__badge-row">${nextBadgeBodyHtml}${etaTimelineHtml}</span>`
            : '';
        itemFragments.push(`
            <li class="bus-timeline__item${inNowBand ? ' bus-timeline__item--band-now' : ''}${isNext ? ' bus-timeline__item--next' : ''}${isLast ? ' bus-timeline__item--last' : ''}" aria-label="${itemAria}">
                <div class="bus-timeline__axis" aria-hidden="true">
                    <span class="bus-timeline__dot"></span>
                    ${isLast ? '' : '<span class="bus-timeline__stem"></span>'}
                </div>
                <div class="bus-timeline__time-col">
                    <div class="bus-timeline__time-row">
                        <span class="bus-timeline__time">${dep}</span>
                        ${isNext ? `<span class="bus-timeline__time-bus" aria-hidden="true"><i class="fa-solid fa-bus"></i></span>` : ''}
                        ${nextPreview ? '' : nextBadgeHtml}
                    </div>
                    ${nextPreview ? '' : etaTimelineHtml}
                </div>
                <div class="bus-timeline__body${nextPreview ? ' bus-timeline__body--next-compact' : ''}">
                    ${nextPreview ? nextBadgeRowHtml : `<div class="bus-route-stops${stopsHtml ? ' bus-route-stops--compact bus-route-stops--clamp' : ''}">${stopsHtml}</div>`}
                    ${(!nextPreview && note) ? `<div class="bus-timeline__note">${note}</div>` : ``}
                    ${(!nextPreview && metaLine) ? `<div class="bus-timeline__meta">${metaLine}</div>` : ``}
                    ${(!nextPreview && arrivalLine) ? `<div class="bus-timeline__arrival">${arrivalLine}</div>` : ``}
                </div>
            </li>
        `);
    }
    const itemsHtml = itemFragments.join('');
    const timelineMod = `${nextPreview ? ' bus-timeline--next-preview' : ''}${useTimeSections ? ' bus-timeline--time-sections' : ''}`;
    const jumpbarHtml = (!nextPreview) ? busTimelineJumpbarHtml(timeBandCounts, activeTimeBand, { isAuto: !!isAutoMode }) : '';

    container.innerHTML = `
        <div class="bus-timeline-wrap">
            ${jumpbarHtml}
            <ol class="bus-timeline${timelineMod}" aria-label="${listAria}">${itemsHtml}</ol>
            ${lowFreqHtml}
        </div>
    `;

    if (!nextPreview) {
        const bar = container.querySelector('.bus-timeline-jumpbar');
        if (bar) {
            const overflow = bar.scrollWidth > bar.clientWidth + 1;
            bar.classList.toggle('is-scrollable', overflow);
            // Ensure active button is fully visible (auto-picked band can be off-screen)
            const activeBtn = bar.querySelector('.bus-timeline-jumpbar__btn.is-active');
            // Alleen de balk zelf schuiven: scrollIntoView schoof ook de hele pagina 4 px opzij.
            if (activeBtn && overflow) {
                const left = activeBtn.offsetLeft - (bar.clientWidth - activeBtn.offsetWidth) / 2;
                bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
            }
        }
    }

    mountNextTipInPreviewRow(tipDetached);

    if (!nextPreview && !container._busTimebandFilterBound) {
        container._busTimebandFilterBound = true;
        container.addEventListener('click', (e) => {
            const menuOpen = e.target && e.target.closest ? e.target.closest('.bus-timeband-menu__open') : null;
            if (menuOpen) {
                const dlg = container.querySelector('#bus-timeband-menu-dialog');
                if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
                return;
            }
            const menuItem = e.target && e.target.closest ? e.target.closest('.bus-timeband-menu__item') : null;
            if (menuItem) {
                if (menuItem.disabled || menuItem.getAttribute('aria-disabled') === 'true') return;
                const band = menuItem.getAttribute('data-bus-band');
                const dlg = container.querySelector('#bus-timeband-menu-dialog');
                if (dlg && typeof dlg.close === 'function') {
                    try { dlg.close(); } catch { /* ignore */ }
                }
                if (!band) return;
                container.dispatchEvent(new CustomEvent('bus:timeband', { detail: { band } }));
                return;
            }
            const dlgBackdrop = e.target && e.target.matches ? (e.target.matches('#bus-timeband-menu-dialog') ? e.target : null) : null;
            if (dlgBackdrop && typeof dlgBackdrop.close === 'function') {
                try { dlgBackdrop.close(); } catch { /* ignore */ }
                return;
            }
            const btn = e.target && e.target.closest ? e.target.closest('.bus-timeline-jumpbar__btn') : null;
            if (!btn) return;
            if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return;
            const band = btn.getAttribute('data-bus-band');
            if (!band) return;
            container.dispatchEvent(new CustomEvent('bus:timeband', { detail: { band } }));
        });
    }
}

function busRenderFullTimetable(container, buses, { routeDir, dayOffset } = {}) {
    if (!container) return;
    busRenderTimelineList(container, buses, { limit: 500, routeDir, dayOffset });
}

function busScheduleSeasonQueryOverride() {
    try {
        const q = new URLSearchParams(location.search);
        if (q.get('busStaging') === '1') return { season: 'summer', preview: true, reason: 'staging' };
        const season = String(q.get('busSeason') || q.get('busRoster') || '').trim().toLowerCase();
        if (season === 'summer' || season === 'winter') return { season, preview: true, reason: 'override' };
    } catch { /* ignore */ }
    return { season: null, preview: false, reason: null };
}

function busFormatScheduleYmd(ymd) {
    const parts = String(ymd || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const lang = busLang();
    const locale = lang === 'el' ? 'el-GR' : (lang === 'nl' ? 'nl-NL' : 'en-GB');
    return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function busScheduleSeasonLabel(seasonId, validFrom, validUntil) {
    const id = String(seasonId || '').toLowerCase();
    let title = '';
    if (id === 'summer') {
        title = busText('bus_schedule_summer', {
            en: 'Summer schedule',
            nl: 'Zomerrooster',
            el: busT('bus_schedule_summer', 'Θερινό δρομολόγιο'),
        });
    } else if (id === 'winter') {
        title = busText('bus_schedule_winter', {
            en: 'Winter schedule',
            nl: 'Winterrooster',
            el: busT('bus_schedule_winter', 'Χειμερινό δρομολόγιο'),
        });
    } else {
        return '';
    }
    const from = busFormatScheduleYmd(validFrom);
    const until = busFormatScheduleYmd(validUntil);
    // Kort houden zodat het op één regel past: een lopend rooster toont alleen de einddatum,
    // een rooster dat nog moet ingaan alleen de begindatum.
    const todayYmd = new Date().toISOString().slice(0, 10);
    const notStarted = from && String(validFrom).slice(0, 10) > todayYmd;
    if (notStarted) {
        return `${title} ${busText('bus_schedule_from', { en: 'from', nl: 'vanaf', el: busT('bus_schedule_from', 'από') })} ${from}`;
    }
    if (until) {
        return `${title} ${busText('bus_schedule_until', { en: 'until', nl: 'tot en met', el: busT('bus_schedule_until', 'έως') })} ${until}`;
    }
    return title;
}

async function fetchBusScheduleDeployMeta() {
    try {
        const res = await fetch(sameOriginDataUrl('data/bus-schedule.meta.json'), { cache: 'no-cache' });
        if (!res.ok) return null;
        const data = await res.json();
        return data && typeof data === 'object' ? data : null;
    } catch {
        return null;
    }
}

async function refreshBusScheduleSeasonBadge() {
    const el = document.getElementById('bus-schedule-badge');
    if (!el) return;

    const override = busScheduleSeasonQueryOverride();
    let seasonId = override.season;
    let validFrom = null;
    let validUntil = null;
    let preview = override.preview;
    let activeSeasonId = null;

    try {
        const bundle = await loadBusScheduleRawBundle();
        if (bundle) {
            if (!seasonId) seasonId = bundle.scheduleId;
            validFrom = bundle.validFrom || null;
            validUntil = bundle.validUntil || null;
        }
    } catch { /* ignore */ }

    const deployMeta = await fetchBusScheduleDeployMeta();
    if (deployMeta && deployMeta.activeScheduleId) {
        activeSeasonId = String(deployMeta.activeScheduleId).toLowerCase();
        if (!seasonId) seasonId = activeSeasonId;
    }

    if (deployMeta && seasonId) {
        const sid = String(seasonId).toLowerCase();
        const seasonMeta = deployMeta.seasons && deployMeta.seasons[sid];
        if (seasonMeta) {
            if (!validFrom && seasonMeta.validFrom) validFrom = seasonMeta.validFrom;
            if (!validUntil && seasonMeta.validUntil) validUntil = seasonMeta.validUntil;
        }
        if (sid === activeSeasonId) {
            if (!validFrom && deployMeta.validFrom) validFrom = deployMeta.validFrom;
            if (!validUntil && deployMeta.validUntil) validUntil = deployMeta.validUntil;
        }
    }

    if (override.reason === 'staging') {
        preview = true;
    } else if (override.season && activeSeasonId && override.season !== activeSeasonId) {
        preview = true;
    } else if (override.season && !activeSeasonId) {
        preview = true;
    } else {
        preview = false;
    }

    const label = busScheduleSeasonLabel(seasonId, validFrom, validUntil);
    if (!label) {
        el.hidden = true;
        el.textContent = '';
        el.classList.remove('bus-schedule-badge--preview');
        return;
    }

    const previewSuffix = preview
        ? ` (${busText('bus_schedule_preview', {
            en: 'preview',
            nl: 'voorbeeld',
            el: busT('bus_schedule_preview', 'προεπισκόπηση'),
        })})`
        : '';

    el.textContent = `${label}${previewSuffix}`;
    el.hidden = false;
    el.classList.toggle('bus-schedule-badge--preview', preview);
    el.setAttribute('title', busText('bus_schedule_badge_title', {
        en: 'Active bus timetable season for this page',
        nl: 'Actief busrooster op deze pagina',
        el: busT('bus_schedule_badge_title', 'Ενεργό δρομολόγιο λεωφορείου σε αυτή τη σελίδα'),
    }));
}

async function busFetchScheduleFromWebhook(dir, dayOffset) {
    const url = new URL(N8N_WEBHOOK_URL_BUS_SCHEDULE_NEXT);
    url.searchParams.set('from', 'Kala Nera');
    url.searchParams.set('dir', dir || BUS_DEFAULT_DIR);
    url.searchParams.set('remaining', '0');
    url.searchParams.set('dayOffset', String(busClampDayOffset(dayOffset)));

    const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Bus schedule fetch failed: ${res.status}`);
    return await res.json();
}

async function busFetchSchedule(dir, dayOffset) {
    const mode = getBusDataSourceMode();
    const order = busDataSourceTryOrder(mode);
    let lastError = null;

    for (const kind of order) {
        if (kind === 'json') {
            try {
                const bundle = await loadBusScheduleRawBundle();
                if (bundle && bundle.rows.length) {
                    return busFilterRawRowsToResponse(bundle.rows, dir, dayOffset, {
                        generatedAt: bundle.generatedAt,
                        source: bundle.source || 'json',
                    });
                }
            } catch (e) {
                lastError = e;
                console.warn('[Kalanera] Bus JSON-bron mislukt:', e?.message || e);
            }
            continue;
        }
        if (kind === 'webhook') {
            try {
                const data = await busFetchScheduleFromWebhook(dir, dayOffset);
                console.info('[Kalanera] Bus geladen via n8n-webhook (fallback).');
                return data;
            } catch (e) {
                lastError = e;
                const snap = await loadLocalDevBusSnapshot(dir, dayOffset);
                if (snap) return snap;
            }
        }
    }

    if (lastError) throw lastError;
    throw new Error('Bus schedule unavailable');
}

function busReadCacheSlot(dir, dayOffset) {
    try {
        const raw = localStorage.getItem(BUS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        if (parsed.version !== 3 || !parsed.slots || typeof parsed.slots !== 'object') return null;
        const key = busScheduleSlotKey(dir, dayOffset);
        const slot = parsed.slots[key];
        if (!slot || !Array.isArray(slot.items)) return null;
        return { savedAt: slot.savedAt, items: slot.items, dataSource: slot.dataSource || null };
    } catch (e) {
        return null;
    }
}

function busWriteCacheSlot(dir, dayOffset, items, dataSource) {
    try {
        let slots = {};
        const raw = localStorage.getItem(BUS_STORAGE_KEY);
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.version === 3 && parsed.slots && typeof parsed.slots === 'object') {
                    slots = { ...parsed.slots };
                }
            } catch (e) { /* ignore */ }
        }
        const key = busScheduleSlotKey(dir, dayOffset);
        slots[key] = {
            savedAt: new Date().toISOString(),
            items: Array.isArray(items) ? items : [],
            ...(dataSource ? { dataSource } : {}),
        };
        localStorage.setItem(BUS_STORAGE_KEY, JSON.stringify({ version: 3, slots }));
    } catch (e) { /* ignore */ }
}

/** @returns {Record<string, { savedAt?: string, items?: unknown[] }>|null} */
function busGetSlotsFromStorage() {
    try {
        const raw = localStorage.getItem(BUS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.version !== 3 || !parsed.slots || typeof parsed.slots !== 'object') return null;
        return parsed.slots;
    } catch (e) {
        return null;
    }
}

/** Shims for callers that only cache “today” (offset 0). */
function busReadCache(dir) {
    const s = busReadCacheSlot(dir, 0);
    if (!s) return null;
    return { savedAt: s.savedAt, byDir: { [dir]: s.items } };
}

function busWriteCache(dir, data) {
    busWriteCacheSlot(dir, 0, data);
}

function busCacheFresh(savedAtIso) {
    if (!savedAtIso) return false;
    const ms = new Date(savedAtIso).getTime();
    if (Number.isNaN(ms)) return false;
    return (Date.now() - ms) <= BUS_CACHE_TTL_MS;
}

/**
 * When online, fetch every destination not yet present in cache (background, paced).
 * Prefetches only dayOffset 0 (today) per dir for offline baseline.
 */
async function busPrefetchMissingDirs() {
    if (!navigator.onLine) return;
    const slots = busGetSlotsFromStorage() || {};
    const missing = BUS_VALID_DIRS.filter((d) => {
        const slot = slots[busScheduleSlotKey(d, 0)];
        return !slot || !Array.isArray(slot.items);
    });
    if (!missing.length) return;
    for (const dir of missing) {
        try {
            const data = await busFetchSchedule(dir, 0);
            const list = Array.isArray(data) ? data : (data && data.items ? data.items : []);
            busWriteCacheSlot(dir, 0, list, busClassifyDataSource(data));
        } catch (e) { /* skip dir */ }
        await new Promise((r) => setTimeout(r, 150));
    }
}

function busCloseTripChooserDialog() {
    const dlg = document.getElementById('bus-trip-chooser-dialog');
    if (!dlg || typeof dlg.close !== 'function') return;
    try {
        if (dlg.open) dlg.close();
    } catch (err) { /* ignore */ }
}

function busInitTripChooserDialog() {
    const dlg = document.getElementById('bus-trip-chooser-dialog');
    const openBtn = document.getElementById('bus-trip-chooser-open');
    const doneBtn = document.getElementById('bus-trip-chooser-done');
    if (!dlg || !openBtn) return;
    const setExpanded = (v) => {
        openBtn.setAttribute('aria-expanded', v ? 'true' : 'false');
    };
    const close = () => busCloseTripChooserDialog();
    const open = () => {
        if (typeof dlg.showModal === 'function') dlg.showModal();
        setExpanded(true);
    };
    openBtn.addEventListener('click', open);
    doneBtn?.addEventListener('click', close);
    dlg.querySelector('.bus-trip-chooser__close')?.addEventListener('click', close);
    dlg.addEventListener('click', (e) => {
        if (e.target === dlg) close();
    });
    dlg.addEventListener('close', () => setExpanded(false));
}

/** KTEL Pelion / Magnesia map in <dialog> (bus full pages only). */
function busInitPelionMapDialog() {
    const dialog = document.getElementById('bus-pelion-map-dialog');
    if (!dialog) return;
    const img = document.getElementById('bus-pelion-map-img');
    const dataSrc = img && img.dataset ? img.dataset.mapSrc : '';
    const ensureImgSrc = () => {
        if (img && dataSrc && !img.getAttribute('src')) img.setAttribute('src', dataSrc);
    };
    const open = () => {
        busCloseTripChooserDialog();
        ensureImgSrc();
        if (typeof dialog.showModal === 'function') dialog.showModal();
    };
    const close = () => {
        if (typeof dialog.close === 'function') dialog.close();
    };
    document.getElementById('bus-pelion-map-open')?.addEventListener('click', open);
    /* Thumbnail lives outside <dialog>; must query document, not dialog. */
    document.querySelectorAll('[data-open-pelion-map]').forEach((btn) => {
        btn.addEventListener('click', open);
    });
    dialog.querySelector('.bus-pelion-dialog__close')?.addEventListener('click', close);
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) close();
    });
}

async function initBusSchedule() {
    const container = document.getElementById('bus-container'); // legacy single-container pages
    const nextContainer = document.getElementById('bus-next-container');
    const fullContainer = document.getElementById('bus-full-container');
    const lastUpdatedEl = document.getElementById('bus-last-updated');
    const retryBtn = document.getElementById('bus-retry');
    const dirSelect = document.getElementById('bus-dir-select');
    const dirBtns = Array.from(document.querySelectorAll('[data-bus-dir]'));
    const viewMode = document.body && document.body.getAttribute('data-bus-view') ? document.body.getAttribute('data-bus-view') : 'compact'; // 'compact' | 'full'
    const fullTitleEl = document.getElementById('bus-full-title');
    const nextTitleEl = document.getElementById('bus-next-section-title');
    busInitPelionMapDialog();
    busInitTrustInfoDialog();
    busInitTripChooserDialog();

    // Only run on pages that include the section
    const isCombinedBusPage = !!(nextContainer || fullContainer);
    if (!container && !isCombinedBusPage) return;

    await ensureBusUiStrings();

    refreshBusTrustBanner();
    void refreshBusScheduleSeasonBadge();

    const fullOriginNoteEl = document.getElementById('bus-full-origin-note');
    if (fullOriginNoteEl) {
        fullOriginNoteEl.textContent = busFullTimetableOriginNoteText();
    }

    let activeDir = (localStorage.getItem('kalanera_bus_dir') || BUS_DEFAULT_DIR);
    if (!BUS_VALID_DIRS.includes(activeDir)) activeDir = BUS_DEFAULT_DIR;

    const dayInputEl = document.getElementById('bus-day-input');
    let activeDayOffset = busClampDayOffset(parseInt(localStorage.getItem(BUS_DAY_OFFSET_STORAGE_KEY) || '0', 10));
    // Firefox mobile: users expect "cache reset" to default back to today.
    // Firefox may keep localStorage while clearing SW caches, so enforce today on small Firefox screens.
    try {
        const isFf = (window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('-moz-appearance:none'));
        const isSmall = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
        if (isFf && isSmall) activeDayOffset = 0;
    } catch { /* ignore */ }

    const pickLab = document.getElementById('bus-day-input-label');
    if (pickLab) {
        pickLab.textContent = busText('bus_pick_day', {
            en: 'Pick day',
            nl: 'Kies dag',
            el: busT('bus_pick_day', 'Επιλογή ημέρας'),
        });
    }

    const tripChooserTitleEl = document.getElementById('bus-trip-chooser-title');
    const tripChooserDoneEl = document.getElementById('bus-trip-chooser-done');
    const dirSelectLabEl = document.getElementById('bus-dir-select-label');
    const filterBarEl = document.querySelector('.bus-filter-bar');
    if (tripChooserTitleEl) {
        tripChooserTitleEl.textContent = busText('bus_trip_chooser_title', {
            en: 'Schedule options',
            nl: 'Schema-opties',
            el: busT('bus_trip_chooser_title', 'Επιλογές προγράμματος'),
        });
    }
    if (tripChooserDoneEl) {
        tripChooserDoneEl.textContent = busText('bus_trip_chooser_done', {
            en: 'Done',
            nl: 'Gereed',
            el: busT('bus_trip_chooser_done', 'Έτοιμο'),
        });
    }
    if (dirSelectLabEl) {
        dirSelectLabEl.textContent = busText('bus_where_to', {
            en: 'Where to?',
            nl: 'Waarheen?',
            el: busT('bus_where_to', 'Πού πάμε;'),
        });
    }
    if (filterBarEl) {
        filterBarEl.setAttribute('aria-label', busText('bus_filter_toolbar_aria', {
            en: 'Timetable filters',
            nl: 'Schemafilters',
            el: busT('bus_filter_toolbar_aria', 'Φίλτρα δρομολογίων'),
        }));
    }

    const filterSummaryEl = document.getElementById('bus-filter-summary');
    const tripChooserOpenBtn = document.getElementById('bus-trip-chooser-open');
    const todayBtn = document.getElementById('bus-filter-today');
    const refreshFilterSummary = () => {
        if (!filterSummaryEl) return;
        const dest = busDirLabel(activeDir);
        const datePhrase = busFilterSummaryDatePhrase(activeDayOffset);
        filterSummaryEl.textContent = `${dest} · ${datePhrase}`;
        if (todayBtn) {
            const isToday = busClampDayOffset(activeDayOffset) === 0;
            todayBtn.disabled = isToday;
            todayBtn.setAttribute('aria-disabled', isToday ? 'true' : 'false');
            todayBtn.textContent = busText('bus_now_short', {
                en: 'Now',
                nl: 'Nu',
                el: busT('bus_now_short', 'Τώρα'),
            });
            todayBtn.setAttribute('title', busText('bus_today', {
                en: 'Today',
                nl: 'Vandaag',
                el: busT('bus_today', 'Σήμερα'),
            }));
            todayBtn.setAttribute('aria-label', busText('bus_today_select', {
                en: 'Select today',
                nl: 'Selecteer vandaag',
                el: busT('bus_today_select', 'Επιλογή σήμερα'),
            }));
        }
        if (tripChooserOpenBtn) {
            const ariaTpl = busText('bus_filter_bar_aria', {
                en: 'Timetable: {dest}, {date}. Change destination or day.',
                nl: 'Dienstregeling: {dest}, {date}. Wijzig bestemming of dag.',
                el: busT('bus_filter_bar_aria', 'Δρομολόγια: {dest}, {date}. Αλλαγή προορισμού ή ημέρας.'),
            });
            tripChooserOpenBtn.setAttribute('aria-label', ariaTpl.replace('{dest}', dest).replace('{date}', datePhrase));
        }
    };

    const syncDayPickerFromOffset = () => {
        if (!dayInputEl) return;
        dayInputEl.min = busScheduleTargetYmd(0);
        dayInputEl.max = busScheduleTargetYmd(BUS_DAY_OFFSET_MAX);
        dayInputEl.value = busScheduleTargetYmd(activeDayOffset);
    };

    const setDayOffset = (off) => {
        const next = busClampDayOffset(off);
        if (next === activeDayOffset) return;
        activeDayOffset = next;
        try { localStorage.setItem(BUS_DAY_OFFSET_STORAGE_KEY, String(activeDayOffset)); } catch { /* ignore */ }
        syncDayPickerFromOffset();
        updateDayChrome();
        load({ force: false });
    };

    const mountDayPicker = () => {
        if (!dayInputEl || dayInputEl.dataset.mounted === '1') return;
        dayInputEl.dataset.mounted = '1';
        dayInputEl.setAttribute('aria-label', busText('bus_day_input_aria', {
            en: 'Choose timetable day — today through six days ahead (Pelion local calendar)',
            nl: 'Kies dag voor het schema — vandaag tot en met zes dagen vooruit (lokale datum Pelion)',
            el: busT('bus_day_input_aria', 'Επιλογή ημέρας για το πρόγραμμα — σήμερα έως έξι ημέρες μπροστά (τοπικό ημερολόγιο Πηλίου)'),
        }));
        syncDayPickerFromOffset();
        dayInputEl.addEventListener('change', () => {
            const raw = dayInputEl.value;
            if (!raw) {
                syncDayPickerFromOffset();
                return;
            }
            const off = busDayOffsetFromPickedYmd(raw);
            setDayOffset(off);
        });
    };

    mountDayPicker();
    if (todayBtn && !todayBtn.dataset.mounted) {
        todayBtn.dataset.mounted = '1';
        todayBtn.addEventListener('click', () => setDayOffset(0));
    }

    if (nextContainer) {
        busInitEtaDomHooks();
        busStartEtaTicker();
    }

    const updateDayChrome = () => {
        if (fullTitleEl) {
            const title = busFullTimetableTitle(activeDayOffset);
            const textNode = fullTitleEl.querySelector('.bus-subsection-pill__text');
            if (textNode) {
                textNode.textContent = title;
            } else {
                fullTitleEl.textContent = title;
            }
        }
        if (nextTitleEl) {
            const plain = activeDayOffset === 0
                ? busText('bus_next_heading', {
                    en: 'Next',
                    nl: 'Volgende',
                    el: busT('bus_next_heading', 'Επόμενο'),
                })
                : busText('bus_first_departure_title', {
                    en: 'First',
                    nl: 'Eerste',
                    el: busT('bus_first_departure_title', 'Πρώτο'),
                });
            const ariaVerbose = activeDayOffset === 0
                ? busText('bus_next_heading_verbose', {
                    en: 'Next bus',
                    nl: 'Volgende bus',
                    el: 'Επόμενο λεωφορείο',
                })
                : busText('bus_first_departure_verbose', {
                    en: 'First departure',
                    nl: 'Eerste vertrek',
                    el: 'Πρώτο δρομολόγιο',
                });
            nextTitleEl.setAttribute('aria-label', ariaVerbose);
            nextTitleEl.innerHTML = `<span class="bus-next-heading-label">${busEscapeHtml(plain)}</span><i class="fa-solid fa-bus bus-subsection-icon" aria-hidden="true"></i>`;
        }
        syncDayPickerFromOffset();
        refreshFilterSummary();
    };

    const setActiveDirUi = (dir) => {
        busUpdateRouteSubtitle(dir);
        if (dirSelect && dirSelect.value !== dir) dirSelect.value = dir;
        dirBtns.forEach(btn => {
            const isActive = btn.getAttribute('data-bus-dir') === dir;
            btn.classList.toggle('is-active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
    };

    let lastNormalizedForRerender = null;
    let lastSavedAtForRerender = null;
    let lastDataSourceForRerender = null;
    let activeTimeBand = (localStorage.getItem('kalanera_bus_timeband') || 'auto');
    let lastSortedAllForBands = null;
    let lastTimeBandCounts = null;
    let lastNextDepartureKey = null;
    let lastNextState = null;
    const nextStateOf = (sortedAll) => {
        if (busClampDayOffset(activeDayOffset) !== 0) return null;
        const idx = busNextDepartureIndex(sortedAll || [], BUS_LATE_GRACE_MIN);
        return idx < 0 ? 'none' : `${idx}:${busIsMaybeLateToday(sortedAll[idx].departure, 0)}`;
    };
    busRerenderIfNextChanged = () => {
        if (!lastNormalizedForRerender || !lastSortedAllForBands) return;
        if (nextStateOf(lastSortedAllForBands) === lastNextState) return;
        renderFromNormalized(lastNormalizedForRerender, lastSavedAtForRerender, lastDataSourceForRerender);
    };

    const renderFromNormalized = (normalized, savedAtIso, dataSource) => {
        lastNormalizedForRerender = normalized;
        lastSavedAtForRerender = savedAtIso || null;
        lastDataSourceForRerender = dataSource || null;
        const forDir = busApplyConsolidatedList(normalized, activeDir);
        const merged = busMergeTripsByTripId(forDir, activeDir);
        const off = busClampDayOffset(activeDayOffset);
        if (isCombinedBusPage) {
            const sortedAll = busSortByDeparture([...merged]);
            lastSortedAllForBands = sortedAll;
            lastNextState = nextStateOf(sortedAll);
            lastTimeBandCounts = sortedAll.reduce((acc, b) => {
                const k = busTimeBandForDeparture(b.departure);
                acc[k] = (acc[k] || 0) + 1;
                return acc;
            }, { night: 0, morning: 0, midday: 0, evening: 0 });
            lastNextDepartureKey = (() => {
                const idx = off === 0 ? busNextDepartureIndex(sortedAll, BUS_LATE_GRACE_MIN) : (sortedAll.length ? 0 : -1);
                const b = idx >= 0 ? sortedAll[idx] : null;
                if (!b) return null;
                const tid = String(b.trip_id || '').trim();
                if (tid) return `trip:${tid}`;
                const dep = String(b.departure || '').trim();
                const dest = String(b.destination || '').trim();
                return `dep:${dep}::${dest}`;
            })();
            const upcoming = (off === 0)
                ? busSortByDeparture(busFilterRemainingToday([...merged], BUS_LATE_GRACE_MIN))
                : sortedAll;
            if (nextContainer) {
                busRenderTimelineList(nextContainer, upcoming, {
                    limit: 1,
                    routeDir: activeDir,
                    dayOffset: off,
                    showNextEta: true,
                    nextPreview: true,
                    // NEXT is a compact status row; destinations are already in the full list.
                    timeSections: false,
                });
            }
            if (fullContainer) {
                // Default: all day. Optional: auto-pick band around next/first to shorten list.
                const bandKey = String(activeTimeBand || 'auto');
                // Robust auto-mode: pick band that actually contains the next/first departure.
                // This avoids browser/timezone quirks and always yields a non-empty band when possible.
                let autoBand = null;
                if (bandKey === 'auto') {
                    const idx = off === 0 ? busNextDepartureIndex(sortedAll, BUS_LATE_GRACE_MIN) : (sortedAll.length ? 0 : -1);
                    const raw = idx >= 0 ? String(sortedAll[idx].departure || '').trim() : '';
                    autoBand = raw ? busTimeBandForDeparture(raw) : null;
                    // Vandaag geen bus meer: toon de hele dag, anders lijkt een vroege (al vertrokken) nachtbus van morgen.
                    if (!autoBand && off === 0 && sortedAll.length) autoBand = 'all';
                    if (!autoBand) {
                        // If "next departure" can't be computed, choose a non-empty band around "now".
                        const nowBand = busTimeBandForNowAthens();
                        const counts = lastTimeBandCounts || { night: 0, morning: 0, midday: 0, evening: 0 };
                        const base = ['night', 'morning', 'midday', 'evening'];
                        const i = base.indexOf(nowBand);
                        const order = i < 0 ? base : [...base.slice(i), ...base.slice(0, i)];
                        autoBand = order.find((k) => (counts[k] || 0) > 0) || 'all';
                    }
                } else {
                    autoBand = bandKey;
                }
                const effectiveBand = autoBand || 'all';
                const showAll = effectiveBand === 'all';
                const filteredAllPre = showAll ? sortedAll : sortedAll.filter((b) => busTimeBandForDeparture(b.departure) === effectiveBand);
                // If the chosen band has no items, fall back to all.
                const filteredAll = (!showAll && filteredAllPre.length === 0) ? sortedAll : filteredAllPre;
                const effectiveForUi = (filteredAll === sortedAll) ? 'all' : effectiveBand;
                busRenderTimelineList(fullContainer, filteredAll, {
                    limit: 500,
                    routeDir: activeDir,
                    dayOffset: off,
                    timeSections: filteredAll === sortedAll,
                    activeTimeBand: effectiveForUi,
                    isAutoMode: bandKey === 'auto',
                    timeBandCounts: lastTimeBandCounts,
                    nextDepartureKey: lastNextDepartureKey,
                });
            }
        } else {
            const filtered = (viewMode === 'full')
                ? merged
                : (off === 0 ? busFilterRemainingToday(merged, BUS_LATE_GRACE_MIN) : merged);
            busRenderList(container, busSortByDeparture(filtered), {
                limit: viewMode === 'full' ? 500 : 8,
                routeDir: activeDir,
                dayOffset: off,
            });
        }
        if (lastUpdatedEl && savedAtIso) {
            lastUpdatedEl.textContent = busFormatLastUpdated(savedAtIso, dataSource);
        }
        updateDayChrome();
        busRefreshNextEtaDom();
    };

    if (fullContainer && !fullContainer._busTimebandHooked) {
        fullContainer._busTimebandHooked = true;
        fullContainer.addEventListener('bus:timeband', (e) => {
            const band = e && e.detail ? e.detail.band : null;
            activeTimeBand = band || 'all';
            const off = busClampDayOffset(activeDayOffset);
            if (!lastSortedAllForBands) return;
            try { localStorage.setItem('kalanera_bus_timeband', String(activeTimeBand)); } catch { /* ignore */ }
            const bandKey = String(activeTimeBand || 'all');
            const showAll = bandKey === 'all';
            const filteredAll = showAll ? lastSortedAllForBands : lastSortedAllForBands.filter((b) => busTimeBandForDeparture(b.departure) === bandKey);
            busRenderTimelineList(fullContainer, filteredAll, {
                limit: 500,
                routeDir: activeDir,
                dayOffset: off,
                timeSections: showAll,
                activeTimeBand: showAll ? 'all' : bandKey,
                isAutoMode: false,
                timeBandCounts: lastTimeBandCounts,
                nextDepartureKey: lastNextDepartureKey,
            });
        });
    }

    const renderFromCacheIfAny = () => {
        const slot = busReadCacheSlot(activeDir, activeDayOffset);
        if (!slot || !Array.isArray(slot.items)) return false;
        const normalized = slot.items.map(busNormalizeItem);
        renderFromNormalized(normalized, slot.savedAt, slot.dataSource);
        return true;
    };

    const load = async ({ force } = {}) => {
        if (retryBtn) retryBtn.hidden = true;
        setActiveDirUi(activeDir);

        const slot = busReadCacheSlot(activeDir, activeDayOffset);
        let canUseCache = slot && busCacheFresh(slot.savedAt) && Array.isArray(slot.items);

        if (!force && canUseCache) {
            try {
                const bundle = await loadBusScheduleRawBundle();
                const epoch = bundle?.generatedAt ? String(bundle.generatedAt) : '';
                const storedEpoch = localStorage.getItem(BUS_JSON_GENERATED_AT_KEY);
                if (epoch && storedEpoch && epoch !== storedEpoch) {
                    busClearScheduleLocalCache();
                    canUseCache = false;
                } else if (epoch) {
                    busSyncJsonGeneratedAt(epoch);
                }
            } catch { /* ignore */ }
        }

        if (!force && canUseCache) {
            renderFromCacheIfAny();
            void busPrefetchMissingDirs();
            return;
        }

        // Offline ook gewoon ophalen: de statische data/bus-schedule.json komt dan uit de service worker
        // (offline-voorraad, 3.1.154). Lukt dat niet, dan hieronder de eigen kopie (localStorage) of de foutmelding.

        if (isCombinedBusPage) {
            if (nextContainer) busRenderSkeleton(nextContainer, 1);
            if (fullContainer) busRenderSkeleton(fullContainer);
        } else {
            busRenderSkeleton(container);
        }
        try {
            const data = await busFetchSchedule(activeDir, activeDayOffset);
            const list = Array.isArray(data) ? data : (data && data.items ? data.items : []);
            const dataSource = busClassifyDataSource(data);
            busWriteCacheSlot(activeDir, activeDayOffset, list, dataSource);

            const normalized = list.map(busNormalizeItem);
            renderFromNormalized(normalized, busSavedAtFromFetch(data), dataSource);
            void refreshBusScheduleSeasonBadge();
            void busPrefetchMissingDirs();
        } catch (e) {
            const snap = await loadLocalDevBusSnapshot(activeDir, activeDayOffset);
            if (snap) {
                const list = Array.isArray(snap) ? snap : (snap.items || []);
                const dataSource = busClassifyDataSource(snap);
                busWriteCacheSlot(activeDir, activeDayOffset, list, dataSource);
                const normalized = list.map(busNormalizeItem);
                renderFromNormalized(normalized, busSavedAtFromFetch(snap), dataSource);
            } else if (!renderFromCacheIfAny()) {
                if (isCombinedBusPage) {
                    if (nextContainer) busRenderError(nextContainer, retryBtn);
                    if (fullContainer) busRenderError(fullContainer, retryBtn);
                } else {
                    busRenderError(container, retryBtn);
                }
            }
        }
    };

    if (dirSelect) {
        dirSelect.addEventListener('change', () => {
            const dir = dirSelect.value;
            if (!dir || !BUS_VALID_DIRS.includes(dir) || dir === activeDir) return;
            activeDir = dir;
            localStorage.setItem('kalanera_bus_dir', activeDir);
            load({ force: false });
        });
    }
    dirBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const dir = btn.getAttribute('data-bus-dir');
            if (!dir || !BUS_VALID_DIRS.includes(dir) || dir === activeDir) return;
            activeDir = dir;
            localStorage.setItem('kalanera_bus_dir', activeDir);
            load({ force: false });
        });
    });

    if (retryBtn) retryBtn.addEventListener('click', () => load({ force: true }));

    window.addEventListener('online', () => {
        void busPrefetchMissingDirs();
    });

    updateDayChrome();
    load({ force: false });
}
