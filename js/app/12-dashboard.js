/** Today: the home dashboard, its settings, the modular dock and what the phone widgets draw.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Today: the home dashboard ----------
     A bento board of what matters right now: the lesson in progress (or the
     next one), what comes after it, homework, upcoming reminders, a pinned
     note and the latest school message. Everything on it is a shortcut. */
  var LAST_MSG_KEY = 'notesino_edu_last_msg_v1';
  var todayWrap = document.getElementById('todayWrap');
  var TD_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var TD_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function tdMin(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }

  /* The lessons of one calendar day (merged multi-period blocks, no free periods). */
  function tdLessonsFor(date) {
    var code = JS_DAY_TO_CODE[date.getDay()];
    var dIdx = timetable.days.indexOf(code);
    if (dIdx === -1) return { dIdx: -1, list: [] };
    var cells = ttCellsForWeek(weekLetterForDate(date));
    var list = [];
    for (var p = 0; p < timetable.periods.length; p++) {
      var entry = cells[ttKey(dIdx, p)];
      if (!ttHasContent(entry) || entry.free) continue;
      var span = ttSpanFor(cells, dIdx, p, entry, true); /* the dashboard counts every lesson on its own */
      var last = Math.min(p + span - 1, timetable.periods.length - 1);
      list.push({ dIdx: dIdx, pIdx: p, entry: entry, name: ttPlainText(entry.subject), short: ttShortLabel(entry), room: entry.room || '', teacher: entry.teacher || '',
        start: timetable.periods[p].start, end: timetable.periods[last].end, color: ttColorFor(entry), cancelled: !!entry.cancelled });
      p = last;
    }
    return { dIdx: dIdx, list: list };
  }

  function tdNextSchoolDay(from) {
    for (var i = 1; i <= 7; i++) {
      var d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      var l = tdLessonsFor(d).list.filter(function(x) { return !x.cancelled; });
      if (l.length) return { date: d, first: l[0] };
    }
    return null;
  }

  function tdTile(cls, label, onTap) {
    var t = ttEl('button', 'td-tile ' + (cls || ''));
    t.type = 'button';
    if (label) t.appendChild(ttEl('span', 'td-k', label));
    if (onTap) t.addEventListener('click', onTap);
    return t;
  }
  /* 1.81: the next lesson of a subject (today only if it has not started yet), within 14 days.
     Homework is shown "for the next lesson", not only by date. */
  function nextLessonFor(subject, notAfterMs) {
    var key = String(subject || '').trim().toLowerCase(); if (!key) return null;
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    for (var i = 0; i < 14; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (notAfterMs && d.getTime() > notAfterMs) return null;
      var hit = tdLessonsFor(d).list.filter(function(l) { return !l.cancelled && (String(l.name).trim().toLowerCase() === key || String(l.short).trim().toLowerCase() === key) && (i > 0 || tdMin(l.start) > nowMin); })[0];
      if (hit) return { date: d, lesson: hit, word: i === 0 ? 'today' : i === 1 ? 'tomorrow' : TD_DOW[d.getDay()], period: ttPeriodNum(hit.pIdx) };
    }
    return null;
  }
  window.NotesinoNextLesson = nextLessonFor;
  /* "Tomorrow" or the weekday name for a date */
  function tdDayWord(date, now) { return date.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toDateString() ? 'Tomorrow' : DAY_FULL_NAMES[JS_DAY_TO_CODE[date.getDay()]]; }
  function tdLeft(mins) { return mins >= 90 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'; }
  function tdWhen(ms) {
    var d = new Date(ms), now = new Date();
    var t = icsPad(d.getHours()) + ':' + icsPad(d.getMinutes());
    var day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return day === 0 ? t : day === 1 ? 'Tomorrow ' + t : TD_DOW[d.getDay()] + ' ' + t;
  }

  function tdOpenLesson(l) {
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    ttShowLessonDetail(l.dIdx, l.pIdx);
  }

  function tdShowMessage(msg) {
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head');
    head.style.setProperty('--lc', '#ffe8cc');
    head.appendChild(ttEl('h2', 'sheet-h', 'School message'));
    head.appendChild(ttEl('div', 'sheet-sub', [msg.from, msg.at ? String(msg.at).slice(0, 16) : ''].filter(Boolean).join(' · ')));
    ttSheetBody.appendChild(head);
    var txt = nsMsgBody('rm-msg-text allow-select', msg.text || '', msg.files);
    txt.style.padding = '4px 2px 6px';
    ttSheetBody.appendChild(txt);
    var actions = ttEl('div', 'sheet-actions');
    var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  /* ---------- Dashboard settings ----------
     Which widgets show, in what order, how wide, and how the whole board
     looks. Kept in settings.dash, so it follows the account. */
  var DASH_ICONS = {
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
    exam: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/><path d="M22 9v5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    lunch: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17"/>',
    move: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    next: '<path d="M5 12h12M13 7l5 5-5 5"/>',
    hw: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M9 11l2 2 3.5-4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    book: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h10.5M9 8.5h5"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="M9 14l-1.5 6.5L12 18l4.5 2.5L15 14"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
    up: '<path d="M12 18V6M6.5 11.5L12 6l5.5 5.5"/>', down: '<path d="M12 6v12M6.5 12.5L12 18l5.5-5.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.6A9.9 9.9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 3.9M6.6 6.7C3.9 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/>',
    wide: '<rect x="3" y="7" width="18" height="10" rx="2.5"/>', half: '<rect x="3" y="7" width="8" height="10" rx="2.5"/><rect x="13" y="7" width="8" height="10" rx="2.5" stroke-dasharray="2 2"/>',
    sCards: '<rect x="3.5" y="4" width="7.5" height="7.5" rx="2"/><rect x="13" y="4" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/>',
    sGlass: '<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M7 15l4-6M11 16l5-8" opacity=".6"/>',
    sMinimal: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    sBold: '<rect x="3.5" y="4" width="17" height="16" rx="4" fill="currentColor" stroke="none"/>',
    tM: '<path d="M6 18L10 6h1l4 12M7.5 14h6"/>', tL: '<path d="M4 19L9.5 4h1.5L16.5 19M6 14.5h9M18 10h4M20 8v4"/>',
    cozy: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/>', compact: '<rect x="4" y="4" width="16" height="4" rx="1.5"/><rect x="4" y="10" width="16" height="4" rx="1.5"/><rect x="4" y="16" width="16" height="4" rx="1.5"/>',
    hourglass: '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5"/>',
    sticky: '<path d="M5 4.5h14v10l-5 5H5z"/><path d="M14 19.5v-5h5M8.5 9h7M8.5 12.5h4"/>',
    counter: '<rect x="4.5" y="3.5" width="15" height="17" rx="3"/><path d="M8 7.5h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
    calcfull: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7 8h10"/><path d="M7.5 12.5h2M7.5 16.5h2M11 12.5h2M11 16.5h2M14.5 12.5h2M14.5 16.5h2"/>',
    flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>',
    clock2: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>', trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>'
  };
  /* ---------- Dashboard: a modular dock ----------
     The dashboard is a list of elements (settings.dash.items) the user adds,
     removes, moves and resizes in Appearance > Dashboard. Some elements exist
     once (Week, Lesson now...), counters, notes and countdowns as often as wanted. */
  /* 1.99: on phones and tablets (two columns) a small tile that would sit alone in its row stretches across it, so no empty cell is left */
  function dashFillHoles(grid) {
    if (!grid || !grid.isConnected) return; var cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length, kids = Array.prototype.slice.call(grid.children);
    kids.forEach(function(k) { k.classList.remove('td-fill'); }); if (cols !== 2) return;
    var pos = 0, prev = null;
    kids.forEach(function(k) { var big = k.classList.contains('td-wide') || k.classList.contains('td-hero') || k.classList.contains('td-week');
      if (big) { if (pos === 1 && prev) prev.classList.add('td-fill'); pos = 0; prev = null; } else { pos = (pos + 1) % 2; prev = pos === 1 ? k : null; } });
    if (pos === 1 && prev) prev.classList.add('td-fill');
  }
  window.addEventListener('resize', function() { var g = document.querySelector('#todayWrap .td-grid'); if (g) dashFillHoles(g); });
  var DASH_TYPES = {
    week: { n: 'Week', ic: 'cal', size: 'w', one: 1 },
    hero: { n: 'Lesson now', ic: 'play', size: 'w', one: 1 },
    test: { n: 'Next test', ic: 'exam', size: 'w', one: 1 },
    lunch: { n: 'Lunch', ic: 'lunch', size: 'w', one: 1 },
    next: { n: 'Next lesson', ic: 'next', size: 's', one: 1 },
    timeleft: { n: 'Time left', ic: 'hourglass', size: 's', one: 1 },
    homework: { n: 'Homework', ic: 'hw', size: 's', one: 1 },
    reminders: { n: 'Reminders', ic: 'bell', size: 'w', one: 1 },
    note: { n: 'Notebook', ic: 'book', size: 'w', one: 1 },
    grades: { n: 'Grades', ic: 'award', size: 's', one: 1 },
    messages: { n: 'Messages', ic: 'mail', size: 's', one: 1 },
    clock: { n: 'Clock', ic: 'clock2', size: 's', one: 1 },
    memo: { n: 'Quick note', ic: 'sticky', size: 'w' },
    counter: { n: 'Calculator shortcut', ic: 'counter', size: 's' }, /* 1.99: the old counter became a calculator; the id stays so saved layouts keep their place */
    calc: { n: 'Calculator', ic: 'calcfull', size: 'w' }, /* 2.0: the whole calculator right on the dashboard */
    countdown: { n: 'Countdown', ic: 'flag', size: 's' }
  };
  var DASH_W = DASH_TYPES;
  var DASH_ORDER = ['week', 'hero', 'test', 'lunch', 'next', 'timeleft', 'homework', 'reminders', 'note', 'grades', 'messages'];
  /* a new dashboard starts with the 1.81 layout; after that every element is added and removed by hand */
  var DASH_DEFAULT = DASH_ORDER;
  function dashIco(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 20) + '" height="' + (sz || 20) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (DASH_ICONS[k] || '') + '</svg>'; }
  function dashNewId(t) { return DASH_TYPES[t] && DASH_TYPES[t].one ? t : t + '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function dashCfg() {
    var d = settings.dash && typeof settings.dash === 'object' ? settings.dash : {};
    var items;
    if (Array.isArray(d.items)) {
      items = d.items.filter(function(it) { return it && DASH_TYPES[it.t] && it.id; });
      /* nothing is added on its own: the dashboard shows exactly the elements the user added */
    }
    else {
      /* older saves kept order / hidden / size: turn them into elements */
      var order = Array.isArray(d.order) ? d.order.filter(function(id) { return DASH_TYPES[id]; }) : [];
      if (!order.length) order = DASH_DEFAULT.slice();
      items = order.filter(function(id) { return !(d.hidden || {})[id]; }).map(function(id) { return { id: id, t: id, size: (d.size || {})[id] || DASH_TYPES[id].size }; });
    }
    if (settings.dash && typeof settings.dash === 'object' && !settings.dash.v17) settings.dash.v17 = 1;
    if (settings.dash && typeof settings.dash === 'object' && !settings.dash.v175) settings.dash.v175 = 1;
    return { items: items, style: d.style || 'cards', density: d.density || 'cozy', text: d.text || 'm', greet: d.greet !== false, date: d.date !== false, icons: d.icons !== false };
  }
  /* ----- what the iPhone widgets draw: the same timetable (week A and B), colours and dashboard
     modules as the app. Sent to your account; the widget reads it from there. ----- */
  function widgetSnapshot() {
    var plain = function(x) { return ttPlainText(x || '').trim(); };
    var periods = (timetable.periods || []).map(function(p, i) { return { n: p.num != null ? p.num : i + 1, s: p.start || '', e: p.end || '' }; });
    var grid = function(cells) {
      return (timetable.days || []).map(function(day, dIdx) {
        return periods.map(function(p, pIdx) {
          var e = (cells || {})[ttKey(dIdx, pIdx)];
          if (!ttHasContent(e) || e.free) return null;
          var c = { s: plain(ttShortLabel(e)) || plain(e.subject).slice(0, 4), n: plain(ttDisplayName(e)), c: ttColorFor(e) };
          if (e.room) c.r = String(e.room).slice(0, 16);
          if (e.teacher) c.t = String(e.teacher).slice(0, 30);
          if (e.span > 1) c.sp = e.span;
          if (e.cancelled) c.x = 1;
          return c;
        });
      });
    };
    var letters = {};
    var mon = startOfWeekMonday(new Date()); mon.setDate(mon.getDate() - 7);
    for (var i = 0; i < 10; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i * 7); var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); letters[key] = weekLetterForDate(d); }
    var rot = !!(timetable.rotation && timetable.rotation.enabled) && Object.keys(timetable.cellsB || {}).length > 0;
    var mods = dashCfg().items.filter(function(it) { return it.t === 'countdown' || it.t === 'memo'; }).map(function(it) {
      var c = it.cfg || {}, m = { t: it.t, l: c.label || DASH_TYPES[it.t].n };
      if (it.t === 'countdown') m.d = c.date || '';
      if (it.t === 'memo') m.x = String(c.text || '').slice(0, 400);
      return m;
    });
    var rems = window.NotesinoReminders ? window.NotesinoReminders.getAll() : [];
    var now = Date.now();
    var hw = rems.filter(function(r) { return r.kind === 'homework' && (r.due || r.start) >= now - 86400000; }).sort(function(a, b) { return (a.due || a.start) - (b.due || b.start); }).slice(0, 6).map(function(r) { return { x: String(r.title || '').slice(0, 80), d: r.due || r.start }; });
    var grades = (loadGrades().grades || []).slice(0, 40), nums = grades.filter(function(g) { return g.num != null && !g.max; }).map(function(g) { return g.num; });
    var cs = getComputedStyle(document.documentElement);
    return {
      v: 1, days: (timetable.days || []).slice(0, 7), periods: periods, rot: rot, letters: letters,
      weeks: rot ? { A: grid(timetable.cells), B: grid(timetable.cellsB) } : { A: grid(timetable.cells) },
      mods: mods, hw: hw,
      lang: NS_I18N.lang() === 'sk' ? 'sk' : 'en',
      /* 2.0.1: lunch and the next test, for the one Orbit widget */
      lunch: (function() { try { var c = lunchLoad(), day = lunchPickDay(c), meal = lunchMeal(day); if (!meal) return null; return { date: day.date, letter: meal.ordered || '', name: meal.ordered ? lunchMainName(meal, meal.ordered).slice(0, 80) : '', off: !!meal.off, from: meal.from || '' }; } catch (e) { return null; } })(),
      test: (function() { try { var t0 = new Date(); t0.setHours(0, 0, 0, 0); var nt = loadTests().map(function(t) { return { t: t, d: parseEduDate(t.date) }; }).filter(function(x) { return x.d && x.d >= t0; }).sort(function(a, b) { return a.d - b.d; })[0]; return nt ? { s: String(nt.t.subject || nt.t.kind || 'Test').slice(0, 40), k: String(nt.t.title || '').slice(0, 60), date: isoDateLocal(nt.d) } : null; } catch (e) { return null; } })(),
      /* 2.0: the calculator's last answer, for the lock-screen widget */
      calc: (function() { var cs = window.NsCalc && window.NsCalc._state; if (!cs || !cs.last) return null; var h = (cs.hist || [])[0] || {}; return { r: String(cs.last), e: h.r === cs.last ? String(h.e || '').slice(0, 60) : '', at: h.t || 0 }; })(),
      grades: { avg: nums.length ? Math.round(nums.reduce(function(a, b) { return a + b; }, 0) / nums.length * 100) / 100 : null, last: grades.slice(0, 4).map(function(g) { return { s: g.short || g.subject || '', v: g.value }; }) },
      accent: (cs.getPropertyValue('--accent-solid') || '#3759df').trim(), dark: document.documentElement.getAttribute('data-theme') === 'dark',
      url: /^https?:/.test(location.protocol) ? location.href.replace(/[#?].*$/, '') : 'https://tomas217chriastel-cyber.github.io/Notesino/'
    };
  }
  window.NotesinoWidgetSnapshot = widgetSnapshot;
  document.addEventListener('nscalc', function() { if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon(); nativeWidgetSoon(); });
  /* 2.0.1: the Android Orbit widget gets lunch, homework, the next test and the calculator's last answer straight
     from the app (no account needed); the timetable goes through saveTimetable as before */
  var nativeWidgetTimer = 0, nativeWidgetLast = '';
  function nativeWidgetSoon() {
    if (!window.NotesinoNative || !window.NotesinoNative.saveWidget) return;
    clearTimeout(nativeWidgetTimer);
    nativeWidgetTimer = setTimeout(function() {
      try {
        var sn = widgetSnapshot();
        var out = JSON.stringify({ lang: NS_I18N.lang() === 'sk' ? 'sk' : 'en', lunch: sn.lunch, hw: (sn.hw || []).slice(0, 3), test: sn.test, calc: sn.calc ? sn.calc.r : '' });
        if (out !== nativeWidgetLast) { nativeWidgetLast = out; window.NotesinoNative.saveWidget(out); }
      } catch (e) {}
    }, 1500);
  }
  window.NotesinoNativeWidgetSoon = nativeWidgetSoon;
  setTimeout(nativeWidgetSoon, 2500);
  /* 2.0: Orbit opened with #calc (from a lock-screen or home-screen widget) goes straight to the calculator */
  function calcFromHash() { if (location.hash !== '#calc' || !window.NsCalc) return; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} setTimeout(function() { window.NsCalc.open(); }, 300); }
  window.addEventListener('hashchange', calcFromHash); window.addEventListener('load', function() { setTimeout(calcFromHash, 900); });
  function dashSave(c, keepView) { settings.dash = c; saveSettings(); if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon(); if (!keepView && openSection === 'today') renderToday(); }
  /* 2.1: Today has a fixed order; your own tiles (note, countdown, calculator) follow under it.
     Older saves also list the built-in tiles: they are kept as saved but no longer shown or edited here. */
  var DASH_OWN = { counter: 1, calc: 1, memo: 1, countdown: 1 };
  function dashOwn(c) { return c.items.filter(function(x) { return DASH_OWN[x.t]; }); }
  function dashItem(c, id) { return c.items.filter(function(x) { return x.id === id; })[0]; }

  /* elements with their own data: counter, quick note, countdown */
  function dashBuildCustom(it, D) {
    var cfg = it.cfg || (it.cfg = {});
    var persist = function() { var c = dashCfg(), mine = dashItem(c, it.id); if (mine) { mine.cfg = cfg; dashSave(c, true); } };
    if (it.t === 'counter') {
      var t = ttEl('button', 'td-tile td-calc'); t.type = 'button';
      var lb = (cfg.label && cfg.label !== 'Counter') ? cfg.label : 'Calculator';
      t.setAttribute('aria-label', NS_I18N.t('Open the calculator'));
      t.appendChild(ttEl('span', 'td-k', lb));
      var face = ttEl('span', 'td-calc-face'); face.setAttribute('aria-hidden', 'true'); for (var q = 0; q < 12; q++) face.appendChild(document.createElement('i')); t.appendChild(face);
      var lastR = window.NsCalc && window.NsCalc.last && window.NsCalc.last();
      t.appendChild(ttEl('span', 'td-big td-count', lastR ? lastR : '0'));
      t.addEventListener('click', function() { if (window.NsCalc) window.NsCalc.open(); });
      return t;
    }
    if (it.t === 'calc') {
      var cw = ttEl('div', 'td-tile td-calcw');
      cw.appendChild(ttEl('span', 'td-k', cfg.label || 'Calculator'));
      if (window.NsCalc && window.NsCalc.mount) window.NsCalc.mount(cw, it.id);
      return cw;
    }
    if (it.t === 'memo') {
      var m = ttEl('div', 'td-tile td-memo');
      m.appendChild(ttEl('span', 'td-k', cfg.label || 'Quick note'));
      var ed = ttEl('div', 'td-memo-ed allow-select'); ed.setAttribute('contenteditable', 'true'); ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', cfg.label || 'Quick note'); ed.setAttribute('data-ph', 'Write something…');
      ed.textContent = cfg.text || '';
      var tmr = null;
      ed.addEventListener('input', function() { cfg.text = ed.innerText.slice(0, 2000); clearTimeout(tmr); tmr = setTimeout(persist, 500); });
      ed.addEventListener('blur', function() { cfg.text = ed.innerText.slice(0, 2000); persist(); });
      m.appendChild(ed);
      return m;
    }
    if (it.t === 'countdown') {
      var c0 = ttEl('button', 'td-tile td-countdown'); c0.type = 'button';
      c0.appendChild(ttEl('span', 'td-k', cfg.label || 'Countdown'));
      var dt = cfg.date ? new Date(cfg.date + 'T00:00:00') : null, today0 = new Date(); today0.setHours(0, 0, 0, 0);
      if (dt && !isNaN(dt)) {
        var days = Math.round((dt - today0) / 86400000);
        c0.appendChild(ttEl('span', 'td-big', days === 0 ? 'Today' : Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days')));
        c0.appendChild(ttEl('span', 'td-small', (days < 0 ? 'since ' : '') + TD_DOW[dt.getDay()] + ' ' + dt.getDate() + ' ' + TD_MONTHS[dt.getMonth()]));
      } else { c0.appendChild(ttEl('span', 'td-big', '—')); c0.appendChild(ttEl('span', 'td-small', 'Pick a date')); }
      c0.addEventListener('click', function() { dashOpen(it.id); });
      return c0;
    }
    return null;
  }

  /* the tile editor: Appearance > Today screen */
  var dashSel = '';
  /* hold a dock tile: it lifts and sparkles, follows the finger, and the others make room */
  function dashHoldToMove(tile, dock, done) {
    var timer = null, start = null, drag = null;
    var cancelHold = function() { clearTimeout(timer); timer = null; };
    var tiles = function() { return Array.prototype.filter.call(dock.children, function(t) { return t.classList.contains('dk-tile'); }); };
    var flip = function(fn) {
      var before = new Map(); tiles().forEach(function(t) { if (t !== tile) before.set(t, t.getBoundingClientRect()); });
      fn();
      before.forEach(function(r, t) { var n = t.getBoundingClientRect(), dx = r.left - n.left, dy = r.top - n.top; if (!dx && !dy) return; t.style.transition = 'none'; t.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; void t.offsetWidth; /* commit the start position, so it slides instead of jumping */ t.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; t.style.transform = ''; });
    };
    var place = function(x, y) {
      var r = tile.getBoundingClientRect(), cur = new DOMMatrix(getComputedStyle(tile).transform);
      var baseL = r.left - cur.m41, baseT = r.top - cur.m42;
      tile.style.transform = 'translate(' + (x - drag.ox - baseL) + 'px,' + (y - drag.oy - baseT) + 'px) scale(1.1)';
    };
    var move = function(e) {
      if (!drag) { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9) { cancelHold(); start = null; } return; }
      e.preventDefault();
      /* near the top or bottom edge the sheet scrolls along */
      var sc = drag.sc || (drag.sc = (function(n) { while (n && n !== document.body) { var o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return document.scrollingElement; })(dock.parentElement));
      var sr = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
      if (e.clientY < sr.top + 56) sc.scrollTop -= 10; else if (e.clientY > sr.bottom - 56) sc.scrollTop += 10;
      place(e.clientX, e.clientY);
      tile.style.pointerEvents = 'none';
      var over = document.elementFromPoint(e.clientX, e.clientY); tile.style.pointerEvents = '';
      var t = over && over.closest && over.closest('.dk-tile');
      if (t && t !== tile && t.parentNode === dock) {
        /* no ping-pong: after a swap, wait until the others have slid away and
           the finger has left the tile it just swapped with */
        if (t === drag.last || Date.now() < (drag.lockUntil || 0)) return;
        var all = tiles(), from = all.indexOf(tile), to = all.indexOf(t);
        flip(function() { dock.insertBefore(tile, from < to ? t.nextSibling : t); });
        drag.last = t; drag.lockUntil = Date.now() + 240;
        place(e.clientX, e.clientY);
      } else if (!t || t === tile) drag.last = null;
    };
    var end = function() {
      cancelHold(); start = null;
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
      if (!drag) return;
      drag = null; dock.__dragged = true; setTimeout(function() { dock.__dragged = false; }, 400);
      tile.classList.remove('dk-lift'); dock.classList.remove('dk-sorting'); tile.style.transform = ''; tile.style.zIndex = '';
      done(tiles().map(function(t) { return t.dataset.id; }));
    };
    /* registered up front: the browser decides at touchstart whether a touch may scroll */
    var stopScroll = function(e) { if (drag) e.preventDefault(); };
    tile.addEventListener('touchmove', stopScroll, { passive: false });
    tile.addEventListener('contextmenu', function(e) { e.preventDefault(); });
    tile.addEventListener('pointerdown', function(e) {
      if (e.button > 0 || (e.target.closest && e.target.closest('.dk-x'))) return;
      start = { x: e.clientX, y: e.clientY };
      document.addEventListener('pointermove', move, { passive: false }); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
      timer = setTimeout(function() {
        timer = null; if (!start) return;
        var r = tile.getBoundingClientRect();
        drag = { ox: start.x - r.left, oy: start.y - r.top };
        dock.classList.remove('dk-anim'); tile.classList.add('dk-lift'); dock.classList.add('dk-sorting');
        tile.style.transform = 'scale(1.1)';
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) {}
      }, 380);
    });
  }
  function dashPanel(box) {
    var render = function() {
      /* 1.91: remember where every tile was, so after a change the others slide to their new place */
      var before = {}; Array.prototype.forEach.call(box.querySelectorAll('.dk-grid .dk-tile'), function(t) { before[t.dataset.id] = t.getBoundingClientRect(); });
      box.innerHTML = '';
      var c = dashCfg();
      if (dashSel && !dashItem(c, dashSel)) dashSel = '';
      setTimeout(function() {
        if (document.body.classList.contains('reduce-motion')) return;
        Array.prototype.forEach.call(box.querySelectorAll('.dk-grid .dk-tile'), function(t) {
          var a = before[t.dataset.id]; if (!a || !t.animate) return; var b = t.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
          if (Math.abs(dx) + Math.abs(dy) > 2) t.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
        });
      }, 0);
      var commit = function() { dashSave(c); render(); };
      /* 1. what is on the dashboard */
      box.appendChild(ttEl('h3', 'sheet-h3', 'Your tiles'));
      var dock = ttEl('div', 'dk-grid' + (box.__dkSeen ? '' : ' dk-anim')); box.appendChild(dock); box.__dkSeen = true;
      var own = dashOwn(c);
      own.forEach(function(it, i) {
        var ty = DASH_TYPES[it.t], wide = (it.size || ty.size) === 'w';
        var b = ttEl('button', 'dk-tile' + (wide ? ' wide' : '') + (dashSel === it.id ? ' on' : '')); b.type = 'button';
        b.setAttribute('aria-pressed', dashSel === it.id ? 'true' : 'false');
        b.innerHTML = '<span class="dk-ic">' + dashIco(ty.ic, 18) + '</span>';
        b.appendChild(ttEl('small', null, (it.cfg && it.cfg.label) || ty.n));
        b.style.setProperty('--i', i);
        b.addEventListener('click', function(e) { if (dock.__dragged) { dock.__dragged = false; e.preventDefault(); return; } dashSel = dashSel === it.id ? '' : it.id; render(); });
        b.dataset.id = it.id;
        b.appendChild(ttEl('span', 'dk-glit'));
        dashHoldToMove(b, dock, function(order) {
          var byId = {}; own.forEach(function(x) { byId[x.id] = x; });
          var next = order.map(function(id) { return byId[id]; }).filter(Boolean);
          if (next.length === own.length && next.some(function(x, k) { return x !== own[k]; })) { c.items = c.items.filter(function(x) { return !DASH_OWN[x.t]; }).concat(next); dashSave(c); }
          render();
        });
        /* the "–" is for taps; with a keyboard, select the element and use Remove in the bar below (no control nested in a control) */
        var x = ttEl('span', 'dk-x'); x.innerHTML = dashIco('minus', 14); x.setAttribute('aria-hidden', 'true'); x.title = 'Remove';
        var rm = function(e) { e.stopPropagation(); c.items.splice(c.items.indexOf(it), 1); if (dashSel === it.id) dashSel = ''; commit(); };
        x.addEventListener('click', rm); x.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') rm(e); });
        b.appendChild(x);
        dock.appendChild(b);
      });
      if (!own.length) dock.appendChild(ttEl('p', 'ui-empty', 'Nothing yet. Add a note, countdown or calculator below.'));
      else if (own.length > 1) { var hh = ttEl('p', 'dk-hint-hold'); hh.innerHTML = dashIco('move', 14) + '<span>Hold an element to move it</span>'; box.appendChild(hh); }
      /* the selected element: move, size, settings */
      var sel = dashItem(c, dashSel);
      if (sel) {
        var idx = own.indexOf(sel), ty = DASH_TYPES[sel.t], wide = (sel.size || ty.size) === 'w';
        var bar = ttEl('div', 'dk-bar');
        var swap = function(a, b) { var x = c.items.indexOf(own[a]), y = c.items.indexOf(own[b]); c.items[x] = own[b]; c.items[y] = own[a]; };
        var act = function(ic, label, fn, dis) { var bt = ttEl('button', 'dk-act'); bt.type = 'button'; bt.innerHTML = dashIco(ic, 20) + '<small>' + label + '</small>'; bt.disabled = !!dis; bt.addEventListener('click', function() { fn(); commit(); }); bar.appendChild(bt); };
        act('left', 'Earlier', function() { swap(idx, idx - 1); }, idx === 0);
        act('right', 'Later', function() { swap(idx, idx + 1); }, idx === own.length - 1);
        act(wide ? 'half' : 'wide', wide ? 'Half width' : 'Full width', function() { sel.size = wide ? 's' : 'w'; }, sel.t === 'week');
        act('trash', 'Remove', function() { c.items.splice(c.items.indexOf(sel), 1); dashSel = ''; });
        box.appendChild(bar);
        if (sel.t === 'countdown' || sel.t === 'memo') {
          var cfg = sel.cfg || (sel.cfg = {}), f = ttEl('div', 'dk-fields');
          var field = function(label, type, val, set) { var l = ttEl('label', 'dk-field'); l.appendChild(ttEl('span', null, label)); var inp = document.createElement('input'); inp.type = type; inp.className = 'sheet-input'; inp.value = val || ''; if (type === 'text') { inp.maxLength = 30; inp.autocapitalize = 'sentences'; } inp.addEventListener('change', function() { set(inp.value); dashSave(c); render(); }); l.appendChild(inp); f.appendChild(l); };
          field('Name', 'text', cfg.label, function(v) { cfg.label = v.trim(); });
          if (sel.t === 'countdown') field('Date', 'date', cfg.date, function(v) { cfg.date = v; });
          box.appendChild(f);
        }
      }
      /* 2. what can be added */
      box.appendChild(ttEl('h3', 'sheet-h3', 'Add a tile'));
      var cat = ttEl('div', 'dk-cat'); box.appendChild(cat);
      Object.keys(DASH_OWN).forEach(function(t) {
        var ty = DASH_TYPES[t], has = ty.one && c.items.some(function(x) { return x.t === t; });
        var b = ttEl('button', 'dk-add' + (has ? ' added' : '')); b.type = 'button'; b.disabled = !!has;
        b.dataset.t = t;
        b.innerHTML = '<span class="dk-ic">' + dashIco(ty.ic, 20) + '</span>';
        b.appendChild(ttEl('small', null, ty.n));
        var plus = ttEl('span', 'dk-plus'); plus.innerHTML = dashIco(has ? 'check' : 'plus', 13); b.appendChild(plus);
        b.setAttribute('aria-label', has ? ty.n + ', already on Today' : 'Add ' + ty.n);
        b.addEventListener('click', function() {
          var it = { id: dashNewId(t), t: t, size: ty.size };
          if (t === 'countdown') it.cfg = { label: 'Countdown' };
          if (t === 'memo') it.cfg = { label: 'Quick note', text: '' };
          c.items.push(it); dashSel = (t === 'countdown') ? it.id : ''; commit();
          if (typeof showToast === 'function') showToast(ty.n + ' added');
        });
        cat.appendChild(b);
      });
      if (!own.length) return;
      var rs = ttEl('button', 'dz-reset'); rs.type = 'button'; rs.innerHTML = dashIco('reset', 18) + '<span>Remove all tiles</span>';
      rs.addEventListener('click', function() { if (!window.confirm('Remove all your tiles? Quick notes and countdowns are deleted.')) return; c.items = c.items.filter(function(x) { return !DASH_OWN[x.t]; }); dashSave(c); dashSel = ''; if (openSection === 'today') renderToday(); render(); });
      box.appendChild(rs);
    };
    render();
    return box;
  }
  /* Customize opens Appearance on its Dashboard page (optionally with one element selected) */
  function dashOpen(selId) {
    dashSel = typeof selId === 'string' ? selId : '';
    if (typeof openAppearance === 'function') {
      try { localStorage.setItem('notesino_ap_tab_v1', 'Today screen'); } catch (e) {}
      openAppearance();
      setTimeout(function() { var on = document.querySelector('#apBody .dk-tile.on') || document.querySelector('#apBody .dk-grid'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 250);
    }
  }
  window.NotesinoDash = { panel: dashPanel, open: dashOpen };

  /* 2.0: a subject shows as a small dot next to its name, not as a coloured tile */
  setInterval(function() { if (openSection === 'today' && !document.hidden) renderToday(); }, 30000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden && openSection === 'today') renderToday(); });
  window.NotesinoSubjectColor = subjectColor;
  window.NotesinoOnRemindersRender = function() { if (openSection === 'today') renderToday(); if (window.NotesinoNativeWidgetSoon) window.NotesinoNativeWidgetSoon(); };

