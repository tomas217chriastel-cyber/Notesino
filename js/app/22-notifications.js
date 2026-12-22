/** Notifications for reminders, subject notes and the timetable; push through the relay (Upozornenia).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Notifications: connects Reminders + Subject Notes + Timetable ----------
     A subject note that mentions a date ("test tomorrow") becomes a real,
     visible reminder tied to that subject; any reminder that names a
     subject gets enriched with that subject's actual class time/room for
     that date (checking Week A/B where it applies); and, if the user turns
     notifications on, the resulting schedule is kept in sync with a
     Cloudflare Worker (edupage-relay/, extended with push support) that
     sends a real Web Push to every device sharing the same sync code,
     whether or not this tab/app is open at the time. */
  var NOTIFY_PREFS_KEY = 'claude_workspace_notify_prefs_v1';

  function loadNotifyPrefs() {
    try { return JSON.parse(localStorage.getItem(NOTIFY_PREFS_KEY) || '{}') || {}; } catch (err) { return {}; }
  }
  function saveNotifyPrefs(patch) {
    var merged = Object.assign(loadNotifyPrefs(), patch);
    try { localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(merged)); } catch (err) {}
    return merged;
  }

  function htmlToPlainText(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return tmp.textContent || '';
  }

  /* Subject Notes -> Reminders. Re-derives the set of auto-reminders for one
     subject's note text every time it's called, so edits/deletions in the
     note text are reflected (including removing an auto-reminder whose date
     phrase was edited away). Ids are stable per subject+segment-index so
     re-parsing the same text updates in place instead of duplicating. */
  function syncSubjectNoteReminders(subjectId, text) {
    if (!window.NotesinoReminders) return;
    var subject = subjects.filter(function(s) { return s.id === subjectId; })[0];
    if (!subject) return;
    var res = window.NotesinoReminders.parse(text || '');
    res.reminders.slice(0, 10).forEach(function(rem, i) {
      window.NotesinoReminders.upsertAuto('sn-' + subjectId + '-' + i, subject.name + ': ' + rem.title, rem.start, {
        subjectId: subjectId, allDay: rem.allDay
      });
    });
    for (var i = res.reminders.length; i < 10; i++) {
      window.NotesinoReminders.removeAuto('sn-' + subjectId + '-' + i);
    }
  }


  /* Reminders -> Timetable. Finds the longest subject name mentioned in a
     reminder's own title (manual reminders aren't tagged with a subjectId,
     so this is a best-effort text match) -- a subject-note-derived
     reminder already carries subjectId directly. */
  function findSubjectMentioned(text) {
    var lower = (text || '').toLowerCase();
    var best = null;
    subjects.forEach(function(s) {
      var name = (s.name || '').toLowerCase().trim();
      if (name.length < 3) return;
      if (lower.indexOf(name) !== -1 && (!best || name.length > best.name.length)) best = s;
    });
    return best;
  }

  /* Does `subject` actually meet, per the Timetable, on the calendar date
     `dateMs` falls on -- correctly following the Week A/B rotation when
     it's enabled. Returns the matching period (for its room/time) or null. */
  function timetableMatchForSubjectOnDate(subject, dateMs) {
    if (!subject) return null;
    var date = new Date(dateMs);
    var dayCode = JS_DAY_TO_CODE[date.getDay()];
    var dIdx = timetable.days.indexOf(dayCode);
    if (dIdx === -1) return null;
    var cellsMap = ttCellsForWeek(weekLetterForDate(date));
    var name = subject.name.toLowerCase();
    for (var pIdx = 0; pIdx < timetable.periods.length; pIdx++) {
      var entry = cellsMap[ttKey(dIdx, pIdx)];
      if (!entry || entry.free) continue;
      if (ttPlainText(entry.subject || '').toLowerCase().indexOf(name) !== -1) {
        return { period: timetable.periods[pIdx], entry: entry };
      }
    }
    return null;
  }

  /* The final {id,title,body,fireAt} list sent to the relay -- recomputed
     fresh each time rather than stored, so it always reflects the current
     reminders/subjects/timetable without needing invasive change hooks. */
  function computeNotificationItems() {
    if (!window.NotesinoReminders) return [];
    var now = Date.now();
    var horizon = now + 30 * 24 * 60 * 60 * 1000;
    return window.NotesinoReminders.getAll().reduce(function(items, rem) {
      var fireAt = window.NotesinoReminders.nextOccurrence(rem, now);
      if (!fireAt || fireAt < now - 5 * 60 * 1000 || fireAt > horizon) return items;
      /* 1.82: "Tests and homework" switched off in Upozornenia: their reminders stay in the app but don't ring */
      if ((rem.kind === 'test' || rem.kind === 'homework') && settings.alerts && settings.alerts.tests === false) return items;

      var subject = rem.subjectId
        ? subjects.filter(function(s) { return s.id === rem.subjectId; })[0]
        : findSubjectMentioned(rem.title);
      var body = window.NotesinoReminders.whenText(rem);
      if (subject) {
        var match = timetableMatchForSubjectOnDate(subject, fireAt);
        if (match) {
          var bits = [subject.name + ' meets ' + match.period.start + '–' + match.period.end];
          if (match.entry.room) bits.push('Room ' + match.entry.room);
          body = bits.join(' · ');
        }
      }
      items.push({ id: rem.id, title: rem.title, body: body, fireAt: fireAt });
      return items;
    }, []);
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  /* the relay hands out the public half of its signing key */
  var vapidCache = {};
  async function relayVapidKey(relayUrl) {
    if (vapidCache[relayUrl]) return vapidCache[relayUrl];
    var res = await fetch(relayUrl + '/config'), data = await res.json().catch(function() { return null; });
    if (!data || !data.vapidPublicKey) throw new Error('Notifications are not set up on the server yet.');
    return (vapidCache[relayUrl] = data.vapidPublicKey);
  }
  async function subscribeToPush(relayUrl) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      throw new Error('Push notifications are not supported in this browser.');
    }
    var key = await relayVapidKey(relayUrl);
    var permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission was not granted.');
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    /* a subscription made with another key cannot receive: make a new one */
    if (sub && sub.options && sub.options.applicationServerKey) {
      var a = new Uint8Array(sub.options.applicationServerKey), b = urlBase64ToUint8Array(key);
      if (a.length !== b.length || a.some(function(v, i) { return v !== b[i]; })) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    }
    return sub.toJSON();
  }

  var notificationsPanel = document.getElementById('notificationsPanel');
  var notifyEnabledToggle = document.getElementById('notifyEnabledToggle');
  var notifyRelayInput = document.getElementById('notifyRelayInput');
  var notifySyncCodeInput = document.getElementById('notifySyncCodeInput');
  var notifyGenerateCodeBtn = document.getElementById('notifyGenerateCodeBtn');
  var notifyTestBtn = document.getElementById('notifyTestBtn');
  var notifyStatusEl = document.getElementById('notifyStatus');

  function setNotifyStatus(text, kind) {
    notifyStatusEl.textContent = text;
    notifyStatusEl.className = 'tt-edupage-status' + (kind ? ' ' + kind : '');
  }

  /* ---------- 1.82: Upozornenia ----------
     Which EduPage changes ring (substitutions, new grades, messages, tests and homework the day before), the
     evening overview of tomorrow and quiet hours. Kept in settings (so every device agrees) and sent to the relay,
     which watches EduPage and sends the alerts even when Orbit is closed. */
  var ALERT_DEF = { subs: true, grades: true, messages: false, tests: true, digest: true, digestAt: '19:00', digestDays: [0, 1, 2, 3, 4], quiet: true, quietFrom: '22:00', quietTo: '06:30' };
  function alertPrefs() { return Object.assign({}, ALERT_DEF, settings.alerts || {}); }
  var alertSendT = 0;
  function alertSendPrefs() {
    var c = loadEduConn(); if (!c) return;
    var p = alertPrefs(); p.lang = window.NS_I18N ? NS_I18N.lang() : 'sk';
    fetch(c.relayUrl + '/push/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.token }, body: JSON.stringify(p) }).catch(function() {});
  }
  function alertSave(p) { settings.alerts = p; saveSettings(); clearTimeout(alertSendT); alertSendT = setTimeout(alertSendPrefs, 700); alertRender(); }
  function alertRender() {
    var box = document.getElementById('alertsBox'); if (!box) return;
    var p = alertPrefs(); box.innerHTML = '';
    var sw = function(key, title, sub, ic, color) {
      var row = document.createElement('label'); row.className = 'al-row';
      var i = document.createElement('span'); i.className = 'al-ic'; i.style.background = color; i.innerHTML = ic; row.appendChild(i);
      var t = document.createElement('span'); t.className = 'al-t'; var b = document.createElement('b'); b.textContent = title; t.appendChild(b);
      if (sub) { var sm = document.createElement('small'); sm.textContent = sub; t.appendChild(sm); }
      row.appendChild(t);
      var inp = document.createElement('input'); inp.type = 'checkbox'; inp.className = 'al-sw'; inp.checked = !!p[key];
      inp.addEventListener('change', function() { var q = alertPrefs(); q[key] = inp.checked; alertSave(q); });
      row.appendChild(inp); return row;
    };
    var svg = function(d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; };
    var head = function(t) { var h = document.createElement('div'); h.className = 'al-head'; h.textContent = t; return h; };
    var card = function() { var c = document.createElement('div'); c.className = 'al-card'; return c; };
    box.appendChild(head('EduPage'));
    var c1 = card();
    c1.appendChild(sw('subs', 'Substitutions', 'Changes in the timetable', svg('<path d="M4 7h13l-3-3M20 17H7l3 3"/>'), 'linear-gradient(135deg,#fb923c,#f97316)'));
    c1.appendChild(sw('grades', 'New grades', 'Right after they are written', svg('<circle cx="12" cy="9" r="5"/><path d="M9 13.5L8 21l4-2 4 2-1-7.5"/>'), 'linear-gradient(135deg,#4ade80,#16a34a)'));
    c1.appendChild(sw('messages', 'Messages', 'From teachers and the class', svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'), 'linear-gradient(135deg,#60a5fa,#2563eb)'));
    c1.appendChild(sw('tests', 'Tests and homework', 'The day before', svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>'), 'linear-gradient(135deg,#f472b6,#db2777)'));
    box.appendChild(c1);
    box.appendChild(head('Overview'));
    var c2 = card();
    c2.appendChild(sw('digest', "Tomorrow's overview", 'Timetable, tests, what to bring', svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'), 'linear-gradient(135deg,#8199ea,#3759df)'));
    if (p.digest) {
      var tr = document.createElement('div'); tr.className = 'al-sub-row'; var tl = document.createElement('span'); tl.textContent = 'Time'; tr.appendChild(tl);
      var ti = document.createElement('input'); ti.type = 'time'; ti.className = 'al-time'; ti.value = p.digestAt; ti.setAttribute('aria-label', 'Time of the overview');
      ti.addEventListener('change', function() { if (!ti.value) return; var q = alertPrefs(); q.digestAt = ti.value; alertSave(q); });
      tr.appendChild(ti); c2.appendChild(tr);
      var dr = document.createElement('div'); dr.className = 'al-sub-row'; var dl = document.createElement('span'); dl.textContent = 'Days'; dr.appendChild(dl);
      var chips = document.createElement('span'); chips.className = 'al-days';
      [1, 2, 3, 4, 5, 6, 0].forEach(function(d) {
        var on = p.digestDays.indexOf(d) !== -1, b = document.createElement('button'); b.type = 'button'; b.className = 'al-day' + (on ? ' on' : '');
        b.textContent = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]; b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.addEventListener('click', function() { var q = alertPrefs(), ds = q.digestDays.slice(), k = ds.indexOf(d); if (k === -1) ds.push(d); else ds.splice(k, 1); q.digestDays = ds.sort(); alertSave(q); });
        chips.appendChild(b);
      });
      dr.appendChild(chips); c2.appendChild(dr);
    }
    box.appendChild(c2);
    box.appendChild(head('Quiet mode'));
    var c3 = card();
    c3.appendChild(sw('quiet', 'Quiet hours', p.quietFrom + ' – ' + p.quietTo, svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'), 'linear-gradient(135deg,#94a3b8,#475569)'));
    if (p.quiet) {
      var qr = document.createElement('div'); qr.className = 'al-sub-row'; var ql = document.createElement('span'); ql.textContent = 'From – to'; qr.appendChild(ql);
      var qw = document.createElement('span'); qw.className = 'al-days';
      ['quietFrom', 'quietTo'].forEach(function(k) { var q0 = document.createElement('input'); q0.type = 'time'; q0.className = 'al-time'; q0.value = p[k]; q0.setAttribute('aria-label', k === 'quietFrom' ? 'Quiet from' : 'Quiet until'); q0.addEventListener('change', function() { if (!q0.value) return; var q = alertPrefs(); q[k] = q0.value; alertSave(q); }); qw.appendChild(q0); });
      qr.appendChild(qw); c3.appendChild(qr);
    }
    box.appendChild(c3);
    if (!loadEduConn()) { var n = document.createElement('p'); n.className = 'al-note'; n.textContent = 'Connect EduPage to get these alerts.'; box.appendChild(n); }
  }
  window.NotesinoAlertsRender = alertRender;
  alertRender();
  setTimeout(function() { if (loadEduConn()) alertSendPrefs(); }, 6000);

  function refreshNotifyPanel() {
    var prefs = loadNotifyPrefs();
    notifyEnabledToggle.checked = !!prefs.enabled;
    notifyRelayInput.value = prefs.relayUrl || eduKnownRelay();
    notifySyncCodeInput.value = prefs.syncCode || '';
    var connected = !!loadEduConn();
    document.getElementById('notifyLegacyFields').style.display = connected ? 'none' : 'block';
    document.getElementById('notifyConnectedHint').style.display = connected ? 'block' : 'none';
    setNotifyStatus('', '');
  }
  notificationsPanel.addEventListener('pointerdown', function(e) { e.stopPropagation(); });

  notifyGenerateCodeBtn.addEventListener('click', function() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var code = '';
    for (var i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
    notifySyncCodeInput.value = code;
    saveNotifyPrefs({ syncCode: code });
  });

  /* Push goes through the connected EduPage account (device token) when
     there is one; the old relay-URL + sync-code pair is only a fallback for
     devices that aren't connected. */
  function notifyTarget() {
    var conn = loadEduConn();
    if (conn) return { relayUrl: conn.relayUrl, headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + conn.token }, extra: {} };
    var prefs = loadNotifyPrefs();
    if (!prefs.relayUrl || !prefs.syncCode) return null;
    return { relayUrl: prefs.relayUrl, headers: { 'Content-Type': 'application/json' }, extra: { syncCode: prefs.syncCode } };
  }

  async function syncNotificationItemsNow() {
    if (!loadNotifyPrefs().enabled) return;
    var target = notifyTarget();
    if (!target) return;
    try {
      await fetch(target.relayUrl + '/push/sync', {
        method: 'POST',
        headers: target.headers,
        body: JSON.stringify(Object.assign({ items: computeNotificationItems() }, target.extra))
      });
    } catch (err) {}
  }

  async function applyNotifySettings(showStatus) {
    var enabled = notifyEnabledToggle.checked;
    if (!loadEduConn()) {
      saveNotifyPrefs({
        enabled: enabled,
        relayUrl: sanitizeRelayUrl(notifyRelayInput.value),
        syncCode: notifySyncCodeInput.value.trim().toUpperCase()
      });
    } else {
      saveNotifyPrefs({ enabled: enabled });
    }
    if (!enabled) return;
    var target = notifyTarget();
    if (!target) {
      if (showStatus) setNotifyStatus('Connect EduPage first (Timetable tab), or enter a relay URL and a sync code.', 'error');
      notifyEnabledToggle.checked = false;
      saveNotifyPrefs({ enabled: false });
      return;
    }
    try {
      var subscription = await subscribeToPush(target.relayUrl);
      await fetch(target.relayUrl + '/push/subscribe', {
        method: 'POST',
        headers: target.headers,
        body: JSON.stringify(Object.assign({ subscription: subscription }, target.extra))
      });
      await syncNotificationItemsNow();
      if (showStatus) setNotifyStatus('Notifications are on for this device.', 'ok');
    } catch (err) {
      if (showStatus) setNotifyStatus('Could not enable notifications: ' + (err && err.message ? err.message : err), 'error');
      notifyEnabledToggle.checked = false;
      saveNotifyPrefs({ enabled: false });
    }
  }

  notifyEnabledToggle.addEventListener('change', function() { applyNotifySettings(true); });
  notifyRelayInput.addEventListener('change', function() { saveNotifyPrefs({ relayUrl: sanitizeRelayUrl(notifyRelayInput.value) }); });
  notifySyncCodeInput.addEventListener('change', function() { saveNotifyPrefs({ syncCode: notifySyncCodeInput.value.trim().toUpperCase() }); });

  notifyTestBtn.addEventListener('click', async function() {
    if (!loadEduConn()) {
      saveNotifyPrefs({ relayUrl: sanitizeRelayUrl(notifyRelayInput.value), syncCode: notifySyncCodeInput.value.trim().toUpperCase() });
    }
    var target = notifyTarget();
    if (!target) { setNotifyStatus('Connect EduPage first, or enter a relay URL and a sync code.', 'error'); return; }
    setNotifyStatus('Sending test notification…', '');
    try {
      var res = await fetch(target.relayUrl + '/push/test', {
        method: 'POST', headers: target.headers, body: JSON.stringify(target.extra)
      });
      var data = await res.json().catch(function() { return null; });
      if (!res.ok || !data || data.ok === false) throw new Error((data && data.error) || 'Test failed.');
      setNotifyStatus('Sent to ' + data.sentTo + ' of ' + data.devices + ' device(s).', data.sentTo ? 'ok' : 'error');
    } catch (err) {
      setNotifyStatus('Could not send test: ' + (err && err.message ? err.message : err), 'error');
    }
  });

  setInterval(syncNotificationItemsNow, 2 * 60 * 1000);

  /* 1.5: real notifications on iPhone (Home Screen app) and computers.
     Once alerts are allowed and EduPage is connected, this device subscribes
     by itself and hands the server its schedule, so reminders arrive even
     with Orbit closed. The Android app keeps its own native alarms. */
  var pushAutoTried = false;
  function pushAuto() {
    if (pushAutoTried || window.NotesinoNative || window.TimetableBridge) return;
    if (!('PushManager' in window) || !('serviceWorker' in navigator) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!loadEduConn() || loadNotifyPrefs().userOff) return;
    pushAutoTried = true;
    if (loadNotifyPrefs().enabled && loadNotifyPrefs().pushOk) { syncNotificationItemsNow(); return; }
    notifyEnabledToggle.checked = true;
    applyNotifySettings(false).then(function() { if (notifyEnabledToggle.checked) saveNotifyPrefs({ pushOk: true }); else pushAutoTried = false; });
  }
  notifyEnabledToggle.addEventListener('change', function() { saveNotifyPrefs({ userOff: !notifyEnabledToggle.checked }); });
  setTimeout(pushAuto, 4000); setInterval(pushAuto, 60 * 1000);
  window.NotesinoPushAuto = function() { pushAutoTried = false; pushAuto(); };

