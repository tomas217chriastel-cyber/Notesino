/* ---------- Reminders ----------
   Type a reminder the way you'd say it ("gym at 7pm Monday, gym Thursday"),
   it gets parsed into dated events, and each one can be sent to Google
   Calendar via a prefilled "create event" link. Notion Calendar shows the
   connected Google calendar and sends its notifications. Reminders are kept
   per-device in localStorage, separate from the board/workspace state. */
(function() {
  var STORAGE_KEY = 'notesino-reminders-v1';
  var DEFAULT_DURATION = 60;
  var DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_WORDS = [
    ['sunday', 'sundays', 'sun'],
    ['monday', 'mondays', 'mon'],
    ['tuesday', 'tuesdays', 'tues', 'tue'],
    ['wednesday', 'wednesdays', 'wed'],
    ['thursday', 'thursdays', 'thurs', 'thur', 'thu'],
    ['friday', 'fridays', 'fri'],
    ['saturday', 'saturdays', 'sat']
  ];
  var MONTH_WORDS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function monthIndex(word) { return MONTH_WORDS.indexOf(word.slice(0, 3).toLowerCase()); }

  function to24(h, m, ampm) {
    h = parseInt(h, 10); m = m ? parseInt(m, 10) : 0;
    if (ampm) {
      var pm = /^p/i.test(ampm);
      if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
    }
    if (h > 23 || m > 59) return null;
    return { h: h, m: m };
  }

  /* Parse one segment of text. Works on a lowercase copy and blanks out
     every span it understands; whatever is left over becomes the title. */
  function parseSegment(original, now, inherited) {
    var text = ' ' + original + ' ';
    var low = text.toLowerCase();
    var r = { days: [], recur: null, date: null, time: null, end: null, duration: null, timeHint: null };

    function take(re, fn) {
      low = low.replace(re, function() {
        var args = Array.prototype.slice.call(arguments);
        var match = args[0];
        var res = fn.apply(null, args);
        if (res === false) return match;
        return new Array(match.length + 1).join(' ');
      });
    }

    // Recurrence keywords
    take(/\b(every\s*day|everyday|daily|each\s+day)\b/g, function() { r.recur = 'DAILY'; });
    take(/\b(?:every|each)\s+(?:week\s*day|work\s*day)s?\b|\bweekdays\b/g, function() { r.recur = 'WEEKLY'; r.days = r.days.concat([1, 2, 3, 4, 5]); });
    take(/\b(?:every|each)\s+weekend\b|\bweekends\b/g, function() { r.recur = 'WEEKLY'; r.days = r.days.concat([6, 0]); });
    take(/\b(?:every|each)\s+week\b|\bweekly\b/g, function() { r.recur = r.recur || 'WEEKLY'; });
    take(/\b(?:every|each)\b/g, function() { r.recur = r.recur || 'WEEKLY'; });

    // Relative: "in 2 hours", "in 30 min", "in 3 days"
    take(/\bin\s+(\d+|an?|half an)\s*(hours?|hrs?|h|minutes?|mins?|m|days?|weeks?)\b/g, function(m, n, unit) {
      var amount = /^\d/.test(n) ? parseInt(n, 10) : (n === 'half an' ? 0.5 : 1);
      var d = new Date(now.getTime());
      if (/^h/.test(unit)) d = new Date(now.getTime() + amount * 3600000);
      else if (/^m/.test(unit)) d = new Date(now.getTime() + amount * 60000);
      else if (/^d/.test(unit)) { d.setDate(d.getDate() + amount); r.date = d; return; }
      else { d.setDate(d.getDate() + 7 * amount); r.date = d; return; }
      r.date = d; r.time = { h: d.getHours(), m: d.getMinutes() };
    });

    // Durations: "for 2 hours", "for 90 min"
    take(/\bfor\s+(\d+(?:[.,]\d+)?|an?|half an)\s*(hours?|hrs?|h|minutes?|mins?)\b/g, function(m, n, unit) {
      var amount = /^\d/.test(n) ? parseFloat(n.replace(',', '.')) : (n === 'half an' ? 0.5 : 1);
      r.duration = Math.round(/^h/.test(unit) ? amount * 60 : amount);
    });

    // Time ranges: "7-8pm", "18:00-19:30", "from 7pm to 9pm"
    take(/\b(?:from\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?=\W)/g,
      function(m, h1, m1, ap1, h2, m2, ap2) {
        if (!ap1 && !ap2 && !m1 && !m2) return false; // "5-6" is too ambiguous
        var a = to24(h1, m1, ap1 || ap2), b = to24(h2, m2, ap2 || ap1);
        if (!a || !b) return false;
        // "11-1pm": first half is am if applying pm would put it after the end
        if (!ap1 && ap2 && (a.h * 60 + a.m) > (b.h * 60 + b.m)) a = to24(h1, m1, ap2 === 'pm' ? 'am' : 'pm') || a;
        r.time = a; r.end = b;
      });

    // Times with am/pm: "7pm", "7 p.m.", "7:30am"
    take(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\W)/g, function(m, h, mm, ap) {
      var t = to24(h, mm, ap); if (!t) return false; r.time = t;
    });
    // 24h times: "19:00", "at 7.30"
    take(/\b(?:at\s+)?(\d{1,2}):(\d{2})\b/g, function(m, h, mm) {
      var t = to24(h, mm); if (!t) return false; r.time = t;
    });
    take(/\bat\s+(\d{1,2})\.(\d{2})\b(?!\.)/g, function(m, h, mm) {
      var t = to24(h, mm); if (!t) return false; r.time = t;
    });
    // Words
    take(/\b(?:at\s+)?noon\b/g, function() { r.time = { h: 12, m: 0 }; });
    take(/\b(?:at\s+)?midnight\b/g, function() { r.time = { h: 0, m: 0 }; });
    take(/\btonight\b/g, function() { r.date = new Date(now.getTime()); r.timeHint = now.getHours() >= 20 ? { h: Math.min(23, now.getHours() + 1), m: 0 } : { h: 20, m: 0 }; });
    take(/\b(?:in\s+the\s+|this\s+)?(morning|afternoon|evening|night)\b/g, function(m, w) {
      r.timeHint = { morning: { h: 9, m: 0 }, afternoon: { h: 15, m: 0 }, evening: { h: 19, m: 0 }, night: { h: 21, m: 0 } }[w];
    });

    // Explicit dates: 2026-12-05, 5.12.2026, 5.12., 5/12, "dec 5", "5th of december"
    take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, function(m, y, mo, d) { r.date = new Date(+y, +mo - 1, +d); });
    take(/\b(?:on\s+)?(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4})|\.)?(?=\W)/g, function(m, d, mo, y) {
      d = +d; mo = +mo;
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
      if (!y && !/[./]$/.test(m) && m.indexOf('/') === -1) return false; // bare "7.30" is a time, not a date
      r.date = new Date(y ? (y.length === 2 ? 2000 + +y : +y) : now.getFullYear(), mo - 1, d);
      if (!y && r.date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) r.date.setFullYear(r.date.getFullYear() + 1);
    });
    take(new RegExp('\\b(?:on\\s+)?' + MONTH_RE + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b', 'g'), function(m, mon, d, y) {
      setMonthDate(mon, d, y);
    });
    take(new RegExp('\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE + '\\.?(?:,?\\s+(\\d{4}))?\\b', 'g'), function(m, d, mon, y) {
      setMonthDate(mon, d, y);
    });
    function setMonthDate(mon, d, y) {
      var dt = new Date(y ? +y : now.getFullYear(), monthIndex(mon), +d);
      if (!y && dt < new Date(now.getFullYear(), now.getMonth(), now.getDate())) dt.setFullYear(dt.getFullYear() + 1);
      r.date = dt;
    }

    take(/\b(?:the\s+)?day\s+after\s+tomorrow\b/g, function() { var d = new Date(now.getTime()); d.setDate(d.getDate() + 2); r.date = d; });
    take(/\btomorrow\b|\btmrw?\b/g, function() { var d = new Date(now.getTime()); d.setDate(d.getDate() + 1); r.date = d; });
    take(/\btoday\b/g, function() { r.date = new Date(now.getTime()); });

    // Weekday names ("monday", "mondays", "mon", "next friday", "this sat")
    DAY_WORDS.forEach(function(words, idx) {
      take(new RegExp('\\b(?:(next|this|on)\\s+)?(' + words.join('|') + ')\\b', 'g'), function(m, prefix, w) {
        if (/s$/.test(w) && w !== 'tues' && w !== 'thurs' && w.length > 4) r.recur = r.recur || 'WEEKLY';
        if (r.days.indexOf(idx) === -1) r.days.push(idx);
        if (prefix === 'next') r.nextWeek = true;
      });
    });

    // Last resort bare hour: "at 7" (1-7 reads as pm, the usual meaning)
    if (!r.time) {
      take(/\bat\s+(\d{1,2})\b(?![.:\/]\d)/g, function(m, h) {
        h = +h; if (h > 23) return false;
        r.time = { h: (h >= 1 && h <= 7) ? h + 12 : h, m: 0 };
      });
    }

    if (!r.time && r.timeHint) r.time = r.timeHint;
    var hasSchedule = !!(r.time || r.date || r.days.length || r.recur);
    if (!r.time && inherited && (r.days.length || r.date)) { r.time = inherited; r.inheritedTime = true; }

    // Title = leftovers, minus filler words
    var title = '';
    for (var i = 0; i < low.length; i++) title += low[i] === ' ' && text[i] !== ' ' ? ' ' : text[i];
    title = title
      .replace(/\b(remind me (?:to|about|of)|remind me|reminders?(?: to)?|don'?t forget(?: to)?|i (?:have|need) to|i don'?t know)\b/gi, ' ')
      .replace(/[,;:]+/g, ' ');
    var words = title.split(/\s+/).filter(function(w) { return /[\w\u00C0-\u024F]/.test(w); });
    var STOP = /^(at|on|and|then|also|from|by|the|this|next|to|in|for|of)$/i;
    while (words.length && STOP.test(words[0])) words.shift();
    while (words.length && STOP.test(words[words.length - 1])) words.pop();
    title = words.join(' ').replace(/[.\-–]+$/, '').trim();
    if (title) title = title.charAt(0).toUpperCase() + title.slice(1);

    return { r: r, title: title, hasSchedule: hasSchedule };
  }

  function nextWeekday(now, dayIdx, time, forceNextWeek) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = (dayIdx - d.getDay() + 7) % 7;
    if (forceNextWeek && diff === 0) diff = 7;
    d.setDate(d.getDate() + diff);
    if (time) d.setHours(time.h, time.m, 0, 0);
    if (diff === 0) {
      var cutoff = time ? d.getTime() : d.getTime() + 86400000 - 1;
      if (cutoff <= now.getTime()) d.setDate(d.getDate() + 7);
    }
    return d;
  }

  /* Turn a parsed segment into one or more reminder objects. */
  function buildReminders(seg, now) {
    var r = seg.r, title = seg.title || 'Reminder';
    var allDay = !r.time;
    var duration = r.duration || DEFAULT_DURATION;
    if (r.time && r.end) {
      duration = (r.end.h * 60 + r.end.m) - (r.time.h * 60 + r.time.m);
      if (duration <= 0) duration += 24 * 60;
    }
    function make(start, rrule) {
      if (!allDay) start.setHours(r.time.h, r.time.m, 0, 0); else start.setHours(0, 0, 0, 0);
      return { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), title: title, start: start.getTime(),
        allDay: allDay, duration: duration, rrule: rrule || null, sent: false, created: Date.now() };
    }

    if (r.recur === 'DAILY') {
      var s = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (r.date) s = new Date(r.date.getFullYear(), r.date.getMonth(), r.date.getDate());
      if (!allDay) { s.setHours(r.time.h, r.time.m, 0, 0); if (s.getTime() <= now.getTime() && !r.date) s.setDate(s.getDate() + 1); }
      return [make(s, 'FREQ=DAILY')];
    }
    if (r.recur === 'WEEKLY') {
      var days = r.days.length ? r.days.slice() : [(r.date || now).getDay()];
      // first occurrence = soonest of the listed weekdays
      var first = null;
      days.forEach(function(di) {
        var c = nextWeekday(r.date || now, di, r.time, false);
        if (!first || c < first) first = c;
      });
      var order = [1, 2, 3, 4, 5, 6, 0];
      days.sort(function(a, b) { return order.indexOf(a) - order.indexOf(b); });
      return [make(first, 'FREQ=WEEKLY;BYDAY=' + days.map(function(d) { return DAY_CODES[d]; }).join(','))];
    }
    if (r.days.length) {
      return r.days.map(function(di) { return make(nextWeekday(now, di, r.time, r.nextWeek), null); });
    }
    if (r.date) return [make(new Date(r.date.getFullYear(), r.date.getMonth(), r.date.getDate()), null)];
    // Only a time: today if it's still ahead, otherwise tomorrow
    var t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), r.time.h, r.time.m);
    if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
    return [make(t, null)];
  }

  /* Public entry point: free text -> { reminders: [...], skipped: [...] } */
  function parse(input, now) {
    now = now || new Date();
    var segments = String(input || '')
      .split(/\n|;|,(?!\s*\d{4})|\bthen\b|\s+\+\s+/i)
      .map(function(s) { return s.trim(); })
      .filter(Boolean);
    var out = { reminders: [], skipped: [] };
    var lastTime = null, lastTitle = null;
    segments.forEach(function(s) {
      var seg = parseSegment(s, now, lastTime);
      if (!seg.hasSchedule) {
        // A bare word with no date ("gym") right before "Thursday" etc. is
        // probably a title for the next piece; remember it instead of failing.
        if (seg.title && seg.title.split(' ').length <= 4 && !/^i\b/i.test(seg.title)) lastTitle = seg.title;
        else if (seg.title) out.skipped.push(s);
        return;
      }
      if (!seg.title && lastTitle) seg.title = lastTitle;
      if (seg.r.time && !seg.r.inheritedTime) lastTime = seg.r.time;
      if (seg.title) lastTitle = seg.title;
      out.reminders = out.reminders.concat(buildReminders(seg, now));
    });
    return out;
  }

  /* ---------- Formatting / calendar links ---------- */
  function fmtStamp(d, allDay) {
    var s = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    return allDay ? s : s + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
  }
  function endOf(rem) {
    var s = new Date(rem.start);
    if (rem.allDay) { var e = new Date(s.getTime()); e.setDate(e.getDate() + 1); return e; }
    return new Date(rem.start + (rem.duration || 0) * 60000);
  }
  /* A repeating reminder never becomes a repeating calendar event (a daily
     series would fill the whole calendar): only its next occurrence is
     exported, as a short 15-minute marker. */
  var REPEAT_MARKER_MIN = 15;
  function calEnd(rem) {
    if (rem.rrule && !rem.allDay) return new Date(rem.start + REPEAT_MARKER_MIN * 60000);
    return endOf(rem);
  }
  function localTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  }
  function recurText(rem) {
    if (!rem.rrule) return '';
    if (rem.rrule === 'FREQ=DAILY') return 'every day';
    var m = /BYDAY=([A-Z,]+)/.exec(rem.rrule);
    if (!m) return 'every week';
    var codes = m[1].split(',');
    if (codes.join(',') === 'MO,TU,WE,TH,FR') return 'every weekday';
    return 'every ' + codes.map(function(c) { return DAY_SHORT[DAY_CODES.indexOf(c)]; }).join(', ');
  }
  function whenText(rem) {
    var d = new Date(rem.start);
    var s = DAY_SHORT[d.getDay()] + ' ' + d.getDate() + ' ' + MONTH_SHORT[d.getMonth()];
    if (d.getFullYear() !== new Date().getFullYear()) s += ' ' + d.getFullYear();
    if (!rem.allDay) {
      var e = endOf(rem);
      /* 1.91: a reminder without a length shows only its time (it used to read "18:00–NaN:NaN") */
      s += ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + (isNaN(e.getTime()) || e.getTime() <= d.getTime() ? '' : '–' + pad(e.getHours()) + ':' + pad(e.getMinutes()));
    } else s += ' · all day';
    var rt = recurText(rem);
    return rt ? 'Next ' + s + ' · repeats ' + rt : s;
  }
  function googleUrl(rem) {
    var params = [
      'action=TEMPLATE',
      'text=' + encodeURIComponent(rem.title),
      'dates=' + fmtStamp(new Date(rem.start), rem.allDay) + '/' + fmtStamp(calEnd(rem), rem.allDay),
      'details=' + encodeURIComponent('Added from Notesino')
    ];
    var tz = localTz();
    if (tz && !rem.allDay) params.push('ctz=' + encodeURIComponent(tz));
    return 'https://calendar.google.com/calendar/render?' + params.join('&');
  }
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function buildIcs(list) {
    var now = new Date();
    var stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + '00Z';
    var tz = localTz();
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Notesino//Reminders//EN', 'CALSCALE:GREGORIAN'];
    if (tz) lines.push('X-WR-TIMEZONE:' + tz);
    list.forEach(function(rem) {
      var s = new Date(rem.start), e = calEnd(rem);
      lines.push('BEGIN:VEVENT', 'UID:' + rem.id + '@notesino', 'DTSTAMP:' + stamp, 'SUMMARY:' + icsEscape(rem.title));
      if (rem.allDay) lines.push('DTSTART;VALUE=DATE:' + fmtStamp(s, true), 'DTEND;VALUE=DATE:' + fmtStamp(e, true));
      else if (tz) lines.push('DTSTART;TZID=' + tz + ':' + fmtStamp(s), 'DTEND;TZID=' + tz + ':' + fmtStamp(e));
      else lines.push('DTSTART:' + fmtStamp(s), 'DTEND:' + fmtStamp(e));
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(rem.title),
        'TRIGGER:' + (rem.allDay ? '-PT15H' : '-PT15M'), 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  /* Next time this reminder happens at or after `from` (handles repeats). */
  function nextOccurrence(rem, from) {
    var start = new Date(rem.start);
    if (!rem.rrule || start.getTime() >= from) return start.getTime();
    var codes = rem.rrule === 'FREQ=DAILY' ? DAY_CODES : ((/BYDAY=([A-Z,]+)/.exec(rem.rrule) || [0, DAY_CODES[start.getDay()]])[1].split(','));
    var d = new Date(from); d.setHours(start.getHours(), start.getMinutes(), 0, 0);
    for (var i = 0; i < 9; i++) {
      if (codes.indexOf(DAY_CODES[d.getDay()]) !== -1 && d.getTime() >= from) return d.getTime();
      d.setDate(d.getDate() + 1);
    }
    return start.getTime();
  }

  window.NotesinoReminders = {
    parse: parse, googleUrl: googleUrl, buildIcs: buildIcs, whenText: whenText, nextOccurrence: nextOccurrence,
    getAll: function() { return reminders.slice(); },
    /* Lets Subject Notes keep a reminder in sync with a note's own text --
       same id in, same reminder updated in place (not duplicated); a fresh
       id creates one. Used for reminders derived from something else, so
       they stay distinguishable (source:'auto') and linked to a subject. */
    upsertAuto: function(id, title, startMs, meta) {
      var idx = reminders.findIndex(function(r) { return r.id === id; });
      var base = idx === -1 ? { id: id, created: Date.now() } : reminders[idx];
      var next = Object.assign({}, base, {
        id: id, title: title, start: startMs, allDay: !!(meta && meta.allDay),
        duration: base.duration || DEFAULT_DURATION, rrule: null, sent: idx !== -1 && base.start === startMs ? !!base.sent : false,
        source: 'auto', subjectId: (meta && meta.subjectId) || null,
        msg: (meta && meta.msg) || base.msg || null,
        kind: (meta && meta.kind) || base.kind || null,
        subject: (meta && meta.subject) || base.subject || null,
        testKind: (meta && meta.testKind) || base.testKind || null,
        due: (meta && meta.due) || base.due || null
      });
      if (idx === -1) reminders.push(next); else reminders[idx] = next;
      save();
      renderList();
    },
    /* Reminders made from an EduPage message keep the whole message so it can
       be read from the reminder itself; also fills in ones made earlier. */
    has: function(id) { return reminders.some(function(r) { return r.id === id; }); },
    reload: function() {
      try { reminders = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') || []; } catch (e) { reminders = []; }
      renderList();
    },
    attachMessage: function(idPrefix, msg) {
      var changed = false;
      reminders.forEach(function(r) { if (r.id.indexOf(idPrefix) === 0 && !r.msg) { r.msg = msg; changed = true; } });
      if (changed) { save(); renderList(); }
    },
    removeAuto: function(id) {
      var before = reminders.length;
      reminders = reminders.filter(function(r) { return r.id !== id; });
      if (reminders.length !== before) { save(); renderList(); }
    }
  };

  /* ---------- UI ---------- */
  if (typeof document === 'undefined') return;
  var input = document.getElementById('rmInput');
  if (!input) return;
  var addBtn = document.getElementById('rmAddBtn');
  var preview = document.getElementById('rmPreview');
  var listEl = document.getElementById('rmList');
  var notifyBtn = document.getElementById('rmNotifyBtn');
  var icsBtn = document.getElementById('rmIcsBtn');
  nsCapBtn(notifyBtn, 'bell', 'Alerts', 'Notify me in this app'); nsCapBtn(icsBtn, 'download', 'Export', 'Download all reminders (.ics)');
  ['gcalRefreshBtn', 'acalRefreshBtn'].forEach(function(id) { var b = document.getElementById(id); if (b) nsIconBtn(b, 'refresh', b.getAttribute('aria-label'), 18); });

  var reminders = [];
  try { reminders = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') || []; } catch (e) { reminders = []; }
  function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders)); } catch (e) {} if (window.NotesinoSyncSoon) window.NotesinoSyncSoon(); if (window.NotesinoNotify) window.NotesinoNotify.schedule(); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function openExternal(url) {
    if (window.NotesinoNative && window.NotesinoNative.openExternal) {
      try { window.NotesinoNative.openExternal(url); return; } catch (e) {}
    }
    // (no 'noopener' feature: with it window.open always returns null, so
    // a blocked popup couldn't be told apart from a successful one)
    var w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch (e) {} }
    else window.location.href = url;
  }

  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }

  function renderPreview() {
    preview.textContent = '';
    var val = input.value.trim();
    if (!val) { addBtn.disabled = true; return; }
    var res = parse(val);
    addBtn.disabled = res.reminders.length === 0;
    res.reminders.forEach(function(rem) {
      var chip = el('div', 'rm-chip');
      chip.appendChild(el('b', null, rem.title));
      chip.appendChild(document.createTextNode(' — ' + whenText(rem)));
      preview.appendChild(chip);
    });
    if (!res.reminders.length) {
      preview.appendChild(el('div', 'rm-chip bad', 'Add a day or a time, e.g. "Monday 7pm" or "tomorrow".'));
    }
    res.skipped.forEach(function(s) {
      preview.appendChild(el('div', 'rm-chip bad', 'Skipped "' + s + '" (no day or time).'));
    });
  }

  function addFromInput() {
    var res = parse(input.value);
    if (!res.reminders.length) return;
    reminders = reminders.concat(res.reminders);
    save();
    if (window.NotesinoNotify && window.NotesinoNotify.ask) window.NotesinoNotify.ask();
    input.value = '';
    autosize();
    renderPreview();
    renderList();
  }

  /* A repeating reminder is one item that moves itself forward: once its
     time has passed it jumps to the next occurrence (and can be sent to the
     calendar again for that day). */
  function rollRepeating() {
    var now = Date.now(), changed = false;
    reminders.forEach(function(rem) {
      if (!rem.rrule || endOf(rem).getTime() >= now) return;
      var next = nextOccurrence(rem, now);
      if (next > rem.start) { rem.start = next; rem.sent = false; changed = true; }
    });
    if (changed) save();
    return changed;
  }
  setInterval(function() { if (rollRepeating()) renderList(); }, 60000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden && rollRepeating()) renderList(); });

  var openMsgs = {};
  function renderList() {
    rollRepeating();
    if (window.NotesinoOnRemindersRender) setTimeout(window.NotesinoOnRemindersRender, 0);
    listEl.textContent = '';
    var now = Date.now();
    var sorted = reminders.slice().sort(function(a, b) { return (b.starred ? 1 : 0) - (a.starred ? 1 : 0) || nextOccurrence(a, now) - nextOccurrence(b, now); });
    if (!sorted.length) {
      var empty = el('div', 'rm-empty');
      empty.innerHTML = '<span class="hero-rings" aria-hidden="true"><i style="--k:0"></i><i style="--k:1"></i><i style="--k:2"></i></span>';
      empty.appendChild(el('div', null, 'No reminders yet'));
      listEl.appendChild(empty);
      return;
    }
    sorted.forEach(function(rem) {
      var past = !rem.rrule && endOf(rem).getTime() < now;
      var item = el('div', 'rm-item' + (past ? ' past' : '') + (rem.starred ? ' starred' : ''));
      var row = el('div', 'rm-row');
      var nx = new Date(nextOccurrence(rem, now) || rem.start);
      var badge = el('div', 'rm-date'); badge.appendChild(el('small', null, DAY_SHORT[nx.getDay()])); badge.appendChild(el('b', null, String(nx.getDate()))); badge.setAttribute('aria-hidden', 'true');
      row.appendChild(badge);
      var main = el('div', 'rm-item-main');
      var ttl = el('div', 'rm-item-title');
      if (rem.kind === 'homework') ttl.appendChild(el('span', 'rm-tag hw', 'Homework'));
      if (rem.kind === 'test') ttl.appendChild(el('span', 'rm-tag test', rem.testKind || 'Test'));
      ttl.appendChild(document.createTextNode(rem.title));
      main.appendChild(ttl);
      var dueTxt = '';
      if ((rem.kind === 'homework' || rem.kind === 'test') && rem.due) { var dd = new Date(rem.due); dueTxt = (rem.kind === 'test' ? 'On ' : 'Due ') + DAY_SHORT[dd.getDay()] + ' ' + dd.getDate() + ' ' + MONTH_SHORT[dd.getMonth()] + ' · reminder '; }
      main.appendChild(el('div', 'rm-item-when', dueTxt + whenText(rem)));
      if (rem.kind === 'homework' && rem.subject && window.NotesinoNextLesson) {
        var nlx = window.NotesinoNextLesson(rem.subject, rem.due || 0);
        if (nlx) main.appendChild(el('div', 'rm-item-when', 'Next lesson · ' + nlx.word + ', period ' + nlx.period));
      }
      row.appendChild(main);
      item.appendChild(row);
      var actions = el('div', 'rm-item-actions');
      var star = el('button', 'rm-star rm-act' + (rem.starred ? ' on' : ''), '');
      star.type = 'button'; star.setAttribute('aria-pressed', rem.starred ? 'true' : 'false');
      nsCapBtn(star, 'star', rem.starred ? 'Favorite' : 'Favorite', rem.starred ? 'Favorite. Tap to unmark' : 'Make favorite');
      star.addEventListener('click', function() { rem.starred = !rem.starred; save(); renderList(); });
      actions.appendChild(star);
      var flipBack = null;
      if (rem.msg && rem.msg.text) {
        /* The card turns over to show the whole message / homework details. */
        var noun = rem.kind === 'homework' || rem.kind === 'test' ? 'details' : 'message';
        var msgBtn = nsCapBtn(el('button', 'tt-btn rm-msg-btn rm-act', ''), 'msg', noun === 'details' ? 'Details' : 'Message', 'Open full ' + noun);
        msgBtn.setAttribute('aria-expanded', openMsgs[rem.id] ? 'true' : 'false');
        actions.appendChild(msgBtn);
        flipBack = el('div', 'rm-face rm-back');
        var head = [rem.msg.from, rem.msg.at ? rem.msg.at.slice(0, 16).replace('T', ' ') : ''].filter(Boolean).join(' · ');
        if (head) flipBack.appendChild(el('div', 'rm-msg-head', head));
        flipBack.appendChild(nsMsgBody('rm-msg-text allow-select', rem.msg.text, rem.msg.files));
        var backBtn = nsCapBtn(el('button', 'tt-btn rm-back-btn rm-act', ''), 'back', 'Back', 'Turn back');
        flipBack.appendChild(backBtn);
        (function(itemEl, rid, btn, back) {
          function setFlip(on) {
            openMsgs[rid] = on;
            var h0 = itemEl.offsetHeight;
            itemEl.classList.toggle('flipped', on);
            var h1 = itemEl.offsetHeight;
            if (h0 !== h1 && itemEl.animate && !document.body.classList.contains('reduce-motion') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) itemEl.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
            btn.setAttribute('aria-expanded', on ? 'true' : 'false');
            back.setAttribute('aria-hidden', on ? 'false' : 'true');
          }
          btn.addEventListener('click', function() { setFlip(true); });
          back.querySelector('.rm-back-btn').addEventListener('click', function() { setFlip(false); });
        })(item, rem.id, msgBtn, flipBack);
      }
      var calBtn = el('button', 'tt-btn rm-cal-btn rm-act' + (rem.sent ? ' sent' : ''), '');
      nsCapBtn(calBtn, rem.sent ? 'calOk' : 'calAdd', rem.sent ? 'In calendar' : 'Calendar', rem.sent ? 'In calendar' : (rem.rrule ? 'Add next to calendar' : 'Add to calendar'));
      var calTo = window.NotesinoCalendar && window.NotesinoCalendar.where ? window.NotesinoCalendar.where() : '';
      calBtn.title = rem.sent ? 'Already sent. Click to open it again.' : calTo === 'apple' ? 'Add it to your Apple Calendar' : calTo === 'both' ? 'Add it to your Apple and Google calendars' : calTo === 'google' ? 'Add it to your Google Calendar' : 'Open Google Calendar with this event filled in. Tap Save there.';
      calBtn.addEventListener('click', function() {
        var api = window.NotesinoCalendar;
        if (calBtn.disabled) return;
        if (api && api.connected() && !rem.sent) {
          calBtn.disabled = true; calBtn.classList.add('busy'); calBtn.setAttribute('aria-label', 'Adding…');
          api.insert(rem).then(function(ok) {
            if (ok) { rem.sent = true; save(); renderList(); }
            else { calBtn.disabled = false; openExternal(googleUrl(rem)); renderList(); }
          });
          return;
        }
        openExternal(googleUrl(rem));
        rem.sent = true; save(); renderList();
      });
      var del = el('button', 'rm-del-btn rm-act', '');
      nsCapBtn(del, 'trash', 'Delete', 'Delete reminder ' + rem.title);
      del.addEventListener('click', function() {
        reminders = reminders.filter(function(x) { return x.id !== rem.id; });
        save(); renderList();
      });
      actions.appendChild(calBtn);
      actions.appendChild(del);
      item.appendChild(actions);
      if (flipBack) {
        var front = el('div', 'rm-face rm-front');
        while (item.firstChild) front.appendChild(item.firstChild);
        var inner = el('div', 'rm-flip-inner');
        inner.appendChild(front); inner.appendChild(flipBack);
        item.appendChild(inner);
        item.classList.add('rm-flip');
        if (openMsgs[rem.id]) item.classList.add('flipped');
        flipBack.setAttribute('aria-hidden', openMsgs[rem.id] ? 'false' : 'true');
      }
      var sc = rem.subject && window.NotesinoSubjectColor ? window.NotesinoSubjectColor(rem.subject) : '';
      if (sc) { item.classList.add('has-subj'); item.style.setProperty('--sc', sc); }
      listEl.appendChild(item);
    });
  }

  input.addEventListener('input', function() { autosize(); renderPreview(); });
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addFromInput(); }
  });
  addBtn.addEventListener('click', addFromInput);

  icsBtn.addEventListener('click', function() {
    if (!reminders.length) return;
    var blob = new Blob([buildIcs(reminders)], { type: 'text/calendar' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'notesino-reminders.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 2000);
  });

  /* Optional in-app notifications while Notesino is open (the calendar
     handles real reminders; this is a backup). */
  var notified = {};
  /* One way to notify on every device: the Android app's own notifications
     (its WebView has no Notification API, and Android shows scheduled ones
     even when the app is closed), the service worker (Chrome on Android
     refuses new Notification()), or the plain browser API. */
  var NATIVE = !!(window.NotesinoNative && window.NotesinoNative.notify);
  function notifyState() {
    if (NATIVE) { try { return String(window.NotesinoNative.notifyState() || 'default'); } catch (e) { return 'default'; } }
    return ('Notification' in window) ? Notification.permission : 'unsupported';
  }
  function nsNotify(title, body, tag) {
    if (NATIVE) { try { window.NotesinoNative.notify(title, body || '', tag || ''); return 'native'; } catch (e) {} }
    if (!('Notification' in window) || Notification.permission !== 'granted') return '';
    var plain = function() { try { new Notification(title, { body: body, tag: tag }); } catch (e) {} };
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function(reg) {
        if (reg && reg.showNotification) reg.showNotification(title, { body: body, tag: tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }).catch(plain); else plain();
      }, plain);
      return 'sw';
    }
    plain(); return 'page';
  }
  /* the Android app gets the next 8 days of reminders, so it can alert on time with the app closed */
  function scheduleNative() {
    if (!NATIVE || !window.NotesinoNative.schedule) return -1;
    var now = Date.now(), horizon = now + 8 * 86400000, list = [];
    reminders.forEach(function(rem) {
      var from = now;
      for (var k = 0; k < 8; k++) {
        var at = nextOccurrence(rem, from);
        if (!at || at < now || at > horizon) break;
        list.push({ id: String(rem.id) + '@' + at, at: at, title: rem.title || 'Reminder', body: whenText(rem) });
        if (!rem.rrule) break;
        from = at + 60000;
      }
    });
    list.sort(function(a, b) { return a.at - b.at; });
    try { return window.NotesinoNative.schedule(JSON.stringify(list.slice(0, 100))); } catch (e) { return -1; }
  }
  function updateNotifyBtn() {
    var st = notifyState();
    if (st === 'unsupported') { notifyBtn.style.display = 'none'; return; }
    var on = st === 'granted';
    nsCapBtn(notifyBtn, on ? 'bellOn' : 'bell', on ? 'Alerts on' : 'Alerts', on ? (NATIVE ? 'Reminders alert you, even with the app closed' : 'In-app alerts are on') : (st === 'denied' ? 'Notifications are blocked in system settings' : 'Notify me about reminders'));
    notifyBtn.classList.toggle('on', on);
    notifyBtn.disabled = on;
  }
  notifyBtn.addEventListener('click', function() {
    if (NATIVE) { try { window.NotesinoNative.requestNotify(); } catch (e) {} return; }
    if (!('Notification' in window)) return;
    Notification.requestPermission().then(function() { updateNotifyBtn(); if (Notification.permission === 'granted' && window.NotesinoPushAuto) window.NotesinoPushAuto(); if (Notification.permission === 'granted') nsNotify('Notesino', 'Alerts are on. Reminders will pop up here.', 'notesino-on'); }, updateNotifyBtn);
  });
  window.NotesinoNativeNotify = function() { updateNotifyBtn(); scheduleNative(); };
  /* 1.81: the first reminder a person makes asks for permission once, right there, so it can really fire */
  var askedBlocked = false;
  function askNotifyOnce() {
    var st = notifyState();
    if (st === 'granted' || st === 'unsupported') return;
    if (st === 'denied') { if (!askedBlocked) { askedBlocked = true; if (typeof showToast === 'function') showToast('Alerts are blocked in system settings'); } return; }
    var K = 'notesino_asked_notify_v1';
    try { if (localStorage.getItem(K)) return; localStorage.setItem(K, '1'); } catch (e) {}
    notifyBtn.click();
  }
  window.NotesinoNotify = { notify: nsNotify, state: notifyState, schedule: scheduleNative, ask: askNotifyOnce, text: function() { var st = notifyState(); return st === 'granted' ? (NATIVE ? 'On. Reminders alert you even with the app closed.' : 'On. Reminders pop up while Notesino is open.') : st === 'denied' ? 'Blocked. Allow notifications for Notesino in your phone or browser settings.' : st === 'unsupported' ? 'This browser cannot show notifications.' : 'Off. Allow alerts to hear about reminders.'; } };
  (function() {
    var stEl = document.getElementById('setNotifyState'), allow = document.getElementById('setNotifyAllow'), test = document.getElementById('setNotifyTest');
    if (!stEl) return;
    var paint = function() { var st = notifyState(); stEl.textContent = window.NotesinoNotify.text(); allow.hidden = st === 'granted' || st === 'unsupported'; test.disabled = st !== 'granted'; };
    allow.addEventListener('click', function() { notifyBtn.click(); setTimeout(paint, 600); setTimeout(paint, 2500); });
    test.addEventListener('click', function() { nsNotify('Notesino', 'This is how a reminder will look.', 'notesino-test'); if (typeof showToast === 'function') showToast('Test sent'); });
    window.NotesinoNotifyPaint = paint; paint();
    var prevNative = window.NotesinoNativeNotify; window.NotesinoNativeNotify = function(x) { if (prevNative) prevNative(x); paint(); };
  })();
  updateNotifyBtn();
  scheduleNative();
  setInterval(scheduleNative, 6 * 3600000);

  setInterval(function() {
    var now = Date.now();
    if (NATIVE) { renderList(); return; } // Android shows them itself, on time
    if (notifyState() !== 'granted') { renderList(); return; }
    reminders.forEach(function(rem) {
      var at = nextOccurrence(rem, now - 60000);
      var key = rem.id + '@' + at;
      if (at <= now && at > now - 60000 && !notified[key]) {
        notified[key] = true;
        nsNotify(rem.title, whenText(rem), key);
      }
    });
  }, 30000);

  renderList();
})();
