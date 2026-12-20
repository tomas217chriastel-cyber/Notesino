/** The EduPage connection (log in once per device) and EduPage messages turned into reminders.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- EduPage connection (log in once per device) ----------
     Logging in happens once, on the relay: it verifies the login with EduPage,
     keeps the password encrypted on its side, and hands this device a random
     token. After that the relay keeps the timetable fresh in the cloud and
     every device just reads the cached result with that token -- the password
     is never stored in the browser. */
  var EDU_CONN_KEY = 'notesino_edupage_v2';
  var EDU_META_KEY = 'notesino_edupage_meta_v1';
  var EDU_RELAY_HINT_KEY = 'notesino_relay_hint_v1';
  /* The relay this app is deployed with, so nobody has to type an address. */
  var EDU_DEFAULT_RELAY = 'https://notesino-edupage-relay.tomas217-notes.workers.dev';
  var LEGACY_EDU_KEY = 'claude_workspace_edupage_prefs_v1';

  var ttSyncChip = document.getElementById('ttSyncChip');
  var ttSyncNote = document.getElementById('ttSyncNote');
  var ttEdupageBtn = document.getElementById('ttEdupageBtn');
  var ttEdupageSheet = document.getElementById('ttEdupageSheet');
  var eduConnectView = document.getElementById('eduConnectView');
  var eduConnectedView = document.getElementById('eduConnectedView');
  var eduConnectStatus = document.getElementById('eduConnectStatus');
  var eduSyncStatus = document.getElementById('eduSyncStatus');
  var eduAccount = document.getElementById('eduAccount');
  var eduDiag = document.getElementById('eduDiag');
  var eduWeekRow = document.getElementById('eduWeekRow');
  var eduThisWeekA = document.getElementById('eduThisWeekA');
  var eduThisWeekB = document.getElementById('eduThisWeekB');
  var edupageRelayInput = document.getElementById('edupageRelayInput');
  var edupageSubdomainInput = document.getElementById('edupageSubdomainInput');
  var edupageUsernameInput = document.getElementById('edupageUsernameInput');
  var edupagePasswordInput = document.getElementById('edupagePasswordInput');
  var edupageConnectBtn = document.getElementById('edupageConnectBtn');
  var edupageSyncBtn = document.getElementById('edupageSyncBtn');
  var edupageDisconnectBtn = document.getElementById('edupageDisconnectBtn');
  var eduBusy = false;
  var eduLastWeeks = null;

  function isoDateLocal(d) { return d.getFullYear() + '-' + icsPad(d.getMonth() + 1) + '-' + icsPad(d.getDate()); }

  /* Keeps only the "https://host..." part of whatever was typed/pasted, so a
     stray label in front of the URL can't turn every request into an
     invalid URL (fetch() reports that as a bare "Failed to fetch"). */
  function sanitizeRelayUrl(raw) {
    var s = (raw || '').trim();
    var m = s.match(/https?:\/\/.*/);
    if (m) s = m[0];
    return s.replace(/\/+$/, '');
  }

  function loadEduConn() {
    try {
      var c = JSON.parse(localStorage.getItem(EDU_CONN_KEY) || 'null');
      return c && c.token && c.relayUrl ? c : null;
    } catch (err) { return null; }
  }
  function saveEduConn(c) { try { localStorage.setItem(EDU_CONN_KEY, JSON.stringify(c)); } catch (err) {} paintEduStatus(); }
  function clearEduConn() { try { localStorage.removeItem(EDU_CONN_KEY); } catch (err) {} paintEduStatus(); }
  /* 1.81: one answer to "is EduPage connected?" for Settings, the EduPage window and the Me tiles */
  function eduStatusText() { var c = loadEduConn(); return c ? c.username + ' · ' + c.subdomain + '.edupage.org' : 'Not connected'; }
  function paintEduStatus() {
    var a = document.getElementById('setEduStatus'); if (a) a.textContent = eduStatusText();
    var b = document.getElementById('eduAccount'); if (b && loadEduConn()) b.textContent = eduStatusText();
  }
  paintEduStatus();
  function loadEduMeta() { try { return JSON.parse(localStorage.getItem(EDU_META_KEY) || 'null') || {}; } catch (err) { return {}; } }
  function saveEduMeta(m) { try { localStorage.setItem(EDU_META_KEY, JSON.stringify(m)); } catch (err) {} }

  /* The old panel kept the password in localStorage. Drop it (and keep just
     the relay URL, so the connect form can be pre-filled). */
  (function migrateLegacyEduPrefs() {
    try {
      var raw = localStorage.getItem(LEGACY_EDU_KEY);
      if (!raw) return;
      var old = JSON.parse(raw);
      if (old && old.relayUrl && !localStorage.getItem(EDU_RELAY_HINT_KEY)) {
        localStorage.setItem(EDU_RELAY_HINT_KEY, sanitizeRelayUrl(old.relayUrl));
      }
      localStorage.removeItem(LEGACY_EDU_KEY);
    } catch (err) {}
  })();

  function eduKnownRelay() {
    var conn = loadEduConn();
    if (conn) return conn.relayUrl;
    try { return localStorage.getItem(EDU_RELAY_HINT_KEY) || EDU_DEFAULT_RELAY; } catch (err) { return EDU_DEFAULT_RELAY; }
  }

  var EDU_STEP_TEXT = {
    'bad-credentials': 'EduPage rejected that username or password.',
    'login-rejected': 'EduPage did not accept the sign-in right now. Try again in a few minutes.',
    'login-unavailable': 'EduPage did not accept the sign-in right now. Try again in a few minutes.',
    'timeout': 'EduPage is taking too long to answer. Try again in a moment.',
    'session-ended': 'The EduPage sign-in from the QR code has ended. Scan a new QR code.',
    'qr-expired': 'This QR code has expired. Show a new one.',
    'captcha-required': 'EduPage is asking for a captcha. Log in once on the EduPage website, then try again.',
    'two-factor-required': 'This account has two-factor login, which the relay cannot complete.',
    'unauthorized': 'This device is signed out. Connect EduPage again.',
    'auth-pending': 'Checking your EduPage sign-in… try again in a minute.',
    'login-wait': 'Too many tries. Wait 30 minutes so EduPage does not lock your account, and check the password on the EduPage website first.',
    'login-paused': 'EduPage did not accept the last sign-in, so Orbit waits a while before trying again.',
    'login-budget': 'Orbit signed in to EduPage recently and shows the saved data for now, so your account stays safe.',
    'request-fields': 'Enter your school subdomain, username and password.'
  };
  function eduErrorText(err) {
    var step = err && err.step;
    if (step && EDU_STEP_TEXT[step]) return EDU_STEP_TEXT[step];
    var msg = (err && err.message) ? err.message : String(err);
    return step ? (msg + ' (' + step + ')') : msg;
  }

  /* Attachments come through the relay with the person's EduPage session. Open shows
     the file in a new tab; Print loads it into a hidden frame and prints it (where the
     browser can't, it opens the file so the phone's viewer can print). */
  var eduFileUrls = {}, eduFileBlobs = {};
  async function eduFileBlob(f) {
    if (eduFileBlobs[f.path]) return eduFileBlobs[f.path];
    var conn = loadEduConn(); if (!conn) throw new Error('Connect EduPage first.');
    var res = await fetch(conn.relayUrl + '/edu/file?p=' + encodeURIComponent(f.path), { headers: { 'Authorization': 'Bearer ' + conn.token }, cache: 'no-store' });
    if (!res.ok) { var j = null; try { j = await res.json(); } catch (e) {} throw new Error((j && j.error) || ('HTTP ' + res.status)); }
    return (eduFileBlobs[f.path] = await res.blob());
  }
  async function eduFileBlobUrl(f) {
    if (eduFileUrls[f.path]) return eduFileUrls[f.path];
    return (eduFileUrls[f.path] = URL.createObjectURL(await eduFileBlob(f)));
  }
  window.NotesinoEduFile = async function(f, how, btn) {
    var win = null, nat = window.NotesinoNative && window.NotesinoNative.openFile ? window.NotesinoNative : null;
    if (how === 'open' && !nat) { try { win = window.open('', '_blank'); } catch (e) {} }
    if (btn) btn.classList.add('busy');
    try {
      if (nat) {
        /* Android app: the file goes to the phone's viewer, a PDF straight to Android printing */
        var bl = await eduFileBlob(f);
        var b64 = await new Promise(function(ok, no) { var r = new FileReader(); r.onload = function() { ok(String(r.result).split(',')[1] || ''); }; r.onerror = no; r.readAsDataURL(bl); });
        if (!nat.openFile(b64, f.name || 'file', bl.type || 'application/octet-stream', how)) throw new Error('No app can open this file.');
        return;
      }
      var u = await eduFileBlobUrl(f);
      if (how === 'open') { if (win && !win.closed) win.location.href = u; else { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.name || 'file'; document.body.appendChild(a); a.click(); a.remove(); } return; }
      var fr = document.getElementById('eduPrintFrame');
      if (fr) fr.remove();
      fr = document.createElement('iframe'); fr.id = 'eduPrintFrame'; fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
      var printed = false;
      fr.onload = function() { if (printed) return; printed = true; setTimeout(function() { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.open(u, '_blank'); } }, 300); };
      fr.src = u; document.body.appendChild(fr);
      setTimeout(function() { if (!printed) { printed = true; window.open(u, '_blank'); } }, 6000);
    } catch (err) {
      if (win && !win.closed) win.close();
      showToast((window.NS_I18N ? NS_I18N.t('Could not get the file') : 'Could not get the file') + ': ' + ((err && err.message) || err));
    } finally { if (btn) btn.classList.remove('busy'); }
  };
  async function eduApi(path, opts) {
    opts = opts || {};
    var conn = loadEduConn();
    if (!conn) { var e0 = new Error('Not connected'); e0.step = 'unauthorized'; throw e0; }
    var headers = { 'Authorization': 'Bearer ' + conn.token };
    if (opts.body) headers['Content-Type'] = 'application/json';
    var ac = window.AbortController ? new AbortController() : null;
    var acT = ac ? setTimeout(function() { ac.abort(); }, opts.timeout || 60000) : 0;
    var res;
    try {
      res = await fetch(conn.relayUrl + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ac ? ac.signal : undefined
      });
    } catch (fe) {
      var e3 = new Error(fe && fe.name === 'AbortError' ? 'EduPage is taking too long to answer.' : 'No connection to the relay.');
      e3.step = fe && fe.name === 'AbortError' ? 'timeout' : 'offline';
      throw e3;
    } finally { clearTimeout(acT); }
    var data = await res.json().catch(function() { return null; });
    if (res.status === 401) {
      /* 2.0.2: one "not logged in" answer is not enough to drop the connection. The relay's storage can
         answer from a copy up to a minute old, so a token made a moment ago (or one read from a stale
         copy) is rejected for a while even though it is fine. That used to delete the connection right
         after "Connect", so the same password seemed not to work. Now it is only dropped when the relay
         keeps saying no for 3 minutes, and never in the first 10 minutes after connecting. */
      var cur = loadEduConn(), now = Date.now();
      if (cur && cur.token === conn.token) {
        if (!cur.unauthAt) { cur.unauthAt = now; saveEduConn(cur); }
        var young = now - (cur.connectedAt || 0) < 10 * 60000, lasting = now - cur.unauthAt > 3 * 60000;
        if (!young && lasting) { clearEduConn(); refreshSyncChip(); var e1 = new Error('This device is signed out.'); e1.step = 'unauthorized'; throw e1; }
      }
      var eW = new Error('Checking your EduPage sign-in…'); eW.step = 'auth-pending'; throw eW;
    }
    if (conn.unauthAt) { var okC = loadEduConn(); if (okC && okC.token === conn.token && okC.unauthAt) { delete okC.unauthAt; saveEduConn(okC); } }
    if (!res.ok || !data || data.ok === false) {
      var e2 = new Error((data && data.error) || ('The relay answered with an error (' + res.status + ').'));
      e2.step = data && data.step;
      throw e2;
    }
    return data;
  }

  function eduFormatTime(ts) {
    var d = new Date(ts);
    var hm = icsPad(d.getHours()) + ':' + icsPad(d.getMinutes());
    return d.toDateString() === new Date().toDateString() ? hm : (d.getDate() + '.' + (d.getMonth() + 1) + '. ' + hm);
  }

  function refreshSyncChip(state) {
    if (window.nsCloudEdu) window.nsCloudEdu(state);
    var conn = loadEduConn();
    var meta = loadEduMeta();
    ttSyncChip.classList.remove('off', 'busy', 'error');
    if (!conn) {
      ttSyncChip.classList.add('off');
      ttSyncChip.textContent = 'Connect EduPage';
      return;
    }
    if (state === 'busy') { ttSyncChip.classList.add('busy'); ttSyncChip.textContent = 'Syncing…'; return; }
    if (state === 'error') { ttSyncChip.classList.add('error'); ttSyncChip.textContent = 'Sync failed · retry'; return; }
    ttSyncChip.textContent = meta.updatedAt ? ('↻ Synced ' + eduFormatTime(meta.updatedAt)) : '↻ Sync';
  }

  function showSyncNote(text, relogin) {
    ttSyncNote.textContent = text || '';
    ttSyncNote.style.display = text ? 'block' : 'none';
    ttSyncNote.classList.toggle('relogin', !!relogin);
    if (text && relogin) {
      var acts = document.createElement('div'); acts.className = 'tt-sync-note-acts';
      var go = document.createElement('button'); go.type = 'button'; go.className = 'go'; go.textContent = 'Sign in again'; go.setAttribute('data-relogin', '1');
      var fg = document.createElement('a'); fg.className = 'alt'; fg.textContent = 'Forgot password?'; fg.target = '_blank'; fg.rel = 'noopener'; fg.href = eduForgotUrl();
      var qr = document.createElement('button'); qr.type = 'button'; qr.className = 'alt'; qr.textContent = 'QR code'; qr.setAttribute('data-qr', '1');
      acts.appendChild(go); acts.appendChild(qr); acts.appendChild(fg); ttSyncNote.appendChild(acts);
    }
  }
  function eduForgotUrl() {
    var sub = (loadEduConn() || {}).subdomain || loadEduMeta().subdomain || '';
    return /^[a-z0-9-]{1,60}$/.test(sub) ? 'https://' + sub + '.edupage.org/login/?cmd=MainLogin' : 'https://www.edupage.org/';
  }
  /* the password stopped working: the same sheet, already filled in, cursor on the password */
  var eduRelogin = false;
  function eduOpenRelogin() {
    eduRelogin = true;
    eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet);
    setTimeout(function() { try { edupagePasswordInput.focus(); } catch (e) {} }, 350);
  }
  window.NotesinoEduRelogin = eduOpenRelogin;

  /* Week A/B: the letter of any Monday follows from one stored anchor date
     (kept across syncs, so A stays A), not from which week happens to be
     "this week" when a sync runs. */
  function ttLetterForMonday(monday) {
    var anchor = parseLocalDate(timetable.rotation.anchorDate);
    if (!anchor) return 'A';
    var diff = Math.round((startOfWeekMonday(monday) - startOfWeekMonday(anchor)) / (7 * 86400000));
    return (((diff % 2) + 2) % 2) === 0 ? 'A' : 'B';
  }

  /* names from EduPage: one clean line, and the few entries the school itself misspells in a known way */
  var EDU_FIXES = { 'Triednicka hodina': 'Triednická hodina' };
  function eduFix(x) { var t = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); return EDU_FIXES[t] || t; }
  function eduJoinUnique(a, b, sep) {
    if (!b) return a;
    if (!a) return b;
    return a.split(sep).indexOf(b) === -1 ? a + sep + b : a;
  }

  function applyServerTimetable(data) {
    var periods = (data.periods || []).map(function(p) { return { num: String(p.num), start: p.start || '', end: p.end || '' }; });
    if (!periods.length || !data.weeks || !data.weeks.w1) return 'EduPage returned no timetable.';

    var oldColors = {};
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        var c = m[k];
        var n = c && c.color ? ttPlainText(c.subject).toLowerCase() : '';
        if (n) oldColors[n] = c.color;
      });
    });

    var days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    ['Sat', 'Sun'].forEach(function(c) { if (timetable.days.indexOf(c) !== -1) days.push(c); });
    timetable.days = days;
    timetable.periods = periods;
    if (!timetable.rotation.anchorDate) timetable.rotation.anchorDate = data.weeks.w1;

    var w1 = parseLocalDate(data.weeks.w1);
    var w2 = new Date(w1.getFullYear(), w1.getMonth(), w1.getDate() + 7);
    var maps = { A: {}, B: {} };
    var firstLetter = ttLetterForMonday(w1);
    var lessonCount = 0;
    [w1, w2].forEach(function(monday) {
      var map = maps[ttLetterForMonday(monday)];
      for (var off = 0; off < 7; off++) {
        var dIdx = days.indexOf(DAY_ORDER[off]);
        if (dIdx === -1) continue;
        var iso = isoDateLocal(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + off));
        (data.days[iso] || []).forEach(function(l) {
          var key = ttKey(dIdx, l.periodIdx);
          var cur = map[key];
          if (!cur) {
            cur = { subject: escapeHtmlForSearch(eduFix(l.subject)), short: eduFix(l.short), room: eduFix(l.room), teacher: eduFix(l.teacher), group: eduFix(l.group), free: false, cancelled: !!l.cancelled };
            if (l.span > 1) cur.span = l.span;
            map[key] = cur;
            if (monday === w1) lessonCount++;
          } else {
            cur.subject = eduJoinUnique(cur.subject, escapeHtmlForSearch(eduFix(l.subject)), ' / ');
            cur.short = eduJoinUnique(cur.short, eduFix(l.short), '/');
            cur.room = eduJoinUnique(cur.room, eduFix(l.room), ', ');
            cur.teacher = eduJoinUnique(cur.teacher, eduFix(l.teacher), ', ');
            cur.group = eduJoinUnique(cur.group, eduFix(l.group), ', ');
            cur.cancelled = cur.cancelled && !!l.cancelled;
            if (l.span > (cur.span || 1)) cur.span = l.span;
          }
        });
      }
    });

    var anyDifference = false;
    var seen = {};
    Object.keys(maps.A).concat(Object.keys(maps.B)).forEach(function(k) {
      if (seen[k]) return;
      seen[k] = true;
      var a = maps.A[k], b = maps.B[k];
      if (ttPlainText(a && a.subject) !== ttPlainText(b && b.subject)) anyDifference = true;
    });

    [maps.A, maps.B].forEach(function(m) {
      Object.keys(m).forEach(function(k) {
        var n = ttPlainText(m[k].subject).toLowerCase();
        if (oldColors[n]) m[k].color = oldColors[n];
      });
    });

    if (anyDifference) {
      timetable.cells = maps.A;
      timetable.cellsB = maps.B;
      timetable.rotation.enabled = true;
    } else {
      timetable.cells = maps[firstLetter];
      timetable.cellsB = {};
      timetable.rotation.enabled = false;
    }

    eduLastWeeks = { w1: data.weeks.w1, firstLetter: firstLetter };
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
    return 'Synced ' + lessonCount + ' lessons this week' + (anyDifference ? ', alternating Week A/B' : '') + '.';
  }

  /* 2.0: what EduPage says about lunch, raw, so a school that still looks wrong can be checked from one screenshot */
  function lunchDiagText() {
    var c = typeof lunchLoad === 'function' ? lunchLoad() : null; if (!c || !c.days || !c.days.length) return '';
    return '\nLunch: ' + c.days.slice(0, 5).map(function(d) { var m = d.meals[0] || {}; return d.date.slice(5) + ' ' + (m.ordered || (m.off ? 'off' : '-')) + (m.st ? '/' + m.st : ''); }).join('  ');
  }
  function eduDiagText(data) {
    var lines = [];
    var d = data.diag || {};
    lines.push('Periods: ' + (data.periods ? data.periods.length : 0) + ' (' + (d.periodSource || '?') + ')');
    if (data.weeks) lines.push('Weeks: ' + data.weeks.w1 + ' and the following week');
    var counts = d.rawCounts || {};
    var keys = Object.keys(counts).sort();
    if (keys.length) lines.push('Raw items per day: ' + keys.map(function(k) { return k.slice(5) + '=' + counts[k]; }).join(' '));
    var failed = Object.keys(data.failedDays || {});
    if (failed.length) lines.push('Could not fetch: ' + failed.map(function(k) { return k + ' (' + data.failedDays[k].step + ')'; }).join(', '));
    if (d.grades) lines.push('Grades: ' + (d.grades.count !== undefined ? d.grades.count : 'failed') + (d.grades.error ? ' (' + d.grades.error + ')' : ''));
    if (d.messages && d.messages.tests !== undefined) lines.push('Tests: ' + d.messages.tests);
    if (d.messages && d.messages.homework !== undefined) lines.push('Homework: ' + d.messages.homework + (d.messages.hwKeys ? ' (fields: ' + d.messages.hwKeys + ')' : ''));
    if (d.messages) lines.push('Messages: ' + (d.messages.count !== undefined ? d.messages.count + ' via ' + (d.messages.source || '?') : 'failed') + (d.messages.error ? ' (' + d.messages.error + ')' : ''));
    if (d.dbiKeys) lines.push('EduPage data keys: ' + d.dbiKeys.join(', '));
    return lines.join('\n');
  }

  function refreshEduSheet() {
    var conn = loadEduConn();
    var hr = document.getElementById('eduHandleRow'); if (hr) hr.hidden = !(loadUser() && window.NotesinoProfile && !window.NotesinoProfile.hasHandle());
    var showForm = !conn || eduRelogin, qrOn = !!(eduQrView && !eduQrView.hidden);
    eduConnectView.style.display = showForm && !qrOn ? 'block' : 'none';
    eduConnectedView.style.display = showForm || qrOn ? 'none' : 'block';
    var fl = document.getElementById('eduForgotLink'); if (fl) fl.href = eduForgotUrl();
    if (showForm) {
      edupageRelayInput.value = eduKnownRelay();
      document.getElementById('eduRelayRow').style.display = edupageRelayInput.value ? 'none' : 'block';
      edupageSubdomainInput.value = (conn && conn.subdomain) || loadEduMeta().subdomain || '';
      edupageUsernameInput.value = (conn && conn.username) || loadEduMeta().username || '';
      edupagePasswordInput.value = '';
      eduConnectStatus.textContent = '';
      eduConnectStatus.className = 'sheet-status';
      return;
    }
    var meta = loadEduMeta();
    eduAccount.textContent = eduStatusText();
    eduDiag.textContent = (meta.diagText || 'No sync yet.') + lunchDiagText();
    var showWeeks = timetable.rotation.enabled && eduLastWeeks;
    eduWeekRow.style.display = showWeeks ? 'flex' : 'none';
    if (showWeeks) {
      var dd = parseLocalDate(eduLastWeeks.w1);
      eduWeekRow.querySelector('.sheet-label-inline').textContent = 'Week of ' + dd.getDate() + '.' + (dd.getMonth() + 1) + '. is';
      eduThisWeekA.classList.toggle('active', eduLastWeeks.firstLetter === 'A');
      eduThisWeekB.classList.toggle('active', eduLastWeeks.firstLetter === 'B');
    }
  }

  async function eduSync(mode) {
    if (eduBusy || !loadEduConn()) return;
    eduBusy = true;
    refreshSyncChip('busy');
    eduSyncStatus.textContent = '';
    eduSyncStatus.className = 'sheet-status';
    try {
      var data = mode === 'refresh' ? await eduApi('/timetable/refresh', { method: 'POST', body: {} }) : await eduApi('/timetable');
      if (data.pending) {
        showSyncNote('Your timetable is being fetched for the first time…');
      } else {
        var firstSync = !loadEduMeta().updatedAt;
        var summary = applyServerTimetable(data);
        if (mode === 'refresh' || firstSync) ttCascade();
        var conn = loadEduConn();
        saveEduMeta({ updatedAt: data.updatedAt || Date.now(), diagText: eduDiagText(data), summary: summary, subdomain: conn.subdomain, username: conn.username });
        var failed = Object.keys(data.failedDays || {});
        showSyncNote(failed.length ? ('Could not fetch ' + failed.length + ' day(s) from EduPage — tap to retry.') : '');
        eduSyncStatus.textContent = '';
        eduSyncStatus.className = 'sheet-status';
        if (mode !== 'refresh' && data.updatedAt && Date.now() - data.updatedAt > 30 * 60 * 1000) {
          eduBusy = false;
          setTimeout(function() { eduSync('refresh'); }, 0);
          return;
        }
      }
      refreshSyncChip();
      eduReadMessages(false);
    } catch (err) {
      showSyncNote('EduPage sync failed: ' + eduErrorText(err), err && (err.step === 'bad-credentials' || err.step === 'session-ended'));
      eduSyncStatus.textContent = eduErrorText(err);
      eduSyncStatus.className = 'sheet-status error';
      refreshSyncChip(loadEduConn() ? 'error' : undefined);
    } finally {
      eduBusy = false;
      refreshEduSheet();
    }
  }


  /* ---------- EduPage messages -> reminders ----------
     The relay keeps the account's recent school messages. Every sync we read
     them, find Slovak dates, times and lesson numbers ("15. 12.", "v utorok",
     "na 3. hodine") with NotesinoSk and add a reminder for each upcoming one.
     Each message is handled once (a reminder you delete stays deleted). */
  var MSG_SEEN_KEY = 'notesino_edu_msgs_seen_v1';
  var MSG_STAT_KEY = 'notesino_edu_msgs_stat_v1';
  var HW_SEEN_KEY = 'notesino_edu_hw_seen_v1';
  var msgBusy = false;
  function loadSeenMsgs() { try { return JSON.parse(localStorage.getItem(MSG_SEEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function setMsgStatus(text) { var el = document.getElementById('setMsgStatus'); if (el) el.textContent = text; }

  async function eduReadMessages(force) {
    if (msgBusy || !window.NotesinoSk || !window.NotesinoReminders) return;
    if (!settings.msgReminders && !force) return;
    var conn = loadEduConn();
    if (!conn) return;
    msgBusy = true;
    try {
      var data = await eduApi('/messages');
      if (data.messages && data.messages[0]) { try { localStorage.setItem('notesino_edu_last_msg_v1', JSON.stringify(data.messages[0])); } catch (e) {} }
      var seen = loadSeenMsgs();
      var added = 0, fresh = 0;
      var periods = (timetable.periods || []).map(function(p) { return { num: String(p.num), start: p.start || '', end: p.end || '' }; });
      (data.messages || []).forEach(function(msg) {
        var keep = { from: msg.from || '', at: msg.at || '', text: msg.text || '' };
        if (msg.files && msg.files.length) keep.files = msg.files.slice(0, 12).map(function(f) { return { name: String(f.name || ''), path: String(f.path || '') }; });
        if (seen[msg.id]) { window.NotesinoReminders.attachMessage('edu-' + msg.id + '-', keep); return; }
        seen[msg.id] = Date.now();
        fresh++;
        var posted = msg.at ? new Date(String(msg.at).replace(' ', 'T')) : null;
        window.NotesinoSk.extract(msg.text, { now: new Date(), postedAt: posted, periods: periods }).slice(0, 12).forEach(function(ev) {
          window.NotesinoReminders.upsertAuto('edu-' + msg.id + '-' + ev.key, 'EduPage: ' + ev.title, ev.start, { allDay: false, msg: keep });
          added++;
        });
      });
      /* Homework: one reminder per assignment, marked as homework, the evening
         before it is due. Done on EduPage -> its reminder goes away. */
      var hwSeen = syncLoad(HW_SEEN_KEY), hwAdded = 0, hwOpen = 0;
      var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
      (data.homework || []).forEach(function(h) {
        var rid = 'hw-' + h.id, exists = window.NotesinoReminders.has(rid);
        if (h.done) { if (exists) window.NotesinoReminders.removeAuto(rid); hwSeen[h.id] = 1; return; }
        var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(h.due || '');
        if (!m) return;
        var due = new Date(+m[1], +m[2] - 1, +m[3]);
        if (due < todayStart) return;
        if (!exists && hwSeen[h.id]) return; // deleted on purpose, stays deleted
        var start = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 17, 0);
        if (start.getTime() < Date.now()) start = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 7, 0);
        if (start.getTime() < Date.now()) start = new Date(Date.now() + 60000);
        var body = [h.title, h.text].filter(Boolean).join('\n\n');
        window.NotesinoReminders.upsertAuto(rid, (h.subject ? h.subject + ' – ' : '') + h.title, start.getTime(), { allDay: false, kind: 'homework', subject: h.subject || '', due: due.getTime(), msg: { from: h.from || '', at: h.at || '', text: body } });
        hwSeen[h.id] = 1; hwOpen++;
        if (!exists) hwAdded++;
      });
      syncStore(HW_SEEN_KEY, hwSeen);
      var testAdded = applyTests(data.tests || []);
      hwAdded += testAdded;
      eduReadGrades();
      var keys = Object.keys(seen);
      if (keys.length > 300) keys.sort(function(a, b) { return seen[a] - seen[b]; }).slice(0, keys.length - 300).forEach(function(k) { delete seen[k]; });
      try { localStorage.setItem(MSG_SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
      if (window.NotesinoSyncSoon) window.NotesinoSyncSoon();
      var stat = { at: Date.now(), total: (data.messages || []).length, fresh: fresh, added: added, hw: hwOpen, hwAdded: hwAdded };
      try { localStorage.setItem(MSG_STAT_KEY, JSON.stringify(stat)); } catch (e) {}
      if (added || hwAdded) { showToast('Added ' + (added + hwAdded) + ' reminder' + (added + hwAdded === 1 ? '' : 's') + ' from EduPage'); syncNotificationItemsNow(); }
      refreshMsgStatus();
    } catch (err) {
      setMsgStatus('Could not read messages: ' + eduErrorText(err));
    } finally { msgBusy = false; }
  }

  function refreshMsgStatus() {
    var stat = null;
    try { stat = JSON.parse(localStorage.getItem(MSG_STAT_KEY) || 'null'); } catch (e) {}
    if (!loadEduConn()) { setMsgStatus('Connect EduPage first'); return; }
    /* 1.80: no "checked at …" status; the line only speaks up when something is wrong */
    setMsgStatus(''); return;
    setMsgStatus('Checked ' + eduFormatTime(stat.at) + ' · ' + stat.total + ' message' + (stat.total === 1 ? '' : 's') + (stat.fresh ? ', ' + stat.added + ' reminder' + (stat.added === 1 ? '' : 's') + ' added' : ', nothing new') + (stat.hw !== undefined ? ' · ' + stat.hw + ' homework' : ''));
  }

  var toastEl = null, toastTimer = null;
  /* undoFn: deletes happen at once (no "are you sure?"), with an Undo button here instead */
  function nsCalm() { return document.body.classList.contains('reduce-motion'); }
  /* 1.91 Settings: segmented controls get one highlight that slides to the chosen option */
  function nsSegPill(seg) {
    if (!seg || !seg.querySelector('.seg-btn')) return;
    var on = seg.querySelector('.seg-btn.active'), pill = seg.querySelector(':scope > .ns-seg-pill');
    if (!pill) { pill = document.createElement('span'); pill.className = 'ns-seg-pill'; pill.setAttribute('aria-hidden', 'true'); seg.insertBefore(pill, seg.firstChild); seg.classList.add('ns-has-pill'); }
    if (!on) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1'; pill.style.width = on.offsetWidth + 'px'; pill.style.height = on.offsetHeight + 'px'; pill.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
  }
  function nsSegAll(root) { Array.prototype.forEach.call((root || document).querySelectorAll('.sheet .seg:not(.tt-ab)'), nsSegPill); }
  /* after a tap in a sheet (options often re-render) and when a sheet opens */
  document.addEventListener('click', function(e) { var sh = e.target.closest && e.target.closest('.sheet.open'); if (sh) requestAnimationFrame(function() { nsSegAll(sh); }); });
  document.addEventListener('toggle', function(e) { if (e.target.open && e.target.closest && e.target.closest('.sheet')) requestAnimationFrame(function() { nsSegAll(e.target); }); }, true);
  /* 1.91 Settings: tapping a tile plays its icon (on hover with a mouse) */
  document.addEventListener('pointerdown', function(e) { var ic = e.target.closest && e.target.closest('.ns-stat, .ns-sec > summary'); if (!ic) return; var i = ic.querySelector('[data-ic]'); if (!i || nsCalm()) return; i.classList.remove('ns-play'); void i.offsetWidth; i.classList.add('ns-play'); setTimeout(function() { i.classList.remove('ns-play'); }, 1000); });
  /* 1.91 3D: with a mouse, dashboard tiles lean toward the pointer with a soft glare, and the dashboard moves in layers */
  (function() {
    if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var wrap = document.getElementById('todayWrap'); if (!wrap) return;
    var raf = 0, last = null;
    wrap.addEventListener('pointermove', function(e) { last = e; if (!raf) raf = requestAnimationFrame(function() { raf = 0; if (!last || nsCalm()) return;
      var t = last.target.closest && last.target.closest('.td-tile');
      Array.prototype.forEach.call(wrap.querySelectorAll('.td-tile.ns-tilt'), function(x) { if (x !== t) { x.classList.remove('ns-tilt'); x.style.removeProperty('--tx'); x.style.removeProperty('--ty'); } });
      if (t && !t.classList.contains('td-week')) { var r = t.getBoundingClientRect(), x = (last.clientX - r.left) / r.width - .5, y = (last.clientY - r.top) / r.height - .5;
        t.classList.add('ns-tilt'); t.style.setProperty('--tx', (x * 7).toFixed(2) + 'deg'); t.style.setProperty('--ty', (-y * 7).toFixed(2) + 'deg'); t.style.setProperty('--gx', ((x + .5) * 100).toFixed(1) + '%'); t.style.setProperty('--gy', ((y + .5) * 100).toFixed(1) + '%'); }
      var w = wrap.getBoundingClientRect(), px = (last.clientX - w.left) / w.width - .5, py = (last.clientY - w.top) / Math.min(w.height, innerHeight) - .5;
      wrap.style.setProperty('--px', px.toFixed(3)); wrap.style.setProperty('--py', py.toFixed(3)); }); });
    wrap.addEventListener('pointerleave', function() { Array.prototype.forEach.call(wrap.querySelectorAll('.td-tile.ns-tilt'), function(x) { x.classList.remove('ns-tilt'); }); wrap.style.setProperty('--px', 0); wrap.style.setProperty('--py', 0); });
  })();
  /* 1.91: press ripple from the finger on the main buttons */
  document.addEventListener('pointerdown', function(e) {
    var b = e.target.closest && e.target.closest('.btn, .lunch-order, .td-test-go, .mat-act'); if (!b || b.disabled || nsCalm()) return;
    var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, s = document.createElement('span');
    s.className = 'ns-ripple'; s.style.width = s.style.height = d + 'px'; s.style.left = (e.clientX - r.left - d / 2) + 'px'; s.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.classList.add('ns-rippling'); b.appendChild(s); setTimeout(function() { s.remove(); if (!b.querySelector('.ns-ripple')) b.classList.remove('ns-rippling'); }, 620);
  }, true);
  /* 1.91: an empty screen points at the button that fills it; once per device and screen */
  function nsPointAt(target, key, haloClass) {
    if (!target || nsCalm() || navigator.webdriver && !/[?&]hints=1/.test(location.search)) return;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    var r = target.getBoundingClientRect(); if (!r.width) return;
    var h = document.createElement('div'); h.className = 'ns-hand'; h.setAttribute('aria-hidden', 'true');
    h.innerHTML = '<svg viewBox="0 0 24 24" width="40" height="40"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10l5.2.9a2 2 0 0 1 1.6 2.2l-.6 4.6A3 3 0 0 1 15.2 20H11a3 3 0 0 1-2.4-1.2L5.3 14.5a1.5 1.5 0 0 1 2.2-2z" fill="#fff" stroke="#241842" stroke-width="1.4"/></svg>';
    h.style.left = (r.left + r.width / 2 - 10) + 'px'; h.style.top = (r.top + r.height / 2 - 6) + 'px';
    /* the halo is set on the page (the screen may redraw its buttons meanwhile) */
    document.body.appendChild(h); if (haloClass) document.body.classList.add(haloClass);
    setTimeout(function() { h.remove(); if (haloClass) document.body.classList.remove(haloClass); }, 2600);
  }
  /* 1.91: pull the dashboard down to refresh; the sync cloud fills, then ticks */
  (function() {
    var sub = document.getElementById('sub-today'); if (!sub || !('ontouchstart' in window)) return;
    var ind = document.createElement('div'); ind.className = 'ns-ptr'; ind.setAttribute('aria-hidden', 'true');
    ind.innerHTML = '<svg viewBox="0 0 46 32" width="46" height="32"><defs><clipPath id="nsPtrClip"><path d="M12 30a9 9 0 0 1-1-18 12 12 0 0 1 23 3 7.5 7.5 0 0 1 0 15z"/></clipPath></defs><path d="M12 30a9 9 0 0 1-1-18 12 12 0 0 1 23 3 7.5 7.5 0 0 1 0 15z" fill="none" stroke="currentColor" stroke-width="2"/><g clip-path="url(#nsPtrClip)"><rect class="ns-ptr-f" x="0" y="0" width="46" height="32"/></g><path class="ns-ptr-t" pathLength="1" d="M17 20l4 4 8-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
    sub.appendChild(ind);
    var y0 = null, pull = 0, busy = false;
    sub.addEventListener('touchstart', function(e) { if (busy || sub.scrollTop > 0 || e.touches.length > 1 || document.querySelector('.sheet.open')) { y0 = null; return; } y0 = e.touches[0].clientY; pull = 0; }, { passive: true });
    sub.addEventListener('touchmove', function(e) {
      if (y0 == null) return; var dy = e.touches[0].clientY - y0; if (dy <= 0 || sub.scrollTop > 0) { pull = 0; ind.style.transform = ''; ind.classList.remove('on'); return; }
      pull = Math.min(96, dy * .5); ind.classList.add('on'); ind.style.transform = 'translate(-50%,' + pull + 'px)'; ind.style.setProperty('--fill', Math.min(1, pull / 70));
    }, { passive: true });
    sub.addEventListener('touchend', function() {
      if (y0 == null) return; y0 = null;
      if (pull < 70 || !loadEduConn()) { ind.classList.remove('on'); ind.style.transform = ''; return; }
      busy = true; ind.classList.add('busy'); ind.style.setProperty('--fill', 1);
      Promise.resolve(eduSync('refresh')).catch(function() {}).then(function() {
        ind.classList.add('ok'); setTimeout(function() { ind.classList.remove('on', 'busy', 'ok'); ind.style.transform = ''; busy = false; }, 700);
      });
    });
  })();
  /* 1.91: a long sheet keeps its title pinned and smaller while you scroll */
  document.addEventListener('scroll', function(e) { var t = e.target; if (t && t.classList && t.classList.contains('sheet')) t.classList.toggle('ns-scrolled', t.scrollTop > 28); }, true);
  /* 1.91: one loading look: soft placeholder lines (the word stays for screen readers) */
  function nsSkel(lines, wide) {
    var k = ttEl('div', 'ns-skel' + (wide ? ' wide' : '')); k.setAttribute('role', 'status'); k.setAttribute('aria-label', 'Loading…');
    for (var i = 0; i < (lines || 2); i++) { var l = ttEl('span', 'ns-skel-l'); l.style.width = [62, 88, 46, 74][i % 4] + '%'; k.appendChild(l); }
    return k;
  }
  function showToast(text, undoFn) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'mo-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = text;
    toastEl.classList.toggle('has-undo', !!undoFn);
    if (undoFn) {
      var ub = document.createElement('button'); ub.type = 'button'; ub.className = 'mo-toast-undo'; ub.textContent = 'Undo';
      ub.addEventListener('click', function() { toastEl.classList.remove('show'); clearTimeout(toastTimer); try { undoFn(); } catch (e) {} });
      toastEl.appendChild(ub);
    }
    if (undoFn) { var tb = document.createElement('i'); tb.className = 'mo-toast-bar'; tb.style.animationDuration = '6s'; toastEl.appendChild(tb); }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { toastEl.classList.remove('show'); }, undoFn ? 6000 : 3600);
  }
  window.NotesinoToast = showToast;


