/** Floating text lines, and selecting, moving, scaling and rotating any board item.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Text Line: plain floating editable text, no card ---------- */
  var activeTextLineWrap = null;
  var activeTextLine = null;

  function deselectAllTextLines() {
    if (activeTextLineWrap) {
      activeTextLineWrap.classList.remove('selected');
      activeTextLineWrap = null;
      activeTextLine = null;
    }
    tlToolbar.classList.remove('open');
  }

  function positionTlToolbar(wrap) {
    var parentRect = tlToolbar.offsetParent.getBoundingClientRect();
    var wrapRect = wrap.getBoundingClientRect();
    var top = wrapRect.top - parentRect.top - 44;
    var left = wrapRect.left - parentRect.left;
    if (top < 4) top = wrapRect.bottom - parentRect.top + 8;
    tlToolbar.style.top = top + 'px';
    tlToolbar.style.left = Math.max(4, left) + 'px';
  }

  function selectTextLine(wrap, el) {
    if (activeTextLineWrap === wrap) return;
    deselectAllTextLines();
    activeTextLineWrap = wrap;
    activeTextLine = el;
    wrap.classList.add('selected');
    tlToolbar.classList.add('open');
    positionTlToolbar(wrap);
  }

  function createTextLine(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);

    var wrap = document.createElement('div');
    wrap.className = 'text-line-wrap';
    if (!data) wrap.classList.add('pop-in');
    wrap.style.left = pos.x + 'px';
    wrap.style.top = pos.y + 'px';
    wrap.style.zIndex = ++topZ;
    if (data && data.w) { wrap.style.width = data.w + 'px'; wrap.classList.add('tl-manual-size'); }
    if (data && data.h) { wrap.style.height = data.h + 'px'; wrap.classList.add('tl-manual-size'); }
    if (data && data.scale) wrap.style.setProperty('--tl-scale', data.scale);

    var el = document.createElement('div');
    el.className = 'text-line';
    el.contentEditable = 'true';
    el.setAttribute('data-placeholder', 'Type\u2026');
    el.innerHTML = (data && data.html) || '';

    var handle = document.createElement('div');
    handle.className = 'text-line-handle';
    handle.title = 'Drag to move';

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'text-line-resize';

    wrap.appendChild(el);
    wrap.appendChild(handle);
    wrap.appendChild(resizeHandle);
    targetLayer.appendChild(wrap);
    giveItemId(wrap, data && data.linkId);

    wrap.__deleteTextLine = function() {
      if (activeTextLineWrap === wrap) deselectAllTextLines();
      wrap.__cleanupListeners();
      wrap.remove();
      saveWorkspace();
    };

    el.addEventListener('pointerdown', function(e) {
      e.stopPropagation();
      selectTextLine(wrap, el);
      wrap.style.zIndex = ++topZ;
    });

    el.addEventListener('input', function() {
      if (activeTextLineWrap === wrap) positionTlToolbar(wrap);
      
      saveWorkspace();
    });

    var tlRo = null;

    makeDraggable(wrap, handle, function() {
      if (activeTextLineWrap === wrap) positionTlToolbar(wrap);
    });

    /* Resizing is a pure font-scale control (via --tl-scale): drag the
       corner away from the text to grow it, back toward it to shrink --
       a plain linear delta from the drag's own start point (like every
       other instance's resize), not a ratio of distance-from-anchor (that
       older formula made the same pixel movement produce wildly different
       scale changes depending on where the drag started, which is what
       made it feel unpredictable). The wrap always auto-fits whatever
       size the (scaled) text ends up being, so there's no separate
       box-dimension to fight with the font size over, and no way for the
       two to drift out of sync. */
    (function() {
      var startX = 0, startY = 0, startScale = 1, resizing = false;
      resizeHandle.style.touchAction = 'none';

      resizeHandle.addEventListener('pointerdown', function(e) {
        resizing = true;
        selectTextLine(wrap, el);
        /* Drop any legacy fixed width/height (from data saved before this
           became a pure scale control) \u2014 from here on this instance
           auto-fits its text like every other text line. */
        wrap.classList.remove('tl-manual-size');
        wrap.style.width = '';
        wrap.style.height = '';
        startX = e.clientX;
        startY = e.clientY;
        startScale = parseFloat(getComputedStyle(wrap).getPropertyValue('--tl-scale')) || 1;
        wrap.style.zIndex = ++topZ;
        resizeHandle.setPointerCapture(e.pointerId);
        e.preventDefault();
        e.stopPropagation();
      });

      resizeHandle.addEventListener('pointermove', function(e) {
        if (!resizing) return;
        var dx = e.clientX - startX;
        var dy = e.clientY - startY;
        if (typeof canvasZoom === 'number' && canvasZoom) { dx /= canvasZoom; dy /= canvasZoom; }
        var newScale = Math.max(0.5, Math.min(6, startScale + (dx + dy) / 2 / 120));
        wrap.style.setProperty('--tl-scale', newScale);
        positionTlToolbar(wrap);
        
        e.preventDefault();
        e.stopPropagation();
      });

      function endResize() {
        if (resizing) {
          resizing = false;
          saveWorkspace();
        }
      }
      resizeHandle.addEventListener('pointerup', endResize);
      resizeHandle.addEventListener('pointercancel', endResize);
    })();

    /* Any pointer down outside this line deselects it */
    function tlOutsideDeselectHandler(e) {
      if (activeTextLineWrap === wrap && !wrap.contains(e.target) && !e.target.closest('.tl-toolbar')) {
        deselectAllTextLines();
      }
    }
    document.addEventListener('pointerdown', tlOutsideDeselectHandler);
    wrap.__cleanupListeners = function() {
      document.removeEventListener('pointerdown', tlOutsideDeselectHandler);
      if (tlRo) tlRo.disconnect();
    };

    wrap.__isTextLine = true;
    return wrap;
  }

  var tlToolbar = document.getElementById('tlToolbar');
  var tlFontSelect = document.getElementById('tlFontSelect');
  var tlSizeSelect = document.getElementById('tlSizeSelect');
  var tlColorWrap = document.getElementById('tlColorWrap');
  var tlColorInput = document.getElementById('tlColorInput');
  var tlBoldBtn = document.getElementById('tlBoldBtn');
  var tlItalicBtn = document.getElementById('tlItalicBtn');
  var tlUnderlineBtn = document.getElementById('tlUnderlineBtn');
  var tlSavedRange = null;

  FONT_OPTIONS.forEach(function(f) {
    var opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.label; opt.className = 'no-i18n';
    tlFontSelect.appendChild(opt);
  });
  FONT_SIZES.forEach(function(s) {
    var opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    tlSizeSelect.appendChild(opt);
  });

  document.addEventListener('selectionchange', function() {
    if (!activeTextLine) return;
    var sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && activeTextLine.contains(sel.anchorNode)) {
      tlSavedRange = sel.getRangeAt(0).cloneRange();
    }
  });

  function tlRestoreSelectionOrSelectAll() {
    if (!activeTextLine) return;
    var sel = window.getSelection();
    if (tlSavedRange && !tlSavedRange.collapsed) {
      sel.removeAllRanges();
      sel.addRange(tlSavedRange);
      return;
    }
    var range = document.createRange();
    range.selectNodeContents(activeTextLine);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function tlApplyFormat(cmd, value) {
    if (!activeTextLine) return;
    activeTextLine.focus();
    tlRestoreSelectionOrSelectAll();
    document.execCommand(cmd, false, value);
    saveWorkspace();
  }

  tlFontSelect.addEventListener('mousedown', function(e) { e.stopPropagation(); });
  tlFontSelect.addEventListener('change', function(e) {
    var found = FONT_OPTIONS.filter(function(f) { return f.id === e.target.value; })[0];
    if (!found) return;
    tlApplyFormat('fontName', found.css.split(',')[0].replace(/['"]/g, ''));
    tlFontSelect.selectedIndex = 0;
  });

  tlSizeSelect.addEventListener('mousedown', function(e) { e.stopPropagation(); });
  tlSizeSelect.addEventListener('change', function(e) {
    var px = e.target.value;
    if (!px || !activeTextLine) return;
    activeTextLine.focus();
    tlRestoreSelectionOrSelectAll();
    document.execCommand('fontSize', false, '7');
    Array.prototype.forEach.call(activeTextLine.querySelectorAll('font[size="7"]'), function(f) {
      f.removeAttribute('size');
      f.style.fontSize = px + 'px';
    });
    saveWorkspace();
    tlSizeSelect.selectedIndex = 0;
  });

  tlColorWrap.addEventListener('mousedown', function(e) { e.stopPropagation(); });
  tlColorInput.addEventListener('input', function(e) {
    tlColorWrap.style.setProperty('--fc', e.target.value);
  });
  tlColorInput.addEventListener('change', function(e) {
    tlApplyFormat('foreColor', e.target.value);
  });

  tlBoldBtn.addEventListener('mousedown', function(e) { e.preventDefault(); e.stopPropagation(); tlApplyFormat('bold'); });
  tlItalicBtn.addEventListener('mousedown', function(e) { e.preventDefault(); e.stopPropagation(); tlApplyFormat('italic'); });
  tlUnderlineBtn.addEventListener('mousedown', function(e) { e.preventDefault(); e.stopPropagation(); tlApplyFormat('underline'); });

  var tlDeleteBtn = document.getElementById('tlDeleteBtn');
  tlDeleteBtn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); });
  tlDeleteBtn.addEventListener('click', function() {
    if (activeTextLineWrap && activeTextLineWrap.__deleteTextLine) {
      activeTextLineWrap.__deleteTextLine();
    }
  });

  tlToolbar.addEventListener('pointerdown', function(e) { e.stopPropagation(); });

  function makeResizable(el, handle, minW, minH, lockSquare) {
    minW = minW || 140;
    minH = minH || 120;
    var startX = 0, startY = 0, startW = 0, startH = 0, resizing = false, inZoomCanvas = false;

    handle.style.touchAction = 'none';

    handle.addEventListener('pointerdown', function(e) {
      resizing = true;
      inZoomCanvas = layer.contains(el);
      startX = e.clientX;
      startY = e.clientY;
      startW = el.offsetWidth / (inZoomCanvas ? canvasZoom : 1);
      startH = el.offsetHeight / (inZoomCanvas ? canvasZoom : 1);
      el.style.zIndex = ++topZ;
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    });

    handle.addEventListener('pointermove', function(e) {
      if (!resizing) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (inZoomCanvas) { dx /= canvasZoom; dy /= canvasZoom; }
      var newW = Math.max(minW, startW + dx);
      var newH = Math.max(minH, startH + dy);
      if (lockSquare) {
        /* single corner handle, but the box always stays a perfect
           square \u2014 driven by whichever dimension moved furthest, so it
           tracks the direction you're actually dragging in. */
        var side = Math.max(newW, newH, Math.max(minW, minH));
        newW = side;
        newH = side;
      }
      el.style.width = newW + 'px';
      el.style.height = newH + 'px';
      
      e.preventDefault();
    });

    function endResize(e) {
      if (resizing) {
        resizing = false;
        saveWorkspace();
      }
    }
    handle.addEventListener('pointerup', endResize);
    handle.addEventListener('pointercancel', endResize);
  }

  /* Elements inside a draggable header that should NOT start a drag when pressed
     (buttons, color pickers, selects, editable text, file inputs, etc.) */
  function isInteractiveTarget(target) {
    return !!target.closest('button, select, input, label, [contenteditable="true"], .swatches, .note-toolbar2');
  }

  function makeDraggable(note, handle, onMove) {
    var offsetX = 0, offsetY = 0, dragging = false, inZoomCanvas = false;
    var groupMembers = null, noteStartLeft = 0, noteStartTop = 0;

    handle.addEventListener('pointerdown', function(e) {
      if (isInteractiveTarget(e.target)) return;
      dragging = true;
      inZoomCanvas = layer.contains(note);
      note.classList.add('dragging');
      note.style.zIndex = ++topZ;
      var rect = note.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      handle.setPointerCapture(e.pointerId);

      groupMembers = null;
      noteStartLeft = parseFloat(note.style.left) || 0;
      noteStartTop = parseFloat(note.style.top) || 0;
      if (inZoomCanvas && multiSelected.length > 1 && multiSelected.indexOf(note) !== -1) {
        groupMembers = multiSelected.filter(function(el) { return el !== note && !el.classList.contains('pinned'); }).map(function(el) {
          return { el: el, startLeft: parseFloat(el.style.left) || 0, startTop: parseFloat(el.style.top) || 0 };
        });
      }
      e.preventDefault();
    });

    handle.addEventListener('pointermove', function(e) {
      if (!dragging) return;
      if (inZoomCanvas) {
        /* note's left/top live in the zoomed canvas's own coordinate
           space, so screen-pixel movement has to be divided by the
           current zoom level to land in the right place \u2014 and since
           this canvas is infinite, there's no edge to clamp to. */
        var p = screenToCanvas(e.clientX - offsetX, e.clientY - offsetY);
        note.style.left = p.x + 'px';
        note.style.top = p.y + 'px';
        if (groupMembers) {
          var dx = p.x - noteStartLeft, dy = p.y - noteStartTop;
          groupMembers.forEach(function(m) {
            m.el.style.left = (m.startLeft + dx) + 'px';
            m.el.style.top = (m.startTop + dy) + 'px';
            
          });
        }
      } else {
        var x = e.clientX - offsetX;
        var y = e.clientY - offsetY;
        x = Math.max(-40, Math.min(window.innerWidth - 60, x));
        y = Math.max(-20, Math.min(window.innerHeight - 40, y));
        note.style.left = x + 'px';
        note.style.top = y + 'px';
      }
      
      if (onMove) onMove();
      e.preventDefault();
    });

    function endDrag() {
      if (dragging) {
        dragging = false;
        groupMembers = null;
        note.classList.remove('dragging');
        saveWorkspace();
      }
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  /* ---------- Board items: select, move, scale, rotate ----------
     One system for every item on the board, with no per-item handles:
     - tap/click an item to select it (a frame appears); tap it again to type
       or draw in it; tap the empty board to let go;
     - drag a selected (or any) item to move it; several selected move together;
     - phone/tablet: two fingers on an item scale it and twist to rotate;
     - mouse: drag a frame corner to scale, the round knob above to rotate
       (hold Shift for 15° steps; it also snaps to straight angles).
     Rotation is stored per item as `rot` (degrees). */
  var BT_ITEMS = '.note, .free-image, .free-video, .text-line-wrap, .folder-card';
  var bt = { sel: null, editing: false, ptrs: {}, g: null, knob: null, wasSel: false };
  var btFrame = document.createElement('div');
  btFrame.className = 'bt-frame';
  btFrame.setAttribute('aria-hidden', 'true');
  btFrame.innerHTML = '<span class="bt-k" data-k="nw"></span><span class="bt-k" data-k="ne"></span><span class="bt-k" data-k="sw"></span><span class="bt-k" data-k="se"></span><span class="bt-stem"></span><span class="bt-rot" title="Rotate"></span>';
  layer.appendChild(btFrame);

  function btItemOf(t) {
    var el = t && t.closest ? t.closest(BT_ITEMS) : null;
    return el && el.parentNode === layer ? el : null;
  }
  function btInteractive(t) {
    return !!(t.closest && t.closest('button, select, input, label, a, textarea, .note-ctx-toolbar, .note-toolbar2, .swatches, .fi-close, .fv-close, .tl-toolbar, .sc-toolbar, .table-row-btn, .table-col-btn'));
  }
  function btRot(el) { return parseFloat(el.style.rotate) || 0; }
  function btSetRot(el, deg) {
    deg = ((deg % 360) + 360) % 360;
    if (deg > 180) deg -= 360;
    el.style.rotate = Math.abs(deg) < 0.01 ? '' : deg.toFixed(1) + 'deg';
    /* the formatting toolbar stays upright above a turned note */
    if (Math.abs(deg) < 0.01) { el.style.removeProperty('--item-rot'); el.style.removeProperty('--half-h'); }
    else { el.style.setProperty('--item-rot', deg.toFixed(1) + 'deg'); el.style.setProperty('--half-h', (el.offsetHeight / 2) + 'px'); }
  }
  function btPlaceFrame() {
    var el = bt.sel;
    if (!el || !el.isConnected) { btFrame.classList.remove('on'); return; }
    btFrame.style.left = el.offsetLeft + 'px';
    btFrame.style.top = el.offsetTop + 'px';
    btFrame.style.width = el.offsetWidth + 'px';
    btFrame.style.height = el.offsetHeight + 'px';
    btFrame.style.rotate = el.style.rotate || '';
    if (el.style.rotate) el.style.setProperty('--half-h', (el.offsetHeight / 2) + 'px');
    btFrame.classList.add('on');
    btFrame.classList.toggle('editing', bt.editing);
    btFrame.classList.toggle('pinned', el.classList.contains('pinned'));
  }
  var btRO = window.ResizeObserver ? new ResizeObserver(function() { btPlaceFrame(); }) : null;

  function btSelect(el) {
    if (bt.sel === el) return;
    if (bt.sel) {
      bt.sel.classList.remove('bt-selected', 'bt-editing');
      var a = document.activeElement;
      if (bt.editing && a && bt.sel.contains(a)) a.blur();
      if (btRO) btRO.unobserve(bt.sel);
    }
    bt.sel = el; bt.editing = false;
    if (el) {
      el.classList.add('bt-selected');
      el.style.zIndex = ++topZ;
      if (el.classList.contains('note')) setActiveNote(el);
      if (btRO) btRO.observe(el);
    }
    btPlaceFrame();
  }

  function btEdit(el, x, y) {
    bt.editing = true;
    el.classList.add('bt-editing');
    btPlaceFrame();
    var hit = document.elementFromPoint(x, y);
    var ed = (hit && hit.closest && hit.closest('[contenteditable="true"]')) || el.querySelector('[contenteditable="true"]');
    if (!ed || !el.contains(ed)) return;
    ed.focus();
    var range = null;
    if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(x, y);
    else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(x, y); if (cp) { range = document.createRange(); range.setStart(cp.offsetNode, cp.offset); } }
    if (range && ed.contains(range.startContainer)) { var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
  }

  function btCenter(el) { return { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 }; }
  function btSize(el) {
    if (el.__isTextLine) return { tl: parseFloat(getComputedStyle(el).getPropertyValue('--tl-scale')) || 1, w: el.offsetWidth, h: el.offsetHeight };
    return { w: el.offsetWidth, h: el.offsetHeight };
  }
  /* Scale around the item's centre by factor f relative to a starting size. */
  function btApplyScale(el, start, f, center) {
    if (el.__isTextLine && !el.classList.contains('tl-manual-size')) {
      var s = Math.max(0.4, Math.min(6, start.tl * f));
      el.style.setProperty('--tl-scale', s.toFixed(3));
      var w1 = el.offsetWidth, h1 = el.offsetHeight;
      el.style.left = (center.x - w1 / 2) + 'px'; el.style.top = (center.y - h1 / 2) + 'px';
      return;
    }
    var minW = el.classList.contains('free-image') || el.classList.contains('free-video') ? 48 : 110;
    var k = Math.max(minW / start.w, Math.min(8, f));
    var w = start.w * k, h = start.h * k;
    el.style.width = w + 'px'; el.style.height = h + 'px';
    el.style.left = (center.x - w / 2) + 'px'; el.style.top = (center.y - h / 2) + 'px';
  }
  function btSnap(deg, fine) {
    if (fine) return Math.round(deg / 15) * 15;
    var r = Math.round(deg / 90) * 90;
    return Math.abs(deg - r) < 4 ? r : deg;
  }
  function btGroup(el) {
    if (multiSelected.length > 1 && multiSelected.indexOf(el) !== -1) {
      return multiSelected.filter(function(m) { return m !== el && !m.classList.contains('pinned'); }).map(function(m) { return { el: m, l: parseFloat(m.style.left) || 0, t: parseFloat(m.style.top) || 0 }; });
    }
    return [];
  }

  function btDown(e) {
    if (e.button > 0) return;
    var knob = e.target.closest && e.target.closest('.bt-k, .bt-rot');
    if (knob && bt.sel) {
      var el = bt.sel, c = btCenter(el), p = screenToCanvas(e.clientX, e.clientY);
      bt.knob = { kind: knob.classList.contains('bt-rot') ? 'rot' : 'scale', id: e.pointerId, el: el, c: c, d0: Math.max(1, Math.hypot(p.x - c.x, p.y - c.y)), a0: Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI, r0: btRot(el), size: btSize(el) };
      e.stopPropagation(); e.preventDefault();
      try { knob.setPointerCapture(e.pointerId); } catch (err) {}
      return;
    }
    /* a second finger anywhere turns a one-finger item gesture into a pinch */
    if (bt.g && bt.g.el && Object.keys(bt.ptrs).length === 1 && !bt.ptrs[e.pointerId] && e.pointerType === 'touch') {
      bt.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      btStartPinch();
      e.stopPropagation(); e.preventDefault();
      return;
    }
    var item = btItemOf(e.target);
    if (!item) { if (bt.sel && !(e.target.closest && e.target.closest('.bt-frame'))) btSelect(null); return; }
    if (bt.editing && item === bt.sel) return;          // typing / drawing inside: leave it alone
    if (btInteractive(e.target)) { if (item !== bt.sel) btSelect(item); return; }
    e.stopPropagation(); e.preventDefault();
    bt.wasSel = item === bt.sel;
    btSelect(item);
    bt.ptrs = {}; bt.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    bt.g = { el: item, mode: 'press', x0: e.clientX, y0: e.clientY, l0: parseFloat(item.style.left) || 0, t0: parseFloat(item.style.top) || 0, group: btGroup(item), pinned: item.classList.contains('pinned') };
    canvasBeginGesture();
  }

  /* Magnetic snap: while an item is dragged, its edges and centre pull to
     the edges and centres of other items (and to a 16 px gap beside them)
     when they come within a few pixels; guide lines show what it lines up
     with. Hold Alt to drag freely. */
  var btGuideV = document.createElement('div'), btGuideH = document.createElement('div');
  btGuideV.className = 'bt-guide v'; btGuideH.className = 'bt-guide h';
  layer.appendChild(btGuideV); layer.appendChild(btGuideH);
  var BT_GAP = 16;
  function btSnapTargets(el, group) {
    var skip = [el].concat(group.map(function(g) { return g.el; }));
    return Array.prototype.filter.call(layer.querySelectorAll(BT_ITEMS), function(o) {
      return o.parentNode === layer && skip.indexOf(o) === -1 && !o.style.rotate && o.offsetWidth > 0;
    }).map(function(o) { return { l: o.offsetLeft, t: o.offsetTop, w: o.offsetWidth, h: o.offsetHeight }; });
  }
  function btMagnet(l, t, w, h, others) {
    var T = 8 / canvasZoom, bx = null, by = null;
    others.forEach(function(o) {
      var near = Math.max(o.t - (t + h), t - (o.t + o.h), o.l - (l + w), l - (o.l + o.w));
      if (near > 900) return;
      [[l, [o.l, o.l + o.w, o.l + o.w + BT_GAP]], [l + w / 2, [o.l + o.w / 2]], [l + w, [o.l, o.l + o.w, o.l - BT_GAP]]].forEach(function(pair) {
        pair[1].forEach(function(x) { var d = x - pair[0]; if (Math.abs(d) < T && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d: d, at: x === o.l + o.w + BT_GAP ? o.l + o.w : x === o.l - BT_GAP ? o.l : x, o: o }; });
      });
      [[t, [o.t, o.t + o.h, o.t + o.h + BT_GAP]], [t + h / 2, [o.t + o.h / 2]], [t + h, [o.t, o.t + o.h, o.t - BT_GAP]]].forEach(function(pair) {
        pair[1].forEach(function(y) { var d = y - pair[0]; if (Math.abs(d) < T && (!by || Math.abs(d) < Math.abs(by.d))) by = { d: d, at: y === o.t + o.h + BT_GAP ? o.t + o.h : y === o.t - BT_GAP ? o.t : y, o: o }; });
      });
    });
    if (!bx && !by) return null;
    return { dx: bx ? bx.d : 0, dy: by ? by.d : 0, x: bx, y: by, l: l + (bx ? bx.d : 0), t: t + (by ? by.d : 0), w: w, h: h };
  }
  function btGuides(sn, g) {
    var onX = !!(sn && sn.x), onY = !!(sn && sn.y);
    if (onX) {
      var o = sn.x.o, top = Math.min(sn.t, o.t), bot = Math.max(sn.t + sn.h, o.t + o.h);
      btGuideV.style.left = sn.x.at + 'px'; btGuideV.style.top = top + 'px'; btGuideV.style.height = (bot - top) + 'px';
    }
    if (onY) {
      var p = sn.y.o, lf = Math.min(sn.l, p.l), rt = Math.max(sn.l + sn.w, p.l + p.w);
      btGuideH.style.top = sn.y.at + 'px'; btGuideH.style.left = lf + 'px'; btGuideH.style.width = (rt - lf) + 'px';
    }
    var key = (onX ? 'x' + Math.round(sn.x.at) : '') + (onY ? 'y' + Math.round(sn.y.at) : '');
    if (g && key && key !== g.snapKey && navigator.vibrate) { try { navigator.vibrate(6); } catch (e) {} }
    if (g) g.snapKey = key;
    btGuideV.classList.toggle('on', onX); btGuideH.classList.toggle('on', onY);
  }

  function btStartPinch() {
    var ids = Object.keys(bt.ptrs); if (ids.length < 2 || !bt.g) return;
    var a = bt.ptrs[ids[0]], b = bt.ptrs[ids[1]], el = bt.g.el;
    bt.g.mode = bt.g.pinned ? 'none' : 'pinch';
    bt.g.d0 = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    bt.g.a0 = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    bt.g.r0 = btRot(el); bt.g.size = btSize(el); bt.g.c0 = btCenter(el);
    bt.g.m0 = screenToCanvas((a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  function btMove(e) {
    if (bt.knob && e.pointerId === bt.knob.id) {
      var k = bt.knob, p = screenToCanvas(e.clientX, e.clientY);
      if (k.kind === 'scale') btApplyScale(k.el, k.size, Math.hypot(p.x - k.c.x, p.y - k.c.y) / k.d0, k.c);
      else btSetRot(k.el, btSnap(k.r0 + Math.atan2(p.y - k.c.y, p.x - k.c.x) * 180 / Math.PI - k.a0, e.shiftKey));
      k.changed = true; btPlaceFrame(); e.preventDefault();
      return;
    }
    if (!bt.g || !bt.ptrs[e.pointerId]) return;
    bt.ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var g = bt.g, el = g.el;
    if (g.mode === 'pinch') {
      var ids = Object.keys(bt.ptrs); if (ids.length < 2) return;
      var a = bt.ptrs[ids[0]], b = bt.ptrs[ids[1]];
      var f = Math.hypot(b.x - a.x, b.y - a.y) / g.d0;
      var m = screenToCanvas((a.x + b.x) / 2, (a.y + b.y) / 2);
      var c = { x: g.c0.x + (m.x - g.m0.x), y: g.c0.y + (m.y - g.m0.y) };
      btApplyScale(el, g.size, f, c);
      btSetRot(el, btSnap(g.r0 + Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI - g.a0, false));
      g.changed = true;
    } else if (g.mode === 'press' || g.mode === 'move') {
      var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (g.mode === 'press' && Math.hypot(dx, dy) < 6) return;
      if (g.pinned) return;
      g.mode = 'move'; g.changed = true;
      el.classList.add('dragging');
      var nl = g.l0 + dx / canvasZoom, nt = g.t0 + dy / canvasZoom;
      if (!g.snap) { g.snap = btSnapTargets(el, g.group); g.w = el.offsetWidth; g.h = el.offsetHeight; }
      var sn = e.altKey || btRot(el) ? null : btMagnet(nl, nt, g.w, g.h, g.snap);
      if (sn) { nl += sn.dx; nt += sn.dy; }
      btGuides(sn, g);
      el.style.left = nl + 'px';
      el.style.top = nt + 'px';
      var ox = nl - g.l0, oy = nt - g.t0;
      g.group.forEach(function(it) { it.el.style.left = (it.l + ox) + 'px'; it.el.style.top = (it.t + oy) + 'px'; });
    } else return;
    btPlaceFrame();
    e.preventDefault();
  }

  function btUp(e) {
    if (bt.knob && e.pointerId === bt.knob.id) {
      if (bt.knob.changed) saveWorkspace();
      bt.knob = null; return;
    }
    if (!bt.g || !bt.ptrs[e.pointerId]) return;
    delete bt.ptrs[e.pointerId];
    var g = bt.g, left = Object.keys(bt.ptrs);
    if (g.mode === 'pinch' && left.length === 1) {
      /* one finger stays down: carry on as a move from where it is now */
      var p = bt.ptrs[left[0]];
      g.mode = 'move'; g.x0 = p.x; g.y0 = p.y; g.l0 = parseFloat(g.el.style.left) || 0; g.t0 = parseFloat(g.el.style.top) || 0; g.group = [];
      return;
    }
    if (left.length) return;
    g.el.classList.remove('dragging');
    btGuides(null, g);
    if (g.changed) saveWorkspace();
    else if (g.mode === 'press' && bt.wasSel && e.type === 'pointerup') { if (g.el.classList.contains('folder-card')) openFolderView(g.el.dataset.linkId); else btEdit(g.el, e.clientX, e.clientY); }
    bt.g = null;
    canvasEndGestureSoon();
  }

  layer.addEventListener('pointerdown', btDown, true);
  canvasViewport.addEventListener('pointerdown', function(e) { if (!btItemOf(e.target) && bt.sel && !(e.target.closest && e.target.closest('.bt-frame'))) btSelect(null); }, true);
  window.addEventListener('pointermove', btMove, { capture: true, passive: false });
  window.addEventListener('pointerup', btUp, true);
  window.addEventListener('pointercancel', btUp, true);
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && bt.sel) {
      if (bt.editing) { bt.editing = false; bt.sel.classList.remove('bt-editing'); if (document.activeElement && bt.sel.contains(document.activeElement)) document.activeElement.blur(); btPlaceFrame(); }
      else btSelect(null);
    }
  });

  /* Rotation is saved with every item and restored when items are created
     (page load, board switch, undo, live sharing). */
  function btWithRot(list) {
    (list || []).forEach(function(it) {
      if (!it || !it.linkId) return;
      var el = layer.querySelector('[data-link-id="' + it.linkId + '"]');
      var r = el ? btRot(el) : 0;
      if (r) it.rot = r; else delete it.rot;
    });
    return list;
  }
  ['collectNotesFrom', 'collectStickyCanvasesFrom', 'collectTablesFrom', 'collectChecklistsFrom', 'collectTextLinesFrom'].forEach(function(name) {
    var orig = { collectNotesFrom: collectNotesFrom, collectStickyCanvasesFrom: collectStickyCanvasesFrom, collectTablesFrom: collectTablesFrom, collectChecklistsFrom: collectChecklistsFrom, collectTextLinesFrom: collectTextLinesFrom }[name];
    var wrapped = function(target) { return btWithRot(orig(target)); };
    if (name === 'collectNotesFrom') collectNotesFrom = wrapped;
    else if (name === 'collectStickyCanvasesFrom') collectStickyCanvasesFrom = wrapped;
    else if (name === 'collectTablesFrom') collectTablesFrom = wrapped;
    else if (name === 'collectChecklistsFrom') collectChecklistsFrom = wrapped;
    else collectTextLinesFrom = wrapped;
  });
  var btCollectState = collectState;
  collectState = function() { var st = btCollectState(); btWithRot(st.images); btWithRot(st.videos); return st; };
  function btRestore(create) {
    return function(data) {
      var el = create.apply(this, arguments);
      if (data && data.rot) {
        var target = (el && el.nodeType === 1) ? el : (data.linkId ? layer.querySelector('[data-link-id="' + data.linkId + '"]') : null);
        if (target) { btSetRot(target, data.rot); }
      }
      return el;
    };
  }
  createNote = btRestore(createNote);
  createStickyCanvas = btRestore(createStickyCanvas);
  createTable = btRestore(createTable);
  createChecklistNote = btRestore(createChecklistNote);
  createTextLine = btRestore(createTextLine);
  createFreeImage = btRestore(createFreeImage);
  createFreeVideo = btRestore(createFreeVideo);

