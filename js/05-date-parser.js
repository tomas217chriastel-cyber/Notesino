/* Slovak date / time / lesson-period extraction for EduPage messages.
   extract(text, opts) -> [{ start (ms), title, key, when }]
   opts: { now: Date, postedAt: Date, periods: [{num,start,end}] } */
(function (root) {
  'use strict';
  var MONTHS = { ja: 0, fe: 1, mar: 2, ap: 3, maj: 4, jun: 5, jul: 6, au: 7, se: 8, ok: 9, no: 10, de: 11 };
  var MONTH_RE = '(janu\\w*|febru\\w*|marec|marc\\w*|apri\\w*|maj\\w*|jun\\w*|jul\\w*|augus\\w*|septem\\w*|oktob\\w*|novem\\w*|decem\\w*)';
  var WEEKDAY_RE = '(pondel(?:ok|ka|ku|kom)|utor(?:ok|ka|ku|kom)|stred(?:a|u|y|ou)|stvrt(?:ok|ka|ku|kom)|piat(?:ok|ka|ku|kom)|sobot(?:a|u|y|ou)|nedel(?:a|u|e|ou))';
  var WEEKDAY_IDX = { pondel: 1, utor: 2, stred: 3, stvrt: 4, piat: 5, sobot: 6, nedel: 0 };
  var ORD = { prv: 1, druh: 2, tret: 3, stvrt: 4, piat: 5, siest: 6, siedm: 7, osm: 8, deviat: 9, desiat: 10 };

  function strip(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
  function validDate(y, m, d) { var x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? x : null; }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  /* Same-length normalisation so match indexes line up with the original text. */
  function norm(s) { return s.replace(/[ÁáÄä]/g, function (c) { return c === c.toUpperCase() ? 'A' : 'a'; }).split('').map(function (ch) {
    var n = ch.normalize('NFD').replace(/[̀-ͯ]/g, ''); return n.length ? n.charAt(0) : ch; }).join('').toLowerCase(); }

  function resolveYear(day, month, yearStr, base) {
    var y;
    if (yearStr) { y = parseInt(yearStr, 10); if (y < 100) y += 2000; return validDate(y, month, day); }
    y = base.getFullYear();
    var d = validDate(y, month, day);
    if (d && d < addDays(dayStart(base), -45)) d = validDate(y + 1, month, day);
    return d;
  }

  function findDates(sentence, base) {
    var low = norm(sentence), found = [], m, re, work = sentence.split('');
    function blank(i, len) { for (var k = i; k < i + len; k++) work[k] = '\u0001'; }

    // ranges "15.-16. 12." / "15. - 16.12."
    re = /\b(\d{1,2})\s*\.\s*[-–]\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.(?:\s*(\d{4}))?/g;
    while ((m = re.exec(sentence))) {
      var a = resolveYear(+m[1], +m[3] - 1, m[4], base), b = resolveYear(+m[2], +m[3] - 1, m[4], base);
      if (a) found.push(a); if (b) found.push(b);
      blank(m.index, m[0].length);
    }
    // numeric "15. 12." "15.12.2026" "5.3."
    var cur = work.join('');
    re = /\b(\d{1,2})\s*\.\s*(\d{1,2})\s*\.(?:\s*(\d{4}|\d{2})\b(?!\s*:))?/g;
    while ((m = re.exec(cur))) {
      var mo = +m[2], dd = +m[1];
      if (mo < 1 || mo > 12 || dd < 1 || dd > 31) continue;
      var d1 = resolveYear(dd, mo - 1, m[3], base); if (d1) found.push(d1);
      blank(m.index, m[0].length);
    }
    // "15. decembra", "3 marca", "1.–3. marca"
    cur = norm(work.join(''));
    re = new RegExp('\\b(\\d{1,2})\\s*\\.?\\s*(?:[-–]\\s*(\\d{1,2})\\s*\\.?\\s*)?' + MONTH_RE + '(?:\\s+(\\d{4}))?', 'g');
    while ((m = re.exec(cur))) {
      var key = null;
      Object.keys(MONTHS).forEach(function (k) { if (key === null && m[3].indexOf(k) === 0) key = k; });
      if (key === null) continue;
      var d2 = resolveYear(+m[1], MONTHS[key], m[4], base); if (d2) found.push(d2);
      if (m[2]) { var d3 = resolveYear(+m[2], MONTHS[key], m[4], base); if (d3) found.push(d3); }
      blank(m.index, m[0].length);
    }
    // relative words
    cur = norm(work.join(''));
    var today = dayStart(base);
    if (/\bpozajtraj?sku\b|\bpozajtra\b/.test(cur)) { found.push(addDays(today, 2)); cur = cur.replace(/\bpozajtra\b/g, ' '); }
    if (/\bzajtra\b/.test(cur)) found.push(addDays(today, 1));
    if (/\bdnes\b/.test(cur)) found.push(today);
    re = new RegExp('(?:(buduc\\w*|dalsi\\w*|nasledujuc\\w*)\\s+)?\\b' + WEEKDAY_RE + '\\b', 'g');
    while ((m = re.exec(cur))) {
      var stem = null;
      Object.keys(WEEKDAY_IDX).forEach(function (k) { if (stem === null && m[2].indexOf(k) === 0) stem = k; });
      if (stem === null) continue;
      var diff = (WEEKDAY_IDX[stem] - today.getDay() + 7) % 7;
      found.push(addDays(today, diff));
    }
    return { dates: found, rest: work.join('') };
  }

  function findTime(rest) {
    var m;
    if ((m = /\b(\d{1,2})\s*:\s*(\d{2})\b/.exec(rest))) { var h = +m[1], mi = +m[2]; if (h < 24 && mi < 60) return { h: h, m: mi }; }
    if ((m = /\b(\d{1,2})\s*[.]\s*(\d{2})\s*(?:hod\w*|h)\b/i.exec(rest))) { if (+m[1] < 24 && +m[2] < 60) return { h: +m[1], m: +m[2] }; }
    if ((m = /\b(?:o|od|na|okolo|presne|pred)\s+(\d{1,2})\s*[.]\s*(\d{2})\b/i.exec(rest))) { if (+m[1] < 24 && +m[2] < 60) return { h: +m[1], m: +m[2] }; }
    if ((m = /\b(?:o|od|na|okolo|presne|pred)\s+(\d{1,2})\s*(?:hod\w*|h)\b/i.exec(rest))) { if (+m[1] < 24) return { h: +m[1], m: 0 }; }
    return null;
  }

  function findPeriod(rest) {
    var low = norm(rest), m;
    if ((m = /(\d{1,2})\s*\.\s*(?:[-–]\s*(\d{1,2})\s*\.\s*)?(?:vyucovac\w+\s+)?hodin\w*/.exec(low))) return { num: m[1], to: m[2] || null };
    if ((m = /\b(prv|druh|tret|stvrt|piat|siest|siedm|osm|deviat|desiat)\w{1,4}\s+hodin\w*/.exec(low))) return { num: String(ORD[m[1]]), to: null };
    return null;
  }

  function splitSentences(text) {
    return String(text).replace(/\r/g, '').split(/\n+|(?<=[.!?])\s+(?=[A-ZÁČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ])/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function extract(text, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var base = opts.postedAt && !isNaN(+opts.postedAt) ? opts.postedAt : now;
    var periods = opts.periods || [];
    var today = dayStart(now);
    var out = [], seen = {}, lastDates = null, lastDated = [];
    splitSentences(text).forEach(function (sentence) {
      var fd = findDates(sentence, base);
      var dates = fd.dates;
      var time = findTime(fd.rest);
      var period = findPeriod(fd.rest);
      var carried = false;
      if (!dates.length) {
        if (!(time || period) || !lastDates) return;
        dates = lastDates; carried = true;
      } else { lastDates = dates; lastDated = []; }
      dates.forEach(function (day) {
        if (day < today) return;
        var start, when;
        var pDef = period && periods.filter(function (p) { return String(p.num) === period.num; })[0];
        if (pDef && /^\d{1,2}:\d{2}/.test(pDef.start)) {
          var pm = pDef.start.split(':');
          start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), +pm[0], +pm[1] - 20);
          when = period.num + '. hodina (' + pDef.start + ')';
        } else if (time) {
          start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.m - 30);
          when = pad(time.h) + ':' + pad(time.m);
        } else {
          start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 7, 0);
          when = period ? period.num + '. hodina' : '';
        }
        var title = sentence.replace(/\s+/g, ' ');
        if (title.length > 110) title = title.slice(0, 107) + '…';
        var key = hash(sentence + '|' + day.getTime());
        if (carried) {
          /* "Exkurzia je 17. decembra. Zraz o 7:30." -> one reminder, with the time. */
          var prev = out.filter(function (o) { return o.day === day.getTime() && !o.when && !o.carried; })[0];
          if (prev) {
            prev.start = start.getTime(); prev.when = when; prev.carried = true;
            prev.title = (prev.title.replace(/[.!?…]+$/, '') + '. ' + title).slice(0, 140);
            prev.key = hash(prev.title + '|' + day.getTime());
            return;
          }
        }
        if (seen[key]) return; seen[key] = true;
        var ev = { start: start.getTime(), title: title, key: key, when: when, day: day.getTime() };
        out.push(ev);
      });
    });
    return out;
  }

  root.NotesinoSk = { extract: extract };
})(typeof window !== 'undefined' ? window : globalThis);
