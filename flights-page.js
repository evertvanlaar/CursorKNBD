/**
 * Volos airport flights + KTEL shuttle (data/flights-2026.json)
 */
(function () {
  var root = document.getElementById('flights-root');
  if (!root) return;

  var isEl = document.documentElement.getAttribute('lang') === 'el';
  var direction = 'all';
  var cachedData = null;

  var LS_DIR = 'kalanera_flights_direction';

  var WEEKDAYS = isEl
    ? ['', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο', 'Κυριακή']
    : ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  var WEEKDAYS_TABLE = isEl
    ? ['', 'Δευ', 'Τρι', 'Τετ', 'Πεμ', 'Παρ', 'Σαβ', 'Κυρ']
    : ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  var S = isEl
    ? {
        dirAria: 'Εστίαση στο ταξίδι',
        dirAll: 'Όλα',
        dirArriving: 'Άφιξη',
        dirDeparting: 'Αναχώρηση',
        trackArriving: 'Άφιξη',
        trackDeparting: 'Αναχώρηση',
        arrives: 'Άφιξη',
        departs: 'Αναχώρηση',
        season: 'Περίοδος',
        shuttleTitle: 'Λεωφορείο αεροδρομίου (ΚΤΕΛ)',
        busToAirport: 'Βόλος → αεροδρόμιο',
        busFromAirport: 'Αεροδρόμιο → Βόλος',
        busLabelToVolos: 'Προς Βόλο',
        busLabelToAirport: 'Προς αεροδρόμιο',
        busLabelToVolosCompact: 'Βόλος',
        busLabelToAirportCompact: 'Αεροδρόμιο',
        departsCompact: 'Αναχώρηση',
        trackDepartingCompact: 'Αναχώρηση',
        noShuttleBusCompact: 'Όχι ΚΤΕΛ',
        flightArrives: 'Άφιξη πτήσης',
        flightDeparts: 'Αναχώρηση πτήσης',
        noShuttleBus: 'Όχι λεωφορείο ΚΤΕΛ',
        scheduleDisclaimer: 'Ενδεικτικό πρόγραμμα — επιβεβαιώνετε ώρες πτήσεων με την αεροπορική σας και λεωφορείο αεροδρομίου με ΚΤΕΛ Μαγνησίας.',
        tableCaption: 'Πτήσεις αεροδρομίου Βόλου 2026 — ενδεικτικό πρόγραμμα',
        colDay: 'Ημέρα',
        colRoute: 'Αεροπορική & διαδρομή',
        colArrives: 'Άφιξη',
        colDeparts: 'Αναχ.',
        colDepartsTitle: 'Αναχώρηση',
        colBusTo: 'Αεροδρ.',
        colBusFrom: 'Βόλος',
        colBusFromTitle: 'Λεωφορείο ΚΤΕΛ αεροδρομίου προς Βόλο',
        colBusToTitle: 'Λεωφορείο ΚΤΕΛ από Βόλο προς αεροδρόμιο',
        lastReviewed: 'Τελευταία ενημέρωση',
        loadErr: 'Δεν ήταν δυνατή η φόρτωση του προγράμματος πτήσεων.',
        loading: 'Φόρτωση…',
        crosslinkBus: 'Λεωφορείο Καλών Νερών',
        crosslinkBusNote: ' — μετά την άφιξη στον Βόλο',
        crosslinkNumbers: 'Χρήσιμα τηλέφωνα',
        crosslinkNumbersNote: ' — έκτακτη ανάγκη & τοπικές υπηρεσίες',
        asideAria: 'Σχετικά με αυτό το πρόγραμμα',
        stackAria: 'Πτήσεις ανά ημέρα',
        countLabel: function (n) { return n === 1 ? '1 πτήση' : n + ' πτήσεις'; },
        legArr: 'Άφιξη',
        legDep: 'Αναχώρηση',
        lands: 'Προσγείωση',
        takesOff: 'Απογείωση',
        busVolos: 'Λεωφορείο ΚΤΕΛ προς Βόλο',
        busAirport: 'Λεωφορείο ΚΤΕΛ προς αεροδρόμιο',
        noBus: 'Χωρίς λεωφορείο ΚΤΕΛ',
        offSeason: function (y) { return 'Αυτό είναι το πρόγραμμα του καλοκαιριού ' + y + '. Το πρόγραμμα του ' + (y + 1) + ' θα προστεθεί μόλις το δημοσιεύσουν οι αεροπορικές.'; },
      }
    : {
        dirAria: 'Journey focus',
        dirAll: 'All',
        dirArriving: 'Arriving',
        dirDeparting: 'Departing',
        trackArriving: 'Arriving',
        trackDeparting: 'Departing',
        arrives: 'Arrival',
        departs: 'Departure',
        season: 'Season',
        shuttleTitle: 'Airport shuttle (KTEL)',
        busToAirport: 'Volos → airport',
        busFromAirport: 'Airport → Volos',
        busLabelToVolos: 'To Volos',
        busLabelToAirport: 'To Airport',
        flightArrives: 'Flight arrives',
        flightDeparts: 'Flight departs',
        noShuttleBus: 'No KTEL',
        noShuttleBusCompact: 'No KTEL',
        scheduleDisclaimer: 'Indicative timetable — confirm flight times with your airline and airport shuttle times with KTEL Magnesias.',
        tableCaption: 'Flights Volos airport 2026 — indicative charter timetable',
        colDay: 'Day',
        colRoute: 'Airline & route',
        colArrives: 'Arrival',
        colDeparts: 'Departure',
        colBusTo: 'To Airport',
        colBusFrom: 'To Volos',
        colBusFromTitle: 'KTEL airport shuttle to Volos',
        colBusToTitle: 'KTEL shuttle from Volos to airport',
        lastReviewed: 'Last reviewed',
        loadErr: 'Could not load the flight schedule.',
        loading: 'Loading…',
        crosslinkBus: 'Bus (Kala Nera)',
        crosslinkBusNote: ' — after you reach Volos',
        crosslinkNumbers: 'Useful numbers',
        crosslinkNumbersNote: ' — emergency & local services',
        asideAria: 'About this schedule',
        stackAria: 'Flights by weekday',
        countLabel: function (n) { return n === 1 ? '1 flight' : n + ' flights'; },
        legArr: 'Arriving',
        legDep: 'Departing',
        lands: 'Flight lands',
        takesOff: 'Flight departs',
        busVolos: 'KTEL bus to Volos',
        busAirport: 'KTEL bus to the airport',
        noBus: 'No KTEL bus',
        offSeason: function (y) { return 'This is the summer ' + y + ' timetable. The ' + (y + 1) + ' timetable will be added once the airlines publish it.'; },
      };

  var BUS_PAGE = isEl ? 'bus-el.html' : 'bus.html';
  var NUMBERS_PAGE = isEl ? 'useful-numbers-el.html' : 'useful-numbers.html';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pick(f, key) {
    return isEl && f[key + 'El'] ? f[key + 'El'] : f[key + 'En'] || f[key];
  }

  function formatRouteHtml(f) {
    var route = pick(f, 'route');
    var html = esc(route);
    if (f.iata) {
      html += ' <span class="flights-route-iata">' + esc(f.iata) + '</span>';
    }
    return html;
  }

  function readStoredDirection() {
    try {
      var v = localStorage.getItem(LS_DIR);
      if (v === 'all' || v === 'arriving' || v === 'departing') return v;
    } catch (e) { /* ignore */ }
    return 'all';
  }

  function storeDirection(v) {
    try { localStorage.setItem(LS_DIR, v); } catch (e) { /* ignore */ }
  }

  function groupByWeekday(flights) {
    var map = {};
    flights.forEach(function (f) {
      if (!map[f.weekday]) map[f.weekday] = [];
      map[f.weekday].push(f);
    });
    return map;
  }

  /** Stap 8i: kaart per vlucht met aankomst en vertrek als twee korte rijtjes tijden. */
  function legRow(time, text, empty) {
    return '<li class="fl-leg__row' + (empty ? ' fl-leg__row--empty' : '') + '"><span class="fl-leg__time">' + (empty ? '' : esc(time)) + '</span><span class="fl-leg__what">' + esc(text) + '</span></li>';
  }
  function renderCard(f) {
    var note = pick(f, 'note');
    var sh = f.shuttle;
    var arr = '<div class="fl-leg"><p class="fl-leg__title"><i class="fa-solid fa-plane-arrival" aria-hidden="true"></i>' + esc(S.legArr) + '</p><ul class="fl-leg__rows">' +
      legRow(f.arrives, S.lands) + (sh ? legRow(sh.airportToVolos, S.busVolos) : legRow('', S.noBus, true)) + '</ul></div>';
    var dep = '<div class="fl-leg"><p class="fl-leg__title"><i class="fa-solid fa-plane-departure" aria-hidden="true"></i>' + esc(S.legDep) + '</p><ul class="fl-leg__rows">' +
      (sh ? legRow(sh.volosToAirport, S.busAirport) : legRow('', S.noBus, true)) + legRow(f.departs, S.takesOff) + '</ul></div>';
    var legs = direction === 'arriving' ? arr : direction === 'departing' ? dep : arr + dep;
    return (
      '<article class="fl-card">' +
      '<p class="fl-card__route">' + formatRouteHtml(f) + (note ? ' <span class="flights-note">(' + esc(note) + ')</span>' : '') + '</p>' +
      '<div class="fl-legs' + (direction === 'all' ? '' : ' fl-legs--solo') + '">' + legs + '</div>' +
      '<p class="fl-card__season">' + esc(S.season) + ': ' + esc(pick(f, 'season')) + '</p>' +
      '</article>'
    );
  }

  /** Open bij binnenkomst: de eerstvolgende dag met vluchten (vandaag of later in de week). */
  var openDays = null;
  function defaultOpenDays(byDay) {
    var today = new Date().getDay() || 7;
    var o = {};
    for (var i = 0; i < 7; i++) { var d = ((today - 1 + i) % 7) + 1; if (byDay[d]) { o[d] = true; break; } }
    return o;
  }
  function watchDayToggles() {
    if (!root || root.dataset.dayWatch) return;
    root.dataset.dayWatch = '1';
    root.addEventListener('toggle', function (e) {
      var el = e.target;
      if (!el || !el.classList || !el.classList.contains('fl-day')) return;
      if (!openDays) openDays = {};
      openDays[el.getAttribute('data-day')] = el.open;
    }, true);
  }

  function renderStack(flights) {
    watchDayToggles();
    var byDay = groupByWeekday(flights);
    var html = '<div class="flights-stack" aria-label="' + esc(S.stackAria) + '">';
    for (var d = 1; d <= 7; d++) {
      if (!byDay[d]) continue;
      if (openDays === null) openDays = defaultOpenDays(byDay);
      var routes = byDay[d].map(function (f) { return f.iata; }).join(' · ');
      html += '<details class="fl-day" data-day="' + d + '"' + (openDays[d] ? ' open' : '') + '>' +
        '<summary class="fl-day__head"><h2 class="fl-day__name">' + esc(WEEKDAYS[d]) + '</h2>' +
        '<span class="fl-day__meta">' + esc(S.countLabel(byDay[d].length)) + ' <span class="fl-day__codes">' + esc(routes) + '</span></span>' +
        '<i class="fa-solid fa-chevron-down fl-day__chev" aria-hidden="true"></i></summary><div class="fl-day__list">';
      byDay[d].forEach(function (f) {
        html += renderCard(f);
      });
      html += '</div></details>';
    }
    html += '</div>';
    return html;
  }

  function formatSeasonCell(season) {
    if (!season) return '';
    return '<span class="flights-season-range">' + esc(season) + '</span>';
  }

  function thStack(label, opts) {
    opts = opts || {};
    var iconHtml = opts.icon
      ? '<i class="fa-solid ' + opts.icon + '" aria-hidden="true"></i>'
      : '';
    return (
      '<span class="flights-th-stack">' +
      '<span class="flights-th-stack-icon" aria-hidden="true">' + iconHtml + '</span>' +
      '<span class="flights-th-stack-label">' + esc(label) + '</span>' +
      '</span>'
    );
  }

  function thPlain(label, thClass) {
    return '<th scope="col" class="' + thClass + '">' + thStack(label) + '</th>';
  }

  function thFlight(label, kind, title) {
    var icon = kind === 'arrives' ? 'fa-plane-arrival' : 'fa-plane-departure';
    var titleAttr = title ? ' title="' + esc(title) + '"' : '';
    return '<th scope="col" class="flights-th-time"' + titleAttr + '>' + thStack(label, { icon: icon }) + '</th>';
  }

  function thBus(label, title) {
    return (
      '<th scope="col" class="flights-th-bus" title="' + esc(title) + '">' +
      '<span class="flights-th-stack flights-th-stack--bus">' +
      '<span class="flights-th-stack-icon" aria-hidden="true"><i class="fa-solid fa-bus" aria-hidden="true"></i></span>' +
      '<span class="flights-th-stack-label">' + esc(label) + '</span>' +
      '<span class="flights-th-ktel-line">KTEL</span>' +
      '</span></th>'
    );
  }

  function busCell(sh, leg) {
    if (!sh) {
      return '<span class="flights-bus-empty">' + esc(S.noShuttleBusCompact) + '</span>';
    }
    if (leg === 'to') return '<span class="flights-time">' + esc(sh.volosToAirport) + '</span>';
    return '<span class="flights-time">' + esc(sh.airportToVolos) + '</span>';
  }

  function tableModeClass() {
    if (direction === 'arriving') return 'flights-schedule-table--mode-arriving';
    if (direction === 'departing') return 'flights-schedule-table--mode-departing';
    return 'flights-schedule-table--mode-all';
  }

  function renderTable(flights) {
    var showBusTo = direction !== 'arriving';
    var showBusFrom = direction !== 'departing';
    var showArrives = direction !== 'departing';
    var showDeparts = direction !== 'arriving';

    var html =
      '<div class="flights-table-scroll"><table class="flights-schedule-table flights-schedule-table--shuttle ' + tableModeClass() + '">' +
      '<caption>' + esc(S.tableCaption) + '</caption><thead><tr>' +
      thPlain(S.colDay, 'flights-th-day') +
      thPlain(S.colRoute, 'flights-th-route');

    if (direction === 'all') {
      html += thFlight(S.colArrives, 'arrives');
      html += thBus(S.colBusFrom, S.colBusFromTitle);
      html += thFlight(S.colDeparts, 'departs', S.colDepartsTitle || '');
      html += thBus(S.colBusTo, S.colBusToTitle);
    } else {
      if (showArrives) html += thFlight(S.colArrives, 'arrives');
      if (showBusFrom) html += thBus(S.colBusFrom, S.colBusFromTitle);
      if (showBusTo) html += thBus(S.colBusTo, S.colBusToTitle);
      if (showDeparts) html += thFlight(S.colDeparts, 'departs', S.colDepartsTitle || '');
    }
    html += thPlain(S.season, 'flights-th-season') + '</tr></thead>';

    flights.forEach(function (f) {
      var routeHtml = formatRouteHtml(f);
      var note = pick(f, 'note');
      var noteHtml = note ? ' <span class="flights-note">(' + esc(note) + ')</span>' : '';
      var season = pick(f, 'season');

      html += '<tbody class="flights-day-block"><tr>' +
        '<th scope="row" class="flights-col-day" title="' + esc(WEEKDAYS[f.weekday]) + '">' + esc(WEEKDAYS_TABLE[f.weekday]) + '</th>' +
        '<td class="flights-col-route">' + routeHtml + noteHtml + '</td>';

      if (direction === 'all') {
        html += '<td class="flights-time">' + esc(f.arrives) + '</td>';
        html += '<td class="flights-col-bus">' + busCell(f.shuttle, 'from') + '</td>';
        html += '<td class="flights-time">' + esc(f.departs) + '</td>';
        html += '<td class="flights-col-bus">' + busCell(f.shuttle, 'to') + '</td>';
      } else {
        if (showArrives) html += '<td class="flights-time">' + esc(f.arrives) + '</td>';
        if (showBusFrom) html += '<td class="flights-col-bus">' + busCell(f.shuttle, 'from') + '</td>';
        if (showBusTo) html += '<td class="flights-col-bus">' + busCell(f.shuttle, 'to') + '</td>';
        if (showDeparts) html += '<td class="flights-time">' + esc(f.departs) + '</td>';
      }
      html += '<td class="flights-col-season">' + formatSeasonCell(season) + '</td></tr></tbody>';
    });

    html += '</table></div>';
    return html;
  }

  function renderDirectionSwitch() {
    return (
      '<div class="flights-direction-wrap">' +
      '<div class="fl-seg flights-direction-toggle" role="tablist" aria-label="' + esc(S.dirAria) + '">' +
      '<button type="button" class="fl-seg__btn" role="tab" data-dir="all" aria-selected="' + (direction === 'all' ? 'true' : 'false') + '">' + esc(S.dirAll) + '</button>' +
      '<button type="button" class="fl-seg__btn" role="tab" data-dir="arriving" aria-selected="' + (direction === 'arriving' ? 'true' : 'false') + '">' +
      '<i class="fa-solid fa-plane-arrival" aria-hidden="true"></i> ' + esc(S.dirArriving) + '</button>' +
      '<button type="button" class="fl-seg__btn" role="tab" data-dir="departing" aria-selected="' + (direction === 'departing' ? 'true' : 'false') + '">' +
      '<i class="fa-solid fa-plane-departure" aria-hidden="true"></i> ' + esc(S.dirDeparting) + '</button>' +
      '</div></div>'
    );
  }

  function renderAfterword(data) {
    var reviewed = data.lastReviewed || '';
    return (
      '<aside class="flights-afterword" aria-label="' + esc(S.asideAria) + '">' +
      '<p class="flights-schedule-disclaimer">' + esc(S.scheduleDisclaimer) + '</p>' +
      '<p class="flights-reviewed">' + esc(S.lastReviewed) + ': <time datetime="' + esc(reviewed) + '">' + esc(formatReviewDate(reviewed)) + '</time></p>' +
      '<p class="flights-crosslink-bottom"><a href="' + esc(BUS_PAGE) + '"><i class="fa-solid fa-bus" aria-hidden="true"></i> ' + esc(S.crosslinkBus) + '</a>' +
      '<span class="flights-crosslink-note">' + esc(S.crosslinkBusNote) + '</span></p>' +
      '<p class="flights-crosslink-bottom"><a href="' + esc(NUMBERS_PAGE) + '"><i class="fa-solid fa-phone" aria-hidden="true"></i> ' + esc(S.crosslinkNumbers) + '</a>' +
      '<span class="flights-crosslink-note">' + esc(S.crosslinkNumbersNote) + '</span></p>' +
      '</aside>'
    );
  }

  function formatReviewDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso + 'T12:00:00');
      return d.toLocaleDateString(isEl ? 'el-GR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {
      return iso;
    }
  }

  function bindDirectionSwitch() {
    root.querySelectorAll('.flights-direction-toggle [data-dir]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var next = btn.getAttribute('data-dir');
        if (!next || next === direction) return;
        direction = next;
        storeDirection(next);
        paint(cachedData);
      });
    });
  }

  function offSeasonNote(data) {
    var y = Number(data.year) || 0;
    var now = new Date();
    var past = y && (y < now.getFullYear() || (y === now.getFullYear() && now.getMonth() >= 10));
    return past ? '<p class="fl-offseason" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>' + esc(S.offSeason(y)) + '</span></p>' : '';
  }

  function paint(data) {
    if (!data || !data.flights) return;
    root.innerHTML =
      offSeasonNote(data) +
      renderDirectionSwitch() +
      renderStack(data.flights) +
      renderTable(data.flights) +
      renderAfterword(data);
    bindDirectionSwitch();
  }

  direction = readStoredDirection();

  fetch('data/flights-2026.json', { cache: 'default' })
    .then(function (res) {
      if (!res.ok) throw new Error('fetch');
      return res.json();
    })
    .then(function (data) {
      cachedData = data;
      paint(data);
    })
    .catch(function () {
      root.innerHTML = '<p class="fl-status">' + esc(S.loadErr) + '</p>';
    });
})();
