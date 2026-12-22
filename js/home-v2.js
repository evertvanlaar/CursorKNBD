/* Stap 8b: proefontwerp homepage — "Vandaag in Kala Nera" (bus, weer, zee, zon), weervenster, weergave licht/donker.
   Gebruikt de bus-functies uit app.js (zelfde gegevens en regels als de buspagina). */
(function () {
    'use strict';
    if (!document.body.classList.contains('home-v2')) return;

    const EL = (document.documentElement.lang || 'en') === 'el';
    const T = EL ? {
        tomorrow: 'αύριο', inMin: (n) => `σε ${n} λ.`, inH: (h, m) => `σε ${h} ώ. ${m} λ.`, now: 'τώρα',
        wind: 'άνεμος', bft: 'Μποφόρ', sunset: 'δύση', seaNA: '—', weatherTitle: 'Καιρός στα Καλά Νερά',
        today: 'Σήμερα', windLong: 'Άνεμος', sea: 'Θάλασσα', waves: 'Κύμα', sunsetLong: 'Δύση ηλίου', more: 'Αναλυτική πρόγνωση στο Meteoblue',
        stale: 'Τελευταία ενημέρωση', offline: 'Χωρίς σύνδεση: δεν υπάρχουν πρόσφατα στοιχεία καιρού.', close: 'Κλείσιμο',
        theme: 'Εμφάνιση', auto: 'Αυτόματα', light: 'Φωτεινή', dark: 'Σκοτεινή',
        dirs: ['Β', 'ΒΑ', 'Α', 'ΝΑ', 'Ν', 'ΝΔ', 'Δ', 'ΒΔ']
    } : {
        tomorrow: 'tomorrow', inMin: (n) => `in ${n} min`, inH: (h, m) => `in ${h} h ${m} min`, now: 'now',
        wind: 'wind', bft: 'Bft', sunset: 'sunset', seaNA: '—', weatherTitle: 'Weather in Kala Nera',
        today: 'Today', windLong: 'Wind', sea: 'Sea', waves: 'Waves', sunsetLong: 'Sunset', more: 'Full forecast on Meteoblue',
        stale: 'Last updated', offline: 'Offline: no recent weather data.', close: 'Close',
        theme: 'Display', auto: 'Automatic', light: 'Light', dark: 'Dark',
        dirs: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    };

    const $ = (id) => document.getElementById(id);

    // ---------------------------------------------------------------- bus
    function minutesOf(hm) {
        const m = /^(\d{1,2}):(\d{2})/.exec(String(hm || '').trim());
        return m ? (+m[1]) * 60 + (+m[2]) : null;
    }
    function hhmm(hm) {
        const v = minutesOf(hm);
        return v == null ? '' : `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
    }
    async function renderBus() {
        const timeEl = $('v2-bus-time'), etaEl = $('v2-bus-eta');
        if (!timeEl || typeof loadBusScheduleRawBundle !== 'function') return;
        try {
            const bundle = await loadBusScheduleRawBundle();
            if (!bundle || !bundle.rows) throw new Error('geen busgegevens');
            const nowMin = minutesOf(busNowAthensParts().hm);
            const today = busFilterRawRowsToResponse(bundle.rows, 'volos', 0).items
                .map((r) => hhmm(busDepTimeRaw(r))).filter(Boolean);
            const next = today.find((t) => minutesOf(t) >= nowMin);
            if (next) {
                const d = minutesOf(next) - nowMin;
                timeEl.textContent = next;
                etaEl.textContent = d <= 0 ? T.now : d < 60 ? T.inMin(d) : T.inH(Math.floor(d / 60), d % 60);
            } else {
                const tom = busFilterRawRowsToResponse(bundle.rows, 'volos', 1).items.map((r) => hhmm(busDepTimeRaw(r))).filter(Boolean);
                timeEl.textContent = tom[0] || '–';
                etaEl.textContent = tom[0] ? T.tomorrow : '';
            }
        } catch (e) {
            timeEl.textContent = '–';
            etaEl.textContent = '';
        }
    }

    // ---------------------------------------------------------------- weer
    const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=39.30&longitude=23.12&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day&daily=temperature_2m_max,temperature_2m_min,sunset&timezone=Europe%2FAthens&forecast_days=1';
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
            sea: sea?.current?.sea_surface_temperature ?? null, waves: sea?.current?.wave_height ?? null
        };
        try { localStorage.setItem(WX_KEY, JSON.stringify(data)); } catch (e) { /* vol of geblokkeerd */ }
        return data;
    }
    function cachedWeather() {
        try {
            const d = JSON.parse(localStorage.getItem(WX_KEY) || 'null');
            return d && Date.now() - d.at < 6 * 3600 * 1000 ? d : null;
        } catch (e) { return null; }
    }
    let weather = null;
    function renderWeather() {
        const w = weather;
        $('v2-temp').textContent = w ? `${Math.round(w.temp)}°` : '–';
        $('v2-wind').textContent = w ? `${beaufort(w.wind)} ${T.bft} ${compass(w.dir)}` : '';
        $('v2-sea').textContent = w && w.sea != null ? `${Math.round(w.sea)}°` : T.seaNA;
        $('v2-sunset').textContent = w && w.sunset ? `${T.sunset} ${w.sunset}` : '';
    }
    async function loadWeather() {
        weather = cachedWeather();
        renderWeather();
        const fresh = await fetchWeather();
        if (fresh) { weather = fresh; renderWeather(); }
    }

    function openWeather() {
        let dlg = $('v2-weather-dialog');
        if (!dlg) {
            dlg = document.createElement('dialog');
            dlg.id = 'v2-weather-dialog';
            dlg.className = 'v2-weather';
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
        }
        const w = weather;
        const meteo = EL ? 'https://www.meteoblue.com/el/weather/forecast/week/kal%c3%a1-ner%c3%a1_greece_261556' : 'https://www.meteoblue.com/en/weather/forecast/week/kal%c3%a1-ner%c3%a1_greece_261556';
        const fmt = (v, u = '°') => (v == null ? '—' : `${Math.round(v)}${u}`);
        const time = w ? new Intl.DateTimeFormat(EL ? 'el-GR' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Athens' }).format(new Date(w.at)) : '';
        dlg.innerHTML = `<div class="v2-weather__inner">
            <div class="v2-weather__head"><h2>${T.weatherTitle}</h2><button type="button" class="v2-weather__close" aria-label="${T.close}">✕</button></div>
            ${w ? `<div class="v2-weather__now"><span class="v2-weather__temp">${fmt(w.temp)}</span><span class="v2-weather__desc">${wmoText(w.code)}</span></div>
            <dl>
              <dt>${T.today}</dt><dd>${fmt(w.min)} – ${fmt(w.max)}</dd>
              <dt>${T.windLong}</dt><dd>${beaufort(w.wind)} ${T.bft} ${compass(w.dir)} (${Math.round(w.wind)} km/h)</dd>
              <dt>${T.sea}</dt><dd>${fmt(w.sea)}</dd>
              <dt>${T.waves}</dt><dd>${w.waves == null ? '—' : `${String(w.waves.toFixed(1)).replace('.', EL ? ',' : '.')} m`}</dd>
              <dt>${T.sunsetLong}</dt><dd>${w.sunset || '—'}</dd>
            </dl>
            <p class="v2-weather__note">${T.stale}: ${time} (Open-Meteo)</p>` : `<p class="v2-weather__note">${T.offline}</p>`}
            <a class="v2-weather__more" href="${meteo}" target="_blank" rel="noopener">${T.more} ↗</a>
        </div>`;
        dlg.querySelector('.v2-weather__close').onclick = () => dlg.close();
        if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    }

    // ---------------------------------------------------------------- weergave
    const THEME_KEY = 'kalanera_theme';
    function applyTheme() {
        let pref = 'auto';
        try { pref = localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { /* */ }
        const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', dark ? '#0f1a1f' : '#4a6c4a');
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
    // In het More-menu: bovenaan de keuze licht/donker (het menu wordt bij elke opening opnieuw opgebouwd)
    new MutationObserver(() => {
        const c = $('more-sheet-content');
        if (c && c.childElementCount && !c.querySelector('.v2-theme')) c.prepend(themeSection());
    }).observe(document.body, { childList: true, subtree: true });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    applyTheme();

    // ---------------------------------------------------------------- start
    const wxOpen = $('weather-open');
    if (wxOpen) wxOpen.addEventListener('click', (e) => { e.preventDefault(); openWeather(); });
    ['v2-weather-row', 'v2-sea-row'].forEach((id) => { const b = $(id); if (b) b.addEventListener('click', openWeather); });

    // Schuifbalken (categorieën, gebieden): zachte rand rechts zolang er nog meer staat
    function watchOverflow(el) {
        if (!el) return;
        const upd = () => {
            el.classList.toggle('is-overflow', el.scrollWidth > el.clientWidth + 2);
            el.classList.toggle('is-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
        };
        el.addEventListener('scroll', upd, { passive: true });
        new ResizeObserver(upd).observe(el);
        new MutationObserver(upd).observe(el, { childList: true, subtree: true });
        upd();
    }
    watchOverflow(document.querySelector('.v2-chips'));
    watchOverflow(document.querySelector('.hub-filter-scroll'));

    renderBus();
    setInterval(renderBus, 60 * 1000);
    loadWeather();
})();
