/** Appearance part two: accent colour, background, paper, font, seasons, app icon and the icon-tile Appearance sheet.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ===================== Appearance, part two: accent, background, paper, font, season, app icon ===================== */
  var ap2Ready = false, apOpenPal = '';
  function ap2Svg(inner, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>'; }

  /* ----- accent colour -----
     Every violet in the app's stylesheets (light and dark) is turned to the
     chosen hue once, saved, and loaded before the first paint next time.
     Each colour keeps its brightness, so contrast never changes. */
  var AP_ACCENTS = { violet: { n: 'Ink', c: '#2546c8' }, purple: { n: 'Violet', c: '#7c3aed', h: 263 }, ocean: { n: 'Ocean', c: '#0369a1', h: 199 }, rose: { n: 'Rose', c: '#be123c', h: 343 }, mint: { n: 'Mint', c: '#047857', h: 160, s: .75 }, amber: { n: 'Amber', c: '#b45309', h: 30 }, graphite: { n: 'Graphite', c: '#475569', h: 222, s: .14 } };
  var AC_KEY = 'notesino_accent_css_v1';
  function acLum(rgb) { var f = function(v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(rgb[0]) + .7152 * f(rgb[1]) + .0722 * f(rgb[2]); }
  function acSpec() {
    var a = ap(), k = a.accent || 'violet'; if (k === 'violet') return null;
    var base;
    if (k === 'custom') { var c = dkParse(a.accentHex || '#0ea5e9') || [14, 165, 233, 1], hh = dkHsl(c[0], c[1], c[2]); base = { h: hh[0] * 360, s: hh[1] < .2 ? Math.max(.08, hh[1]) : null }; }
    else base = { h: AP_ACCENTS[k].h, s: AP_ACCENTS[k].s };
    return base;
  }
  function acMap(c, A) {
    var h = dkHsl(c[0], c[1], c[2]), deg = h[0] * 360;
    if (h[1] < .22 || deg < 205 || deg > 255) return null;
    var nh = ((((A.h + (deg - 228)) % 360) + 360) % 360) / 360, ns = A.s != null ? Math.min(h[1], A.s) : h[1];
    /* keep the original brightness (relative luminance), so every text/background pair
       stays exactly as readable as in the violet design, whatever the hue */
    var want = acLum(c), lo = 0, hi = 1; want = want > .18 ? Math.min(1, want * 1.06) : want * .94; /* a hair further from mid-grey */
    for (var i = 0; i < 18; i++) { var mid = (lo + hi) / 2; if (acLum(dkRgb(nh, ns, mid)) < want) lo = mid; else hi = mid; }
    return dkOut(dkRgb(nh, ns, (lo + hi) / 2), c[3]);
  }
  function acSel(sel) {
    return sel.split(',').map(function(s) {
      s = s.trim(); var m = /^html\[data-theme="dark"\]/.exec(s);
      if (m) return 'html[data-accent][data-theme="dark"]' + s.slice(m[0].length);
      if (/^(:root|html)\b/.test(s)) return s.replace(/^(:root|html)/, 'html[data-accent]:not([data-theme="dark"])');
      return 'html[data-accent]:not([data-theme="dark"]) ' + s;
    }).join(', ');
  }
  function acRules(rules, A) {
    var out = '';
    Array.prototype.forEach.call(rules, function(r) {
      if (r.type === 1) {
        var decls = '';
        for (var i = 0; i < r.style.length; i++) {
          var p = r.style[i], v = r.style.getPropertyValue(p); if (!v) continue;
          var nv = v;
          if (/^--/.test(p) && /^\s*\d+\s*,\s*\d+\s*,\s*\d+\s*$/.test(v)) { var t = v.split(',').map(Number), m = acMap([t[0], t[1], t[2], 1], A); if (m) { var mm = /\((\d+), (\d+), (\d+)/.exec(m); nv = mm[1] + ', ' + mm[2] + ', ' + mm[3]; } }
          else nv = dkMap(v, function(c) { return acMap(c, A) || dkOut([c[0], c[1], c[2]], c[3]); });
          if (nv !== v && nv.replace(/\s/g, '') !== v.replace(/\s/g, '') && !/^(white|black)$/.test(v.trim())) decls += p + ': ' + nv + (r.style.getPropertyPriority(p) ? ' !important' : '') + '; ';
        }
        if (decls && r.selectorText) out += acSel(r.selectorText) + ' { ' + decls + '}\n';
      } else if (r.type === 4 && r.cssRules) { var inner = acRules(r.cssRules, A); if (inner) out += '@media ' + r.media.mediaText + ' {\n' + inner + '}\n'; }
      else if (r.type === 12 && r.cssRules) { var inner2 = acRules(r.cssRules, A); if (inner2) out += '@supports ' + r.conditionText + ' {\n' + inner2 + '}\n'; }
    });
    return out;
  }
  function acEnsure() {
    var a = ap(), k = a.accent || 'violet', root = document.documentElement, el = document.getElementById('accentCss');
    if (k === 'violet') { root.removeAttribute('data-accent'); if (el) el.remove(); return; }
    root.setAttribute('data-accent', k);
    var key = 'a2|' + k + '|' + (a.accentHex || '') + '|' + dkBuildId() + '|' + (apIsDark() ? 1 : 0);
    if (el && el.getAttribute('data-key') === key) { document.head.appendChild(el); return; }
    var A = acSpec(), css = '';
    Array.prototype.forEach.call(document.styleSheets, function(sh) { if (sh.ownerNode && sh.ownerNode.id === 'accentCss') return; var rules; try { rules = sh.cssRules; } catch (e) { return; } if (rules) css += acRules(rules, A); });
    if (!el) { el = document.createElement('style'); el.id = 'accentCss'; }
    el.textContent = css; el.setAttribute('data-key', key); document.head.appendChild(el);
    try { localStorage.setItem(AC_KEY, JSON.stringify({ key: key, accent: k, css: css })); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta && !apIsDark()) meta.setAttribute('content', '#f4f2ed');
  }

  /* ----- background: gradients and your own photo (the animated ones live in fx.bg) ----- */
  var AP_WALLS = {
    sunset: { n: 'Sunset', l: 'linear-gradient(160deg,#ffe2cc,#fbd0e6 52%,#d8e0f9)', d: 'linear-gradient(160deg,#3a1d2e,#202028 52%,#111114)' },
    ocean: { n: 'Ocean', l: 'linear-gradient(165deg,#dff3ff,#e3ecff 50%,#e5ebfe)', d: 'linear-gradient(165deg,#0b2236,#13213f 50%,#111114)' },
    forest: { n: 'Forest', l: 'linear-gradient(165deg,#e5f6ea,#eef6e6 50%,#f4efe2)', d: 'linear-gradient(165deg,#0f241c,#14231c 50%,#111a14)' },
    lavender: { n: 'Lavender', l: 'linear-gradient(165deg,#ebeffe,#ffe9f6 55%,#eef0ff)', d: 'linear-gradient(165deg,#1c1c22,#1e1e24 55%,#141419)' },
    peach: { n: 'Peach', l: 'linear-gradient(165deg,#fff1e6,#ffe6e1 50%,#fff6dc)', d: 'linear-gradient(165deg,#2e1a14,#2c1618 50%,#241d12)' }
  };
  var WALL_KEY = 'notesino_wallpaper_v1';
  function apWallPhoto() { try { return localStorage.getItem(WALL_KEY) || ''; } catch (e) { return ''; } }
  /* the photo's strongest colour (saturated, not too dark or light) becomes the accent */
  function apPhotoColour(src) {
    return new Promise(function(res) {
      var im = new Image(); im.onload = function() {
        var c = document.createElement('canvas'), n = 48; c.width = n; c.height = n; var x = c.getContext('2d'); x.drawImage(im, 0, 0, n, n);
        var d = x.getImageData(0, 0, n, n).data, bins = {}, best = null;
        for (var i = 0; i < d.length; i += 4) {
          var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, sat = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
          if (sat < 0.25 || l < 0.18 || l > 0.82) continue;
          var k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5), e = bins[k] || (bins[k] = { n: 0, r: 0, g: 0, b: 0, s: 0 });
          e.n++; e.r += r; e.g += g; e.b += b; e.s += sat;
        }
        Object.keys(bins).forEach(function(k) { var e = bins[k], score = e.n * (0.5 + e.s / e.n); if (!best || score > best.score) best = { score: score, e: e }; });
        if (!best) { res(''); return; }
        var h = function(v) { return ('0' + Math.round(v).toString(16)).slice(-2); }, e = best.e;
        /* a little darker so white text on it stays readable */
        res('#' + h(e.r / e.n * 0.82) + h(e.g / e.n * 0.82) + h(e.b / e.n * 0.82));
      };
      im.onerror = function() { res(''); }; im.src = src;
    });
  }
  function apApplyWall() {
    var a = ap(), w = a.wall || {}, host = document.querySelector('.bg'), el = document.getElementById('apWall');
    var photo = w.k === 'photo' ? apWallPhoto() : '';
    if (!host || !(w.k === 'grad' && AP_WALLS[w.v]) && !photo) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'apWall'; el.setAttribute('aria-hidden', 'true'); host.appendChild(el); }
    el.className = w.k === 'photo' ? 'photo' + (a.wallSoft ? ' soft' : '') : '';
    el.style.backgroundImage = w.k === 'photo' ? 'url("' + photo + '")' : AP_WALLS[w.v][apIsDark() ? 'd' : 'l'];
  }

  /* ----- notebook paper, app font ----- */
  var AP_PAPERS = { plain: 'Plain', dots: 'Dotted', lines: 'Lined', grid: 'Squared', exercise: 'Exercise book' };
  var AP_FONTS = {
    default: { n: 'Default' },
    rounded: { n: 'Rounded', f: '"Nunito", -apple-system, sans-serif', g: 'Nunito:wght@400;600;700;800' },
    serif: { n: 'Book', f: '"Lora", Georgia, serif', g: 'Lora:wght@400;600;700' },
    mono: { n: 'Mono', f: '"JetBrains Mono", ui-monospace, monospace', g: 'JetBrains+Mono:wght@400;600;700' },
    readable: { n: 'Easy to read', f: '"Atkinson Hyperlegible", -apple-system, sans-serif', g: 'Atkinson+Hyperlegible:wght@400;700' },
    comic: { n: 'Friendly', f: '"Comic Neue", "Comic Sans MS", cursive', g: 'Comic+Neue:wght@400;700' }
  };
  function apApplyFont() {
    var k = ap().font || 'default', f = AP_FONTS[k], b = document.body;
    if (!f || !f.f) { b.removeAttribute('data-appfont'); b.style.removeProperty('--app-font'); return; }
    if (!document.getElementById('apFont-' + k)) { var l = document.createElement('link'); l.id = 'apFont-' + k; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap'; document.head.appendChild(l); }
    b.setAttribute('data-appfont', k); b.style.setProperty('--app-font', f.f);
  }

  /* ----- seasons ----- */
  var AP_SEASONS = { off: 'Off', auto: 'Auto', autumn: 'Autumn', winter: 'Winter', spring: 'Spring', summer: 'Summer', exam: 'Exam season' };
  var apSeasonSt = null;
  function apSeasonNow() { var s = ap().season || 'off'; if (s !== 'auto') return s; var m = new Date().getMonth(); return m >= 8 && m <= 10 ? 'autumn' : (m === 11 || m <= 1) ? 'winter' : m <= 4 ? 'spring' : 'summer'; }
  function apApplySeason() {
    var s = apSeasonNow(), b = document.body;
    b.setAttribute('data-season', s === 'off' ? '' : s);
    var kind = { autumn: 'leaves', winter: 'snow', spring: 'petals', summer: 'motes' }[s] || '';
    var cv = document.getElementById('apSeasonFx');
    if (kind && !xmReduced()) {
      if (!cv) { cv = document.createElement('canvas'); cv.id = 'apSeasonFx'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv); apSeasonSt = xmParticles(cv, { kind: kind, scale: .8 }, 26000); }
      apSeasonSt.kind = kind; apSeasonSt.color = apIsDark() ? 'rgba(255,255,255,.7)' : 'rgba(150,182,232,.75)';
    } else if (cv) { cv.remove(); apSeasonSt = null; }
  }
  function apTodayExtras() {
    var head = document.querySelector('#todayWrap .td-head'); if (!head) return;
    var s = apSeasonNow(); if (s === 'off') return;
    var chip = ttEl('span', 'ap-season-chip');
    if (s === 'exam') {
      var now = new Date(), next = loadTests().filter(function(t) { var d = parseEduDate(t.date); return d && d >= new Date(now.getFullYear(), now.getMonth(), now.getDate()); })[0];
      if (next) { var days = Math.round((parseEduDate(next.date) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000); chip.textContent = 'Exam season · ' + (next.subject || next.title || 'Test') + (days === 0 ? ' today' : days === 1 ? ' tomorrow' : ' in ' + days + ' days'); }
      else chip.textContent = 'Exam season · no tests found yet';
    } else chip.textContent = AP_SEASONS[s];
    head.appendChild(chip);
  }

  /* ----- app icon ----- */
  var AP_APPICONS = { classic: { n: 'Classic', c: ['#8199ea', '#2548d3', '#ffffff'] }, night: { n: 'Night', c: ['#25252e', '#111114', '#95aaee'] }, sunrise: { n: 'Sunrise', c: ['#fcd34d', '#f472b6', '#ffffff'] }, mint: { n: 'Mint', c: ['#6ee7b7', '#047857', '#ffffff'] }, ocean: { n: 'Ocean', c: ['#7dd3fc', '#1d4ed8', '#ffffff'] }, paper: { n: 'Paper', c: ['#ffffff', '#ece9e1', '#1f1f26'] } };
  /* 1.91 Particle logo: the app mark sampled into particles that gather, scatter away from the
     finger or pointer and flow back. The loop sleeps when the logo is off screen or at rest. */
  function nsParticleLogo(cv) {
    if (!cv || cv.__pl) return; var st = cv.__pl = { P: [], mx: -999, my: -999, run: false, raf: 0, quiet: 0 };
    var ctx = cv.getContext('2d'), wrap = cv.parentNode;
    function build() {
      var w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return false;
      var dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      /* the app's own mark (planet with its ring), in the accent colour with a warm planet */
      var o = document.createElement('canvas'); o.width = w; o.height = h; var ox = o.getContext('2d'), size = Math.min(w, h);
      var acc = (getComputedStyle(document.body).getPropertyValue('--accent-solid') || '#3759df').trim() || '#3759df';
      ox.translate((w - size) / 2, (h - size) / 2); apDrawMark(ox, size, apIconPrefs().k, apIconPrefs().mark, 'filled', { bare: true, ink: acc, acc: '#f5b301' });
      var d = ox.getImageData(0, 0, w, h).data, step = Math.max(3, Math.round(size / 46)), pts = [];
      for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) { var i = (y * w + x) * 4; if (d[i + 3] > 140) pts.push({ hx: x, hy: y, x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, c: 'rgb(' + d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ')' }); }
      st.P = pts; st.w = w; st.h = h; st.r = step * .4; return true;
    }
    function frame() {
      st.raf = 0; if (!st.run) return; ctx.clearRect(0, 0, st.w, st.h); var moving = 0;
      for (var k = 0; k < st.P.length; k++) { var p = st.P[k], dx = p.x - st.mx, dy = p.y - st.my, dd = dx * dx + dy * dy;
        if (dd < 1600) { var f = (1600 - dd) / 1600 * 2.6, q = Math.sqrt(dd + 1); p.vx += dx / q * f; p.vy += dy / q * f; }
        p.vx += (p.hx - p.x) * .05; p.vy += (p.hy - p.y) * .05; p.vx *= .8; p.vy *= .8; p.x += p.vx; p.y += p.vy;
        if (Math.abs(p.vx) + Math.abs(p.vy) > .05) moving++;
        ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, st.r, 0, 6.283); ctx.fill(); }
      st.quiet = moving ? 0 : st.quiet + 1;
      if (st.quiet < 20) st.raf = requestAnimationFrame(frame); else st.run = false;
    }
    function still() { ctx.clearRect(0, 0, st.w, st.h); st.P.forEach(function(p) { p.x = p.hx; p.y = p.hy; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, st.r, 0, 6.283); ctx.fill(); }); }
    function wake(scatter) {
      if (!st.P.length && !build()) return;
      if (document.body.classList.contains('reduce-motion')) { still(); return; }
      if (scatter) st.P.forEach(function(p) { p.x = Math.random() * st.w; p.y = Math.random() * st.h; });
      st.quiet = 0; if (!st.run) { st.run = true; st.raf = requestAnimationFrame(frame); }
    }
    var pt = function(e) { var r = cv.getBoundingClientRect(); st.mx = e.clientX - r.left; st.my = e.clientY - r.top; wake(false); };
    wrap.addEventListener('pointermove', pt); wrap.addEventListener('pointerdown', pt);
    wrap.addEventListener('pointerleave', function() { st.mx = st.my = -999; wake(false); });
    wrap.addEventListener('pointerup', function(e) { if (e.pointerType !== 'mouse') { st.mx = st.my = -999; wake(false); } });
    if ('IntersectionObserver' in window) new IntersectionObserver(function(es) { es.forEach(function(en) { if (en.isIntersecting) { st.P = []; wake(true); } else { st.run = false; } }); }).observe(cv);
    document.addEventListener('visibilitychange', function() { if (document.hidden) st.run = false; });
  }
  window.NotesinoParticleLogo = nsParticleLogo;
  Array.prototype.forEach.call(document.querySelectorAll('canvas.ns-plogo'), nsParticleLogo);
  (function() { var nb = document.querySelector('.ns-about-news'); if (nb) nb.addEventListener('click', function() { var b = document.getElementById('newsBtn'); if (b) b.click(); }); })();
  /* 1.99 The Orbit icon: a mark inside a tilted ring with a small planet. Four marks (the default is the smiling
     planet "Friendly"), six colourways (default Paper) and three styles (default Mono: one ink on white).
     Drawn with Canvas paths, so the app icon, favicon, home-screen icon and the particle logo share one source. */
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) { r = Math.min(r || 0, w / 2, h / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
  var AP_MARKS = { buddy: 'Friendly', orbit: 'Notes', school: 'School', bell: 'Reminders' };
  var AP_STYLES = { mono: 'Mono', filled: 'Filled', glass: 'Glass' };
  var AP_ACC = { classic: '#fcd34d', night: '#fcd34d', sunrise: '#2548d3', mint: '#fde68a', ocean: '#fcd34d', paper: '#3759df' };
  function apIconPrefs() { var a = ap(); return { k: a.appIcon || 'paper', mark: AP_MARKS[a.appMark] ? a.appMark : 'buddy', style: AP_STYLES[a.appStyle] ? a.appStyle : 'mono' }; }
  function apDrawMark(x, size, k, mark, style, o) {
    o = o || {}; var cw = AP_APPICONS[k] || AP_APPICONS.paper, c = cw.c, small = size <= 32, sw = small ? 7 : 5, mono = style === 'mono' && !o.bare;
    var ink = mono ? (k === 'paper' ? '#1f1f26' : c[1]) : (o.ink || c[2]), acc = mono ? ink : (o.acc || AP_ACC[k] || '#fcd34d');
    x.save(); x.scale(size / 100, size / 100); x.lineCap = 'round'; x.lineJoin = 'round';
    var tile = x.createLinearGradient(0, 0, 100, 100); tile.addColorStop(0, c[0]); tile.addColorStop(1, c[1]); var cut = mono ? '#ffffff' : tile;
    if (!o.bare) {
      x.fillStyle = mono ? '#ffffff' : tile;
      if (o.round) { x.beginPath(); x.roundRect(0, 0, 100, 100, 23); x.fill(); } else x.fillRect(0, 0, 100, 100);
      if (mono && o.round) { x.globalAlpha = .16; x.strokeStyle = ink; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, 98, 98, 22); x.stroke(); x.globalAlpha = 1; }
      if (style === 'glass') { var hl = x.createLinearGradient(0, 0, 0, 100); hl.addColorStop(0, 'rgba(255,255,255,.5)'); hl.addColorStop(.5, 'rgba(255,255,255,0)'); x.fillStyle = hl; x.beginPath(); x.roundRect(3, 3, 94, 94, 20); x.fill(); x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, 98, 98, 22); x.stroke(); }
    }
    if (o.mask) { x.translate(50, 50); x.scale(.74, .74); x.translate(-50, -50); }
    var ring = function(front) { var p = new Path2D(); p.addPath(new Path2D(front ? 'M-40 0A40 14 0 0 0 40 0' : 'M-40 0A40 14 0 0 1 40 0'), new DOMMatrix().translate(50, 50).rotate(-22)); return p; };
    var fill = function(col, fn) { x.fillStyle = col; x.beginPath(); fn(); x.fill(); }, stroke = function(col, w, path) { x.strokeStyle = col; x.lineWidth = w; x.stroke(path); };
    var circ = function(cx, cy, r, col) { fill(col, function() { x.arc(cx, cy, r, 0, Math.PI * 2); }); };
    x.globalAlpha = mono ? 1 : .7; stroke(ink, sw, ring(false)); x.globalAlpha = 1;
    x.fillStyle = ink;
    if (mark === 'orbit') { x.beginPath(); x.roundRect(33, 25, 34, 48, 9); x.fill(); if (!small && !o.bare) { x.fillStyle = cut; x.beginPath(); x.roundRect(40, 40, 20, 5.5, 2.75); x.roundRect(40, 50, 12, 5.5, 2.75); x.fill(); } }
    else if (mark === 'school') { x.fill(new Path2D('M50 28 80 40 50 52 20 40Z')); x.fill(new Path2D('M33 46v11c10 8 24 8 34 0V46l-17 7Z')); if (!small) { var tas = new Path2D('M50 40 72 45v13'); if (!o.bare) stroke(cut, 5, tas); stroke(ink, 2.6, tas); } }
    else if (mark === 'bell') { x.fill(new Path2D('M50 22c-12 0-19 9-19 20v11l-6 9h50l-6-9V42c0-11-7-20-19-20Z')); if (!small && !o.bare) stroke(cut, 3.4, new Path2D('M42 33c3-3 6-4 9-4')); }
    else { circ(50, 50, 23, ink); if (!small && !o.bare) { circ(42, 45, 3.4, cut); circ(58, 45, 3.4, cut); stroke(cut, 3.6, new Path2D('M41 55q9 8 18 0')); } }
    if (!o.bare) stroke(cut, sw + 6, ring(true)); stroke(ink, sw, ring(true));
    if (mark === 'orbit' || mark === 'buddy') { if (!o.bare) circ(81.74, 46.88, small ? 9 : 8.5, cut); circ(81.74, 46.88, small ? 6.5 : 6, acc); }
    if (mark === 'school' && !small) { if (!o.bare) circ(72, 62, 5.5, cut); circ(72, 62, 4.2, acc); }
    if (mark === 'bell') { if (!o.bare) circ(50, 71, 8.5, cut); circ(50, 71, 6.2, acc); }
    x.restore();
  }
  function apIconPng(k, size, opts) {
    opts = opts || {}; var pr = apIconPrefs(), c = document.createElement('canvas'); c.width = c.height = size;
    apDrawMark(c.getContext('2d'), size, k || pr.k, opts.mark || pr.mark, opts.style || pr.style, { round: !!opts.round, mask: !!opts.mask });
    return c.toDataURL('image/png');
  }
  window.NotesinoIconPng = apIconPng;
  var apIconBase = null;
  function apApplyIcon() {
    var pr = apIconPrefs(), k = pr.k, isDefault = !ap().appIcon && !ap().appMark && !ap().appStyle;
    var mark = apIconPng(k, 96, { round: true });
    Array.prototype.forEach.call(document.querySelectorAll('.brand-mark'), function(m) { m.classList.add('has-icon'); m.style.backgroundImage = 'url("' + mark + '")'; });
    var links = { fav: document.querySelectorAll('link[rel="icon"]'), apple: document.querySelector('link[rel="apple-touch-icon"]'), man: document.querySelector('link[rel="manifest"]') };
    if (!apIconBase) apIconBase = { fav: Array.prototype.map.call(links.fav, function(l) { return l.href; }), apple: links.apple && links.apple.href, man: links.man && links.man.href };
    if (isDefault) { Array.prototype.forEach.call(links.fav, function(l, i) { l.href = apIconBase.fav[i]; }); if (links.apple) links.apple.href = apIconBase.apple; if (links.man) links.man.href = apIconBase.man; return; }
    Array.prototype.forEach.call(links.fav, function(l) { l.href = apIconPng(k, 64, { round: true }); });
    if (links.apple) links.apple.href = apIconPng(k, 180);
    if (links.man) fetch(apIconBase.man).then(function(r) { return r.json(); }).then(function(m) {
      var base = location.href.replace(/[^/]*$/, '');
      ['start_url', 'scope', 'id'].forEach(function(f) { if (m[f]) m[f] = new URL(m[f], base).href; });
      m.icons = [{ src: apIconPng(k, 192), sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: apIconPng(k, 512), sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: apIconPng(k, 512, { mask: true }), sizes: '512x512', type: 'image/png', purpose: 'maskable' }];
      links.man.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
    }).catch(function() {});
  }

  function apApplyExtras() {
    if (!ap2Ready) return;
    var a = ap();
    document.body.setAttribute('data-paper', AP_PAPERS[a.paper] && a.paper !== 'plain' ? a.paper : '');
    acEnsure(); apApplyWall(); apApplyFont(); apApplySeason();
  }

  /* ----- the Appearance sheet: options as icon tiles, categories as an icon grid ----- */
  var AP_OPT_ICONS = {
    'radius:round': '<rect x="4" y="6" width="16" height="12" rx="6"/>', 'radius:soft': '<rect x="4" y="6" width="16" height="12" rx="3"/>', 'radius:square': '<rect x="4" y="6" width="16" height="12" rx=".5"/>',
    'density:cozy': '<path d="M5 6h14M5 12h14M5 18h14"/>', 'density:compact': '<path d="M5 8h14M5 11h14M5 14h14M5 17h14"/>',
    'ttLayout:grid': '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>', 'ttLayout:agenda': '<circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/><path d="M9 6h11M9 12h11M9 18h11"/>',
    'showRoom': '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="14.5" cy="12" r=".8"/>', 'showTeacher': '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>', 'periodNum': '<path d="M9 4L7 20M17 4l-2 16M4 9h16M3 15h16"/>',
    'fxq:auto': '<circle cx="12" cy="12" r="9"/><path d="M8.5 16l3.5-8 3.5 8M9.8 13.2h4.4"/>', 'fxq:full': '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', 'fxq:calm': '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'
  };
  var AP_CAT_ORDER = ['Presets', 'Theme', 'Accent', 'Tab bar', 'Today screen', 'Lesson cards', 'Card effect', 'Timetable', 'Subjects', 'Background', 'Paper', 'Font', 'Season', 'App icon', 'Festive'];
  var AP_CAT_ICONS = {
    'Presets': '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.2 13.5l1.1 2.3 2.4.4-1.8 1.7.5 2.5-2.2-1.2-2.2 1.2.5-2.5-1.8-1.7 2.4-.4z"/>',
    'Tab bar': '<rect x="3" y="15" width="18" height="6" rx="3"/><circle cx="8" cy="18" r=".8" fill="currentColor"/><circle cx="12" cy="18" r=".8" fill="currentColor"/><circle cx="16" cy="18" r=".8" fill="currentColor"/>',
    'Theme': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
    'Accent': '<path d="M12 3s7 7.6 7 12a7 7 0 0 1-14 0c0-4.4 7-12 7-12z"/>',
    'Lesson cards': '<rect x="3" y="5" width="14" height="10" rx="2.5"/><path d="M7 19h12a2 2 0 0 0 2-2V9"/>',
    'Today screen': '<rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13" y="3.5" width="7.5" height="5.5" rx="2"/><rect x="13" y="11" width="7.5" height="9.5" rx="2"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="2"/>',
    'Card effect': '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    'Timetable': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M9 14h2M13 14h2M9 17h2"/>',
    'Subjects': '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="17" r="3"/>',
    'Background': '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    'Paper': '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 19h4"/>',
    'Font': '<path d="M4 19L9 5l5 14M5.8 14h6.4M15 19v-5.5a2.5 2.5 0 0 1 5 0V19M15 16h5"/>',
    'Season': '<path d="M5 19c8 0 14-6 14-14-8 0-14 6-14 14zM5 19l7-7"/>',
    'App icon': '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 10h7M8.5 14h4"/>',
    'Festive': '<path d="M12 2v20M4 7l16 10M20 7L4 17"/>'
  };
  var AP_TAB_KEY = 'notesino_ap_tab_v1';
  function apOptTile(label, on, art, fn, extraCls) {
    var b = ttEl('button', 'ap-opt' + (on ? ' on' : '') + (extraCls ? ' ' + extraCls : '')); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
    var ar = ttEl('span', 'ap-opt-art'); if (typeof art === 'function') art(ar); else ar.innerHTML = art || ''; b.appendChild(ar);
    b.appendChild(ttEl('span', 'ap-opt-l', label));
    b.addEventListener('click', fn);
    return b;
  }
  /* 1.99: four groups instead of sixteen tiles. Each group lists its sections as folds, one open at a time; rarely used ones sit under "More options". */
  var AP_GROUPS = [
    { k: 'Look', ic: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M12 3.5a8.5 8.5 0 0 1 0 17" fill="currentColor"/>', main: ['Presets', 'Theme', 'Accent', 'Background'], adv: ['Season', 'Festive'] },
    { k: 'Layout', ic: '<rect x="3.5" y="4" width="17" height="6" rx="2"/><rect x="3.5" y="13" width="7.5" height="7" rx="2"/><rect x="13" y="13" width="7.5" height="7" rx="2"/>', main: ['Today screen', 'Lesson cards', 'Timetable', 'Tab bar', 'Notes page'], adv: ['Card effect'] },
    { k: 'Subjects', ic: '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="17" r="3"/>', main: ['Subjects'], adv: [] },
    { k: 'App', ic: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 10h7M8.5 14h4"/>', main: ['App icon', 'Font', 'Paper'], adv: [] }
  ];
  var apLastIn = {};
  function apTabs(body) {
    var kids = Array.prototype.slice.call(body.children), secs = {}, cur = null, order = [];
    kids.forEach(function(el) {
      if (el.matches('h3.sheet-h3')) { cur = { title: el.getAttribute('data-en') || el.textContent.trim(), els: [] }; secs[cur.title] = cur; order.push(cur.title); el.remove(); return; }
      if (cur) { cur.els.push(el); el.remove(); }
    });
    /* sections nobody placed (older code, new ones) go to the end of App, under More options */
    var placed = {}; AP_GROUPS.forEach(function(g) { g.main.concat(g.adv).forEach(function(t) { placed[t] = 1; }); });
    var strays = order.filter(function(t) { return !placed[t]; });
    var groupOf = function(t) { for (var i = 0; i < AP_GROUPS.length; i++) { if (AP_GROUPS[i].main.indexOf(t) >= 0 || AP_GROUPS[i].adv.indexOf(t) >= 0) return AP_GROUPS[i]; } return AP_GROUPS[3]; };
    var active = ''; try { active = localStorage.getItem(AP_TAB_KEY) || ''; } catch (e) {}
    if (!secs[active]) active = 'Presets'; if (!secs[active]) active = order[0];
    var bar = ttEl('div', 'ap-groups'); bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Appearance');
    var panel = ttEl('div', 'ap-panel'); panel.setAttribute('role', 'tabpanel');
    var fold = function(t) {
      var d = ttEl('details', 'ap-fold'); d.setAttribute('data-t', t);
      var sm = ttEl('summary', 'ap-cat'); sm.setAttribute('data-t', t);
      var ic = ttEl('span', 'ap-cat-ic'); ic.innerHTML = ap2Svg(AP_CAT_ICONS[t] || '<circle cx="12" cy="12" r="8"/>'); sm.appendChild(ic);
      sm.appendChild(ttEl('span', 'ap-cat-l', t === 'Lesson cards' ? 'Cards' : t === 'Card effect' ? 'Card FX' : t));
      sm.appendChild(ttEl('span', 'ap-fold-chev')); d.appendChild(sm);
      var bd = ttEl('div', 'ap-fold-b'); secs[t].els.forEach(function(el) { bd.appendChild(el); }); d.appendChild(bd);
      /* one open at a time; tapping the open one keeps it open, like a tab */
      sm.addEventListener('click', function(e) { e.preventDefault(); show(t); });
      return d;
    };
    var show = function(t) {
      active = t; apLastIn[groupOf(t).k] = t; try { localStorage.setItem(AP_TAB_KEY, t); } catch (e) {}
      var g = groupOf(t);
      if (panel.getAttribute('data-g') !== g.k) {
        panel.innerHTML = ''; panel.setAttribute('data-g', g.k);
        g.main.filter(function(x) { return secs[x]; }).forEach(function(x) { panel.appendChild(fold(x)); });
        var adv = g.adv.concat(g.k === 'App' ? strays : []).filter(function(x) { return secs[x]; });
        if (adv.length) { var ad = ttEl('details', 'ap-adv'); ad.appendChild(ttEl('summary', 'ap-adv-h', 'More options')); var ab = ttEl('div', 'ap-adv-b'); adv.forEach(function(x) { ab.appendChild(fold(x)); }); ad.appendChild(ab); panel.appendChild(ad); }
      }
      Array.prototype.forEach.call(panel.querySelectorAll('details.ap-fold'), function(d) { var on = d.getAttribute('data-t') === t; d.open = on; d.firstChild.classList.toggle('on', on); });
      var adv2 = panel.querySelector('details.ap-adv'); if (adv2 && adv2.querySelector('details.ap-fold[data-t="' + t.replace(/"/g, '') + '"]')) adv2.open = true;
      Array.prototype.forEach.call(bar.children, function(b) { var on = b.getAttribute('data-g') === g.k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    };
    AP_GROUPS.forEach(function(g) {
      var b = ttEl('button', 'ap-group'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('data-g', g.k);
      var ic = ttEl('span', 'ap-group-ic'); ic.innerHTML = ap2Svg(g.ic); b.appendChild(ic); b.appendChild(ttEl('span', 'ap-group-l', g.k));
      b.addEventListener('click', function() { var want = apLastIn[g.k] && secs[apLastIn[g.k]] ? apLastIn[g.k] : g.main[0]; show(want); });
      bar.appendChild(b);
    });
    body.appendChild(bar); body.appendChild(panel);
    if (active) show(active);
    window.NotesinoApGo = function(t) { if (secs[t]) show(t); };
  }
  /* new sections, built after the original ones */
  function apExtraSections(body) {
    var a = ap();
    var sec = function(title, hint) { body.appendChild(ttEl('h3', 'sheet-h3', title)); if (hint) body.appendChild(ttEl('p', 'sheet-hint ap-hint', hint)); };
    var grid = function() { var g = ttEl('div', 'ap-opts'); body.appendChild(g); return g; };
    var pick = function(k, v) { a[k] = v; saveSettings(); apApply(); apRender(); };

    sec('Accent', 'Buttons, tabs, ticks and highlights everywhere.');
    var g1 = grid();
    Object.keys(AP_ACCENTS).forEach(function(k) { g1.appendChild(apOptTile(AP_ACCENTS[k].n, (a.accent || 'violet') === k, '<span class="ap-dot" style="background:' + AP_ACCENTS[k].c + '"></span>', function() { pick('accent', k); })); });
    /* your own colour: the native colour picker sits right on the tile (a tap on it opens the
       picker on every phone), plus ready-made colours and a hex field that always work */
    var setCustom = function(hex) { hex = String(hex || '').trim(); if (!/^#?[0-9a-f]{6}$/i.test(hex)) return false; if (hex[0] !== '#') hex = '#' + hex; a.accentHex = hex.toLowerCase(); pick('accent', 'custom'); return true; };
    var cust = document.createElement('label'); cust.className = 'ap-opt ap-opt-color' + (a.accent === 'custom' ? ' on' : '');
    cust.innerHTML = '<span class="ap-opt-art"><span class="ap-dot ap-dot-any" style="background:' + (a.accent === 'custom' && a.accentHex ? a.accentHex : 'conic-gradient(#f43f5e,#f59e0b,#10b981,#0ea5e9,#5474e3,#f43f5e)') + '"></span></span><span class="ap-opt-l">Your colour</span>';
    var ci = document.createElement('input'); ci.type = 'color'; ci.value = /^#[0-9a-f]{6}$/i.test(a.accentHex || '') ? a.accentHex : '#0ea5e9'; ci.className = 'ap-color-cover'; ci.setAttribute('aria-label', 'Pick your own accent colour');
    var ciT = null;
    ci.addEventListener('input', function() { var dot = cust.querySelector('.ap-dot'); if (dot) dot.style.background = ci.value; clearTimeout(ciT); ciT = setTimeout(function() { setCustom(ci.value); }, 450); });
    ci.addEventListener('change', function() { clearTimeout(ciT); setCustom(ci.value); });
    cust.appendChild(ci); g1.appendChild(cust);
    var more = ttEl('div', 'ap-swatch-row'); more.setAttribute('role', 'group'); more.setAttribute('aria-label', 'More accent colours');
    ['#0d9488', '#2355d5', '#65a30d', '#e11d48', '#5d66e2', '#0284c7', '#92400e', '#ea580c', '#ca8a04', '#334155', '#db2777', '#16a34a'].forEach(function(h) {
      var sw = ttEl('button', 'ap-swatch' + (a.accent === 'custom' && (a.accentHex || '').toLowerCase() === h ? ' on' : '')); sw.type = 'button'; sw.style.background = h; sw.setAttribute('aria-label', 'Accent ' + h); sw.title = h;
      sw.addEventListener('click', function() { setCustom(h); });
      more.appendChild(sw);
    });
    body.appendChild(more);
    var hexRow = ttEl('div', 'ap-hex-row');
    var hx = document.createElement('input'); hx.type = 'text'; hx.className = 'sheet-input ap-hex'; hx.placeholder = '#3759df'; hx.maxLength = 7; hx.value = a.accent === 'custom' ? (a.accentHex || '') : ''; hx.setAttribute('aria-label', 'Accent colour as hex code'); hx.autocapitalize = 'none'; hx.spellcheck = false;
    var hb = ttEl('button', 'btn btn-small', 'Use'); hb.type = 'button';
    var useHex = function() { if (!setCustom(hx.value)) { hx.classList.add('bad'); setTimeout(function() { hx.classList.remove('bad'); }, 900); } };
    hb.addEventListener('click', useHex); hx.addEventListener('keydown', function(e) { if (e.key === 'Enter') useHex(); });
    hexRow.appendChild(hx); hexRow.appendChild(hb); body.appendChild(hexRow);

    sec('Today screen', 'Your own tiles, shown under lunch and grades.');
    if (window.NotesinoDash) { var dz = ttEl('div', 'ap-dash'); body.appendChild(dz); window.NotesinoDash.panel(dz); }

    sec('Paper', 'The page behind your notebook writing.');
    var g2 = grid();
    Object.keys(AP_PAPERS).forEach(function(k) { g2.appendChild(apOptTile(AP_PAPERS[k], (a.paper || 'plain') === k, '<span class="ap-paper" data-p="' + k + '"></span>', function() { pick('paper', k); })); });

    sec('Font', 'The whole app. Notebooks keep their own font from Aa.');
    var g3 = grid();
    Object.keys(AP_FONTS).forEach(function(k) {
      var f = AP_FONTS[k];
      g3.appendChild(apOptTile(f.n, (a.font || 'default') === k, function(ar) { var s = ttEl('span', 'ap-font-aa', 'Aa'); if (f.f) { s.style.fontFamily = f.f; if (!document.getElementById('apFont-' + k)) { var l = document.createElement('link'); l.id = 'apFont-' + k; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap'; document.head.appendChild(l); } } ar.appendChild(s); }, function() { pick('font', k); }));
    });

    sec('Season', 'Auto follows the calendar. Exam season shows your next test on Today and stays calm.');
    var g4 = grid(), SI = { off: '<path d="M5 5l14 14M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"/>', auto: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', autumn: AP_CAT_ICONS.Season, winter: AP_CAT_ICONS.Festive, spring: '<circle cx="12" cy="12" r="2.5"/><path d="M12 9.5C12 6 14 4 12 3c-2 1 0 3 0 6.5zM14.5 12c3.5 0 5.5 2 6.5 0-1-2-3 0-6.5 0zM12 14.5c0 3.5-2 5.5 0 6.5 2-1 0-3 0-6.5zM9.5 12C6 12 4 10 3 12c1 2 3 0 6.5 0z"/>', summer: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>', exam: '<path d="M4 5h11l5 5v9H4z"/><path d="M8 12l2.5 2.5L16 9"/>' };
    Object.keys(AP_SEASONS).forEach(function(k) { g4.appendChild(apOptTile(AP_SEASONS[k], (a.season || 'off') === k, ap2Svg(SI[k], 26), function() { pick('season', k); }, 'ap-opt-ic')); });

    sec('App icon', 'On iPhone the home-screen icon is set when you add Orbit, so remove it and add it again from Safari after changing. On Android, reinstall from Chrome’s menu.');
    var pr = apIconPrefs(), tile = function(label, on, o, fn) { return apOptTile(label, on, '<img class="ap-appicon" alt="" src="' + apIconPng(o.k || pr.k, 96, Object.assign({ round: true }, o)) + '">', fn); };
    var gm = grid(); Object.keys(AP_MARKS).forEach(function(m) { gm.appendChild(tile(AP_MARKS[m], pr.mark === m, { mark: m }, function() { pick('appMark', m); apApplyIcon(); })); });
    var gk = grid(); Object.keys(AP_APPICONS).forEach(function(k) { gk.appendChild(tile(AP_APPICONS[k].n, pr.k === k, { k: k }, function() { pick('appIcon', k); apApplyIcon(); })); });
    var gs = grid(); Object.keys(AP_STYLES).forEach(function(st) { gs.appendChild(tile(AP_STYLES[st], pr.style === st, { style: st }, function() { pick('appStyle', st); apApplyIcon(); })); });
  }
  /* wallpaper tiles join the Background section (animated backgrounds are already there) */
  function apWallTiles(body) {
    var a = ap(), fx = xmFx(), g = ttEl('div', 'ap-opts');
    var pickWall = function(w) { a.wall = w; if (w.k) fx.bg = ''; saveSettings(); apApplyWall(); xmApplyLooks(); apRender(); };
    Object.keys(AP_WALLS).forEach(function(k) { g.appendChild(apOptTile(AP_WALLS[k].n, a.wall && a.wall.k === 'grad' && a.wall.v === k, '<span class="ap-wall" style="background:' + AP_WALLS[k][apIsDark() ? 'd' : 'l'] + '"></span>', function() { pickWall({ k: 'grad', v: k }); })); });
    var ph = apWallPhoto();
    var up = apOptTile(ph ? 'Your photo' : 'Add a photo', a.wall && a.wall.k === 'photo', ph ? '<span class="ap-wall" style="background-image:url(&quot;' + ph + '&quot;)"></span>' : ap2Svg(AP_CAT_ICONS.Background, 26), function() { if (ph && !(a.wall && a.wall.k === 'photo')) pickWall({ k: 'photo' }); else fi.click(); });
    var fi = document.createElement('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.className = 'ap-hidden-input';
    fi.addEventListener('change', function() { var f = fi.files && fi.files[0]; if (!f) return; xpResize(f, 1440, 1440, 700000).then(function(d) { try { localStorage.setItem(WALL_KEY, d); } catch (e) { showToast('Not enough space on this device for that photo.'); return; } pickWall({ k: 'photo' }); }).catch(function(e) { showToast(e.message); }); fi.value = ''; });
    up.appendChild(fi); g.appendChild(up);
    var hd = ttEl('p', 'sheet-hint ap-subhead', 'Wallpapers'); body.appendChild(hd); body.appendChild(g);
    if (a.wall && a.wall.k === 'photo' && ph) {
      var r = ttEl('div', 'ap-opts');
      r.appendChild(apOptTile('Soften', !!a.wallSoft, ap2Svg('<circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>', 26), function() { a.wallSoft = !a.wallSoft; saveSettings(); apApplyWall(); apRender(); }, 'ap-opt-ic'));
      r.appendChild(apOptTile('Change photo', false, ap2Svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 26), function() { fi.click(); }, 'ap-opt-ic'));
      r.appendChild(apOptTile('No wallpaper', false, ap2Svg('<path d="M5 5l14 14M19 5L5 19"/>', 26), function() { pickWall({}); }, 'ap-opt-ic'));
      r.appendChild(apOptTile('Photo colour', a.accent === 'custom' && a.accentFromWall, ap2Svg('<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.2-1.6-1.2-3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6 17 3 12 3z"/>', 26), function() {
        apPhotoColour(ph).then(function(hex) { if (!hex) return; a.accent = 'custom'; a.accentHex = hex; a.accentFromWall = true; apSave(); apApplyAll(); apRender(); });
      }, 'ap-opt-ic'));
      body.appendChild(r);
    }
    body.appendChild(ttEl('p', 'sheet-hint', 'Your photo stays on this device.'));
  }

  /* the sheet keeps its scroll position and open category when an option is picked */
  apRender = function() {
    var sh = document.getElementById('appearanceSheet'), top = sh ? sh.scrollTop : 0;
    var oldPanel = document.querySelector('#apBody .ap-panel'), y0 = oldPanel ? oldPanel.getBoundingClientRect().top : null;
    apRenderPlain();
    var body = document.getElementById('apBody'); if (!body) return;
    apExtraSections(body);
    apTabs(body);
    if (sh) { sh.scrollTop = top; var np = body.querySelector('.ap-panel'); if (y0 != null && np) sh.scrollTop += np.getBoundingClientRect().top - y0; }
  };
  ap2Ready = true;
  apApplyExtras(); apApplyIcon();
