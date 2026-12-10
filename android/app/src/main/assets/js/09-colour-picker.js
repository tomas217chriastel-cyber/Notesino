/* One colour picker for the whole app. Phones' own pickers close when the page
   redraws underneath them (and the Android app's WebView barely has one), so
   every <input type="color"> opens this sheet instead: spectrum, hue, recent
   colours and a hex field. Nothing changes until you tap Apply. */
(function() {
  var RECENT_KEY = 'notesino_recent_colours_v1';
  var PRESETS = ['#7c3aed', '#db2777', '#e11d48', '#ea580c', '#ca8a04', '#65a30d', '#16a34a', '#0d9488', '#0284c7', '#4f46e5', '#334155', '#111827'];
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hexToRgb(h) { h = String(h || '').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); if (!/^[0-9a-f]{6}$/i.test(h)) return null; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function rgbToHex(r, g, b) { return '#' + [r, g, b].map(function(v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  function rgbToHsv(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
  function hsvToRgb(h, s, v) { var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0; if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; } return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
  function recent() { try { var r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(r) ? r.filter(function(x) { return /^#[0-9a-f]{6}$/.test(x); }) : []; } catch (e) { return []; } }
  function remember(hex) { var r = recent().filter(function(x) { return x !== hex; }); r.unshift(hex); try { localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 8))); } catch (e) {} }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  function open(input) {
    var start = /^#[0-9a-f]{6}$/i.test(input.value || '') ? input.value.toLowerCase() : '#7c3aed';
    var hsv = rgbToHsv.apply(null, hexToRgb(start)), current = start;
    var scrim = el('div', 'cp-scrim'), box = el('div', 'cp'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    var label = input.getAttribute('aria-label') || input.title || 'Colour';
    box.setAttribute('aria-label', label);
    var head = el('div', 'cp-head'), title = el('div', 'cp-title', label.replace(/^Pick (your own )?/i, '').replace(/^./, function(c) { return c.toUpperCase(); }));
    var prev = el('div', 'cp-prev'), was = el('span'), now = el('span'); was.style.background = start; was.title = 'Before'; prev.appendChild(was); prev.appendChild(now);
    head.appendChild(title); head.appendChild(prev); box.appendChild(head);
    var sv = el('div', 'cp-sv'), svK = el('div', 'cp-knob'); sv.appendChild(svK); sv.setAttribute('aria-label', 'Shade'); box.appendChild(sv);
    var hue = el('div', 'cp-hue'), hueK = el('div', 'cp-knob'); hue.appendChild(hueK); hue.setAttribute('aria-label', 'Hue'); box.appendChild(hue);
    var rec = recent();
    var swLabel = el('p', 'cp-label', rec.length ? 'Recent and suggested' : 'Suggested'); box.appendChild(swLabel);
    var row = el('div', 'cp-row'); box.appendChild(row);
    rec.concat(PRESETS.filter(function(p) { return rec.indexOf(p) === -1; })).slice(0, 12).forEach(function(h) {
      var b = el('button', 'cp-sw'); b.type = 'button'; b.style.background = h; b.setAttribute('aria-label', h); b.dataset.hex = h;
      b.addEventListener('click', function() { setHex(h); });
      row.appendChild(b);
    });
    var foot = el('div', 'cp-foot'), hex = el('input', 'cp-hex'); hex.type = 'text'; hex.maxLength = 7; hex.setAttribute('aria-label', 'Hex colour'); hex.spellcheck = false; hex.autocomplete = 'off';
    var cancel = el('button', 'cp-btn cp-cancel', 'Cancel'), apply = el('button', 'cp-btn cp-apply', 'Apply'); cancel.type = apply.type = 'button';
    foot.appendChild(hex); foot.appendChild(cancel); foot.appendChild(apply); box.appendChild(foot);
    scrim.appendChild(box); document.body.appendChild(scrim);

    function paint(fromHex) {
      var rgb = hsvToRgb(hsv[0], hsv[1], hsv[2]); current = rgbToHex(rgb[0], rgb[1], rgb[2]);
      sv.style.backgroundColor = 'hsl(' + hsv[0] + ',100%,50%)';
      svK.style.left = (hsv[1] * 100) + '%'; svK.style.top = ((1 - hsv[2]) * 100) + '%'; svK.style.background = current;
      hueK.style.left = (hsv[0] / 360 * 100) + '%'; hueK.style.background = 'hsl(' + hsv[0] + ',100%,50%)';
      now.style.background = current; now.title = 'After';
      if (!fromHex) { hex.value = current; hex.classList.remove('bad'); }
      Array.prototype.forEach.call(row.children, function(b) { b.classList.toggle('on', b.dataset.hex === current); });
    }
    function setHex(h) { var rgb = hexToRgb(h); if (!rgb) return false; var n = rgbToHsv(rgb[0], rgb[1], rgb[2]); if (n[1] === 0) n[0] = hsv[0]; hsv = n; paint(); return true; }
    function drag(area, fn) {
      var move = function(e) { var r = area.getBoundingClientRect(); fn(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); paint(); };
      area.addEventListener('pointerdown', function(e) { e.preventDefault(); try { area.setPointerCapture(e.pointerId); } catch (x) {} move(e); area.onpointermove = move; });
      var up = function() { area.onpointermove = null; };
      area.addEventListener('pointerup', up); area.addEventListener('pointercancel', up);
    }
    drag(sv, function(x, y) { hsv[1] = x; hsv[2] = 1 - y; });
    drag(hue, function(x) { hsv[0] = Math.min(359.9, x * 360); });
    hex.addEventListener('input', function() { var v = hex.value.trim(); if (v && v[0] !== '#') v = '#' + v; var ok = /^#[0-9a-f]{6}$/i.test(v); hex.classList.toggle('bad', !ok && v.length >= 7); if (ok) { var rgb = hexToRgb(v), n = rgbToHsv(rgb[0], rgb[1], rgb[2]); if (n[1] === 0) n[0] = hsv[0]; hsv = n; paint(true); } });
    function close() { scrim.remove(); document.removeEventListener('keydown', onKey, true); try { input.focus({ preventScroll: true }); } catch (e) {} }
    function done() {
      close(); remember(current);
      if (current === start && input.value.toLowerCase() === start) return;
      input.value = current;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'Enter' && document.activeElement !== cancel) { e.preventDefault(); e.stopPropagation(); done(); } }
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', close);
    apply.addEventListener('click', done);
    scrim.addEventListener('click', function(e) { if (e.target === scrim) close(); });
    paint();
    setTimeout(function() { try { apply.focus({ preventScroll: true }); } catch (e) {} }, 30);
  }
  /* every colour input in the app, now and later */
  document.addEventListener('click', function(e) {
    var t = e.target && e.target.closest ? e.target.closest('input[type="color"]') : null;
    if (!t || t.disabled) return;
    e.preventDefault(); e.stopPropagation();
    open(t);
  }, true);
  window.NotesinoColour = { open: open };
})();
