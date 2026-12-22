/** Appearance presets, dark mode (built from the stylesheet) and the Appearance sheet.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ===================== Appearance =====================
     Theme (light, dark, follow the system), how lesson cards look (style,
     corners, spacing, what they show), the timetable layout, and each
     subject's colour and names. Saved in settings, so it follows your account. */
  function apDefaults() { return { theme: 'light', card: 'flat', radius: 'round', density: 'cozy', ttLayout: 'grid', showRoom: true, showTeacher: false, periodNum: true, subj: {}, tabStyle: 'classic', tabLabels: true }; }
  var AP_PRESETS = [
    { n: 'Minimal', bg: '#f6f6f7', ac: '#475569', set: { theme: 'light', accent: 'graphite', card: 'flat', radius: 'soft', density: 'cozy', tabStyle: 'classic', font: 'default' } },
    { n: 'Pastel', bg: '#fdf2f8', ac: '#be123c', set: { theme: 'light', accent: 'rose', card: 'gradient', radius: 'round', density: 'cozy', tabStyle: 'float', font: 'rounded' } },
    { n: 'Midnight', bg: '#111114', ac: '#5474e3', set: { theme: 'dark', accent: 'violet', card: 'glass', radius: 'round', density: 'cozy', tabStyle: 'float', font: 'default' } },
    { n: 'Paper', bg: '#fbf6ea', ac: '#b45309', set: { theme: 'light', accent: 'amber', card: 'outline', radius: 'soft', density: 'cozy', tabStyle: 'classic', font: 'serif' } },
    { n: 'Forest', bg: '#0f1f17', ac: '#047857', set: { theme: 'dark', accent: 'mint', card: 'gradient', radius: 'soft', density: 'compact', tabStyle: 'classic', font: 'readable' } },
    { n: 'Neon', bg: '#0c0c0e', ac: '#06b6d4', set: { theme: 'dark', accent: 'custom', accentHex: '#06b6d4', card: 'glow', radius: 'square', density: 'compact', tabStyle: 'float', font: 'mono' } }
  ];
  /* everything a preset can touch, applied at once */
  function apApplyAll() { apApply(); try { if (typeof acEnsure === 'function') acEnsure(); if (typeof apApplyFont === 'function') apApplyFont(); } catch (e) {} }
  var AP_CARDS = [
    { k: 'gradient', label: 'Gradient', hint: 'Soft gradient of the subject colour' },
    { k: 'flat', label: 'Flat', hint: 'One calm colour' },
    { k: 'outline', label: 'Outline', hint: 'White card, coloured edge' },
    { k: 'glow', label: 'Glow', hint: 'Gradient with a coloured glow' },
    { k: 'glass', label: 'Glass', hint: 'Frosted glass in your accent colour' }
  ];
  var AP_SWATCHES = ['#d9e0f9', '#d6ecff', '#ffe0ea', '#d9f3df', '#fff0c9', '#ffe1d2', '#e1e6ff', '#dfe3fa', '#d3f4ee', '#efe9c9',
    '#adbef2', '#93c5fd', '#f9a8d4', '#86efac', '#fde68a', '#fdba74', '#a5b4fc', '#5eead4', '#fca5a5', '#cbd5e1'];
  function ap() {
    if (!settings.appearance || typeof settings.appearance !== 'object') settings.appearance = {};
    var a = settings.appearance;
    var D = apDefaults(); Object.keys(D).forEach(function(k) { if (a[k] === undefined) a[k] = D[k]; });
    /* 2026 redesign: lesson cards move once from the glossy styles to the calm flat one (they can be picked again in Appearance) */
    if (!a.v26) { if (a.card === 'gradient' || a.card === 'glow' || a.card === 'glass') a.card = 'flat'; a.v26 = 1; }
    return a;
  }
  function apSlug(name) { return String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); }
  function apSubjFor(entry) {
    var a = settings.appearance; if (!a || !a.subj) return null;
    var n = entry && (typeof entry === 'string' ? entry : ttPlainText(entry.subject));
    return n ? a.subj[apSlug(n)] || null : null;
  }
  function apSave() { saveSettings(); apApply(); renderTimetable(); if (window.NotesinoReminders && window.NotesinoReminders.reload) window.NotesinoReminders.reload(); if (typeof nbRenderSide === 'function' && NB.ready) { nbRenderSide(); nbRenderPage(); } }
  function apApply() {
    var a = ap(), b = document.body;
    b.setAttribute('data-nbglass', a.nbGlass === 'solid' || a.nbGlass === 'clear' ? a.nbGlass : 'glass');
    b.setAttribute('data-tabbar', a.tabStyle === 'float' ? 'float' : 'classic'); b.classList.toggle('tabs-nolabel', a.tabLabels === false); if (typeof positionTabPills === 'function') positionTabPills();
    b.setAttribute('data-card', a.card); b.setAttribute('data-radius', a.radius); b.setAttribute('data-density', a.density); b.setAttribute('data-ttlayout', a.ttLayout);
    b.classList.toggle('tt-hide-room', !a.showRoom); b.classList.toggle('tt-show-teacher', !!a.showTeacher); b.classList.toggle('tt-hide-pnum', !a.periodNum);
    apApplyTheme();
    if (typeof apApplyExtras === 'function') apApplyExtras();
  }

  /* ----- dark mode -----
     Every colour in the app's stylesheet is turned into its night version
     once (light surfaces become deep, tinted ones; dark ink becomes light;
     the subject's hue is kept), saved, and loaded before the first paint
     next time, so there is no white flash. Subject colours set by the app
     itself are handled by the hand-made rules further below. */
  var DARK_KEY = 'notesino_dark_css_v1';
  var apMql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function apIsDark() { var t = ap().theme; return t === 'dark' || (t === 'system' && apMql && apMql.matches); }
  /* 1.91: switching light / dark spreads from the spot you tapped (View Transitions), else changes at once */
  var nsLastTap = { x: innerWidth / 2, y: 60 };
  document.addEventListener('pointerdown', function(e) { nsLastTap = { x: e.clientX, y: e.clientY }; }, true);
  function apApplyTheme() {
    var dark = apIsDark(), was = document.documentElement.getAttribute('data-theme');
    if (was && was !== (dark ? 'dark' : 'light') && document.startViewTransition && !document.body.classList.contains('reduce-motion') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) && document.querySelector('.sheet.open')) {
      var r = Math.hypot(Math.max(nsLastTap.x, innerWidth - nsLastTap.x), Math.max(nsLastTap.y, innerHeight - nsLastTap.y));
      var vt = document.startViewTransition(function() { document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light'); });
      vt.ready.then(function() { document.documentElement.animate({ clipPath: ['circle(0 at ' + nsLastTap.x + 'px ' + nsLastTap.y + 'px)', 'circle(' + r + 'px at ' + nsLastTap.x + 'px ' + nsLastTap.y + 'px)'] }, { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' }); }).catch(function() {});
    }
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#111114' : '#f4f2ed');
    if (dark) darkEnsure();
    if (typeof xmApplyLooks === 'function' && typeof xmSnowSt !== 'undefined') xmApplyLooks();
    if (typeof ap2Ready !== 'undefined' && ap2Ready) { acEnsure(); apApplyWall(); apApplySeason(); }
  }
  if (apMql && apMql.addEventListener) apMql.addEventListener('change', function() { if (ap().theme === 'system') apApplyTheme(); });

  function dkParse(c) {
    c = c.trim().toLowerCase();
    if (c === 'transparent') return null;
    if (c === 'white') return [255, 255, 255, 1]; if (c === 'black') return [0, 0, 0, 1];
    var m = /^#([0-9a-f]{3,8})$/.exec(c);
    if (m) { var h = m[1]; if (h.length <= 4) h = h.split('').map(function(x) { return x + x; }).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]; }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(c);
    if (m) { var al = m[4] === undefined ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : parseFloat(m[4]); return [+m[1], +m[2], +m[3], al]; }
    return null;
  }
  function dkHsl(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0; if (mx !== mn) { var d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
  function dkRgb(h, s, l) { if (!s) { var v = Math.round(l * 255); return [v, v, v]; } var q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; var f = function(t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)]; }
  function dkOut(rgb, a) { return a >= 1 ? 'rgb(' + rgb.join(', ') + ')' : 'rgba(' + rgb.join(', ') + ', ' + (Math.round(a * 1000) / 1000) + ')'; }
  function dkBg(c) {
    var h = dkHsl(c[0], c[1], c[2]), a = c[3];
    if (h[1] < 0.08) { h[0] = 0.67; h[1] = 0.07; } // plain greys and white become the calm night grey
    if (a < 0.6) { // tints and veils
      if (h[2] < 0.42) return dkOut([228, 228, 236], Math.min(0.5, a * 1.15));
      return dkOut(dkRgb(h[0], h[1] * 0.6, 0.11 + (1 - h[2]) * 0.12), Math.min(0.92, a * 1.05));
    }
    if (h[2] >= 0.6) return dkOut(dkRgb(h[0], Math.min(h[1], 0.75) * 0.62, 0.1 + (1 - h[2]) * 0.38), a);
    if (h[2] <= 0.3) return dkOut(dkRgb(h[0], h[1] * 0.8, Math.max(0.1, h[2] * 0.75 + 0.06)), a);
    if (h[1] > 0.45) return dkOut([c[0], c[1], c[2]], a); // strong accent fills (buttons) stay
    return dkOut(dkRgb(h[0], h[1] * 0.6, 0.2), a);
  }
  function dkFg(c) {
    var h = dkHsl(c[0], c[1], c[2]), a = c[3];
    if (h[2] > 0.62) return dkOut([c[0], c[1], c[2]], a); // already light (white on buttons)
    if (h[1] > 0.4) return dkOut(dkRgb(h[0], Math.min(1, h[1] * 0.9), Math.max(0.74, 0.92 - h[2] * 0.25)), a);
    return dkOut(dkRgb(h[0], h[1] * 0.5, 0.9 - h[2] * 0.12), a);
  }
  function dkBorder(c) {
    var h = dkHsl(c[0], c[1], c[2]), a = c[3];
    if (h[1] > 0.45 && h[2] > 0.3 && h[2] < 0.75) return dkOut(dkRgb(h[0], h[1], Math.max(0.62, h[2])), Math.min(1, a * 1.1)); // coloured edges keep their hue
    if (h[2] >= 0.6) return dkOut([255, 255, 255], Math.min(0.16, 0.05 + a * 0.1)); // white/light hairlines become faint
    return dkOut([228, 228, 236], Math.min(0.3, Math.max(0.1, a * 1.1)));
  }
  function dkShadow(c) { var h = dkHsl(c[0], c[1], c[2]); if (h[2] > 0.7) return dkOut([255, 255, 255], c[3] * 0.08); return dkOut([0, 0, 0], Math.min(0.65, c[3] * 1.9)); }
  var DK_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\b(?:white|black)\b/g;
  function dkMap(value, fn) { return value.replace(DK_COLOR_RE, function(m) { var c = dkParse(m); return c ? fn(c) : m; }); }
  var DK_BG = /^(background|background-color|background-image)$/, DK_FG = /^(color|fill|stroke|caret-color|text-decoration-color|-webkit-text-fill-color|accent-color)$/,
    DK_BD = /^(border|border-top|border-right|border-bottom|border-left|border-color|border-top-color|border-right-color|border-bottom-color|border-left-color|outline|outline-color|column-rule-color)$/;
  function dkVarKind(name) {
    if (/rgb$/.test(name)) return /accent/.test(name) ? 'keep' : /ink|text|fg/.test(name) ? 'fgTriple' : 'bgTriple';
    if (/ink|text|fg|muted/.test(name)) return 'fg';
    if (/shadow/.test(name)) return 'shadow';
    if (/accent/.test(name)) return 'keep';
    return 'bg';
  }
  /* Every colour declaration is written again (converted, or as it was) so
     the night rules keep the original order between, say, a base rule and
     its :checked or :hover state. */
  function dkDecl(prop, value) {
    if (/var\(--(lc|sc|c|tc|nb-accent|peer|item-rot|cz)\b/.test(value) && !/^--/.test(prop)) return (DK_BG.test(prop) || DK_FG.test(prop) || DK_BD.test(prop) || /shadow/.test(prop)) ? value : null;
    if (/^--/.test(prop)) {
      if (/border|line|edge|hair/.test(prop)) { var bv = dkMap(value.trim(), dkBorder); return bv === value.trim() ? null : bv; }
      var kind = dkVarKind(prop), v = value.trim();
      if (kind === 'keep') return null;
      if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(v)) { var t = v.split(',').map(function(x) { return +x; }); var o = kind === 'fgTriple' ? dkFg([t[0], t[1], t[2], 1]) : dkBg([t[0], t[1], t[2], 1]); var mm = /\((\d+), (\d+), (\d+)/.exec(o); return mm ? mm[1] + ', ' + mm[2] + ', ' + mm[3] : null; }
      var out = dkMap(v, kind === 'fg' ? dkFg : kind === 'shadow' ? dkShadow : dkBg);
      return out === v ? null : out;
    }
    var fn = DK_BG.test(prop) ? dkBg : DK_FG.test(prop) ? dkFg : DK_BD.test(prop) ? dkBorder : /shadow/.test(prop) ? dkShadow : null;
    if (!fn) return null;
    if (fn === dkFg || fn === dkBorder) value = value.replace(/var\(--accent-solid\)/g, 'var(--accent-night)').replace(/var\(--accent-rgb\)/g, 'var(--accent-night-rgb)');
    return dkMap(value, fn);
  }
  function dkSelector(sel) {
    return sel.split(',').map(function(s) {
      s = s.trim();
      if (/^(:root|html)\b/.test(s)) return s.replace(/^(:root|html)/, 'html[data-theme="dark"]');
      return 'html[data-theme="dark"] ' + s;
    }).join(', ');
  }
  function dkRules(rules) {
    var out = '';
    Array.prototype.forEach.call(rules, function(r) {
      if (r.type === 1) {
        var decls = '';
        for (var i = 0; i < r.style.length; i++) {
          var p = r.style[i], v = r.style.getPropertyValue(p); if (!v) continue;
          if (/^border.*color$/.test(p) && /^currentcolor$/i.test(v)) continue; /* what "border: 0" leaves behind; repeating it in the dark sheet outranked real border colours */
          var nv = dkDecl(p, v);
          if (nv !== null) decls += p + ': ' + nv + (r.style.getPropertyPriority(p) ? ' !important' : '') + '; ';
        }
        if (decls && !/data-theme|data-cardfx/.test(r.selectorText)) out += dkSelector(r.selectorText) + ' { ' + decls + '}\n';
      } else if (r.type === 4 && r.cssRules) { var inner = dkRules(r.cssRules); if (inner) out += '@media ' + r.media.mediaText + ' {\n' + inner + '}\n'; }
      else if (r.type === 12 && r.cssRules) { var inner2 = dkRules(r.cssRules); if (inner2) out += '@supports ' + r.conditionText + ' {\n' + inner2 + '}\n'; }
    });
    return out;
  }
  function dkBuildId() {
    var n = 0; Array.prototype.forEach.call(document.querySelectorAll('style:not(#darkCss):not(#cursorStyle)'), function(s) { var t = s.textContent; n = (n * 31 + t.length + t.charCodeAt(t.length >> 1)) >>> 0; });
    return 'd7-' + n;
  }
  var dkReady = false;
  function darkEnsure() {
    if (dkReady) return;
    var id = dkBuildId(), styleEl = document.getElementById('darkCss');
    if (styleEl && styleEl.getAttribute('data-id') === id) { dkReady = true; return; }
    var css = '';
    Array.prototype.forEach.call(document.styleSheets, function(sh) {
      if (sh.ownerNode && (sh.ownerNode.id === 'darkCss' || sh.ownerNode.id === 'darkHand')) return;
      var rules; try { rules = sh.cssRules; } catch (e) { return; }
      if (rules) css += dkRules(rules);
    });
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'darkCss'; document.head.appendChild(styleEl); }
    styleEl.textContent = css; styleEl.setAttribute('data-id', id);
    var hand = document.getElementById('darkHand'); if (hand) document.head.appendChild(hand); // hand-made rules win
    try { localStorage.setItem(DARK_KEY, JSON.stringify({ id: id, css: css })); } catch (e) {}
    dkReady = true;
  }

  /* ----- the Appearance sheet ----- */
  var apSheet = document.getElementById('appearanceSheet');
  var apSample = [['Matematika', 'MAT', 'D1 204', 'Slotta'], ['Slovenský jazyk', 'SJL', 'D1 312', 'Kvasniaková'], ['Anglický jazyk', 'ANJ', 'D1 108', 'Magyar'], ['Fyzika', 'FYZ', 'Lab 1', 'Horváth'], ['Dejepis', 'DEJ', 'D2 15', 'Novák'], ['Biológia', 'BIO', 'D1 220', 'Kráľová']];
  function apSubjects() {
    var seen = {}, out = [];
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        var e = m[k]; if (!e || e.free) return;
        var n = ttPlainText(e.subject || '').trim(); if (!n) return;
        var sl = apSlug(n); if (seen[sl]) return; seen[sl] = 1;
        out.push({ slug: sl, name: n, short: (e.short || '').trim(), entry: e });
      });
    });
    return out.sort(function(a, b) { return a.name.localeCompare(b.name); });
  }
  function apPreviewLessons() {
    var subs = apSubjects().slice(0, 6);
    if (subs.length < 3) subs = apSample.map(function(s) { return { name: s[0], short: s[1], entry: { subject: s[0], short: s[1], room: s[2], teacher: s[3] } }; });
    return subs.map(function(s) { return { e: s.entry, name: s.name }; });
  }
  function apMiniLesson(e, cls) {
    var b = ttEl('span', 'tt-lesson ap-mini-l' + (cls ? ' ' + cls : ''));
    b.style.setProperty('--lc', ttColorFor(e));
    b.appendChild(ttEl('span', 'tt-l-short', ttEmojiLabel(e)));
    if (e.room) b.appendChild(ttEl('span', 'tt-l-room', e.room));
    if (e.teacher) b.appendChild(ttEl('span', 'tt-l-teacher', e.teacher));
    return b;
  }
  function apRender() {
    var a = ap(), body = document.getElementById('apBody'); if (!body) return;
    body.innerHTML = '';
    var sec = function(title, hint) { body.appendChild(ttEl('h3', 'sheet-h3', title)); if (hint) body.appendChild(ttEl('p', 'sheet-hint ap-hint', hint)); };
    var seg = function(label, key, opts) {
      body.appendChild(ttEl('p', 'sheet-hint ap-subhead', label));
      var g = ttEl('div', 'ap-opts'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
      opts.forEach(function(o) { g.appendChild(apOptTile(o[1], a[key] === o[0], ap2Svg(AP_OPT_ICONS[key + ':' + o[0]] || '', 26), function() { a[key] = o[0]; apSave(); apRender(); }, 'ap-opt-ic')); });
      body.appendChild(g);
    };
    var sw = function(label, key) {
      var g = body.lastElementChild && body.lastElementChild.classList.contains('ap-sw-grid') ? body.lastElementChild : null;
      if (!g) { body.appendChild(ttEl('p', 'sheet-hint ap-subhead', 'Show on lessons')); g = ttEl('div', 'ap-opts ap-sw-grid'); body.appendChild(g); }
      g.appendChild(apOptTile(label.replace(/^Show (the )?/, '').replace(/^./, function(c) { return c.toUpperCase(); }), !!a[key], ap2Svg(AP_OPT_ICONS[key] || '', 26), function() { a[key] = !a[key]; apSave(); apRender(); }, 'ap-opt-ic ap-toggle'));
    };
    /* live preview */
    var pv = ttEl('div', 'ap-preview'); pv.setAttribute('aria-label', 'Preview of your timetable');
    var lessons = apPreviewLessons();
    if (a.ttLayout === 'agenda') {
      pv.classList.add('agenda');
      lessons.slice(0, 3).forEach(function(l, i) { var r = ttEl('div', 'ap-prow'); var t = ttEl('span', 'ap-ptime'); t.appendChild(ttEl('b', null, String(i + 1))); t.appendChild(document.createTextNode(['8:00', '8:55', '9:55'][i])); r.appendChild(t); var c = ttEl('span', 'tt-dcard ap-pcard'); c.style.setProperty('--lc', ttColorFor(l.e)); c.appendChild(ttEl('span', 'tt-dname', (apSubjFor(l.e) || {}).name || l.name)); c.appendChild(ttEl('span', 'tt-dmeta', [a.showRoom ? l.e.room : '', a.showTeacher ? l.e.teacher : ''].filter(Boolean).join(' · '))); r.appendChild(c); pv.appendChild(r); });
    } else {
      var g = ttEl('div', 'ap-pgrid');
      ['Mon', 'Tue', 'Wed'].forEach(function(d) { g.appendChild(ttEl('span', 'ap-pday', d)); });
      lessons.slice(0, 6).forEach(function(l, i) { g.appendChild(apMiniLesson(l.e, i === 4 ? 'tt-now' : '')); });
      pv.appendChild(g);
    }
    body.appendChild(pv);

    /* 1.7: one-tap looks made of the settings below */
    sec('Presets');
    var pg = ttEl('div', 'ap-presets');
    AP_PRESETS.forEach(function(pr) {
      var bt = ttEl('button', 'ap-preset'); bt.type = 'button';
      bt.innerHTML = '<span class="ap-pre-phone" style="--pb:' + pr.bg + ';--pa:' + pr.ac + ';--pr:' + (pr.set.radius === 'square' ? '3px' : pr.set.radius === 'soft' ? '6px' : '10px') + '"><i></i><i></i><i></i><b></b></span><span class="ap-pre-n"></span>';
      bt.querySelector('.ap-pre-n').textContent = pr.n;
      bt.addEventListener('click', function() { Object.keys(pr.set).forEach(function(k) { a[k] = pr.set[k]; }); apSave(); apApplyAll(); apRender(); showToast(NS_I18N.t('Look: {n}', { n: NS_I18N.t(pr.n) })); });
      pg.appendChild(bt);
    });
    body.appendChild(pg);

    sec('Theme');
    var th = ttEl('div', 'ap-themes');
    [['light', 'Light'], ['dark', 'Dark'], ['system', 'Like my device']].forEach(function(o) {
      var bt = ttEl('button', 'ap-theme ap-theme-' + o[0] + (a.theme === o[0] ? ' on' : '')); bt.type = 'button'; bt.setAttribute('aria-pressed', a.theme === o[0] ? 'true' : 'false');
      bt.innerHTML = '<span class="ap-theme-art"><i></i><i></i><i></i></span><span class="ap-theme-l"></span>'; bt.querySelector('.ap-theme-l').textContent = o[1];
      bt.addEventListener('click', function() { a.theme = o[0]; apSave(); apRender(); });
      th.appendChild(bt);
    });
    body.appendChild(th);

    sec('Lesson cards', 'How every lesson looks in the timetable.');
    var cards = ttEl('div', 'ap-cards');
    AP_CARDS.forEach(function(c) {
      var bt = ttEl('button', 'ap-card' + (a.card === c.k ? ' on' : '')); bt.type = 'button'; bt.setAttribute('aria-pressed', a.card === c.k ? 'true' : 'false');
      var demo = ttEl('span', 'ap-card-demo'); demo.setAttribute('data-card', c.k);
      lessons.slice(0, 3).forEach(function(l) { demo.appendChild(apMiniLesson(l.e)); });
      bt.appendChild(demo); bt.appendChild(ttEl('b', null, c.label)); bt.appendChild(ttEl('small', null, c.hint));
      bt.addEventListener('click', function() { a.card = c.k; apSave(); apRender(); });
      cards.appendChild(bt);
    });
    body.appendChild(cards);
    seg('Corners', 'radius', [['round', 'Round'], ['soft', 'Soft'], ['square', 'Square']]);
    seg('Spacing', 'density', [['cozy', 'Comfortable'], ['compact', 'Compact']]);

    sec('Notes page');
    seg('Page', 'nbGlass', [['solid', 'Solid'], ['glass', 'Glass'], ['clear', 'Clear']]);
    sec('Tab bar');
    seg('Style', 'tabStyle', [['classic', 'Classic'], ['float', 'Floating']]);
    var tbl = ttEl('div', 'ap-opts'); tbl.appendChild(apOptTile('Labels', a.tabLabels !== false, ap2Svg('<path d="M4 7h16M4 12h10M4 17h7"/>', 26), function() { a.tabLabels = a.tabLabels === false; apSave(); apRender(); }, 'ap-opt-ic tb-labels')); body.appendChild(tbl);

    sec('Timetable');
    seg('Layout', 'ttLayout', [['grid', 'Week grid'], ['agenda', 'Week list']]);
    sw('Show the room', 'showRoom');
    sw('Show the teacher', 'showTeacher');
    sw('Show period numbers', 'periodNum');

    sec('Subjects', 'Pick a colour, or rename a subject just for you. The timetable, homework, tests, grades and notebooks follow.');
    var subs = apSubjects();
    if (!subs.length) body.appendChild(ttEl('p', 'sheet-p', 'Your subjects appear here after the first EduPage sync or once you add lessons.'));
    subs.forEach(function(s) {
      var o = a.subj[s.slug] || {};
      var row = ttEl('div', 'ap-subj');
      var dot = ttEl('button', 'ap-subj-dot'); dot.type = 'button'; dot.setAttribute('aria-label', 'Colour of ' + s.name); dot.style.setProperty('--lc', ttColorFor(s.entry));
      var nm = document.createElement('input'); nm.className = 'ap-subj-name'; nm.value = o.name || ''; nm.placeholder = (function() { var f = ttFullName(Object.assign({}, s.entry, { short: s.short })); return f || (s.name.toLowerCase() === (s.short || '').toLowerCase() ? '' : s.name); })(); nm.setAttribute('aria-label', 'Name for ' + s.name); nm.maxLength = 40;
      var sh = document.createElement('input'); sh.className = 'ap-subj-short'; sh.value = o.short || ''; sh.placeholder = s.short || ttShortLabel(Object.assign({}, s.entry, { short: s.short })); sh.setAttribute('aria-label', 'Short name for ' + s.name); sh.maxLength = 6;
      var upd = function(k, v) { var cur = a.subj[s.slug] || {}; if (v) cur[k] = v; else delete cur[k]; if (Object.keys(cur).length) a.subj[s.slug] = cur; else delete a.subj[s.slug]; };
      nm.addEventListener('change', function() { upd('name', nm.value.trim()); apSave(); });
      sh.addEventListener('change', function() { upd('short', sh.value.trim()); apSave(); });
      var pal = ttEl('div', 'ap-pal'); pal.hidden = apOpenPal !== s.slug;
      AP_SWATCHES.forEach(function(c) { var p = ttEl('button', 'ap-sw' + (o.color === c ? ' on' : '')); p.type = 'button'; p.style.setProperty('--lc', c); p.setAttribute('aria-label', c); p.addEventListener('click', function() { upd('color', c); apSave(); apRender(); }); pal.appendChild(p); });
      var custom = document.createElement('input'); custom.type = 'color'; custom.className = 'ap-sw-custom'; custom.value = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#adbef2'; custom.setAttribute('aria-label', 'Any colour');
      custom.addEventListener('change', function() { upd('color', custom.value); apSave(); apRender(); });
      pal.appendChild(custom);
      var reset = ttEl('button', 'ap-reset', 'Reset'); reset.type = 'button'; reset.addEventListener('click', function() { delete a.subj[s.slug]; apSave(); apRender(); });
      pal.appendChild(reset);
      dot.addEventListener('click', function() { pal.hidden = !pal.hidden; apOpenPal = pal.hidden ? '' : s.slug; });
      var em = document.createElement('input'); em.className = 'ap-subj-emo'; em.value = typeof o.emoji === 'string' ? o.emoji : ''; em.placeholder = subjDefaultEmoji(s.entry || { subject: s.name, short: s.short }) || ''; em.setAttribute('aria-label', 'Emoji for ' + s.name); em.maxLength = 8;
      em.addEventListener('change', function() { var v = Array.from(em.value.trim()).slice(0, 2).join(''); em.value = v; upd('emoji', v); apSave(); });
      var top = ttEl('div', 'ap-subj-top'); top.appendChild(dot); top.appendChild(em); top.appendChild(nm); top.appendChild(sh);
      row.appendChild(top); row.appendChild(pal); body.appendChild(row);
    });

    if (typeof xmAppearanceSection === 'function') xmAppearanceSection(body, sec);
  }
  function openAppearance() { apRender(); openSheet(apSheet); }
  document.getElementById('moreAppearanceBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); openAppearance(); });
  document.getElementById('setAppearanceBtn').addEventListener('click', openAppearance);
  apApply();

