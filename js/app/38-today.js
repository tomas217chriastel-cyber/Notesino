/** Today: the day at a glance. The lesson now or next with the day as one coloured line, everything coming up
    (tests, homework, reminders) in one list, then lunch, grades and the notebook page you were on.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  var TY_IC = {
    book: '<path d="M6 3.5h10.5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6z"/><path d="M6 3.5v17M9.5 8h5M9.5 11.5h5"/>',
    test: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.5c3 2 8 2 11 0v-4.5"/>',
    hw: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M9 11l2 2 3.5-4"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lunch: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1.5-2.5 4-2.5 7h3V21"/>',
    grades: '<path d="M4 19h16M7 16V10M12 16V6M17 16v-4"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    chev: '<path d="m9 6 6 6-6 6"/>'
  };
  function tySvg(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 22) + '" height="' + (sz || 22) + '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (TY_IC[k] || '') + '</svg>'; }
  /* timetable colours are pale fills; the day line and icons need the same hue at a strength you can see */
  function tyStrong(c) {
    var p = c && dkParse(String(c)); if (!p) return 'var(--p-accent)';
    var h = dkHsl(p[0], p[1], p[2]); if (h[1] < .12) return 'rgb(' + dkRgb(h[0], h[1], Math.min(h[2], .45)).join(',') + ')';
    return 'rgb(' + dkRgb(h[0], Math.max(.5, Math.min(.72, h[1])), apIsDark() ? .66 : .5).join(',') + ')';
  }
  /* "8 h", "1 h 35 min", "12 min" */
  function tyLeft(m) { m = Math.max(1, Math.ceil(m)); if (m < 60) return m + " min"; return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); }
  function tyBtn(cls, label, onTap) { var b = ttEl('button', cls); b.type = 'button'; if (label) b.setAttribute('aria-label', label); if (onTap) b.addEventListener('click', onTap); return b; }
  function tyDayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function tyDaysFrom(now, ms) { return Math.round((tyDayStart(new Date(ms)) - tyDayStart(now)) / 864e5); }
  /* "Today 14:00", "Tomorrow", "Friday", "in 9 days": short and never a bare weekday more than a week away */
  function tyWhen(now, ms, withTime) {
    var d = new Date(ms), n = tyDaysFrom(now, ms), t = withTime ? ' ' + icsPad(d.getHours()) + ':' + icsPad(d.getMinutes()) : '';
    if (n <= 0) return withTime ? icsPad(d.getHours()) + ':' + icsPad(d.getMinutes()) : 'Today';
    if (n === 1) return 'Tomorrow' + t;
    if (n < 7) return DAY_FULL_NAMES[JS_DAY_TO_CODE[d.getDay()]] + t;
    return 'in ' + n + ' days';
  }

  /* everything coming up in the next two weeks, soonest first */
  function tyComingUp(now) {
    var out = [], seen = {}, nowMs = now.getTime(), until = tyDayStart(now).getTime() + 15 * 864e5;
    var R = window.NotesinoReminders, rems = R ? R.getAll() : [];
    loadTests().forEach(function(t) {
      var d = parseEduDate(t.date); if (!d || d < tyDayStart(now) || d.getTime() >= until) return;
      var key = String(t.subject || t.title || '').toLowerCase() + '|' + isoDateLocal(d); if (seen[key]) return; seen[key] = 1;
      out.push({ kind: 'test', at: d.getTime(), title: (t.subject || t.kind || 'Test') + ' test', sub: t.title || '', subject: t.subject, allDay: true });
    });
    rems.forEach(function(r) {
      var at = r.kind === 'homework' || r.kind === 'test' ? (r.due || r.start) : R.nextOccurrence(r, nowMs);
      if (!at || at >= until) return;
      if (r.kind === 'homework' || r.kind === 'test') { if (at < tyDayStart(now).getTime()) return; }
      else if (at < nowMs - 5 * 60000) return;
      if (r.kind === 'test') { var key = String(r.subject || r.title || '').toLowerCase() + '|' + isoDateLocal(new Date(at)); if (seen[key]) return; seen[key] = 1; }
      out.push({ kind: r.kind === 'homework' ? 'hw' : r.kind === 'test' ? 'test' : 'rem', at: at, title: String(r.title || ''), subject: r.subject, rrule: !!r.rrule,
        sub: r.kind === 'homework' ? 'Homework' + (r.subject ? ' · ' + r.subject : '') : r.kind === 'test' ? (r.subject || 'Test') : r.rrule ? 'Repeats' : 'Reminder', allDay: r.allDay || r.kind === 'homework' });
    });
    return out.sort(function(a, b) { return a.at - b.at; });
  }

  function tyHero(now, nowMin) {
    var hasTt = Object.keys(timetable.cells || {}).length || Object.keys(timetable.cellsB || {}).length;
    var sec = ttEl('section', 'ty-card ty-hero'); sec.setAttribute('aria-labelledby', 'tyHeroName');
    if (!hasTt) {
      sec.classList.add('ty-empty');
      sec.appendChild(ttEl('h2', 'ty-hero-name', 'No timetable yet')); sec.lastChild.id = 'tyHeroName';
      sec.appendChild(ttEl('p', 'ty-muted', 'Connect EduPage and your lessons, tests and lunch appear here. You can also type your lessons in yourself.'));
      var row = ttEl('div', 'ty-actions');
      var c = tyBtn('ty-primary', null, function() { refreshEduSheet(); openSheet(ttEdupageSheet); }); c.innerHTML = tySvg('link', 18) + '<span>Connect EduPage</span>'; row.appendChild(c);
      row.appendChild(tyBtn('ty-quiet', null, function() { openSectionWindow('timetable'); })); row.lastChild.textContent = 'Add lessons';
      sec.appendChild(row);
      return sec;
    }
    var day = now, list = tdLessonsFor(now).list.filter(function(l) { return !l.cancelled; }), current = null, next = null, label = '', evening = false;
    list.forEach(function(l) { var s = tdMin(l.start), e = tdMin(l.end); if (s != null && e != null && nowMin >= s && nowMin < e) current = l; else if (!next && s != null && s > nowMin) next = l; });
    if (current) label = 'Now · ends in ' + tyLeft(tdMin(current.end) - nowMin);
    else if (next) label = 'Starts in ' + tyLeft(tdMin(next.start) - nowMin);
    else {
      var ns = tdNextSchoolDay(now);
      if (!ns) { sec.appendChild(ttEl('h2', 'ty-hero-name', 'No lessons this week')); sec.lastChild.id = 'tyHeroName'; return sec; }
      day = ns.date; list = tdLessonsFor(day).list.filter(function(l) { return !l.cancelled; }); next = ns.first; evening = true;
      label = tdDayWord(day, now) + ' · first lesson';
    }
    var focus = current || next;
    var top = ttEl('div', 'ty-hero-top'), txt = ttEl('div', 'ty-hero-t');
    txt.appendChild(ttEl('p', 'ty-muted', label));
    var h = ttEl('h2', 'ty-hero-name no-i18n', focus.name); h.id = 'tyHeroName'; txt.appendChild(h);
    var meta = [focus.start + '–' + focus.end, focus.room ? (/^(gym|lab|it\b|tv|telo)/i.test(focus.room) || /\D{3,}/.test(focus.room) ? focus.room : 'Room ' + focus.room) : '', focus.teacher].filter(Boolean).join(' · ');
    txt.appendChild(ttEl('p', 'ty-muted ty-num no-i18n', meta));
    top.appendChild(txt);
    var open = tyBtn('ty-ib ty-ib-soft', NS_I18N.t('Open lesson') + ': ' + focus.name, function() { tdOpenLesson(focus); });
    open.innerHTML = tySvg('book'); top.appendChild(open);
    sec.appendChild(top);
    sec.addEventListener('click', function(e) { if (!e.target.closest('button')) tdOpenLesson(focus); });

    /* the day as one line: a coloured segment per lesson; the one now or next is full colour, the ones done are faded */
    if (list.length) {
      var line = ttEl('div', 'ty-dayline'), segs = ttEl('div', 'ty-segs');
      var names = list.map(function(l) { return l.name; });
      line.setAttribute('role', 'img');
      line.setAttribute('aria-label', (evening ? tdDayWord(day, now) : NS_I18N.t('Today')) + ': ' + names.join(', ') + '. ' + list[0].start + '–' + list[list.length - 1].end + '. ' + focus.name + (current ? ' now.' : ' next.'));
      list.forEach(function(l) {
        var e = tdMin(l.end), done = !evening && e != null && e <= nowMin, on = l.pIdx === focus.pIdx;
        var s = ttEl('div', 'ty-seg' + (on ? ' on' : '') + (done ? ' done' : ''));
        var bar = ttEl('i'); bar.style.background = tyStrong(l.color); s.appendChild(bar);
        s.appendChild(ttEl('span', 'no-i18n', l.short || l.name));
        segs.appendChild(s);
      });
      line.appendChild(segs);
      var ends = ttEl('div', 'ty-ends ty-num'); ends.appendChild(ttEl('span', null, list[0].start)); ends.appendChild(ttEl('span', null, list[list.length - 1].end)); line.appendChild(ends);
      sec.appendChild(line);
    }
    return sec;
  }

  function tyComingSection(now) {
    var sec = ttEl('section', 'ty-coming'); sec.setAttribute('aria-labelledby', 'tyComingH');
    var head = ttEl('div', 'ty-sec-head'); var h = ttEl('h2', null, 'Coming up'); h.id = 'tyComingH'; head.appendChild(h);
    var add = tyBtn('ty-ib ty-ib-accent', NS_I18N.t('Add a reminder'), function() { openSectionWindow('reminders'); setTimeout(function() { var i = document.getElementById('rmInput'); if (i) i.focus(); }, 380); });
    add.innerHTML = tySvg('plus'); head.appendChild(add);
    sec.appendChild(head);
    var items = tyComingUp(now), list = ttEl('div', 'ty-list');
    if (!items.length) list.appendChild(ttEl('p', 'ty-muted ty-none', 'Nothing in the next two weeks.'));
    items.slice(0, 5).forEach(function(it) {
      var row = tyBtn('ty-row', null, function() { if (it.kind === 'test' && window.NotesinoMaterials && it.subject) window.NotesinoMaterials(it.subject); else openSectionWindow('reminders'); });
      var ic = ttEl('span', 'ty-row-ic ty-k-' + it.kind); ic.innerHTML = tySvg(it.kind === 'test' ? 'test' : it.kind === 'hw' ? 'hw' : 'bell', 16);
      if (it.subject && it.kind !== 'test') { var col = subjectColor(it.subject); if (col) ic.style.setProperty('--sc', tyStrong(col)); }
      row.appendChild(ic);
      var t = ttEl('span', 'ty-row-t'); t.appendChild(ttEl('b', 'no-i18n', it.title)); if (it.sub) t.appendChild(ttEl('small', it.kind === 'rem' || it.kind === 'hw' ? '' : 'no-i18n', it.sub)); row.appendChild(t);
      var days = tyDaysFrom(now, it.at), soon = (it.kind === 'hw' || it.kind === 'test') && days <= 1;
      row.appendChild(ttEl('span', 'ty-row-when ty-num' + (soon ? ' warn' : ''), tyWhen(now, it.at, !it.allDay)));
      list.appendChild(row);
    });
    if (items.length > 5) { var more = tyBtn('ty-more', null, function() { openSectionWindow('reminders'); }); more.textContent = NS_I18N.t('See all') + ' (' + items.length + ')'; list.appendChild(more); }
    sec.appendChild(list);
    return sec;
  }

  function tyLunchCard() {
    var c = lunchLoad(), day = lunchPickDay(c), meal = lunchMeal(day);
    var b = tyBtn('ty-card ty-mini ty-lunch', null, function() { openLunchSheet(); });
    b.innerHTML = '<span class="ty-mini-k">' + tySvg('lunch', 17) + '<span></span></span>';
    b.querySelector('.ty-mini-k span').textContent = NS_I18N.t('Lunch') + (day ? ' · ' + NS_I18N.t(lunchDayLabel(day.date)) : '');
    var name = meal && meal.ordered ? lunchMainName(meal, meal.ordered) : '';
    var v = ttEl('span', 'ty-mini-v' + (name ? ' no-i18n' : ''), name ? meal.ordered + ' · ' + name : c && c.none ? 'No lunches on EduPage' : !c ? 'Loading…' : meal ? (meal.off ? 'Signed off' : 'Nothing ordered') : 'No menu yet');
    b.appendChild(v);
    if ((!c || c.from !== lunchFrom() || Date.now() - c.at > 20 * 60 * 1000) && lunchAutoOk()) {
      lunchRefresh(false).then(function(n) { if (n && (!c || n.at !== c.at) && document.body.contains(b)) b.replaceWith(tyLunchCard()); });
    }
    return b;
  }

  function tyGradesCard() {
    var g = loadGrades().grades || [], b = tyBtn('ty-card ty-mini ty-grades', null, openGradesSheet);
    b.innerHTML = '<span class="ty-mini-k">' + tySvg('grades', 17) + '<span></span></span>';
    b.querySelector('.ty-mini-k span').textContent = NS_I18N.t('Grades');
    if (!g.length) { b.appendChild(ttEl('span', 'ty-mini-v', 'No grades yet')); return b; }
    var avg = gradeAverage(g), row = ttEl('span', 'ty-mini-big ty-num');
    row.appendChild(ttEl('b', 'no-i18n', grNum(avg)));
    /* the trend against a month ago (in Slovak grading a lower average is better) */
    var monthAgo = Date.now() - 30 * 864e5, older = g.filter(function(x) { var d = parseEduDate(x.date); return d && d.getTime() < monthAgo; });
    if (older.length && older.length < g.length && avg != null) {
      var was = gradeAverage(older), diff = was != null ? Math.round((was - avg) * 100) / 100 : 0;
      if (Math.abs(diff) >= 0.05) row.appendChild(ttEl('small', diff > 0 ? 'good' : 'warn', grNum(Math.abs(diff)) + ' ' + NS_I18N.t(diff > 0 ? 'better' : 'worse')));
    }
    b.appendChild(row);
    var latest = g.slice().sort(function(x, y) { return String(y.date || '').localeCompare(String(x.date || '')); })[0];
    var val = latest && (latest.value != null && latest.value !== '' ? latest.value : latest.num);
    if (latest && val != null) b.appendChild(ttEl('span', 'ty-mini-s no-i18n', NS_I18N.t('Latest') + ': ' + (latest.subject || '') + ' ' + val));
    return b;
  }

  function renderToday() {
    if (!todayWrap) return;
    var ae0 = document.activeElement; if (ae0 && ae0.isContentEditable && todayWrap.contains(ae0)) return;
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    var first = !todayWrap.__renderAt || Date.now() - todayWrap.__renderAt > 45000; todayWrap.__renderAt = Date.now();
    todayWrap.innerHTML = '';
    todayWrap.classList.toggle('ty-anim', first);
    var wrap = ttEl('div', 'ty');

    var head = ttEl('header', 'ty-head');
    var count = tdLessonsFor(now).list.filter(function(l) { return !l.cancelled; }).length;
    head.appendChild(ttEl('h1', null, DAY_FULL_NAMES[JS_DAY_TO_CODE[now.getDay()]] + ' ' + now.getDate() + ' ' + TD_MONTHS[now.getMonth()]));
    var bits = []; if (Object.keys(timetable.cellsB || {}).length) bits.push(NS_I18N.t('Week') + ' ' + currentRealWeekLetter());
    bits.push(count ? count + ' ' + NS_I18N.t(count === 1 ? 'lesson' : 'lessons') : NS_I18N.t('No lessons today'));
    head.appendChild(ttEl('p', 'ty-muted', bits.join(' · ')));
    wrap.appendChild(head);

    wrap.appendChild(tyHero(now, nowMin));
    wrap.appendChild(tyComingSection(now));

    var conn = loadEduConn(), hasTt = Object.keys(timetable.cells || {}).length;
    if (conn) {
      var pair = ttEl('section', 'ty-pair'); pair.setAttribute('aria-label', NS_I18N.t('Lunch and grades'));
      pair.appendChild(tyLunchCard()); pair.appendChild(tyGradesCard()); wrap.appendChild(pair);
    } else if (hasTt) {
      /* one quiet prompt instead of three empty tiles */
      var p = tyBtn('ty-card ty-connect', null, function() { refreshEduSheet(); openSheet(ttEdupageSheet); });
      p.innerHTML = '<span class="ty-row-ic ty-k-rem">' + tySvg('link', 16) + '</span><span class="ty-row-t"><b></b><small></small></span>' + tySvg('chev', 18);
      p.querySelector('b').textContent = NS_I18N.t('Connect EduPage');
      p.querySelector('small').textContent = NS_I18N.t('Grades, lunch and tests show up here');
      wrap.appendChild(p);
      /* grades kept from before still show while EduPage is disconnected */
      if ((loadGrades().grades || []).length) { var solo = ttEl('section', 'ty-pair'); solo.appendChild(tyGradesCard()); wrap.appendChild(solo); }
    }

    /* the user's own tiles: quick note, countdown, calculator */
    var own = dashOwn(dashCfg());
    if (own.length) {
      var g = ttEl('section', 'ty-own'); g.setAttribute('aria-label', NS_I18N.t('Your tiles'));
      own.forEach(function(it) { var el = dashBuildCustom(it); if (!el) return; if ((it.size || DASH_TYPES[it.t].size) === 'w') el.classList.add('td-wide'); g.appendChild(el); });
      wrap.appendChild(g);
    }

    var nb = typeof nbTodayNote === 'function' ? nbTodayNote() : null;
    if (nb) {
      var n = tyBtn('ty-card ty-note', null, function() { openSectionWindow('board'); });
      var k = ttEl('span', 'ty-mini-k'); k.innerHTML = tySvg('book', 17); k.appendChild(ttEl('span', 'no-i18n', NS_I18N.t(nb.book || 'Notebook'))); n.appendChild(k);
      n.appendChild(ttEl('span', 'ty-mini-v no-i18n', nb.title));
      if (nb.text) n.appendChild(ttEl('span', 'ty-mini-s no-i18n', nb.text.slice(0, 120)));
      wrap.appendChild(n);
    }
    todayWrap.appendChild(wrap);
  }
