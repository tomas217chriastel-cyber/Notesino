  /* Language (1.5): the UI is written in English; NS_I18N translates what is
     shown on screen into Slovak with one dictionary keyed by the English text.
     It never touches what users write (inputs, notebooks, anything inside
     [contenteditable], [data-no-i18n] or .no-i18n). Changing the language
     reloads the page, so English always comes back exactly as written. */
  (function() {
    var KEY = 'notesino_lang_v1';
    var lang = null;
    try { lang = localStorage.getItem(KEY); } catch (e) {}
    if (lang !== 'sk' && lang !== 'en') lang = null;
    var cur = lang || 'en';
    document.documentElement.lang = cur;
    var dict = Object.create(null);   /* exact English text -> Slovak */
    var pats = [];                    /* [RegExp, replacement] for text with numbers/names */
    var ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
    var SKIP = 'input,textarea,script,style,svg,[contenteditable],[data-no-i18n],.no-i18n';
    function tr(s) {
      if (cur !== 'sk' || !s) return s;
      var k = String(s), t = k.trim();
      if (!t) return s;
      var hit = dict[t];
      if (hit == null) {
        for (var i = 0; i < pats.length; i++) { if (pats[i][0].test(t)) { hit = t.replace(pats[i][0], pats[i][1]); break; } }
      }
      if (hit == null) return s;
      return t === k ? hit : k.replace(t, hit);
    }
    function skipEl(el) { return !el || (el.closest && el.closest(SKIP)); }
    function doText(n) {
      var p = n.parentElement; if (skipEl(p)) return;
      var v = n.nodeValue, w = tr(v);
      if (w !== v) {
        /* code that sorts sections by their English title reads data-en */
        if (p && p.childNodes.length === 1 && !p.hasAttribute('data-en')) p.setAttribute('data-en', v.trim());
        n.nodeValue = w;
      }
    }
    function doEl(el) {
      if (el.nodeType !== 1) return;
      for (var i = 0; i < ATTRS.length; i++) {
        var a = el.getAttribute(ATTRS[i]);
        if (a && !(ATTRS[i] !== 'placeholder' && skipEl(el.parentElement) && el.closest('[contenteditable],[data-no-i18n],.no-i18n'))) {
          var b = tr(a); if (b !== a) el.setAttribute(ATTRS[i], b);
        }
      }
    }
    function walk(root) {
      if (cur !== 'sk' || !root) return;
      if (root.nodeType === 3) { doText(root); return; }
      if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
      if (root.nodeType === 1) { if (skipEl(root) && !root.matches('input,textarea')) { return; } doEl(root); }
      if (root.nodeType === 1 && root.matches && root.matches('input,textarea')) return;
      var it = document.createTreeWalker(root, 5 /* elements + text */, { acceptNode: function(n) {
        if (n.nodeType === 3) return 1;
        if (n.matches(SKIP)) { if (n.matches('input,textarea')) doEl(n); return 2; /* reject the whole subtree */ }
        return 1;
      } }), n;
      while ((n = it.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
    }
    var mo = null;
    function start() {
      if (cur !== 'sk') return;
      walk(document.body);
      mo = new MutationObserver(function(list) {
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]); }
          else if (m.type === 'characterData') doText(m.target);
          else if (m.type === 'attributes') doEl(m.target);
        }
      });
      mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
    window.NS_I18N = {
      KEY: KEY,
      chosen: function() { return lang; },          /* null until the user picked one */
      lang: function() { return cur; },
      locale: function() { return cur === 'sk' ? 'sk-SK' : 'en-GB'; },
      /* add({ 'English text': 'Slovenský text' }, [[/^(\d+) lessons$/, '$1 hodín']]) */
      add: function(map, patterns) { for (var k in map) dict[k.trim()] = map[k]; if (patterns) pats = pats.concat(patterns); },
      t: function(en, vars) { var s = tr(en); if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]); return s; },
      /* 1.82: Slovak counts have three forms: 1 deň, 2–4 dni, 5+ dní (0 and decimals take the last one);
         English has two. plural(n, 'deň', 'dni', 'dní') in Slovak, plural(n, 'day', 'days') in English */
      plural: function(n, one, few, many) { n = Math.abs(+n); if (many === undefined) return n === 1 ? one : few; return n === 1 ? one : (n >= 2 && n <= 4 && n % 1 === 0) ? few : many; },
      apply: walk,
      set: function(l, noReload) {
        if (l !== 'sk' && l !== 'en') return;
        try { localStorage.setItem(KEY, l); } catch (e) {}
        lang = l;
        if (!noReload && l !== cur) location.reload();
      }
    };
    /* 1.9: native dialogs (confirm / alert / prompt) show the same Slovak text as the page */
    ['confirm', 'alert', 'prompt'].forEach(function(f) {
      var orig = window[f]; if (typeof orig !== 'function') return;
      window[f] = function(msg, def) { return f === 'prompt' ? orig.call(window, tr(msg), def == null ? def : tr(def)) : orig.call(window, tr(msg)); };
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  })();
