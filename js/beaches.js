/* Strandenpagina's: keuze (alles, dichtbij, Blauwe Vlag), de volgende bussen naar Afissos en de lijsten met eten en drinken.
   Zonder script of netwerk blijft de vaste tekst in de HTML staan. */
(function () {
    'use strict';
    const EL = (document.documentElement.lang || 'en') === 'el';
    const $ = (id) => document.getElementById(id);

    // ---------------------------------------------------------------- keuze
    const buttons = Array.from(document.querySelectorAll('.bch-filter [data-show]'));
    function show(kind) {
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.show === kind)));
        document.querySelectorAll('.bch-stop').forEach((s) => {
            s.hidden = kind !== 'all' && !s.hasAttribute(kind === 'near' ? 'data-near' : 'data-flag');
        });
        document.querySelectorAll('.bch-subs li').forEach((li) => { li.hidden = kind === 'flag' && !li.hasAttribute('data-flag'); });
    }
    buttons.forEach((b) => b.addEventListener('click', () => show(b.dataset.show)));

    // ---------------------------------------------------------------- bus naar Afissos (zelfde gegevens als de buspagina)
    async function renderBus() {
        const el = $('bch-bus-times');
        if (!el || typeof loadBusScheduleRawBundle !== 'function') return;
        try {
            const bundle = await loadBusScheduleRawBundle();
            const min = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v).trim()); return m ? m[1] * 60 + +m[2] : null; };
            const times = (day) => busFilterRawRowsToResponse(bundle.rows, 'afissos', day).items.map((r) => String(busDepTimeRaw(r)).trim()).filter((v) => min(v) != null);
            const now = min(busNowAthensParts().hm);
            let day = EL ? 'Σήμερα' : 'Today';
            let list = times(0).filter((v) => min(v) >= now);
            if (!list.length) { day = EL ? 'Αύριο' : 'Tomorrow'; list = times(1); }
            if (!list.length) return;
            el.textContent = `${day}: ${list.slice(0, 4).join(' · ')}`;
            el.hidden = false;
        } catch (e) { /* de link naar alle bustijden blijft staan */ }
    }

    // ---------------------------------------------------------------- eten en drinken: altijd alles, op alfabet
    async function renderPlaces() {
        const lists = Array.from(document.querySelectorAll('.bch-places'));
        if (!lists.length) return;
        try {
            const res = await fetch('/data/local-businesses.json');
            const rows = (await res.json()).rows.filter((b) => b.Status === 'Active');
            if (!rows.length) return;
            const count = {};
            lists.forEach((ul) => {
                const { places, cat } = ul.dataset;
                const items = rows.filter((b) => b.Location === places && b.Category === cat).map((b) => ({
                    name: (EL && b.Name_EL) || b.Name,
                    slug: b.Name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
                })).sort((a, b) => a.name.localeCompare(b.name, EL ? 'el' : 'en'));
                count[places] = (count[places] || 0) + items.length;
                ul.parentElement.hidden = !items.length;
                ul.replaceChildren(...items.map((it) => {
                    const li = document.createElement('li'), a = document.createElement('a');
                    a.href = `/business/${it.slug}${EL ? '-el' : ''}.html`;
                    a.textContent = it.name;
                    li.append(a);
                    return li;
                }));
            });
            document.querySelectorAll('[data-count]').forEach((s) => { if (count[s.dataset.count]) s.textContent = count[s.dataset.count]; });
        } catch (e) { /* vaste lijst blijft staan */ }
    }

    // ---------------------------------------------------------------- foto's vergroten (opmaak van de fotopagina, plus naam en licentie van de maker)
    const FULL = { 'kala-nera-air': '/photogallery/full/AddText_08-06-05.25.05.webp', 'kala-nera-beach': '/photogallery/full/20260708_082748.webp', 'kala-nera-pier': '/photogallery/full/AISelect_20260701_091415_Facebook.webp' }; // grotere, onbijgesneden versie
    function initZoom() {
        const imgs = Array.from(document.querySelectorAll('.bch-photo, .bch-hero'));
        if (!imgs.length || typeof HTMLDialogElement === 'undefined') return;
        const T = EL
            ? { open: 'Μεγέθυνση φωτογραφίας', close: 'Κλείσιμο', prev: 'Προηγούμενη φωτογραφία', next: 'Επόμενη φωτογραφία' }
            : { open: 'Enlarge photo', close: 'Close', prev: 'Previous photo', next: 'Next photo' };
        const dlg = document.createElement('dialog');
        dlg.className = 'biz-detail-photo-lightbox photo-gallery-lightbox bch-zoom';
        dlg.innerHTML = `<button type="button" class="biz-detail-photo-lightbox__close" aria-label="${T.close}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
            <button type="button" class="photo-gallery-lightbox__nav photo-gallery-lightbox__nav--prev" aria-label="${T.prev}"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
            <button type="button" class="photo-gallery-lightbox__nav photo-gallery-lightbox__nav--next" aria-label="${T.next}"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
            <figure class="biz-detail-photo-lightbox__figure"><img class="biz-detail-photo-lightbox__img" alt=""></figure>
            <div class="bch-zoom__foot" aria-live="polite"><p class="bch-zoom__text"></p><p class="bch-zoom__credit"></p></div>`;
        document.body.append(dlg);
        const big = dlg.querySelector('img'), text = dlg.querySelector('.bch-zoom__text'), credit = dlg.querySelector('.bch-zoom__credit');
        const prev = dlg.querySelector('.photo-gallery-lightbox__nav--prev'), next = dlg.querySelector('.photo-gallery-lightbox__nav--next');
        let set = [], at = 0;
        const go = (i) => {
            at = (i + set.length) % set.length;
            const img = set[at];
            const name = (/([^/]+)\.webp$/.exec(img.getAttribute('src')) || [])[1];
            big.src = FULL[name] || img.src;
            big.alt = img.alt;
            text.textContent = `${at + 1} / ${set.length} · ${img.alt}`;
            const by = img.parentElement.nextElementSibling;
            credit.replaceChildren(...(by && by.classList.contains('bch-credit') ? Array.from(by.cloneNode(true).childNodes) : []));
        };
        const open = (img) => {
            set = imgs.filter((x) => x.getClientRects().length); // alleen wat door de keuzeknoppen zichtbaar is
            prev.hidden = next.hidden = set.length < 2;
            go(set.indexOf(img));
            dlg.showModal();
        };
        imgs.forEach((img) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bch-zoombtn';
            b.setAttribute('aria-label', `${T.open}: ${img.alt}`);
            img.replaceWith(b);
            b.append(img);
            b.insertAdjacentHTML('beforeend', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>');
            b.addEventListener('click', () => open(img));
        });
        prev.addEventListener('click', () => go(at - 1));
        next.addEventListener('click', () => go(at + 1));
        dlg.querySelector('.biz-detail-photo-lightbox__close').addEventListener('click', () => dlg.close());
        dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.tagName === 'FIGURE') dlg.close(); });
        dlg.addEventListener('close', () => big.removeAttribute('src'));
        dlg.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
        });
        let x = null, y = 0;
        dlg.addEventListener('touchstart', (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
        dlg.addEventListener('touchend', (e) => {
            if (x === null || e.touches.length || (window.visualViewport && visualViewport.scale > 1.05)) return; // knijpen om in te zoomen is geen veeg
            const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
            if (set.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(at + (dx > 0 ? -1 : 1));
        }, { passive: true });
    }

    initZoom();
    renderBus();
    renderPlaces();
})();
