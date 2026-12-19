/* Orbit calculator (1.99).
   Part 1: a safe expression engine (no eval): + − × ÷ ^ ! % ² ³ brackets, √ sin cos tan asin acos atan log ln exp abs,
   π and e, implicit multiplication (2π, 3(4+1)), "200 + 10%" = 220, DEG/RAD, results rounded to 12 digits so 0.1 + 0.2 = 0.3.
   Part 2: the full-screen window that opens over the blurred dashboard (NsCalc.open). */
(function() {
  'use strict';

  /* ---------------------------------------------------------------- engine */
  function CalcError(code) { this.code = code; this.message = code; }
  CalcError.prototype = Object.create(Error.prototype);
  var FUNCS = {
    sqrt: 1, cbrt: 1, sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, log: 1, ln: 1, exp: 1, abs: 1
  };
  var ALIAS = { '√': 'sqrt', '∛': 'cbrt', 'lg': 'log', 'arcsin': 'asin', 'arccos': 'acos', 'arctan': 'atan', 'asin': 'asin', 'acos': 'acos', 'atan': 'atan', 'pi': 'π', 'π': 'π', 'e': 'e' };

  function tokenize(src) {
    var s = String(src).replace(/\s+/g, '').replace(/×|·|\*\*?/g, function(m) { return m === '**' ? '^' : '*'; }).replace(/÷|:/g, '/').replace(/[−–—]/g, '-').replace(/,/g, '.');
    var out = [], i = 0, m;
    while (i < s.length) {
      var rest = s.slice(i);
      if ((m = /^(\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+(?![\d.]))?/.exec(rest))) { if (rest.charAt(m[0].length) === '.') throw new CalcError('syntax'); /* 1.2.3 */
        out.push({ k: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^(arcsin|arccos|arctan|asin|acos|atan|sqrt|cbrt|sin|cos|tan|log|ln|exp|abs|lg|pi)/i.exec(rest))) { var nm = m[0].toLowerCase(); out.push({ k: nm === 'pi' ? 'const' : 'fn', v: nm === 'pi' ? 'π' : (ALIAS[nm] || nm) }); i += m[0].length; continue; }
      var ch = rest.charAt(0);
      if (ch === 'e' || ch === 'E') { out.push({ k: 'const', v: 'e' }); i++; continue; }
      if (ch === 'π') { out.push({ k: 'const', v: 'π' }); i++; continue; }
      if (ch === '√' || ch === '∛') { out.push({ k: 'fn', v: ALIAS[ch] }); i++; continue; }
      if ('+-*/^()!%²³'.indexOf(ch) >= 0) { out.push({ k: 'op', v: ch }); i++; continue; }
      throw new CalcError('syntax');
    }
    return out;
  }

  function snap(x) { /* cut floating-point dust: 0.30000000000000004 → 0.3 */
    if (!isFinite(x)) return x;
    if (x === 0) return 0;
    if (Number.isInteger(x) && Math.abs(x) <= 9007199254740991) return x; /* whole numbers stay exact */
    return parseFloat(x.toPrecision(12));
  }
  function fact(n) {
    if (n < 0 || Math.abs(n - Math.round(n)) > 1e-9) throw new CalcError('domain');
    n = Math.round(n); if (n > 170) throw new CalcError('overflow');
    var r = 1; for (var i = 2; i <= n; i++) r *= i; return r;
  }

  function evaluate(src, opts) {
    var deg = !opts || opts.angle !== 'rad';
    var toRad = function(x) { return deg ? x * Math.PI / 180 : x; };
    var fromRad = function(x) { return deg ? x * 180 / Math.PI : x; };
    var toks = tokenize(src), p = 0;
    if (!toks.length) throw new CalcError('empty');
    var peek = function() { return toks[p]; };
    var isOp = function(v) { var t = toks[p]; return t && t.k === 'op' && t.v === v; };
    var startsPrimary = function() { var t = toks[p]; return t && (t.k === 'num' || t.k === 'const' || t.k === 'fn' || (t.k === 'op' && t.v === '(')); };
    var chk = function(x) { if (x !== x) throw new CalcError('domain'); if (!isFinite(x)) throw new CalcError('overflow'); return x; };

    function expr() {
      var l = term(), left = l.v;
      while (isOp('+') || isOp('-')) {
        var minus = toks[p++].v === '-', r = term();
        /* 200 + 10% means 200 + 10% of 200 */
        left = r.pct ? left * (1 + (minus ? -r.v : r.v)) : (minus ? left - r.v : left + r.v);
        chk(left);
      }
      return { v: left };
    }
    function term() {
      var f = unary(), v = f.v, count = 1, pct = f.pct;
      for (;;) {
        if (isOp('*')) { p++; var r = unary(); v = v * r.v; count++; pct = false; }
        else if (isOp('/')) { p++; var d = unary(); if (d.v === 0) throw new CalcError('div0'); v = v / d.v; count++; pct = false; }
        else if (startsPrimary()) { var r2 = unary(); v = v * r2.v; count++; pct = false; } /* 2π, 3(4+1) */
        else break;
        chk(v);
      }
      return { v: v, pct: pct && count === 1 };
    }
    function unary() {
      if (isOp('-')) { p++; var u = unary(); return { v: -u.v, pct: u.pct }; }
      if (isOp('+')) { p++; return unary(); }
      return power();
    }
    function power() {
      var b = postfix();
      if (isOp('^')) {
        p++; var e = unary(), r;
        if (b.v === 0 && e.v < 0) throw new CalcError('div0');
        r = Math.pow(b.v, e.v); chk(r); return { v: r, pct: false };
      }
      return b;
    }
    function postfix() {
      var x = primary(), v = x.v, pct = false;
      for (;;) {
        if (isOp('!')) { p++; v = fact(v); pct = false; }
        else if (isOp('%')) { p++; v = v / 100; pct = true; }
        else if (isOp('²')) { p++; v = chk(v * v); pct = false; }
        else if (isOp('³')) { p++; v = chk(v * v * v); pct = false; }
        else break;
      }
      return { v: v, pct: pct };
    }
    function primary() {
      var t = peek();
      if (!t) throw new CalcError('syntax');
      if (t.k === 'num') { p++; return { v: t.v }; }
      if (t.k === 'const') { p++; return { v: t.v === 'e' ? Math.E : Math.PI }; }
      if (t.k === 'op' && t.v === '(') {
        p++; var inner = expr();
        if (isOp(')')) p++; /* a missing ")" at the end is closed for you */
        else if (p < toks.length) throw new CalcError('syntax');
        return { v: inner.v };
      }
      if (t.k === 'fn') {
        p++; var arg;
        if (isOp('(')) { p++; arg = expr().v; if (isOp(')')) p++; else if (p < toks.length) throw new CalcError('syntax'); }
        else arg = postfixNoImplicit();
        return { v: callFn(t.v, arg) };
      }
      throw new CalcError('syntax');
    }
    function postfixNoImplicit() { var u = isOp('-') ? (p++, -postfixNoImplicit()) : postfix().v; return u; }
    function callFn(f, x) {
      var r;
      switch (f) {
        case 'sqrt': if (x < 0) throw new CalcError('domain'); r = Math.sqrt(x); break;
        case 'cbrt': r = Math.cbrt(x); break;
        case 'sin': r = Math.sin(toRad(x)); if (Math.abs(r) < 1e-14) r = 0; break;
        case 'cos': r = Math.cos(toRad(x)); if (Math.abs(r) < 1e-14) r = 0; break;
        case 'tan': var c = Math.cos(toRad(x)); if (Math.abs(c) < 1e-14) throw new CalcError('domain'); r = Math.sin(toRad(x)) / c; if (Math.abs(r) < 1e-14) r = 0; break;
        case 'asin': if (x < -1 || x > 1) throw new CalcError('domain'); r = fromRad(Math.asin(x)); break;
        case 'acos': if (x < -1 || x > 1) throw new CalcError('domain'); r = fromRad(Math.acos(x)); break;
        case 'atan': r = fromRad(Math.atan(x)); break;
        case 'log': if (x <= 0) throw new CalcError('domain'); r = Math.log10(x); break;
        case 'ln': if (x <= 0) throw new CalcError('domain'); r = Math.log(x); break;
        case 'exp': r = Math.exp(x); break;
        case 'abs': r = Math.abs(x); break;
        default: throw new CalcError('syntax');
      }
      return chk(r);
    }

    var res = expr();
    if (p < toks.length) throw new CalcError('syntax');
    return snap(chk(res.v));
  }

  /* 12 significant digits, no trailing zeros; very large or very small numbers use e-notation */
  function format(n, opts) {
    if (n === 0 || n == null) return '0';
    var a = Math.abs(n), s;
    if (a >= 1e15 || a < 1e-6) { s = n.toExponential(11).replace(/\.?0+e/, 'e').replace('e+', 'e'); }
    else { s = String(snap(n)); if (/e/i.test(s)) s = n.toFixed(12).replace(/\.?0+$/, ''); }
    if (opts && opts.comma) s = s.replace('.', ',');
    return s;
  }

  var ERR_TEXT = { div0: "Can't divide by zero", domain: 'Not a valid number for this', overflow: 'Number too large', syntax: 'Check the brackets and signs', empty: '' };
  window.NsCalc = { evaluate: evaluate, format: format, errorText: function(code) { return ERR_TEXT[code] || ERR_TEXT.syntax; }, CalcError: CalcError };

  /* ---------------------------------------------------------------- window */
  var KEY = 'notesino_calc_v1';
  var T = function(s) { try { return window.NS_I18N && window.NS_I18N.t ? window.NS_I18N.t(s) : s; } catch (e) { return s; } };
  var state = { expr: '', angle: 'deg', hist: [], mem: 0, sci: null, justEvaluated: false, last: '' };
  try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) { state.angle = sv.angle === 'rad' ? 'rad' : 'deg'; state.hist = Array.isArray(sv.hist) ? sv.hist.slice(0, 30) : []; state.mem = Number(sv.mem) || 0; if (typeof sv.sci === 'boolean') state.sci = sv.sci; state.last = sv.last || ''; } } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ angle: state.angle, hist: state.hist.slice(0, 30), mem: state.mem, sci: state.sci, wsci: !!state.wsci, last: state.last })); } catch (e) {} }
  var comma = function() { return document.documentElement.lang === 'sk' || (document.documentElement.getAttribute('data-lang') === 'sk'); };

  var IC = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>', hist: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5M12 8v4l3 2"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    fx: '<path d="M5 19c3 0 3-14 7-14M7.5 11h5M14 12l5 6M19 12l-5 6"/>', back: '<path d="M21 5H9L3 12l6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM15 9l-4 6M11 9l4 6"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>', expand: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  var svg = function(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 20) + '" height="' + (sz || 20) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg>'; };
  var el = function(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

  /* what every calculator shares: angle, history, memory, last result (the window and each dashboard widget) */
  var shared = state; delete shared.expr; delete shared.justEvaluated;
  if (typeof shared.wsci !== 'boolean') { try { shared.wsci = !!(JSON.parse(localStorage.getItem(KEY) || '{}').wsci); } catch (e) { shared.wsci = false; } }
  var all = [];
  function changed(src) { all.forEach(function(c) { if (c !== src) c.sync(); }); toOutside(); }
  /* 2.0: the Android home-screen calculator and the lock-screen widgets show the last result too */
  function toOutside() {
    try { if (window.NotesinoNative && window.NotesinoNative.saveCalc) window.NotesinoNative.saveCalc(JSON.stringify({ last: shared.last || '', lang: document.documentElement.lang === 'sk' ? 'sk' : 'en' })); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('nscalc')); } catch (e) {}
  }
  if (window.addEventListener) window.addEventListener('load', function() { setTimeout(toOutside, 1500); });
  var MAIN = [
    ['AC', 'ac', 'fn'], ['( )', 'br', 'fn'], ['%', '%', 'fn'], ['÷', '/', 'op'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*', 'op'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['−', '-', 'op'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'],
    ['⌫', 'bs', 'fn'], ['0', '0'], [',', '.'], ['=', 'eq', 'eq']
  ];
  var SCI = [
    ['sin', 'sin(', 'sci'], ['cos', 'cos(', 'sci'], ['tan', 'tan(', 'sci'], ['ln', 'ln(', 'sci'], ['log', 'log(', 'sci'],
    ['√', 'sqrt(', 'sci'], ['x²', '²', 'sci'], ['xʸ', '^', 'sci'], ['1/x', 'inv', 'sci'], ['n!', '!', 'sci'],
    ['π', 'π', 'sci'], ['e', 'e', 'sci'], ['±', 'neg', 'sci'], ['EXP', 'E', 'sci'], ['abs', 'abs(', 'sci']
  ];
  function makeCalc(inline) {
  var root = null, dispExpr, dispRes, histBox, sciBox, angleBtn, fxBtn, memBadge, lastFocus = null, me = null;
  var state = { expr: '', justEvaluated: false };
  ['angle', 'hist', 'mem', 'sci', 'last'].forEach(function(k) { Object.defineProperty(state, k, { get: function() { return shared[k]; }, set: function(v) { shared[k] = v; } }); });

  function pretty(s) { return s.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−'); }
  function live() {
    dispExpr.textContent = state.expr ? pretty(state.expr) : '0';
    dispExpr.scrollLeft = dispExpr.scrollWidth;
    dispRes.classList.remove('err');
    if (!state.expr) { dispRes.textContent = ''; return; }
    try { var v = evaluate(state.expr, { angle: state.angle }); dispRes.textContent = /[+\-*/^!%²³()]|[a-zπ√]/i.test(state.expr.replace(/^-/, '').replace(/^\d*\.?\d+$/, '')) ? '= ' + format(v, { comma: comma() }) : ''; }
    catch (e) { dispRes.textContent = ''; }
  }
  function put(s) {
    if (state.justEvaluated) { state.justEvaluated = false; if (/^[0-9.π√e(]|^(sin|cos|tan|ln|log)/.test(s) && !/^[+\-*/^!%²³]/.test(s)) state.expr = ''; }
    /* two operators in a row: the second replaces the first */
    if (/^[+*/^]$/.test(s) && /[+\-*/^]$/.test(state.expr) && state.expr.length > 1) state.expr = state.expr.slice(0, -1);
    if (/^[+*/^]$/.test(s) && !state.expr) { if (s !== '+') s = state.last ? state.last + s : '0' + s; }
    /* one decimal point per number */
    if (s === '.') { var m = /[0-9.]*$/.exec(state.expr)[0]; if (m.indexOf('.') >= 0) return; if (!m) s = '0.'; }
    state.expr += s; live();
  }
  function back() { state.justEvaluated = false; state.expr = state.expr.replace(/(arcsin|arccos|arctan|sqrt|cbrt|sin|cos|tan|log|ln|exp|abs|asin|acos|atan)\($/, '').replace(/.$/, ''); if (/[a-z]$/i.test(state.expr) && /(sin|cos|tan|log|ln|exp|abs|sqrt|cbrt)$/.test(state.expr)) state.expr = state.expr.replace(/(sin|cos|tan|log|ln|exp|abs|sqrt|cbrt)$/, ''); live(); }
  function clearAll() { state.expr = ''; state.justEvaluated = false; live(); }
  function equals() {
    if (!state.expr) return;
    try {
      var v = evaluate(state.expr, { angle: state.angle }), shown = format(v);
      state.hist.unshift({ e: state.expr, r: shown, t: Date.now() }); state.hist = state.hist.slice(0, 30); state.last = shown;
      dispRes.textContent = '= ' + format(v, { comma: comma() });
      state.expr = shown; state.justEvaluated = true; dispExpr.textContent = pretty(state.expr); save(); renderHist(); changed(me);
      announce(dispRes.textContent);
    } catch (e) { dispRes.textContent = T(window.NsCalc.errorText(e.code)); dispRes.classList.add('err'); shake(); }
  }
  function shake() { if (document.body.classList.contains('reduce-motion')) return; try { root.querySelector('.calc-card').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 220 }); } catch (e) {} }
  var live2; function announce(t) { if (live2) live2.textContent = t; }
  function curVal() { try { return evaluate(state.expr || String(state.last || '0'), { angle: state.angle }); } catch (e) { return null; } }
  function wrap(pre, post) { if (!state.expr) { state.expr = pre; live(); return; } if (state.justEvaluated) state.justEvaluated = false; state.expr = pre + state.expr + post; live(); }
  function smartBracket() {
    var open = (state.expr.match(/\(/g) || []).length, close = (state.expr.match(/\)/g) || []).length;
    if (state.justEvaluated) { state.justEvaluated = false; state.expr = state.expr + '*('; live(); return; }
    if (open > close && /[0-9.)!%²³πe]$/.test(state.expr)) put(')'); else if (/[0-9.)πe]$/.test(state.expr) && !(open > close)) put('*('); else put('(');
  }
  function negate() {
    if (!state.expr) { state.expr = '-'; live(); return; }
    var m = /(-?)(\d*\.?\d+(?:e[+-]?\d+)?|π|e)$/.exec(state.expr);
    if (m && !/[a-z]\($/.test(state.expr.slice(0, state.expr.length - m[0].length))) { var start = state.expr.length - m[0].length; state.expr = state.expr.slice(0, start) + (m[1] ? '' : '(-') + m[2] + (m[1] ? '' : ')'); if (m[1]) state.expr = state.expr.slice(0, start) + m[2]; }
    else state.expr = '-(' + state.expr + ')';
    state.justEvaluated = false; live();
  }
  function mem(op) {
    if (op === 'MC') state.mem = 0;
    else { var v = op === 'MR' ? state.mem : curVal(); if (op === 'MR') { put(format(state.mem)); } else if (v != null) state.mem = snap(state.mem + (op === 'M+' ? v : -v)); }
    memBadge.hidden = !state.mem; memBadge.textContent = 'M'; save(); changed(me);
  }
  function copyResult() {
    var v = curVal(); if (v == null) return; var t = format(v, { comma: comma() });
    var done = function() { if (typeof window.NotesinoToast === 'function') window.NotesinoToast(T('Copied')); announce(T('Copied')); };
    try { navigator.clipboard.writeText(t).then(done, done); } catch (e) { done(); }
  }
  function renderHist() {
    if (!histBox) return; histBox.innerHTML = '';
    var head = el('div', 'calc-hist-h'); head.appendChild(el('b', null, T('History')));
    var clr = el('button', 'calc-hist-clr'); clr.type = 'button'; clr.innerHTML = svg('trash', 18); clr.setAttribute('aria-label', T('Clear history')); clr.title = T('Clear history');
    clr.addEventListener('click', function() { var was = state.hist.slice(); state.hist = []; save(); renderHist(); if (typeof window.NotesinoToast === 'function') window.NotesinoToast(T('History cleared'), function() { state.hist = was; save(); renderHist(); }); });
    head.appendChild(clr); histBox.appendChild(head);
    if (!state.hist.length) { histBox.appendChild(el('p', 'calc-hist-empty', T('Nothing calculated yet'))); return; }
    state.hist.forEach(function(h) {
      var r = el('button', 'calc-hist-row'); r.type = 'button';
      r.appendChild(el('span', 'calc-hist-e', pretty(h.e))); r.appendChild(el('b', 'calc-hist-r', '= ' + (comma() ? h.r.replace('.', ',') : h.r)));
      r.addEventListener('click', function() { state.justEvaluated = false; state.expr = h.r; live(); toggleHist(false); });
      histBox.appendChild(r);
    });
  }
  function toggleHist(on) { if (!histBox) return; var open = on == null ? !root.classList.contains('hist-on') : on; root.classList.toggle('hist-on', open); histBox.setAttribute('aria-hidden', open ? 'false' : 'true'); if (open) renderHist(); }
  function setSci(on) { if (inline) shared.wsci = on; else state.sci = on; sciBox.hidden = !on; fxBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); save(); }
  function setAngle(a, quiet) { state.angle = a; if (!quiet) changed(me); angleBtn.textContent = a === 'deg' ? 'DEG' : 'RAD'; angleBtn.setAttribute('aria-label', T(a === 'deg' ? 'Degrees' : 'Radians')); save(); live(); }

  function press(code) {
    switch (code) {
      case 'ac': return clearAll(); case 'bs': return back(); case 'eq': return equals(); case 'br': return smartBracket(); case 'neg': return negate();
      case 'inv': return wrap('1/(', ')');
      case '%': case '!': case '²': return put(code);
      default: return put(code);
    }
  }
  function keyHandler(e) {
    if (!root) return;
    if (inline) { if (!root.contains(document.activeElement) || document.body.classList.contains('calc-on')) return; if (e.key === 'Escape' || e.key === 'Tab') return; }
    else if (!root.classList.contains('open')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) { if ((e.key === 'c' || e.key === 'C') && !window.getSelection().toString()) { copyResult(); e.preventDefault(); } return; }
    var k = e.key;
    if (k === 'Escape') { close(); e.preventDefault(); return; }
    if (k === 'Tab') { /* keep focus inside the window */
      var f = Array.prototype.filter.call(root.querySelectorAll('button:not([disabled])'), function(b) { return b.offsetParent !== null; }); if (!f.length) return;
      var i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && i === f.length - 1) { f[0].focus(); e.preventDefault(); } return;
    }
    if (e.target && /^(input|textarea|select)$/i.test(e.target.tagName)) return;
    if (k === 'Enter' || k === '=') { if (document.activeElement && document.activeElement.tagName === 'BUTTON' && k === 'Enter' && document.activeElement.closest('.calc-keys')) return; equals(); e.preventDefault(); }
    else if (k === 'Backspace') { back(); e.preventDefault(); }
    else if (k === 'Delete') { clearAll(); e.preventDefault(); }
    else if (/^[0-9]$/.test(k)) put(k);
    else if (k === '.' || k === ',') put('.');
    else if (k === '+' || k === '-' || k === '*' || k === '/') put(k);
    else if (k === 'x' || k === 'X') put('*');
    else if (k === '^' || k === '!' || k === '%') put(k);
    else if (k === '(') put('('); else if (k === ')') put(')');
    else if (k === 'p' || k === 'P') put('π');
    else return;
    if (/^[0-9.,+\-*/^!%()xXpP]$/.test(k)) e.preventDefault();
  }

  function build() {
    var card;
    if (inline) { root = el('div', 'calc-card calc-inline'); root.setAttribute('role', 'group'); root.setAttribute('aria-label', T('Calculator')); card = root; }
    else { root = el('div', 'calc-win'); root.id = 'calcWin'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', T('Calculator')); card = el('div', 'calc-card'); root.appendChild(card); }
    var bar = el('div', 'calc-bar'); card.appendChild(bar);
    var btn = function(cls, ic, label, fn) { var b = el('button', 'calc-ib ' + cls); b.type = 'button'; b.innerHTML = svg(ic, 20); b.setAttribute('aria-label', T(label)); b.title = T(label); b.addEventListener('click', fn); return b; };
    if (!inline) bar.appendChild(btn('', 'hist', 'History', function() { toggleHist(); }));
    angleBtn = el('button', 'calc-chip'); angleBtn.type = 'button'; angleBtn.addEventListener('click', function() { setAngle(state.angle === 'deg' ? 'rad' : 'deg'); }); bar.appendChild(angleBtn);
    fxBtn = btn('calc-fx', 'fx', 'Scientific keys', function() { setSci(!state.sci); }); fxBtn.setAttribute('aria-pressed', 'false'); bar.appendChild(fxBtn);
    memBadge = el('span', 'calc-mem', 'M'); memBadge.hidden = true; memBadge.title = T('Something is stored in memory'); bar.appendChild(memBadge);
    bar.appendChild(el('span', 'calc-sp'));
    bar.appendChild(btn('', 'copy', 'Copy result', copyResult));
    if (inline) bar.appendChild(btn('calc-expand', 'expand', 'Open full calculator', function() { window.NsCalc.open(); }));
    else bar.appendChild(btn('', 'close', 'Close', function() { close(); }));
    var disp = el('div', 'calc-disp'); card.appendChild(disp);
    dispExpr = el('div', 'calc-expr'); dispExpr.setAttribute('aria-label', T('Expression')); disp.appendChild(dispExpr);
    dispRes = el('div', 'calc-res'); disp.appendChild(dispRes);
    live2 = el('div', 'calc-live'); live2.setAttribute('role', 'status'); live2.setAttribute('aria-live', 'polite'); disp.appendChild(live2);
    var mrow = el('div', 'calc-mrow'); if (!inline) card.appendChild(mrow);
    ['MC', 'MR', 'M+', 'M−'].forEach(function(m) { var b = el('button', 'calc-m', m); b.type = 'button'; b.setAttribute('aria-label', { MC: T('Clear memory'), MR: T('Recall memory'), 'M+': T('Add to memory'), 'M−': T('Subtract from memory') }[m]); b.addEventListener('click', function() { mem(m === 'M−' ? 'M-' : m); }); mrow.appendChild(b); });
    sciBox = el('div', 'calc-sci calc-keys'); card.appendChild(sciBox);
    SCI.forEach(function(k) { var b = el('button', 'calc-k sci', k[0]); b.type = 'button'; b.addEventListener('click', function() { press(k[1]); }); sciBox.appendChild(b); });
    var keys = el('div', 'calc-main calc-keys'); card.appendChild(keys);
    MAIN.forEach(function(k) { var b = el('button', 'calc-k ' + (k[2] || 'num')); b.type = 'button'; b.textContent = k[0]; if (k[1] === 'bs') { b.innerHTML = svg('back', 22); b.setAttribute('aria-label', T('Delete')); } if (k[1] === 'ac') b.setAttribute('aria-label', T('Clear all')); if (k[1] === 'br') b.setAttribute('aria-label', T('Bracket')); if (k[1] === 'eq') b.setAttribute('aria-label', T('Equals')); b.addEventListener('click', function() { press(k[1]); }); keys.appendChild(b); });
    if (inline) {
      /* the widget: its own fx switch, keys keep focus inside the tile so typing works right away */
      histBox = null;
      root.addEventListener('pointerdown', function(e) { if (e.target.closest('.calc-k')) e.preventDefault(); if (!root.contains(document.activeElement)) root.focus({ preventScroll: true }); });
      root.tabIndex = -1;
      document.addEventListener('keydown', keyHandler, true);
      setAngle(state.angle); memBadge.hidden = !state.mem; setSci(!!shared.wsci); live();
      return;
    }
    histBox = el('div', 'calc-hist'); histBox.setAttribute('aria-hidden', 'true'); card.appendChild(histBox);
    root.addEventListener('mousedown', function(e) { if (e.target === root) close(); });
    /* swipe the top bar down to close */
    var y0 = null; bar.addEventListener('pointerdown', function(e) { if (e.target.closest('button')) return; y0 = e.clientY; });
    bar.addEventListener('pointerup', function(e) { if (y0 != null && e.clientY - y0 > 60) close(); y0 = null; });
    document.body.appendChild(root);
    document.addEventListener('keydown', keyHandler, true);
    setAngle(state.angle); renderHist(); memBadge.hidden = !state.mem;
  }
  function open() {
    if (!root) build();
    if (typeof window.NotesinoCloseSheets === 'function') { try { window.NotesinoCloseSheets(); } catch (e) {} }
    lastFocus = document.activeElement;
    setSci(state.sci == null ? (window.innerHeight >= 700) : state.sci);
    setAngle(state.angle, true); toggleHist(false); live();
    root.classList.add('open'); document.body.classList.add('calc-on');
    try { document.dispatchEvent(new Event('sheetopen')); } catch (e) {}
    setTimeout(function() { var f = root.querySelector('.calc-k.eq'); if (f) f.focus({ preventScroll: true }); }, 30);
  }
  function close() {
    if (!root) return; toggleHist(false); root.classList.remove('open'); document.body.classList.remove('calc-on'); save();
    try { document.dispatchEvent(new Event('sheetclose')); } catch (e) {}
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  /* another calculator changed what is shared: show the same angle and memory */
  function sync() { if (!root) return; angleBtn.textContent = state.angle === 'deg' ? 'DEG' : 'RAD'; angleBtn.setAttribute('aria-label', T(state.angle === 'deg' ? 'Degrees' : 'Radians')); memBadge.hidden = !state.mem; if (!state.justEvaluated) live(); if (histBox && root.classList.contains('hist-on')) renderHist(); }
  me = { root: function() { return root; }, open: open, close: close, sync: sync, press: press, state: state };
  all.push(me);
  if (inline) build();
  return me;
}

  var win = null, widgets = {};
  window.NsCalc.open = function() { if (!win) win = makeCalc(false); win.open(); };
  window.NsCalc.close = function() { if (win) win.close(); };
  /* 2.0: the full calculator as a dashboard widget. The same widget is reused when the dashboard redraws,
     so a sum in progress survives the 30-second refresh. */
  window.NsCalc.mount = function(host, key) { var w = widgets[key] || (widgets[key] = makeCalc(true)); host.appendChild(w.root()); w.sync(); return w; };
  window.NsCalc.last = function() { return shared.last; };
  window.NsCalc._state = shared;
})();
