/** Timetable data, week A/B rotation, rendering, subject colours and tests that belong to lessons.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Timetable ----------
     A weekly grid (days x periods) with subject/room/teacher per cell,
     a "mark free" toggle, and a live "now / next lesson" banner computed
     from the real clock. Pushed to the Android wrapper app (if present)
     via window.NotesinoNative so its home-screen widget can show today's
     schedule without re-implementing any of this natively. */
  var ttGrid = document.getElementById('ttGrid');
  var ttAddPeriodBtn = document.getElementById('ttAddPeriod');
  var ttRemovePeriodBtn = document.getElementById('ttRemovePeriod');
  var ttAddDayBtn = document.getElementById('ttAddDay');
  var ttRemoveDayBtn = document.getElementById('ttRemoveDay');
  var ttNextBanner = document.getElementById('ttNextBanner');
  var ttNextLabel = document.getElementById('ttNextLabel');
  var ttNextDetail = document.getElementById('ttNextDetail');

  var DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DAY_FULL_NAMES = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  var JS_DAY_TO_CODE = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var TIMETABLE_COLORS = ['#ffd6a5', '#a0e7e5', '#ffadad', '#caffbf', '#bdb2ff', '#fdffb6'];

  function defaultTimetable() {
    return {
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      periods: [
        { start: '08:00', end: '08:45' },
        { start: '08:55', end: '09:40' },
        { start: '09:50', end: '10:35' },
        { start: '10:55', end: '11:40' },
        { start: '11:50', end: '12:35' },
        { start: '12:45', end: '13:30' }
      ],
      cells: {},
      cellsB: {},
      rotation: { enabled: false, anchorDate: '' }
    };
  }

  var timetable = defaultTimetable();
  var ttCellEls = {};
  var ttCoverMap = {};
  var ttEditMode = false;
  var SETTINGS_KEY = 'notesino_settings_v1';
  var settings = { cursor: 'white', reduceMotion: false, defaultView: 'week', weekTags: true, calmMesh: true, msgReminders: true, cloudSync: true, startTab: 'today', appearance: null, profile: null, advent: null, shares: null, dash: null };
  try {
    var savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (savedSettings) {
      Object.keys(settings).forEach(function(k) { if (savedSettings[k] !== undefined) settings[k] = savedSettings[k]; });
    } else {
      settings.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (localStorage.getItem('notesino_tt_view_v1') === 'day') settings.defaultView = 'day';
    }
  } catch (err) {}
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (err) {} if (window.NotesinoSyncSoon) window.NotesinoSyncSoon(); }
  var ttViewMode = settings.defaultView === 'day' ? 'day' : 'week';
  var ttDayIdx = null;
  /* Which week the grid currently shows ('A' or 'B'); only meaningful when
     timetable.rotation.enabled. Reset to the real current week every time
     the Timetable window is opened. */
  var ttViewWeek = 'A';

  function normalizeTimetable(t) {
    var base = defaultTimetable();
    if (!t) return base;
    return {
      days: Array.isArray(t.days) && t.days.length ? t.days : base.days,
      periods: Array.isArray(t.periods) && t.periods.length ? t.periods : base.periods,
      cells: t.cells && typeof t.cells === 'object' ? t.cells : {},
      cellsB: t.cellsB && typeof t.cellsB === 'object' ? t.cellsB : {},
      rotation: {
        enabled: !!(t.rotation && t.rotation.enabled),
        anchorDate: (t.rotation && typeof t.rotation.anchorDate === 'string') ? t.rotation.anchorDate : ''
      }
    };
  }

  function ttKey(dayIdx, periodIdx) { return dayIdx + '-' + periodIdx; }

  /* ---------- Week A/B rotation helpers ----------
     Two weeks of cells (cells = Week A, cellsB = Week B) sharing the same
     days/periods grid. Which calendar week is "A" vs "B" is derived from a
     single anchor date (any date the user confirms falls in Week A) --
     every Monday-to-Monday jump from that anchor flips the parity, so the
     real week's letter is just (weeks-since-anchor) mod 2. */
  function startOfWeekMonday(d) {
    var day = d.getDay();
    var diff = (day === 0 ? -6 : 1 - day);
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
    monday.setHours(0, 0, 0, 0);
    return monday;
  }

  function weekLetterForDate(d) {
    if (!timetable.rotation.enabled || !timetable.rotation.anchorDate) return 'A';
    var anchor = parseLocalDate(timetable.rotation.anchorDate);
    if (!anchor) return 'A';
    var diffWeeks = Math.round((startOfWeekMonday(d) - startOfWeekMonday(anchor)) / (7 * 86400000));
    return (((diffWeeks % 2) + 2) % 2) === 0 ? 'A' : 'B';
  }

  function currentRealWeekLetter() { return weekLetterForDate(new Date()); }
  /* The week the timetable opens on: this week, or next week on Saturday and Sunday. */
  function defaultViewWeekLetter() { var d = new Date(), w = d.getDay(); if (w === 6 || w === 0) d.setDate(d.getDate() + (w === 6 ? 2 : 1)); return weekLetterForDate(d); }

  function ttCellsForWeek(week) { return week === 'B' ? timetable.cellsB : timetable.cells; }

  function pushTimetableToNative() {
    if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon();
    if (window.NotesinoNative && window.NotesinoNative.saveTimetable) {
      try { window.NotesinoNative.saveTimetable(JSON.stringify(timetable)); } catch (err) {}
    }
  }

  function ttPlainText(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || '').trim();
  }

  function parseHHMM(s) {
    if (!s) return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var h = parseInt(m[1], 10), mm = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(mm)) return null;
    return h * 60 + mm;
  }

  /* A lesson can span several periods (a 3-period practical block is one
     cell stored at its first period with span 3); look backwards from a
     period to find whichever lesson covers it. */
  function ttResolveEntry(cellsMap, dIdx, pIdx) {
    for (var q = pIdx; q >= 0; q--) {
      var e = cellsMap[ttKey(dIdx, q)];
      if (e && (ttPlainText(e.subject) || e.free)) {
        return (q + (e.span || 1) > pIdx) ? e : null;
      }
    }
    return null;
  }

  function computeNextLesson() {
    var cellsNow = ttCellsForWeek(currentRealWeekLetter());
    var hasAnyContent = Object.keys(cellsNow).some(function(k) {
      var c = cellsNow[k];
      return c && (ttPlainText(c.subject) || c.free);
    });
    if (!hasAnyContent) return { state: 'empty' };

    var now = new Date();
    var nowMinutes = now.getHours() * 60 + now.getMinutes();
    var todayCode = JS_DAY_TO_CODE[now.getDay()];
    var dayIdx = timetable.days.indexOf(todayCode);
    if (dayIdx === -1) return { state: 'none-today' };

    for (var i = 0; i < timetable.periods.length; i++) {
      var p = timetable.periods[i];
      var s = parseHHMM(p.start), e = parseHHMM(p.end);
      if (s === null || e === null) continue;
      if (nowMinutes >= s && nowMinutes < e) {
        return { state: 'now', period: p, idx: i, entry: ttResolveEntry(cellsNow, dayIdx, i) || {} };
      }
    }

    var best = null;
    for (var j = 0; j < timetable.periods.length; j++) {
      var sj = parseHHMM(timetable.periods[j].start);
      if (sj === null || sj <= nowMinutes) continue;
      if (!best || sj < parseHHMM(timetable.periods[best].start)) best = j;
    }
    if (best !== null) {
      return { state: 'next', period: timetable.periods[best], idx: best, entry: ttResolveEntry(cellsNow, dayIdx, best) || {} };
    }

    return { state: 'done-today' };
  }

  function updateNextLessonBanner() {
    var result = computeNextLesson();
    ttNextBanner.classList.remove('now', 'free');

    if (result.state === 'empty') {
      ttNextLabel.textContent = 'No timetable yet';
      ttNextDetail.textContent = 'Connect EduPage to fill it in automatically.';
      return;
    }
    if (result.state === 'none-today' || result.state === 'done-today') {
      ttNextLabel.textContent = result.state === 'done-today' ? 'No more lessons today' : 'No lessons today';
      ttNextDetail.textContent = '';
      return;
    }

    var entry = result.entry || {};
    var subject = ttPlainText(entry.subject);
    var isFree = entry.free || !subject;

    if (isFree) {
      ttNextBanner.classList.add('free');
      ttNextLabel.textContent = result.state === 'now' ? 'Free period now' : 'Next up: free period';
      ttNextDetail.textContent = result.state === 'now'
        ? ('Until ' + result.period.end)
        : ('From ' + result.period.start + ' to ' + result.period.end);
      return;
    }

    var bits = [];
    if (entry.room) bits.push('Room ' + entry.room);
    if (entry.teacher) bits.push(entry.teacher);
    var bitsStr = bits.length ? (bits.join(' · ') + ' · ') : '';

    if (result.state === 'now') {
      ttNextBanner.classList.add('now');
      ttNextLabel.textContent = 'Now: ' + subject;
      ttNextDetail.textContent = bitsStr + 'ends ' + result.period.end;
    } else {
      ttNextLabel.textContent = 'Next: ' + subject;
      ttNextDetail.textContent = bitsStr + 'starts ' + result.period.start;
    }
  }

  function highlightCurrentPeriodCells() {
    Object.keys(ttCellEls).forEach(function(k) {
      ttCellEls[k].classList.remove('tt-now', 'tt-next');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tt-prog, .tt-prog-track'), function(p) { p.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('.tt-dcard[data-base-meta]'), function(c) { var m = c.querySelector('.tt-dmeta'); if (m && !c.classList.contains('tt-now')) { if (c.dataset.baseMeta) m.textContent = c.dataset.baseMeta; else m.remove(); delete c.dataset.baseMeta; } });
    /* The grid can be showing a preview of the other week -- only paint the
       live now/next highlight when that preview matches the real week. */
    if (ttViewWeek !== currentRealWeekLetter()) return;
    var result = computeNextLesson();
    if (result.state !== 'now' && result.state !== 'next') return;
    var dayIdx = timetable.days.indexOf(JS_DAY_TO_CODE[new Date().getDay()]);
    if (dayIdx === -1) return;
    var raw = ttKey(dayIdx, result.idx);
    var el = ttCellEls[ttCoverMap[raw] || raw];
    if (el) el.classList.add(result.state === 'now' ? 'tt-now' : 'tt-next');
    if (el && result.state === 'now') {
      /* Progress bar along the bottom of the current lesson (whole block for
         multi-period lessons), from its first period's start to its last end. */
      var coverKey = ttCoverMap[raw] || raw;
      var p0 = parseInt(coverKey.split('-')[1], 10);
      var entry = ttCellsForWeek(ttViewWeek)[coverKey];
      if (entry && !isNaN(p0)) {
        var span = ttSpanFor(ttCellsForWeek(ttViewWeek), dayIdx, p0, entry);
        var a = timetable.periods[p0], b = timetable.periods[Math.min(p0 + span - 1, timetable.periods.length - 1)];
        var toMin = function(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
        var s = toMin(a && a.start), e = toMin(b && b.end), n = new Date();
        var nowMin = n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60;
        if (s !== null && e !== null && e > s) {
          var pct = Math.max(4, Math.min(100, (nowMin - s) / (e - s) * 100)).toFixed(1) + '%';
          if (el.classList.contains('tt-dcard')) {
            /* Day view: the lesson in progress grows into a full card -- bigger title,
               "ends in N min" and a progress track inside it. */
            var left = Math.max(0, Math.ceil(e - nowMin));
            var meta = el.querySelector('.tt-dmeta');
            if (!meta) { meta = document.createElement('span'); meta.className = 'tt-dmeta'; el.insertBefore(meta, el.querySelector('.tt-l-badge')); }
            if (el.dataset.baseMeta === undefined) el.dataset.baseMeta = meta.textContent;
            meta.textContent = (el.dataset.baseMeta ? el.dataset.baseMeta + ' · ' : '') + 'ends in ' + (left >= 90 ? Math.floor(left / 60) + ' h ' + (left % 60) + ' min' : left + ' min');
            var track = document.createElement('div'); track.className = 'tt-prog-track';
            var fill = document.createElement('span'); fill.style.setProperty('--p', pct); track.appendChild(fill);
            el.appendChild(track);
          } else {
            var bar = document.createElement('span');
            bar.className = 'tt-prog';
            bar.style.setProperty('--p', pct);
            el.appendChild(bar);
          }
        }
      }
    }
  }

  /* Sync cascade: lessons pop in one after another after a fresh sync. */
  function ttCascade() {
    if (document.body.classList.contains('reduce-motion')) return;
    var items = ttWrap.querySelectorAll('.tt-lesson, .tt-dcard');
    Array.prototype.forEach.call(items, function(el, i) { el.style.setProperty('--ci', Math.min(i, 36)); });
    ttWrap.classList.remove('tt-cascade');
    void ttWrap.offsetWidth;
    ttWrap.classList.add('tt-cascade');
    setTimeout(function() { ttWrap.classList.remove('tt-cascade'); }, 1600);
  }

  /* ---------- Timetable rendering ----------
     Week view: one CSS-grid cell per lesson, placed by period row and day
     column, a lesson that spans several periods is one tall cell. Day view:
     the same data as a list for one weekday. Synced data is read-only; tapping
     a lesson opens a details sheet, and Edit mode (menu) unlocks changes. */
  var ttWrap = document.getElementById('ttWrap');
  var ttDayList = document.getElementById('ttDayList');
  var ttDayTabs = document.getElementById('ttDayTabs');
  var ttGridScroll = document.getElementById('ttGridScroll');
  var ttViewWeekBtn = document.getElementById('ttViewWeekBtn');
  var ttViewDayBtn = document.getElementById('ttViewDayBtn');
  nsIconBtn(ttViewWeekBtn, 'week', 'Week view'); nsIconBtn(ttViewDayBtn, 'day', 'Day view');
  var ttSheet = document.getElementById('ttSheet');
  var ttSheetBody = document.getElementById('ttSheetBody');
  var sheetBackdrop = document.getElementById('sheetBackdrop');
  var TT_AUTO_COLORS = ['#e6dcff', '#d6ecff', '#ffe0ea', '#d9f3df', '#fff0c9', '#ffe1d2', '#e1e6ff', '#f3dcff', '#d3f4ee', '#efe9c9'];

  function ttEl(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function ttHasContent(e) { return !!(e && (ttPlainText(e.subject) || e.free)); }
  function ttPeriodNum(i) { var p = timetable.periods[i]; return (p && p.num !== undefined && p.num !== '') ? String(p.num) : String(i + 1); }

  /* 1.9: every subject gets its own colour from 15 clearly different hues (they read well in light and dark);
     no two subjects share one until the palette runs out. Colours a person picked are never touched. */
  var SUBJ_PALETTE = ['#ffc9c9', '#ffd8b5', '#ffe9a8', '#e2f5a6', '#bff0c4', '#b5ece0', '#b8e8f8', '#c3dbff', '#cfcbff', '#e2c8ff', '#f6c5f0', '#ffc6dd', '#ecdcc5', '#dde3b5', '#d3dde8'];
  function ttSubjKey(entry) { return apSlug(ttPlainText(entry.subject) || entry.short || ''); }
  function ttEnsureSubjectColors() {
    if (!settings) return;
    var map = settings.subjColors || {}, changed = false, keys = [], userColors = [], ents = {};
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).sort(function(a, b) { var x = a.split('-'), y = b.split('-'); return (+x[0] - +y[0]) || (+x[1] - +y[1]); }).forEach(function(k) {
        var e = m[k]; if (!e || e.free || !ttHasContent(e)) return;
        var key = ttSubjKey(e); if (!key || keys.indexOf(key) !== -1) return;
        var apo = apSubjFor(e); if ((apo && apo.color) || e.color) { userColors.push(((apo && apo.color) || e.color).toLowerCase()); return; }
        keys.push(key); ents[key] = e;
      });
    });
    var used = function() { var u = userColors.slice(); keys.forEach(function(k) { if (map[k]) u.push(map[k]); }); return u; };
    /* the one-time move from the old hashed colours: subjects that share a colour get new ones */
    if (!settings.subjColorsV) {
      /* keep the colour a subject already had when no other subject has it; only the clashing ones change */
      var hashOf = function(e) { var seed = (ttPlainText(e.short || e.subject) || 'x').toLowerCase(), h = 0; for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return TT_AUTO_COLORS[h % TT_AUTO_COLORS.length]; };
      var cnt = {}; keys.forEach(function(k) { var c = map[k] || hashOf(ents[k]); cnt[c] = (cnt[c] || 0) + 1; });
      keys.forEach(function(k) { var c = map[k] || hashOf(ents[k]); if (cnt[c] === 1 && userColors.indexOf(c) === -1) map[k] = c; else delete map[k]; });
      settings.subjColorsV = 1; changed = true;
    }
    keys.forEach(function(k) {
      if (map[k]) return;
      var u = used(), free = SUBJ_PALETTE.filter(function(c) { return u.indexOf(c) === -1; });
      if (!free.length) { var count = {}; u.forEach(function(c) { count[c] = (count[c] || 0) + 1; }); free = SUBJ_PALETTE.slice().sort(function(a, b) { return (count[a] || 0) - (count[b] || 0); }); }
      map[k] = free[0]; changed = true;
    });
    if (changed) { settings.subjColors = map; try { saveSettings(); } catch (e) {} subjColorCache = null; }
  }
  function ttColorFor(entry) {
    var apo = apSubjFor(entry); if (apo && apo.color) return apo.color;
    if (entry.color) return entry.color;
    var auto = settings && settings.subjColors && settings.subjColors[ttSubjKey(entry)]; if (auto) return auto;
    var seed = (ttPlainText(entry.short || entry.subject) || 'x').toLowerCase();
    var hash = 0;
    for (var i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    return TT_AUTO_COLORS[hash % TT_AUTO_COLORS.length];
  }

  /* 1.9: full subject names. EduPage's own name first; when it only repeats the short name, a list of common
     Slovak school subjects; when the short name is unknown, no full name at all (never "ANJ / ANJ") */
  var SUBJ_FULL = { ANJ: 'Anglický jazyk', SJL: 'Slovenský jazyk a literatúra', MAT: 'Matematika', TSV: 'Telesná a športová výchova', TRH: 'Triednická hodina',
    NEJ: 'Nemecký jazyk', RUJ: 'Ruský jazyk', FRJ: 'Francúzsky jazyk', SPJ: 'Španielsky jazyk', FYZ: 'Fyzika', CHE: 'Chémia', BIO: 'Biológia', DEJ: 'Dejepis', GEG: 'Geografia',
    OBN: 'Občianska náuka', INF: 'Informatika', ETV: 'Etická výchova', NBV: 'Náboženská výchova', UMK: 'Umenie a kultúra', HUV: 'Hudobná výchova', VYV: 'Výtvarná výchova',
    EKO: 'Ekonomika', OVY: 'Odborný výcvik', PRO: 'Programovanie', PRG: 'Programovanie', SEE: 'Seminár z ekonómie', ETK: 'Etika' };
  function ttFullName(entry) {
    var o = apSubjFor(entry); if (o && o.name) return o.name;
    var sub = ttPlainText(entry.subject).trim(), sh = String(entry.short || '').trim();
    if (sub && sub.toLowerCase() !== sh.toLowerCase()) return sub;
    return SUBJ_FULL[(sh || sub).toUpperCase()] || '';
  }
  function ttDisplayName(entry) { return ttFullName(entry) || ttShortLabel(entry); }
  /* 1.7: an emoji per subject, shown in front of its short name. 1.9: a fitting one for the obvious subjects
     until the person picks their own (or clears it) */
  function subjDefaultEmoji(entry) {
    var sh = String(entry && entry.short || '').toUpperCase(), n = ttPlainText(entry && entry.subject || '').toLowerCase();
    if (/^MAT/.test(sh) || /matemat/.test(n)) return '📐';
    if (/^ANJ/.test(sh) || /anglick|english/.test(n)) return '🇬🇧';
    if (/^SJL/.test(sh) || /slovensk/.test(n)) return '📖';
    if (/^(TSV|TŠV|TV|TEV)$/.test(sh) || /telesn/.test(n)) return '⚽';
    if (/^(INF|IKT|PRG|PRO|PROG|IT|PRS|POS)$/.test(sh) || /informat|program|počítač/.test(n)) return '💻';
    return '';
  }
  function apSubjEmoji(entry) { var o = typeof apSubjFor === 'function' ? apSubjFor(entry) : null; if (o && typeof o.emoji === 'string') return o.emoji; return subjDefaultEmoji(entry); }
  /* 1.9: the timetable shows the subject without emoji (emoji stay on Materials folders) */
  function ttEmojiLabel(entry) { return ttShortLabel(entry); }
  function ttShortLabel(entry) {
    var apo = apSubjFor(entry); if (apo && apo.short) return apo.short;
    var s = (entry.short || '').trim();
    if (s) return s;
    var name = ttPlainText(entry.subject);
    if (name.length <= 6) return name;
    var words = name.split(/\s+/).filter(Boolean);
    if (words.length > 1) return words.map(function(w) { return w.charAt(0); }).join('').slice(0, 4).toUpperCase();
    /* one long word: its first three letters (Mathematics → Mat), never a cut mid-word like "Mathe" */
    return name.slice(0, 3);
  }

  /* 1.81: lessons that follow each other and are exactly the same (OVY seven times in a row) read as one block.
     Only the drawing is merged; the stored cells stay one per period, and editing shows them one by one. */
  function ttMergeOn() { return settings.mergeLessons !== false && !ttEditMode; }
  function ttSameLesson(a, b) {
    if (!a || !b || !ttHasContent(a) || !ttHasContent(b) || a.free || b.free) return false;
    var f = function(x) { return [ttPlainText(x.subject), x.short || '', x.room || '', x.teacher || '', x.group || '', x.cancelled ? 1 : 0].join('|'); };
    return f(a) === f(b);
  }
  function ttSpanFor(cellsMap, dIdx, pIdx, entry, noMerge) {
    var span = Math.max(1, entry.span || 1), n = timetable.periods.length, same = 1;
    if (!noMerge && ttMergeOn()) { while (pIdx + same < n && ttSameLesson(entry, cellsMap[ttKey(dIdx, pIdx + same)])) same++; }
    var maxSpan = n - pIdx;
    for (var q = pIdx + same; q < n; q++) {
      if (ttHasContent(cellsMap[ttKey(dIdx, q)])) { maxSpan = q - pIdx; break; }
    }
    return Math.max(1, Math.min(Math.max(span, same), maxSpan));
  }

  function ttTimeRange(pIdx, span) {
    var last = Math.min(pIdx + span - 1, timetable.periods.length - 1);
    var a = timetable.periods[pIdx], b = timetable.periods[last];
    return (a && a.start ? a.start : '') + (b && b.end ? '–' + b.end : '');
  }

  function gridPlace(el, row, col, span) {
    el.style.gridRow = span > 1 ? (row + ' / span ' + span) : String(row);
    el.style.gridColumn = String(col);
  }

  /* names saved before 1.81 keep EduPage's doubled spaces and "Triednicka"; tidy them once per load */
  function ttTidyCells() {
    if (timetable.__tidy) return; timetable.__tidy = 1;
    [timetable.cells, timetable.cellsB].forEach(function(m) { Object.keys(m || {}).forEach(function(k) { var e = m[k]; if (!e) return; ['teacher', 'room', 'group', 'short'].forEach(function(f) { if (typeof e[f] === 'string') e[f] = e[f].replace(/\s+/g, ' ').trim(); }); if (typeof e.subject === 'string') e.subject = e.subject.replace(/\s{2,}/g, ' ').trim().replace(/^Triednicka hodina$/, 'Triednická hodina'); }); });
  }
  function renderTimetable() {
    try { ttTidyCells(); ttEnsureSubjectColors(); } catch (e) {}
    var dayMode = ttViewMode === 'day';
    var agenda = !dayMode && settings.appearance && settings.appearance.ttLayout === 'agenda' && !ttEditMode;
    ttWrap.classList.toggle('tt-editing', ttEditMode);
    ttGridScroll.style.display = dayMode || agenda ? 'none' : '';
    ttDayList.style.display = dayMode || agenda ? 'block' : 'none';
    ttDayTabs.style.display = dayMode ? 'flex' : 'none';
    ttViewWeekBtn.classList.toggle('active', !dayMode);
    ttViewDayBtn.classList.toggle('active', dayMode);
    ttCellEls = {};
    ttCoverMap = {};
    subjColorCache = null;
    if (dayMode) renderTimetableDay(); else if (agenda) renderTimetableAgenda(); else renderTimetableWeek();
    ttFitPhone(!dayMode && !agenda);
    updateNextLessonBanner();
    highlightCurrentPeriodCells();
    if (typeof openSection !== 'undefined' && openSection === 'today' && typeof renderToday === 'function') renderToday();
  }

  /* On a phone the week grid is sized to the screen: rows share the height between
     the controls and the tab bar, so the whole week shows with no scrolling. */
  var ttFitRaf = 0;
  function ttFitPhone(week) {
    if (!week || ttEditMode || !window.matchMedia('(max-width: 720px)').matches) {
      if (document.body.classList.contains('tt-fit')) { document.body.classList.remove('tt-fit', 'tt-fit-s'); ttGrid.style.removeProperty('--tt-row-h'); }
      return;
    }
    cancelAnimationFrame(ttFitRaf);
    ttFitRaf = requestAnimationFrame(function() {
      var sub = document.getElementById('sub-timetable');
      if (!sub || !sub.offsetParent) return;
      var rows = ttGrid.querySelectorAll('.tt-time').length; if (!rows) return;
      var tb = document.querySelector('.tabs-bottom'), bottom = window.innerHeight;
      if (tb && tb.offsetParent) bottom = Math.min(bottom, tb.getBoundingClientRect().top);
      bottom -= 48; /* 1.99: the floating profile button needs a free corner below the grid */
      var g = ttGrid.getBoundingClientRect(), head = ttGrid.querySelector('.tt-dayhead');
      var headH = head ? head.getBoundingClientRect().height : 30;
      var gap = parseFloat(getComputedStyle(ttGrid).rowGap) || 3;
      var pad = (ttGridScroll.getBoundingClientRect().bottom - g.bottom) + 10;
      var avail = bottom - g.top - headH - gap * rows - Math.max(pad, 10);
      var h = Math.floor(avail / rows);
      h = Math.max(22, Math.min(64, h));
      ttGrid.style.setProperty('--tt-row-h', h + 'px');
      ttGrid.style.gridTemplateRows = 'auto repeat(' + rows + ', ' + h + 'px)';
      document.body.classList.toggle('tt-fit', true);
      document.body.classList.toggle('tt-fit-s', h < 44);
    });
  }
  window.NotesinoTtFit = function() { ttFitPhone(ttViewMode !== 'day' && !(settings.appearance && settings.appearance.ttLayout === 'agenda')); };
  window.addEventListener('resize', function() { if (typeof openSection !== 'undefined' && openSection === 'timetable') ttFitPhone(ttViewMode !== 'day' && !(settings.appearance && settings.appearance.ttLayout === 'agenda')); });

  /* Periods before the first and after the last lesson of the whole
     timetable (both weeks) are hidden, so an unused period 0 or 8 doesn't
     eat vertical space on a phone. Edit mode always shows every period. */
  function ttVisibleRange() {
    var nP = timetable.periods.length;
    if (ttEditMode) return { from: 0, to: nP - 1 };
    var from = -1, to = -1;
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        if (!ttHasContent(m[k])) return;
        var parts = k.split('-');
        var p = parseInt(parts[1], 10);
        var last = p + Math.max(1, m[k].span || 1) - 1;
        if (from === -1 || p < from) from = p;
        if (last > to) to = last;
      });
    });
    if (from === -1) return { from: 0, to: nP - 1 };
    return { from: from, to: Math.min(to, nP - 1) };
  }

  function renderTimetableWeek() {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    var nP = timetable.periods.length;
    var range = ttVisibleRange();
    ttGrid.innerHTML = '';
    ttGrid.style.setProperty('--tt-cols', timetable.days.length);
    ttGrid.style.gridTemplateRows = 'auto repeat(' + (range.to - range.from + 1) + ', minmax(var(--tt-row-h), auto))';

    var corner = ttEl('div', 'tt-corner');
    gridPlace(corner, 1, 1);
    ttGrid.appendChild(corner);

    timetable.days.forEach(function(day, dIdx) {
      var head = ttEl('div', 'tt-dayhead' + (day === todayCode ? ' tt-today' : ''));
      head.appendChild(ttEl('span', 'tt-dh-short', day));
      head.appendChild(ttEl('span', 'tt-dh-full', DAY_FULL_NAMES[day] || day));
      gridPlace(head, 1, dIdx + 2);
      ttGrid.appendChild(head);
    });

    timetable.periods.forEach(function(period, pIdx) {
      if (pIdx < range.from || pIdx > range.to) return;
      var timeCell = ttEditMode ? ttEl('button', 'tt-time tt-time-edit') : ttEl('div', 'tt-time');
      if (ttEditMode) { timeCell.type = 'button'; timeCell.setAttribute('aria-label', 'Edit period ' + ttPeriodNum(pIdx)); timeCell.addEventListener('click', function() { ttShowPeriodEdit(pIdx); }); }
      timeCell.appendChild(ttEl('span', 'tt-time-num', ttPeriodNum(pIdx)));
      timeCell.appendChild(ttEl('span', 'tt-time-start', period.start || ''));
      timeCell.appendChild(ttEl('span', 'tt-time-end', period.end || ''));
      gridPlace(timeCell, pIdx - range.from + 2, 1);
      ttGrid.appendChild(timeCell);
    });

    var covered = {};
    timetable.days.forEach(function(day, dIdx) {
      for (var pIdx = range.from; pIdx <= range.to; pIdx++) {
        var key = ttKey(dIdx, pIdx);
        if (covered[key]) continue;
        var entry = cellsMap[key];
        if (ttHasContent(entry)) {
          var span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
          for (var k = 1; k < span; k++) { covered[ttKey(dIdx, pIdx + k)] = true; ttCoverMap[ttKey(dIdx, pIdx + k)] = key; }
          var el = ttBuildLesson(entry, dIdx, pIdx, span);
          gridPlace(el, pIdx - range.from + 2, dIdx + 2, Math.min(span, range.to - pIdx + 1));
          ttCellEls[key] = el;
          ttGrid.appendChild(el);
        } else {
          var empty = ttEditMode ? ttEl('button', 'tt-empty tt-add', '+') : ttEl('div', 'tt-empty');
          if (ttEditMode) {
            empty.type = 'button';
            empty.setAttribute('aria-label', 'Add lesson, ' + (DAY_FULL_NAMES[day] || day) + ' period ' + ttPeriodNum(pIdx));
            (function(d, p) { empty.addEventListener('click', function() { ttShowLessonEdit(d, p); }); })(dIdx, pIdx);
          }
          gridPlace(empty, pIdx - range.from + 2, dIdx + 2);
          ttGrid.appendChild(empty);
        }
      }
    });
  }

  /* A lesson's one-line note lives on its subject (matched by name), so every
     lesson of that subject shows the same note. The subject is created the
     first time a note is written for it. */
  function ttFirstLine(html) {
    return ttPlainText(html).split(/\n/)[0].trim();
  }
  function ttSubjectFor(name, create) {
    var lower = (name || '').trim().toLowerCase();
    if (!lower) return null;
    var found = subjects.filter(function(sb) { return (sb.name || '').trim().toLowerCase() === lower; })[0];
    if (found || !create) return found || null;
    found = { id: 'subj_' + Date.now() + '_' + Math.floor(Math.random() * 1000), name: name.trim(), color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length], note: '' };
    subjects.push(found);
    return found;
  }
  function ttNoteFor(name) {
    var sb = ttSubjectFor(name, false);
    if (!sb) return '';
    if (sb.note) return sb.note;
    return subjectQuickNotes[sb.id] ? ttFirstLine(subjectQuickNotes[sb.id]) : '';
  }
  function ttSaveNote(name, text) {
    text = (text || '').replace(/\s+/g, ' ').trim();
    var sb = ttSubjectFor(name, !!text);
    if (!sb) return;
    sb.note = text;
    saveWorkspace();
    syncSubjectNoteReminders(sb.id, text);
    renderTimetable();
  }

  function ttBuildLesson(entry, dIdx, pIdx, span) {
    var el = ttEl('button', 'tt-lesson');
    el.type = 'button';
    el.style.setProperty('--lc', ttLessonColor(entry));
    var name = ttPlainText(entry.subject);
    if (entry.free && !name) {
      el.classList.add('tt-free');
      el.appendChild(ttEl('span', 'tt-l-short', 'Free'));
    } else {
      /* EduPage sometimes has no full subject name: then the short name is shown once, not twice */
      if (ttDisplayName(entry).trim().toLowerCase() === ttShortLabel(entry).trim().toLowerCase()) {
        el.appendChild(ttEl('span', 'tt-l-short tt-l-one', ttEmojiLabel(entry)));
      } else {
        el.appendChild(ttEl('span', 'tt-l-short', ttEmojiLabel(entry)));
        el.appendChild(ttEl('span', 'tt-l-full', ttDisplayName(entry)));
      }
      if (entry.room) el.appendChild(ttEl('span', 'tt-l-room', entry.room));
      if (entry.teacher) el.appendChild(ttEl('span', 'tt-l-teacher', entry.teacher));
      if (entry.free) el.classList.add('tt-free');
    }
    if (entry.cancelled) { el.classList.add('tt-cancelled'); el.appendChild(ttEl('span', 'tt-l-badge', 'Cancelled')); }
    if (!ttEditMode && ttTestFor(dIdx, entry, ttViewWeek)) { el.classList.add('tt-has-test'); el.appendChild(ttEl('span', 'tt-l-test', 'Test')); }
    if (name && ttNoteFor(name)) el.appendChild(ttEl('span', 'tt-l-note'));
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    el.setAttribute('aria-label', (name || 'Free') + ', ' + dayName + ', period ' + ttPeriodNum(pIdx) + ', ' + ttTimeRange(pIdx, span) + (entry.room ? ', room ' + entry.room : '') + (entry.cancelled ? ', cancelled' : ''));
    el.addEventListener('click', function() { ttOpenLesson(dIdx, pIdx); });
    return el;
  }

  function renderTimetableDay() {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    if (ttDayIdx === null || ttDayIdx >= timetable.days.length) {
      var t = timetable.days.indexOf(todayCode);
      ttDayIdx = t === -1 ? 0 : t;
    }
    ttDayTabs.innerHTML = '';
    timetable.days.forEach(function(day, dIdx) {
      var tab = ttEl('button', 'tt-daytab' + (dIdx === ttDayIdx ? ' active' : '') + (day === todayCode ? ' tt-today' : ''), day);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', dIdx === ttDayIdx ? 'true' : 'false');
      tab.setAttribute('aria-label', DAY_FULL_NAMES[day] || day);
      tab.addEventListener('click', function() { ttDayIdx = dIdx; renderTimetable(); });
      ttDayTabs.appendChild(tab);
    });

    ttDayList.innerHTML = '';
    ttFillDay(ttDayIdx, ttDayList, cellsMap);
  }

  function ttFillDay(dIdx, container, cellsMap) {
    var nP = timetable.periods.length;
    var first = -1, last = -1;
    for (var p = 0; p < nP; p++) {
      if (ttHasContent(cellsMap[ttKey(dIdx, p)])) { if (first === -1) first = p; last = p; }
    }
    if (first === -1) {
      container.appendChild(ttEl('div', 'tt-day-empty', 'No lessons this day.'));
      return;
    }
    var skip = {};
    for (var pIdx = first; pIdx < nP; pIdx++) {
      if (skip[pIdx]) continue;
      var entry = cellsMap[ttKey(dIdx, pIdx)];
      var row = ttEl('div', 'tt-drow');
      var span = 1;
      if (ttHasContent(entry)) {
        span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
        for (var k = 1; k < span; k++) { skip[pIdx + k] = true; ttCoverMap[ttKey(dIdx, pIdx + k)] = ttKey(dIdx, pIdx); }
      } else if (pIdx > last) { break; }
      var time = ttEl('div', 'tt-dtime');
      time.appendChild(ttEl('b', null, ttPeriodNum(pIdx) + (span > 1 ? '–' + ttPeriodNum(pIdx + span - 1) : '')));
      time.appendChild(ttEl('span', null, ttTimeRange(pIdx, span)));
      row.appendChild(time);
      if (ttHasContent(entry)) {
        var card = ttEl('button', 'tt-dcard');
        card.type = 'button';
        card.style.setProperty('--lc', ttLessonColor(entry));
        var name = ttPlainText(entry.subject);
        card.appendChild(ttEl('span', 'tt-dname', name ? ttDisplayName(entry) : 'Free period'));
        var bits = [];
        if (entry.room && ap().showRoom) bits.push(entry.room);
        if (entry.teacher) bits.push(entry.teacher);
        if (entry.group) bits.push(entry.group);
        if (bits.length) card.appendChild(ttEl('span', 'tt-dmeta', bits.join(' · ')));
        if (span > 1) card.appendChild(ttEl('span', 'tt-dcount', span + ' lessons'));
        if (entry.free && !name) card.classList.add('tt-free');
        if (entry.cancelled) { card.classList.add('tt-cancelled'); card.appendChild(ttEl('span', 'tt-l-badge', 'Cancelled')); }
        if (!ttEditMode && ttTestFor(dIdx, entry, ttViewWeek)) { card.classList.add('tt-has-test'); card.appendChild(ttEl('span', 'tt-l-test', 'Test')); }
        (function(p2) { card.addEventListener('click', function() { ttOpenLesson(dIdx, p2); }); })(pIdx);
        ttCellEls[ttKey(dIdx, pIdx)] = card;
        row.appendChild(card);
      } else {
        var gap = ttEditMode ? ttEl('button', 'tt-dgap tt-add', '+ Add lesson') : ttEl('div', 'tt-dgap', 'Free period');
        if (ttEditMode) { gap.type = 'button'; (function(p2) { gap.addEventListener('click', function() { ttShowLessonEdit(dIdx, p2); }); })(pIdx); }
        row.appendChild(gap);
      }
      container.appendChild(row);
    }
  }

  /* the whole week as one list, day after day */
  function renderTimetableAgenda() {
    var cellsMap = ttCellsForWeek(ttViewWeek), todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    ttDayList.innerHTML = '';
    timetable.days.forEach(function(day, dIdx) {
      var h = ttEl('h3', 'tt-agenda-day' + (day === todayCode ? ' tt-today' : ''), DAY_FULL_NAMES[day] || day);
      ttDayList.appendChild(h);
      ttFillDay(dIdx, ttDayList, cellsMap);
    });
  }

  /* ---------- Subject colour everywhere ----------
     One colour per subject, taken from the timetable (the same colour its
     lessons have), used for homework, tests, grades and the Today board. */
  var subjColorCache = null;
  function subjectColor(name) {
    if (!name) return '';
    if (!subjColorCache) {
      subjColorCache = {};
      [timetable.cells, timetable.cellsB].forEach(function(m) {
        Object.keys(m || {}).forEach(function(k) {
          var e = m[k];
          if (!ttHasContent(e) || e.free) return;
          var c = ttColorFor(e), n = ttPlainText(e.subject).trim().toLowerCase(), sh = String(e.short || '').trim().toLowerCase();
          if (n && !subjColorCache[n]) subjColorCache[n] = c;
          if (sh && !subjColorCache[sh]) subjColorCache[sh] = c;
        });
      });
    }
    var key = String(name).trim().toLowerCase();
    return subjColorCache[key] || ttColorFor({ subject: name });
  }

  /* ---------- 1.81: tests belong to the timetable ----------
     A lesson whose subject has a test in the next two weeks, on that weekday, is marked "Test";
     the dashboard suggests when to start revising. */
  function ttTestFor(dIdx, entry, week) {
    if (!entry || entry.free || !ttHasContent(entry)) return null;
    var names = [ttPlainText(entry.subject), entry.short].map(function(x) { return String(x || '').trim().toLowerCase(); }).filter(Boolean);
    if (!names.length) return null;
    var code = timetable.days[dIdx], today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var lim = new Date(today0.getFullYear(), today0.getMonth(), today0.getDate() + 14), found = null;
    loadTests().forEach(function(t) {
      var d = parseEduDate(t.date);
      if (found || !d || d < today0 || d > lim || JS_DAY_TO_CODE[d.getDay()] !== code) return;
      if (timetable.rotation && timetable.rotation.enabled && week && weekLetterForDate(d) !== week) return;
      if (names.indexOf(String(t.subject || '').trim().toLowerCase()) === -1) return;
      found = { t: t, d: d };
    });
    return found;
  }
  /* when to start revising: 7 days before; 3 if the subject is going well (average 2 or better), 10 if it is shaky (3.5 or worse) */
  function testPlan(t) {
    var d = parseEduDate(t.date); if (!d) return null;
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var left = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today0) / 864e5);
    if (left < 1) return null;
    var key = String(t.subject || '').trim().toLowerCase(), list = [];
    loadGrades().grades.forEach(function(g) { if (String(g.subject || g.short || '').trim().toLowerCase() === key) list.push(g); });
    var avg = gradeAverage(list), lead = avg == null ? 7 : avg <= 2 ? 3 : avg >= 3.5 ? 10 : 7;
    var startIn = Math.max(0, left - lead);
    return { start: new Date(today0.getFullYear(), today0.getMonth(), today0.getDate() + startIn), days: left - startIn, today: startIn === 0 };
  }

