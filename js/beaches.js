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

    renderBus();
    renderPlaces();
})();
