/* Small line icons for icon-only buttons (each button keeps an aria-label and a title). */
var NS_ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5"/>',
  school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c1.8 1.6 3.8 2.4 6 2.4s4.2-.8 6-2.4v-5"/><path d="M22 9v6"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6A3.7 3.7 0 0 1 17.5 18.5z"/><path d="M9.5 13.5l2 2 3.5-3.5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  wave: '<path d="M2 12c2.5-5 5-5 7.5 0s5 5 7.5 0 3.5-3 5-1"/>',
  cursor: '<path d="M5 3l14 7.5-6 1.6-2.6 6.4z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  widget: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
  apple: '<path d="M16 3c-1.3.1-2.8 1-3.5 2.2-.6 1-.9 2.2-.8 3.3 1.4.1 2.8-.8 3.5-2 .7-1 1-2.3.8-3.5z"/><path d="M12 8.6c-1-.6-2.1-1-3.2-.9-2.6.2-4.3 2.5-4.3 5.6 0 3.6 2.4 7.7 4.4 7.7.9 0 1.5-.6 3.1-.6s2.1.6 3.1.6c2 0 4-3.6 4.4-5.6-1.8-.8-2.9-2.5-2.9-4.3 0-1.6.8-2.9 2.1-3.7-.9-1.1-2.2-1.6-3.4-1.6-1.3 0-2.2.7-3.3 1.2z"/>',
  gift: '<rect x="3.5" y="8" width="17" height="4.5" rx="1.2"/><path d="M5 12.5v7.5h14v-7.5M12 8v12"/><path d="M12 8C10.5 4.5 7 4.5 7 6.5S10 8 12 8zM12 8c1.5-3.5 5-3.5 5-1.5S14 8 12 8z"/>',
  sparkle: '<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15v2M8.5 18h3.5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  bellOn: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/><path d="M9.5 11.5l2 2 3-3.5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M5 19.5h14"/>',
  calAdd: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
  calOk: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15.3l2.2 2.2 4-4.2"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>',
  week: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.2 4.5v15M14.8 4.5v15M3.5 10h17"/>',
  day: '<rect x="6" y="4.5" width="12" height="15" rx="3"/><path d="M6 10h12M6 14.5h12"/>',
  msg: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5h0a2 2 0 0 1-2-2z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
  back: '<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-1.5"/>',
  userAdd: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
  userMinus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0M16 11h6"/>',
  book: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h10.5M9 8.5h5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/>'
};
function nsIco(name, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (NS_ICONS[name] || '') + '</svg>'; }
/* an icon with a thin caption under it */
function nsCapBtn(btn, name, caption, label) { btn.innerHTML = nsIco(name, 22) + '<small>' + caption + '</small>'; btn.setAttribute('aria-label', label || caption); btn.title = label || caption; btn.classList.add('ns-cap'); return btn; }
function nsIconBtn(btn, name, label, size) { btn.innerHTML = nsIco(name, size); btn.setAttribute('aria-label', label); btn.title = label; btn.classList.add('ns-ico'); return btn; }

/* Sheets made of headings and rows turn into an icon dashboard: status cards
   on top, then every section as a card that opens and closes and shows its
   current value while closed. The original controls are only moved, never
   rebuilt, so everything wired to them keeps working. */
function nsCardify(sheet, o) {
  var store = 'notesino_open_' + o.key + '_v1';
  var openSet = {}; try { openSet = JSON.parse(localStorage.getItem(store) || '{}') || {}; } catch (e) {}
  if (!sheet.__ns) {
    var st = sheet.__ns = { secs: [] };
    var kids = Array.prototype.slice.call(sheet.children);
    var firstH = kids.filter(function(k) { return k.matches('h3.sheet-h3'); })[0];
    var pulled = (o.pull || []).map(function(sel) { var el = sheet.querySelector(sel); if (el && el.matches('.sheet-actions') === false && el.closest('.sheet-actions')) el = el.closest('.sheet-actions'); return el; }).filter(Boolean);
    var hero = document.createElement('div'); hero.className = 'ns-hero'; st.hero = hero;
    if (firstH) sheet.insertBefore(hero, firstH); else sheet.appendChild(hero);
    var wrap = document.createElement('div'); wrap.className = 'ns-secs'; sheet.insertBefore(wrap, hero.nextSibling);
    var cur = null;
    kids.slice(kids.indexOf(firstH)).forEach(function(k) {
      if (pulled.indexOf(k) !== -1) return;
      if (k.matches('h3.sheet-h3')) {
        var t = k.getAttribute('data-en') || k.textContent.trim(), d = document.createElement('details'); d.className = 'ns-sec'; d.dataset.t = t;
        var c = (o.cards || {})[t] || {};
        var sm = document.createElement('summary');
        sm.innerHTML = '<span class="ns-sec-ic" data-ic="' + (c.icon || 'gear') + '" style="--c:' + (c.color || 'var(--accent-solid)') + '">' + nsIco(c.icon || 'gear', 19) + '</span><span class="ns-sec-t"><b></b><small></small></span><span class="ns-sec-chev">' + nsIco('chevron', 18) + '</span>';
        sm.querySelector('b').textContent = c.title || t;
        d.appendChild(sm); var body = document.createElement('div'); body.className = 'ns-sec-body'; d.appendChild(body);
        if (openSet[t]) d.open = true;
        d.addEventListener('toggle', function() { openSet[t] = d.open; try { localStorage.setItem(store, JSON.stringify(openSet)); } catch (e) {} });
        body.addEventListener('change', function() { setTimeout(function() { nsCardify(sheet, o); }, 30); });
        body.addEventListener('click', function() { setTimeout(function() { nsCardify(sheet, o); }, 60); });
        if ((o.hide || []).indexOf(t) !== -1) d.hidden = true;
        wrap.appendChild(d); k.remove(); cur = { t: t, d: d, body: body, small: sm.querySelector('small'), c: c }; st.secs.push(cur);
        return;
      }
      if (cur && !k.matches('.sheet-grip, .sheet-title-row')) cur.body.appendChild(k);
    });
    pulled.forEach(function(el) { el.classList.add('ns-pulled'); sheet.appendChild(el); });
  }
  var st2 = sheet.__ns;
  st2.secs.forEach(function(sec) { var v = ''; try { v = sec.c.sum ? sec.c.sum(sec.body) : ''; } catch (e) {} sec.small.textContent = v || ''; });
  st2.hero.innerHTML = '';
  (o.hero || []).forEach(function(h) {
    var v = ''; try { v = h.value(); } catch (e) {}
    if (v === null) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ns-stat' + (h.on && h.on() ? ' on' : '');
    b.innerHTML = '<span class="ns-stat-ic" data-ic="' + h.icon + '" style="--c:' + (h.color || 'var(--accent-solid)') + '">' + nsIco(h.icon, 20) + '</span><span class="ns-stat-t"><small></small><b></b></span>';
    b.querySelector('small').textContent = h.label; b.querySelector('b').textContent = v;
    b.setAttribute('aria-label', h.label + ': ' + v);
    b.addEventListener('click', function() { h.go(); setTimeout(function() { nsCardify(sheet, o); }, 400); });
    st2.hero.appendChild(b);
  });
}
/* 1.82: iPhone names shared photos with a code (E9F725D4-BA0A-40…); show "Photo 10.12." instead (the stored name stays) */
function nsPhotoName(name, at, fallback) {
  var n = String(name || '').trim();
  if (n && !/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-/i.test(n)) return n;
  var d = at ? new Date(at) : null, T = function(x) { return window.NS_I18N ? NS_I18N.t(x) : x; };
  return T(fallback || 'Photo') + (d && !isNaN(d) ? ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.' : '');
}
/* short weekday in the app language (Mon / po) */
function nsDow(d) { var sk = window.NS_I18N && NS_I18N.lang() === 'sk'; return (sk ? ['ne', 'po', 'ut', 'st', 'št', 'pi', 'so'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])[d.getDay()]; }
function nsTxt(id) { var e = document.getElementById(id); return e ? e.textContent.trim() : ''; }
/* An EduPage message body: plain text with tappable links, plus its attachments
   (Open and Print). Built from text nodes only, never HTML from the message. */
function nsMsgBody(cls, text, files) {
  var box = document.createElement('div'); box.className = cls || 'rm-msg-text allow-select';
  var re = /\b((?:https?:\/\/|www\.)[^\s<>"']+)/gi, last = 0, m; text = String(text || '');
  while ((m = re.exec(text))) {
    var url = m[1].replace(/[),.;:!?\]]+$/, ''), end = m.index + url.length;
    if (m.index > last) box.appendChild(document.createTextNode(text.slice(last, m.index)));
    var a = document.createElement('a'); a.className = 'msg-link'; a.textContent = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.href = /^www\./i.test(url) ? 'https://' + url : url;
    a.addEventListener('click', function(e) { e.stopPropagation(); if (window.NotesinoNative && window.NotesinoNative.openExternal) { e.preventDefault(); window.NotesinoNative.openExternal(this.href); } });
    box.appendChild(a); last = end; re.lastIndex = end;
  }
  if (last < text.length) box.appendChild(document.createTextNode(text.slice(last)));
  if (files && files.length) {
    var list = document.createElement('div'); list.className = 'msg-files';
    files.forEach(function(f) {
      var row = document.createElement('div'); row.className = 'msg-file';
      var ic = document.createElement('span'); ic.className = 'msg-file-ic'; ic.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
      var nm = document.createElement('span'); nm.className = 'msg-file-n no-i18n'; nm.textContent = f.name || 'file';
      row.appendChild(ic); row.appendChild(nm);
      [['open', 'Open', '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'], ['print', 'Print', '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>']].forEach(function(x) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'msg-file-b msg-file-' + x[0];
        var lab = window.NS_I18N ? NS_I18N.t(x[1]) : x[1];
        b.setAttribute('aria-label', lab + ': ' + (f.name || '')); b.title = lab;
        b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + x[2] + '</svg>';
        b.addEventListener('click', function(e) { e.stopPropagation(); if (window.NotesinoEduFile) window.NotesinoEduFile(f, x[0], b); });
        row.appendChild(b);
      });
      list.appendChild(row);
    });
    box.appendChild(list);
  }
  return box;
}
function nsChecked(id) { var e = document.getElementById(id); return !!(e && e.checked); }
