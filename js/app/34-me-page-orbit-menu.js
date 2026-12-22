/** Cleaner workflow: collapsible sections, the Me page, the cloud sync icon, idle pause, jelly switches, the Orbit menu, the Android back button, auto effects quality.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ===================== Cleaner workflow: Me page, collapsible sections, back button, auto quality ===================== */

  /* ----- collapsible sections -----
     Turns each section heading of a sheet into a dropdown. Which ones are
     open is remembered on this device. */
  var UI_OPEN_KEY = 'notesino_open_sections_v1', uiOpen = {};
  try { uiOpen = JSON.parse(localStorage.getItem(UI_OPEN_KEY) || '{}') || {}; } catch (e) {}
  var UI_ICONS = { 'Theme': '◐', 'Lesson cards': '▤', 'Timetable layout': '▦', 'Animated background': '✨', 'Card effect': '✦', 'Festive': '❄', 'Subjects': '●', 'Coming later': '…' };
  function uiCollapse(root, scope, firstOpen) {
    if (!root) return;
    var kids = Array.prototype.slice.call(root.children), cur = null, idx = 0;
    kids.forEach(function(el) {
      var isHead = el.matches && (el.matches('h3.sheet-h3') || el.matches('.xp-sec'));
      if (isHead) {
        var title = (el.matches('.xp-sec') ? (el.querySelector('h3') || el).textContent : el.textContent).trim();
        var key = scope + ':' + title;
        cur = document.createElement('details'); cur.className = 'ui-sec';
        var open = uiOpen[key] !== undefined ? uiOpen[key] : (firstOpen && idx === 0);
        if (open) cur.open = true;
        var sm = document.createElement('summary'); sm.className = 'ui-sum';
        var t = document.createElement('span'); t.className = 'ui-sum-t'; t.textContent = title; sm.appendChild(t);
        var note = el.matches('.xp-sec') ? el.querySelector('.xp-note') : null;
        if (note) { var n = document.createElement('small'); n.className = 'ui-sum-n'; n.textContent = note.textContent; sm.appendChild(n); }
        cur.appendChild(sm);
        cur.addEventListener('toggle', function() { uiOpen[key] = cur.open; try { localStorage.setItem(UI_OPEN_KEY, JSON.stringify(uiOpen)); } catch (e) {} });
        root.insertBefore(cur, el); el.remove(); idx++;
        return;
      }
      if (cur && !el.matches('.xp-card, #xpStatus, .sheet-actions:last-child')) cur.appendChild(el);
    });
  }
  /* Appearance, the profile editor and Settings get dropdown sections */
  var apRenderPlain = apRender;
  apRender = function() { apRenderPlain(); uiCollapse(document.getElementById('apBody'), 'ap', true); };
  var xpRenderPlain = xpRender;
  xpRender = function() { xpRenderPlain(); uiCollapse(document.getElementById('xpBody'), 'xp', true); };
  (function() {
    var sh = document.getElementById('settingsSheet'); if (!sh) return;
    var box = document.createElement('div'); box.id = 'setBody';
    Array.prototype.slice.call(sh.children).forEach(function(el) { if (!el.matches('.sheet-grip, .sheet-title-row, #setProfileRow')) box.appendChild(el); });
    /* the settings live on the You screen, under the rows; the old Settings window is gone */
    var me = document.getElementById('meSheet'); me.appendChild(box); sh.remove(); settingsSheet = me;
    /* sections become icon cards when Settings opens (nsCardify) */
  })();

  /* ----- the Me page: one place for profile, friends, look, settings, account ----- */
  var meSheet = document.getElementById('meSheet');
  var ME_ICONS = {"friends": "<path d=\"M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1\"/><circle cx=\"9\" cy=\"7\" r=\"3.5\"/><path d=\"M22 19v-1a4 4 0 0 0-3-3.9M16 3.2a3.5 3.5 0 0 1 0 6.6\"/>", "gift": "<rect x=\"3\" y=\"9\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M3 13h18M12 9v12M12 9c-2-4-6-4-6-1s6 1 6 1zm0 0c2-4 6-4 6-1s-6 1-6 1z\"/>", "share": "<circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><path d=\"M8.6 13.5l6.8 4M15.4 6.5l-6.8 4\"/>", "palette": "<path d=\"M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z\"/><circle cx=\"7.5\" cy=\"11\" r=\"1\"/><circle cx=\"10.5\" cy=\"7.5\" r=\"1\"/><circle cx=\"15\" cy=\"7.5\" r=\"1\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", "shield": "<path d=\"M12 3l8 3v6c0 5-3.4 8.4-8 9-4.6-.6-8-4-8-9V6z\"/><path d=\"M9 12l2 2 4-4\"/>", "down": "<path d=\"M12 4v11M7 10l5 5 5-5M5 20h14\"/>", "up": "<path d=\"M12 20V9M7 14l5-5 5 5M5 4h14\"/>"};
  function meTile(icon, label, fn, badge, note, value) {
    var b = ttEl('button', 'me-row me-tile'); b.type = 'button';
    var ic = ttEl('span', 'me-ic'); ic.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ME_ICONS[icon] || '') + '</svg>'; if (!ME_ICONS[icon]) ic.innerHTML = nsIco(icon, 24);
    if (badge) ic.appendChild(ttEl('span', 'xm-badge me-badge', String(badge)));
    b.appendChild(ic);
    var t = ttEl('span', 'me-t'); t.appendChild(ttEl('b', null, label)); b.appendChild(t);
    if (value) b.appendChild(ttEl('span', 'me-v', value));
    if (note) b.setAttribute('aria-label', label + ', ' + note);
    b.addEventListener('click', fn);
    return b;
  }
  function meRender() {
    var body = document.getElementById('meBody'); if (!body) return;
    body.innerHTML = '';
    var u = loadUser(), m = xpMine();
    var head = ttEl('button', 'me-head'); head.type = 'button';
    head.style.setProperty('--p1', m.theme[0]); head.style.setProperty('--p2', m.theme[1]);
    var av = ttEl('span', 'av'); renderAvatar(av, u || xpProf().name || xpMedia().avatar ? { name: m.name, picture: xpRelUrl(m.picture) } : null); head.appendChild(av);
    var t = ttEl('span', 'me-t'); t.appendChild(ttEl('b', null, u ? m.name : 'Not signed in')); t.appendChild(ttEl('small', null, u ? (m.handle ? '@' + m.handle : 'Pick a username') : 'Sign in'));
    head.appendChild(t);
    var pen = ttEl('span', 'me-edit'); pen.hidden = !u; pen.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>'; head.appendChild(pen);
    head.setAttribute('aria-label', u ? 'Edit profile' : 'Sign in');
    head.addEventListener('click', function() { if (u) xpOpen(); else { closeSheets(); openWelcome(); } });
    body.appendChild(head);
    var ev = xmEvent(), waiting = ev.active ? xmWaiting().length : 0;
    var group = function(title, rows) {
      body.appendChild(ttEl('h3', 'sheet-h3 me-h', title));
      var grid = ttEl('div', 'me-grid'); rows.filter(Boolean).forEach(function(r) { grid.appendChild(r); }); body.appendChild(grid);
    };
    group('Look', [meTheme(), meTile('palette', 'Colours, cards and font', openAppearance)]);
    group('School', [
      meTile('school', 'EduPage', function() { refreshEduSheet(); openSheet(ttEdupageSheet); }, 0, '', loadEduConn() ? 'Connected' : 'Connect'),
      meTile('calc', 'Calculator', function() { closeSheets(); if (window.NsCalc) window.NsCalc.open(); })
    ]);
    group('You and friends', [
      u ? meTile('friends', 'Friends', xfOpen) : null,
      ev.active ? meTile('gift', 'Advent calendar', xaOpen, waiting, waiting ? waiting + ' gifts waiting' : '') : null,
      u ? meTile('shield', 'Account and data', openAccount) : null,
      meTile('globe', 'Language', function() { if (window.NotesinoOnboard) window.NotesinoOnboard.lang(); }, 0, '', NS_I18N.lang() === 'sk' ? 'Slovenčina' : 'English')
    ]);
    body.appendChild(ttEl('h3', 'sheet-h3 me-h', 'Settings'));
  }
  /* light, dark or like the phone, right on the You screen */
  function meTheme() {
    var row = ttEl('div', 'me-row me-theme'), a = ap(), ic = ttEl('span', 'me-ic'); ic.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/></svg>'; row.appendChild(ic);
    var t = ttEl('span', 'me-t'); t.appendChild(ttEl('b', null, 'Theme')); row.appendChild(t);
    var seg = ttEl('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Theme');
    [['light', 'Light'], ['dark', 'Dark'], ['system', 'Auto']].forEach(function(o) {
      var b = ttEl('button', 'seg-btn' + (a.theme === o[0] ? ' active' : ''), o[1]); b.type = 'button'; b.setAttribute('aria-pressed', a.theme === o[0] ? 'true' : 'false');
      b.addEventListener('click', function() { a.theme = o[0]; apSave(); Array.prototype.forEach.call(seg.querySelectorAll('.seg-btn'), function(x) { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); nsSegAll(row); });
      seg.appendChild(b);
    });
    row.appendChild(seg); return row;
  }
  function openMe() { openSettings(); }
  meSheet.addEventListener('sheetback', meRender);
  (function() {
    var mt = document.getElementById('meTab');
    if (mt) { mt.removeEventListener('click', openAccount); var clone = mt.cloneNode(true); mt.parentNode.replaceChild(clone, mt); clone.addEventListener('click', openMe); }
    var ab = document.getElementById('avatarBtn');
    if (ab) { var c2 = ab.cloneNode(true); ab.parentNode.replaceChild(c2, ab); c2.addEventListener('click', openMe); }
    refreshAccountUi();
  })();

  /* ----- 1.99 Cloud: one sync icon in the top bar of every page. Green = synced, spinning = syncing,
     red = failed (tap to retry), grey = not connected. Hover or tap shows when it was last synced. ----- */
  (function() {
    var el = document.getElementById('nsCloud'); if (!el) return; var edu = 'ok', bubble = 0;
    var RANK = { error: 4, busy: 3, paused: 2, off: 1, ok: 0 };
    function acctState() { if (!loadUser() || !settings.cloudSync) return 'off'; if (!navigator.onLine) return 'paused'; var st = sync.status; return st === 'ok' || st === 'idle' ? 'ok' : st; }
    /* a shared notebook open in Notes: its live room counts too */
    function roomState() {
      var b = typeof live !== 'undefined' && live.boardId && typeof activeBoard === 'function' && activeBoard();
      if (!b || !b.room) return 'off'; if (!navigator.onLine) return 'paused'; return live.status === 'on' ? 'ok' : 'busy';
    }
    function eduState() { return loadEduConn() ? (edu === 'busy' || edu === 'error' ? edu : 'ok') : 'off'; }
    function line(label, st, ts, note) {
      var T = NS_I18N.t, when = ts ? ' ' + eduFormatTime(ts) : '';
      var txt = st === 'ok' ? (ts ? T('Synced' + when) : T('Synced')) : st === 'busy' ? T('Syncing…') : st === 'error' ? T('Sync failed · tap to retry') + (note ? ' · ' + note : '') : st === 'paused' ? (navigator.onLine ? T('Paused') : T('Offline · changes go up when you are back')) : (label === 'EduPage' ? T('Not connected') : T('Sync is off'));
      return T(label) + ' · ' + txt;
    }
    function update() {
      var page = typeof openSection !== 'undefined' ? openSection : 'today', parts = [];
      if (page === 'timetable' || page === 'today') parts.push(['EduPage', eduState(), loadEduMeta().updatedAt || 0, '']);
      if (page !== 'timetable') parts.push(['Account', acctState(), sync.last || 0, sync.note]);
      if (page === 'board' && roomState() !== 'off') parts.push(['Shared notebook', roomState(), 0, '']);
      var live = parts.filter(function(x) { return x[1] !== 'off'; }), worst = (live.length ? live : parts).reduce(function(a, x) { return RANK[x[1]] > RANK[a] ? x[1] : a; }, live.length ? 'ok' : 'off');
      if (!live.length) worst = 'off';
      var tip = parts.map(function(x) { return line(x[0], x[1], x[2], x[3]); }).join('\n');
      el.dataset.state = worst; el.dataset.cloudTip = tip; el.setAttribute('aria-label', tip.replace(/\n/g, '. ')); el.title = tip;
    }
    window.nsCloudUpdate = update; window.nsCloudEdu = function(st) { edu = st || 'ok'; update(); };
    el.addEventListener('click', function() {
      var page = typeof openSection !== 'undefined' ? openSection : 'today', st = el.dataset.state;
      el.classList.add('tip-on'); clearTimeout(bubble); bubble = setTimeout(function() { el.classList.remove('tip-on'); }, 2200);
      if (st === 'busy') return;
      if (page === 'timetable' || (page === 'today' && eduState() !== 'off')) { var c = document.getElementById('ttSyncChip'); if (c) c.click(); return; }
      if (acctState() === 'off') { if (!loadUser()) openWelcome(); else openSettings(); return; }
      if (typeof syncCycle === 'function') syncCycle(true);
    });
    setInterval(update, 30000); setInterval(function() { if (typeof openSection !== 'undefined' && openSection === 'board') update(); }, 3000); update(); setTimeout(update, 1200); window.addEventListener('load', function() { setTimeout(update, 400); });
  })();

  /* ----- 1.99 idle: endless decorative loops pause after 12 s without a touch, key or scroll ----- */
  (function() {
    var t = 0, go = function() { document.body.classList.remove('ns-idle'); clearTimeout(t); t = setTimeout(function() { document.body.classList.add('ns-idle'); }, 12000); };
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function(e) { window.addEventListener(e, go, { passive: true, capture: true }); });
    document.addEventListener('visibilitychange', function() { if (document.hidden) document.body.classList.add('ns-idle'); else go(); });
    go();
  })();

  /* ----- 1.91 Jelly switch: on change the knob wobbles and a wave spreads across its row ----- */
  document.addEventListener('change', function(e) {
    var inp = e.target; if (!inp || inp.type !== 'checkbox' || !inp.closest) return;
    var row = inp.closest('.sheet-switch'); if (!row || document.body.classList.contains('reduce-motion')) return;
    var rr = row.getBoundingClientRect(), ir = inp.getBoundingClientRect();
    row.style.setProperty('--rx', (ir.left - rr.left + (inp.checked ? ir.width - 13 : 13)) + 'px');
    inp.classList.remove('jl-go'); row.classList.remove('jl-wave'); void inp.offsetWidth;
    inp.classList.add('jl-go'); row.classList.add('jl-wave');
    clearTimeout(row.__jl); row.__jl = setTimeout(function() { inp.classList.remove('jl-go'); row.classList.remove('jl-wave'); }, 650);
  }, true);


  /* ----- Android back button: closes the open sheet or gift instead of leaving the app ----- */
  var uiHist = false, uiPendingBack = false, uiWantPush = false;
  function uiPushBack() { if (uiHist) return; if (uiPendingBack) { uiWantPush = true; return; } try { history.pushState({ nsheet: 1 }, ''); uiHist = true; } catch (e) {} }
  function uiPopBack() { if (!uiHist) return; uiHist = false; uiPendingBack = true; try { history.back(); } catch (e) { uiPendingBack = false; } }
  var openSheetPlain = openSheet, closeSheetsPlain = closeSheets;
  openSheet = function(el, back) { openSheetPlain(el, back); uiPushBack(); };
  closeSheets = function() { closeSheetsPlain(); if (!(xg && !xg.ov.hidden)) uiPopBack(); };
  window.addEventListener('popstate', function() {
    if (uiPendingBack) { uiPendingBack = false; if (uiWantPush) { uiWantPush = false; uiPushBack(); } return; }
    if (!uiHist) return;
    uiHist = false;
    if (xg && !xg.ov.hidden) { try { localStorage.setItem(XG_SNOOZE, xmTodayKey()); } catch (e) {} xgClosePlain(); return; }
    if (sheetStack.length) { sheetBack(); return; }
    closeSheetsPlain();
  });
  var xgOpenDayPlain = xgOpenDay; xgOpenDay = function(d) { xgOpenDayPlain(d); uiPushBack(); };
  var xgClosePlain = xgClose; xgClose = function() { xgClosePlain(); if (!document.querySelector('.sheet.open')) uiPopBack(); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-sheet-close]'), function(b) { b.addEventListener('click', uiPopBack); });
  sheetBackdrop.addEventListener('click', uiPopBack);

  /* ----- auto effects quality -----
     Full effects on capable devices; calmer (fewer frames, lower resolution,
     fewer particles) on slow phones, battery saver, low battery, or when
     frames start dropping. Appearance has a switch to force either way. */
  var XQ = { battery: false, slow: false, calm: false, frames: [], last: 0 };
  function xqMode() { var a = settings.appearance || {}; return a.fxq === 'full' || a.fxq === 'calm' ? a.fxq : 'auto'; }
  function xqLowDevice() { return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3 || !!(navigator.connection && navigator.connection.saveData); }
  function xqUpdate() {
    var m = xqMode();
    XQ.calm = m === 'calm' || (m === 'auto' && (xqLowDevice() || XQ.battery || XQ.slow));
    document.body.classList.toggle('fx-calm', XQ.calm);
  }
  if (navigator.getBattery) navigator.getBattery().then(function(b) { var u = function() { XQ.battery = !b.charging && b.level < 0.2; xqUpdate(); }; u(); b.addEventListener('levelchange', u); b.addEventListener('chargingchange', u); }).catch(function() {});
  (function watch(t) {
    requestAnimationFrame(watch);
    if (document.hidden || !xgTargets.length) { XQ.last = 0; return; }
    if (XQ.last) { XQ.frames.push(t - XQ.last); if (XQ.frames.length > 90) XQ.frames.shift(); }
    XQ.last = t;
    if (XQ.frames.length === 90 && !XQ.slow) { var avg = XQ.frames.reduce(function(a, b) { return a + b; }, 0) / 90; if (avg > 45) { XQ.slow = true; xqUpdate(); } }
  })(0);
  xqUpdate();
  function xqLabel() { var m = xqMode(); return m === 'auto' ? (XQ.calm ? 'Auto: calm on this device' : 'Auto: full on this device') : m === 'full' ? 'Always full' : 'Always calm'; }

