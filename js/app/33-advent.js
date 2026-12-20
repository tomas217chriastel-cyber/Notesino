/** The gift (swipe three times to open) and the advent calendar.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ----- the gift: swipe across it three times to open ----- */
  var XG_COL = { red: ['#d62839', '#f2c14e'], green: ['#2f7a57', '#f2f2f2'], blue: ['#2563eb', '#f2c14e'] };
  var xg = null;
  function xgBuild() {
    if (xg) return xg;
    var ov = ttEl('div', 'xg-ov'); ov.id = 'giftOverlay'; ov.hidden = true; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Advent gift');
    ov.innerHTML = '<div class="xg-stage" tabindex="0" aria-label="Gift. Swipe across it three times to open it, or press Enter."><div class="xg-floor"></div><div class="xg-gw"><div class="xg-gift"><div class="xg-f ft"></div><div class="xg-f bk"></div><div class="xg-f lf"></div><div class="xg-f rt"></div><div class="xg-f tp"></div><div class="xg-f bt"></div><div class="xg-bow"><i></i><i></i><b></b></div><div class="xg-bow b2"><i></i><i></i></div></div></div><canvas class="xg-trail"></canvas></div>' +
      '<div class="xg-hud"><span class="xg-day"></span><span class="xg-pips" aria-hidden="true"><i></i><i></i><i></i></span><span class="xg-more"></span><button class="xg-x" type="button" aria-label="Later">×</button></div>' +
      '<div class="xg-hint"><span>Swipe across the gift 3 times</span><button type="button" class="xg-open">Open it for me</button></div>' +
      '<div class="xg-reveal" hidden><div class="xg-rays"></div><div class="xg-card"><span class="xg-kind"></span><h3 class="xg-name"></h3><div class="xg-pv"></div><p class="xg-note"></p><div class="xg-btns"><button class="xg-btn xg-use" type="button">Use it</button><button class="xg-btn ghost xg-next" type="button">Next gift</button><button class="xg-btn ghost xg-done" type="button">Done</button></div></div></div>';
    document.body.appendChild(ov);
    var q = function(s) { return ov.querySelector(s); };
    xg = { ov: ov, stage: q('.xg-stage'), gw: q('.xg-gw'), trail: q('.xg-trail'), ctx: q('.xg-trail').getContext('2d'), day: 0, cuts: 0, busy: false, pts: [], sparks: [], entry: null, down: false, raf: 0, q: q };
    var st = xg.stage;
    var local = function(e) { var r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; };
    var box = function() { var r = xg.gw.getBoundingClientRect(), s = st.getBoundingClientRect(); return { x: r.left - s.left - 12, y: r.top - s.top - 34, w: r.width + 24, h: r.height + 46 }; };
    var inside = function(p, b) { return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h; };
    st.addEventListener('pointerdown', function(e) { if (xg.busy) return; xg.down = true; try { st.setPointerCapture(e.pointerId); } catch (er) {} xg.pts = [local(e)]; xg.entry = null; });
    st.addEventListener('pointermove', function(e) {
      if (!xg.down || xg.busy) return;
      var p = local(e); xg.pts.push(p); if (xg.pts.length > 24) xg.pts.shift();
      var b = box(), inn = inside(p, b);
      if (inn && !xg.entry) xg.entry = xg.pts[Math.max(0, xg.pts.length - 2)];
      if (!inn && xg.entry) { xgTry(xg.entry, p); xg.entry = null; }
    });
    var up = function() { xg.down = false; if (xg.entry && xg.pts.length) xgTry(xg.entry, xg.pts[xg.pts.length - 1]); xg.entry = null; };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    var auto = function() { if (xg.busy || !q('.xg-reveal').hidden) return; var s = st.getBoundingClientRect(), y = s.height / 2 - 20; xgSlice({ x: s.width / 2 - 110, y: y - 30 + xg.cuts * 26 }, { x: s.width / 2 + 110, y: y + 12 + xg.cuts * 8 }); };
    st.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); auto(); } });
    q('.xg-open').addEventListener('click', function() { auto(); setTimeout(auto, 280); setTimeout(auto, 560); });
    q('.xg-x').addEventListener('click', function() { try { localStorage.setItem(XG_SNOOZE, xmTodayKey()); } catch (e) {} xgClose(); });
    q('.xg-done').addEventListener('click', xgClose);
    q('.xg-next').addEventListener('click', function() { var w = xmWaiting(); if (w.length) xgLoad(w[0]); else xgClose(); });
    q('.xg-use').addEventListener('click', function() { var r = xmRewardFor(xg.day); if (r) { xmUse(r, true); q('.xg-use').textContent = 'In use'; q('.xg-use').disabled = true; } });
    ov.addEventListener('keydown', function(e) { if (e.key === 'Escape') q('.xg-x').click(); });
    new (window.ResizeObserver || function() { this.observe = function() {}; })(function() { var r = st.getBoundingClientRect(); xg.trail.width = r.width; xg.trail.height = r.height; }).observe(st);
    return xg;
  }
  function xgTry(a, b) { var d = Math.hypot(b.x - a.x, b.y - a.y), dt = Math.max(1, b.t - a.t); if (d < 70 || d / dt < .3) return; xgSlice(a, b); }
  function xgSlice(a, b) {
    if (xg.busy) return;
    xg.cuts++; xgPips(); xg.q('.xg-hint').hidden = true;
    var c = ttEl('div', 'xg-cut'), len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    c.style.cssText = 'left:' + a.x + 'px;top:' + a.y + 'px;width:' + len + 'px;transform:rotate(' + ang + 'rad)'; xg.stage.appendChild(c);
    xg.gw.classList.remove('hit'); void xg.gw.offsetWidth; xg.gw.classList.add('hit');
    if (navigator.vibrate) { try { navigator.vibrate(14); } catch (e) {} }
    xgBurst((a.x + b.x) / 2, (a.y + b.y) / 2, 18, ['#fff', '#f2c14e']);
    if (xg.cuts >= 3) { xg.busy = true; setTimeout(function() { xgSplit(ang); }, 160); }
  }
  function xgSplit(ang) {
    xg.stage.querySelectorAll('.xg-cut').forEach(function(x) { x.remove(); });
    ['a', 'b'].forEach(function(side) {
      var h = ttEl('div', 'xg-half ' + side); h.style.rotate = ang + 'rad';
      var inn = ttEl('div', 'xg-in'); inn.style.rotate = (-ang) + 'rad';
      var cl = xg.gw.cloneNode(true); cl.classList.remove('hit'); inn.appendChild(cl); h.appendChild(inn); xg.stage.appendChild(h);
    });
    xg.gw.style.visibility = 'hidden';
    var s = xg.stage.getBoundingClientRect(); xgBurst(s.width / 2, s.height / 2, 70, ['#e5383b', '#2f7a57', '#f2c14e', '#ffffff', '#7cc4ff']);
    if (navigator.vibrate) { try { navigator.vibrate([20, 40, 30]); } catch (e) {} }
    setTimeout(xgReveal, 420);
  }
  function xgBurst(x, y, n, cols) { for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = 2 + Math.random() * 6; xg.sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 1, c: cols[i % cols.length], r: 2 + Math.random() * 3 }); } }
  function xgDraw() {
    if (!xg || xg.ov.hidden) return;
    xg.raf = requestAnimationFrame(xgDraw);
    var x = xg.ctx, cv = xg.trail; x.clearRect(0, 0, cv.width, cv.height);
    var now = performance.now(); xg.pts = xg.pts.filter(function(p) { return now - p.t < 220; });
    if (xg.pts.length > 1 && xg.down) { x.lineCap = 'round'; for (var i = 1; i < xg.pts.length; i++) { var k = i / xg.pts.length; x.strokeStyle = 'rgba(255,248,220,' + k.toFixed(2) + ')'; x.shadowColor = '#f2c14e'; x.shadowBlur = 14; x.lineWidth = 2 + k * 7; x.beginPath(); x.moveTo(xg.pts[i - 1].x, xg.pts[i - 1].y); x.lineTo(xg.pts[i].x, xg.pts[i].y); x.stroke(); } x.shadowBlur = 0; }
    xg.sparks = xg.sparks.filter(function(p) { return p.life > 0; });
    xg.sparks.forEach(function(p) { p.x += p.vx; p.y += p.vy; p.vy += .18; p.life -= .016; x.globalAlpha = Math.max(0, p.life); x.fillStyle = p.c; x.fillRect(p.x, p.y, p.r, p.r * 1.6); });
    x.globalAlpha = 1;
  }
  function xgPips() { xg.ov.querySelectorAll('.xg-pips i').forEach(function(p, i) { p.classList.toggle('on', i < xg.cuts); }); }
  function xgLoad(day) {
    xgBuild();
    xg.day = day; xg.cuts = 0; xg.busy = false; xg.sparks = []; xg.pts = [];
    xg.stage.querySelectorAll('.xg-cut,.xg-half').forEach(function(x) { x.remove(); });
    xg.gw.style.visibility = ''; xg.q('.xg-reveal').hidden = true; xg.q('.xg-hint').hidden = false;
    var c = XG_COL[xmGiftColor(day)]; xg.gw.style.setProperty('--gc', c[0]); xg.gw.style.setProperty('--rb', c[1]);
    xg.q('.xg-day').textContent = 'December ' + day;
    var w = xmWaiting().length; xg.q('.xg-more').textContent = w > 1 ? (w - 1) + ' more waiting' : '';
    xgPips();
  }
  function xgOpenDay(day) {
    xgLoad(day); xg.ov.hidden = false; requestAnimationFrame(function() { xg.ov.classList.add('on'); var r = xg.stage.getBoundingClientRect(); xg.trail.width = r.width; xg.trail.height = r.height; xg.stage.focus({ preventScroll: true }); });
    cancelAnimationFrame(xg.raf); xgDraw();
  }
  function xgClose() { if (!xg) return; xg.ov.classList.remove('on'); setTimeout(function() { xg.ov.hidden = true; }, 220); xmRefreshEvent(); if (xaSheet && xaSheet.classList.contains('open')) xaRender(); }
  function xgReveal() {
    var s = xmState(), r = xmRewardFor(xg.day); if (!r) return xgClose();
    s.got[xg.day] = r.id; saveSettings(); xmRefreshEvent(); if (xmBadges().length) xpChanged(false);
    var q = xg.q;
    q('.xg-kind').textContent = r.kind + ' · December ' + xg.day; q('.xg-name').textContent = r.n;
    var pv = q('.xg-pv'); pv.innerHTML = '';
    xmRewardArt(r, pv, true);
    var left = xmWaiting().length;
    q('.xg-note').textContent = left ? left + (left === 1 ? ' more gift' : ' more gifts') + ' waiting' : (Object.keys(s.got).length >= XDAYS ? 'You opened every window! The Advent ' + s.y + ' badge is on your profile.' : 'That was the last one for now. Come back tomorrow.');
    q('.xg-next').hidden = !left; q('.xg-done').hidden = !!left;
    var use = q('.xg-use'); use.disabled = false; use.textContent = 'Use it';
    q('.xg-reveal').hidden = false;
  }
  /* small picture of a reward (gift card, calendar, item list) */
  function xmRewardArt(r, el, big) {
    var mine = xpMine();
    if (r.t === 'banner') { var c = document.createElement('canvas'); el.appendChild(c); xfxPaint(c, r.v); }
    else if (r.t === 'deco') { var w = ttEl('span', 'xp-mini'); if (big) w.style.cssText = 'width:62px;height:62px'; var a = ttEl('span', 'av'); if (big) a.style.cssText = 'width:62px;height:62px;font-size:24px'; renderAvatar(a, { name: mine.name, picture: xpRelUrl(mine.picture) }); w.appendChild(a); var d = ttEl('span'); xmDeco(d, r.v); if (!big) d.style.inset = '-7px'; w.appendChild(d); el.appendChild(w); }
    else if (r.t === 'name') { var s = ttEl('span', 'xp-ns'); s.style.fontSize = big ? '26px' : '13px'; el.appendChild(s); xmName(s, big ? mine.name : 'Aa', r.v, big ? 26 : 15); }
    else if (r.t === 'effect') { el.appendChild(ttEl('span', null, r.v === 'snow' ? '❄' : '✦')); if (big) { var cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; el.style.position = 'relative'; el.appendChild(cv); requestAnimationFrame(function() { xmParticles(cv, { kind: r.v }, 1400); }); } }
    else { var ic = { snow: '❄', tt: '▦', cards: '✦', garland: '✵', tree: '★' }[r.v[0]] || '★'; el.appendChild(ttEl('span', null, ic)); if (big) el.appendChild(ttEl('span', 'xg-note', ' Switch it on in Appearance any time')); }
  }
  /* put a reward to use */
  function xmUse(r, on) {
    var p = xpProf();
    if (r.t === 'banner') p.banner = on ? { k: 'fx', v: r.v } : { k: 'fx', v: 'plasma' };
    else if (r.t === 'deco') p.deco = on ? r.v : '';
    else if (r.t === 'name') p.nameStyle = on ? r.v : '';
    else if (r.t === 'effect') p.effect = on ? r.v : '';
    else { var fx = xmFx(); fx[r.v[0]] = on ? r.v[1] : ''; saveSettings(); xmApplyLooks(); renderTimetable(); if (typeof openSection !== 'undefined' && openSection === 'today') renderToday(); return; }
    xpChanged(false);
  }
  function xmInUse(r) {
    var p = xpProf();
    if (r.t === 'banner') return p.banner && p.banner.k === 'fx' && p.banner.v === r.v;
    if (r.t === 'deco') return p.deco === r.v;
    if (r.t === 'name') return p.nameStyle === r.v;
    if (r.t === 'effect') return p.effect === r.v;
    return xmLookOn(r.v[0], r.v[1]);
  }

  /* ----- the advent calendar ----- */
  var xaSheet = document.getElementById('adventSheet');
  var XA_DOORS = ['#a4161a', '#1f5c45', '#1d3a70', '#7a4b0a', '#5b1f4f', '#285a6e'];
  function xaRender() {
    var body = document.getElementById('xaBody'); if (!body) return;
    var ev = xmEvent(), s = xmState(), opened = Object.keys(s.got).length;
    body.innerHTML = '';
    /* status cards: progress, waiting gifts, days left, what you own */
    var waiting = ev.active ? xmWaiting() : [], ownedN = XREW.filter(function(r) { return xmOwned(r.id); }).length;
    var now0 = xmNow(), xmas = new Date(now0.getFullYear(), 11, 25), toXmas = Math.ceil((xmas - new Date(now0.getFullYear(), now0.getMonth(), now0.getDate())) / 86400000);
    var hero = ttEl('div', 'ns-hero xa-hero');
    var stat = function(ic, color, label, value, go, on) {
      var b = ttEl('button', 'ns-stat' + (on ? ' on' : '')); b.type = 'button';
      b.innerHTML = '<span class="ns-stat-ic" style="--c:' + color + '">' + nsIco(ic, 20) + '</span><span class="ns-stat-t"><small></small><b></b></span>';
      b.querySelector('small').textContent = label; b.querySelector('b').textContent = value; b.setAttribute('aria-label', label + ': ' + value);
      if (go) b.addEventListener('click', go); else b.disabled = true;
      hero.appendChild(b); return b;
    };
    var pg = stat('gift', '#a4161a', 'Opened', opened + ' of ' + XDAYS);
    var bar = ttEl('span', 'xa-bar'); var fill = ttEl('i'); fill.style.width = Math.round(opened / XDAYS * 100) + '%'; bar.appendChild(fill); pg.querySelector('.ns-stat-t').appendChild(bar);
    stat('sparkle', '#d97706', 'Waiting', waiting.length ? waiting.length + (waiting.length === 1 ? ' gift' : ' gifts') : 'All caught up', waiting.length ? function() { closeSheets(); xgOpenDay(waiting[0]); } : null, waiting.length > 0);
    stat('star', '#1f5c45', ev.active && toXmas > 0 ? 'Christmas in' : 'Season', ev.active && toXmas > 0 ? toXmas + (toXmas === 1 ? ' day' : ' days') : ev.active ? 'Merry Christmas' : 'Over', null);
    stat('palette', '#1d3a70', 'Your items', ownedN + (ownedN === 1 ? ' item' : ' items'), function() { var d = body.querySelector('.xa-own'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    body.appendChild(hero);
    if (!ev.active) body.appendChild(ttEl('p', 'sec-note', 'The advent calendar is over. What you opened stays yours.'));
    var cal = ttEl('div', 'xa-cal');
    xmSlots().forEach(function(d, i) {
      var r = s.got[d] ? xmRew(s.got[d]) : null, state = r ? 'open' : !ev.active ? 'lost' : d <= ev.open ? 'ready' : 'locked';
      var w = ttEl('button', 'xa-win ' + state); w.type = 'button';
      w.setAttribute('aria-label', 'December ' + d + ': ' + (r ? r.n : state === 'ready' ? 'ready to open' : state === 'lost' ? 'not opened' : 'opens on its day'));
      var bx = ttEl('span', 'xa-bx'); if (r) bx.appendChild(ttEl('b', null, r.n));
      var door = ttEl('span', 'xa-door', String(d)); var col = XA_DOORS[i % XA_DOORS.length]; door.style.background = 'linear-gradient(150deg,' + col + ',color-mix(in srgb,' + col + ' 70%,#000))';
      if (state === 'locked') { var dd = d - (xmNow().getMonth() === 11 ? xmNow().getDate() : 0); door.appendChild(ttEl('small', null, 'in ' + dd + ' day' + (dd > 1 ? 's' : ''))); }
      w.appendChild(bx); w.appendChild(door);
      w.addEventListener('click', function() { if (state === 'ready') { closeSheets(); xgOpenDay(d); } });
      cal.appendChild(w);
    });
    body.appendChild(cal);
    var owned = XREW.filter(function(r) { return xmOwned(r.id); });
    var own = document.createElement('details'); own.className = 'ns-sec xa-own';
    var osum = document.createElement('summary');
    osum.innerHTML = '<span class="ns-sec-ic" style="--c:#1d3a70">' + nsIco('palette', 19) + '</span><span class="ns-sec-t"><b>Your festive items</b><small></small></span><span class="ns-sec-chev">' + nsIco('chevron', 18) + '</span>';
    var inUse = owned.filter(function(r) { return xmInUse(r); }).length;
    osum.querySelector('small').textContent = owned.length ? owned.length + ' owned · ' + inUse + ' in use' : 'Open windows to collect looks';
    own.appendChild(osum); var obody = ttEl('div', 'ns-sec-body'); own.appendChild(obody);
    try { own.open = localStorage.getItem('notesino_xa_own_open') === '1'; } catch (e) {}
    own.addEventListener('toggle', function() { try { localStorage.setItem('notesino_xa_own_open', own.open ? '1' : '0'); } catch (e) {} });
    body.appendChild(own);
    if (!owned.length) { obody.appendChild(ttEl('p', 'ui-empty', 'Nothing yet')); return; }
    var list = ttEl('div', 'xa-items');
    owned.forEach(function(r) {
      var row = ttEl('label', 'xa-item'); var ic = ttEl('span', 'xa-ico'); xmRewardArt(r, ic, false); row.appendChild(ic);
      var t = ttEl('span'); t.appendChild(ttEl('b', null, r.n)); t.appendChild(ttEl('small', null, r.kind)); row.appendChild(t);
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = xmInUse(r); cb.setAttribute('aria-label', 'Use ' + r.n);
      cb.addEventListener('change', function() { xmUse(r, cb.checked); xaRender(); });
      row.appendChild(cb); list.appendChild(row);
    });
    obody.appendChild(list);
    var look = ttEl('button', 'btn btn-secondary btn-small', 'More looks in Appearance'); look.type = 'button'; look.style.marginTop = '10px';
    look.addEventListener('click', function() { closeSheets(); try { localStorage.setItem('notesino_ap_tab_v1', 'Festive'); } catch (e) {} if (typeof openAppearance === 'function') openAppearance(); });
    obody.appendChild(look);
  }
  function xaOpen() { xaRender(); openSheet(xaSheet); }
  function xmRefreshEvent() {
    var b = document.getElementById('eventBtn'); if (!b) return;
    var ev = xmEvent(); b.hidden = !ev.active; document.getElementById('moreAdventBtn').hidden = !ev.active;
    var n = ev.active ? xmWaiting().length : 0, bd = document.getElementById('eventBadge');
    bd.hidden = !n; bd.textContent = String(n);
    b.setAttribute('aria-label', 'Advent calendar' + (n ? ', ' + n + (n === 1 ? ' gift' : ' gifts') + ' waiting' : ''));
  }
  /* on opening the app: the oldest waiting gift, one after another. It never
     interrupts: once you have started typing or tapping, it waits behind the
     gift button instead. "Later" is remembered on this device until tomorrow. */
  var XG_SNOOZE = 'notesino_gift_snooze_v1', xmTouched = false;
  ['pointerdown', 'keydown', 'wheel'].forEach(function(t) { window.addEventListener(t, function() { xmTouched = true; }, { capture: true, once: true }); });
  function xmMaybePopup(tries) {
    var ev = xmEvent(); if (!ev.active || window.__notesinoLoadFailed || xmTouched) return;
    var snoozed = ''; try { snoozed = localStorage.getItem(XG_SNOOZE) || ''; } catch (e) {}
    var w = xmWaiting(); if (!w.length || snoozed === xmTodayKey()) return;
    var ae = document.activeElement; if (ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) return;
    if (document.querySelector('.sheet.open') || document.querySelector('.subject-modal-overlay.show')) { if ((tries || 0) < 12) setTimeout(function() { xmMaybePopup((tries || 0) + 1); }, 5000); return; }
    xgOpenDay(w[0]);
  }

  /* Appearance: the festive looks you own */
  function xmAppearanceSection(body, sec) {
    if (!XREW) return;
    var fx = xmFx();
    var pick = function(key, val) { fx[key] = val; saveSettings(); xmApplyLooks(); apRender(); };
    sec('Background', 'Animated backgrounds are drawn with shaders and pause when the app is hidden.');
    body.appendChild(ttEl('p', 'sheet-hint ap-subhead', 'Animated'));
    var bgr = ttEl('div', 'xp-grid');
    bgr.appendChild(xpOpt('None', !fx.bg && !(ap().wall && ap().wall.k), false, function(th) { th.classList.add('xp-th-page'); }, function() { ap().wall = {}; pick('bg', ''); }));
    XBG.forEach(function(id) { var k = id.slice(3); bgr.appendChild(xpOpt(XFX[id].n, fx.bg === k, false, function(th) { var c = document.createElement('canvas'); th.appendChild(c); xfxPaint(c, id); }, function() { ap().wall = {}; if (typeof apApplyWall === 'function') { saveSettings(); apApplyWall(); } pick('bg', k); })); });
    body.appendChild(bgr);
    if (typeof apWallTiles === 'function') apWallTiles(body);
    body.appendChild(ttEl('p', 'sheet-hint ap-subhead', 'Effects quality'));
    var qseg = ttEl('div', 'ap-opts'); qseg.setAttribute('role', 'group'); qseg.setAttribute('aria-label', 'Effects quality');
    [['auto', 'Auto'], ['full', 'Full'], ['calm', 'Calm']].forEach(function(o) { var a = ap(), on = (a.fxq || 'auto') === o[0]; qseg.appendChild(apOptTile(o[1], on, ap2Svg(AP_OPT_ICONS['fxq:' + o[0]], 26), function() { ap().fxq = o[0] === 'auto' ? '' : o[0]; saveSettings(); if (typeof xqUpdate === 'function') xqUpdate(); xmApplyLooks(); apRender(); }, 'ap-opt-ic')); });
    body.appendChild(qseg);
    if (typeof xqLabel === 'function') body.appendChild(ttEl('p', 'sheet-hint', xqLabel() + '. Calm uses fewer frames and fewer particles to save battery.'));
    sec('Card effect', 'Moves on every lesson card.');
    var cg = ttEl('div', 'xp-grid'), cur = document.body.getAttribute('data-cardfx') || '';
    var cardArt = function(k) { return function(th) { var w = ttEl('span', 'xp-cardprev'); if (k) w.setAttribute('data-cardfx', k); w.appendChild(ttEl('span', 'xp-lc', 'MAT')); th.appendChild(w); th.classList.add('xp-th-light'); }; };
    cg.appendChild(xpOpt('None', !cur, false, cardArt(''), function() { pick('cards', ''); }));
    Object.keys(XCARDFX).forEach(function(k) { cg.appendChild(xpOpt(XCARDFX[k], cur === k, false, cardArt(k), function() { pick('cards', k); })); });
    [['tw', 'a-tw', 'Twinkling'], ['fr', 'a-fr', 'Frosted']].forEach(function(o) { if (xmOwned(o[1])) cg.appendChild(xpOpt(o[2], cur === o[0], false, cardArt(o[0]), function() { pick('cards', o[0]); })); });
    body.appendChild(cg);
    var owned = XREW.filter(function(r) { return r.t === 'look' && xmOwned(r.id); });
    if (!owned.length && !xmEvent().active) return;
    sec('Festive', owned.length ? 'Christmas looks from the advent calendar.' : 'Open windows in the advent calendar to get snowy backgrounds, festive timetables and more.');
    owned.forEach(function(r) {
      var l = ttEl('label', 'sheet-switch'); l.appendChild(ttEl('span', null, r.n));
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = xmInUse(r);
      cb.addEventListener('change', function() { xmUse(r, cb.checked); apRender(); });
      l.appendChild(cb); body.appendChild(l);
    });
    if (xmEvent().active) { var b = ttEl('button', 'btn btn-secondary btn-small', 'Open the advent calendar'); b.type = 'button'; b.style.marginTop = '6px'; b.addEventListener('click', xaOpen); body.appendChild(b); }
  }

  document.getElementById('eventBtn').addEventListener('click', xaOpen);
  [['moreProfileBtn', xpOpen], ['moreFriendsBtn', xfOpen], ['moreAdventBtn', xaOpen]].forEach(function(m) { document.getElementById(m[0]).addEventListener('click', function() { moreMenu.classList.remove('open'); m[1](); }); });
  document.getElementById('accountProfileBtn').addEventListener('click', xpOpen);
  document.getElementById('accountFriendsBtn').addEventListener('click', xfOpen);
  document.getElementById('shareBtn').addEventListener('click', function() { setTimeout(xfShareList, 0); });
  xmApplyLooks(); xmRefreshEvent(); xpRefreshFaces(); xsRenderSettingsRow();
  setInterval(xmRefreshEvent, 60000);
  setTimeout(xmMaybePopup, 1400);

