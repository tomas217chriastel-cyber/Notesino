/** The Notes board: note cards, the infinite pan/zoom canvas and multi-select (marquee, group move, connection lines).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Notes ---------- */
  var colors = ['#ffd6a5', '#a0e7e5', '#ffadad', '#caffbf', '#bdb2ff', '#fdffb6'];
  var COLOR_NAMES = {
    '#ffd6a5': 'Peach', '#a0e7e5': 'Teal', '#ffadad': 'Red',
    '#caffbf': 'Green', '#bdb2ff': 'Purple', '#fdffb6': 'Yellow',
    '#ff6b6b': 'Coral',
    '#ff8a8a': 'Salmon', '#8ad0ff': 'Sky blue', '#8affb0': 'Mint',
    '#ffd28a': 'Amber', '#c68aff': 'Violet', '#ff8ae0': 'Pink'
  };
  function colorLabel(hex) { return COLOR_NAMES[hex] || hex; }
  var layer = document.getElementById('notesLayer');
  var canvasViewport = document.getElementById('canvasViewport');
  var noteCount = 0;
  var topZ = 10;
  var openSwatchPanel = null;

  /* The one note whose floating contextual toolbar is currently shown.
     Activated on pointerdown anywhere inside a note (capture phase, so it
     always wins even though controls like <select> stop propagation on
     their own pointerdown), cleared on any pointerdown outside every note. */
  var activeNote = null;
  function setActiveNote(n) {
    if (activeNote === n) return;
    if (activeNote) activeNote.classList.remove('note-active');
    activeNote = n;
    if (activeNote) activeNote.classList.add('note-active');
  }

  /* ---------- Infinite pan/zoom canvas ---------- */
  var canvasPanX = 0, canvasPanY = 0, canvasZoom = 1;
  var CANVAS_ZOOM_MIN = 0.15, CANVAS_ZOOM_MAX = 4;
  var canvasPersistTimer = null;

  function applyCanvasTransform() {
    layer.style.transform = 'translate3d(' + canvasPanX + 'px, ' + canvasPanY + 'px, 0) scale3d(' + canvasZoom + ', ' + canvasZoom + ', 1)';
  }

  var canvasSettleTimer = null;
  function canvasBeginGesture() {
    clearTimeout(canvasSettleTimer);
    layer.style.willChange = 'transform';
  }
  function canvasEndGestureSoon() {
    /* Drop the GPU-layer hint shortly after a gesture ends so the browser
       re-rasterizes the content crisply at the final zoom level, instead
       of continuing to stretch a lower-resolution cached texture. */
    clearTimeout(canvasSettleTimer);
    canvasSettleTimer = setTimeout(function() {
      layer.style.willChange = 'auto';
    }, 120);
  }

  function canvasSaveViewDebounced() {
    clearTimeout(canvasPersistTimer);
    canvasPersistTimer = setTimeout(function() {
      try {
        localStorage.setItem(CANVAS_VIEW_KEY, JSON.stringify({ x: canvasPanX, y: canvasPanY, z: canvasZoom }));
      } catch (err) {}
    }, 300);
  }

  /* Zoom-to-fit / recenter: an infinite canvas has no edge to bump into
     when you've panned or zoomed somewhere odd, so this is the way back
     — frame every instance at once (or just re-center at 1x if the
     canvas is empty), animated rather than snapped so it reads as
     "returning" instead of a jump-cut. */
  function zoomToFitCanvas() {
    var els = layer.querySelectorAll('.note, .free-image, .free-video, .text-line-wrap, .folder-card');
    var vpW = canvasViewport.clientWidth;
    var vpH = canvasViewport.clientHeight;

    if (!els.length) {
      canvasZoom = 1;
      canvasPanX = 0;
      canvasPanY = 0;
    } else {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      Array.prototype.forEach.call(els, function(el) {
        var x = el.offsetLeft, y = el.offsetTop;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + el.offsetWidth);
        maxY = Math.max(maxY, y + el.offsetHeight);
      });

      var PADDING = 80;
      var boxW = Math.max(1, (maxX - minX) + PADDING * 2);
      var boxH = Math.max(1, (maxY - minY) + PADDING * 2);
      var newZoom = Math.min(vpW / boxW, vpH / boxH);
      /* "Fit" should only ever zoom out to reveal more, or settle back to
         1x when everything already fits comfortably — never zoom IN past
         actual size just because a single small note is the only thing
         on the board. */
      newZoom = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, Math.min(newZoom, 1)));

      var centerX = (minX + maxX) / 2;
      var centerY = (minY + maxY) / 2;
      canvasZoom = newZoom;
      canvasPanX = vpW / 2 - centerX * newZoom;
      canvasPanY = vpH / 2 - centerY * newZoom;
    }

    layer.style.transition = 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)';
    applyCanvasTransform();
    canvasSaveViewDebounced();
    setTimeout(function() { layer.style.transition = ''; }, 380);
  }

  /* Something is "selected" (blocking canvas pan/zoom) if the gesture
     starts on an actual item, or a text line / table is currently
     showing its own selection UI. This is checked fresh at gesture time
     rather than tracked as one global flag, since selection state lives
     in a few different places (notes, tables, text lines). */
  function isCanvasInteractionBlocked(target) {
    if (target && target.closest && target.closest('.note, .text-line-wrap, .free-image, .free-video, .folder-card, .voice-memo, .file-attachment, .tl-toolbar, .swatches, .table-row-btn, .table-col-btn, .table-card-wrap, .sc-canvas-wrap, .sc-toolbar')) return true;
    if (typeof activeTextLineWrap !== 'undefined' && activeTextLineWrap) return true;
    if (document.querySelector('.table-card.selected')) return true;
    return false;
  }

  canvasViewport.addEventListener('wheel', function(e) {
    if (isCanvasInteractionBlocked(e.target)) return;
    e.preventDefault();
    canvasBeginGesture();
    var rect = canvasViewport.getBoundingClientRect();
    var cx = e.clientX - rect.left;
    var cy = e.clientY - rect.top;
    /* zoom toward the cursor: keep the point under the cursor fixed */
    var prevZoom = canvasZoom;
    var delta = -e.deltaY * 0.0016;
    var newZoom = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, canvasZoom * (1 + delta)));
    if (newZoom === prevZoom) return;
    var worldX = (cx - canvasPanX) / prevZoom;
    var worldY = (cy - canvasPanY) / prevZoom;
    canvasZoom = newZoom;
    canvasPanX = cx - worldX * canvasZoom;
    canvasPanY = cy - worldY * canvasZoom;
    applyCanvasTransform();
    canvasSaveViewDebounced();
    canvasEndGestureSoon();
  }, { passive: false });

  /* ---------- Multi-select ----------
     Shift+drag on empty canvas draws a marquee; anything it touches
     becomes multi-selected (a highlighted outline) and can then be
     moved together (drag any one of them), colored together, or
     deleted together via the floating bar this raises. */
  var multiSelected = [];

  function clearMultiSelection() {
    multiSelected.forEach(function(el) { el.classList.remove('multi-selected'); });
    multiSelected = [];
    document.getElementById('multiSelectBar').classList.remove('open');
  }

  function setMultiSelection(els) {
    multiSelected.forEach(function(el) { el.classList.remove('multi-selected'); });
    multiSelected = els;
    multiSelected.forEach(function(el) { el.classList.add('multi-selected'); });
    var bar = document.getElementById('multiSelectBar');
    if (multiSelected.length > 1) {
      document.getElementById('multiSelectCount').textContent = multiSelected.length + ' selected';
      bar.classList.add('open');
    } else {
      bar.classList.remove('open');
    }
  }

  function deleteInstanceQuietly(el) {
    if (el.classList.contains('folder-card')) {
      if (!folderCanDelete()) { showToast('Only the board owner can delete folders'); return; }
      phQueueDelete((el.__folder.photos || []).map(function(p) { return p.id; }));
    }
    if (el.__isTextLine && typeof activeTextLineWrap !== 'undefined' && activeTextLineWrap === el) {
      deselectAllTextLines();
    }
    if (el.__cleanupListeners) el.__cleanupListeners();
    el.remove();
  }

  function deleteMultiSelection() {
    if (!multiSelected.length) return;
    /* Pinned instances sit out bulk delete -- the whole point of pinning
       something is to trust it survives exactly this kind of sweep. */
    var toDelete = multiSelected.filter(function(el) { return !el.classList.contains('pinned'); });
    clearMultiSelection();
    toDelete.forEach(deleteInstanceQuietly);
    if (toDelete.length) saveWorkspace();
  }

  function applyColorToMultiSelection(color) {
    multiSelected.forEach(function(el) {
      var dot = el.querySelector('.note-dot');
      if (dot) setNoteColor(el, dot, color);
    });
    saveWorkspace();
  }

  var multiSelectColorsEl = document.getElementById('multiSelectColors');
  colors.forEach(function(c) {
    var sw = document.createElement('button');
    sw.style.background = c;
    sw.title = 'Color selected';
    sw.addEventListener('click', function() { applyColorToMultiSelection(c); });
    multiSelectColorsEl.appendChild(sw);
  });
  document.getElementById('multiSelectDeleteBtn').addEventListener('click', deleteMultiSelection);
  document.getElementById('multiSelectCloseBtn').addEventListener('click', clearMultiSelection);

  var marqueeActive = false;
  var marqueeStartX = 0, marqueeStartY = 0;
  var marqueeEl = null;
  var marqueePointerId = null;

  function beginMarquee(clientX, clientY) {
    marqueeActive = true;
    marqueeStartX = clientX;
    marqueeStartY = clientY;
    marqueeEl = document.createElement('div');
    marqueeEl.className = 'marquee-select';
    document.body.appendChild(marqueeEl);
    updateMarqueeRect(clientX, clientY);
  }

  function updateMarqueeRect(curX, curY) {
    var x = Math.min(marqueeStartX, curX);
    var y = Math.min(marqueeStartY, curY);
    marqueeEl.style.left = x + 'px';
    marqueeEl.style.top = y + 'px';
    marqueeEl.style.width = Math.abs(curX - marqueeStartX) + 'px';
    marqueeEl.style.height = Math.abs(curY - marqueeStartY) + 'px';
  }

  function endMarquee() {
    if (!marqueeEl) { marqueeActive = false; return; }
    var rectSel = marqueeEl.getBoundingClientRect();
    var wasDrag = rectSel.width > 4 || rectSel.height > 4;
    marqueeEl.remove();
    marqueeEl = null;
    marqueeActive = false;
    if (!wasDrag) return;

    var hits = [];
    layer.querySelectorAll('.note, .free-image, .free-video, .text-line-wrap, .folder-card').forEach(function(el) {
      var r = el.getBoundingClientRect();
      var intersects = !(r.right < rectSel.left || r.left > rectSel.right || r.bottom < rectSel.top || r.top > rectSel.bottom);
      if (intersects) hits.push(el);
    });
    setMultiSelection(hits);
  }

  /* Single-finger/mouse pan, plus two-finger pinch-to-zoom for touch —
     tracked as a small map of active pointers rather than the Touch Events
     API, so it shares coordinate handling with the mouse-wheel zoom above.
     touch-action:none on .canvas-viewport keeps the browser's own
     pinch-zoom/scroll out of the way so this can own the gesture. */
  (function() {
    var panning = false, startX = 0, startY = 0, startPanX = 0, startPanY = 0;
    var activePointers = {};
    var pinching = false;
    /* pinchWorldX/Y is the canvas-space point that sat under the fingers'
       midpoint the moment the pinch began; every move re-solves pan so
       that same world point stays glued under wherever the midpoint has
       moved to since, giving combined pan+zoom in one natural gesture
       instead of zoom anchored to a point that goes stale as fingers drift. */
    var pinchStartDist = 1, pinchStartZoom = 1, pinchWorldX = 0, pinchWorldY = 0;
    var panMoveDist = 0;

    function activeIds() { return Object.keys(activePointers); }

    function pinchGeometry() {
      var ids = activeIds();
      var a = activePointers[ids[0]], b = activePointers[ids[1]];
      var dx = b.x - a.x, dy = b.y - a.y;
      return { dist: Math.sqrt(dx * dx + dy * dy) || 1, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
    }

    function beginPinch() {
      panning = false;
      canvasViewport.classList.remove('panning');
      pinching = true;
      var rect = canvasViewport.getBoundingClientRect();
      var g = pinchGeometry();
      pinchStartDist = g.dist;
      pinchStartZoom = canvasZoom;
      pinchWorldX = (g.midX - rect.left - canvasPanX) / canvasZoom;
      pinchWorldY = (g.midY - rect.top - canvasPanY) / canvasZoom;
    }

    function beginPanFrom(x, y) {
      panning = true;
      canvasViewport.classList.add('panning');
      startX = x;
      startY = y;
      startPanX = canvasPanX;
      startPanY = canvasPanY;
      panMoveDist = 0;
    }

    canvasViewport.addEventListener('pointerdown', function(e) {
      if (isCanvasInteractionBlocked(e.target)) return;
      if (e.shiftKey && e.pointerType !== 'touch' && activeIds().length === 0) {
        clearMultiSelection();
        canvasViewport.setPointerCapture(e.pointerId);
        marqueePointerId = e.pointerId;
        beginMarquee(e.clientX, e.clientY);
        return;
      }
      activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      canvasViewport.setPointerCapture(e.pointerId);
      canvasBeginGesture();

      if (activeIds().length === 2) {
        beginPinch();
      } else if (activeIds().length === 1) {
        beginPanFrom(e.clientX, e.clientY);
      }
    });

    canvasViewport.addEventListener('pointermove', function(e) {
      if (marqueeActive) {
        if (e.pointerId !== marqueePointerId) return;
        updateMarqueeRect(e.clientX, e.clientY);
        return;
      }
      if (!activePointers[e.pointerId]) return;
      activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };

      if (pinching) {
        if (activeIds().length < 2) return;
        var g = pinchGeometry();
        var rect = canvasViewport.getBoundingClientRect();
        var newZoom = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, pinchStartZoom * (g.dist / pinchStartDist)));
        canvasZoom = newZoom;
        canvasPanX = (g.midX - rect.left) - pinchWorldX * canvasZoom;
        canvasPanY = (g.midY - rect.top) - pinchWorldY * canvasZoom;
        applyCanvasTransform();
        return;
      }

      if (!panning) return;
      panMoveDist = Math.max(panMoveDist, Math.hypot(e.clientX - startX, e.clientY - startY));
      canvasPanX = startPanX + (e.clientX - startX);
      canvasPanY = startPanY + (e.clientY - startY);
      applyCanvasTransform();
    });

    function endPan() {
      if (panning) {
        panning = false;
        canvasViewport.classList.remove('panning');
        canvasSaveViewDebounced();
        canvasEndGestureSoon();
        if (panMoveDist < 4 && multiSelected.length) {
          clearMultiSelection();
        }
      }
    }

    function releasePointer(e) {
      if (marqueeActive && e.pointerId === marqueePointerId) {
        marqueePointerId = null;
        endMarquee();
        return;
      }
      delete activePointers[e.pointerId];
      var remaining = activeIds();

      if (pinching) {
        canvasSaveViewDebounced();
        if (remaining.length >= 2) return;
        pinching = false;
        if (remaining.length === 1) {
          var last = activePointers[remaining[0]];
          beginPanFrom(last.x, last.y);
        } else {
          canvasEndGestureSoon();
        }
        return;
      }

      endPan();
    }
    canvasViewport.addEventListener('pointerup', releasePointer);
    canvasViewport.addEventListener('pointercancel', releasePointer);
  })();

  var CANVAS_VIEW_KEY = 'claude_workspace_canvasview_v1';
  (function restoreCanvasView() {
    try {
      var saved = JSON.parse(localStorage.getItem(CANVAS_VIEW_KEY) || 'null');
      if (saved) {
        canvasPanX = saved.x || 0;
        canvasPanY = saved.y || 0;
        canvasZoom = saved.z || 1;
      }
    } catch (err) {}
    applyCanvasTransform();
  })();

  /* Converts a viewport (screen) coordinate into the notes-layer's own
     coordinate space, accounting for the current pan/zoom \u2014 used so new
     items are placed where they're actually visible right now. */
  function screenToCanvas(clientX, clientY) {
    var rect = canvasViewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - canvasPanX) / canvasZoom,
      y: (clientY - rect.top - canvasPanY) / canvasZoom
    };
  }

  var FONT_OPTIONS = [
    { id: 'system', label: 'SF Pro', css: '-apple-system, "SF Pro Text", "SF Pro Display", BlinkMacSystemFont, sans-serif' },
    { id: 'poppins', label: 'Poppins', css: '"Poppins", -apple-system, sans-serif' },
    { id: 'opensans', label: 'Open Sans', css: '"Open Sans", -apple-system, sans-serif' },
    { id: 'mono', label: 'Mono', css: '"SF Mono", "Courier New", monospace' }
  ];
  /* Desktop gets a wide range of sizes; mobile gets a narrower,
     screen-appropriate range so text never ends up unreadably large or
     small on a small screen. Shared by both sticky notes and the
     Subject Notes notebook. */
  var FONT_SIZES_DESKTOP = [11, 12, 13, 14.5, 16, 18, 21, 24, 28, 32, 40, 48];
  var FONT_SIZES_MOBILE = [13, 15, 17, 19, 22, 26];
  var FONT_SIZES = (isTouchDevice || window.matchMedia('(max-width: 720px)').matches)
    ? FONT_SIZES_MOBILE
    : FONT_SIZES_DESKTOP;

  document.addEventListener('pointerdown', function(e) {
    if (openSwatchPanel && !openSwatchPanel.contains(e.target) && !e.target.closest('.note-dot') && !e.target.closest('.subject-dot')) {
      openSwatchPanel.classList.remove('open');
      openSwatchPanel = null;
    }
  });

  document.addEventListener('pointerdown', function(e) {
    if (activeNote && !e.target.closest('.note')) setActiveNote(null);
  });

  /* Cascades sequential spawns by a fixed diagonal step instead of drawing
     each one independently at random -- on a narrow phone viewport the
     random spread can be barely wider than the card itself, so two notes
     added back to back would otherwise land almost exactly on top of each
     other. Wraps back to a fresh (still randomized) start once a cascade
     would run off the visible area. */
  var lastSpawnOffset = new Map();
  function cascadePos(key, maxX, maxY, minX, minY) {
    var prev = lastSpawnOffset.get(key);
    /* X and Y wrap independently rather than both needing to fit the same
       step before either resets -- on a short mobile viewport the usable
       vertical room (after header clearance) is often far smaller than the
       horizontal room, so requiring both to advance together meant the
       step almost never fit and every spawn fell back to the same tiny
       random corner. */
    var stepX = Math.max(70, Math.min(140, (maxX - minX) * 0.5));
    var stepY = Math.max(40, Math.min(90, (maxY - minY) * 0.5));
    var x, y;
    if (prev) {
      x = prev.x + stepX;
      y = prev.y + stepY;
      if (x > maxX) x = minX + Math.random() * Math.max(10, (maxX - minX) * 0.25);
      if (y > maxY) y = minY + Math.random() * Math.max(10, (maxY - minY) * 0.25);
    } else {
      x = minX + Math.random() * Math.max(10, (maxX - minX) * 0.25);
      y = minY + Math.random() * Math.max(10, (maxY - minY) * 0.25);
    }
    lastSpawnOffset.set(key, { x: x, y: y });
    return { x: x, y: y };
  }

  function randomPos(container, needsHeaderClearance) {
    if (container === layer) {
      /* Main canvas is pan/zoomable \u2014 place new items somewhere within
         the area actually visible right now, converted into the layer's
         own (unbounded) coordinate space. */
      var vrect = canvasViewport.getBoundingClientRect();
      var topMin = needsHeaderClearance ? 220 : 20;
      var maxX = Math.max(60, vrect.width - 160);
      var maxY = Math.max(60, vrect.height - topMin - 160);
      var p = cascadePos('layer', maxX, maxY, 20, topMin);
      return screenToCanvas(vrect.left + p.x, vrect.top + p.y);
    }
    var w = window.innerWidth, h = window.innerHeight;
    if (container) {
      var rect = container.getBoundingClientRect();
      if (rect.width > 40) w = rect.width;
      if (rect.height > 40) h = rect.height;
    }
    var topMin = needsHeaderClearance ? 220 : 20;
    var maxX = Math.max(60, w - 160);
    var maxY = Math.max(60, h - topMin - 160);
    return cascadePos(container || 'default', maxX, maxY, 20, topMin);
  }

  function setNoteColor(note, dot, color) {
    dot.style.background = color;
    note.style.setProperty('--note-accent', color);
  }

  function createNote(data, targetLayer) {
    targetLayer = targetLayer || layer;
    noteCount++;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);

    var note = document.createElement('div');
    note.className = 'note';
    if (!data) note.classList.add('pop-in');
    note.style.left = pos.x + 'px';
    note.style.top = pos.y + 'px';
    if (data && data.w) note.style.width = data.w + 'px';
    if (data && data.h) note.style.height = data.h + 'px';
    note.style.zIndex = ++topZ;
    note.addEventListener('pointerdown', function() { setActiveNote(note); }, true);

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';

    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change note color');

    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';

    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(note, dot, c);
        swatchPanel.classList.remove('open');
        openSwatchPanel = null;
        saveWorkspace();
      });
      swatchPanel.appendChild(sw);
    });

    var customWrap = document.createElement('div');
    customWrap.className = 'swatch-custom';
    var customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.setAttribute('aria-label', 'Custom color');
    customInput.value = '#ffffff';
    customInput.addEventListener('input', function(e) {
      setNoteColor(note, dot, e.target.value);
      saveWorkspace();
    });
    customWrap.appendChild(customInput);
    swatchPanel.appendChild(customWrap);

    dot.addEventListener('click', function(e) {
      e.stopPropagation();
      var isOpen = swatchPanel.classList.contains('open');
      if (openSwatchPanel) openSwatchPanel.classList.remove('open');
      if (!isOpen) {
        swatchPanel.classList.add('open');
        openSwatchPanel = swatchPanel;
      } else {
        openSwatchPanel = null;
      }
    });

    dotWrap.appendChild(dot);
    dotWrap.appendChild(swatchPanel);

    var headRight = document.createElement('div');
    headRight.className = 'note-head-right';

    var boldBtn = document.createElement('button');
    boldBtn.className = 'fmt-btn';
    boldBtn.innerHTML = '<b>B</b>';
    boldBtn.setAttribute('aria-label', 'Bold');
    boldBtn.title = 'Bold';

    var italicBtn = document.createElement('button');
    italicBtn.className = 'fmt-btn italic';
    italicBtn.innerHTML = 'I';
    italicBtn.setAttribute('aria-label', 'Italic');
    italicBtn.title = 'Italic';

    var underlineBtn = document.createElement('button');
    underlineBtn.className = 'fmt-btn underline';
    underlineBtn.innerHTML = 'U';
    underlineBtn.setAttribute('aria-label', 'Underline');
    underlineBtn.title = 'Underline';

    var pinBtn = document.createElement('button');
    pinBtn.className = 'fmt-btn pin-btn';
    pinBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
    pinBtn.title = 'Pin (lock position, size, and delete)';
    pinBtn.setAttribute('aria-label', 'Pin this note in place');
    pinBtn.setAttribute('aria-pressed', 'false');

    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove note');

    headRight.appendChild(boldBtn);
    headRight.appendChild(italicBtn);
    headRight.appendChild(underlineBtn);
    headRight.appendChild(pinBtn);
    headRight.appendChild(closeBtn);

    head.appendChild(dotWrap);
    head.appendChild(headRight);

    /* Contextual toolbar: floats above whichever note is currently active
       instead of living inside every note's own flow -- keeps notes clean
       by default, controls only appear for the one you're working on. */
    var ctxToolbar = document.createElement('div');
    ctxToolbar.className = 'note-ctx-toolbar';

    /* --- Second toolbar row: font family, size, color (apply to selection), background image --- */
    var toolbar2 = document.createElement('div');
    toolbar2.className = 'note-toolbar2';

    var fontSelect = document.createElement('select');
    fontSelect.className = 'note-font-select';
    fontSelect.title = 'Font family for selected text';
    fontSelect.setAttribute('aria-label', 'Font family for selected text');
    var fontPlaceholder = document.createElement('option');
    fontPlaceholder.value = '';
    fontPlaceholder.textContent = 'Font';
    fontPlaceholder.disabled = true;
    fontPlaceholder.selected = true;
    fontSelect.appendChild(fontPlaceholder);
    FONT_OPTIONS.forEach(function(f) {
      var opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.label; opt.className = 'no-i18n';
      fontSelect.appendChild(opt);
    });

    var sizeSelect = document.createElement('select');
    sizeSelect.className = 'note-size-select';
    sizeSelect.title = 'Font size for selected text';
    sizeSelect.setAttribute('aria-label', 'Font size for selected text');
    var sizePlaceholder = document.createElement('option');
    sizePlaceholder.value = '';
    sizePlaceholder.textContent = '--';
    sizePlaceholder.disabled = true;
    sizePlaceholder.selected = true;
    sizeSelect.appendChild(sizePlaceholder);
    FONT_SIZES.forEach(function(s) {
      var opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      sizeSelect.appendChild(opt);
    });

    var fontColorWrap = document.createElement('div');
    fontColorWrap.className = 'note-font-color-wrap';
    fontColorWrap.title = 'Text color for selected text';
    var fontColorInput = document.createElement('input');
    fontColorInput.type = 'color';
    fontColorInput.setAttribute('aria-label', 'Text color for selected text');
    fontColorInput.value = '#ffffff';
    fontColorWrap.appendChild(fontColorInput);
    fontColorWrap.style.setProperty('--fc', '#ffffff');

    var bgBtn = document.createElement('label');
    bgBtn.className = 'note-bg-btn';
    bgBtn.title = 'Set note background (image or video)';
    bgBtn.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
    var bgFileInput = document.createElement('input');
    bgFileInput.type = 'file';
    bgFileInput.accept = 'image/*,video/*';
    bgBtn.appendChild(bgFileInput);

    var bgRemoveBtn = document.createElement('button');
    bgRemoveBtn.className = 'note-bg-btn note-bg-remove-btn';
    bgRemoveBtn.title = 'Remove background';
    bgRemoveBtn.innerHTML = '&#8635;';
    bgRemoveBtn.style.display = 'none';

    toolbar2.appendChild(fontSelect);
    toolbar2.appendChild(sizeSelect);
    toolbar2.appendChild(fontColorWrap);
    toolbar2.appendChild(bgBtn);
    toolbar2.appendChild(bgRemoveBtn);

    var bgVideoEl = document.createElement('video');
    bgVideoEl.className = 'note-bg-video';
    bgVideoEl.muted = true;
    bgVideoEl.loop = true;
    bgVideoEl.playsInline = true;
    bgVideoEl.autoplay = true;

    var body = document.createElement('div');
    body.className = 'note-text';
    body.contentEditable = 'true';
    body.setAttribute('data-placeholder', 'Type something…');
    body.innerHTML = (data && data.html) || '';
    body.classList.toggle('is-empty', !(body.textContent || '').trim());

    ctxToolbar.appendChild(head);
    ctxToolbar.appendChild(toolbar2);

    note.appendChild(bgVideoEl);
    note.appendChild(ctxToolbar);
    note.appendChild(body);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move note');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    note.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    note.appendChild(resizeHandle);

    targetLayer.appendChild(note);
    giveItemId(note, data && data.linkId);

    setNoteColor(note, dot, color);

    if (data && data.bgVideo) {
      bgVideoEl.src = data.bgVideo;
      bgVideoEl.style.display = 'block';
      bgVideoEl.play().catch(function() {});
      note.classList.add('has-bg-image');
      bgRemoveBtn.style.display = 'flex';
    } else if (data && data.bg) {
      note.style.backgroundImage = 'url(' + data.bg + ')';
      note.classList.add('has-bg-image');
      bgRemoveBtn.style.display = 'flex';
    }

    if (data && data.pinned) {
      note.classList.add('pinned');
      pinBtn.classList.add('pinned');
      pinBtn.setAttribute('aria-pressed', 'true');
      pinBtn.title = 'Unpin';
    }

    /* Track the user's last selection inside this note's text, so clicking a
       toolbar control (which steals focus) still applies to the text they picked. */
    var savedRange = null;
    body.addEventListener('pointerup', saveSelection);
    body.addEventListener('keyup', saveSelection);

    function saveSelection() {
      var sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed && body.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
      }
    }

    function restoreSelection() {
      if (!savedRange) return false;
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);
      return true;
    }

    fontSelect.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    fontSelect.addEventListener('change', function(e) {
      var found = FONT_OPTIONS.filter(function(f) { return f.id === e.target.value; })[0];
      if (!found) return;
      body.focus();
      if (restoreSelection()) {
        document.execCommand('fontName', false, found.css.split(',')[0].replace(/['"]/g, ''));
      }
      fontSelect.selectedIndex = 0;
      saveWorkspace();
    });

    sizeSelect.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    sizeSelect.addEventListener('change', function(e) {
      var px = e.target.value;
      if (!px) return;
      body.focus();
      if (restoreSelection()) {
        /* execCommand fontSize only accepts 1-7, so apply a real px value via a span afterward */
        document.execCommand('fontSize', false, '7');
        Array.prototype.forEach.call(body.querySelectorAll('font[size="7"]'), function(f) {
          f.removeAttribute('size');
          f.style.fontSize = px + 'px';
        });
      }
      sizeSelect.selectedIndex = 0;
      saveWorkspace();
    });

    fontColorWrap.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    fontColorInput.addEventListener('input', function(e) {
      fontColorWrap.style.setProperty('--fc', e.target.value);
    });
    fontColorInput.addEventListener('click', function(e) { e.stopPropagation(); });
    fontColorInput.addEventListener('change', function(e) {
      body.focus();
      if (restoreSelection()) {
        document.execCommand('foreColor', false, e.target.value);
      }
      saveWorkspace();
    });

    bgBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    bgFileInput.addEventListener('click', function(e) { e.stopPropagation(); });
    bgFileInput.addEventListener('change', function(e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var isVideo = file.type.indexOf('video/') === 0;
      var reader = new FileReader();
      reader.onload = function(ev) {
        if (isVideo) {
          note.style.backgroundImage = '';
          bgVideoEl.src = ev.target.result;
          bgVideoEl.style.display = 'block';
          bgVideoEl.play().catch(function() {});
        } else {
          bgVideoEl.pause();
          bgVideoEl.removeAttribute('src');
          bgVideoEl.style.display = 'none';
          note.style.backgroundImage = 'url(' + ev.target.result + ')';
        }
        note.classList.add('has-bg-image');
        bgRemoveBtn.style.display = 'flex';
        saveWorkspace();
      };
      reader.readAsDataURL(file);
    });

    bgRemoveBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    bgRemoveBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      note.style.backgroundImage = '';
      bgVideoEl.pause();
      bgVideoEl.removeAttribute('src');
      bgVideoEl.style.display = 'none';
      note.classList.remove('has-bg-image');
      bgRemoveBtn.style.display = 'none';
      saveWorkspace();
    });

    function applyFormat(cmd) {
      body.focus();
      document.execCommand(cmd, false, null);
      saveWorkspace();
    }

    boldBtn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); applyFormat('bold'); });
    italicBtn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); applyFormat('italic'); });
    underlineBtn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); applyFormat('underline'); });

    pinBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    pinBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      var nowPinned = note.classList.toggle('pinned');
      pinBtn.classList.toggle('pinned', nowPinned);
      pinBtn.setAttribute('aria-pressed', nowPinned ? 'true' : 'false');
      pinBtn.title = nowPinned ? 'Unpin' : 'Pin (lock position, size, and delete)';
      saveWorkspace();
    });

    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (note.classList.contains('pinned')) return;
      if (note.__cleanupListeners) note.__cleanupListeners();
      note.remove();
      saveWorkspace();
    });

    body.addEventListener('input', function() {
      body.classList.toggle('is-empty', !(body.textContent || '').trim());
      saveWorkspace();
    });
    body.addEventListener('pointerdown', function(e) {
      e.stopPropagation();
      note.style.zIndex = ++topZ;
    });

    /* Persist size changes from the native CSS resize handle, and keep
       this note's control-scale variable in sync (on every device, not
       just touch) so its floating contextual toolbar and buttons stay
       proportional to its actual current size. */
    var NOTE_SCALE_REF_WIDTH = 220; /* width at which scale = 1, matches the default note width */
    var NOTE_SCALE_MIN = 0.75; /* below this, touch targets inside the note get too small to tap reliably */
    var NOTE_SCALE_MAX = 1.6;

    /* With a mouse the controls only grow a little with the note (a big note
       must not get giant buttons); on touch they follow the note's size more
       closely so small notes stay tappable. */
    var noteFinePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)');
    function updateNoteScale(knownWidth) {
      /* knownWidth (from saved data) avoids a layout read per note while a
         board is being built -- that read made opening a board slow. */
      var w = knownWidth || (note.offsetWidth * canvasZoom);
      var raw = w / NOTE_SCALE_REF_WIDTH;
      var scale = (noteFinePointer && noteFinePointer.matches)
        ? Math.max(0.8, Math.min(1.15, 1 + (raw - 1) * 0.25))
        : Math.max(NOTE_SCALE_MIN, Math.min(NOTE_SCALE_MAX, raw));
      note.style.setProperty('--note-scale', scale.toFixed(3));
    }

    if (window.ResizeObserver) {
      var noteScaleRaf = null;
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        if (noteScaleRaf) cancelAnimationFrame(noteScaleRaf);
        noteScaleRaf = requestAnimationFrame(function() {
          noteScaleRaf = null;
          /* ResizeObserver always fires once immediately just to report
             the initial size, regardless of whether anything actually
             changed — skip that one (nothing to measure or save). */
          if (roFirstFire) { roFirstFire = false; return; }
          updateNoteScale();
          
          saveWorkspace();
        });
      });
      ro.observe(note);
      /* A ResizeObserver keeps its observed target (and everything its own
         callback closure captures) reachable even after it's removed from
         the DOM — plain removal doesn't undo .observe(), so every deleted
         instance would otherwise leak its whole subtree forever. Removing a
         <video> from the DOM doesn't stop it playing on its own either. */
      note.__cleanupListeners = function() { ro.disconnect(); bgVideoEl.pause(); };
    } else {
      note.addEventListener('pointerup', function() {
        updateNoteScale();
        saveWorkspace();
      });
    }
    updateNoteScale(((data && data.w) || 220) * canvasZoom);

    makeDraggable(note, dragHandle);
    makeResizable(note, resizeHandle);
    return note;
  }

