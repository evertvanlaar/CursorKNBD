/* Stap 8: gedeeld nieuw ontwerp voor alle pagina's (body.v2).
   Weervenster vanuit de kop, weergave licht/donker (keuze in More en knop op desktop).
   Donker alleen op pagina's die er al op zijn ingericht (body.v2-dark); de rest blijft licht tot die aan de beurt is. */
(function () {
    'use strict';
    if (!document.body.classList.contains('v2')) return;

    const EL = (document.documentElement.lang || 'en') === 'el';
    const T = EL ? {
        bft: 'Μποφόρ', weatherTitle: 'Καιρός στα Καλά Νερά',
        today: 'Σήμερα', windLong: 'Άνεμος', sea: 'Θάλασσα', waves: 'Κύμα', sunriseLong: 'Ανατολή ηλίου', sunsetLong: 'Δύση ηλίου', more: 'Αναλυτική πρόγνωση στο Meteoblue',
        stale: 'Τελευταία ενημέρωση', offline: 'Χωρίς σύνδεση: δεν υπάρχουν πρόσφατα στοιχεία καιρού.', close: 'Κλείσιμο',
        theme: 'Εμφάνιση', auto: 'Αυτόματα', light: 'Φωτεινή', dark: 'Σκοτεινή', toLight: 'Φωτεινή εμφάνιση', toDark: 'Σκοτεινή εμφάνιση',
        dirs: ['Β', 'ΒΑ', 'Α', 'ΝΑ', 'Ν', 'ΝΔ', 'Δ', 'ΒΔ']
    } : {
        bft: 'Bft', weatherTitle: 'Weather in Kala Nera',
        today: 'Today', windLong: 'Wind', sea: 'Sea', waves: 'Waves', sunriseLong: 'Sunrise', sunsetLong: 'Sunset', more: 'Full forecast on Meteoblue',
        stale: 'Last updated', offline: 'Offline: no recent weather data.', close: 'Close',
        theme: 'Display', auto: 'Automatic', light: 'Light', dark: 'Dark', toLight: 'Switch to light', toDark: 'Switch to dark',
        dirs: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    };
    const $ = (id) => document.getElementById(id);

    // ---------------------------------------------------------------- weer
    const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=39.30&longitude=23.12&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=Europe%2FAthens&forecast_days=2';
    const SEA_URL = 'https://marine-api.open-meteo.com/v1/marine?latitude=39.30&longitude=23.12&current=sea_surface_temperature,wave_height&timezone=Europe%2FAthens';
    const WX_KEY = 'kalanera_v2_weather';

    function beaufort(kmh) {
        const lim = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
        let b = 0; while (b < lim.length && kmh >= lim[b]) b++;
        return b;
    }
    function compass(deg) { return T.dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8]; }
    function wmoText(code) {
        const en = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Snow', 73: 'Snow', 75: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };
        const el = { 0: 'Αίθριος', 1: 'Σχεδόν αίθριος', 2: 'Λίγα σύννεφα', 3: 'Συννεφιά', 45: 'Ομίχλη', 48: 'Ομίχλη', 51: 'Ψιχάλα', 53: 'Ψιχάλα', 55: 'Ψιχάλα', 61: 'Ασθενής βροχή', 63: 'Βροχή', 65: 'Δυνατή βροχή', 71: 'Χιόνι', 73: 'Χιόνι', 75: 'Χιόνι', 80: 'Μπόρες', 81: 'Μπόρες', 82: 'Ισχυρές μπόρες', 95: 'Καταιγίδα', 96: 'Καταιγίδα', 99: 'Καταιγίδα' };
        return (EL ? el : en)[code] || '';
    }
    async function fetchWeather() {
        const [wx, sea] = await Promise.all([
            fetch(WX_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch(SEA_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        ]);
        if (!wx || !wx.current) return null;
        const data = {
            at: Date.now(),
            temp: wx.current.temperature_2m, code: wx.current.weather_code,
            wind: wx.current.wind_speed_10m, dir: wx.current.wind_direction_10m,
            max: wx.daily?.temperature_2m_max?.[0], min: wx.daily?.temperature_2m_min?.[0],
            sunset: (wx.daily?.sunset?.[0] || '').slice(11, 16),
            sunrise: (wx.daily?.sunrise?.[0] || '').slice(11, 16),
            sunrises: wx.daily?.sunrise || [], sunsets: wx.daily?.sunset || [], // vandaag en morgen, lokale tijd Athene
            sea: sea?.current?.sea_surface_temperature ?? null, waves: sea?.current?.wave_height ?? null
        };
        try { localStorage.setItem(WX_KEY, JSON.stringify(data)); } catch (e) { /* vol of geblokkeerd */ }
        return data;
    }
    function cachedWeather() {
        try {
            const d = JSON.parse(localStorage.getItem(WX_KEY) || 'null');
            return d && d.sunrises && Date.now() - d.at < 6 * 3600 * 1000 ? d : null; // zonder zonsopkomst (van voor 3.2.6): opnieuw ophalen
        } catch (e) { return null; }
    }
    let weather = cachedWeather();
    const listeners = [];
    let loading = null;
    function loadWeather() {
        if (!loading) {
            loading = fetchWeather().then((fresh) => {
                if (fresh) { weather = fresh; listeners.forEach((cb) => cb(weather)); }
                return weather;
            });
        }
        return loading;
    }
    // Eerstvolgende zonsopkomst of zonsondergang (tijden van Open-Meteo zijn lokale tijd Athene, zonder zone)
    function nextSun(w) {
        if (!w) return null;
        const now = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(' ', 'T');
        const ev = [];
        (w.sunrises || []).forEach((t) => ev.push({ kind: 'sunrise', at: t }));
        (w.sunsets || []).forEach((t) => ev.push({ kind: 'sunset', at: t }));
        const next = ev.filter((e) => e.at && e.at > now).sort((a, b) => (a.at < b.at ? -1 : 1))[0];
        if (next) return { kind: next.kind, time: next.at.slice(11, 16) };
        return w.sunset ? { kind: 'sunset', time: w.sunset } : null; // oud bewaard weer zonder zonsopkomst
    }
    // Nacht = de eerstvolgende is de zonsopkomst; rekent met de klok, dus klopt ook met bewaard weer
    function isNight(w) { const s = nextSun(w); return !!s && s.kind === 'sunrise'; }
    function onWeather(cb) { listeners.push(cb); cb(weather); }

    function openWeather() {
        let dlg = $('v2-weather-dialog');
        if (!dlg) {
            dlg = document.createElement('dialog');
            dlg.id = 'v2-weather-dialog';
            dlg.className = 'v2-weather';
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
        }
        const render = () => {
            const w = weather;
            const meteo = EL ? 'https://www.meteoblue.com/el/weather/forecast/week/kal%c3%a1-ner%c3%a1_greece_261556' : 'https://www.meteoblue.com/en/weather/forecast/week/kal%c3%a1-ner%c3%a1_greece_261556';
            const fmt = (v, u = '°') => (v == null ? '—' : `${Math.round(v)}${u}`);
            const time = w ? new Intl.DateTimeFormat(EL ? 'el-GR' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Athens' }).format(new Date(w.at)) : '';
            dlg.innerHTML = `<div class="v2-weather__inner">
            <div class="v2-weather__head"><h2>${T.weatherTitle}</h2><button type="button" class="v2-weather__close" aria-label="${T.close}">✕</button></div>
            ${w ? `<div class="v2-weather__now">${typeof weatherIconHtml === 'function' ? `<span class="v2-weather__icon">${weatherIconHtml(w.code, isNight(w))}</span>` : ''}<span class="v2-weather__temp">${fmt(w.temp)}</span><span class="v2-weather__desc">${wmoText(w.code)}</span></div>
            <dl>
              <dt>${T.today}</dt><dd>${fmt(w.min)} – ${fmt(w.max)}</dd>
              <dt>${T.windLong}</dt><dd>${beaufort(w.wind)} ${T.bft} ${compass(w.dir)} (${Math.round(w.wind)} km/h)</dd>
              <dt>${T.sea}</dt><dd>${fmt(w.sea)}</dd>
              <dt>${T.waves}</dt><dd>${w.waves == null ? '—' : `${String(w.waves.toFixed(1)).replace('.', EL ? ',' : '.')} m`}</dd>
              ${w.sunrise ? `<dt>${T.sunriseLong}</dt><dd>${w.sunrise}</dd>` : ''}
              <dt>${T.sunsetLong}</dt><dd>${w.sunset || '—'}</dd>
            </dl>
            <p class="v2-weather__note">${T.stale}: ${time} (Open-Meteo)</p>` : `<p class="v2-weather__note">${T.offline}</p>`}
            <a class="v2-weather__more" href="${meteo}" target="_blank" rel="noopener">${T.more} ↗</a>
        </div>`;
            dlg.querySelector('.v2-weather__close').onclick = () => dlg.close();
        };
        render();
        if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
        if (!weather) loadWeather().then(() => { if (dlg.open) render(); });
    }

    // ---------------------------------------------------------------- weergave
    const THEME_KEY = 'kalanera_theme';
    const darkReady = document.body.classList.contains('v2-dark');
    const svg = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICON_SUN = svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
    const ICON_MOON = svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>');
    function themePref() {
        try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; }
    }
    function applyTheme() {
        const pref = themePref();
        const dark = darkReady && (pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches));
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', dark ? '#0f1a1f' : '#4a6c4a');
        const tg = $('v2-theme-toggle');
        if (tg) {
            tg.innerHTML = dark ? ICON_SUN : ICON_MOON;
            tg.setAttribute('aria-label', dark ? T.toLight : T.toDark);
            tg.title = dark ? T.toLight : T.toDark;
        }
        return pref;
    }
    function themeSection() {
        const pref = applyTheme();
        const sec = document.createElement('section');
        sec.className = 'v2-theme';
        sec.innerHTML = `<h3>${T.theme}</h3><div class="v2-theme__seg" role="group" aria-label="${T.theme}">
            ${['auto', 'light', 'dark'].map((k) => `<button type="button" data-theme-pick="${k}" aria-pressed="${pref === k}">${T[k]}</button>`).join('')}</div>`;
        sec.addEventListener('click', (e) => {
            const b = e.target.closest('[data-theme-pick]'); if (!b) return;
            try { localStorage.setItem(THEME_KEY, b.dataset.themePick); } catch (err) { /* */ }
            applyTheme();
            sec.querySelectorAll('[data-theme-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        });
        return sec;
    }
    if (darkReady) {
        // In het More-menu: de keuze licht/donker, onder de app en boven Over ons (het menu wordt bij elke opening opnieuw opgebouwd)
        new MutationObserver(() => {
            const c = $('more-sheet-content');
            if (c && c.childElementCount && !c.querySelector('.v2-theme')) c.insertBefore(themeSection(), c.querySelector('.more-about'));
        }).observe(document.body, { childList: true, subtree: true });
        // Desktop: zon/maan-knop in de kop, naast de taalknop
        const navList = $('nav-list');
        const langLi = navList && navList.querySelector('a.lang-link')?.closest('li');
        if (navList && langLi) {
            const li = document.createElement('li');
            li.className = 'v2-theme-toggle-item';
            li.innerHTML = '<button type="button" id="v2-theme-toggle" class="v2-theme-toggle"></button>';
            navList.insertBefore(li, langLi.nextSibling);
            li.querySelector('button').addEventListener('click', () => {
                const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                try { localStorage.setItem(THEME_KEY, isDark ? 'light' : 'dark'); } catch (e) { /* */ }
                applyTheme();
            });
        }
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    }
    applyTheme();

    // ---------------------------------------------------------------- cookiemelding
    // Google Analytics laadt pas na 'Accept' (zie tools/build/consent-ga.mjs voor het script in de <head>).
    // Keuze in localStorage; later te wijzigen via 'Cookies' in de voettekst, het More-menu en de privacypagina.
    const CONSENT_KEY = 'kalanera_consent';
    const C = EL ? {
        text: 'Χρησιμοποιούμε ένα cookie στατιστικών (Google Analytics) για να βλέπουμε πώς χρησιμοποιείται ο οδηγός. Μένει ανενεργό μέχρι να το αποδεχτείτε.',
        privacy: 'Απόρρητο', accept: 'Αποδοχή', reject: 'Απόρριψη', cookies: 'Cookies'
    } : {
        text: 'We use one analytics cookie (Google Analytics) to see how the guide is used. It stays off until you accept.',
        privacy: 'Privacy', accept: 'Accept', reject: 'Reject', cookies: 'Cookies'
    };
    // Na een weigering vragen we het na 12 maanden opnieuw; een akkoord blijft gelden tot de gebruiker het wijzigt.
    const CONSENT_AT = 'kalanera_consent_at';
    const REASK_MS = 365 * 24 * 60 * 60 * 1000;
    function readConsent() {
        try {
            const v = localStorage.getItem(CONSENT_KEY);
            if (v === 'granted') return v;
            if (v !== 'denied') return null;
            const at = Number(localStorage.getItem(CONSENT_AT));
            if (!at) { localStorage.setItem(CONSENT_AT, String(Date.now())); return v; } // weigering van voor deze regel: telt vanaf nu
            if (Date.now() - at > REASK_MS) { localStorage.removeItem(CONSENT_KEY); localStorage.removeItem(CONSENT_AT); return null; }
            return v;
        } catch (e) { return null; }
    }
    function clearGaCookies() {
        const host = location.hostname.replace(/^www\./, '');
        document.cookie.split('; ').map((c) => c.split('=')[0]).filter((n) => n === '_ga' || n.startsWith('_ga_')).forEach((n) => {
            [`; domain=.${host}`, `; domain=${host}`, ''].forEach((d) => { document.cookie = `${n}=; Max-Age=0; path=/${d}`; });
        });
    }
    function chooseConsent(v) {
        try { localStorage.setItem(CONSENT_KEY, v); localStorage.setItem(CONSENT_AT, String(Date.now())); } catch (e) { /* */ }
        if (v === 'granted') {
            if (typeof window.knLoadGa === 'function') window.knLoadGa();
        } else {
            if (window.__knGa && typeof window.gtag === 'function') window.gtag('consent', 'update', { analytics_storage: 'denied' });
            clearGaCookies();
        }
        document.querySelectorAll('.kn-consent').forEach((x) => x.remove());
    }
    function openConsent() {
        if (document.querySelector('.kn-consent')) return;
        const box = document.createElement('div');
        box.className = 'kn-consent';
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', C.cookies);
        box.innerHTML = `<p>${C.text} <a href="/privacy${EL ? '-el' : ''}.html">${C.privacy}</a></p>
            <div class="kn-consent__actions"><button type="button" class="kn-consent__btn" data-consent="denied">${C.reject}</button><button type="button" class="kn-consent__btn" data-consent="granted">${C.accept}</button></div>`;
        box.addEventListener('click', (e) => { const b = e.target.closest('[data-consent]'); if (b) chooseConsent(b.dataset.consent); });
        document.body.appendChild(box);
    }
    // Knoppen 'Cookies' (voettekst, More-menu, privacypagina) openen de keuze opnieuw
    document.addEventListener('click', (e) => {
        const t = e.target.closest('[data-kn-consent]');
        if (!t) return;
        e.preventDefault();
        if (t.closest('.more-sheet')) { const close = document.querySelector('.more-sheet-close'); if (close) close.click(); }
        openConsent();
    });
    const footLinks = document.querySelector('.v2-footer__links');
    if (footLinks && !footLinks.querySelector('[data-kn-consent]')) {
        const li = document.createElement('li');
        li.innerHTML = `<button type="button" class="v2-footer__cookies" data-kn-consent>${C.cookies}</button>`;
        const social = footLinks.querySelector('.footer-column');
        footLinks.insertBefore(li, social || null);
    }
    if (readConsent() === null && !/\/offline\.html$/.test(location.pathname)) openConsent();

    // ---------------------------------------------------------------- start
    const wxOpen = $('weather-open');
    if (wxOpen) wxOpen.addEventListener('click', (e) => { e.preventDefault(); openWeather(); });

    // Jaartal in de voettekst loopt vanzelf mee; het jaar in de HTML is alleen voor wie geen JavaScript heeft
    document.querySelectorAll('.footer-legal').forEach((p) => {
        p.textContent = p.textContent.replace(/©\s*20\d\d/, `© ${new Date().getFullYear()}`);
    });

    window.KNv2 = { EL, beaufort, compass, nextSun, isNight, onWeather, loadWeather, openWeather };
})();
