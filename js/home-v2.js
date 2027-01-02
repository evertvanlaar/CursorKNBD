/* Stap 8b: homepage — "Vandaag in Kala Nera" (bus, weer, zee, zon) en het webcamvenster.
   Gebruikt de bus-functies uit app.js (zelfde gegevens en regels als de buspagina) en het weer uit js/v2.js. */
(function () {
    'use strict';
    if (!document.body.classList.contains('home-v2') || !window.KNv2) return;

    const { EL, beaufort, compass, nextSun, isNight, onWeather, loadWeather, openWeather } = window.KNv2;
    const T = EL ? {
        tomorrow: 'αύριο', inMin: (n) => `σε ${n} λ.`, inH: (h, m) => `σε ${h} ώ. ${m} λ.`, now: 'τώρα', then: (t) => `μετά ${t}`, late: 'ίσως καθυστερεί',
        bft: 'Μποφόρ', sunset: 'δύση', sunrise: 'ανατολή', seaNA: '—', close: 'Κλείσιμο',
        camTitle: 'Ζωντανή κάμερα', camAlt: 'Ζωντανή εικόνα από τη Μηλίνα, Πήλιο', camNote: 'Μηλίνα, Πήλιο. Η εικόνα ανανεώνεται κάθε 10 δευτερόλεπτα (meteology.gr).'
    } : {
        tomorrow: 'tomorrow', inMin: (n) => `in ${n} min`, inH: (h, m) => `in ${h} h ${m} min`, now: 'now', then: (t) => `then ${t}`, late: 'may be late',
        bft: 'Bft', sunset: 'sunset', sunrise: 'sunrise', seaNA: '—', close: 'Close',
        camTitle: 'Live webcam', camAlt: 'Live view from Milina, Pelion', camNote: 'Milina, Pelion. The image refreshes every 10 seconds (meteology.gr).'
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
            // Net vertrokken volgens de tijd: kan nog komen, dus blijft staan met de bus daarna erbij (zelfde regel als de buspagina)
            const next = today.find((t) => minutesOf(t) >= nowMin - BUS_LATE_GRACE_MIN);
            if (next) {
                const d = minutesOf(next) - nowMin;
                timeEl.textContent = next;
                const after = d < 0 ? today.find((t) => minutesOf(t) >= nowMin) : null;
                etaEl.textContent = d < 0 ? (after ? T.then(after) : T.late) : d === 0 ? T.now : d < 60 ? T.inMin(d) : T.inH(Math.floor(d / 60), d % 60);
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
    function renderWeather(w) {
        $('v2-temp').textContent = w ? `${Math.round(w.temp)}°` : '–';
        $('v2-wind').textContent = w ? `${beaufort(w.wind)} ${T.bft} ${compass(w.dir)}` : '';
        $('v2-sea').textContent = w && w.sea != null ? `${Math.round(w.sea)}°` : T.seaNA;
        lastWeather = w;
        renderSun();
    }
    // Toont steeds de eerstvolgende: na zonsondergang de zonsopkomst van morgen
    let lastWeather = null;
    function renderSun() {
        const s = nextSun(lastWeather);
        // Icoon hier, zodat de zon bij zonsondergang vanzelf een maan wordt
        $('v2-wx-icon').innerHTML = lastWeather && typeof weatherIconHtml === 'function' ? weatherIconHtml(lastWeather.code, isNight(lastWeather)) : '';
        $('v2-sunset').textContent = s ? `${T[s.kind]} ${s.time}` : '';
    }

    // ---------------------------------------------------------------- webcam
    // Eén net venster (mobiel en desktop) in plaats van het uitklappende paneel uit app.js
    const CAM_SRC = 'https://www.meteology.gr/cam/milina/index.php';
    let camTimer = null;
    function openWebcam() {
        let dlg = $('v2-cam-dialog');
        if (!dlg) {
            dlg = document.createElement('dialog');
            dlg.id = 'v2-cam-dialog';
            dlg.className = 'v2-weather v2-cam';
            dlg.innerHTML = `<div class="v2-weather__inner">
                <div class="v2-weather__head"><h2><span class="v2-cam__dot" aria-hidden="true"></span>${T.camTitle}</h2><button type="button" class="v2-weather__close" aria-label="${T.close}">✕</button></div>
                <div class="v2-cam__frame"><img alt="${T.camAlt}" width="1280" height="720"></div>
                <p class="v2-weather__note">${T.camNote}</p>
            </div>`;
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
            dlg.querySelector('.v2-weather__close').onclick = () => dlg.close();
            dlg.addEventListener('close', () => { clearInterval(camTimer); camTimer = null; });
        }
        const img = dlg.querySelector('img');
        const load = () => { img.src = `${CAM_SRC}?t=${Date.now()}`; };
        load();
        clearInterval(camTimer);
        camTimer = setInterval(load, 10000);
        if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    }
    const camWrap = $('floating-webcam');
    if (camWrap) {
        // Vangen vóór de knoppen van app.js het paneel openen of vergroten
        camWrap.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); openWebcam(); }, true);
    }

    // ---------------------------------------------------------------- start
    ['v2-weather-row', 'v2-sea-row'].forEach((id) => { const b = $(id); if (b) b.addEventListener('click', openWeather); });

    // Schuifbalken (categorieën, gebieden): zachte rand rechts zolang er nog meer staat
    function watchOverflow(el) {
        if (!el) return;
        // Hooguit één meting per beeldverversing: bij het vullen van de lijst komen er veel wijzigingen tegelijk binnen
        let queued = false;
        const upd = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                el.classList.toggle('is-overflow', el.scrollWidth > el.clientWidth + 2);
                el.classList.toggle('is-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
            });
        };
        el.addEventListener('scroll', upd, { passive: true });
        new ResizeObserver(upd).observe(el);
        new MutationObserver(upd).observe(el, { childList: true, subtree: true });
        upd();
    }
    watchOverflow(document.querySelector('.v2-chips'));
    watchOverflow(document.querySelector('.hub-filter-scroll'));

    renderBus();
    setInterval(() => { renderBus(); renderSun(); }, 60 * 1000);
    onWeather(renderWeather);
    loadWeather();
})();
