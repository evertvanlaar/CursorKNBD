/* Stap 8b: homepage — "Vandaag in Kala Nera" (bus, weer, zee, zon) en het webcamvenster.
   Gebruikt de bus-functies uit app.js (zelfde gegevens en regels als de buspagina) en het weer uit js/v2.js. */
(function () {
    'use strict';
    if (!document.body.classList.contains('home-v2') || !window.KNv2) return;

    const { EL, beaufort, compass, nextSun, onWeather, loadWeather, openWeather } = window.KNv2;
    const T = EL ? {
        tomorrow: 'αύριο', inMin: (n) => `σε ${n} λ.`, inH: (h, m) => `σε ${h} ώ. ${m} λ.`, now: 'τώρα', then: (t) => `μετά ${t}`, late: 'ίσως καθυστερεί',
        bft: 'Μποφόρ', sunset: 'δύση', sunrise: 'ανατολή', seaNA: '—', close: 'Κλείσιμο',
        camTitle: 'Ζωντανή κάμερα', camAlt: 'Ζωντανή εικόνα από τη Μηλίνα, Πήλιο', camNote: 'Μηλίνα, Πήλιο. Η εικόνα ανανεώνεται κάθε 10 δευτερόλεπτα (meteology.gr).',
        camPick: 'Επιλογή κάμερας', milina: 'Μηλίνα', vizitsa: 'Βυζίτσα', vizAlt: 'Εικόνα από τη Βυζίτσα, Πήλιο',
        vizNote: 'Βυζίτσα, Πήλιο. Νέα εικόνα κάθε 2 λεπτά. Πατήστε την εικόνα για ζωντανό βίντεο στο SkylineWebcams.'
    } : {
        tomorrow: 'tomorrow', inMin: (n) => `in ${n} min`, inH: (h, m) => `in ${h} h ${m} min`, now: 'now', then: (t) => `then ${t}`, late: 'may be late',
        bft: 'Bft', sunset: 'sunset', sunrise: 'sunrise', seaNA: '—', close: 'Close',
        camTitle: 'Live webcam', camAlt: 'Live view from Milina, Pelion', camNote: 'Milina, Pelion. The image refreshes every 10 seconds (meteology.gr).',
        camPick: 'Choose a camera', milina: 'Milina', vizitsa: 'Vizitsa', vizAlt: 'View from Vizitsa, Pelion',
        vizNote: 'Vizitsa, Pelion. New image every 2 minutes. Tap the image for live video on SkylineWebcams.'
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
        $('v2-sunset').textContent = s ? `${T[s.kind]} ${s.time}` : '';
    }

    // ---------------------------------------------------------------- webcam
    // Eén net venster (mobiel en desktop) in plaats van het uitklappende paneel uit app.js
    const CAM_SRC = 'https://www.meteology.gr/cam/milina/index.php';
    // Officiële insluitcode van SkylineWebcams: ongewijzigd laten (hun voorwaarden). Het beeld ververst bij hen elke 2 minuten;
    // live video mag alleen op hun eigen site. In een iframe, zodat de code letterlijk blijft en toch opnieuw geladen kan worden.
    const VIZITSA_EMBED = '<a href="https://www.skylinewebcams.com/en/webcam/ellada/thessalia/magnesia/vizitsa-pelion.html" target="_blank"><img src="https://embed.skylinewebcams.com/img/2861.jpg" alt="【LIVE】 Live Cam Vizítsa - Pelion | SkylineWebcams"></a>';
    const VIZITSA_DOC = `<!doctype html><html lang="en"><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b1418;overflow:hidden}a,img{display:block;width:100%;height:100%}img{object-fit:contain}a:focus-visible{outline:3px solid #fff;outline-offset:-3px}</style>${VIZITSA_EMBED}</html>`;
    let camTimer = null;
    function showCam(dlg, cam) {
        const frame = dlg.querySelector('.v2-cam__frame');
        dlg.querySelectorAll('.v2-cam__tab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cam === cam)));
        dlg.querySelector('.v2-cam__note').textContent = cam === 'vizitsa' ? T.vizNote : T.camNote;
        frame.replaceChildren();
        clearInterval(camTimer);
        let load;
        if (cam === 'vizitsa') {
            load = () => {
                const fr = document.createElement('iframe');
                fr.title = T.vizAlt;
                fr.srcdoc = VIZITSA_DOC;
                frame.replaceChildren(fr);
            };
        } else {
            const img = document.createElement('img');
            img.alt = T.camAlt; img.width = 1280; img.height = 720;
            frame.append(img);
            load = () => { img.src = `${CAM_SRC}?t=${Date.now()}`; };
        }
        load();
        camTimer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, cam === 'vizitsa' ? 120000 : 10000);
    }
    function openWebcam() {
        let dlg = $('v2-cam-dialog');
        if (!dlg) {
            dlg = document.createElement('dialog');
            dlg.id = 'v2-cam-dialog';
            dlg.className = 'v2-weather v2-cam';
            dlg.innerHTML = `<div class="v2-weather__inner">
                <div class="v2-weather__head"><h2><span class="v2-cam__dot" aria-hidden="true"></span>${T.camTitle}</h2><button type="button" class="v2-weather__close" aria-label="${T.close}">✕</button></div>
                <div class="v2-cam__tabs" role="group" aria-label="${T.camPick}"><button type="button" class="v2-cam__tab" data-cam="milina">${T.milina}</button><button type="button" class="v2-cam__tab" data-cam="vizitsa">${T.vizitsa}</button></div>
                <div class="v2-cam__frame"></div>
                <p class="v2-weather__note v2-cam__note" aria-live="polite"></p>
            </div>`;
            document.body.appendChild(dlg);
            dlg.addEventListener('click', (e) => {
                if (e.target === dlg) return dlg.close();
                const tab = e.target.closest('.v2-cam__tab');
                if (tab && tab.getAttribute('aria-pressed') !== 'true') showCam(dlg, tab.dataset.cam);
            });
            dlg.querySelector('.v2-weather__close').onclick = () => dlg.close();
            dlg.addEventListener('close', () => { clearInterval(camTimer); camTimer = null; });
        }
        showCam(dlg, 'milina');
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
