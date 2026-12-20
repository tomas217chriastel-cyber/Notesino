/** Widget code, the Calendar view and Apple Calendar through the relay.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Widget code ----------
     A widget gets its own token from the relay (so it can be revoked and never
     signs a phone out). The code is fetched ahead of the tap, because iPhones
     only allow copying straight from the tap itself. */
  var WIDGET_CODE_KEY = 'notesino_widget_code_v1';
  function widgetCodeCached() { try { return localStorage.getItem(WIDGET_CODE_KEY) || ''; } catch (e) { return ''; } }
  function prepareWidgetCode() {
    var u = loadUser();
    if (!u || widgetCodeCached()) return Promise.resolve(widgetCodeCached());
    return fetch(u.relayUrl + '/me/widget-token', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function(r) { return r.json(); }).then(function(d) {
        if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
        var code = btoa(JSON.stringify({ r: u.relayUrl, t: d.token, k: 'user' }));
        try { localStorage.setItem(WIDGET_CODE_KEY, code); } catch (e) {}
        return code;
      });
  }
  function showWidgetCode(code, copied) {
    var out = document.getElementById('widgetCodeOut');
    var st = document.getElementById('widgetCodeStatus');
    st.textContent = copied ? 'Copied. Paste it in Scriptable.' : 'Select the code below and copy it.';
    out.value = code; out.hidden = copied;
    if (!copied) { out.focus(); out.select(); }
  }

  /* keep the widget's copy up to date: whenever the timetable, colours or dashboard change */
  var WSNAP_KEY = 'notesino_widget_snap_sent_v1', wsnapTimer = null;
  function widgetPushSnapshot(force) {
    var u = loadUser(); if (!u || !window.NotesinoWidgetSnapshot) return Promise.resolve(false);
    if (!force && !widgetCodeCached()) return Promise.resolve(false); // no widget set up on any device yet
    var snap; try { snap = window.NotesinoWidgetSnapshot(); } catch (e) { return Promise.resolve(false); }
    var body = JSON.stringify({ snap: snap }), h = 0;
    for (var i = 0; i < body.length; i++) h = (h * 31 + body.charCodeAt(i)) | 0;
    var sig = String(h) + ':' + body.length + ':' + new Date().toDateString();
    try { if (!force && localStorage.getItem(WSNAP_KEY) === sig) return Promise.resolve(true); } catch (e) {}
    return fetch(u.relayUrl + '/me/widget-data', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: body })
      .then(function(r) { return r.json(); }).then(function(d) { if (d && d.ok) { try { localStorage.setItem(WSNAP_KEY, sig); } catch (e) {} return true; } return false; }).catch(function() { return false; });
  }
  function widgetPushSoon() { clearTimeout(wsnapTimer); wsnapTimer = setTimeout(function() { widgetPushSnapshot(false); }, 3000); }
  setInterval(function() { if (!document.hidden) widgetPushSnapshot(false); }, 60000);
  document.addEventListener('visibilitychange', function() { if (document.hidden) widgetPushSnapshot(false); });
  setTimeout(function() { widgetPushSnapshot(false); }, 6000);
  window.NotesinoWidgetPushSoon = widgetPushSoon;
  /* the whole Scriptable script with your code already inside: copy, paste in Scriptable, done */
  var WIDGET_SCRIPT_URL = /^https?:/.test(location.protocol) ? new URL('scriptable-widget/Notesino%20Timetable.js', location.href).href : 'https://tomas217chriastel-cyber.github.io/Notesino/scriptable-widget/Notesino%20Timetable.js';
  var widgetScriptSrc = null, widgetScriptLoading = null;
  function prepareWidgetScript() {
    if (widgetScriptSrc) return Promise.resolve(widgetScriptSrc);
    if (!widgetScriptLoading) widgetScriptLoading = fetch(WIDGET_SCRIPT_URL, { cache: 'no-cache' }).then(function(r) { if (!r.ok) throw new Error('Could not load the widget script.'); return r.text(); }).then(function(t) { if (t.indexOf('const PRESET_CODE = "";') === -1) throw new Error('The widget script looks wrong. Try again later.'); widgetScriptSrc = t; return t; }).catch(function(e) { widgetScriptLoading = null; throw e; });
    return widgetScriptLoading;
  }
  /* the widget reads your timetable from your account, so make sure EduPage is linked to it
     (normally only "Sync between devices" does this) */
  function widgetLinkEdu() {
    var u = loadUser(), conn = typeof loadEduConn === 'function' ? loadEduConn() : null;
    if (!u) return Promise.resolve('signed-out');
    if (!conn || !conn.token) return Promise.resolve('no-edupage');
    var h = { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' };
    return fetch(u.relayUrl + '/me/edupage', { headers: h }).then(function(r) { return r.json(); }).then(function(st) {
      if (st && st.linked) return 'linked';
      return fetch(u.relayUrl + '/me/edupage/link', { method: 'POST', headers: h, body: JSON.stringify({ eduToken: conn.token }) }).then(function(r) { return r.json(); }).then(function(d) { return d && d.ok ? 'linked' : 'failed'; });
    }).catch(function() { return 'failed'; });
  }
  var widgetEduState = '';
  function widgetEduNote(st) {
    var el = document.getElementById('widgetScriptStatus'); if (!el) return;
    if (st === 'no-edupage') el.textContent = 'Connect EduPage first (Settings → EduPage), or the widget has no timetable to show.';
  }
  function widgetScriptWith(code, src) { return src.replace('const PRESET_CODE = "";', 'const PRESET_CODE = "' + String(code).replace(/[^A-Za-z0-9+/=]/g, '') + '";'); }
  function showWidgetScript(text, copied) {
    var st = document.getElementById('widgetScriptStatus'), out = document.getElementById('widgetScriptOut');
    st.textContent = (copied ? 'Copied. In Scriptable tap +, paste, name it Orbit.' : 'Select all the text below, copy it, and paste it in Scriptable.') + (widgetEduState === 'no-edupage' ? ' Connect EduPage too, so it can show your timetable.' : '');
    out.value = text; out.hidden = copied;
    if (!copied) { out.focus(); out.select(); }
  }
  document.getElementById('widgetScriptBtn').addEventListener('click', function() {
    var st = document.getElementById('widgetScriptStatus');
    var code = widgetCodeCached();
    /* ready: copy straight away, inside the tap (iPhone only allows copying then) */
    if (code && widgetScriptSrc) {
      var text = widgetScriptWith(code, widgetScriptSrc);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function() { showWidgetScript(text, true); }, function() { showWidgetScript(text, false); });
      else showWidgetScript(text, false);
      return;
    }
    st.textContent = 'Getting your widget script…';
    var both = Promise.all([prepareWidgetCode(), prepareWidgetScript()]).then(function(r) { return widgetScriptWith(r[0], r[1]); });
    /* still loading: Safari can copy a text that arrives a moment later */
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try {
        navigator.clipboard.write([new ClipboardItem({ 'text/plain': both.then(function(t) { return new Blob([t], { type: 'text/plain' }); }) })])
          .then(function() { both.then(function(t) { showWidgetScript(t, true); }); }, function() { both.then(function(t) { showWidgetScript(t, false); }); });
        both.catch(function(err) { st.textContent = err.message; });
        return;
      } catch (e) {}
    }
    both.then(function(t) { showWidgetScript(t, false); }).catch(function(err) { st.textContent = err.message; });
  });
  document.getElementById('widgetCodeBtn').addEventListener('click', function() {
    var code = widgetCodeCached();
    if (code) {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function() { showWidgetCode(code, true); }, function() { showWidgetCode(code, false); });
      else showWidgetCode(code, false);
      return;
    }
    document.getElementById('widgetCodeStatus').textContent = 'Getting your code…';
    prepareWidgetCode().then(function(c) { showWidgetCode(c, false); }).catch(function(err) { document.getElementById('widgetCodeStatus').textContent = err.message; });
  });

  /* ----- Calendar ----- */
  async function gcalToken(interactive) {
    if (gAccess.token && Date.now() < gAccess.exp) return gAccess.token;
    var u = loadUser();
    if (u && u.token && u.gOff) {
      var j = null;
      try { var rr = await fetch(u.relayUrl + '/me/google/token', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token } }); j = await rr.json().catch(function() { return null; }); }
      catch (e) { if (!interactive) throw new Error('You are offline. The calendar refreshes when you are back.'); }
      if (j && j.ok && j.accessToken) { gSetAccess(j.accessToken, j.expiresIn); return gAccess.token; }
      if (j && (j.step === 'google-offline-revoked' || j.step === 'google-offline-none')) { u.gOff = false; saveUser(u); }
    }
    if (!gReady) throw new Error('Google is not ready yet. Try again in a moment.');
    if (interactive && gOffline && gCode && u && u.token) {
      var c = await gRequestCode();
      var res = await fetch(u.relayUrl + '/me/google/code', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c.code }) });
      var d = await res.json().catch(function() { return null; });
      if (!d || !d.ok) throw new Error((d && d.error) || 'Google did not connect.');
      gSetAccess(d.accessToken, d.expiresIn);
      u = loadUser(); if (u) { u.gOff = !!d.offline; saveUser(u); }
      return gAccess.token;
    }
    await gRequestToken(interactive ? '' : 'none');
    return gAccess.token;
  }
  async function gcalApi(path, opts, interactive) {
    var tok = await gcalToken(interactive);
    var res = await fetch('https://www.googleapis.com/calendar/v3' + path, Object.assign({}, opts, { headers: Object.assign({ 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' }, (opts && opts.headers) || {}) }));
    if (res.status === 401) { gSetAccess('', 0); throw new Error('Google asked you to sign in again.'); }
    var data = await res.json().catch(function() { return {}; });
    if (!res.ok) throw new Error((data.error && data.error.message) || ('Calendar error ' + res.status));
    return data;
  }
  /* people see a plain sentence, never a programming error */
  function gcalErrText(e) { return !e || e instanceof ReferenceError || e instanceof TypeError || !e.message ? 'Google Calendar is not available right now.' : e.message; }
  async function gcalLoad(interactive) {
    if (!gReady) { try { await gPrepare(userRelay()); } catch (e) { gcalState.error = gcalErrText(e); renderGcal(); throw e; } }
    try {
      var now = new Date(), until = new Date(Date.now() + 14 * 86400000);
      var data = await gcalApi('/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=' + encodeURIComponent(now.toISOString()) + '&timeMax=' + encodeURIComponent(until.toISOString()), {}, interactive);
      gcalState = { events: data.items || [], error: '' };
      calCacheSave('g', gcalState.events);
    } catch (err) { gcalState.error = gcalErrText(err); renderGcal(); throw err; }
    renderGcal();
  }
  function renderGcal() {
    var u = loadUser();
    renderCalInto(document.getElementById('gcalList'), gcalState, !!(u && u.calendar), 'Google', true);
  }
  function renderCalInto(list, calState, on, label, canFix) {
    if (!list) return;
    list.textContent = '';
    if (!on) return;
    if (calState.events === null) {
      var b = document.createElement('div'); b.className = 'gcal-empty';
      b.textContent = calState.error || 'Loading…';
      list.appendChild(b);
      /* load it on its own the first time it is shown */
      if (!calState.error && !calState.auto) { calState.auto = true; setTimeout(function() { if (label === 'Google') gcalLoad(false).catch(function() {}); else acalLoad(); }, 50); }
      return;
    }
    if (calState.error) { var er = document.createElement('div'); er.className = 'gcal-empty'; er.textContent = calState.error; list.appendChild(er); }
    if (!calState.events.length) { var e0 = document.createElement('div'); e0.className = 'gcal-empty'; e0.textContent = 'Nothing in the next two weeks'; list.appendChild(e0); return; }
    /* A repeating event comes back as one entry per day; show it once, with
       how often it repeats, so a daily "Zinc" is a single line. */
    var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var groups = [], byKey = {};
    calState.events.forEach(function(ev) {
      var s0 = ev.start && (ev.start.dateTime || ev.start.date);
      var d = s0 ? new Date(s0) : null;
      if (!d) return;
      var key = ev.recurringEventId || null;
      if (key && byKey[key]) { byKey[key].days[d.getDay()] = true; byKey[key].count++; return; }
      /* the very same event added more than once collapses into one line */
      var dupKey = key ? null : 'dup:' + (ev.summary || '') + '|' + s0;
      if (dupKey && byKey[dupKey]) { byKey[dupKey].copies.push(ev); return; }
      var g = { ev: ev, d: d, timed: !!ev.start.dateTime, repeats: !!key, days: {}, count: 1, copies: [ev] };
      g.days[d.getDay()] = true;
      if (key) byKey[key] = g; else byKey[dupKey] = g;
      groups.push(g);
    });
    groups.sort(function(a, b) { return a.d - b.d; });
    var dupes = groups.filter(function(g) { return !g.repeats && g.copies.length > 1 && g.copies.every(function(c) { return /^Added from (Orbit|Notesino)$/.test(c.description || ''); }); }).map(function(g) { return g.copies; });
    groups.forEach(function(g) {
      var row = document.createElement('div'); row.className = 'gcal-ev';
      var d = g.d, t = g.timed ? icsPad(d.getHours()) + ':' + icsPad(d.getMinutes()) : '';
      var label;
      if (g.repeats && g.count > 1) {
        var n = Object.keys(g.days).length;
        var wk = [1, 2, 3, 4, 5].every(function(x) { return g.days[x]; }) && !g.days[0] && !g.days[6];
        var every = n === 7 ? 'Every day' : wk ? 'Every weekday' : 'Every ' + Object.keys(g.days).map(Number).sort(function(a, b) { return ((a + 6) % 7) - ((b + 6) % 7); }).map(function(x) { return DOW[x]; }).join(', ');
        label = every + (t ? ' ' + t : '');
      } else {
        label = DOW[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.' + (t ? ' ' + t : '');
      }
      var when = document.createElement('span'); when.className = 'gcal-when'; when.textContent = label;
      var title = document.createElement('span'); title.className = 'gcal-title'; title.textContent = g.ev.summary || '(no title)';
      if (!g.repeats && g.copies.length > 1) { var badge = document.createElement('span'); badge.className = 'gcal-dup'; badge.textContent = '×' + g.copies.length; badge.title = 'This event is in your calendar ' + g.copies.length + ' times'; title.appendChild(badge); }
      row.appendChild(when); row.appendChild(title); list.appendChild(row);
    });
    if (canFix) gcalDupes = dupes;
    var extra = canFix ? gcalDupes.reduce(function(n, c) { return n + c.length - 1; }, 0) : 0;
    if (extra) {
      var fix = document.createElement('button'); fix.type = 'button'; fix.className = 'tt-btn gcal-fix';
      fix.textContent = 'Remove ' + extra + ' extra cop' + (extra === 1 ? 'y' : 'ies');
      fix.addEventListener('click', function() {
        if (!window.confirm('Delete ' + extra + ' duplicate event' + (extra === 1 ? '' : 's') + ' from your Google Calendar? One copy of each stays. Only events added by Orbit are touched.')) return;
        fix.disabled = true; fix.textContent = 'Removing…';
        window.NotesinoCalendar.removeDuplicates().then(function(n) { showToast('Removed ' + n + ' duplicate' + (n === 1 ? '' : 's')); }).catch(function(err) { showToast(err.message); });
      });
      list.appendChild(fix);
    }
  }
  document.getElementById('gcalRefreshBtn').addEventListener('click', function() {
    gcalLoad(true).catch(function() {});
  });

  /* Used by the Reminders list: put a reminder straight into Google Calendar. */
  window.NotesinoCalendar = {
    connected: function() { return !!calWhere(); },
    where: calWhere,
    insert: async function(rem) {
      var where = calWhere(), okA = null, okG = null;
      if (where === 'apple' || where === 'both') { try { okA = await acalInsert(rem); } catch (err) { okA = false; showToast('Apple Calendar: ' + err.message); } }
      if (where === 'google' || where === 'both') okG = await this.insertGoogle(rem);
      return !!(okA || okG);
    },
    insertGoogle: async function(rem) {
      /* Safe to tap twice: one request at a time per reminder, and the event
         id is derived from the reminder, so Google refuses a second copy. */
      if (gcalInflight[rem.id]) return gcalInflight[rem.id];
      var run = (async function() {
        var tz = 'UTC'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) {}
        var start = new Date(rem.start), end = new Date(rem.allDay ? rem.start + 86400000 : rem.start + (rem.rrule ? 15 : (rem.duration || 60)) * 60000);
        var ymd = function(d) { return d.getFullYear() + '-' + icsPad(d.getMonth() + 1) + '-' + icsPad(d.getDate()); };
        var body = { id: gcalEventId(rem), summary: rem.title, description: 'Added from Orbit', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] } };
        if (rem.allDay) { body.start = { date: ymd(start) }; body.end = { date: ymd(end) }; }
        else { body.start = { dateTime: start.toISOString(), timeZone: tz }; body.end = { dateTime: end.toISOString(), timeZone: tz }; }
        try {
          try { await gcalApi('/calendars/primary/events', { method: 'POST', body: JSON.stringify(body) }, true); }
          catch (err) {
            if (!/already exists|identifier/i.test(err.message)) throw err;
            /* it is already in the calendar (or was deleted there): make sure it is back and up to date */
            var patch = Object.assign({}, body); delete patch.id; patch.status = 'confirmed';
            await gcalApi('/calendars/primary/events/' + body.id, { method: 'PATCH', body: JSON.stringify(patch) }, true);
          }
          gcalLoad(false).catch(function() {});
          return true;
        } catch (err) { showToast(err.message); return false; }
      })();
      gcalInflight[rem.id] = run;
      run.then(function() { delete gcalInflight[rem.id]; }, function() { delete gcalInflight[rem.id]; });
      return run;
    },
    /* Copies of one Notesino-made event (same title and time) -- for tidying up. */
    removeDuplicates: async function() {
      var removed = 0;
      for (var i = 0; i < gcalDupes.length; i++) {
        for (var j = 1; j < gcalDupes[i].length; j++) {
          await gcalApi('/calendars/primary/events/' + gcalDupes[i][j].id, { method: 'DELETE' }, true).catch(function() {});
          removed++;
        }
      }
      await gcalLoad(false).catch(function() {});
      return removed;
    }
  };
  var gcalInflight = {};
  var gcalDupes = [];

  /* ----- Apple Calendar (through the relay, which talks to iCloud) ----- */
  var acalState = { events: null, error: '' }, acalChecked = false;
  (function() { var c = calCacheGet(); if (c.g && loadUser() && gcalState.events === null) gcalState = { events: c.g.events, error: '', auto: true }; if (c.a && acalState.events === null) acalState = { events: c.a.events, error: '', auto: true }; })();
  function acalInfo() { var u = loadUser(); return u && u.apple && u.apple.connected ? u.apple : null; }
  function calWhere() { var u = loadUser(), g = !!(u && u.calendar), a = !!acalInfo(); if (!g) return a ? 'apple' : ''; if (!a) return 'google'; return (u.calWhere === 'google' || u.calWhere === 'both') ? u.calWhere : 'apple'; }
  async function acalApi(path, body) {
    var u = loadUser(); if (!u) throw new Error('Sign in first.');
    var res = await fetch(u.relayUrl + path, { method: body ? 'POST' : 'GET', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var d = await res.json().catch(function() { return null; });
    if (!res.ok || !d || d.ok === false) { var e = new Error((d && d.error) || 'The relay did not answer.'); e.step = d && d.step; if (e.step === 'apple-auth' && path !== '/me/apple/connect') acalNeedsReconnect(); throw e; }
    return d;
  }
  /* 1.99: Apple stopped accepting the saved app-specific password (revoked, or the Apple ID password changed) */
  function acalNeedsReconnect() { var u = loadUser(); if (u && u.apple && u.apple.connected && !u.apple.needsReconnect) { u.apple.needsReconnect = true; saveUser(u); try { renderAcalAccount(); } catch (e) {} } }
  function acalStore(d) {
    var u = loadUser(); if (!u) return;
    if (d && d.connected) u.apple = { connected: true, appleId: d.appleId, calendars: d.calendars || [], target: d.target };
    else { delete u.apple; try { var cc = calCacheGet(); delete cc.a; localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(cc)); } catch (e) {} }
    saveUser(u);
  }
  function acalToEvent(ev) {
    var ms = ev.floating ? ev.start + new Date(ev.start).getTimezoneOffset() * 60000 : ev.start;
    return { summary: ev.summary, start: ev.allDay && ev.date ? { date: ev.date + 'T00:00:00' } : { dateTime: new Date(ms).toISOString() }, recurringEventId: ev.recurringEventId || undefined, description: ev.notesino ? 'Added from Orbit' : '' };
  }
  async function acalLoad() {
    try { var d = await acalApi('/me/apple/events?days=14'); acalState = { events: (d.events || []).map(acalToEvent), error: d.failed ? 'Some calendars could not be read.' : '' }; calCacheSave('a', acalState.events); }
    catch (e) {
      acalState.error = e.message;
      if (e.step === 'apple-not-connected') { acalStore(null); refreshAccountUi(); }
    }
    renderAcal();
  }
  function renderAcal() { renderCalInto(document.getElementById('acalList'), acalState || { events: null, error: '' }, !!acalInfo(), 'Apple', false); }
  function renderAcalAccount() {
    var a = acalInfo(), btn = document.getElementById('appleCalBtn');
    document.getElementById('appleCalStatus').textContent = a ? (a.needsReconnect ? 'Needs a new password · ' : 'Connected · ') + a.appleId : 'Not connected';
    btn.textContent = a ? (a.needsReconnect ? 'Reconnect' : 'Disconnect') : 'Connect';
    document.getElementById('appleCalTestRow').hidden = !a;
    if (!a) document.getElementById('appleCalSteps').hidden = true;
    var tr = document.getElementById('appleCalTargetRow'), sel = document.getElementById('appleCalTarget');
    tr.hidden = !(a && a.calendars && a.calendars.length > 1);
    if (a) {
      sel.textContent = '';
      (a.calendars || []).forEach(function(c) { var o = document.createElement('option'); o.value = c.href; o.textContent = c.name; if (c.href === a.target) o.selected = true; sel.appendChild(o); });
    }
    var u = loadUser(), both = !!(a && u && u.calendar);
    document.getElementById('calWhereRow').hidden = !both;
    if (both) document.getElementById('calWhere').value = calWhere();
    document.getElementById('acalBlock').hidden = !a;
    renderAcal();
    /* another device may have connected it: ask the relay once */
    if (u && !a && acalChecked !== u.token) { acalChecked = u.token; acalApi('/me/apple').then(function(d) { if (d.connected) { acalStore(d); renderAcalAccount(); } }).catch(function() {}); }
  }
  var appleCalSheet = document.getElementById('appleCalSheet');
  document.getElementById('appleCalBtn').addEventListener('click', function() {
    if (acalInfo() && !acalInfo().needsReconnect) {
      if (!window.confirm('Disconnect Apple Calendar? Orbit deletes the saved app-specific password. Events it already added stay in your calendar.')) return;
      acalApi('/me/apple/disconnect', {}).catch(function() {}).then(function() { acalStore(null); acalState = { events: null, error: '' }; refreshAccountUi(); setStatusText(accountStatus, 'Apple Calendar disconnected.', 'ok'); });
      return;
    }
    setStatusText(document.getElementById('appleCalMsg'), '', '');
    document.getElementById('appleCalPw').value = '';
    openSheet(appleCalSheet);
    setTimeout(function() { var i = document.getElementById('appleCalId'); if (!i.value) i.focus(); }, 300);
  });
  document.getElementById('appleCalConnect').addEventListener('click', function() {
    var btn = this, msg = document.getElementById('appleCalMsg');
    var id = document.getElementById('appleCalId').value.trim(), pw = document.getElementById('appleCalPw').value.trim();
    if (!id || !pw) { setStatusText(msg, 'Fill in both fields.', 'error'); return; }
    btn.disabled = true; setStatusText(msg, 'Connecting to iCloud…', '');
    acalApi('/me/apple/connect', { appleId: id, password: pw }).then(function(d) {
      acalStore(d);
      var u = loadUser(); if (u && u.calendar) { u.calWhere = 'apple'; saveUser(u); }
      document.getElementById('appleCalPw').value = '';
      acalLoad(); refreshAccountUi(); nsCardify(accountSheet, ACC_LAYOUT); openSheet(accountSheet);
      setStatusText(accountStatus, 'Apple Calendar connected.', 'ok');
    }).catch(function(e) { setStatusText(msg, e.message, 'error'); }).then(function() { btn.disabled = false; });
  });
  document.getElementById('appleCalPw').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('appleCalConnect').click(); });
  document.getElementById('appleCalTarget').addEventListener('change', function() {
    var href = this.value;
    acalApi('/me/apple', { target: href }).then(function(d) { acalStore(d); showToast('Reminders now go to ' + ((d.calendars || []).filter(function(c) { return c.href === href; })[0] || {}).name); }).catch(function(e) { showToast(e.message); renderAcalAccount(); });
  });
  /* 1.99: Test connection: sign in, find calendars, write, read back, delete; every step shows for itself */
  var ACAL_STEPS = [['login', 'Sign in to iCloud'], ['calendars', 'Find your calendars'], ['write', 'Write a test event'], ['read', 'Read it back'], ['delete', 'Delete the test event']];
  document.getElementById('appleCalTestBtn').addEventListener('click', function() {
    var btn = this, list = document.getElementById('appleCalSteps'); btn.disabled = true; list.hidden = false; list.textContent = '';
    var rows = {};
    ACAL_STEPS.forEach(function(x) { var li = document.createElement('li'); li.className = 'ac-step'; li.dataset.state = 'wait'; var ic = document.createElement('span'); ic.className = 'ac-st-ic'; var tx = document.createElement('span'); tx.className = 'ac-st-tx'; tx.textContent = NS_I18N.t(x[1]); li.appendChild(ic); li.appendChild(tx); list.appendChild(li); rows[x[0]] = li; });
    acalApi('/me/apple/test', {}).then(function(d) {
      d.steps.forEach(function(st) {
        var li = rows[st.key]; if (!li) return; li.dataset.state = st.ok === true ? 'ok' : st.ok === false ? 'bad' : 'skip';
        if (st.ok === false) { var er = document.createElement('small'); er.className = 'ac-st-er'; er.textContent = NS_I18N.t(st.error || 'Something went wrong.'); li.querySelector('.ac-st-tx').appendChild(er); }
      });
      if (d.passed) showToast('Apple Calendar works');
      else if (d.revoked) acalNeedsReconnect();
    }).catch(function(e) {
      ACAL_STEPS.forEach(function(x, i) { rows[x[0]].dataset.state = i === 0 ? 'bad' : 'skip'; });
      var er = document.createElement('small'); er.className = 'ac-st-er'; er.textContent = NS_I18N.t(e.message || 'The relay did not answer.'); rows.login.querySelector('.ac-st-tx').appendChild(er);
    }).then(function() { btn.disabled = false; });
  });
  document.getElementById('calWhere').addEventListener('change', function() { var u = loadUser(); if (u) { u.calWhere = this.value; saveUser(u); } });
  document.getElementById('acalRefreshBtn').addEventListener('click', function() { acalLoad(); });
  /* both calendars refresh by themselves: on start, when the app comes back to the front,
     and every 15 minutes, never with a sign-in popup */
  var calAutoAt = 0;
  function calAutoRefresh(force) {
    if (!navigator.onLine || (!force && Date.now() - calAutoAt < 60000)) return;
    calAutoAt = Date.now();
    var u = loadUser();
    if (u && u.calendar && ((gAccess.token && Date.now() < gAccess.exp) || u.gOff)) gcalLoad(false).catch(function() {});
    if (acalInfo()) acalLoad();
  }
  setTimeout(function() { calAutoRefresh(true); }, 2500);
  setInterval(function() { if (!document.hidden) calAutoRefresh(true); }, 15 * 60000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) calAutoRefresh(false); });
  window.addEventListener('online', function() { calAutoRefresh(true); });
  async function acalInsert(rem) {
    var start = rem.start, end = rem.allDay ? rem.start + 86400000 : rem.start + (rem.rrule ? 15 : (rem.duration || 60)) * 60000;
    await acalApi('/me/apple/event', { id: gcalEventId(rem), title: rem.title, start: start, end: end, allDay: !!rem.allDay, tzOffset: new Date(start).getTimezoneOffset(), alarm: 10 });
    acalLoad();
    return true;
  }
  /* Google event ids may only use 0-9 and a-v (base32hex), 5+ characters. */
  function gcalEventId(rem) {
    var str = rem.id + '|' + rem.start, h1 = 5381, h2 = 52711;
    for (var i = 0; i < str.length; i++) { h1 = ((h1 << 5) + h1 + str.charCodeAt(i)) | 0; h2 = ((h2 << 5) ^ h2 ^ str.charCodeAt(i)) | 0; }
    return 'ns' + (h1 >>> 0).toString(32) + (h2 >>> 0).toString(32) + (str.length).toString(32);
  }

  refreshAccountUi();
  if (loadUser()) setTimeout(function() { gPrepare(userRelay()).catch(function() {}); }, 1500);
  /* getting started, the language question and What's new (1.5) */
  setTimeout(function() { if (window.NotesinoOnboard) window.NotesinoOnboard.start(); }, 900);

  function eduDelay(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

  /* a small QR code maker (byte mode, error correction M, versions 1-10),
     following the QR spec as laid out in Nayuki's reference implementation */
  function nsQr(text) {
    var bytes = Array.prototype.slice.call(new TextEncoder().encode(text));
    var ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
    function rawMods(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; } return r; }
    function dataCw(v) { return Math.floor(rawMods(v) / 8) - ECC[v] * BLK[v]; }
    var ver = 1; while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + bytes.length * 8 > dataCw(ver) * 8) ver++;
    if (ver > 10) return null;
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(function(b) { put(b, 8); });
    var cap = dataCw(ver) * 8;
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = []; for (var i = 0; i < bits.length; i += 8) { var v8 = 0; for (var k = 0; k < 8; k++) v8 = (v8 << 1) | bits[i + k]; data.push(v8); }
    function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
    function divisor(deg) { var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1); var root = 1; for (var i2 = 0; i2 < deg; i2++) { for (var j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 0x02); } return r; }
    function rem(d, dv) { var r = dv.map(function() { return 0; }); d.forEach(function(b) { var f = b ^ r.shift(); r.push(0); dv.forEach(function(c, i) { r[i] ^= mul(c, f); }); }); return r; }
    var nb = BLK[ver], eccLen = ECC[ver], raw = Math.floor(rawMods(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
    var dv = divisor(eccLen), blocks = [];
    for (var b = 0, at = 0; b < nb; b++) { var dat = data.slice(at, at + shortLen - eccLen + (b < nShort ? 0 : 1)); at += dat.length; var e = rem(dat, dv); if (b < nShort) dat.push(0); blocks.push(dat.concat(e)); }
    var all = []; for (var i3 = 0; i3 < blocks[0].length; i3++) blocks.forEach(function(bl, j) { if (i3 !== shortLen - eccLen || j >= nShort) all.push(bl[i3]); });
    var size = ver * 4 + 17, mods = [], fn = [];
    for (var y = 0; y < size; y++) { mods.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, d) { mods[y][x] = d; fn[y][x] = true; }
    for (var t = 0; t < size; t++) { setF(6, t, t % 2 === 0); setF(t, 6, t % 2 === 0); }
    function finder(cx, cy) { for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy; if (xx >= 0 && xx < size && yy >= 0 && yy < size) setF(xx, yy, dist !== 2 && dist !== 4); } }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver > 1) {
      var na = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, pos = [6];
      for (var p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
      pos.forEach(function(ay, ii) { pos.forEach(function(ax, jj) { if ((ii === 0 && jj === 0) || (ii === 0 && jj === pos.length - 1) || (ii === pos.length - 1 && jj === 0)) return; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }); });
    }
    function drawFormat(mask) {
      var d = (0 << 3) | mask, r = d; for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var fb = ((d << 10) | r) ^ 0x5412, bit = function(i) { return ((fb >>> i) & 1) !== 0; };
      for (var i1 = 0; i1 <= 5; i1++) setF(8, i1, bit(i1));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (var i2 = 9; i2 < 15; i2++) setF(14 - i2, 8, bit(i2));
      for (var i3 = 0; i3 < 8; i3++) setF(size - 1 - i3, 8, bit(i3));
      for (var i4 = 8; i4 < 15; i4++) setF(8, size - 15 + i4, bit(i4));
      setF(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) { var r7 = ver; for (var i7 = 0; i7 < 12; i7++) r7 = (r7 << 1) ^ ((r7 >>> 11) * 0x1F25); var vb = (ver << 12) | r7; for (var i8 = 0; i8 < 18; i8++) { var bt = ((vb >>> i8) & 1) !== 0, a = size - 11 + i8 % 3, c = Math.floor(i8 / 3); setF(a, c, bt); setF(c, a, bt); } }
    var bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j2 = 0; j2 < 2; j2++) {
        var x = right - j2, up = ((right + 1) & 2) === 0, yy2 = up ? size - 1 - vert : vert;
        if (!fn[yy2][x] && bi < all.length * 8) { mods[yy2][x] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
      }
    }
    for (var yy3 = 0; yy3 < size; yy3++) for (var xx3 = 0; xx3 < size; xx3++) if (!fn[yy3][xx3] && (xx3 + yy3) % 2 === 0) mods[yy3][xx3] = !mods[yy3][xx3];
    return { size: size, mods: mods };
  }
  function nsQrSvg(text) {
    var q = nsQr(text); if (!q) return '';
    var d = '', n = q.size + 8;
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.mods[y][x]) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + n + '" height="' + n + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  /* 1.75: sign in by scanning a QR code with the EduPage app (no password needed) */
  var eduQrState = { id: '', timer: 0, started: 0, gen: 0 };
  var eduQrView = document.getElementById('eduQrView'), eduQrBox = document.getElementById('eduQrBox'), eduQrStatus = document.getElementById('eduQrStatus');
  var eduQrNew = document.getElementById('eduQrNew'), eduQrApp = document.getElementById('eduQrApp');
  function eduQrStop() { clearTimeout(eduQrState.timer); eduQrState.gen++; eduQrState.id = ''; }
  function eduQrShow(on) {
    if (!eduQrView) return;
    eduQrView.hidden = !on;
    if (!on) eduQrStop();
    refreshEduSheet();
  }
  function eduQrRelay() { return sanitizeRelayUrl(edupageRelayInput.value) || eduKnownRelay(); }
  async function eduQrStart() {
    eduQrStop(); var gen = eduQrState.gen;
    eduQrNew.hidden = true; eduQrApp.hidden = true; eduQrBox.className = 'edu-qr-box wait'; eduQrBox.innerHTML = '';
    eduQrStatus.className = 'sheet-status'; eduQrStatus.textContent = '';
    try {
      var res = await fetch(eduQrRelay() + '/qr/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subdomain: edupageSubdomainInput.value.trim().toLowerCase() }) });
      var data = await res.json().catch(function() { return null; });
      if (gen !== eduQrState.gen) return;
      if (!res.ok || !data || !data.ok) throw Object.assign(new Error((data && data.error) || 'The relay answered with an error.'), { step: data && data.step });
      eduQrBox.className = 'edu-qr-box'; eduQrBox.innerHTML = nsQrSvg(data.qr);
      eduQrApp.href = data.qr; eduQrApp.hidden = false;
      eduQrStatus.textContent = 'Waiting for the EduPage app…';
      eduQrState.id = data.id; eduQrState.started = Date.now();
      eduQrState.timer = setTimeout(function() { eduQrPoll(gen); }, 2000);
    } catch (e) {
      if (gen !== eduQrState.gen) return;
      eduQrBox.className = 'edu-qr-box'; eduQrStatus.className = 'sheet-status error'; eduQrStatus.textContent = e.step === 'qr-unavailable' ? 'EduPage does not offer QR sign-in for this school right now.' : eduErrorText(e); eduQrNew.hidden = false;
    }
  }
  async function eduQrPoll(gen) {
    if (gen !== eduQrState.gen || !eduQrState.id) return;
    if (!ttEdupageSheet.classList.contains('open') || eduQrView.hidden) { eduQrStop(); return; }
    if (Date.now() - eduQrState.started > 5 * 60 * 1000) { eduQrExpired('This QR code has expired. Show a new one.'); return; }
    var data = null, res = null;
    try {
      res = await fetch(eduQrRelay() + '/qr/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: eduQrState.id, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), label: 'QR' }) });
      data = await res.json().catch(function() { return null; });
    } catch (e) {}
    if (gen !== eduQrState.gen) return;
    if (data && data.ok && data.token) {
      eduQrStop(); eduQrBox.className = 'edu-qr-box done'; eduQrBox.textContent = '✓'; eduQrApp.hidden = true;
      eduQrStatus.className = 'sheet-status ok'; eduQrStatus.textContent = 'Signed in. Fetching your timetable…';
      await eduFinishConnect(eduQrRelay(), data, data.subdomain, data.username, eduQrStatus);
      return;
    }
    if (data && data.ok === false && data.step === 'qr-expired') { eduQrExpired(data.error); return; }
    eduQrState.timer = setTimeout(function() { eduQrPoll(gen); }, 2000);
  }
  function eduQrExpired(msg) {
    eduQrStop(); eduQrBox.classList.add('old'); eduQrApp.hidden = true;
    eduQrStatus.className = 'sheet-status error'; eduQrStatus.textContent = msg || 'This QR code has expired. Show a new one.'; eduQrNew.hidden = false;
  }
  document.getElementById('eduQrBtn').addEventListener('click', function() { eduQrShow(true); eduQrStart(); });
  eduQrNew.addEventListener('click', eduQrStart);
  document.getElementById('eduQrBack').addEventListener('click', function() { eduQrShow(false); });
  window.NotesinoEduQr = function() { eduRelogin = !!loadEduConn(); openSheet(ttEdupageSheet); eduQrShow(true); eduQrStart(); };

  /* after either sign-in: keep the device token, wait for the first timetable, show it */
  async function eduFinishConnect(relayUrl, data, subdomain, username, statusEl) {
    eduRelogin = false;
    saveEduConn({ relayUrl: relayUrl, token: data.token, subdomain: subdomain, username: username, connectedAt: Date.now() });
    try { localStorage.setItem(EDU_RELAY_HINT_KEY, relayUrl); } catch (err) {}
    saveEduMeta({ subdomain: subdomain, username: username });
    refreshSyncChip('busy');
    statusEl.textContent = 'Connected. Fetching your timetable…';
    var ready = null;
    for (var i = 0; i < 20 && !ready; i++) {
      await eduDelay(i === 0 ? 1200 : 2500);
      try { var t = await eduApi('/timetable'); if (!t.pending) ready = t; } catch (e) {}
    }
    eduQrShow(false);
    refreshEduSheet();
    if (!ready) {
      eduSyncStatus.textContent = 'Still fetching — it will appear here shortly.';
      refreshSyncChip();
      return;
    }
    eduBusy = false;
    await eduSync('cache');
    closeSheets();
  }

  edupageConnectBtn.closest('form').addEventListener('submit', async function(e) {
    e.preventDefault();
    var hIn = document.getElementById('eduHandleInput');
    if (hIn && !document.getElementById('eduHandleRow').hidden && hIn.value.trim() && window.NotesinoProfile) {
      window.NotesinoProfile.claimHandle(hIn.value).then(function(h) { document.getElementById('eduHandleRow').hidden = true; showToast('You are @' + h); }).catch(function(err) { showToast('Username: ' + err.message); });
    }
    var relayUrl = sanitizeRelayUrl(edupageRelayInput.value);
    var subdomain = edupageSubdomainInput.value.trim().toLowerCase();
    var username = edupageUsernameInput.value.trim();
    var password = edupagePasswordInput.value;
    if (!relayUrl) { document.getElementById('eduRelayRow').style.display = 'block'; }
    if (!relayUrl || !subdomain || !username || !password) {
      eduConnectStatus.textContent = !relayUrl ? 'Enter the relay URL.' : 'Enter your school subdomain, username and password.';
      eduConnectStatus.className = 'sheet-status error';
      return;
    }
    edupageConnectBtn.disabled = true;
    eduConnectStatus.className = 'sheet-status';
    eduConnectStatus.textContent = 'Logging in to EduPage…';
    try {
      var res = await fetch(relayUrl + '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subdomain: subdomain, username: username, password: password, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') })
      });
      var data = await res.json().catch(function() { return null; });
      if (!res.ok || !data || data.ok === false) {
        var ex = new Error((data && data.error) || ('The relay answered with an error (' + res.status + ').'));
        ex.step = data && data.step;
        throw ex;
      }
      edupagePasswordInput.value = '';
      await eduFinishConnect(relayUrl, data, subdomain, username, eduConnectStatus);
    } catch (err) {
      eduConnectStatus.textContent = eduErrorText(err);
      eduConnectStatus.className = 'sheet-status error';
      refreshSyncChip();
    } finally {
      edupageConnectBtn.disabled = false;
    }
  });

  edupageSyncBtn.addEventListener('click', function() { eduSync('refresh'); });
  document.getElementById('eduCopyWidgetBtn').addEventListener('click', function() {
    var conn = loadEduConn();
    if (!conn) return;
    var code = (typeof widgetCodeCached === 'function' && widgetCodeCached()) || btoa(JSON.stringify({ r: conn.relayUrl, t: conn.token }));
    function done(ok) {
      eduSyncStatus.textContent = ok ? 'Widget code copied.' : 'Could not copy automatically -- select the code below and copy it.';
      eduSyncStatus.className = 'sheet-status' + (ok ? ' ok' : ' error');
      if (!ok) eduDiag.textContent = code;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function() { done(true); }, function() { done(false); });
    else done(false);
  });
  edupageDisconnectBtn.addEventListener('click', async function() {
    try { await eduApi('/auth/logout', { method: 'POST', body: {} }); } catch (err) {}
    clearEduConn();
    saveEduMeta({});
    showSyncNote('');
    refreshSyncChip();
    refreshEduSheet();
  });
  function eduSetThisWeek(letter) {
    if (!eduLastWeeks) return;
    var w1 = parseLocalDate(eduLastWeeks.w1);
    timetable.rotation.anchorDate = isoDateLocal(letter === 'A' ? w1 : new Date(w1.getFullYear(), w1.getMonth(), w1.getDate() - 7));
    eduSync('cache');
  }
  eduThisWeekA.addEventListener('click', function() { eduSetThisWeek('A'); });
  eduThisWeekB.addEventListener('click', function() { eduSetThisWeek('B'); });

  ttSyncChip.addEventListener('click', function() {
    if (!loadEduConn()) { eduRelogin = false; eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet); return; }
    eduSync('refresh');
  });
  ttSyncNote.addEventListener('click', function(e) {
    if (e.target.closest('a')) return;
    if (e.target.closest('[data-relogin]')) { eduOpenRelogin(); return; }
    if (e.target.closest('[data-qr]')) { window.NotesinoEduQr(); return; }
    if (ttSyncNote.classList.contains('relogin')) return;
    eduSync('refresh');
  });
  ttEdupageBtn.addEventListener('click', function() { eduRelogin = false; eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet); });

  function eduInit() {
    refreshSyncChip();
    if (loadEduConn()) eduSync('cache');
    setInterval(function() { if (loadEduConn() && !document.hidden) eduSync('cache'); }, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', function() {
      var meta = loadEduMeta();
      if (!document.hidden && loadEduConn() && (!meta.updatedAt || Date.now() - meta.updatedAt > 5 * 60 * 1000)) eduSync('cache');
    });
  }

  var ICS_DAY_CODE = { Mon: 'MO', Tue: 'TU', Wed: 'WE', Thu: 'TH', Fri: 'FR', Sat: 'SA', Sun: 'SU' };

  function icsPad(n) { return n < 10 ? '0' + n : '' + n; }

  function icsDateTime(date, hh, mm) {
    return date.getFullYear() + icsPad(date.getMonth() + 1) + icsPad(date.getDate()) +
      'T' + icsPad(hh) + icsPad(mm) + '00';
  }

  function parseLocalDate(dateStr) {
    var parts = (dateStr || '').split('-');
    if (parts.length !== 3) return null;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function firstOccurrenceOnOrAfter(startDate, targetWeekday) {
    var d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    var diff = (targetWeekday - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + diff);
    return d;
  }

  function icsEscape(text) {
    return (text || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function generateICS() {
    var start = parseLocalDate(termSettings.startDate) || new Date();
    var end = parseLocalDate(termSettings.endDate);
    if (!end || end < start) {
      end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 16 * 7);
    }

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Notesino//Timetable//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Orbit Timetable'
    ];

    function emitEvent(week, dIdx, pIdx, jsWeekday, byDay, entry, period, firstDate, intervalWeeks) {
      var subjectText = entry && entry.subject ? stripTagsForSearch(entry.subject).trim() : '';
      if (!entry || entry.free || !subjectText) return;
      if (firstDate > end) return;

      var startParts = (period.start || '00:00').split(':');
      var endParts = (period.end || '00:00').split(':');
      var startHH = Number(startParts[0]) || 0, startMM = Number(startParts[1]) || 0;
      var endHH = Number(endParts[0]) || 0, endMM = Number(endParts[1]) || 0;

      var dtstart = icsDateTime(firstDate, startHH, startMM);
      var dtend = icsDateTime(firstDate, endHH, endMM);
      var untilDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      var until = icsDateTime(untilDate, startHH, startMM);

      var exdates = termSettings.exceptions
        .map(function(exc) { return parseLocalDate(exc.date); })
        .filter(function(d) {
          if (!d || d < start || d > end || d.getDay() !== jsWeekday) return false;
          return !week || weekLetterForDate(d) === week;
        })
        .map(function(d) { return icsDateTime(d, startHH, startMM); });

      var uidSuffix = week ? ('-' + week) : '';
      lines.push('BEGIN:VEVENT');
      lines.push('UID:tt-' + dIdx + '-' + pIdx + uidSuffix + '@notesino.local');
      lines.push('DTSTART:' + dtstart);
      lines.push('DTEND:' + dtend);
      lines.push('RRULE:FREQ=WEEKLY;INTERVAL=' + intervalWeeks + ';BYDAY=' + byDay + ';UNTIL=' + until);
      if (exdates.length) lines.push('EXDATE:' + exdates.join(','));
      lines.push('SUMMARY:' + icsEscape(subjectText));
      if (entry.room) lines.push('LOCATION:' + icsEscape(entry.room));
      if (entry.teacher) lines.push('DESCRIPTION:' + icsEscape('Teacher: ' + entry.teacher));
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + icsEscape(subjectText) + ' starts soon');
      lines.push('TRIGGER:-PT10M');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    }

    timetable.days.forEach(function(dayCode, dIdx) {
      var jsWeekday = JS_DAY_TO_CODE.indexOf(dayCode);
      if (jsWeekday === -1) return;
      var byDay = ICS_DAY_CODE[dayCode];
      if (!byDay) return;

      timetable.periods.forEach(function(period, pIdx) {
        var firstDateBase = firstOccurrenceOnOrAfter(start, jsWeekday);
        if (firstDateBase > end) return;

        if (!timetable.rotation.enabled) {
          var entry = timetable.cells[ttKey(dIdx, pIdx)];
          emitEvent(null, dIdx, pIdx, jsWeekday, byDay, entry, period, firstDateBase, 1);
          return;
        }

        ['A', 'B'].forEach(function(week) {
          var weekEntry = ttCellsForWeek(week)[ttKey(dIdx, pIdx)];
          if (!weekEntry) return;
          var firstDate = firstDateBase;
          if (weekLetterForDate(firstDate) !== week) {
            firstDate = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate() + 7);
          }
          emitEvent(week, dIdx, pIdx, jsWeekday, byDay, weekEntry, period, firstDate, 2);
        });
      });
    });

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  document.getElementById('downloadIcsBtn').addEventListener('click', function() {
    var ics = generateICS();
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'notesino-timetable.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    ttCalendarPanel.classList.remove('open');
  });

