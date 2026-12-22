/** Grades and tests from EduPage, with graphs (Známky).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Grades and tests (from EduPage) ---------- */
  var GRADES_KEY = 'notesino_edu_grades_v1';
  var TESTS_KEY = 'notesino_edu_tests_v1';
  var TEST_SEEN_KEY = 'notesino_edu_tests_seen_v1';
  function loadGrades() { try { return JSON.parse(localStorage.getItem(GRADES_KEY) || 'null') || { grades: [] }; } catch (e) { return { grades: [] }; } }
  function loadTests() { try { return JSON.parse(localStorage.getItem(TESTS_KEY) || '[]') || []; } catch (e) { return []; } }
  function gradeCounts(g) { return g.num != null && (g.type === '1' || (!g.type && g.num >= 1 && g.num <= 5)) && g.weight !== 0; }
  function gradeAverage(list) {
    var sum = 0, w = 0;
    list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; w += k; });
    return w ? sum / w : null;
  }
  function fmtAvg(a) { return a == null ? '–' : (Math.round(a * 100) / 100).toFixed(2); }
  /* 1.81: "what do I need?" Slovak marks: 1 is best, 5 worst; the average is weighted.
     Returns the worst mark on the next grade (weight w) that still gets the average to the target or better. */
  function gradeNeeded(list, target, w) {
    var sum = 0, W = 0;
    list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; W += k; });
    if (!W) return null;
    w = w > 0 ? w : 1;
    var x = (target * (W + w) - sum) / w, best = (sum + w) / (W + w);
    if (x >= 5 - 1e-9) return { kind: 'any' };
    var need = Math.floor(x + 1e-9);
    if (need < 1) return { kind: 'no', best: best };
    return { kind: 'mark', mark: need };
  }
  function avgLabel(list) {
    var a = gradeAverage(list); if (a != null) return fmtAvg(a);
    var ps = list.filter(function(g) { return g.percent != null; });
    if (!ps.length) return '–';
    return Math.round(ps.reduce(function(t, g) { return t + g.percent; }, 0) / ps.length) + ' %';
  }
  function gradeBySubject() {
    var by = {};
    loadGrades().grades.forEach(function(g) { var k = g.subject || g.short || 'Other'; (by[k] = by[k] || []).push(g); });
    return by;
  }
  function parseEduDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; }

  async function eduReadGrades() {
    try {
      var data = await eduApi('/grades');
      try { localStorage.setItem(GRADES_KEY, JSON.stringify({ updatedAt: data.updatedAt || Date.now(), grades: data.grades || [] })); } catch (e) {}
      if (openSection === 'today') renderToday();
    } catch (err) {}
  }

  /* Tests become reminders the evening before, marked as tests. */
  function applyTests(tests) {
    try { localStorage.setItem(TESTS_KEY, JSON.stringify(tests || [])); } catch (e) {}
    if (!window.NotesinoReminders) return 0;
    var seen = syncLoad(TEST_SEEN_KEY), added = 0;
    var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    (tests || []).forEach(function(t) {
      var day = parseEduDate(t.date);
      var rid = 'test-' + t.id, exists = window.NotesinoReminders.has(rid);
      if (!day || day < todayStart) return;
      if (!exists && seen[t.id]) return;
      var due = new Date(day.getFullYear(), day.getMonth(), day.getDate());
      var start = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 17, 0);
      if (start.getTime() < Date.now()) start = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 7, 0);
      if (start.getTime() < Date.now()) start = new Date(Date.now() + 60000);
      window.NotesinoReminders.upsertAuto(rid, (t.subject ? t.subject + ' – ' : '') + t.title, start.getTime(),
        { allDay: false, kind: 'test', testKind: t.kind || 'Test', subject: t.subject || '', due: due.getTime(), msg: { from: t.from || '', at: t.date || '', text: t.title } });
      seen[t.id] = 1;
      if (!exists) added++;
    });
    syncStore(TEST_SEEN_KEY, seen);
    return added;
  }

  /* ---------- 1.82: Známky with graphs ----------
     One row per subject with a small line of the running average (green when it gets better, red when worse;
     1 is the best mark), a detail view with the whole line, the limit to the next mark and "What do I need?". */
  var GR = { half: null, subj: null, target: null, weight: null };
  function grNum(a, d) { if (a == null || isNaN(a)) return '–'; var s = a.toFixed(d == null ? 2 : d); return window.NS_I18N && NS_I18N.lang() === 'sk' ? s.replace('.', ',') : s; }
  function grT(x, v) { return window.NS_I18N ? NS_I18N.t(x, v) : (function() { var s = x; for (var k in (v || {})) s = s.split('{' + k + '}').join(v[k]); return s; })(); }
  function grHalfOf(d) { var m = d.getMonth(); return m >= 1 && m <= 7 ? 2 : 1; }
  function grYearStart(now) { var y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1; return new Date(y, 8, 1); }
  function grInHalf(g, half) { var d = parseEduDate(g.date); if (!d) return half === grHalfOf(new Date()); return d >= grYearStart(new Date()) && grHalfOf(d) === half; }
  function grSorted(list) { return list.slice().sort(function(a, b) { return (parseEduDate(a.date) || 0) - (parseEduDate(b.date) || 0); }); }
  /* the average after each grade, oldest first */
  function grRunning(list) {
    var out = [], acc = [];
    grSorted(list).forEach(function(g) { acc.push(g); if (!gradeCounts(g)) return; var a = gradeAverage(acc); if (a != null) out.push({ d: parseEduDate(g.date), a: a, g: g }); });
    return out;
  }
  /* change made by the latest grade: positive = better (the average went down) */
  function grDelta(list) { var r = grRunning(list); return r.length < 2 ? 0 : r[r.length - 2].a - r[r.length - 1].a; }
  function grTrendClass(delta) { return delta > 0.005 ? 'up' : delta < -0.005 ? 'down' : 'flat'; }
  function grDeltaChip(delta) {
    var c = grTrendClass(delta), el = ttEl('span', 'gr2-delta ' + c);
    el.innerHTML = (c === 'up' ? '&#8599; ' : c === 'down' ? '&#8600; ' : '&#8594; ') + grNum(Math.abs(delta));
    return el;
  }
  /* small or large line chart of the running average; lower (better) is drawn higher */
  function grChart(list, big, limit) {
    var r = grRunning(list); if (r.length > (big ? 24 : 10)) r = r.slice(-(big ? 24 : 10));
    var W = big ? 320 : 92, H = big ? 120 : 34, P = big ? 10 : 4;
    var vals = r.map(function(x) { return x.a; }); if (limit != null) vals.push(limit);
    var lo = Math.min.apply(null, vals.concat([5])), hi = Math.max.apply(null, vals.concat([1]));
    lo = Math.min.apply(null, vals); hi = Math.max.apply(null, vals); if (hi - lo < 0.3) { var m = (hi + lo) / 2; lo = m - 0.15; hi = m + 0.15; }
    var X = function(i) { return P + (r.length < 2 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (r.length - 1)); };
    var Y = function(a) { return P + (a - lo) / (hi - lo) * (H - 2 * P - (big ? 14 : 0)); };
    var cls = grTrendClass(grDelta(list));
    var pts = r.map(function(x, i) { return X(i).toFixed(1) + ',' + Y(x.a).toFixed(1); });
    var svg = '<svg class="gr2-chart ' + cls + (big ? ' big' : '') + '" viewBox="0 0 ' + W + ' ' + H + '" width="' + (big ? '100%' : W) + '" height="' + H + '" preserveAspectRatio="none" aria-hidden="true">';
    if (pts.length) {
      svg += '<polygon class="gr2-fill" points="' + X(0).toFixed(1) + ',' + (H - (big ? 14 : 0)) + ' ' + pts.join(' ') + ' ' + X(r.length - 1).toFixed(1) + ',' + (H - (big ? 14 : 0)) + '"/>';
      svg += '<polyline class="gr2-line"' + (big ? ' pathLength="1"' : '') + ' points="' + pts.join(' ') + '"/>';
    }
    if (big && limit != null) svg += '<line class="gr2-limit" x1="' + P + '" x2="' + (W - P) + '" y1="' + Y(limit).toFixed(1) + '" y2="' + Y(limit).toFixed(1) + '"/>';
    r.forEach(function(x, i) { if (big || i === r.length - 1) svg += '<circle class="gr2-dot' + (i === r.length - 1 ? ' last' : '') + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(x.a).toFixed(1) + '" r="' + (big ? (i === r.length - 1 ? 5 : 3.5) : 3.2) + '"/>'; });
    svg += '</svg>';
    var wrap = ttEl('span', 'gr2-chart-w' + (big ? ' big' : '')); wrap.innerHTML = svg;
    if (big) {
      if (limit != null) { var lb = ttEl('span', 'gr2-limit-l no-i18n', grT('limit {m} · {a}', { m: Math.round(limit - 0.5), a: grNum(limit) })); lb.style.top = (Y(limit) / H * 100) + '%'; wrap.appendChild(lb); }
      if (r.length) { var ax = ttEl('span', 'gr2-axis no-i18n'); [r[0], r[Math.floor((r.length - 1) / 2)], r[r.length - 1]].forEach(function(x) { ax.appendChild(ttEl('span', null, x.d ? x.d.getDate() + '.' + (x.d.getMonth() + 1) + '.' : '')); }); wrap.appendChild(ax); }
    }
    return wrap;
  }
  function grShort(name, list) { var s = (list[0] && list[0].short) || ''; if (s) return s; var e = { subject: name }; try { return ttShortLabel(e); } catch (er) { return name.slice(0, 3).toUpperCase(); } }
  function grTeacher(name) {
    var key = String(name || '').trim().toLowerCase(), t = '';
    [timetable.cells, timetable.cellsB].forEach(function(m) { Object.keys(m || {}).forEach(function(k) { var e = m[k]; if (!t && e && ttPlainText(e.subject).trim().toLowerCase() === key && e.teacher) t = e.teacher; }); });
    return t;
  }
  function grIsNew(g) { var d = parseEduDate(g.date); return !!d && Date.now() - d.getTime() < 86400000 * 1.5 && d.getTime() <= Date.now() + 86400000; }
  function grDefaultWeight(list) { var w = 1; list.forEach(function(g) { if (g.weight != null && g.weight > w && g.weight <= 4) w = g.weight; }); return Math.round(w) || 1; }
  /* "What do I need?": the mark you want on the report, the weight of the next grade, the answer, and every mark's result */
  function grCalc(list) {
    var avg = gradeAverage(list); if (avg == null) return null;
    var box = ttEl('div', 'gr2-card gr2-calc');
    var hd = ttEl('div', 'gr2-calc-h');
    hd.innerHTML = '<span class="gr2-calc-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h2M12 18h2"/></svg></span>';
    hd.appendChild(ttEl('b', null, 'What do I need?'));
    var tg = ttEl('div', 'gr2-seg'); tg.setAttribute('role', 'group'); tg.setAttribute('aria-label', 'Target mark');
    var round = Math.min(5, Math.max(1, Math.round(avg)));
    if (GR.target == null) GR.target = Math.max(1, round - (avg - round > 0.15 ? 0 : 0));
    [1, 2, 3, 4].forEach(function(t) { var b = ttEl('button', 'gr2-seg-b' + (GR.target === t ? ' on' : ''), String(t)); b.type = 'button'; b.setAttribute('aria-pressed', GR.target === t ? 'true' : 'false'); b.addEventListener('click', function() { GR.target = t; renderGrades(); }); tg.appendChild(b); });
    hd.appendChild(tg); box.appendChild(hd);
    if (GR.weight == null) GR.weight = grDefaultWeight(list);
    var wr = ttEl('div', 'gr2-wrow'); wr.appendChild(ttEl('span', null, 'Next grade weight'));
    [1, 2, 3].forEach(function(w) { var b = ttEl('button', 'gr2-wb no-i18n' + (GR.weight === w ? ' on' : ''), '×' + w); b.type = 'button'; b.setAttribute('aria-pressed', GR.weight === w ? 'true' : 'false'); b.addEventListener('click', function() { GR.weight = w; renderGrades(); }); wr.appendChild(b); });
    box.appendChild(wr);
    var limit = GR.target + 0.5 - 0.001, r = gradeNeeded(list, limit, GR.weight);
    var ans = ttEl('div', 'gr2-ans' + (r && r.kind === 'no' ? ' bad' : ''));
    var big = ttEl('span', 'gr2-ans-m g' + (r && r.kind === 'mark' ? r.mark : r && r.kind === 'any' ? 5 : 1), r && r.kind === 'mark' ? String(r.mark) : r && r.kind === 'any' ? '✓' : '✕');
    var tx = ttEl('span', 'gr2-ans-t');
    tx.innerHTML = !r ? '' : r.kind === 'mark' ? grT('For a {t} you need at least a {m} on the next grade', { t: '<b>' + GR.target + '</b>', m: '<b>' + r.mark + '</b>' })
      : r.kind === 'any' ? grT('Any mark keeps your {t}', { t: '<b>' + GR.target + '</b>' }) : grT('A {t} is out of reach with one mark', { t: '<b>' + GR.target + '</b>' });
    tx.classList.add('no-i18n');
    ans.appendChild(big); ans.appendChild(tx); box.appendChild(ans);
    var sum = 0, W = 0; list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; W += k; });
    var row = ttEl('div', 'gr2-marks no-i18n');
    [1, 2, 3, 4, 5].forEach(function(m) { var a = (sum + m * GR.weight) / (W + GR.weight), ok = a < GR.target + 0.5; var c = ttEl('span', 'gr2-mark ' + (ok ? 'ok' : 'no')); c.appendChild(ttEl('b', null, String(m))); c.appendChild(ttEl('span', null, grNum(a))); row.appendChild(c); });
    box.appendChild(row);
    return box;
  }
  /* on the overview: one worked answer, for the subject of the next test or else the one with the most to gain */
  function grNeedCard(by, names) {
    var pick = null, today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var key = function(n) { return n.trim().toLowerCase(); };
    var tests = loadTests().filter(function(t) { var d = parseEduDate(t.date); return d && d >= today0; }).sort(function(a, b) { return parseEduDate(a.date) - parseEduDate(b.date); });
    tests.forEach(function(t) { names.forEach(function(n) { if (!pick && key(n) === key(String(t.subject || '')) && gradeAverage(by[n]) != null) pick = { n: n, test: true }; }); });
    if (!pick) { var worst = 0; names.forEach(function(n) { var a = gradeAverage(by[n]); if (a != null && a > worst) { worst = a; pick = { n: n }; } }); }
    if (!pick) return null;
    var list = by[pick.n], w = grDefaultWeight(list), after = gradeAverage(list.concat([{ num: 1, type: '1', value: '1', weight: w }]));
    if (after == null) return null;
    var b = ttEl('button', 'gr2-card gr2-needcard'); b.type = 'button';
    var t = ttEl('span', 'gr2-mid'); t.appendChild(ttEl('b', null, 'What do I need?'));
    var s = ttEl('span', 'gr2-needt no-i18n'), esc = ttEl('i', null, pick.n).innerHTML;
    s.innerHTML = grT(pick.test ? 'A 1 in the next test brings {s} to {a}.' : 'A 1 next brings {s} to {a}.', { s: '<b>' + esc + '</b>', a: '<b>' + grNum(after) + '</b>' });
    t.appendChild(s); b.appendChild(t); b.appendChild(ttEl('span', 'gr2-try', 'Try other marks'));
    b.addEventListener('click', function() { GR.subj = pick.n; GR.target = Math.min(4, Math.max(1, Math.round(after))); GR.weight = null; renderGrades(); ttSheet.scrollTop = 0; });
    return b;
  }
  function grSubjectsIn(half) {
    var by = {};
    loadGrades().grades.forEach(function(g) { if (!grInHalf(g, half)) return; var k = g.subject || g.short || 'Other'; (by[k] = by[k] || []).push(g); });
    return by;
  }
  function renderGrades() {
    ttSheetBody.innerHTML = '';
    if (GR.half == null) GR.half = grHalfOf(new Date());
    var by = grSubjectsIn(GR.half), names = Object.keys(by).sort(function(a, b) { return a.localeCompare(b); });
    if (GR.subj && !by[GR.subj]) GR.subj = null;
    if (GR.subj) return renderGradeSubject(GR.subj, by[GR.subj]);
    var head = ttEl('div', 'gr2-top');
    head.appendChild(ttEl('h2', 'sheet-h', 'Grades'));
    var hs = ttEl('div', 'gr2-seg gr2-half'); hs.setAttribute('role', 'group'); hs.setAttribute('aria-label', 'Half-year');
    [1, 2].forEach(function(h) { var b = ttEl('button', 'gr2-seg-b' + (GR.half === h ? ' on' : ''), h === 1 ? '1st half' : '2nd half'); b.type = 'button'; b.setAttribute('aria-pressed', GR.half === h ? 'true' : 'false'); b.addEventListener('click', function() { GR.half = h; renderGrades(); }); hs.appendChild(b); });
    head.appendChild(hs); ttSheetBody.appendChild(head);
    var all = []; names.forEach(function(n) { all = all.concat(by[n]); });
    var avg = gradeAverage(all);
    var sumC = ttEl('div', 'gr2-card gr2-sum');
    var l = ttEl('div'); l.appendChild(ttEl('span', 'gr2-k', 'Overall average')); l.appendChild(ttEl('b', 'gr2-big no-i18n', grNum(avg))); sumC.appendChild(l);
    var rgt = ttEl('div', 'gr2-sum-r');
    var month = new Date(Date.now() - 30 * 86400000), older = all.filter(function(g) { var d = parseEduDate(g.date); return d && d < month; }), aOld = gradeAverage(older);
    if (avg != null && aOld != null) { var dm = aOld - avg, chip = grDeltaChip(dm); chip.appendChild(ttEl('span', null, ' ' + grT('a month'))); rgt.appendChild(chip); }
    rgt.appendChild(ttEl('span', 'gr2-sub', all.length + (all.length === 1 ? ' grade · ' : ' grades · ') + names.length + (names.length === 1 ? ' subject' : ' subjects')));
    sumC.appendChild(rgt); ttSheetBody.appendChild(sumC);
    if (!names.length) ttSheetBody.appendChild(ttEl('p', 'sheet-p', loadEduConn() ? 'Your grades appear here after the next EduPage sync.' : 'Connect EduPage to see your grades.'));
    names.forEach(function(n) {
      var list = by[n], sorted = grSorted(list), last = sorted[sorted.length - 1], a = gradeAverage(list), isNew = list.some(grIsNew);
      var row = ttEl('button', 'gr2-card gr2-row' + (isNew ? ' new' : '')); row.type = 'button';
      row.style.setProperty('--sc', subjectColor(n) || '#ebe4ff');
      row.appendChild(ttEl('span', 'gr2-badge no-i18n', grShort(n, list)));
      var mid = ttEl('span', 'gr2-mid'); mid.appendChild(ttEl('b', 'gr2-name no-i18n', n));
      var meta = ttEl('span', 'gr2-meta');
      if (isNew) { meta.appendChild(ttEl('span', 'gr2-new', 'NEW')); meta.appendChild(ttEl('span', 'no-i18n', ' ' + (last.value || last.num || '') + (last.title ? ' · ' + last.title.slice(0, 30) : ''))); }
      else meta.appendChild(ttEl('span', 'ty-num no-i18n', sorted.slice(-7).map(function(g) { return g.value || g.num || ''; }).filter(String).join('  ')));
      mid.appendChild(meta); row.appendChild(mid);
      row.appendChild(grChart(list, false));
      var rr = ttEl('span', 'gr2-right'); rr.appendChild(ttEl('b', 'gr2-avg no-i18n', a != null ? grNum(a) : avgLabel(list))); if (a != null) rr.appendChild(grDeltaChip(grDelta(list))); row.appendChild(rr);
      row.addEventListener('click', function() { GR.subj = n; GR.target = null; GR.weight = null; renderGrades(); ttSheetBody.scrollTop = 0; });
      ttSheetBody.appendChild(row);
    });
    var need = grNeedCard(by, names); if (need) ttSheetBody.appendChild(need);
    /* the next tests (up to three), each with the mark needed to keep the subject's current grade */
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    loadTests().map(function(t) { return { t: t, d: parseEduDate(t.date) }; }).filter(function(x) { return x.d && x.d >= today0; }).sort(function(a, b) { return a.d - b.d; }).slice(0, 3).forEach(function(nt) {
      var tr = ttEl('button', 'gr2-card gr2-test'); tr.type = 'button';
      tr.innerHTML = '<span class="gr2-test-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg></span>';
      var tt = ttEl('span', 'gr2-mid'); tt.appendChild(ttEl('b', 'no-i18n', (nt.t.kind || 'Test') + ' ' + (nt.t.subject || '') + ' · ' + nsDow(nt.d) + ' ' + nt.d.getDate() + '.' + (nt.d.getMonth() + 1) + '.'));
      if (nt.t.title) tt.appendChild(ttEl('span', 'gr2-meta no-i18n', nt.t.title.slice(0, 60))); tr.appendChild(tt);
      var key = String(nt.t.subject || '').trim().toLowerCase(), sl = null;
      names.forEach(function(n) { if (n.trim().toLowerCase() === key || grShort(n, by[n]).toLowerCase() === key) sl = n; });
      var sa = sl ? gradeAverage(by[sl]) : null;
      if (sa != null) { var keep = Math.min(5, Math.max(1, Math.round(sa))), need = gradeNeeded(by[sl], keep + 0.499, grDefaultWeight(by[sl])); if (need && need.kind === 'mark') tr.appendChild(ttEl('span', 'gr2-need', 'you need ' + need.mark)); }
      tr.addEventListener('click', function() { if (sl) { GR.subj = sl; GR.target = null; GR.weight = null; renderGrades(); } });
      ttSheetBody.appendChild(tr);
    });
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
  }
  function renderGradeSubject(n, list) {
    var head = ttEl('div', 'gr2-dhead');
    var back = ttEl('button', 'gr2-back'); back.type = 'button'; back.setAttribute('aria-label', 'All subjects'); back.title = 'All subjects';
    back.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    back.addEventListener('click', function() { GR.subj = null; renderGrades(); });
    head.appendChild(back);
    var ht = ttEl('div'); ht.appendChild(ttEl('h2', 'sheet-h no-i18n', n)); var te = grTeacher(n); if (te) ht.appendChild(ttEl('span', 'gr2-sub no-i18n', te));
    head.appendChild(ht); ttSheetBody.appendChild(head);
    var a = gradeAverage(list), card = ttEl('div', 'gr2-card gr2-dcard');
    card.style.setProperty('--sc', subjectColor(n) || '#ebe4ff');
    var top = ttEl('div', 'gr2-dtop'), l = ttEl('div'); l.appendChild(ttEl('span', 'gr2-k', 'Average')); l.appendChild(ttEl('b', 'gr2-big no-i18n', a != null ? grNum(a) : avgLabel(list))); top.appendChild(l);
    var r = ttEl('div', 'gr2-sum-r'); if (a != null) r.appendChild(grDeltaChip(grDelta(list))); r.appendChild(ttEl('span', 'gr2-sub', list.length + (list.length === 1 ? ' grade' : ' grades'))); top.appendChild(r);
    card.appendChild(top);
    if (a != null) card.appendChild(grChart(list, true, Math.min(5, Math.max(1, Math.round(a)) ) + 0.5));
    ttSheetBody.appendChild(card);
    var calc = grCalc(list); if (calc) ttSheetBody.appendChild(calc);
    var gl = ttEl('div', 'gr2-card gr2-list');
    grSorted(list).reverse().forEach(function(g) {
      var row = ttEl('div', 'gr2-g');
      row.appendChild(ttEl('span', 'gr-val no-i18n' + (g.num != null && g.type === '1' ? ' g' + Math.round(g.num) : ''), g.value || '–'));
      var mid = ttEl('span', 'gr2-mid'); mid.appendChild(ttEl('b', 'no-i18n', g.title || '')); if (!g.title) mid.firstChild.textContent = grT('Grade');
      var d = parseEduDate(g.date), bits = [];
      if (d) bits.push(d.getDate() + '.' + (d.getMonth() + 1) + '.');
      if (g.percent != null) bits.push(g.percent + ' %');
      if (g.classAvg != null) bits.push(grT('class') + ' ' + grNum(g.classAvg));
      mid.appendChild(ttEl('span', 'gr2-meta no-i18n', bits.join(' · ')));
      if (g.comment) mid.appendChild(ttEl('span', 'gr2-meta gr2-note no-i18n', String(g.comment).slice(0, 140)));
      row.appendChild(mid);
      if (g.weight != null && g.weight !== 1) row.appendChild(ttEl('span', 'gr2-w no-i18n', '×' + (Math.round(g.weight * 100) / 100)));
      if (grIsNew(g)) row.appendChild(ttEl('span', 'gr2-new', 'NEW'));
      gl.appendChild(row);
    });
    ttSheetBody.appendChild(gl);
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
  }
  function openGradesSheet() {
    GR.subj = null; GR.target = null; GR.weight = null;
    renderGrades();
    openSheet(ttSheet);
  }


