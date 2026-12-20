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
    sh.appendChild(box);
    /* sections become icon cards when Settings opens (nsCardify) */
  })();

  /* ----- the Me page: one place for profile, friends, look, settings, account ----- */
  var meSheet = document.getElementById('meSheet');
  var ME_ICONS = {"friends": "<path d=\"M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1\"/><circle cx=\"9\" cy=\"7\" r=\"3.5\"/><path d=\"M22 19v-1a4 4 0 0 0-3-3.9M16 3.2a3.5 3.5 0 0 1 0 6.6\"/>", "gift": "<rect x=\"3\" y=\"9\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M3 13h18M12 9v12M12 9c-2-4-6-4-6-1s6 1 6 1zm0 0c2-4 6-4 6-1s-6 1-6 1z\"/>", "share": "<circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><path d=\"M8.6 13.5l6.8 4M15.4 6.5l-6.8 4\"/>", "palette": "<path d=\"M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z\"/><circle cx=\"7.5\" cy=\"11\" r=\"1\"/><circle cx=\"10.5\" cy=\"7.5\" r=\"1\"/><circle cx=\"15\" cy=\"7.5\" r=\"1\"/>", "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/>", "shield": "<path d=\"M12 3l8 3v6c0 5-3.4 8.4-8 9-4.6-.6-8-4-8-9V6z\"/><path d=\"M9 12l2 2 4-4\"/>", "down": "<path d=\"M12 4v11M7 10l5 5 5-5M5 20h14\"/>", "up": "<path d=\"M12 20V9M7 14l5-5 5 5M5 4h14\"/>"};
  function meTile(icon, label, fn, badge, note) {
    var b = ttEl('button', 'me-row me-tile'); b.type = 'button';
    var ic = ttEl('span', 'me-ic'); ic.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ME_ICONS[icon] || '') + '</svg>';
    if (badge) ic.appendChild(ttEl('span', 'xm-badge me-badge', String(badge)));
    b.appendChild(ic);
    var t = ttEl('span', 'me-t'); t.appendChild(ttEl('b', null, label)); b.appendChild(t);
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
    var pen = ttEl('span', 'me-edit'); pen.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>'; head.appendChild(pen);
    head.setAttribute('aria-label', u ? 'Edit profile' : 'Sign in');
    head.addEventListener('click', function() { if (u) xpOpen(); else { closeSheets(); openWelcome(); } });
    body.appendChild(head);
    var ev = xmEvent(), waiting = ev.active ? xmWaiting().length : 0;
    var grid = ttEl('div', 'me-grid');
    [
      u ? meTile('friends', 'Friends', xfOpen) : null,
      ev.active ? meTile('gift', 'Advent', xaOpen, waiting, waiting ? waiting + ' gifts waiting' : '') : null,
      meTile('palette', 'Appearance', openAppearance),
      meTile('gear', 'Settings', openSettings),
      u ? meTile('shield', 'Account', openAccount) : meTile('shield', 'Sign in', function() { closeSheets(); openWelcome(); })
    ].filter(Boolean).forEach(function(tl, i) { tl.style.setProperty('--i', i); grid.appendChild(tl); });
    body.appendChild(grid);
  }
  function openMe() { meRender(); openSheet(meSheet); }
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

  /* ----- 1.91 Orbit menu: the profile floats in the bottom-right corner; a tap opens a ring of
     shortcuts that fans out toward the screen, sized so no circle is ever cut off by an edge ----- */
  (function() {
    var btn = document.getElementById('orbBtn'), menu = document.getElementById('orbMenu'), ring = document.getElementById('orbRing');
    if (!btn || !menu || !ring) return;
    var IC = {
      user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 14.5-4 16 0"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
      palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.9 0-1.3-1-1.6-1-2.8 0-1 .8-1.8 1.9-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
      megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l6 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 8.5a5 5 0 0 1 0 7"/><path d="M7 14l1.6 5"/>',
      gift: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 13h18M12 9v12"/><path d="M12 9S10.5 4 8 4.5 7.5 9 12 9zm0 0s1.5-5 4-4.5S16.5 9 12 9z"/>',
      friends: '<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"/><circle cx="9" cy="7" r="3.5"/><path d="M22 19v-1a4 4 0 0 0-3-3.9M16 3.2a3.5 3.5 0 0 1 0 6.6"/>',
      shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'
    };
    function items() {
      var u = loadUser(), ev = xmEvent(), waiting = ev.active ? xmWaiting().length : 0;
      return [
        ['user', u ? 'Profile' : 'Sign in', '#7c3aed', function() { if (u) xpOpen(); else openWelcome(); }],
        ['gear', 'Settings', '#475569', function() { var b = document.getElementById('settingsBtn'); if (b) b.click(); }],
        ['palette', 'Appearance', '#db2777', openAppearance],
        ['megaphone', 'What\'s new', '#0284c7', function() { var b = document.getElementById('newsBtn'); if (b) b.click(); }],
        ev.active ? ['gift', 'Advent calendar', '#dc2626', xaOpen, waiting] : null,
        u ? ['friends', 'Friends', '#16a34a', xfOpen] : null,
        u ? ['shield', 'Account', '#d97706', openAccount] : null
      ].filter(Boolean);
    }
    var M = 20, S = 52; /* margin includes the room an item grows by on hover */
    /* 1.99: every item sits on ONE circular arc (from pointing left to pointing up) with equal angles.
       The radius comes from the spacing: chord = item size + gap. Phones use smaller, tighter items;
       if the arch would not fit, items shrink (down to 36px); only then do they stack in a column. */
    function metrics() { return matchMedia('(max-width: 720px), (pointer: coarse)').matches ? { S: 42, gap: 8 } : { S: 52, gap: 16 }; }
    function layout(n, cx, cy) {
      var m = metrics(), pts = [], span = Math.PI / 2, found = 0;
      var radius = function(size, gap) { var th = n > 1 ? span / (n - 1) : span, r = n > 1 ? Math.max(size * 2.2, (size + gap) / (2 * Math.sin(th / 2))) : size * 2.2; return r <= Math.min(cx, cy) - size / 2 - M ? r : 0; };
      for (var size = m.S, gap = m.gap; size >= 36 && !found; size -= 2, gap = Math.max(6, gap - 1)) { var r = radius(size, gap); if (r) { found = r; S = size; } }
      if (found) { for (var i = 0; i < n; i++) { var a = Math.PI + (n > 1 ? span * i / (n - 1) : span / 2); pts.push([cx + found * Math.cos(a), cy + found * Math.sin(a), a]); } return pts; }
      S = 36; var per = Math.max(1, Math.floor((cy - S / 2 - M) / (S + 8)));
      for (var j = 0; j < n; j++) { var col = Math.floor(j / per), row = j % per; pts.push([cx - col * (S + 8), cy - (row + 1) * (S + 8) - 14, Math.PI * 1.5]); }
      return pts;
    }
    var open = false, list = [];
    function build() {
      list = items();
      var r = btn.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var pts = layout(list.length, cx, cy);
      ring.innerHTML = ''; ring.style.setProperty('--orb-s', S + 'px');
      list.forEach(function(it, i) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'orb-it'; b.setAttribute('role', 'menuitem');
        b.style.setProperty('--c', it[2]); b.style.setProperty('--i', i);
        b.style.left = pts[i][0] + 'px'; b.style.top = pts[i][1] + 'px';
        b.style.setProperty('--fx', (cx - pts[i][0]) + 'px'); b.style.setProperty('--fy', (cy - pts[i][1]) + 'px');
        b.style.setProperty('--tx', (-Math.sin(pts[i][2]) * 10).toFixed(1)); b.style.setProperty('--ty', (Math.cos(pts[i][2]) * 10).toFixed(1));
        var label = NS_I18N.t(it[1]);
        b.setAttribute('aria-label', label + (it[4] ? ', ' + it[4] : ''));
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[it[0]] + '</svg>';
        var l = document.createElement('span'); l.className = 'orb-l'; l.textContent = label; b.appendChild(l);
        if (pts[i][0] - S / 2 - 140 < 0) b.classList.add('lb-below');
        if (it[4]) { var bd = document.createElement('span'); bd.className = 'xm-badge'; bd.textContent = String(it[4]); b.appendChild(bd); }
        var lp = 0, held = false;
        b.addEventListener('pointerdown', function(e) { held = false; if (e.pointerType === 'mouse') return; lp = setTimeout(function() { held = true; ring.querySelectorAll('.lb-on').forEach(function(x) { x.classList.remove('lb-on'); }); b.classList.add('lb-on'); }, 380); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function(ev) { b.addEventListener(ev, function() { clearTimeout(lp); }); });
        b.addEventListener('click', function(e) { if (held) { e.preventDefault(); held = false; setTimeout(function() { b.classList.remove('lb-on'); }, 1400); return; } close(false); setTimeout(it[3], 10); });
        ring.appendChild(b);
      });
    }
    function setOpen(v, focusBtn) {
      if (open === v) return; open = v;
      if (v) build();
      document.body.classList.toggle('orb-open', v);
      btn.setAttribute('aria-expanded', String(v));
      btn.setAttribute('aria-label', NS_I18N.t(v ? 'Close' : 'Profile and settings'));
      if (v) { var f = ring.querySelector('.orb-it'); if (f) setTimeout(function() { f.focus({ preventScroll: true }); }, 60); }
      else { ring.style.transform = ''; if (focusBtn) btn.focus({ preventScroll: true }); }
    }
    function close(focusBtn) { setOpen(false, focusBtn); }
    btn.addEventListener('click', function() { setOpen(!open, true); });
    menu.querySelector('.orb-dim').addEventListener('click', function() { close(true); });
    document.addEventListener('keydown', function(e) {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (/^Arrow/.test(e.key)) {
        var all = Array.prototype.slice.call(ring.querySelectorAll('.orb-it')), k = all.indexOf(document.activeElement);
        var d = (e.key === 'ArrowUp' || e.key === 'ArrowRight') ? 1 : -1; e.preventDefault();
        var n = all[(k + d + all.length) % all.length]; if (n) n.focus();
      }
      if (e.key === 'Tab') { var its = ring.querySelectorAll('.orb-it'); if (!its.length) return; var first = its[0], last = its[its.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); btn.focus(); } else if (!e.shiftKey && document.activeElement === btn) { e.preventDefault(); first.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); btn.focus(); } }
    }, true);
    /* a swipe down on the ring closes it */
    var sy = null;
    menu.addEventListener('touchstart', function(e) { sy = e.touches[0].clientY; }, { passive: true });
    menu.addEventListener('touchmove', function(e) { if (sy != null && e.touches[0].clientY - sy > 60) { sy = null; close(false); } }, { passive: true });
    window.addEventListener('resize', function() { if (open) close(false); });
    document.addEventListener('sheetopen', function() { if (open) close(false); });
    /* the floating button carries the same picture and badges as the old profile button */
    function sync() {
      var src = document.getElementById('avatarBtnFace'), face = document.getElementById('orbFace');
      if (src && face && face.innerHTML !== src.innerHTML) { face.innerHTML = src.innerHTML; face.style.cssText = src.style.cssText; }
      var eb = document.getElementById('eventBadge'), ob = document.getElementById('orbBadge');
      if (eb && ob) { var n = !eb.hidden && document.getElementById('eventBtn') && !document.getElementById('eventBtn').hidden ? eb.textContent : ''; ob.hidden = !n; ob.textContent = n; }
      var seen = ''; try { seen = localStorage.getItem('notesino_seen_v2_0') || ''; } catch (e) {}
      var dot = document.getElementById('orbDot'); if (dot) dot.hidden = !!seen || !(ob && ob.hidden);
      var u = loadUser(); if (!open) btn.setAttribute('aria-label', NS_I18N.t('Profile and settings') + (u && u.profile ? ': ' + u.profile.name : ''));
    }
    var mo = new MutationObserver(sync);
    ['avatarBtnFace', 'eventBadge', 'eventBtn'].forEach(function(id) { var el = document.getElementById(id); if (el) mo.observe(el, { attributes: true, childList: true, subtree: true, characterData: true }); });
    document.addEventListener('sheetclose', sync);
    sync();
    window.NotesinoOrbit = { open: function() { setOpen(true); }, close: function() { close(false); }, layout: layout, sync: sync };
  })();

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

