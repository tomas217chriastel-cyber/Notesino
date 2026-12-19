(function() {
  /* ---------- Device detection ---------- */
  var isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
  if (isTouchDevice) document.body.classList.add('touch-device');

  /* ---------- Section navigation ----------
     Notes / Timetable / Reminders are three tabs (bottom bar on phones, top
     bar on desktop). Nothing is destroyed when switching -- all state lives
     in the same place it always has (localStorage / collectState()), so
     reopening a section just reveals the same DOM exactly as it was left. */
  var notesSubs = {
    board: document.getElementById('sub-board'),
    today: document.getElementById('sub-today'),
    timetable: document.getElementById('sub-timetable'),
    reminders: document.getElementById('sub-reminders')
  };
  var notesToolbar = document.getElementById('notesToolbar');
  var shareToolbar = document.getElementById('shareToolbar');
  var LAST_TAB_KEY = 'notesino_last_tab_v1';
  var openSection = 'board';

  function updateChromeForSection(key) {
    var isBoard = key === 'board';
    notesToolbar.style.display = isBoard ? 'flex' : 'none';
    shareToolbar.style.display = isBoard ? 'flex' : 'none';
    document.body.setAttribute('data-section', key);
    document.getElementById('appbarTitle').textContent = { board: 'Notes', timetable: 'Timetable', today: 'Dashboard', reminders: 'Reminders' }[key] || '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function(b) {
      var on = b.getAttribute('data-tab') === key;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }


  /* Keep --kb / --vvh in step with the on-screen keyboard and bring a focused
     field into view above it. */
  (function() {
    var vv = window.visualViewport;
    if (!vv) return;
    var root = document.documentElement;
    function update() {
      var kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--kb', kb + 'px');
      root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
      document.body.classList.toggle('kb-open', kb > 80);
    }
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    document.addEventListener('focusin', function(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (!t.closest('.sheet, .link-type-picker, .subject-modal, .rm-wrap')) return;
      setTimeout(function() { try { t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) {} }, 320);
    });
  })();


  /* ---------- Calm touch behaviour (script half) ----------
     iOS Safari ignores user-scalable=no, so pinch/double-tap page zoom is
     cancelled here. The canvas keeps its own two-finger zoom (it handles
     pointer events itself, which this does not touch). */
  (function() {
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function(t) {
      document.addEventListener(t, function(e) { e.preventDefault(); }, { passive: false });
    });
    function editable(el) {
      if (!el) return false;
      if (el.nodeType === 3) el = el.parentElement;
      return !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"], .allow-select, .sheet-details pre'));
    }
    document.addEventListener('selectstart', function(e) { if (!editable(e.target)) e.preventDefault(); });
    document.addEventListener('contextmenu', function(e) {
      if (editable(e.target)) return;
      var touchy = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (touchy) e.preventDefault();
    });
    document.addEventListener('dragstart', function(e) { if (e.target && e.target.tagName === 'IMG' && !e.target.closest('.free-image, .note')) e.preventDefault(); });
    /* After the keyboard closes iOS can leave the page nudged up. */
    window.addEventListener('focusout', function() {
      setTimeout(function() { if (!document.activeElement || document.activeElement === document.body) window.scrollTo(0, 0); }, 250);
    });
  })();


  /* 3D hero objects lean toward a mouse pointer and pause while the app is hidden. */
  document.addEventListener('visibilitychange', function() { document.body.classList.toggle('page-hidden', document.hidden); });
  if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', function(e) {
      if (document.body.classList.contains('reduce-motion')) return;
      var objs = document.querySelectorAll('.sheet.open .h3-obj, #sub-today.active .h3-obj');
      if (!objs.length) return;
      var x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      Array.prototype.forEach.call(objs, function(o) { o.style.setProperty('--oz', (x * 24).toFixed(1) + 'deg'); o.style.setProperty('--ox', (-y * 24).toFixed(1) + 'deg'); });
    }, { passive: true });
  }

  var TAB_ORDER = ['board', 'timetable', 'today', 'reminders'];

  /* Sliding highlight: one pill per tab bar, moved with a transform.
     Batched into the next frame so it never forces an extra layout while
     the app is still being built. */
  var tabPillRaf = null;
  function positionTabPills() {
    if (tabPillRaf) return;
    tabPillRaf = requestAnimationFrame(function() { tabPillRaf = null; positionTabPillsNow(); });
  }
  function positionTabPillsNow() {
    Array.prototype.forEach.call(document.querySelectorAll('.tabs'), function(nav) {
      var pill = nav.querySelector('.tab-pill');
      if (!pill) { pill = document.createElement('span'); pill.className = 'tab-pill'; pill.setAttribute('aria-hidden', 'true'); nav.insertBefore(pill, nav.firstChild); }
      var active = nav.querySelector('.tab.active');
      if (!active || !active.offsetWidth || (nav.classList.contains('tabs-bottom') && active.classList.contains('tab-today'))) { pill.classList.remove('ready'); return; }
      var bar = nav.classList.contains('tabs-bottom');
      var w = bar ? 32 : active.offsetWidth;
      var x = bar ? active.offsetLeft + (active.offsetWidth - w) / 2 : active.offsetLeft;
      var first = !pill.classList.contains('ready');
      if (first) pill.style.transition = 'none';
      pill.style.width = w + 'px';
      pill.style.transform = 'translateX(' + x + 'px)'; pill.__x = x;
      if (!bar) pill.style.top = active.offsetTop + 'px';
      pill.classList.add('ready');
      if (first) { void pill.offsetWidth; pill.style.transition = ''; }
    });
  }
  window.addEventListener('resize', positionTabPills);

  function openSectionWindow(key) {
    if (!notesSubs[key]) return;
    if (window.nsCloudUpdate) setTimeout(window.nsCloudUpdate, 0);
    if (key !== 'board' && window.NotesinoHideFmt) window.NotesinoHideFmt();
    var prevKey = openSection;
    openSection = key;
    /* Depth transition: the screen you leave drifts back and fades while the
       new one arrives from slightly closer, sideways in the tab order. */
    var toRight = TAB_ORDER.indexOf(key) > TAB_ORDER.indexOf(prevKey);
    var calm = document.body.classList.contains('reduce-motion');
    Object.keys(notesSubs).forEach(function(k) {
      notesSubs[k].classList.remove('glide-l', 'glide-r');
      if (k !== key && !(k === prevKey && !calm)) notesSubs[k].classList.remove('active', 'leave-l', 'leave-r');
    });
    notesSubs[key].classList.remove('leave-l', 'leave-r');
    notesSubs[key].classList.add('active');
    if (prevKey !== key && notesSubs[prevKey]) {
      var leaving = notesSubs[prevKey];
      notesSubs[key].classList.add(toRight ? 'glide-r' : 'glide-l');
      /* drop the glide class once it has played: its z-index would otherwise keep the
         section in its own layer, under the top bar, and trap the notebook drawer there */
      (function(el) { clearTimeout(el.__glideTimer); el.__glideTimer = setTimeout(function() { el.classList.remove('glide-l', 'glide-r'); }, 480); })(notesSubs[key]);
      if (!calm) {
        leaving.classList.add(toRight ? 'leave-l' : 'leave-r');
        clearTimeout(leaving.__leaveTimer);
        leaving.__leaveTimer = setTimeout(function() { if (openSection !== prevKey) leaving.classList.remove('active', 'leave-l', 'leave-r'); }, 340);
      }
    }
    updateChromeForSection(key);
    positionTabPills();
    if (key === 'timetable' && typeof window.NotesinoTtFit === 'function') { window.NotesinoTtFit(); setTimeout(window.NotesinoTtFit, 520); }
    try { localStorage.setItem(LAST_TAB_KEY, key); } catch (err) {}
    if (key === 'today') renderToday();
    if (key === 'timetable') {
      ttViewWeek = defaultViewWeekLetter();
      refreshWeekToggleUI();
      renderTimetable();
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function(btn) {
    btn.addEventListener('click', function() { openSectionWindow(btn.getAttribute('data-tab')); });
  });
  updateChromeForSection('board');
  positionTabPills();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(positionTabPills);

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

  /* ---------- Sticky Canvas: a note-card-sized drawable area ---------- */
  var stickyCanvasColors = ['#000000', '#ffffff', '#ff5c5c', '#5cc8ff', '#5cff8a', '#ffd25c', '#c88aff'];

  function createStickyCanvas(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);

    var card = document.createElement('div');
    card.className = 'note sticky-canvas-card';
    if (!data) card.classList.add('pop-in');
    card.style.left = pos.x + 'px';
    card.style.top = pos.y + 'px';
    card.style.width = (data && data.w ? data.w : 220) + 'px';
    card.style.height = (data && data.h ? data.h : 220) + 'px';
    card.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';
    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change card color');
    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';
    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(card, dot, c);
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
      setNoteColor(card, dot, e.target.value);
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

    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove sticky canvas');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (card.__cleanupListeners) card.__cleanupListeners();
      card.remove();
      saveWorkspace();
    });

    head.appendChild(dotWrap);
    head.appendChild(closeBtn);

    /* Mini brush toolbar, same tools as the full Canvas tab, scaled down */
    var scToolbar = document.createElement('div');
    scToolbar.className = 'sc-toolbar';

    var scColorWrap = document.createElement('div');
    scColorWrap.className = 'sc-color-wrap';
    var scColorInput = document.createElement('input');
    scColorInput.type = 'color';
    scColorInput.value = '#000000';
    scColorWrap.appendChild(scColorInput);

    var scSizeSlider = document.createElement('input');
    scSizeSlider.type = 'range';
    scSizeSlider.className = 'sc-size-slider';
    scSizeSlider.min = '1';
    scSizeSlider.max = '24';
    scSizeSlider.value = '3';
    scSizeSlider.title = 'Brush size';

    var scEraserBtn = document.createElement('button');
    scEraserBtn.className = 'sc-tool-btn';
    scEraserBtn.title = 'Eraser';
    scEraserBtn.innerHTML = '&#10005;';

    var scUndoBtn = document.createElement('button');
    scUndoBtn.className = 'sc-tool-btn';
    scUndoBtn.title = 'Undo';
    scUndoBtn.innerHTML = '&#8630;';

    var scClearBtn = document.createElement('button');
    scClearBtn.className = 'sc-tool-btn';
    scClearBtn.title = 'Clear';
    scClearBtn.textContent = 'Clr';

    scToolbar.appendChild(scColorWrap);
    scToolbar.appendChild(scSizeSlider);
    scToolbar.appendChild(scEraserBtn);
    scToolbar.appendChild(scUndoBtn);
    scToolbar.appendChild(scClearBtn);

    var scCanvasWrap = document.createElement('div');
    scCanvasWrap.className = 'sc-canvas-wrap';
    var canvas = document.createElement('canvas');
    canvas.className = 'sc-canvas';
    scCanvasWrap.appendChild(canvas);

    card.appendChild(head);
    card.appendChild(scToolbar);
    card.appendChild(scCanvasWrap);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move sticky canvas');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    card.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    card.appendChild(resizeHandle);

    targetLayer.appendChild(card);
    giveItemId(card, data && data.linkId);
    setNoteColor(card, dot, color);

    /* ---- drawing logic, scoped to this card's own canvas ---- */
    var ctx = canvas.getContext('2d');
    var scColor = '#000000';
    var scSize = 3;
    var scErasing = false;
    var scDrawing = false;
    var scUndoStack = [];
    var scSavedDataUrl = (data && data.drawing) || null;

    var SC_PREVIEW_MIN = 10, SC_PREVIEW_MAX = 26; /* keep the dot within the toolbar's own height */
    function scUpdateColorPreview() {
      var px = Math.max(SC_PREVIEW_MIN, Math.min(SC_PREVIEW_MAX, SC_PREVIEW_MIN + scSize));
      scColorWrap.style.width = px + 'px';
      scColorWrap.style.height = px + 'px';
      scColorWrap.style.background = scErasing ? 'transparent' : scColor;
    }
    scUpdateColorPreview();

    var scLastLogicalW = 0, scLastLogicalH = 0;

    function scResize(preserve) {
      /* Use the card's own logical (unzoomed) size for the canvas's
         internal resolution, not its current on-screen rendered size \u2014
         otherwise zooming the outer infinite canvas out and back in
         would permanently bake in a lower resolution for anything
         drawn while zoomed out. */
      var logicalW = scCanvasWrap.offsetWidth;
      var logicalH = scCanvasWrap.offsetHeight;
      if (logicalW < 1 || logicalH < 1) return;
      /* A genuine resize (the card itself got bigger/smaller) should NOT
         stretch existing artwork \u2014 it should stay at its original size,
         anchored top-left, same as resizing a canvas in a real drawing
         app. Only a pure zoom change (logical size unchanged) re-scales
         the drawing along with everything else on screen. */
      var isRealResize = scLastLogicalW > 0 &&
        (Math.abs(logicalW - scLastLogicalW) > 0.5 || Math.abs(logicalH - scLastLogicalH) > 0.5);
      var ratio = (window.devicePixelRatio || 1) * Math.max(1, canvasZoom || 1);
      var prev = null;
      var prevLogicalW = scLastLogicalW, prevLogicalH = scLastLogicalH;
      if (preserve && canvas.width > 0 && canvas.height > 0) {
        try { prev = canvas.toDataURL(); } catch (err) { prev = null; }
      }
      canvas.width = Math.round(logicalW * ratio);
      canvas.height = Math.round(logicalH * ratio);
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (prev) {
        var img = new Image();
        img.onload = function() {
          if (isRealResize && prevLogicalW > 0) {
            /* draw at the ORIGINAL size, not stretched to the new box */
            ctx.drawImage(img, 0, 0, prevLogicalW, prevLogicalH);
          } else {
            ctx.drawImage(img, 0, 0, logicalW, logicalH);
          }
        };
        img.src = prev;
      } else if (scSavedDataUrl) {
        var img2 = new Image();
        img2.onload = function() { ctx.drawImage(img2, 0, 0, logicalW, logicalH); };
        img2.src = scSavedDataUrl;
        scSavedDataUrl = null;
      }
      scLastLogicalW = logicalW;
      scLastLogicalH = logicalH;
    }

    var scSaveTimer = null;
    function scSaveDebounced() {
      clearTimeout(scSaveTimer);
      scSaveTimer = setTimeout(saveWorkspace, 500);
    }

    function scPushUndo() {
      try {
        scUndoStack.push(canvas.toDataURL());
        if (scUndoStack.length > 20) scUndoStack.shift();
      } catch (err) {}
    }

    function scGetPos(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', function(e) {
      scDrawing = true;
      scPushUndo();
      canvas.setPointerCapture(e.pointerId);
      var p = scGetPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.01, p.y + 0.01);
      ctx.strokeStyle = scErasing ? 'rgba(0,0,0,1)' : scColor;
      ctx.lineWidth = scSize;
      ctx.globalCompositeOperation = scErasing ? 'destination-out' : 'source-over';
      ctx.stroke();
      e.preventDefault();
      e.stopPropagation();
    });
    canvas.addEventListener('pointermove', function(e) {
      if (!scDrawing) return;
      var p = scGetPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = scErasing ? 'rgba(0,0,0,1)' : scColor;
      ctx.lineWidth = scSize;
      ctx.globalCompositeOperation = scErasing ? 'destination-out' : 'source-over';
      ctx.stroke();
      e.preventDefault();
      e.stopPropagation();
    });
    function scEndStroke() {
      if (!scDrawing) return;
      scDrawing = false;
      ctx.closePath();
      scSaveDebounced();
    }
    canvas.addEventListener('pointerup', scEndStroke);
    canvas.addEventListener('pointercancel', scEndStroke);
    canvas.addEventListener('pointerleave', function() { if (scDrawing) scEndStroke(); });

    scColorInput.addEventListener('input', function(e) {
      scColor = e.target.value;
      if (scErasing) { scErasing = false; scEraserBtn.classList.remove('active'); }
      scUpdateColorPreview();
    });
    scColorInput.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    scSizeSlider.addEventListener('input', function(e) {
      scSize = parseFloat(e.target.value);
      scUpdateColorPreview();
    });
    scSizeSlider.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    scEraserBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    scEraserBtn.addEventListener('click', function() {
      scErasing = !scErasing;
      scEraserBtn.classList.toggle('active', scErasing);
      scUpdateColorPreview();
    });
    scUndoBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    scUndoBtn.addEventListener('click', function() {
      if (!scUndoStack.length) return;
      var prev = scUndoStack.pop();
      var rect = scCanvasWrap.getBoundingClientRect();
      var img = new Image();
      img.onload = function() {
        ctx.clearRect(0, 0, rect.width, rect.height);
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
        scSaveDebounced();
      };
      img.src = prev;
    });
    scClearBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    scClearBtn.addEventListener('click', function() {
      scPushUndo();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      scSaveDebounced();
    });

    if (window.ResizeObserver) {
      var scRaf = null;
      var scRoFirstFire = true;
      var scRo = new ResizeObserver(function() {
        if (scRaf) cancelAnimationFrame(scRaf);
        scRaf = requestAnimationFrame(function() {
          scRaf = null;
          scResize(true);
          
          if (scRoFirstFire) { scRoFirstFire = false; return; }
          saveWorkspace();
        });
      });
      scRo.observe(scCanvasWrap);
      card.__cleanupListeners = function() { scRo.disconnect(); };
    } else {
      window.addEventListener('resize', function() { scResize(true); });
    }
    requestAnimationFrame(function() { scResize(false); });

    card.__getDrawing = function() {
      try { return canvas.width > 0 ? canvas.toDataURL() : null; } catch (err) { return null; }
    };

    makeDraggable(card, dragHandle);
    makeResizable(card, resizeHandle, 140, 140, true);
    return card;
  }

  /* ---------- Checklist note: a .note variant with checkable list items
     instead of free-form rich text. Enter adds a new item below and
     focuses it (like Notes/Todoist); Backspace on an empty item removes
     it and moves focus to the previous one, so the keyboard alone is
     enough to build and prune a whole list. ---------- */
  function createChecklistNote(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);

    var card = document.createElement('div');
    card.className = 'note checklist-card';
    if (!data) card.classList.add('pop-in');
    card.style.left = pos.x + 'px';
    card.style.top = pos.y + 'px';
    if (data && data.w) card.style.width = data.w + 'px';
    if (data && data.h) card.style.height = data.h + 'px';
    card.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';
    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change checklist color');
    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';
    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(card, dot, c);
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
      setNoteColor(card, dot, e.target.value);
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

    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove checklist');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (card.__cleanupListeners) card.__cleanupListeners();
      card.remove();
      saveWorkspace();
    });

    head.appendChild(dotWrap);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'checklist-body';
    body.addEventListener('pointerdown', function(e) {
      e.stopPropagation();
      card.style.zIndex = ++topZ;
    });

    var itemsWrap = document.createElement('div');
    itemsWrap.className = 'checklist-items';
    body.appendChild(itemsWrap);

    var addRow = document.createElement('button');
    addRow.className = 'checklist-add-row';
    addRow.textContent = '+ Add item';
    addRow.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    addRow.addEventListener('click', function(e) {
      e.stopPropagation();
      var row = addItemRow('', false);
      row.querySelector('.checklist-text').focus();
      saveWorkspace();
    });
    body.appendChild(addRow);

    function addItemRow(text, done, beforeEl) {
      var row = document.createElement('div');
      row.className = 'checklist-item';
      row.classList.toggle('done', !!done);

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'checklist-checkbox';
      cb.setAttribute('aria-label', 'Mark item as done');
      cb.checked = !!done;
      cb.addEventListener('change', function() {
        row.classList.toggle('done', cb.checked);
        saveWorkspace();
      });

      var textEl = document.createElement('div');
      textEl.className = 'checklist-text';
      textEl.contentEditable = 'true';
      textEl.setAttribute('data-placeholder', 'List item…');
      textEl.textContent = text || '';
      textEl.classList.toggle('is-empty', !(text || '').trim());

      textEl.addEventListener('input', function() {
        textEl.classList.toggle('is-empty', !(textEl.textContent || '').trim());
        saveWorkspace();
      });
      textEl.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var newRow = addItemRow('', false, row.nextSibling);
          newRow.querySelector('.checklist-text').focus();
          saveWorkspace();
        } else if (e.key === 'Backspace' && !textEl.textContent) {
          var prev = row.previousElementSibling;
          if (prev) {
            e.preventDefault();
            row.remove();
            var prevText = prev.querySelector('.checklist-text');
            prevText.focus();
            /* Land the caret at the end of the previous item's text
               instead of its start, matching how a real text editor
               merges a deleted empty line into the one above. */
            var range = document.createRange();
            range.selectNodeContents(prevText);
            range.collapse(false);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            saveWorkspace();
          }
        }
      });

      var removeBtn = document.createElement('button');
      removeBtn.className = 'checklist-item-remove';
      removeBtn.innerHTML = '&times;';
      removeBtn.setAttribute('aria-label', 'Remove item');
      removeBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
      removeBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        row.remove();
        saveWorkspace();
      });

      row.appendChild(cb);
      row.appendChild(textEl);
      row.appendChild(removeBtn);
      if (beforeEl) itemsWrap.insertBefore(row, beforeEl);
      else itemsWrap.appendChild(row);
      return row;
    }

    var initialItems = (data && Array.isArray(data.items) && data.items.length) ? data.items : [{ text: '', done: false }];
    initialItems.forEach(function(item) { addItemRow(item.text, item.done); });

    card.appendChild(head);
    card.appendChild(body);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move checklist');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    card.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    card.appendChild(resizeHandle);

    targetLayer.appendChild(card);
    giveItemId(card, data && data.linkId);
    setNoteColor(card, dot, color);

    card.__getChecklistItems = function() {
      return Array.prototype.map.call(itemsWrap.querySelectorAll('.checklist-item'), function(row) {
        return {
          text: row.querySelector('.checklist-text').textContent || '',
          done: row.classList.contains('done')
        };
      });
    };

    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(card);
      card.__cleanupListeners = function() { ro.disconnect(); };
    }

    makeDraggable(card, dragHandle);
    makeResizable(card, resizeHandle, 160, 140);
    return card;
  }

  /* ---------- Table: a note-card-style grid, resizable/draggable, with
     the same font/size/color/bold/italic/underline controls as sticky
     notes, plus +/- buttons on its edges (shown when selected) to add
     or remove rows and columns. ---------- */
  function createTable(data, targetLayer) {
    targetLayer = targetLayer || layer;
    var color = data && data.color ? data.color : colors[Math.floor(Math.random() * colors.length)];
    var pos = data && data.x !== undefined ? { x: data.x, y: data.y } : randomPos(targetLayer, targetLayer === layer);
    var rows = (data && data.rows) || 3;
    var cols = (data && data.cols) || 3;

    var card = document.createElement('div');
    card.className = 'note table-card';
    if (!data) card.classList.add('pop-in');
    card.style.left = pos.x + 'px';
    card.style.top = pos.y + 'px';
    card.style.width = (data && data.w ? data.w : 280) + 'px';
    card.style.height = (data && data.h ? data.h : 200) + 'px';
    card.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'note-head';

    var dotWrap = document.createElement('div');
    dotWrap.className = 'note-dot-wrap';
    var dot = document.createElement('button');
    dot.className = 'note-dot';
    dot.setAttribute('aria-label', 'Change table color');
    var swatchPanel = document.createElement('div');
    swatchPanel.className = 'swatches';
    colors.forEach(function(c) {
      var sw = document.createElement('button');
      sw.className = 'swatch';
      sw.style.background = c;
      sw.setAttribute('aria-label', colorLabel(c));
      sw.addEventListener('click', function(e) {
        e.stopPropagation();
        setNoteColor(card, dot, c);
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
      setNoteColor(card, dot, e.target.value);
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

    var fontSelect = document.createElement('select');
    fontSelect.className = 'note-font-select';
    fontSelect.title = 'Font family for selected text';
    fontSelect.setAttribute('aria-label', 'Font family for selected text');
    var fontPlaceholder = document.createElement('option');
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
    sizePlaceholder.textContent = 'Size';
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

    var boldBtn = document.createElement('button');
    boldBtn.className = 'fmt-btn';
    boldBtn.innerHTML = '<b>B</b>';
    boldBtn.title = 'Bold';
    var italicBtn = document.createElement('button');
    italicBtn.className = 'fmt-btn italic';
    italicBtn.innerHTML = 'I';
    italicBtn.title = 'Italic';
    var underlineBtn = document.createElement('button');
    underlineBtn.className = 'fmt-btn underline';
    underlineBtn.innerHTML = 'U';
    underlineBtn.title = 'Underline';
    var closeBtn = document.createElement('button');
    closeBtn.className = 'note-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove table');
    card.__deleteTable = function() {
      card.__cleanupListeners();
      card.remove();
      saveWorkspace();
    };
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      card.__deleteTable();
    });

    headRight.appendChild(fontSelect);
    headRight.appendChild(sizeSelect);
    headRight.appendChild(fontColorWrap);
    headRight.appendChild(boldBtn);
    headRight.appendChild(italicBtn);
    headRight.appendChild(underlineBtn);
    headRight.appendChild(closeBtn);
    head.appendChild(dotWrap);
    head.appendChild(headRight);

    var tableSavedRange = null;
    function tableSelectionChangeHandler() {
      var sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        var anchor = sel.anchorNode;
        if (anchor && card.contains(anchor)) {
          tableSavedRange = sel.getRangeAt(0).cloneRange();
        }
      }
    }
    document.addEventListener('selectionchange', tableSelectionChangeHandler);

    function tableRestoreSelection() {
      if (!tableSavedRange) return false;
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(tableSavedRange);
      return true;
    }

    function tableApplyFormat(cmd, value) {
      if (!tableRestoreSelection()) return;
      document.execCommand(cmd, false, value);
      saveWorkspace();
    }

    boldBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    boldBtn.addEventListener('click', function() { tableApplyFormat('bold'); });
    italicBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    italicBtn.addEventListener('click', function() { tableApplyFormat('italic'); });
    underlineBtn.addEventListener('mousedown', function(e) { e.preventDefault(); });
    underlineBtn.addEventListener('click', function() { tableApplyFormat('underline'); });

    fontSelect.addEventListener('change', function(e) {
      var found = FONT_OPTIONS.filter(function(f) { return f.id === e.target.value; })[0];
      if (found) tableApplyFormat('fontName', found.css.split(',')[0].replace(/['"]/g, ''));
      fontSelect.selectedIndex = 0;
    });
    sizeSelect.addEventListener('change', function(e) {
      var px = e.target.value;
      if (!px || !tableRestoreSelection()) { sizeSelect.selectedIndex = 0; return; }
      document.execCommand('fontSize', false, '7');
      Array.prototype.forEach.call(card.querySelectorAll('font[size="7"]'), function(f) {
        f.removeAttribute('size');
        f.style.fontSize = px + 'px';
      });
      saveWorkspace();
      sizeSelect.selectedIndex = 0;
    });
    fontColorInput.addEventListener('input', function(e) {
      tableApplyFormat('foreColor', e.target.value);
    });

    /* --- The grid itself --- */
    var tableWrap = document.createElement('div');
    tableWrap.className = 'table-card-wrap';
    var grid = document.createElement('table');
    grid.className = 'table-grid';

    function buildGrid(gridData) {
      grid.innerHTML = '';
      for (var r = 0; r < rows; r++) {
        var tr = document.createElement('tr');
        for (var c = 0; c < cols; c++) {
          var td = document.createElement('td');
          td.contentEditable = 'true';
          if (gridData && gridData[r] && gridData[r][c] !== undefined) {
            td.innerHTML = gridData[r][c];
          }
          td.addEventListener('input', function() { saveWorkspace(); });
          td.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
          tr.appendChild(td);
        }
        grid.appendChild(tr);
      }
    }
    buildGrid(data && data.grid);
    tableWrap.appendChild(grid);

    /* --- Row/column +/\u2212 controls, shown only while selected --- */
    var addRowBtn = document.createElement('button');
    addRowBtn.className = 'table-row-btn table-add-row';
    addRowBtn.textContent = '+';
    addRowBtn.title = 'Add row';
    var removeRowBtn = document.createElement('button');
    removeRowBtn.className = 'table-row-btn table-remove-row';
    removeRowBtn.textContent = '\u2212';
    removeRowBtn.title = 'Remove row';
    var addColBtn = document.createElement('button');
    addColBtn.className = 'table-col-btn table-add-col';
    addColBtn.textContent = '+';
    addColBtn.title = 'Add column';
    var removeColBtn = document.createElement('button');
    removeColBtn.className = 'table-col-btn table-remove-col';
    removeColBtn.textContent = '\u2212';
    removeColBtn.title = 'Remove column';

    function currentGridData() {
      var out = [];
      Array.prototype.forEach.call(grid.rows, function(tr) {
        var rowOut = [];
        Array.prototype.forEach.call(tr.cells, function(td) { rowOut.push(td.innerHTML); });
        out.push(rowOut);
      });
      return out;
    }

    [addRowBtn, removeRowBtn, addColBtn, removeColBtn].forEach(function(btn) {
      btn.addEventListener('pointerdown', function(e) { e.preventDefault(); e.stopPropagation(); });
    });

    addRowBtn.addEventListener('click', function() {
      var gridData = currentGridData();
      rows++;
      buildGrid(gridData);
      saveWorkspace();
    });
    removeRowBtn.addEventListener('click', function() {
      if (rows <= 1) return;
      var gridData = currentGridData();
      rows--;
      buildGrid(gridData);
      saveWorkspace();
    });
    addColBtn.addEventListener('click', function() {
      var gridData = currentGridData();
      cols++;
      buildGrid(gridData);
      saveWorkspace();
    });
    removeColBtn.addEventListener('click', function() {
      if (cols <= 1) return;
      var gridData = currentGridData();
      cols--;
      buildGrid(gridData);
      saveWorkspace();
    });

    card.appendChild(head);
    card.appendChild(tableWrap);
    card.appendChild(addRowBtn);
    card.appendChild(removeRowBtn);
    card.appendChild(addColBtn);
    card.appendChild(removeColBtn);

    var dragHandle = document.createElement('div');
    dragHandle.className = 'note-drag-handle';
    dragHandle.title = 'Drag to move';
    dragHandle.setAttribute('role', 'group');
    dragHandle.setAttribute('aria-label', 'Drag to move table');
    var dragGrip = document.createElement('div');
    dragGrip.className = 'note-drag-grip';
    dragHandle.appendChild(dragGrip);
    card.appendChild(dragHandle);

    var resizeHandle = document.createElement('div');
    resizeHandle.className = 'resize-handle';
    card.appendChild(resizeHandle);

    targetLayer.appendChild(card);
    giveItemId(card, data && data.linkId);
    setNoteColor(card, dot, color);

    card.addEventListener('pointerdown', function() {
      document.querySelectorAll('.table-card.selected').forEach(function(t) {
        if (t !== card) t.classList.remove('selected');
      });
      card.classList.add('selected');
    });
    function tableDeselectHandler(e) {
      if (card.classList.contains('selected') && !card.contains(e.target)) {
        card.classList.remove('selected');
      }
    }
    document.addEventListener('pointerdown', tableDeselectHandler);

    /* These two are document-level listeners a per-instance closure would
       otherwise leak forever (they'd keep firing, and keep this whole card
       reachable from the GC's perspective, even years after it's deleted) —
       clearWorkspaceUI's bulk remove() and this card's own close button
       both route through this single cleanup hook so neither path can
       forget it. */
    card.__cleanupListeners = function() {
      document.removeEventListener('selectionchange', tableSelectionChangeHandler);
      document.removeEventListener('pointerdown', tableDeselectHandler);
      if (tblRo) tblRo.disconnect();
    };

    if (window.ResizeObserver) {
      var tblRaf = null;
      var tblRoFirstFire = true;
      var tblRo = new ResizeObserver(function() {
        if (tblRaf) cancelAnimationFrame(tblRaf);
        tblRaf = requestAnimationFrame(function() {
          tblRaf = null;
          
          if (tblRoFirstFire) { tblRoFirstFire = false; return; }
          saveWorkspace();
        });
      });
      tblRo.observe(card);
    }

    card.__getTableData = function() {
      return { rows: rows, cols: cols, grid: currentGridData() };
    };

    makeDraggable(card, dragHandle);
    makeResizable(card, resizeHandle, 160, 100);
    return card;
  }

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

  /* ---------- Zoom control (bottom corner of the board) ---------- */
  var zoomHud = document.createElement('div');
  zoomHud.className = 'zoom-hud';
  zoomHud.innerHTML = '<button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" class="zoom-pct" aria-label="Reset zoom to 100%">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="fit" aria-label="Fit everything on screen">Fit</button>';
  canvasViewport.parentNode.appendChild(zoomHud);
  function zoomAtCenter(z) {
    var vw = canvasViewport.clientWidth, vh = canvasViewport.clientHeight;
    var nz = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, z));
    canvasPanX = vw / 2 - (vw / 2 - canvasPanX) * (nz / canvasZoom);
    canvasPanY = vh / 2 - (vh / 2 - canvasPanY) * (nz / canvasZoom);
    canvasZoom = nz;
    layer.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)';
    applyCanvasTransform(); canvasSaveViewDebounced();
    setTimeout(function() { layer.style.transition = ''; }, 240);
  }
  zoomHud.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  zoomHud.addEventListener('click', function(e) {
    var b = e.target.closest('button'); if (!b) return;
    var k = b.getAttribute('data-z');
    if (k === 'in') zoomAtCenter(canvasZoom * 1.25);
    else if (k === 'out') zoomAtCenter(canvasZoom / 1.25);
    else if (k === 'reset') zoomAtCenter(1);
    else zoomToFitCanvas();
  });
  document.addEventListener('keydown', function(e) {
    if (!(e.ctrlKey || e.metaKey) || openSection !== 'board') return;
    if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomAtCenter(canvasZoom * 1.25); }
    else if (e.key === '-') { e.preventDefault(); zoomAtCenter(canvasZoom / 1.25); }
    else if (e.key === '0') { e.preventDefault(); zoomAtCenter(1); }
  });
  var btApplyCanvasTransform = applyCanvasTransform;
  applyCanvasTransform = function() {
    btApplyCanvasTransform();
    layer.style.setProperty('--cz', canvasZoom);
    var pct = zoomHud.querySelector('.zoom-pct');
    if (pct) pct.textContent = Math.round(canvasZoom * 100) + '%';
  };

  /* ---------- Collapsible + menu (Note / Sticky Canvas / Import Image) ---------- */
  var addMenuBtn = document.getElementById('addMenuBtn');
  var addMenu = document.getElementById('addMenu');

  addMenuBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    var wasOpen = addMenu.classList.contains('open');
    moreMenu.classList.remove('open');
    document.getElementById('searchPanel').classList.remove('open');
    addMenu.classList.toggle('open', !wasOpen);
  });

  var moreMenuBtn = document.getElementById('moreMenuBtn');
  var moreMenu = document.getElementById('moreMenu');
  moreMenuBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    var wasOpen = moreMenu.classList.contains('open');
    addMenu.classList.remove('open');
    document.getElementById('searchPanel').classList.remove('open');
    if (!wasOpen) renderSnapshotsList();
    moreMenu.classList.toggle('open', !wasOpen);
  });

  document.addEventListener('pointerdown', function(e) {
    if (e.target.closest('.add-menu-wrap')) return;
    addMenu.classList.remove('open');
    moreMenu.classList.remove('open');
    boardSwitcherMenu.classList.remove('open');
  });

  /* ---------- Export / Import workspace as a file ----------
     A plain JSON download of exactly what collectState() already produces
     (the same shape saved to localStorage and synced to a live room), so
     it round-trips through applyState() untouched — this is a real
     backup/restore/share-with-another-device path, not a new format. */
  var saveNowBtn = document.getElementById('saveNowBtn');
  var saveNowResetTimer = null;
  saveNowBtn.addEventListener('click', function() {
    saveWorkspaceNow();
    clearTimeout(saveNowResetTimer);
    saveNowBtn.textContent = 'Saved';
    saveNowBtn.classList.add('save-now-confirmed');
    saveNowResetTimer = setTimeout(function() {
      saveNowBtn.textContent = 'Save Now';
      saveNowBtn.classList.remove('save-now-confirmed');
    }, 1300);
  });

  document.getElementById('exportWorkspaceBtn').addEventListener('click', function() {
    moreMenu.classList.remove('open');
    var state = collectState();
    var json = JSON.stringify(state, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = 'notesino-backup-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  });

  var importFileInput = document.getElementById('importFileInput');
  document.getElementById('importWorkspaceBtn').addEventListener('click', function() {
    moreMenu.classList.remove('open');
    importFileInput.click();
  });

  importFileInput.addEventListener('change', function(e) {
    var file = e.target.files && e.target.files[0];
    importFileInput.value = '';
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function(ev) {
      var parsed;
      try {
        parsed = JSON.parse(ev.target.result);
      } catch (err) {
        window.alert('That file isn\'t valid JSON — nothing was imported.');
        return;
      }
      var looksLikeWorkspace = parsed && typeof parsed === 'object' &&
        ('notes' in parsed || 'tables' in parsed || 'timetable' in parsed ||
         'stickyCanvases' in parsed || 'textLines' in parsed || 'images' in parsed || 'videos' in parsed);
      if (!looksLikeWorkspace) {
        window.alert('That file doesn\'t look like a Orbit workspace export — nothing was imported.');
        return;
      }
      var ok = window.confirm(
        'Importing will replace everything currently in this workspace ' +
        '(notes, tables, timetable, everything) with the contents of this file. ' +
        'You can undo it with Ctrl+Z right after, but that history is lost on reload. Continue?'
      );
      if (!ok) return;

      clearWorkspaceUI();
      applyState(parsed);
      saveWorkspace();
      document.getElementById('hint').style.display = 'none';
    };
    reader.readAsText(file);
  });

  /* ---------- Keyboard shortcuts ----------
     Escape backs out of whatever's currently "active" (an open menu, a
     selected text line, a selected table) without touching anything else.
     Delete/Backspace removes the selected text line or table — but only
     when focus isn't inside actual editable text, since Backspace there
     needs to delete a character, not the whole instance. Notes/sticky
     canvases/images/videos don't have a click-to-select state today, so
     there's nothing keyboard-deletable for those yet. */
  var isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform);
  var shortcutsModalOverlay = document.getElementById('shortcutsModalOverlay');
  var shortcutsBtn = document.getElementById('shortcutsBtn');

  document.addEventListener('keydown', function(e) {
    var active = document.activeElement;
    var isEditingText = !!(active && (
      active.isContentEditable ||
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT'
    ));

    var isUndoKey = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z';
    var isRedoKey = ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') ||
                    ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y');
    if (isUndoKey || isRedoKey) {
      /* Inside a text field, Ctrl+Z/Y should undo/redo the last few
         characters typed (the browser already does this natively) — only
         intercept it as a whole-workspace undo everywhere else. */
      if (isEditingText) return;
      e.preventDefault();
      if (isUndoKey) performUndo(); else performRedo();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveNowBtn.click();
      return;
    }


    if (e.key === 'Escape') {
      addMenu.classList.remove('open');
      moreMenu.classList.remove('open');
      searchPanel.classList.remove('open');
      boardSwitcherMenu.classList.remove('open');
      shortcutsModalOverlay.classList.remove('show');
      document.getElementById('shareModalOverlay').classList.remove('show');
      document.getElementById('boardModalOverlay').classList.remove('show');
      if (activeTextLineWrap) deselectAllTextLines();
      document.querySelectorAll('.table-card.selected').forEach(function(t) { t.classList.remove('selected'); });
      if (multiSelected.length) clearMultiSelection();
      return;
    }

    if (!isEditingText && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
      e.preventDefault();
      openShortcutsModal();
      return;
    }

    if (!isEditingText && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '0') {
      e.preventDefault();
      zoomToFitCanvas();
      return;
    }

    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (isEditingText) return;

    if (multiSelected.length) {
      e.preventDefault();
      deleteMultiSelection();
      return;
    }

    if (activeTextLineWrap) {
      e.preventDefault();
      activeTextLineWrap.__deleteTextLine();
      return;
    }

    var selectedTable = document.querySelector('.table-card.selected');
    if (selectedTable && selectedTable.__deleteTable) {
      e.preventDefault();
      selectedTable.__deleteTable();
    }
  });

  /* ---------- Keyboard shortcuts help panel (desktop only) ---------- */
  var SHORTCUT_GROUPS = {
    keys: [
      { keys: [isMac ? '⌘' : 'Ctrl', 'Z'], desc: 'Undo' },
      { keys: [isMac ? '⌘' : 'Ctrl', 'Shift', 'Z'], desc: 'Redo' },
      { keys: [isMac ? '⌘' : 'Ctrl', 'S'], desc: 'Save now' },
      { keys: ['Delete'], desc: 'Delete the selected item' },
      { keys: ['0'], desc: 'Zoom to fit / recenter' },
      { keys: ['Esc'], desc: 'Close a menu or panel, or deselect' },
      { keys: ['?'], desc: 'Show this shortcuts panel' }
    ],
    mouse: [
      { keys: ['Drag'], desc: 'Move a note, card, or connection line' },
      { keys: ['Drag empty canvas'], desc: 'Pan the workspace' },
      { keys: ['Scroll / pinch'], desc: 'Zoom in and out' },
      { keys: ['Shift', 'Drag'], desc: 'Marquee-select multiple items' },
      { keys: ['Hold', 'Drag from a dot'], desc: 'Draw a connection between two items' }
    ]
  };

  function renderShortcutsList(el, items) {
    el.innerHTML = '';
    items.forEach(function(item) {
      var row = document.createElement('div');
      row.className = 'shortcuts-row';
      var desc = document.createElement('div');
      desc.className = 'shortcuts-desc';
      desc.textContent = item.desc;
      var keysWrap = document.createElement('div');
      keysWrap.className = 'shortcuts-keys';
      item.keys.forEach(function(k, i) {
        if (i > 0) {
          var plus = document.createElement('span');
          plus.className = 'shortcuts-plus';
          plus.textContent = '+';
          keysWrap.appendChild(plus);
        }
        var kbd = document.createElement('kbd'); if (el.id === 'shortcutsListKeys') kbd.className = 'no-i18n'; /* key caps keep their names; the mouse list is words */
        kbd.textContent = k;
        keysWrap.appendChild(kbd);
      });
      row.appendChild(desc);
      row.appendChild(keysWrap);
      el.appendChild(row);
    });
  }
  renderShortcutsList(document.getElementById('shortcutsListKeys'), SHORTCUT_GROUPS.keys);
  renderShortcutsList(document.getElementById('shortcutsListMouse'), SHORTCUT_GROUPS.mouse);

  function openShortcutsModal() {
    addMenu.classList.remove('open');
    moreMenu.classList.remove('open');
    shortcutsModalOverlay.classList.add('show');
  }
  function closeShortcutsModal() {
    shortcutsModalOverlay.classList.remove('show');
  }
  if (shortcutsBtn) shortcutsBtn.addEventListener('click', openShortcutsModal);
  document.getElementById('shortcutsModalClose').addEventListener('click', closeShortcutsModal);
  shortcutsModalOverlay.addEventListener('pointerdown', function(e) {
    if (e.target === shortcutsModalOverlay) closeShortcutsModal();
  });

  /* ---------- Modal focus trap + return-focus ----------
     Every full-screen ".subject-modal-overlay" dialog (new subject, share,
     shortcuts) gets: Tab wrapping within its own focusable elements while
     open, and focus restored to whatever triggered it once it closes —
     regardless of which of the several ways it closes (Escape, backdrop
     click, its own Cancel/Close button, or a successful action). A single
     MutationObserver per overlay watching its "show" class means none of
     those existing close call-sites need to change. */
  function getFocusableIn(container) {
    if (!container) return [];
    return Array.prototype.filter.call(
      container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function(el) { return el.offsetParent !== null; }
    );
  }

  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab') return;
    var openOverlay = document.querySelector('.subject-modal-overlay.show');
    if (!openOverlay) return;
    var box = openOverlay.querySelector('[role="dialog"]') || openOverlay.firstElementChild;
    var focusable = getFocusableIn(box);
    if (!focusable.length) return;
    var first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  Array.prototype.forEach.call(document.querySelectorAll('.subject-modal-overlay'), function(overlay) {
    var lastTrigger = null;
    var wasOpen = false;
    new MutationObserver(function() {
      var isOpen = overlay.classList.contains('show');
      if (isOpen && !wasOpen) {
        lastTrigger = document.activeElement;
        /* Only steal focus if nothing inside the dialog already has it —
           some of these (the subject-name field, the search-style inputs)
           already focus themselves a beat after opening. */
        setTimeout(function() {
          if (!overlay.contains(document.activeElement)) {
            var focusable = getFocusableIn(overlay.querySelector('[role="dialog"]') || overlay);
            if (focusable.length) focusable[0].focus();
          }
        }, 60);
      } else if (!isOpen && wasOpen) {
        if (lastTrigger && document.body.contains(lastTrigger) && typeof lastTrigger.focus === 'function') {
          lastTrigger.focus();
        }
      }
      wasOpen = isOpen;
    }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
  });

  document.getElementById('addNote').addEventListener('click', function() {
    createNote(undefined, layer);
    var hint = document.getElementById('hint');
    hint.style.display = 'none';
    saveWorkspace();
    addMenu.classList.remove('open');
  });

  document.getElementById('addChecklist').addEventListener('click', function() {
    createChecklistNote(undefined, layer);
    var hint = document.getElementById('hint');
    hint.style.display = 'none';
    saveWorkspace();
    addMenu.classList.remove('open');
  });

  document.getElementById('addStickyCanvas').addEventListener('click', function() {
    createStickyCanvas(undefined, layer);
    var hint = document.getElementById('hint');
    hint.style.display = 'none';
    saveWorkspace();
    addMenu.classList.remove('open');
  });

  document.getElementById('addTextLine').addEventListener('click', function() {
    var wrap = createTextLine(undefined, layer);
    var hint = document.getElementById('hint');
    hint.style.display = 'none';
    saveWorkspace();
    addMenu.classList.remove('open');
    var el = wrap.querySelector('.text-line');
    selectTextLine(wrap, el);
    el.focus();
  });

  document.getElementById('addTable').addEventListener('click', function() {
    createTable(undefined, layer);
    var hint = document.getElementById('hint');
    hint.style.display = 'none';
    saveWorkspace();
    addMenu.classList.remove('open');
  });

  /* ---------- Subject Notes ---------- */
  var subjects = [];
  var activeSubjectId = null;
  var subjectQuickNotes = {};
  var SUBJECT_COLORS = ['#ff8a8a', '#8ad0ff', '#8affb0', '#ffd28a', '#c68aff', '#ff8ae0'];

  /* ---------- Free-floating images ---------- */
  function createFreeImage(data) {
    var fi = document.createElement('div');
    fi.className = 'free-image';
    var defaultPos = screenToCanvas(window.innerWidth / 2 - 90, window.innerHeight / 2 - 90);
    var x = (data && data.x !== undefined) ? data.x : defaultPos.x;
    var y = (data && data.y !== undefined) ? data.y : defaultPos.y;
    fi.style.left = x + 'px';
    fi.style.top = y + 'px';
    fi.style.width = ((data && data.w) || 180) + 'px';
    fi.style.height = ((data && data.h) || 180) + 'px';
    fi.style.zIndex = ++topZ;

    var imgClip = document.createElement('div');
    imgClip.className = 'img-clip';
    var img = document.createElement('img');
    img.draggable = false;
    if (data.ph) { fi.dataset.ph = data.ph; phShowInto(img, data.ph, false); phURL(data.ph, true).then(function(u) { if (u && img.dataset.ph === data.ph) img.src = u; }); }
    else img.src = data.src;
    imgClip.appendChild(img);
    fi.appendChild(imgClip);

    var closeBtn = document.createElement('button');
    closeBtn.className = 'fi-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove image');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (fi.dataset.ph) phQueueDelete([fi.dataset.ph]);
      if (fi.__cleanupListeners) fi.__cleanupListeners();
      fi.remove();
      saveWorkspace();
    });
    fi.appendChild(closeBtn);


    var fiResizeHandle = document.createElement('div');
    fiResizeHandle.className = 'resize-handle';
    fi.appendChild(fiResizeHandle);

    layer.appendChild(fi);
    giveItemId(fi, data && data.linkId);
    makeImageDraggable(fi);
    makeResizable(fi, fiResizeHandle);
    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(fi);
      fi.__cleanupListeners = function() { ro.disconnect(); };
    }
    return fi;
  }

  function makeImageDraggable(fi) {
    var offsetX = 0, offsetY = 0, dragging = false;
    fi.style.touchAction = 'none';

    fi.addEventListener('pointerdown', function(e) {
      if (e.target.closest('.fi-close') || e.target.closest('.fi-set-note-bg') || e.target.closest('.resize-handle')) return;
      dragging = true;
      fi.style.zIndex = ++topZ;
      var rect = fi.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      fi.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    fi.addEventListener('pointermove', function(e) {
      if (!dragging) return;
      var p = screenToCanvas(e.clientX - offsetX, e.clientY - offsetY);
      fi.style.left = p.x + 'px';
      fi.style.top = p.y + 'px';
      
      e.preventDefault();
    });

    function endDrag() {
      if (dragging) { dragging = false; saveWorkspace(); }
    }
    fi.addEventListener('pointerup', endDrag);
    fi.addEventListener('pointercancel', endDrag);
  }

  /* ---------- Folders of photos on the board ----------
     A folder is a card on the board (moved, scaled and turned like any item)
     holding learning-material photos. Tap it twice, double-click it, or press
     Open to see the photos in a gallery; tap a photo for the full-screen
     viewer. Photos are shrunk on this device (about 1600 px plus a small
     thumbnail), kept here in IndexedDB so they open offline, and uploaded to
     the relay whenever you are signed in, so they appear on your other
     devices and for everyone on a shared board. Only the folder's list (ids,
     names, who added what) lives in the board itself. On a shared board
     visitors can add, rename and move photos; only the owner deletes. */
  var PH = { db: null, url: {}, fullUrl: {}, fullOrder: [], flushing: false };
  var PH_DELQ_KEY = 'notesino_photo_delq_v1';
  function phDb() {
    if (!PH.db) PH.db = new Promise(function(res, rej) {
      var r = indexedDB.open('notesino-photos', 1);
      r.onupgradeneeded = function() { r.result.createObjectStore('p', { keyPath: 'id' }); };
      r.onsuccess = function() { res(r.result); };
      r.onerror = function() { rej(r.error); };
    });
    return PH.db;
  }
  function phReq(mode, fn) {
    return phDb().then(function(db) {
      return new Promise(function(res, rej) {
        var tx = db.transaction('p', mode), req = fn(tx.objectStore('p'));
        tx.oncomplete = function() { res(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function() { rej(tx.error); };
      });
    });
  }
  function phGet(id) { return phReq('readonly', function(s) { return s.get(id); }).catch(function() { return null; }); }
  function phPut(rec) { return phReq('readwrite', function(s) { return s.put(rec); }); }
  function phDel(id) { return phReq('readwrite', function(s) { return s.delete(id); }).catch(function() {}); }
  function phPending() { return phReq('readonly', function(s) { return s.getAll(); }).then(function(all) { return (all || []).filter(function(r) { return r.pending; }); }).catch(function() { return []; }); }
  function phNewId() {
    var a = crypto.getRandomValues(new Uint8Array(18)), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', s = '';
    for (var i = 0; i < a.length; i++) s += abc[a[i] & 63];
    return s + Date.now().toString(36);
  }

  /* Make the photo small enough to keep and send. */
  function phDecode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function() { return createImageBitmap(file); }).catch(phDecodeImg.bind(null, file));
    }
    return phDecodeImg(file);
  }
  function phDecodeImg(file) {
    return new Promise(function(res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function() { res(im); setTimeout(function() { URL.revokeObjectURL(u); }, 1000); };
      im.onerror = function() { URL.revokeObjectURL(u); rej(new Error('That file is not a photo this device can open.')); };
      im.src = u;
    });
  }
  function phCanvas(src, max) {
    var w = src.width || src.naturalWidth, h = src.height || src.naturalHeight, k = Math.min(1, max / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function phBlob(c, type, q) { return new Promise(function(res) { c.toBlob(function(b) { res(b); }, type, q); }); }
  var phWebp = null;
  /* Encode at the given size: WebP where the browser can write it (smaller at
     the same sharpness), else JPEG; lower the quality, then the size, until it
     fits the limit. */
  async function phEncode(src, max, q, limit) {
    for (var tries = 0; tries < 6; tries++) {
      var c = phCanvas(src, max), b = null;
      if (phWebp !== false) { b = await phBlob(c, 'image/webp', q); if (!b || b.type !== 'image/webp') { phWebp = false; b = null; } else phWebp = true; }
      if (!b) b = await phBlob(c, 'image/jpeg', q);
      if (b && b.size <= limit) return { blob: b, w: c.width, h: c.height };
      if (q > 0.62) q -= 0.1; else max = Math.round(max * 0.82);
    }
    return { blob: b, w: c.width, h: c.height };
  }
  /* Three sizes: a small thumbnail for grids, a sharp screen-sized copy for
     the viewer, and the full-detail copy (up to 3200 px) that loads when you
     zoom in, so small handwriting stays readable. */
  async function phPrepare(file) {
    var src = await phDecode(file);
    var full = await phEncode(src, 3200, 0.84, 1850 * 1024);
    var big = Math.max(full.w, full.h) > 1700 || full.blob.size > 860 * 1024;
    var mid = big ? await phEncode(src, 1600, 0.8, 860 * 1024) : null;
    var thumb = await phEncode(src, 420, 0.72, 150 * 1024);
    if (src.close) src.close();
    return { full: full.blob, mid: mid ? mid.blob : null, thumb: thumb.blob, w: full.w, h: full.h };
  }

  function phRelay() { var u = loadUser(); return u && u.token ? u : null; }
  async function phUpload(rec) {
    var u = phRelay(); if (!u || !navigator.onLine) return false;
    if (rec.pdf) {
      var parts = Math.max(1, Math.ceil(rec.pdf.size / PDF_PART));
      for (var pi = 0; pi < parts; pi++) {
        var pr = await fetch(u.relayUrl + '/files/' + rec.id + '?g=175&part=' + pi + '&of=' + parts + (rec.room ? '&room=' + rec.room : ''), { method: 'PUT', body: rec.pdf.slice(pi * PDF_PART, (pi + 1) * PDF_PART), headers: { Authorization: 'Bearer ' + u.token } });
        if (!pr.ok) { if (pr.status === 409 || pr.status === 413 || pr.status === 415) break; return false; }
      }
      rec.pending = false; await phPut(rec); return true;
    }
    var fd = new FormData();
    var ext = function(b) { return b && b.type === 'image/webp' ? '.webp' : '.jpg'; };
    fd.append('full', rec.full, 'photo' + ext(rec.full));
    if (rec.mid) fd.append('mid', rec.mid, 'mid' + ext(rec.mid));
    if (rec.thumb) fd.append('thumb', rec.thumb, 'thumb' + ext(rec.thumb));
    if (rec.room) fd.append('room', rec.room);
    var res = await fetch(u.relayUrl + '/photos/' + rec.id + '?g=175', { method: 'PUT', body: fd, headers: { Authorization: 'Bearer ' + u.token } });
    if (res.ok || res.status === 409 || res.status === 413 || res.status === 415) { rec.pending = false; await phPut(rec); return true; }
    return false;
  }
  async function phFlush() {
    if (PH.flushing || !phRelay()) return;
    PH.flushing = true;
    try {
      var list = await phPending();
      for (var i = 0; i < list.length; i++) { try { if (!(await phUpload(list[i]))) break; } catch (e) { break; } }
      if (list.length) folderRefreshBadges();
    } finally { PH.flushing = false; }
    phCollect();
  }
  window.addEventListener('online', function() { phFlush(); });
  setInterval(phFlush, 45000);
  setTimeout(phFlush, 4000);

  /* A URL to show a photo: from this device, or fetched once from the relay. */
  function phSize(x) { return x === true ? 'full' : x === 'mid' || x === 'full' ? x : 'thumb'; }
  PH.midUrl = {}; PH.midOrder = [];
  async function phURL(id, size) {
    size = phSize(size);
    var cache = size === 'full' ? PH.fullUrl : size === 'mid' ? PH.midUrl : PH.url;
    if (cache[id]) return cache[id];
    var rec = await phGet(id);
    var blob = rec && (size === 'full' ? rec.full : size === 'mid' ? (rec.mid || rec.full) : (rec.thumb || rec.mid || rec.full));
    if (!blob) {
      var u = phRelay(); if (!u) return null;
      try {
        var res = await fetch(u.relayUrl + '/photos/' + id + (size === 'full' ? '' : '?size=' + size), { headers: { Authorization: 'Bearer ' + u.token } });
        if (!res.ok) return null;
        blob = await res.blob();
        if (!blob || !blob.size || /json|html|text\//i.test(blob.type || '')) return null; /* an error page is not a photo */
        rec = (await phGet(id)) || { id: id, pending: false };
        rec[size] = blob;
        phPut(rec).catch(function() {});
      } catch (e) { return null; }
    }
    if (cache[id]) return cache[id];
    cache[id] = URL.createObjectURL(blob);
    var order = size === 'full' ? PH.fullOrder : size === 'mid' ? PH.midOrder : null;
    if (order) { order.push(id); while (order.length > (size === 'full' ? 6 : 24)) { var old = order.shift(); phRevoke(cache[old]); delete cache[old]; } }
    return cache[id];
  }
  /* 1.82: a URL still shown by an <img> is never revoked: iPhone drops pictures that are off screen and loads
     them again from the same URL later, and a revoked one showed as a broken "?" */
  function phRevoke(u) {
    if (!u) return;
    try { if (document.querySelector('img[src="' + u + '"]')) return; } catch (e) { return; }
    URL.revokeObjectURL(u);
  }
  /* any photo that fails to show is rebuilt from this device's copy or fetched again, then falls back to a
     smaller copy, and at worst becomes a soft placeholder instead of the broken-image icon */
  var PH_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function phRepair(im) {
    var id = im.dataset.ph; if (!id) return;
    var bad = im.getAttribute('src'); if (bad === PH_BLANK) return;
    var tries = +(im.dataset.fix || 0);
    [PH.url, PH.midUrl, PH.fullUrl].forEach(function(c) { Object.keys(c).forEach(function(k) { if (c[k] === bad) delete c[k]; }); });
    if (tries >= 3) { im.src = PH_BLANK; im.classList.add('ph-missing'); return; }
    im.dataset.fix = String(tries + 1);
    var size = tries === 0 ? (im.dataset.full ? 'full' : im.closest('.pv-slide') ? 'mid' : 'thumb') : tries === 1 ? 'mid' : 'thumb';
    phURL(id, size).then(function(u) {
      if (im.dataset.ph !== id) return;
      if (u && u !== bad) im.src = u; else phRepair(im);
    });
  }
  document.addEventListener('error', function(e) { var im = e.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.ph) phRepair(im); }, true);
  document.addEventListener('load', function(e) { var im = e.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.fix && im.getAttribute('src') !== PH_BLANK) { delete im.dataset.fix; im.classList.remove('ph-missing'); } }, true);
  function phShowInto(img, id, size) {
    img.dataset.ph = id;
    phURL(id, size).then(function(u) {
      if (img.dataset.ph !== id) return;
      if (u) { img.src = u; img.classList.remove('ph-missing'); }
      else { img.src = PH_BLANK; img.classList.add('ph-missing'); }
    });
  }

  /* Deleting is undoable for a few minutes: a photo's file is only removed
     once no board on this device lists it any more. */
  function phQueueDelete(ids) {
    var q = syncLoad(PH_DELQ_KEY), now = Date.now();
    ids.forEach(function(id) { q[id] = now; });
    syncStore(PH_DELQ_KEY, q);
  }
  function phReferenced(id) {
    try {
      if (layer.querySelector('.folder-card') && collectFolders().some(function(f) { return f.photos.some(function(p) { return p.id === id; }); })) return true;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('claude_workspace_board_') === 0 && (localStorage.getItem(k) || '').indexOf(id) !== -1) return true;
      }
    } catch (e) {}
    return false;
  }
  async function phCollect() {
    var q = syncLoad(PH_DELQ_KEY), ids = Object.keys(q), u = phRelay(), changed = false;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (Date.now() - q[id] < 3 * 60 * 1000) continue;
      if (phReferenced(id)) { delete q[id]; changed = true; continue; }
      var rec = await phGet(id);
      if (u && !(rec && rec.pending)) {
        try { var res = await fetch(u.relayUrl + '/photos/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + u.token } }); if (!res.ok && res.status !== 403) continue; } catch (e) { continue; }
      }
      await phDel(id);
      delete q[id]; changed = true;
    }
    if (changed) syncStore(PH_DELQ_KEY, q);
  }

  /* ----- who may delete ----- */
  function folderCanDelete() { var b = activeBoard(); return !(b && b.room && !b.room.mine); }
  function folderMe() { var u = loadUser(), p = (u && u.profile) || {}; return { by: p.id || '', name: String(p.name || '').split(' ')[0] }; }

  /* ----- names ----- */
  function phSortList(list, mode) {
    var out = list.slice();
    var byName = function(a, b) { return String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' }); };
    if (mode === 'za') out.sort(function(a, b) { return byName(b, a); });
    else if (mode === 'new') out.sort(function(a, b) { return (b.at || 0) - (a.at || 0); });
    else if (mode === 'old') out.sort(function(a, b) { return (a.at || 0) - (b.at || 0); });
    else out.sort(byName);
    return out;
  }
  function phDefaultName(file, i, n) {
    var base = String(file.name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
    if (!base || /^(image|img ?\d*|photo|dsc ?\d*|pxl ?[\d ]*|\d{6,}.*)$/i.test(base) || /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-/i.test(base)) {
      var d = new Date();
      base = (window.NS_I18N ? NS_I18N.t('Photo') : 'Photo') + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '. ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + (n > 1 ? ' (' + (i + 1) + ')' : '');
    }
    return base.slice(0, 80);
  }

  /* ----- the folder card ----- */
  function collectFolders() {
    return Array.prototype.map.call(layer.querySelectorAll('.folder-card'), function(el) {
      var f = el.__folder, o = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0, w: el.offsetWidth, h: el.offsetHeight, linkId: el.dataset.linkId, name: f.name, sort: f.sort || 'az', photos: f.photos.slice() };
      var r = btRot(el); if (r) o.rot = r;
      if (el.classList.contains('pinned')) o.pinned = true;
      return o;
    });
  }
  function createFolder(data, targetLayer) {
    data = data || {};
    var el = document.createElement('div');
    el.className = 'folder-card';
    var def = screenToCanvas(window.innerWidth / 2 - 115, window.innerHeight / 2 - 100);
    el.style.left = (data.x !== undefined ? data.x : def.x) + 'px';
    el.style.top = (data.y !== undefined ? data.y : def.y) + 'px';
    el.style.width = (data.w || 230) + 'px';
    el.style.height = (data.h || 200) + 'px';
    el.style.zIndex = ++topZ;
    el.__folder = { name: data.name || 'New folder', sort: data.sort || 'az', photos: Array.isArray(data.photos) ? data.photos.filter(function(p) { return p && p.id; }) : [] };
    el.innerHTML = '<div class="fc-tab"></div><div class="fc-body"><div class="fc-mosaic"></div><div class="fc-meta"><b class="fc-name"></b><span class="fc-count"></span></div>' +
      '<div class="fc-actions"><button type="button" class="fc-add" aria-label="Add photos"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" class="fc-open">Open</button></div></div>';
    if (data.pinned) el.classList.add('pinned');
    (targetLayer || layer).appendChild(el);
    giveItemId(el, data.linkId);
    if (data.rot) btSetRot(el, data.rot);
    el.querySelector('.fc-open').addEventListener('click', function(e) { e.stopPropagation(); openFolderView(el.dataset.linkId); });
    el.querySelector('.fc-add').addEventListener('click', function(e) { e.stopPropagation(); phAddMenu(e.currentTarget, el.dataset.linkId); });
    el.addEventListener('dblclick', function(e) { e.stopPropagation(); openFolderView(el.dataset.linkId); });
    el.addEventListener('dragover', function(e) { if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.items || [], function(it) { return it.kind === 'file'; })) { e.preventDefault(); e.stopPropagation(); el.classList.add('drop-on'); } });
    el.addEventListener('dragleave', function() { el.classList.remove('drop-on'); });
    el.addEventListener('drop', function(e) {
      el.classList.remove('drop-on');
      var files = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function(f) { return /^image\//.test(f.type); });
      if (!files.length) return;
      e.preventDefault(); e.stopPropagation();
      folderAddFiles(el.dataset.linkId, files);
    });
    if (window.ResizeObserver) {
      var first = true, ro = new ResizeObserver(function() { if (first) { first = false; return; } saveWorkspace(); });
      ro.observe(el);
      el.__cleanupListeners = function() { ro.disconnect(); };
    }
    folderRender(el);
    return el;
  }
  function folderRender(el) {
    if (el.__nb) { nbChanged(el.dataset.linkId, true); return; }
    var f = el.__folder;
    el.querySelector('.fc-name').textContent = f.name;
    el.querySelector('.fc-count').textContent = f.photos.length ? f.photos.length + (f.photos.length === 1 ? ' photo' : ' photos') : 'Empty · drop photos here';
    var mo = el.querySelector('.fc-mosaic'), shown = phSortList(f.photos, f.sort).slice(0, 4);
    mo.className = 'fc-mosaic n' + shown.length;
    var key = shown.map(function(p) { return p.id; }).join(',');
    if (mo.dataset.key === key) return;
    mo.dataset.key = key;
    mo.innerHTML = '';
    if (!shown.length) { mo.innerHTML = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="6" y="10" width="36" height="28" rx="5" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="17" cy="20" r="3.5" fill="currentColor"/><path d="M8 34l10-9 7 6 6-5 9 8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>'; return; }
    shown.forEach(function(p) { var im = document.createElement('img'); im.alt = ''; im.draggable = false; im.decoding = 'async'; phShowInto(im, p.id, false); mo.appendChild(im); });
  }
  function folderRefreshBadges() { if (fv.open) fvRender(); }
  function folderEl(id) { if (!id) return null; return nbPhotoProxy(id) || layer.querySelector('.folder-card[data-link-id="' + id + '"]'); }
  function folderChange(id, fn) {
    var el = folderEl(id); if (!el) return;
    fn(el.__folder);
    folderRender(el);
    saveWorkspace();
    if (fv.open && fv.id === id) fvRender();
  }
  function folderAllOnBoard() {
    if (NB.ready) return NB.blocks.filter(function(b) { return b.t === 'photos'; }).map(function(b) { var pg = nbPage(b.pg); return { id: b.id, name: (b.name || 'Photos') + (pg ? ' · ' + (pg.title || 'Untitled page') : ''), n: (b.photos || []).length }; });
    return Array.prototype.map.call(layer.querySelectorAll('.folder-card'), function(el) { return { id: el.dataset.linkId, name: el.__folder.name, n: el.__folder.photos.length }; })
      .sort(function(a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); });
  }
  function newFolder(name, at) {
    if (NB.ready) { var nbBl = nbInsert('photos', nbLastId(), { name: name }); return nbPhotoProxy(nbBl.id); }
    var el = createFolder(Object.assign({ name: name }, at || {}), layer);
    document.getElementById('hint').style.display = 'none';
    saveWorkspace();
    return el;
  }

  /* ----- adding photos ----- */
  var phPicker = document.createElement('input'); phPicker.type = 'file'; phPicker.accept = 'image/*'; phPicker.multiple = true; phPicker.hidden = true;
  var phCamera = document.createElement('input'); phCamera.type = 'file'; phCamera.accept = 'image/*'; phCamera.setAttribute('capture', 'environment'); phCamera.hidden = true;
  var phFiles = document.createElement('input'); phFiles.type = 'file'; phFiles.multiple = true; phFiles.hidden = true; phFiles.accept = 'image/*,application/pdf,.pdf';
  document.body.appendChild(phPicker); document.body.appendChild(phCamera); document.body.appendChild(phFiles);
  var phTarget = null;
  /* how: 'cam' (true), 'files', or the gallery */
  function folderPickPhotos(id, how) {
    phTarget = id;
    var inp = (how === true || how === 'cam') ? phCamera : how === 'files' ? phFiles : phPicker;
    inp.value = '';
    inp.click();
  }
  var PH_IMG_RE = /\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i;
  /* one "Add photos" for everything: + opens the system picker straight away. On iPhone that
     sheet already offers Photo Library, Take Photo and Choose File, so our own menu in front of it
     only added a second list of the same choices. */
  function phAddMenu(anchor, id) { folderPickPhotos(id, 'files'); }
  window.NotesinoPhotoMenu = phAddMenu;
  [phPicker, phCamera, phFiles].forEach(function(inp) {
    inp.addEventListener('change', function() {
      var files = Array.prototype.slice.call(inp.files || []), pdfs = [];
      if (inp === phFiles) {
        pdfs = files.filter(function(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); });
        files = files.filter(function(f) { return /^image\//.test(f.type) || PH_IMG_RE.test(f.name); });
      }
      if (pdfs.length && NB.ready && nbBlock(phTarget)) filesAddPdfs(phTarget, pdfs);
      if (!files.length) { if (inp === phFiles && !pdfs.length && inp.files && inp.files.length) showToast('Pick a photo, picture or PDF'); return; }
      var id = phTarget;
      if (!folderEl(id)) { var el = newFolder(folderNameForNow()); id = el.dataset.linkId; openFolderView(id); }
      folderAddFiles(id, files);
    });
  });
  function folderNameForNow() { var d = new Date(); return 'Photos ' + d.getDate() + '.' + (d.getMonth() + 1) + '.'; }
  async function folderAddFiles(id, files) {
    var me = folderMe(), b = activeBoard(), room = b && b.room ? b.room.id : '';
    var done = 0, failed = 0;
    fvProgress(0, files.length);
    for (var i = 0; i < files.length; i++) {
      try {
        var prep = await phPrepare(files[i]);
        var pid = phNewId();
        await phPut({ id: pid, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: room });
        var item = { id: pid, name: phDefaultName(files[i], i, files.length), at: Date.now(), w: prep.w, h: prep.h };
        if (me.by) { item.by = me.by; item.byName = me.name; }
        folderChange(id, function(f) { f.photos.push(item); });
        done++;
      } catch (e) { failed++; }
      fvProgress(done + failed, files.length);
    }
    fvProgress(-1);
    showToast(done ? 'Added ' + done + (done === 1 ? ' photo' : ' photos') + (failed ? ' · ' + failed + ' could not be read' : '') : 'Those files could not be read as photos');
    if (!phRelay()) showToast('Saved on this device. Sign in with Google to back them up.');
    phFlush();
  }

  /* ----- the gallery ----- */
  var fv = { open: false, id: null, select: false, picked: {} };
  var fvEl = document.createElement('div');
  fvEl.className = 'fv-sheet'; fvEl.hidden = true;
  fvEl.setAttribute('role', 'dialog'); fvEl.setAttribute('aria-modal', 'true'); fvEl.setAttribute('aria-label', 'Folder');
  fvEl.innerHTML =
    '<header class="fv-head"><button type="button" class="fv-back" aria-label="Back to the board"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
    '<input class="fv-name" aria-label="Folder name" maxlength="60"><button type="button" class="fv-selbtn">Select</button></header>' +
    '<div class="fv-bar"><span class="fv-count"></span><label class="fv-sortl">Sort <select class="fv-sort"><option value="az">Name A–Z</option><option value="za">Name Z–A</option><option value="new">Newest</option><option value="old">Oldest</option></select></label></div>' +
    '<div class="fv-note" hidden></div><div class="fv-progress" hidden><i></i><span></span></div>' +
    '<div class="fv-grid"></div>' +
    '<footer class="fv-foot">' +
    '<button type="button" class="fv-addp"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Add photos</button></footer>' +
    '<footer class="fv-selfoot" hidden><span class="fv-picked"></span><button type="button" class="fv-move">Move to…</button><button type="button" class="fv-del">Delete</button></footer>';
  document.body.appendChild(fvEl);
  var fvGrid = fvEl.querySelector('.fv-grid'), fvName = fvEl.querySelector('.fv-name'), fvSort = fvEl.querySelector('.fv-sort');

  function openFolderView(id, photoId) {
    if (!folderEl(id)) return;
    fv.open = true; fv.id = id; fv.select = false; fv.picked = {};
    fvEl.hidden = false;
    document.body.classList.add('fv-on');
    fvRender();
    requestAnimationFrame(function() { fvEl.classList.add('in'); });
    if (photoId) openViewer(id, photoId);
    phFlush();
  }
  function closeFolderView() {
    if (!fv.open) return;
    fv.open = false;
    fvEl.classList.remove('in');
    document.body.classList.remove('fv-on');
    setTimeout(function() { if (!fv.open) fvEl.hidden = true; }, 220);
  }
  function fvPhotos() { var el = folderEl(fv.id); return el ? phSortList(el.__folder.photos, el.__folder.sort) : []; }
  async function fvRender() {
    var el = folderEl(fv.id);
    if (!el) { closeFolderView(); closeViewer(); return; }
    var f = el.__folder, list = fvPhotos(), pend = {};
    (await phPending()).forEach(function(r) { pend[r.id] = 1; });
    if (document.activeElement !== fvName) fvName.value = f.name;
    fvSort.value = f.sort || 'az';
    fvEl.querySelector('.fv-count').textContent = list.length + (list.length === 1 ? ' photo' : ' photos');
    var note = fvEl.querySelector('.fv-note'), b = activeBoard();
    note.hidden = !!(phRelay() && !(b && b.room && !b.room.mine));
    note.textContent = !phRelay() ? 'Photos are saved on this device. Sign in with Google to back them up and see them everywhere.' : 'Shared board: you can add, rename and move photos. Only the owner can delete.';
    fvEl.classList.toggle('selecting', fv.select);
    fvEl.querySelector('.fv-selbtn').textContent = fv.select ? 'Done' : 'Select';
    fvEl.querySelector('.fv-foot').hidden = fv.select;
    fvEl.querySelector('.fv-selfoot').hidden = !fv.select;
    var n = Object.keys(fv.picked).length;
    fvEl.querySelector('.fv-picked').textContent = n ? n + ' selected' : 'Tap photos to select';
    fvEl.querySelector('.fv-move').disabled = !n;
    var delBtn = fvEl.querySelector('.fv-del'); delBtn.hidden = !folderCanDelete(); delBtn.disabled = !n;
    var keep = {};
    Array.prototype.forEach.call(fvGrid.children, function(t) { keep[t.dataset.id] = t; });
    fvGrid.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('div'); empty.className = 'fv-empty';
      empty.innerHTML = '<b>No photos yet</b><span>Add photos of notes, worksheets or the board. Pick several at once.</span>';
      fvGrid.appendChild(empty);
    }
    list.forEach(function(p) {
      var t = keep[p.id];
      if (!t) {
        t = document.createElement('button'); t.type = 'button'; t.className = 'fv-tile'; t.dataset.id = p.id;
        t.innerHTML = '<span class="fv-img"><img alt="" draggable="false" decoding="async"></span><span class="fv-cap"></span><span class="fv-tick" aria-hidden="true"></span><span class="fv-up" title="Waiting to upload" aria-hidden="true"></span>';
        phShowInto(t.querySelector('img'), p.id, false);
      }
      t.querySelector('.fv-cap').textContent = p.name;
      t.setAttribute('aria-label', p.name);
      t.classList.toggle('picked', !!fv.picked[p.id]);
      t.classList.toggle('pending', !!pend[p.id]);
      fvGrid.appendChild(t);
    });
  }
  function fvProgress(done, total) {
    var bar = fvEl.querySelector('.fv-progress');
    if (done < 0) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.querySelector('i').style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    bar.querySelector('span').textContent = 'Adding ' + Math.min(total, done + 1) + ' of ' + total + '…';
  }
  fvEl.querySelector('.fv-back').addEventListener('click', closeFolderView);
  fvEl.querySelector('.fv-addp').addEventListener('click', function(e) { phAddMenu(e.currentTarget, fv.id); });
  fvEl.querySelector('.fv-selbtn').addEventListener('click', function() { fv.select = !fv.select; fv.picked = {}; fvRender(); });
  fvSort.addEventListener('change', function() { folderChange(fv.id, function(f) { f.sort = fvSort.value; }); });
  fvName.addEventListener('change', function() { var v = fvName.value.trim().slice(0, 60); if (v) folderChange(fv.id, function(f) { f.name = v; }); else fvRender(); });
  fvName.addEventListener('keydown', function(e) { if (e.key === 'Enter') fvName.blur(); });
  fvGrid.addEventListener('click', function(e) {
    var t = e.target.closest('.fv-tile'); if (!t) return;
    if (fv.select) { if (fv.picked[t.dataset.id]) delete fv.picked[t.dataset.id]; else fv.picked[t.dataset.id] = 1; fvRender(); return; }
    openViewer(fv.id, t.dataset.id);
  });
  fvEl.querySelector('.fv-move').addEventListener('click', function() { folderMoveDialog(fv.id, Object.keys(fv.picked), function() { fv.select = false; fv.picked = {}; fvRender(); }); });
  fvEl.querySelector('.fv-del').addEventListener('click', function() {
    var ids = Object.keys(fv.picked);
    if (!ids.length || !folderCanDelete()) return;
    folderRemovePhotos(fv.id, ids);
    fv.select = false; fv.picked = {}; fvRender();
  });
  function folderRemovePhotos(id, ids) {
    var set = {}; ids.forEach(function(x) { set[x] = 1; });
    folderChange(id, function(f) { f.photos = f.photos.filter(function(p) { return !set[p.id]; }); });
    phQueueDelete(ids);
    showToast(ids.length === 1 ? 'Photo deleted' : ids.length + ' photos deleted', window.NotesinoUndo);
  }

  /* Move photos to another folder (or a new one) on this board. */
  var mvEl = document.createElement('div'); mvEl.className = 'fv-move-sheet'; mvEl.hidden = true;
  mvEl.innerHTML = '<div class="fv-move-card" role="dialog" aria-label="Move to folder"><h3>Move to</h3><div class="fv-move-list"></div><button type="button" class="fv-move-new">New folder…</button><button type="button" class="fv-move-cancel">Cancel</button></div>';
  document.body.appendChild(mvEl);
  function folderMoveDialog(fromId, ids, done) {
    if (!ids.length) return;
    var list = mvEl.querySelector('.fv-move-list'); list.innerHTML = '';
    var finish = function(toId) { mvEl.hidden = true; if (toId) folderMovePhotos(fromId, toId, ids); if (done) done(); };
    folderAllOnBoard().forEach(function(f) {
      if (f.id === fromId) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'fv-move-item';
      b.innerHTML = '<span class="fv-move-ico"></span><b></b><span></span>';
      b.querySelector('b').textContent = f.name; b.querySelector('span:last-child').textContent = f.n + (f.n === 1 ? ' photo' : ' photos');
      b.addEventListener('click', function() { finish(f.id); });
      list.appendChild(b);
    });
    if (!list.children.length) list.innerHTML = '<p class="fv-move-none">No other folders on this board yet.</p>';
    mvEl.querySelector('.fv-move-new').onclick = function() {
      var name = window.prompt('Name of the new folder', '');
      if (!name || !name.trim()) return;
      var src = folderEl(fromId);
      var at = src ? { x: (parseFloat(src.style.left) || 0) + src.offsetWidth + 24, y: parseFloat(src.style.top) || 0 } : null;
      finish(newFolder(name.trim().slice(0, 60), at).dataset.linkId);
    };
    mvEl.querySelector('.fv-move-cancel').onclick = function() { finish(null); };
    mvEl.hidden = false;
  }
  mvEl.addEventListener('click', function(e) { if (e.target === mvEl) mvEl.hidden = true; });
  function folderMovePhotos(fromId, toId, ids) {
    var a = folderEl(fromId), b = folderEl(toId); if (!a || !b) return;
    var set = {}; ids.forEach(function(x) { set[x] = 1; });
    var moving = a.__folder.photos.filter(function(p) { return set[p.id]; });
    a.__folder.photos = a.__folder.photos.filter(function(p) { return !set[p.id]; });
    b.__folder.photos = b.__folder.photos.concat(moving);
    folderRender(a); folderRender(b);
    saveWorkspace();
    if (fv.open) fvRender();
    showToast('Moved ' + moving.length + (moving.length === 1 ? ' photo' : ' photos') + ' to ' + b.__folder.name);
  }

  /* ----- the full-screen viewer ----- */
  var vw = { open: false, folder: null, list: [], i: 0, z: 1, x: 0, y: 0 };
  var vwEl = document.createElement('div');
  vwEl.className = 'pv'; vwEl.hidden = true;
  vwEl.setAttribute('role', 'dialog'); vwEl.setAttribute('aria-modal', 'true'); vwEl.setAttribute('aria-label', 'Photo');
  vwEl.innerHTML =
    '<div class="pv-track"></div>' +
    '<header class="pv-top"><button type="button" class="pv-close" aria-label="Close"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="pv-title"><b class="pv-name"></b><span class="pv-sub"></span></div><span class="pv-idx"></span></header>' +
    '<button type="button" class="pv-nav pv-prev" aria-label="Previous photo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
    '<button type="button" class="pv-nav pv-next" aria-label="Next photo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>' +
    '<footer class="pv-bot"><button type="button" class="pv-del" aria-label="Delete photo" title="Delete photo"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5a2 2 0 0 0 2 1.5h6a2 2 0 0 0 2-1.5L18 7M9 7V4.5h6V7"/></svg></button></footer>';
  document.body.appendChild(vwEl);
  var vwTrack = vwEl.querySelector('.pv-track');

  function openViewer(folderId, photoId) {
    var el = folderEl(folderId); if (!el) return;
    if (window.NotesinoHideFmt) window.NotesinoHideFmt();
    vw.open = true; vw.folder = folderId;
    vw.list = phSortList(el.__folder.photos, el.__folder.sort);
    vw.i = Math.max(0, vw.list.findIndex(function(p) { return p.id === photoId; }));
    vwBuild();
    vwEl.hidden = false;
    requestAnimationFrame(function() { vwEl.classList.add('in'); vwGo(vw.i, true); });
  }
  function closeViewer() {
    if (!vw.open) return;
    vw.open = false; vwSendView();
    vwEl.classList.remove('in');
    setTimeout(function() { if (!vw.open) { vwEl.hidden = true; vwTrack.innerHTML = ''; } }, 200);
  }
  function vwBuild() {
    vwTrack.innerHTML = '';
    vw.list.forEach(function(p, i) {
      var s = document.createElement('div'); s.className = 'pv-slide'; s.dataset.i = i; s.dataset.id = p.id;
      var im = document.createElement('img'); im.alt = p.name; im.draggable = false;
      s.appendChild(im); vwTrack.appendChild(s);
    });
    vwBar();
  }
  function vwLoad(i) {
    [i - 1, i, i + 1].forEach(function(k) {
      var s = vwTrack.children[k]; if (!s || s.dataset.loaded) return;
      s.dataset.loaded = '1';
      var im = s.querySelector('img'), id = vw.list[k].id;
      phShowInto(im, id, 'thumb');
      phURL(id, 'mid').then(function(u) { if (u && im.dataset.ph === id && !im.dataset.full) im.src = u; });
    });
  }
  function vwGo(i, instant) {
    i = Math.max(0, Math.min(vw.list.length - 1, i));
    vwZoom(1, 0, 0);
    vp.pts = {}; vp.start = null; vp.lastTap = 0;
    if (i !== vw.i) vw.moving = Date.now();
    vw.i = i;
    vwPlace(instant);
    vwLoad(i); vwBar(); vwSendView();
    if (window.NotesinoPaintViews) window.NotesinoPaintViews();
  }
  /* 1.80 carousel: the photo in the middle, its neighbours small and faded at the sides */
  function vwPlace(instant) {
    vwTrack.classList.toggle('instant', !!instant);
    Array.prototype.forEach.call(vwTrack.children, function(s, k) {
      var d = k - vw.i; s.dataset.pos = d === 0 ? 'cur' : d === -1 ? 'prev' : d === 1 ? 'next' : d < 0 ? 'far-prev' : 'far-next';
      s.style.transform = '';
    });
    if (instant) requestAnimationFrame(function() { vwTrack.classList.remove('instant'); });
  }
  function vwSendView() {
    try { if (live.status === 'on' && live.boardId === nbBoardIdNow()) liveSend({ t: 'view', b: vw.open ? (vw.folder || '') : '', i: vw.open && vw.list[vw.i] ? vw.list[vw.i].id : '' }); } catch (e) {}
  }
  function vwBar() {
    var p = vw.list[vw.i]; if (!p) return;
    vwEl.querySelector('.pv-name').textContent = nsPhotoName(p.name, p.at);
    var d = p.at ? new Date(p.at) : null;
    vwEl.querySelector('.pv-sub').textContent = [p.byName ? 'Added by ' + p.byName : '', d ? d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() : ''].filter(Boolean).join(' · ');
    vwEl.querySelector('.pv-idx').textContent = (vw.i + 1) + ' / ' + vw.list.length;
    vwEl.querySelector('.pv-prev').disabled = vw.i === 0;
    vwEl.querySelector('.pv-next').disabled = vw.i >= vw.list.length - 1;
    vwEl.querySelector('.pv-del').hidden = !folderCanDelete();
  }
  /* 1.9: the faded neighbours are only a preview: they cannot be tapped, the arrows (or a swipe) move */
  function vwImg() { var s = vwTrack.children[vw.i]; return s && s.querySelector('img'); }
  function vwZoom(z, x, y) {
    var im = vwImg(); vw.z = z; vw.x = x; vw.y = y;
    if (im) im.style.transform = z === 1 ? '' : 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')';
    if (im && z > 1.2 && !im.dataset.full && vw.list[vw.i]) {
      im.dataset.full = '1';
      var fid = vw.list[vw.i].id;
      phURL(fid, 'full').then(function(u) { if (u && im.dataset.ph === fid) im.src = u; });
    }
    vwEl.classList.toggle('zoomed', z > 1);
  }
  /* pinch and double-tap zoom; one finger pans a zoomed photo */
  /* 1.82: only a short, still touch is a tap (two quick swipes used to count as a double-tap and zoom in),
     a fresh first finger forgets pointers whose "up" never arrived, and a swipe that starts while the last
     one is still sliding waits for it instead of stacking */
  var vp = { pts: {}, start: null, lastTap: 0, lastTapX: 0, lastTapY: 0, downAt: 0, downX: 0, downY: 0, moved: false };
  vwTrack.addEventListener('pointerdown', function(e) {
    if (e.isPrimary) vp.pts = {};
    if (e.isPrimary) { vp.downAt = Date.now(); vp.downX = e.clientX; vp.downY = e.clientY; vp.moved = false; }
    vp.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(vp.pts);
    if (ids.length === 2) {
      var a = vp.pts[ids[0]], b = vp.pts[ids[1]];
      vp.start = { d: Math.hypot(b.x - a.x, b.y - a.y), z: vw.z, x: vw.x, y: vw.y, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    } else if (ids.length === 1 && vw.z > 1) {
      vp.start = { pan: true, px: e.clientX, py: e.clientY, x: vw.x, y: vw.y };
      try { vwTrack.setPointerCapture(e.pointerId); } catch (err) {}
    } else if (ids.length === 1) {
      vp.start = { swipe: true, px: e.clientX, py: e.clientY };
      vw.drag = false;
    }
  });
  vwTrack.addEventListener('pointermove', function(e) {
    if (!vp.pts[e.pointerId]) return;
    vp.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Math.abs(e.clientX - vp.downX) > 10 || Math.abs(e.clientY - vp.downY) > 10) vp.moved = true;
    var ids = Object.keys(vp.pts);
    if (ids.length === 2 && vp.start && vp.start.d) {
      var a = vp.pts[ids[0]], b = vp.pts[ids[1]];
      var z = Math.max(1, Math.min(6, vp.start.z * Math.hypot(b.x - a.x, b.y - a.y) / vp.start.d));
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      vwZoom(z, z === 1 ? 0 : vp.start.x + (mx - vp.start.mx), z === 1 ? 0 : vp.start.y + (my - vp.start.my));
      e.preventDefault();
    } else if (vp.start && vp.start.pan) {
      vwZoom(vw.z, vp.start.x + e.clientX - vp.start.px, vp.start.y + e.clientY - vp.start.py);
      e.preventDefault();
    } else if (vp.start && vp.start.swipe && Date.now() - (vw.moving || 0) > 220) {
      var dx = e.clientX - vp.start.px;
      if (Math.abs(dx) > 6) { vw.drag = true; vwTrack.classList.add('instant'); var cs = vwTrack.children[vw.i]; if (cs) cs.style.transform = 'translateX(' + dx + 'px)'; }
    }
  });
  function vpEnd(e) {
    var wasTap = e.isPrimary && !vp.moved && Date.now() - vp.downAt < 250 && Object.keys(vp.pts).length <= 1;
    if (vp.start && vp.start.swipe && vw.drag) {
      var dx = e.clientX - vp.start.px; vwTrack.classList.remove('instant');
      if (dx < -60 && vw.i < vw.list.length - 1) vwGo(vw.i + 1); else if (dx > 60 && vw.i > 0) vwGo(vw.i - 1); else vwPlace(false);
      setTimeout(function() { vw.drag = false; }, 50);
      wasTap = false;
    } else if (vp.start && vp.start.pan && vw.z > 1 && e.type === 'pointerup') {
      /* zoomed and pushed past the edge of the photo: the next photo, like a photo app */
      var im = vwImg(), r = im && im.getBoundingClientRect(), dxp = e.clientX - vp.start.px;
      if (r && Math.abs(dxp) > 80 && ((dxp < 0 && r.right < window.innerWidth - 40 && vw.i < vw.list.length - 1) || (dxp > 0 && r.left > 40 && vw.i > 0))) vwGo(vw.i + (dxp < 0 ? 1 : -1));
    }
    delete vp.pts[e.pointerId];
    if (Object.keys(vp.pts).length < 2 && vp.start && vp.start.d) vp.start = null;
    if (!Object.keys(vp.pts).length) {
      vp.start = null;
      if (e.type === 'pointerup' && e.pointerType !== 'mouse' && wasTap) {
        var now = Date.now();
        if (now - vp.lastTap < 300 && Math.abs(e.clientX - vp.lastTapX) < 30 && Math.abs(e.clientY - vp.lastTapY) < 30) { vp.lastTap = 0; vwDoubleTap(e); }
        else { vp.lastTap = now; vp.lastTapX = e.clientX; vp.lastTapY = e.clientY; }
      } else if (!wasTap) vp.lastTap = 0;
    }
  }
  vwTrack.addEventListener('pointerup', vpEnd);
  vwTrack.addEventListener('pointercancel', vpEnd);
  vwTrack.addEventListener('dblclick', vwDoubleTap);
  function vwDoubleTap(e) {
    /* only the photo in the middle zooms, and never from clicks that were really "next, next" on the arrows */
    if (Date.now() - (vw.moving || 0) < 600) return;
    var sl = vwTrack.children[vw.i], sr = sl && sl.getBoundingClientRect();
    if (!sr || e.clientX < sr.left || e.clientX > sr.right || e.clientY < sr.top || e.clientY > sr.bottom) return;
    if (vw.z > 1) { vwZoom(1, 0, 0); return; }
    vwZoomAt(2.5, e.clientX, e.clientY);
  }
  function vwZoomAt(z, px, py) {
    z = Math.max(1, Math.min(6, z));
    if (z === 1) { vwZoom(1, 0, 0); return; }
    var r = vwTrack.getBoundingClientRect(), cx = px - r.left - r.width / 2, cy = py - r.top - r.height / 2, k = z / vw.z;
    vwZoom(z, cx - k * (cx - vw.x), cy - k * (cy - vw.y));
  }
  vwTrack.addEventListener('wheel', function(e) {
    e.preventDefault();
    vwZoomAt(vw.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
  }, { passive: false });
  vwEl.querySelector('.pv-close').addEventListener('click', closeViewer);
  vwEl.querySelector('.pv-prev').addEventListener('click', function() { vwGo(vw.i - 1); });
  vwEl.querySelector('.pv-next').addEventListener('click', function() { vwGo(vw.i + 1); });
  ['.pv-prev', '.pv-next'].forEach(function(q) { vwEl.querySelector(q).addEventListener('dblclick', function(e) { e.preventDefault(); e.stopPropagation(); }); });
  /* tap the name to rename it right there */
  vwEl.querySelector('.pv-name').addEventListener('click', function() {
    var p = vw.list[vw.i], nameEl = this; if (!p || document.body.classList.contains('nb-ro') || nameEl.querySelector('input')) return;
    var inp = document.createElement('input'); inp.className = 'pv-rename-inp'; inp.value = p.name || ''; inp.maxLength = 80; inp.setAttribute('aria-label', 'Photo name');
    nameEl.textContent = ''; nameEl.appendChild(inp); inp.focus(); inp.select();
    var done = false, finish = function(save) {
      if (done) return; done = true;
      var name = inp.value.trim().slice(0, 80);
      if (save && name && name !== p.name) { folderChange(vw.folder, function(f) { f.photos.forEach(function(q) { if (q.id === p.id) q.name = name; }); }); p.name = name; }
      vwBar();
    };
    inp.addEventListener('keydown', function(e) { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', function() { finish(true); });
  });
  vwEl.querySelector('.pv-del').addEventListener('click', function() {
    var p = vw.list[vw.i]; if (!p || !folderCanDelete()) return;
    folderRemovePhotos(vw.folder, [p.id]);
    vwRefresh();
  });
  function vwRefresh() {
    var el = folderEl(vw.folder); if (!el) { closeViewer(); return; }
    var cur = vw.list[vw.i] && vw.list[vw.i].id;
    vw.list = phSortList(el.__folder.photos, el.__folder.sort);
    if (!vw.list.length) { closeViewer(); return; }
    var i = vw.list.findIndex(function(p) { return p.id === cur; });
    vwBuild(); vwGo(i < 0 ? Math.min(vw.i, vw.list.length - 1) : i, true);
  }
  document.addEventListener('keydown', function(e) {
    if (vw.open) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeViewer(); }
      else if (e.key === 'ArrowLeft') vwGo(vw.i - 1);
      else if (e.key === 'ArrowRight') vwGo(vw.i + 1);
      return;
    }
    if (fv.open && e.key === 'Escape' && document.activeElement !== fvName) { e.preventDefault(); e.stopPropagation(); if (!mvEl.hidden) mvEl.hidden = true; else closeFolderView(); }
  }, true);

  /* someone on a shared board changed a folder: keep open views current */
  function folderAfterRemote() {
    if (fv.open) fvRender();
    if (vw.open) vwRefresh();
  }

  /* add menu */
  document.getElementById('addFolder').addEventListener('click', function() {
    addMenu.classList.remove('open');
    var name = window.prompt('Folder name', 'New folder');
    if (name === null) return;
    var el = newFolder((name.trim() || 'New folder').slice(0, 60));
    btSelect(el);
  });
  document.getElementById('addPhotos').addEventListener('click', function() {
    addMenu.classList.remove('open');
    var sel = bt.sel && bt.sel.classList.contains('folder-card') ? bt.sel.dataset.linkId : null;
    folderPickPhotos(sel, false);
  });

  /* ---------- Free-floating video (Insert Media — video branch) ----------
     A video needs its own native <video controls> UI to stay reachable
     for play/pause/seek/volume, so unlike free-image (which is draggable
     everywhere), this has a dedicated header strip to grab — same
     drag/resize machinery as notes/tables (makeDraggable/makeResizable). */
  function createFreeVideo(data) {
    var fv = document.createElement('div');
    fv.className = 'free-video';
    var defaultPos = screenToCanvas(window.innerWidth / 2 - 110, window.innerHeight / 2 - 90);
    var x = (data && data.x !== undefined) ? data.x : defaultPos.x;
    var y = (data && data.y !== undefined) ? data.y : defaultPos.y;
    fv.style.left = x + 'px';
    fv.style.top = y + 'px';
    fv.style.width = ((data && data.w) || 220) + 'px';
    fv.style.height = ((data && data.h) || 160) + 'px';
    fv.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'fv-head';
    var grip = document.createElement('div');
    grip.className = 'fv-grip';
    head.appendChild(grip);

    var closeBtn = document.createElement('button');
    closeBtn.className = 'fv-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove video');
    closeBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (fv.__cleanupListeners) fv.__cleanupListeners();
      fv.remove();
      saveWorkspace();
    });
    head.appendChild(closeBtn);
    fv.appendChild(head);

    var vidClip = document.createElement('div');
    vidClip.className = 'fv-clip';
    var video = document.createElement('video');
    video.src = data.src;
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    vidClip.appendChild(video);
    fv.appendChild(vidClip);


    var fvResizeHandle = document.createElement('div');
    fvResizeHandle.className = 'resize-handle';
    fv.appendChild(fvResizeHandle);

    layer.appendChild(fv);
    giveItemId(fv, data && data.linkId);
    makeDraggable(fv, head);
    makeResizable(fv, fvResizeHandle, 160, 120);
    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(fv);
      fv.__cleanupListeners = function() { ro.disconnect(); };
    }
    return fv;
  }

  /* ---------- Drag & drop overlay (images and videos - "Insert Media") ---------- */
  var dropOverlay = document.getElementById('dropOverlay');
  var mediaFileInput = document.getElementById('mediaFileInput');
  var dragCounter = 0;
  /* Everything is stored inline (data URLs, in localStorage/live-room
     sync) rather than uploaded anywhere, so there's no hard cap - just a
     friendly heads-up past a size where that storage tends to get iffy. */
  var MEDIA_WARN_BYTES = 20 * 1024 * 1024;


  document.getElementById('undoBtn').addEventListener('click', function() { performUndo(); });
  document.getElementById('redoBtn').addEventListener('click', function() { performRedo(); });
  document.getElementById('zoomFitBtn').addEventListener('click', function() { zoomToFitCanvas(); });

  /* ---------- Search ----------
     Searches everything text-bearing — notes, tables, text lines,
     timetable cells, subject quick notes — and jumps to whichever result
     you pick: canvas instances get centered and briefly highlighted;
     timetable/subject results switch tabs (and open the Subject Notes
     panel) first. */
  var searchWrap = document.getElementById('searchWrap');
  var searchBtn = document.getElementById('searchBtn');
  var searchPanel = document.getElementById('searchPanel');
  var searchInput = document.getElementById('searchInput');
  var searchResultsEl = document.getElementById('searchResults');

  function stripTagsForSearch(html) {
    var scratch = document.createElement('div');
    scratch.innerHTML = html || '';
    return scratch.textContent || '';
  }

  function escapeHtmlForSearch(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function makeSearchSnippet(text, query) {
    text = text.replace(/\s+/g, ' ').trim();
    var idx = text.toLowerCase().indexOf(query);
    if (idx === -1) return escapeHtmlForSearch(text.slice(0, 60));
    var start = Math.max(0, idx - 18);
    var end = Math.min(text.length, idx + query.length + 34);
    var snippet = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
    var esc = escapeHtmlForSearch(snippet);
    var reIdx = esc.toLowerCase().indexOf(query.toLowerCase());
    if (reIdx !== -1) {
      esc = esc.slice(0, reIdx) + '<b>' + esc.slice(reIdx, reIdx + query.length) + '</b>' + esc.slice(reIdx + query.length);
    }
    return esc;
  }

  function highlightAfterJump(el) {
    el.classList.remove('search-highlight');
    void el.offsetWidth; /* restart the animation if it's already mid-pulse */
    el.classList.add('search-highlight');
    setTimeout(function() { el.classList.remove('search-highlight'); }, 1700);
  }

  function jumpToCanvasEl(el) {
    var vpW = canvasViewport.clientWidth;
    var vpH = canvasViewport.clientHeight;
    var targetZoom = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, canvasZoom < 0.5 ? 1 : canvasZoom));
    var centerX = el.offsetLeft + el.offsetWidth / 2;
    var centerY = el.offsetTop + el.offsetHeight / 2;
    canvasZoom = targetZoom;
    canvasPanX = vpW / 2 - centerX * targetZoom;
    canvasPanY = vpH / 2 - centerY * targetZoom;
    layer.style.transition = 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)';
    applyCanvasTransform();
    canvasSaveViewDebounced();
    setTimeout(function() { layer.style.transition = ''; }, 380);
    setTimeout(function() { highlightAfterJump(el); }, 200);
  }

  function jumpToTimetableCell(key, week) {
    openSectionWindow('timetable');
    if (week && timetable.rotation.enabled && week !== ttViewWeek) {
      setViewWeek(week);
    }
    setTimeout(function() {
      var cellEl = ttCellEls[key];
      if (!cellEl) return;
      cellEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      setTimeout(function() { highlightAfterJump(cellEl); }, 250);
    }, 50);
  }

  function jumpToSubject(id) {
    openSectionWindow('timetable');
  }

  function runSearch(rawQuery) {
    var query = rawQuery.trim().toLowerCase();
    searchResultsEl.innerHTML = '';
    if (!query) return;

    var matches = [];

    layer.querySelectorAll('.note:not(.sticky-canvas-card):not(.table-card):not(.checklist-card)').forEach(function(n) {
      var body = n.querySelector('.note-text');
      var text = body ? body.textContent : '';
      if (text.toLowerCase().indexOf(query) !== -1) {
        matches.push({ kind: 'Note', snippet: makeSearchSnippet(text, query), action: function() { jumpToCanvasEl(n); } });
      }
    });

    layer.querySelectorAll('.checklist-card').forEach(function(n) {
      var text = Array.prototype.map.call(n.querySelectorAll('.checklist-text'), function(t) { return t.textContent; }).join(' · ');
      if (text.toLowerCase().indexOf(query) !== -1) {
        matches.push({ kind: 'Checklist', snippet: makeSearchSnippet(text, query), action: function() { jumpToCanvasEl(n); } });
      }
    });

    layer.querySelectorAll('.table-card').forEach(function(n) {
      var cells = n.querySelectorAll('.table-grid td');
      var hitText = null;
      Array.prototype.some.call(cells, function(td) {
        var t = td.textContent;
        if (t && t.toLowerCase().indexOf(query) !== -1) { hitText = t; return true; }
        return false;
      });
      if (hitText !== null) {
        matches.push({ kind: 'Table', snippet: makeSearchSnippet(hitText, query), action: function() { jumpToCanvasEl(n); } });
      }
    });

    layer.querySelectorAll('.text-line-wrap').forEach(function(wrap) {
      var el = wrap.querySelector('.text-line');
      var text = el ? el.textContent : '';
      if (text.toLowerCase().indexOf(query) !== -1) {
        matches.push({ kind: 'Text Line', snippet: makeSearchSnippet(text, query), action: function() { jumpToCanvasEl(wrap); } });
      }
    });

    nbSearch(query, matches);
    layer.querySelectorAll('.folder-card').forEach(function(fc) {
      var f = fc.__folder, fid = fc.dataset.linkId;
      if (f.name.toLowerCase().indexOf(query) !== -1) matches.push({ kind: 'Folder', snippet: makeSearchSnippet(f.name + ' · ' + f.photos.length + ' photos', query), action: function() { jumpToCanvasEl(fc); openFolderView(fid); } });
      f.photos.forEach(function(p) {
        if (String(p.name).toLowerCase().indexOf(query) !== -1) matches.push({ kind: 'Photo', snippet: makeSearchSnippet(p.name + ' · in ' + f.name, query), action: function() { openFolderView(fid, p.id); } });
      });
    });

    ['A', 'B'].forEach(function(week) {
      var cellsMap = ttCellsForWeek(week);
      if (week === 'B' && !timetable.rotation.enabled) return;
      Object.keys(cellsMap || {}).forEach(function(key) {
        var cell = cellsMap[key];
        if (!cell) return;
        var combined = [stripTagsForSearch(cell.subject), cell.room, cell.teacher].filter(Boolean).join(' · ');
        if (combined.toLowerCase().indexOf(query) !== -1) {
          var label = timetable.rotation.enabled ? ('Timetable (Week ' + week + ')') : 'Timetable';
          matches.push({ kind: label, snippet: makeSearchSnippet(combined, query), action: function() { jumpToTimetableCell(key, week); } });
        }
      });
    });

    subjects.forEach(function(s) {
      var combined = s.name + ' ' + stripTagsForSearch(subjectQuickNotes[s.id] || '');
      if (combined.toLowerCase().indexOf(query) !== -1) {
        matches.push({ kind: 'Subject', snippet: makeSearchSnippet(combined, query), action: function() { jumpToSubject(s.id); } });
      }
    });

    if (!matches.length) {
      var empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = 'No matches';
      searchResultsEl.appendChild(empty);
      return;
    }

    matches.slice(0, 30).forEach(function(m) {
      var item = document.createElement('button');
      item.className = 'add-menu-item search-result-item';
      item.innerHTML = '<span class="search-result-kind">' + m.kind + '</span>' + m.snippet;
      item.addEventListener('click', function() {
        searchPanel.classList.remove('open');
        m.action();
      });
      searchResultsEl.appendChild(item);
    });
  }

  searchBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    searchInput.focus();
  });

  searchInput.addEventListener('input', function() {
    runSearch(searchInput.value);
    searchPanel.classList.toggle('open', !!searchInput.value.trim());
  });
  searchInput.addEventListener('focus', function() {
    addMenu.classList.remove('open');
    moreMenu.classList.remove('open');
    if (searchInput.value.trim()) searchPanel.classList.add('open');
  });
  searchInput.addEventListener('pointerdown', function(e) { e.stopPropagation(); });

  document.addEventListener('pointerdown', function(e) {
    if (!e.target.closest('#searchWrap')) searchPanel.classList.remove('open');
  });

  function showOverlay() { dropOverlay.classList.add('show'); }
  function hideOverlay() { dropOverlay.classList.remove('show'); dragCounter = 0; }

  document.getElementById('addMedia').addEventListener('click', function() {
    /* Touch devices have no real drag-and-drop \u2014 go straight to the native
       photo/video picker (Photo Library, Take Photo/Video, Choose File on
       iOS; similar chooser on Android) instead of showing the drop
       overlay. */
    if (isTouchDevice) {
      mediaFileInput.click();
    } else {
      showOverlay();
    }
    addMenu.classList.remove('open');
  });

  document.getElementById('dropOverlayClose').addEventListener('click', function(e) {
    e.stopPropagation();
    hideOverlay();
  });

  dropOverlay.addEventListener('click', function(e) {
    if (e.target === dropOverlay) mediaFileInput.click();
  });
  dropOverlay.querySelector('.drop-overlay-box').addEventListener('click', function() {
    mediaFileInput.click();
  });

  /* Images become a free-image card (unchanged); videos become a
     free-video card with native <video controls>. Any other file type
     (accept="image/*,video/*" already steers pickers away from these,
     but a drag-and-drop drop can still bypass that) is ignored. */
  /* A photo put straight on the board is kept like folder photos: shrunk,
     saved on this device and uploaded, so everyone on a shared board sees it. */
  async function boardImageFromFile(file) {
    try {
      var prep = await phPrepare(file), id = phNewId(), b = activeBoard();
      await phPut({ id: id, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: b && b.room ? b.room.id : '' });
      var w = 260, h = Math.round(260 * prep.h / Math.max(1, prep.w));
      var pos = screenToCanvas(window.innerWidth / 2 - w / 2, window.innerHeight / 2 - h / 2);
      createFreeImage({ ph: id, x: pos.x, y: pos.y, w: w, h: h });
      document.getElementById('hint').style.display = 'none';
      saveWorkspace();
      phFlush();
    } catch (e) { showToast('That photo could not be read'); }
  }

  function handleMediaFile(file) {
    if (!file) return;
    var isImage = file.type.indexOf('image/') === 0;
    var isVideo = file.type.indexOf('video/') === 0;
    if (!isImage && !isVideo) return;

    if (file.size > MEDIA_WARN_BYTES) {
      window.alert('That ' + (isVideo ? 'video' : 'image') + ' is ' +
        Math.round(file.size / 1024 / 1024) + 'MB. Everything here is stored ' +
        'directly in the browser (and synced the same way if you\'re in a ' +
        'live room), so a file this large may fail to save or sync ' +
        'reliably \u2014 a shorter clip or smaller file tends to work better.');
    }

    var reader = new FileReader();
    reader.onload = function(ev) {
      var pos = screenToCanvas(
        window.innerWidth / 2 - (isVideo ? 110 : 90),
        window.innerHeight / 2 - 90
      );
      createFreeVideo({ src: ev.target.result, x: pos.x, y: pos.y });
      saveWorkspace();
    };
    if (isImage) { if (NB.ready) nbAddImagesToPage([file]); else boardImageFromFile(file); return; }
    reader.readAsDataURL(file);
  }

  mediaFileInput.addEventListener('change', function(e) {
    var file = e.target.files && e.target.files[0];
    handleMediaFile(file);
    hideOverlay();
    mediaFileInput.value = '';
  });

  ['dragenter'].forEach(function(evt) {
    document.addEventListener(evt, function(e) {
      if (isTouchDevice) return;
      if (!notesSubs.board.classList.contains('active')) return;
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1) {
        dragCounter++;
        showOverlay();
      }
    });
  });

  function folderAtPoint(x, y) {
    var pe = dropOverlay.style.pointerEvents; dropOverlay.style.pointerEvents = 'none';
    var hit = document.elementFromPoint(x, y);
    dropOverlay.style.pointerEvents = pe;
    return hit && hit.closest ? hit.closest('.folder-card') : null;
  }
  var dropFolderHi = null;
  document.addEventListener('dragover', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    e.preventDefault();
    var fc = folderAtPoint(e.clientX, e.clientY);
    if (fc !== dropFolderHi) { if (dropFolderHi) dropFolderHi.classList.remove('drop-on'); dropFolderHi = fc; if (fc) fc.classList.add('drop-on'); }
    dropOverlay.classList.toggle('over-folder', !!fc);
  });

  document.addEventListener('dragleave', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    dragCounter--;
    if (dragCounter <= 0) hideOverlay();
  });

  document.addEventListener('drop', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    e.preventDefault();
    if (dropFolderHi) { dropFolderHi.classList.remove('drop-on'); dropFolderHi = null; }
    dropOverlay.classList.remove('over-folder');
    var imgs = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function(f) { return /^image\//.test(f.type); });
    var fc = folderAtPoint(e.clientX, e.clientY);
    if (imgs.length && NB.ready) { hideOverlay(); nbAddImagesToPage(imgs); return; }
    if (imgs.length && (fc || imgs.length > 1)) {
      hideOverlay();
      if (!fc) { var at = screenToCanvas(e.clientX - 115, e.clientY - 100); fc = newFolder(folderNameForNow(), { x: at.x, y: at.y }); }
      folderAddFiles(fc.dataset.linkId, imgs);
      return;
    }
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    handleMediaFile(file);
    hideOverlay();
  });

  /* ---------- Item ids ----------
     Every board item carries a stable id (data-link-id) used for saving,
     undo, live sharing and selection. Lines connecting items were removed;
     connections saved by older versions stay in the board data unchanged. */
  var linkIdSeq = 0;
  function nextLinkId() { return 'x' + (++linkIdSeq) + Math.random().toString(36).slice(2, 10); }
  function giveItemId(el, existingId) { var id = existingId || nextLinkId(); el.dataset.linkId = id; return id; }

  /* ---------- Timetable ----------
     A weekly grid (days x periods) with subject/room/teacher per cell,
     a "mark free" toggle, and a live "now / next lesson" banner computed
     from the real clock. Pushed to the Android wrapper app (if present)
     via window.NotesinoNative so its home-screen widget can show today's
     schedule without re-implementing any of this natively. */
  var ttGrid = document.getElementById('ttGrid');
  var ttAddPeriodBtn = document.getElementById('ttAddPeriod');
  var ttRemovePeriodBtn = document.getElementById('ttRemovePeriod');
  var ttAddDayBtn = document.getElementById('ttAddDay');
  var ttRemoveDayBtn = document.getElementById('ttRemoveDay');
  var ttNextBanner = document.getElementById('ttNextBanner');
  var ttNextLabel = document.getElementById('ttNextLabel');
  var ttNextDetail = document.getElementById('ttNextDetail');

  var DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DAY_FULL_NAMES = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  var JS_DAY_TO_CODE = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var TIMETABLE_COLORS = ['#ffd6a5', '#a0e7e5', '#ffadad', '#caffbf', '#bdb2ff', '#fdffb6'];

  function defaultTimetable() {
    return {
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      periods: [
        { start: '08:00', end: '08:45' },
        { start: '08:55', end: '09:40' },
        { start: '09:50', end: '10:35' },
        { start: '10:55', end: '11:40' },
        { start: '11:50', end: '12:35' },
        { start: '12:45', end: '13:30' }
      ],
      cells: {},
      cellsB: {},
      rotation: { enabled: false, anchorDate: '' }
    };
  }

  var timetable = defaultTimetable();
  var ttCellEls = {};
  var ttCoverMap = {};
  var ttEditMode = false;
  var SETTINGS_KEY = 'notesino_settings_v1';
  var settings = { cursor: 'white', reduceMotion: false, defaultView: 'week', weekTags: true, calmMesh: true, msgReminders: true, cloudSync: true, startTab: 'today', appearance: null, profile: null, advent: null, shares: null, dash: null };
  try {
    var savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (savedSettings) {
      Object.keys(settings).forEach(function(k) { if (savedSettings[k] !== undefined) settings[k] = savedSettings[k]; });
    } else {
      settings.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (localStorage.getItem('notesino_tt_view_v1') === 'day') settings.defaultView = 'day';
    }
  } catch (err) {}
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (err) {} if (window.NotesinoSyncSoon) window.NotesinoSyncSoon(); }
  var ttViewMode = settings.defaultView === 'day' ? 'day' : 'week';
  var ttDayIdx = null;
  /* Which week the grid currently shows ('A' or 'B'); only meaningful when
     timetable.rotation.enabled. Reset to the real current week every time
     the Timetable window is opened. */
  var ttViewWeek = 'A';

  function normalizeTimetable(t) {
    var base = defaultTimetable();
    if (!t) return base;
    return {
      days: Array.isArray(t.days) && t.days.length ? t.days : base.days,
      periods: Array.isArray(t.periods) && t.periods.length ? t.periods : base.periods,
      cells: t.cells && typeof t.cells === 'object' ? t.cells : {},
      cellsB: t.cellsB && typeof t.cellsB === 'object' ? t.cellsB : {},
      rotation: {
        enabled: !!(t.rotation && t.rotation.enabled),
        anchorDate: (t.rotation && typeof t.rotation.anchorDate === 'string') ? t.rotation.anchorDate : ''
      }
    };
  }

  function ttKey(dayIdx, periodIdx) { return dayIdx + '-' + periodIdx; }

  /* ---------- Week A/B rotation helpers ----------
     Two weeks of cells (cells = Week A, cellsB = Week B) sharing the same
     days/periods grid. Which calendar week is "A" vs "B" is derived from a
     single anchor date (any date the user confirms falls in Week A) --
     every Monday-to-Monday jump from that anchor flips the parity, so the
     real week's letter is just (weeks-since-anchor) mod 2. */
  function startOfWeekMonday(d) {
    var day = d.getDay();
    var diff = (day === 0 ? -6 : 1 - day);
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
    monday.setHours(0, 0, 0, 0);
    return monday;
  }

  function weekLetterForDate(d) {
    if (!timetable.rotation.enabled || !timetable.rotation.anchorDate) return 'A';
    var anchor = parseLocalDate(timetable.rotation.anchorDate);
    if (!anchor) return 'A';
    var diffWeeks = Math.round((startOfWeekMonday(d) - startOfWeekMonday(anchor)) / (7 * 86400000));
    return (((diffWeeks % 2) + 2) % 2) === 0 ? 'A' : 'B';
  }

  function currentRealWeekLetter() { return weekLetterForDate(new Date()); }
  /* The week the timetable opens on: this week, or next week on Saturday and Sunday. */
  function defaultViewWeekLetter() { var d = new Date(), w = d.getDay(); if (w === 6 || w === 0) d.setDate(d.getDate() + (w === 6 ? 2 : 1)); return weekLetterForDate(d); }

  function ttCellsForWeek(week) { return week === 'B' ? timetable.cellsB : timetable.cells; }

  function pushTimetableToNative() {
    if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon();
    if (window.NotesinoNative && window.NotesinoNative.saveTimetable) {
      try { window.NotesinoNative.saveTimetable(JSON.stringify(timetable)); } catch (err) {}
    }
  }

  function ttPlainText(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || '').trim();
  }

  function parseHHMM(s) {
    if (!s) return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var h = parseInt(m[1], 10), mm = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(mm)) return null;
    return h * 60 + mm;
  }

  /* A lesson can span several periods (a 3-period practical block is one
     cell stored at its first period with span 3); look backwards from a
     period to find whichever lesson covers it. */
  function ttResolveEntry(cellsMap, dIdx, pIdx) {
    for (var q = pIdx; q >= 0; q--) {
      var e = cellsMap[ttKey(dIdx, q)];
      if (e && (ttPlainText(e.subject) || e.free)) {
        return (q + (e.span || 1) > pIdx) ? e : null;
      }
    }
    return null;
  }

  function computeNextLesson() {
    var cellsNow = ttCellsForWeek(currentRealWeekLetter());
    var hasAnyContent = Object.keys(cellsNow).some(function(k) {
      var c = cellsNow[k];
      return c && (ttPlainText(c.subject) || c.free);
    });
    if (!hasAnyContent) return { state: 'empty' };

    var now = new Date();
    var nowMinutes = now.getHours() * 60 + now.getMinutes();
    var todayCode = JS_DAY_TO_CODE[now.getDay()];
    var dayIdx = timetable.days.indexOf(todayCode);
    if (dayIdx === -1) return { state: 'none-today' };

    for (var i = 0; i < timetable.periods.length; i++) {
      var p = timetable.periods[i];
      var s = parseHHMM(p.start), e = parseHHMM(p.end);
      if (s === null || e === null) continue;
      if (nowMinutes >= s && nowMinutes < e) {
        return { state: 'now', period: p, idx: i, entry: ttResolveEntry(cellsNow, dayIdx, i) || {} };
      }
    }

    var best = null;
    for (var j = 0; j < timetable.periods.length; j++) {
      var sj = parseHHMM(timetable.periods[j].start);
      if (sj === null || sj <= nowMinutes) continue;
      if (!best || sj < parseHHMM(timetable.periods[best].start)) best = j;
    }
    if (best !== null) {
      return { state: 'next', period: timetable.periods[best], idx: best, entry: ttResolveEntry(cellsNow, dayIdx, best) || {} };
    }

    return { state: 'done-today' };
  }

  function updateNextLessonBanner() {
    var result = computeNextLesson();
    ttNextBanner.classList.remove('now', 'free');

    if (result.state === 'empty') {
      ttNextLabel.textContent = 'No timetable yet';
      ttNextDetail.textContent = 'Connect EduPage to fill it in automatically.';
      return;
    }
    if (result.state === 'none-today' || result.state === 'done-today') {
      ttNextLabel.textContent = result.state === 'done-today' ? 'No more lessons today' : 'No lessons today';
      ttNextDetail.textContent = '';
      return;
    }

    var entry = result.entry || {};
    var subject = ttPlainText(entry.subject);
    var isFree = entry.free || !subject;

    if (isFree) {
      ttNextBanner.classList.add('free');
      ttNextLabel.textContent = result.state === 'now' ? 'Free period now' : 'Next up: free period';
      ttNextDetail.textContent = result.state === 'now'
        ? ('Until ' + result.period.end)
        : ('From ' + result.period.start + ' to ' + result.period.end);
      return;
    }

    var bits = [];
    if (entry.room) bits.push('Room ' + entry.room);
    if (entry.teacher) bits.push(entry.teacher);
    var bitsStr = bits.length ? (bits.join(' · ') + ' · ') : '';

    if (result.state === 'now') {
      ttNextBanner.classList.add('now');
      ttNextLabel.textContent = 'Now: ' + subject;
      ttNextDetail.textContent = bitsStr + 'ends ' + result.period.end;
    } else {
      ttNextLabel.textContent = 'Next: ' + subject;
      ttNextDetail.textContent = bitsStr + 'starts ' + result.period.start;
    }
  }

  function highlightCurrentPeriodCells() {
    Object.keys(ttCellEls).forEach(function(k) {
      ttCellEls[k].classList.remove('tt-now', 'tt-next');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tt-prog, .tt-prog-track'), function(p) { p.remove(); });
    Array.prototype.forEach.call(document.querySelectorAll('.tt-dcard[data-base-meta]'), function(c) { var m = c.querySelector('.tt-dmeta'); if (m && !c.classList.contains('tt-now')) { if (c.dataset.baseMeta) m.textContent = c.dataset.baseMeta; else m.remove(); delete c.dataset.baseMeta; } });
    /* The grid can be showing a preview of the other week -- only paint the
       live now/next highlight when that preview matches the real week. */
    if (ttViewWeek !== currentRealWeekLetter()) return;
    var result = computeNextLesson();
    if (result.state !== 'now' && result.state !== 'next') return;
    var dayIdx = timetable.days.indexOf(JS_DAY_TO_CODE[new Date().getDay()]);
    if (dayIdx === -1) return;
    var raw = ttKey(dayIdx, result.idx);
    var el = ttCellEls[ttCoverMap[raw] || raw];
    if (el) el.classList.add(result.state === 'now' ? 'tt-now' : 'tt-next');
    if (el && result.state === 'now') {
      /* Progress bar along the bottom of the current lesson (whole block for
         multi-period lessons), from its first period's start to its last end. */
      var coverKey = ttCoverMap[raw] || raw;
      var p0 = parseInt(coverKey.split('-')[1], 10);
      var entry = ttCellsForWeek(ttViewWeek)[coverKey];
      if (entry && !isNaN(p0)) {
        var span = ttSpanFor(ttCellsForWeek(ttViewWeek), dayIdx, p0, entry);
        var a = timetable.periods[p0], b = timetable.periods[Math.min(p0 + span - 1, timetable.periods.length - 1)];
        var toMin = function(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
        var s = toMin(a && a.start), e = toMin(b && b.end), n = new Date();
        var nowMin = n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60;
        if (s !== null && e !== null && e > s) {
          var pct = Math.max(4, Math.min(100, (nowMin - s) / (e - s) * 100)).toFixed(1) + '%';
          if (el.classList.contains('tt-dcard')) {
            /* Day view: the lesson in progress grows into a full card -- bigger title,
               "ends in N min" and a progress track inside it. */
            var left = Math.max(0, Math.ceil(e - nowMin));
            var meta = el.querySelector('.tt-dmeta');
            if (!meta) { meta = document.createElement('span'); meta.className = 'tt-dmeta'; el.insertBefore(meta, el.querySelector('.tt-l-badge')); }
            if (el.dataset.baseMeta === undefined) el.dataset.baseMeta = meta.textContent;
            meta.textContent = (el.dataset.baseMeta ? el.dataset.baseMeta + ' · ' : '') + 'ends in ' + (left >= 90 ? Math.floor(left / 60) + ' h ' + (left % 60) + ' min' : left + ' min');
            var track = document.createElement('div'); track.className = 'tt-prog-track';
            var fill = document.createElement('span'); fill.style.setProperty('--p', pct); track.appendChild(fill);
            el.appendChild(track);
          } else {
            var bar = document.createElement('span');
            bar.className = 'tt-prog';
            bar.style.setProperty('--p', pct);
            el.appendChild(bar);
          }
        }
      }
    }
  }

  /* Sync cascade: lessons pop in one after another after a fresh sync. */
  function ttCascade() {
    if (document.body.classList.contains('reduce-motion')) return;
    var items = ttWrap.querySelectorAll('.tt-lesson, .tt-dcard');
    Array.prototype.forEach.call(items, function(el, i) { el.style.setProperty('--ci', Math.min(i, 36)); });
    ttWrap.classList.remove('tt-cascade');
    void ttWrap.offsetWidth;
    ttWrap.classList.add('tt-cascade');
    setTimeout(function() { ttWrap.classList.remove('tt-cascade'); }, 1600);
  }

  /* ---------- Timetable rendering ----------
     Week view: one CSS-grid cell per lesson, placed by period row and day
     column, a lesson that spans several periods is one tall cell. Day view:
     the same data as a list for one weekday. Synced data is read-only; tapping
     a lesson opens a details sheet, and Edit mode (menu) unlocks changes. */
  var ttWrap = document.getElementById('ttWrap');
  var ttDayList = document.getElementById('ttDayList');
  var ttDayTabs = document.getElementById('ttDayTabs');
  var ttGridScroll = document.getElementById('ttGridScroll');
  var ttViewWeekBtn = document.getElementById('ttViewWeekBtn');
  var ttViewDayBtn = document.getElementById('ttViewDayBtn');
  nsIconBtn(ttViewWeekBtn, 'week', 'Week view'); nsIconBtn(ttViewDayBtn, 'day', 'Day view');
  var ttSheet = document.getElementById('ttSheet');
  var ttSheetBody = document.getElementById('ttSheetBody');
  var sheetBackdrop = document.getElementById('sheetBackdrop');
  var TT_AUTO_COLORS = ['#e6dcff', '#d6ecff', '#ffe0ea', '#d9f3df', '#fff0c9', '#ffe1d2', '#e1e6ff', '#f3dcff', '#d3f4ee', '#efe9c9'];

  function ttEl(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function ttHasContent(e) { return !!(e && (ttPlainText(e.subject) || e.free)); }
  function ttPeriodNum(i) { var p = timetable.periods[i]; return (p && p.num !== undefined && p.num !== '') ? String(p.num) : String(i + 1); }

  /* 1.9: every subject gets its own colour from 15 clearly different hues (they read well in light and dark);
     no two subjects share one until the palette runs out. Colours a person picked are never touched. */
  var SUBJ_PALETTE = ['#ffc9c9', '#ffd8b5', '#ffe9a8', '#e2f5a6', '#bff0c4', '#b5ece0', '#b8e8f8', '#c3dbff', '#cfcbff', '#e2c8ff', '#f6c5f0', '#ffc6dd', '#ecdcc5', '#dde3b5', '#d3dde8'];
  function ttSubjKey(entry) { return apSlug(ttPlainText(entry.subject) || entry.short || ''); }
  function ttEnsureSubjectColors() {
    if (!settings) return;
    var map = settings.subjColors || {}, changed = false, keys = [], userColors = [], ents = {};
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).sort(function(a, b) { var x = a.split('-'), y = b.split('-'); return (+x[0] - +y[0]) || (+x[1] - +y[1]); }).forEach(function(k) {
        var e = m[k]; if (!e || e.free || !ttHasContent(e)) return;
        var key = ttSubjKey(e); if (!key || keys.indexOf(key) !== -1) return;
        var apo = apSubjFor(e); if ((apo && apo.color) || e.color) { userColors.push(((apo && apo.color) || e.color).toLowerCase()); return; }
        keys.push(key); ents[key] = e;
      });
    });
    var used = function() { var u = userColors.slice(); keys.forEach(function(k) { if (map[k]) u.push(map[k]); }); return u; };
    /* the one-time move from the old hashed colours: subjects that share a colour get new ones */
    if (!settings.subjColorsV) {
      /* keep the colour a subject already had when no other subject has it; only the clashing ones change */
      var hashOf = function(e) { var seed = (ttPlainText(e.short || e.subject) || 'x').toLowerCase(), h = 0; for (var i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return TT_AUTO_COLORS[h % TT_AUTO_COLORS.length]; };
      var cnt = {}; keys.forEach(function(k) { var c = map[k] || hashOf(ents[k]); cnt[c] = (cnt[c] || 0) + 1; });
      keys.forEach(function(k) { var c = map[k] || hashOf(ents[k]); if (cnt[c] === 1 && userColors.indexOf(c) === -1) map[k] = c; else delete map[k]; });
      settings.subjColorsV = 1; changed = true;
    }
    keys.forEach(function(k) {
      if (map[k]) return;
      var u = used(), free = SUBJ_PALETTE.filter(function(c) { return u.indexOf(c) === -1; });
      if (!free.length) { var count = {}; u.forEach(function(c) { count[c] = (count[c] || 0) + 1; }); free = SUBJ_PALETTE.slice().sort(function(a, b) { return (count[a] || 0) - (count[b] || 0); }); }
      map[k] = free[0]; changed = true;
    });
    if (changed) { settings.subjColors = map; try { saveSettings(); } catch (e) {} subjColorCache = null; }
  }
  function ttColorFor(entry) {
    var apo = apSubjFor(entry); if (apo && apo.color) return apo.color;
    if (entry.color) return entry.color;
    var auto = settings && settings.subjColors && settings.subjColors[ttSubjKey(entry)]; if (auto) return auto;
    var seed = (ttPlainText(entry.short || entry.subject) || 'x').toLowerCase();
    var hash = 0;
    for (var i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    return TT_AUTO_COLORS[hash % TT_AUTO_COLORS.length];
  }

  /* 1.9: full subject names. EduPage's own name first; when it only repeats the short name, a list of common
     Slovak school subjects; when the short name is unknown, no full name at all (never "ANJ / ANJ") */
  var SUBJ_FULL = { ANJ: 'Anglický jazyk', SJL: 'Slovenský jazyk a literatúra', MAT: 'Matematika', TSV: 'Telesná a športová výchova', TRH: 'Triednická hodina',
    NEJ: 'Nemecký jazyk', RUJ: 'Ruský jazyk', FRJ: 'Francúzsky jazyk', SPJ: 'Španielsky jazyk', FYZ: 'Fyzika', CHE: 'Chémia', BIO: 'Biológia', DEJ: 'Dejepis', GEG: 'Geografia',
    OBN: 'Občianska náuka', INF: 'Informatika', ETV: 'Etická výchova', NBV: 'Náboženská výchova', UMK: 'Umenie a kultúra', HUV: 'Hudobná výchova', VYV: 'Výtvarná výchova',
    EKO: 'Ekonomika', OVY: 'Odborný výcvik', PRO: 'Programovanie', PRG: 'Programovanie', SEE: 'Seminár z ekonómie', ETK: 'Etika' };
  function ttFullName(entry) {
    var o = apSubjFor(entry); if (o && o.name) return o.name;
    var sub = ttPlainText(entry.subject).trim(), sh = String(entry.short || '').trim();
    if (sub && sub.toLowerCase() !== sh.toLowerCase()) return sub;
    return SUBJ_FULL[(sh || sub).toUpperCase()] || '';
  }
  function ttDisplayName(entry) { return ttFullName(entry) || ttShortLabel(entry); }
  /* 1.7: an emoji per subject, shown in front of its short name. 1.9: a fitting one for the obvious subjects
     until the person picks their own (or clears it) */
  function subjDefaultEmoji(entry) {
    var sh = String(entry && entry.short || '').toUpperCase(), n = ttPlainText(entry && entry.subject || '').toLowerCase();
    if (/^MAT/.test(sh) || /matemat/.test(n)) return '📐';
    if (/^ANJ/.test(sh) || /anglick|english/.test(n)) return '🇬🇧';
    if (/^SJL/.test(sh) || /slovensk/.test(n)) return '📖';
    if (/^(TSV|TŠV|TV|TEV)$/.test(sh) || /telesn/.test(n)) return '⚽';
    if (/^(INF|IKT|PRG|PRO|PROG|IT|PRS|POS)$/.test(sh) || /informat|program|počítač/.test(n)) return '💻';
    return '';
  }
  function apSubjEmoji(entry) { var o = typeof apSubjFor === 'function' ? apSubjFor(entry) : null; if (o && typeof o.emoji === 'string') return o.emoji; return subjDefaultEmoji(entry); }
  /* 1.9: the timetable shows the subject without emoji (emoji stay on Materials folders) */
  function ttEmojiLabel(entry) { return ttShortLabel(entry); }
  function ttShortLabel(entry) {
    var apo = apSubjFor(entry); if (apo && apo.short) return apo.short;
    var s = (entry.short || '').trim();
    if (s) return s;
    var name = ttPlainText(entry.subject);
    if (name.length <= 6) return name;
    var words = name.split(/\s+/).filter(Boolean);
    if (words.length > 1) return words.map(function(w) { return w.charAt(0); }).join('').slice(0, 4).toUpperCase();
    return name.slice(0, 5);
  }

  /* 1.81: lessons that follow each other and are exactly the same (OVY seven times in a row) read as one block.
     Only the drawing is merged; the stored cells stay one per period, and editing shows them one by one. */
  function ttMergeOn() { return settings.mergeLessons !== false && !ttEditMode; }
  function ttSameLesson(a, b) {
    if (!a || !b || !ttHasContent(a) || !ttHasContent(b) || a.free || b.free) return false;
    var f = function(x) { return [ttPlainText(x.subject), x.short || '', x.room || '', x.teacher || '', x.group || '', x.cancelled ? 1 : 0].join('|'); };
    return f(a) === f(b);
  }
  function ttSpanFor(cellsMap, dIdx, pIdx, entry, noMerge) {
    var span = Math.max(1, entry.span || 1), n = timetable.periods.length, same = 1;
    if (!noMerge && ttMergeOn()) { while (pIdx + same < n && ttSameLesson(entry, cellsMap[ttKey(dIdx, pIdx + same)])) same++; }
    var maxSpan = n - pIdx;
    for (var q = pIdx + same; q < n; q++) {
      if (ttHasContent(cellsMap[ttKey(dIdx, q)])) { maxSpan = q - pIdx; break; }
    }
    return Math.max(1, Math.min(Math.max(span, same), maxSpan));
  }

  function ttTimeRange(pIdx, span) {
    var last = Math.min(pIdx + span - 1, timetable.periods.length - 1);
    var a = timetable.periods[pIdx], b = timetable.periods[last];
    return (a && a.start ? a.start : '') + (b && b.end ? '–' + b.end : '');
  }

  function gridPlace(el, row, col, span) {
    el.style.gridRow = span > 1 ? (row + ' / span ' + span) : String(row);
    el.style.gridColumn = String(col);
  }

  /* names saved before 1.81 keep EduPage's doubled spaces and "Triednicka"; tidy them once per load */
  function ttTidyCells() {
    if (timetable.__tidy) return; timetable.__tidy = 1;
    [timetable.cells, timetable.cellsB].forEach(function(m) { Object.keys(m || {}).forEach(function(k) { var e = m[k]; if (!e) return; ['teacher', 'room', 'group', 'short'].forEach(function(f) { if (typeof e[f] === 'string') e[f] = e[f].replace(/\s+/g, ' ').trim(); }); if (typeof e.subject === 'string') e.subject = e.subject.replace(/\s{2,}/g, ' ').trim().replace(/^Triednicka hodina$/, 'Triednická hodina'); }); });
  }
  function renderTimetable() {
    try { ttTidyCells(); ttEnsureSubjectColors(); } catch (e) {}
    var dayMode = ttViewMode === 'day';
    var agenda = !dayMode && settings.appearance && settings.appearance.ttLayout === 'agenda' && !ttEditMode;
    ttWrap.classList.toggle('tt-editing', ttEditMode);
    ttGridScroll.style.display = dayMode || agenda ? 'none' : '';
    ttDayList.style.display = dayMode || agenda ? 'block' : 'none';
    ttDayTabs.style.display = dayMode ? 'flex' : 'none';
    ttViewWeekBtn.classList.toggle('active', !dayMode);
    ttViewDayBtn.classList.toggle('active', dayMode);
    ttCellEls = {};
    ttCoverMap = {};
    subjColorCache = null;
    if (dayMode) renderTimetableDay(); else if (agenda) renderTimetableAgenda(); else renderTimetableWeek();
    ttFitPhone(!dayMode && !agenda);
    updateNextLessonBanner();
    highlightCurrentPeriodCells();
    if (typeof openSection !== 'undefined' && openSection === 'today' && typeof renderToday === 'function') renderToday();
  }

  /* On a phone the week grid is sized to the screen: rows share the height between
     the controls and the tab bar, so the whole week shows with no scrolling. */
  var ttFitRaf = 0;
  function ttFitPhone(week) {
    if (!week || ttEditMode || !window.matchMedia('(max-width: 720px)').matches) {
      if (document.body.classList.contains('tt-fit')) { document.body.classList.remove('tt-fit', 'tt-fit-s'); ttGrid.style.removeProperty('--tt-row-h'); }
      return;
    }
    cancelAnimationFrame(ttFitRaf);
    ttFitRaf = requestAnimationFrame(function() {
      var sub = document.getElementById('sub-timetable');
      if (!sub || !sub.offsetParent) return;
      var rows = ttGrid.querySelectorAll('.tt-time').length; if (!rows) return;
      var tb = document.querySelector('.tabs-bottom'), bottom = window.innerHeight;
      if (tb && tb.offsetParent) bottom = Math.min(bottom, tb.getBoundingClientRect().top);
      bottom -= 48; /* 1.99: the floating profile button needs a free corner below the grid */
      var g = ttGrid.getBoundingClientRect(), head = ttGrid.querySelector('.tt-dayhead');
      var headH = head ? head.getBoundingClientRect().height : 30;
      var gap = parseFloat(getComputedStyle(ttGrid).rowGap) || 3;
      var pad = (ttGridScroll.getBoundingClientRect().bottom - g.bottom) + 10;
      var avail = bottom - g.top - headH - gap * rows - Math.max(pad, 10);
      var h = Math.floor(avail / rows);
      h = Math.max(22, Math.min(64, h));
      ttGrid.style.setProperty('--tt-row-h', h + 'px');
      ttGrid.style.gridTemplateRows = 'auto repeat(' + rows + ', ' + h + 'px)';
      document.body.classList.toggle('tt-fit', true);
      document.body.classList.toggle('tt-fit-s', h < 44);
    });
  }
  window.NotesinoTtFit = function() { ttFitPhone(ttViewMode !== 'day' && !(settings.appearance && settings.appearance.ttLayout === 'agenda')); };
  window.addEventListener('resize', function() { if (typeof openSection !== 'undefined' && openSection === 'timetable') ttFitPhone(ttViewMode !== 'day' && !(settings.appearance && settings.appearance.ttLayout === 'agenda')); });

  /* Periods before the first and after the last lesson of the whole
     timetable (both weeks) are hidden, so an unused period 0 or 8 doesn't
     eat vertical space on a phone. Edit mode always shows every period. */
  function ttVisibleRange() {
    var nP = timetable.periods.length;
    if (ttEditMode) return { from: 0, to: nP - 1 };
    var from = -1, to = -1;
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        if (!ttHasContent(m[k])) return;
        var parts = k.split('-');
        var p = parseInt(parts[1], 10);
        var last = p + Math.max(1, m[k].span || 1) - 1;
        if (from === -1 || p < from) from = p;
        if (last > to) to = last;
      });
    });
    if (from === -1) return { from: 0, to: nP - 1 };
    return { from: from, to: Math.min(to, nP - 1) };
  }

  function renderTimetableWeek() {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    var nP = timetable.periods.length;
    var range = ttVisibleRange();
    ttGrid.innerHTML = '';
    ttGrid.style.setProperty('--tt-cols', timetable.days.length);
    ttGrid.style.gridTemplateRows = 'auto repeat(' + (range.to - range.from + 1) + ', minmax(var(--tt-row-h), auto))';

    var corner = ttEl('div', 'tt-corner');
    gridPlace(corner, 1, 1);
    ttGrid.appendChild(corner);

    timetable.days.forEach(function(day, dIdx) {
      var head = ttEl('div', 'tt-dayhead' + (day === todayCode ? ' tt-today' : ''));
      head.appendChild(ttEl('span', 'tt-dh-short', day));
      head.appendChild(ttEl('span', 'tt-dh-full', DAY_FULL_NAMES[day] || day));
      gridPlace(head, 1, dIdx + 2);
      ttGrid.appendChild(head);
    });

    timetable.periods.forEach(function(period, pIdx) {
      if (pIdx < range.from || pIdx > range.to) return;
      var timeCell = ttEditMode ? ttEl('button', 'tt-time tt-time-edit') : ttEl('div', 'tt-time');
      if (ttEditMode) { timeCell.type = 'button'; timeCell.setAttribute('aria-label', 'Edit period ' + ttPeriodNum(pIdx)); timeCell.addEventListener('click', function() { ttShowPeriodEdit(pIdx); }); }
      timeCell.appendChild(ttEl('span', 'tt-time-num', ttPeriodNum(pIdx)));
      timeCell.appendChild(ttEl('span', 'tt-time-start', period.start || ''));
      timeCell.appendChild(ttEl('span', 'tt-time-end', period.end || ''));
      gridPlace(timeCell, pIdx - range.from + 2, 1);
      ttGrid.appendChild(timeCell);
    });

    var covered = {};
    timetable.days.forEach(function(day, dIdx) {
      for (var pIdx = range.from; pIdx <= range.to; pIdx++) {
        var key = ttKey(dIdx, pIdx);
        if (covered[key]) continue;
        var entry = cellsMap[key];
        if (ttHasContent(entry)) {
          var span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
          for (var k = 1; k < span; k++) { covered[ttKey(dIdx, pIdx + k)] = true; ttCoverMap[ttKey(dIdx, pIdx + k)] = key; }
          var el = ttBuildLesson(entry, dIdx, pIdx, span);
          gridPlace(el, pIdx - range.from + 2, dIdx + 2, Math.min(span, range.to - pIdx + 1));
          ttCellEls[key] = el;
          ttGrid.appendChild(el);
        } else {
          var empty = ttEditMode ? ttEl('button', 'tt-empty tt-add', '+') : ttEl('div', 'tt-empty');
          if (ttEditMode) {
            empty.type = 'button';
            empty.setAttribute('aria-label', 'Add lesson, ' + (DAY_FULL_NAMES[day] || day) + ' period ' + ttPeriodNum(pIdx));
            (function(d, p) { empty.addEventListener('click', function() { ttShowLessonEdit(d, p); }); })(dIdx, pIdx);
          }
          gridPlace(empty, pIdx - range.from + 2, dIdx + 2);
          ttGrid.appendChild(empty);
        }
      }
    });
  }

  /* A lesson's one-line note lives on its subject (matched by name), so every
     lesson of that subject shows the same note. The subject is created the
     first time a note is written for it. */
  function ttFirstLine(html) {
    return ttPlainText(html).split(/\n/)[0].trim();
  }
  function ttSubjectFor(name, create) {
    var lower = (name || '').trim().toLowerCase();
    if (!lower) return null;
    var found = subjects.filter(function(sb) { return (sb.name || '').trim().toLowerCase() === lower; })[0];
    if (found || !create) return found || null;
    found = { id: 'subj_' + Date.now() + '_' + Math.floor(Math.random() * 1000), name: name.trim(), color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length], note: '' };
    subjects.push(found);
    return found;
  }
  function ttNoteFor(name) {
    var sb = ttSubjectFor(name, false);
    if (!sb) return '';
    if (sb.note) return sb.note;
    return subjectQuickNotes[sb.id] ? ttFirstLine(subjectQuickNotes[sb.id]) : '';
  }
  function ttSaveNote(name, text) {
    text = (text || '').replace(/\s+/g, ' ').trim();
    var sb = ttSubjectFor(name, !!text);
    if (!sb) return;
    sb.note = text;
    saveWorkspace();
    syncSubjectNoteReminders(sb.id, text);
    renderTimetable();
  }

  function ttBuildLesson(entry, dIdx, pIdx, span) {
    var el = ttEl('button', 'tt-lesson');
    el.type = 'button';
    el.style.setProperty('--lc', ttLessonColor(entry));
    var name = ttPlainText(entry.subject);
    if (entry.free && !name) {
      el.classList.add('tt-free');
      el.appendChild(ttEl('span', 'tt-l-short', 'Free'));
    } else {
      /* EduPage sometimes has no full subject name: then the short name is shown once, not twice */
      if (ttDisplayName(entry).trim().toLowerCase() === ttShortLabel(entry).trim().toLowerCase()) {
        el.appendChild(ttEl('span', 'tt-l-short tt-l-one', ttEmojiLabel(entry)));
      } else {
        el.appendChild(ttEl('span', 'tt-l-short', ttEmojiLabel(entry)));
        el.appendChild(ttEl('span', 'tt-l-full', ttDisplayName(entry)));
      }
      if (entry.room) el.appendChild(ttEl('span', 'tt-l-room', entry.room));
      if (entry.teacher) el.appendChild(ttEl('span', 'tt-l-teacher', entry.teacher));
      if (entry.free) el.classList.add('tt-free');
    }
    if (entry.cancelled) { el.classList.add('tt-cancelled'); el.appendChild(ttEl('span', 'tt-l-badge', 'Cancelled')); }
    if (!ttEditMode && ttTestFor(dIdx, entry, ttViewWeek)) { el.classList.add('tt-has-test'); el.appendChild(ttEl('span', 'tt-l-test', 'Test')); }
    if (name && ttNoteFor(name)) el.appendChild(ttEl('span', 'tt-l-note'));
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    el.setAttribute('aria-label', (name || 'Free') + ', ' + dayName + ', period ' + ttPeriodNum(pIdx) + ', ' + ttTimeRange(pIdx, span) + (entry.room ? ', room ' + entry.room : '') + (entry.cancelled ? ', cancelled' : ''));
    el.addEventListener('click', function() { ttOpenLesson(dIdx, pIdx); });
    return el;
  }

  function renderTimetableDay() {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    if (ttDayIdx === null || ttDayIdx >= timetable.days.length) {
      var t = timetable.days.indexOf(todayCode);
      ttDayIdx = t === -1 ? 0 : t;
    }
    ttDayTabs.innerHTML = '';
    timetable.days.forEach(function(day, dIdx) {
      var tab = ttEl('button', 'tt-daytab' + (dIdx === ttDayIdx ? ' active' : '') + (day === todayCode ? ' tt-today' : ''), day);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', dIdx === ttDayIdx ? 'true' : 'false');
      tab.setAttribute('aria-label', DAY_FULL_NAMES[day] || day);
      tab.addEventListener('click', function() { ttDayIdx = dIdx; renderTimetable(); });
      ttDayTabs.appendChild(tab);
    });

    ttDayList.innerHTML = '';
    ttFillDay(ttDayIdx, ttDayList, cellsMap);
  }

  function ttFillDay(dIdx, container, cellsMap) {
    var nP = timetable.periods.length;
    var first = -1, last = -1;
    for (var p = 0; p < nP; p++) {
      if (ttHasContent(cellsMap[ttKey(dIdx, p)])) { if (first === -1) first = p; last = p; }
    }
    if (first === -1) {
      container.appendChild(ttEl('div', 'tt-day-empty', 'No lessons this day.'));
      return;
    }
    var skip = {};
    for (var pIdx = first; pIdx < nP; pIdx++) {
      if (skip[pIdx]) continue;
      var entry = cellsMap[ttKey(dIdx, pIdx)];
      var row = ttEl('div', 'tt-drow');
      var span = 1;
      if (ttHasContent(entry)) {
        span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
        for (var k = 1; k < span; k++) { skip[pIdx + k] = true; ttCoverMap[ttKey(dIdx, pIdx + k)] = ttKey(dIdx, pIdx); }
      } else if (pIdx > last) { break; }
      var time = ttEl('div', 'tt-dtime');
      time.appendChild(ttEl('b', null, ttPeriodNum(pIdx) + (span > 1 ? '–' + ttPeriodNum(pIdx + span - 1) : '')));
      time.appendChild(ttEl('span', null, ttTimeRange(pIdx, span)));
      row.appendChild(time);
      if (ttHasContent(entry)) {
        var card = ttEl('button', 'tt-dcard');
        card.type = 'button';
        card.style.setProperty('--lc', ttLessonColor(entry));
        var name = ttPlainText(entry.subject);
        card.appendChild(ttEl('span', 'tt-dname', name ? ttDisplayName(entry) : 'Free period'));
        var bits = [];
        if (entry.room && ap().showRoom) bits.push(entry.room);
        if (entry.teacher) bits.push(entry.teacher);
        if (entry.group) bits.push(entry.group);
        if (bits.length) card.appendChild(ttEl('span', 'tt-dmeta', bits.join(' · ')));
        if (span > 1) card.appendChild(ttEl('span', 'tt-dcount', span + ' lessons'));
        if (entry.free && !name) card.classList.add('tt-free');
        if (entry.cancelled) { card.classList.add('tt-cancelled'); card.appendChild(ttEl('span', 'tt-l-badge', 'Cancelled')); }
        if (!ttEditMode && ttTestFor(dIdx, entry, ttViewWeek)) { card.classList.add('tt-has-test'); card.appendChild(ttEl('span', 'tt-l-test', 'Test')); }
        (function(p2) { card.addEventListener('click', function() { ttOpenLesson(dIdx, p2); }); })(pIdx);
        ttCellEls[ttKey(dIdx, pIdx)] = card;
        row.appendChild(card);
      } else {
        var gap = ttEditMode ? ttEl('button', 'tt-dgap tt-add', '+ Add lesson') : ttEl('div', 'tt-dgap', 'Free period');
        if (ttEditMode) { gap.type = 'button'; (function(p2) { gap.addEventListener('click', function() { ttShowLessonEdit(dIdx, p2); }); })(pIdx); }
        row.appendChild(gap);
      }
      container.appendChild(row);
    }
  }

  /* the whole week as one list, day after day */
  function renderTimetableAgenda() {
    var cellsMap = ttCellsForWeek(ttViewWeek), todayCode = JS_DAY_TO_CODE[new Date().getDay()];
    ttDayList.innerHTML = '';
    timetable.days.forEach(function(day, dIdx) {
      var h = ttEl('h3', 'tt-agenda-day' + (day === todayCode ? ' tt-today' : ''), DAY_FULL_NAMES[day] || day);
      ttDayList.appendChild(h);
      ttFillDay(dIdx, ttDayList, cellsMap);
    });
  }

  /* ---------- Subject colour everywhere ----------
     One colour per subject, taken from the timetable (the same colour its
     lessons have), used for homework, tests, grades and the Today board. */
  var subjColorCache = null;
  function subjectColor(name) {
    if (!name) return '';
    if (!subjColorCache) {
      subjColorCache = {};
      [timetable.cells, timetable.cellsB].forEach(function(m) {
        Object.keys(m || {}).forEach(function(k) {
          var e = m[k];
          if (!ttHasContent(e) || e.free) return;
          var c = ttColorFor(e), n = ttPlainText(e.subject).trim().toLowerCase(), sh = String(e.short || '').trim().toLowerCase();
          if (n && !subjColorCache[n]) subjColorCache[n] = c;
          if (sh && !subjColorCache[sh]) subjColorCache[sh] = c;
        });
      });
    }
    var key = String(name).trim().toLowerCase();
    return subjColorCache[key] || ttColorFor({ subject: name });
  }

  /* ---------- 1.81: tests belong to the timetable ----------
     A lesson whose subject has a test in the next two weeks, on that weekday, is marked "Test";
     the dashboard suggests when to start revising. */
  function ttTestFor(dIdx, entry, week) {
    if (!entry || entry.free || !ttHasContent(entry)) return null;
    var names = [ttPlainText(entry.subject), entry.short].map(function(x) { return String(x || '').trim().toLowerCase(); }).filter(Boolean);
    if (!names.length) return null;
    var code = timetable.days[dIdx], today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var lim = new Date(today0.getFullYear(), today0.getMonth(), today0.getDate() + 14), found = null;
    loadTests().forEach(function(t) {
      var d = parseEduDate(t.date);
      if (found || !d || d < today0 || d > lim || JS_DAY_TO_CODE[d.getDay()] !== code) return;
      if (timetable.rotation && timetable.rotation.enabled && week && weekLetterForDate(d) !== week) return;
      if (names.indexOf(String(t.subject || '').trim().toLowerCase()) === -1) return;
      found = { t: t, d: d };
    });
    return found;
  }
  /* when to start revising: 7 days before; 3 if the subject is going well (average 2 or better), 10 if it is shaky (3.5 or worse) */
  function testPlan(t) {
    var d = parseEduDate(t.date); if (!d) return null;
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var left = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today0) / 864e5);
    if (left < 1) return null;
    var key = String(t.subject || '').trim().toLowerCase(), list = [];
    loadGrades().grades.forEach(function(g) { if (String(g.subject || g.short || '').trim().toLowerCase() === key) list.push(g); });
    var avg = gradeAverage(list), lead = avg == null ? 7 : avg <= 2 ? 3 : avg >= 3.5 ? 10 : 7;
    var startIn = Math.max(0, left - lead);
    return { start: new Date(today0.getFullYear(), today0.getMonth(), today0.getDate() + startIn), days: left - startIn, today: startIn === 0 };
  }

  /* ---------- Grades and tests (from EduPage) ---------- */
  var GRADES_KEY = 'notesino_edu_grades_v1';
  var TESTS_KEY = 'notesino_edu_tests_v1';
  var TEST_SEEN_KEY = 'notesino_edu_tests_seen_v1';
  function loadGrades() { try { return JSON.parse(localStorage.getItem(GRADES_KEY) || 'null') || { grades: [] }; } catch (e) { return { grades: [] }; } }
  function loadTests() { try { return JSON.parse(localStorage.getItem(TESTS_KEY) || '[]') || []; } catch (e) { return []; } }
  function gradeCounts(g) { return g.num != null && (g.type === '1' || (!g.type && g.num >= 1 && g.num <= 5)) && g.weight !== 0; }
  function gradeAverage(list) {
    var sum = 0, w = 0;
    list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; w += k; });
    return w ? sum / w : null;
  }
  function fmtAvg(a) { return a == null ? '–' : (Math.round(a * 100) / 100).toFixed(2).replace(/\.?0+$/, ''); }
  /* 1.81: "what do I need?" Slovak marks: 1 is best, 5 worst; the average is weighted.
     Returns the worst mark on the next grade (weight w) that still gets the average to the target or better. */
  function gradeNeeded(list, target, w) {
    var sum = 0, W = 0;
    list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; W += k; });
    if (!W) return null;
    w = w > 0 ? w : 1;
    var x = (target * (W + w) - sum) / w, best = (sum + w) / (W + w);
    if (x >= 5 - 1e-9) return { kind: 'any' };
    var need = Math.floor(x + 1e-9);
    if (need < 1) return { kind: 'no', best: best };
    return { kind: 'mark', mark: need };
  }
  function avgLabel(list) {
    var a = gradeAverage(list); if (a != null) return fmtAvg(a);
    var ps = list.filter(function(g) { return g.percent != null; });
    if (!ps.length) return '–';
    return Math.round(ps.reduce(function(t, g) { return t + g.percent; }, 0) / ps.length) + ' %';
  }
  function gradeBySubject() {
    var by = {};
    loadGrades().grades.forEach(function(g) { var k = g.subject || g.short || 'Other'; (by[k] = by[k] || []).push(g); });
    return by;
  }
  function parseEduDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; }

  async function eduReadGrades() {
    try {
      var data = await eduApi('/grades');
      try { localStorage.setItem(GRADES_KEY, JSON.stringify({ updatedAt: data.updatedAt || Date.now(), grades: data.grades || [] })); } catch (e) {}
      if (openSection === 'today') renderToday();
    } catch (err) {}
  }

  /* Tests become reminders the evening before, marked as tests. */
  function applyTests(tests) {
    try { localStorage.setItem(TESTS_KEY, JSON.stringify(tests || [])); } catch (e) {}
    if (!window.NotesinoReminders) return 0;
    var seen = syncLoad(TEST_SEEN_KEY), added = 0;
    var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    (tests || []).forEach(function(t) {
      var day = parseEduDate(t.date);
      var rid = 'test-' + t.id, exists = window.NotesinoReminders.has(rid);
      if (!day || day < todayStart) return;
      if (!exists && seen[t.id]) return;
      var due = new Date(day.getFullYear(), day.getMonth(), day.getDate());
      var start = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 17, 0);
      if (start.getTime() < Date.now()) start = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 7, 0);
      if (start.getTime() < Date.now()) start = new Date(Date.now() + 60000);
      window.NotesinoReminders.upsertAuto(rid, (t.subject ? t.subject + ' – ' : '') + t.title, start.getTime(),
        { allDay: false, kind: 'test', testKind: t.kind || 'Test', subject: t.subject || '', due: due.getTime(), msg: { from: t.from || '', at: t.date || '', text: t.title } });
      seen[t.id] = 1;
      if (!exists) added++;
    });
    syncStore(TEST_SEEN_KEY, seen);
    return added;
  }

  /* ---------- 1.82: Známky with graphs ----------
     One row per subject with a small line of the running average (green when it gets better, red when worse;
     1 is the best mark), a detail view with the whole line, the limit to the next mark and "What do I need?". */
  var GR = { half: null, subj: null, target: null, weight: null };
  function grNum(a, d) { if (a == null || isNaN(a)) return '–'; var s = a.toFixed(d == null ? 2 : d); return window.NS_I18N && NS_I18N.lang() === 'sk' ? s.replace('.', ',') : s; }
  function grT(x, v) { return window.NS_I18N ? NS_I18N.t(x, v) : (function() { var s = x; for (var k in (v || {})) s = s.split('{' + k + '}').join(v[k]); return s; })(); }
  function grHalfOf(d) { var m = d.getMonth(); return m >= 1 && m <= 7 ? 2 : 1; }
  function grYearStart(now) { var y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1; return new Date(y, 8, 1); }
  function grInHalf(g, half) { var d = parseEduDate(g.date); if (!d) return half === grHalfOf(new Date()); return d >= grYearStart(new Date()) && grHalfOf(d) === half; }
  function grSorted(list) { return list.slice().sort(function(a, b) { return (parseEduDate(a.date) || 0) - (parseEduDate(b.date) || 0); }); }
  /* the average after each grade, oldest first */
  function grRunning(list) {
    var out = [], acc = [];
    grSorted(list).forEach(function(g) { acc.push(g); if (!gradeCounts(g)) return; var a = gradeAverage(acc); if (a != null) out.push({ d: parseEduDate(g.date), a: a, g: g }); });
    return out;
  }
  /* change made by the latest grade: positive = better (the average went down) */
  function grDelta(list) { var r = grRunning(list); return r.length < 2 ? 0 : r[r.length - 2].a - r[r.length - 1].a; }
  function grTrendClass(delta) { return delta > 0.005 ? 'up' : delta < -0.005 ? 'down' : 'flat'; }
  function grDeltaChip(delta) {
    var c = grTrendClass(delta), el = ttEl('span', 'gr2-delta ' + c);
    el.innerHTML = (c === 'up' ? '&#8599; ' : c === 'down' ? '&#8600; ' : '&#8594; ') + grNum(Math.abs(delta));
    return el;
  }
  /* small or large line chart of the running average; lower (better) is drawn higher */
  function grChart(list, big, limit) {
    var r = grRunning(list); if (r.length > (big ? 24 : 10)) r = r.slice(-(big ? 24 : 10));
    var W = big ? 320 : 92, H = big ? 120 : 34, P = big ? 10 : 4;
    var vals = r.map(function(x) { return x.a; }); if (limit != null) vals.push(limit);
    var lo = Math.min.apply(null, vals.concat([5])), hi = Math.max.apply(null, vals.concat([1]));
    lo = Math.min.apply(null, vals); hi = Math.max.apply(null, vals); if (hi - lo < 0.3) { var m = (hi + lo) / 2; lo = m - 0.15; hi = m + 0.15; }
    var X = function(i) { return P + (r.length < 2 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (r.length - 1)); };
    var Y = function(a) { return P + (a - lo) / (hi - lo) * (H - 2 * P - (big ? 14 : 0)); };
    var cls = grTrendClass(grDelta(list));
    var pts = r.map(function(x, i) { return X(i).toFixed(1) + ',' + Y(x.a).toFixed(1); });
    var svg = '<svg class="gr2-chart ' + cls + (big ? ' big' : '') + '" viewBox="0 0 ' + W + ' ' + H + '" width="' + (big ? '100%' : W) + '" height="' + H + '" preserveAspectRatio="none" aria-hidden="true">';
    if (pts.length) {
      svg += '<polygon class="gr2-fill" points="' + X(0).toFixed(1) + ',' + (H - (big ? 14 : 0)) + ' ' + pts.join(' ') + ' ' + X(r.length - 1).toFixed(1) + ',' + (H - (big ? 14 : 0)) + '"/>';
      svg += '<polyline class="gr2-line"' + (big ? ' pathLength="1"' : '') + ' points="' + pts.join(' ') + '"/>';
    }
    if (big && limit != null) svg += '<line class="gr2-limit" x1="' + P + '" x2="' + (W - P) + '" y1="' + Y(limit).toFixed(1) + '" y2="' + Y(limit).toFixed(1) + '"/>';
    r.forEach(function(x, i) { if (big || i === r.length - 1) svg += '<circle class="gr2-dot' + (i === r.length - 1 ? ' last' : '') + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(x.a).toFixed(1) + '" r="' + (big ? (i === r.length - 1 ? 5 : 3.5) : 3.2) + '"/>'; });
    svg += '</svg>';
    var wrap = ttEl('span', 'gr2-chart-w' + (big ? ' big' : '')); wrap.innerHTML = svg;
    if (big) {
      if (limit != null) { var lb = ttEl('span', 'gr2-limit-l no-i18n', grT('limit {m} · {a}', { m: Math.round(limit - 0.5), a: grNum(limit) })); lb.style.top = (Y(limit) / H * 100) + '%'; wrap.appendChild(lb); }
      if (r.length) { var ax = ttEl('span', 'gr2-axis no-i18n'); [r[0], r[Math.floor((r.length - 1) / 2)], r[r.length - 1]].forEach(function(x) { ax.appendChild(ttEl('span', null, x.d ? x.d.getDate() + '.' + (x.d.getMonth() + 1) + '.' : '')); }); wrap.appendChild(ax); }
    }
    return wrap;
  }
  function grShort(name, list) { var s = (list[0] && list[0].short) || ''; if (s) return s; var e = { subject: name }; try { return ttShortLabel(e); } catch (er) { return name.slice(0, 3).toUpperCase(); } }
  function grTeacher(name) {
    var key = String(name || '').trim().toLowerCase(), t = '';
    [timetable.cells, timetable.cellsB].forEach(function(m) { Object.keys(m || {}).forEach(function(k) { var e = m[k]; if (!t && e && ttPlainText(e.subject).trim().toLowerCase() === key && e.teacher) t = e.teacher; }); });
    return t;
  }
  function grIsNew(g) { var d = parseEduDate(g.date); return !!d && Date.now() - d.getTime() < 86400000 * 1.5 && d.getTime() <= Date.now() + 86400000; }
  function grDefaultWeight(list) { var w = 1; list.forEach(function(g) { if (g.weight != null && g.weight > w && g.weight <= 4) w = g.weight; }); return Math.round(w) || 1; }
  /* "What do I need?": the mark you want on the report, the weight of the next grade, the answer, and every mark's result */
  function grCalc(list) {
    var avg = gradeAverage(list); if (avg == null) return null;
    var box = ttEl('div', 'gr2-card gr2-calc');
    var hd = ttEl('div', 'gr2-calc-h');
    hd.innerHTML = '<span class="gr2-calc-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h2M12 18h2"/></svg></span>';
    hd.appendChild(ttEl('b', null, 'What do I need?'));
    var tg = ttEl('div', 'gr2-seg'); tg.setAttribute('role', 'group'); tg.setAttribute('aria-label', 'Target mark');
    var round = Math.min(5, Math.max(1, Math.round(avg)));
    if (GR.target == null) GR.target = Math.max(1, round - (avg - round > 0.15 ? 0 : 0));
    [1, 2, 3, 4].forEach(function(t) { var b = ttEl('button', 'gr2-seg-b' + (GR.target === t ? ' on' : ''), String(t)); b.type = 'button'; b.setAttribute('aria-pressed', GR.target === t ? 'true' : 'false'); b.addEventListener('click', function() { GR.target = t; renderGrades(); }); tg.appendChild(b); });
    hd.appendChild(tg); box.appendChild(hd);
    if (GR.weight == null) GR.weight = grDefaultWeight(list);
    var wr = ttEl('div', 'gr2-wrow'); wr.appendChild(ttEl('span', null, 'Next grade weight'));
    [1, 2, 3].forEach(function(w) { var b = ttEl('button', 'gr2-wb no-i18n' + (GR.weight === w ? ' on' : ''), '×' + w); b.type = 'button'; b.setAttribute('aria-pressed', GR.weight === w ? 'true' : 'false'); b.addEventListener('click', function() { GR.weight = w; renderGrades(); }); wr.appendChild(b); });
    box.appendChild(wr);
    var limit = GR.target + 0.5 - 0.001, r = gradeNeeded(list, limit, GR.weight);
    var ans = ttEl('div', 'gr2-ans' + (r && r.kind === 'no' ? ' bad' : ''));
    var big = ttEl('span', 'gr2-ans-m g' + (r && r.kind === 'mark' ? r.mark : r && r.kind === 'any' ? 5 : 1), r && r.kind === 'mark' ? String(r.mark) : r && r.kind === 'any' ? '✓' : '✕');
    var tx = ttEl('span', 'gr2-ans-t');
    tx.innerHTML = !r ? '' : r.kind === 'mark' ? grT('For a {t} you need at least a {m} on the next grade', { t: '<b>' + GR.target + '</b>', m: '<b>' + r.mark + '</b>' })
      : r.kind === 'any' ? grT('Any mark keeps your {t}', { t: '<b>' + GR.target + '</b>' }) : grT('A {t} is out of reach with one mark', { t: '<b>' + GR.target + '</b>' });
    tx.classList.add('no-i18n');
    ans.appendChild(big); ans.appendChild(tx); box.appendChild(ans);
    var sum = 0, W = 0; list.forEach(function(g) { if (!gradeCounts(g)) return; var k = g.weight == null ? 1 : g.weight; sum += g.num * k; W += k; });
    var row = ttEl('div', 'gr2-marks no-i18n');
    [1, 2, 3, 4, 5].forEach(function(m) { var a = (sum + m * GR.weight) / (W + GR.weight), ok = a < GR.target + 0.5; var c = ttEl('span', 'gr2-mark ' + (ok ? 'ok' : 'no')); c.appendChild(ttEl('b', null, String(m))); c.appendChild(ttEl('span', null, grNum(a))); row.appendChild(c); });
    box.appendChild(row);
    return box;
  }
  function grSubjectsIn(half) {
    var by = {};
    loadGrades().grades.forEach(function(g) { if (!grInHalf(g, half)) return; var k = g.subject || g.short || 'Other'; (by[k] = by[k] || []).push(g); });
    return by;
  }
  function renderGrades() {
    ttSheetBody.innerHTML = '';
    if (GR.half == null) GR.half = grHalfOf(new Date());
    var by = grSubjectsIn(GR.half), names = Object.keys(by).sort(function(a, b) { return a.localeCompare(b); });
    if (GR.subj && !by[GR.subj]) GR.subj = null;
    if (GR.subj) return renderGradeSubject(GR.subj, by[GR.subj]);
    var head = ttEl('div', 'gr2-top');
    head.appendChild(ttEl('h2', 'sheet-h', 'Grades'));
    var hs = ttEl('div', 'gr2-seg gr2-half'); hs.setAttribute('role', 'group'); hs.setAttribute('aria-label', 'Half-year');
    [1, 2].forEach(function(h) { var b = ttEl('button', 'gr2-seg-b' + (GR.half === h ? ' on' : ''), h === 1 ? '1st half' : '2nd half'); b.type = 'button'; b.setAttribute('aria-pressed', GR.half === h ? 'true' : 'false'); b.addEventListener('click', function() { GR.half = h; renderGrades(); }); hs.appendChild(b); });
    head.appendChild(hs); ttSheetBody.appendChild(head);
    var all = []; names.forEach(function(n) { all = all.concat(by[n]); });
    var avg = gradeAverage(all);
    var sumC = ttEl('div', 'gr2-card gr2-sum');
    var l = ttEl('div'); l.appendChild(ttEl('span', 'gr2-k', 'Overall average')); l.appendChild(ttEl('b', 'gr2-big no-i18n', grNum(avg))); sumC.appendChild(l);
    var rgt = ttEl('div', 'gr2-sum-r');
    var month = new Date(Date.now() - 30 * 86400000), older = all.filter(function(g) { var d = parseEduDate(g.date); return d && d < month; }), aOld = gradeAverage(older);
    if (avg != null && aOld != null) { var dm = aOld - avg, chip = grDeltaChip(dm); chip.appendChild(ttEl('span', null, ' ' + grT('a month'))); rgt.appendChild(chip); }
    rgt.appendChild(ttEl('span', 'gr2-sub', all.length + (all.length === 1 ? ' grade · ' : ' grades · ') + names.length + (names.length === 1 ? ' subject' : ' subjects')));
    sumC.appendChild(rgt); ttSheetBody.appendChild(sumC);
    if (!names.length) ttSheetBody.appendChild(ttEl('p', 'sheet-p', loadEduConn() ? 'Your grades appear here after the next EduPage sync.' : 'Connect EduPage to see your grades.'));
    names.forEach(function(n) {
      var list = by[n], sorted = grSorted(list), last = sorted[sorted.length - 1], a = gradeAverage(list), isNew = list.some(grIsNew);
      var row = ttEl('button', 'gr2-card gr2-row' + (isNew ? ' new' : '')); row.type = 'button';
      row.style.setProperty('--sc', subjectColor(n) || '#ebe4ff');
      row.appendChild(ttEl('span', 'gr2-badge no-i18n', grShort(n, list)));
      var mid = ttEl('span', 'gr2-mid'); mid.appendChild(ttEl('b', 'gr2-name no-i18n', n));
      var meta = ttEl('span', 'gr2-meta');
      if (isNew) { meta.appendChild(ttEl('span', 'gr2-new', 'NEW')); meta.appendChild(ttEl('span', 'no-i18n', ' ' + (last.value || '') + (last.title ? ' · ' + last.title.slice(0, 30) : ''))); }
      else meta.appendChild(ttEl('span', null, list.length + (list.length === 1 ? ' grade' : ' grades') + ' · latest ' + (last && last.value || '–')));
      mid.appendChild(meta); row.appendChild(mid);
      row.appendChild(grChart(list, false));
      var rr = ttEl('span', 'gr2-right'); rr.appendChild(ttEl('b', 'gr2-avg no-i18n', a != null ? grNum(a) : avgLabel(list))); if (a != null) rr.appendChild(grDeltaChip(grDelta(list))); row.appendChild(rr);
      row.addEventListener('click', function() { GR.subj = n; GR.target = null; GR.weight = null; renderGrades(); ttSheetBody.scrollTop = 0; });
      ttSheetBody.appendChild(row);
    });
    /* the next tests (up to three), each with the mark needed to keep the subject's current grade */
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    loadTests().map(function(t) { return { t: t, d: parseEduDate(t.date) }; }).filter(function(x) { return x.d && x.d >= today0; }).sort(function(a, b) { return a.d - b.d; }).slice(0, 3).forEach(function(nt) {
      var tr = ttEl('button', 'gr2-card gr2-test'); tr.type = 'button';
      tr.innerHTML = '<span class="gr2-test-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg></span>';
      var tt = ttEl('span', 'gr2-mid'); tt.appendChild(ttEl('b', 'no-i18n', (nt.t.kind || 'Test') + ' ' + (nt.t.subject || '') + ' · ' + nsDow(nt.d) + ' ' + nt.d.getDate() + '.' + (nt.d.getMonth() + 1) + '.'));
      if (nt.t.title) tt.appendChild(ttEl('span', 'gr2-meta no-i18n', nt.t.title.slice(0, 60))); tr.appendChild(tt);
      var key = String(nt.t.subject || '').trim().toLowerCase(), sl = null;
      names.forEach(function(n) { if (n.trim().toLowerCase() === key || grShort(n, by[n]).toLowerCase() === key) sl = n; });
      var sa = sl ? gradeAverage(by[sl]) : null;
      if (sa != null) { var keep = Math.min(5, Math.max(1, Math.round(sa))), need = gradeNeeded(by[sl], keep + 0.499, grDefaultWeight(by[sl])); if (need && need.kind === 'mark') tr.appendChild(ttEl('span', 'gr2-need', 'you need ' + need.mark)); }
      tr.addEventListener('click', function() { if (sl) { GR.subj = sl; GR.target = null; GR.weight = null; renderGrades(); } });
      ttSheetBody.appendChild(tr);
    });
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
  }
  function renderGradeSubject(n, list) {
    var head = ttEl('div', 'gr2-dhead');
    var back = ttEl('button', 'gr2-back'); back.type = 'button'; back.setAttribute('aria-label', 'All subjects'); back.title = 'All subjects';
    back.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    back.addEventListener('click', function() { GR.subj = null; renderGrades(); });
    head.appendChild(back);
    var ht = ttEl('div'); ht.appendChild(ttEl('h2', 'sheet-h no-i18n', n)); var te = grTeacher(n); if (te) ht.appendChild(ttEl('span', 'gr2-sub no-i18n', te));
    head.appendChild(ht); ttSheetBody.appendChild(head);
    var a = gradeAverage(list), card = ttEl('div', 'gr2-card gr2-dcard');
    card.style.setProperty('--sc', subjectColor(n) || '#ebe4ff');
    var top = ttEl('div', 'gr2-dtop'), l = ttEl('div'); l.appendChild(ttEl('span', 'gr2-k', 'Average')); l.appendChild(ttEl('b', 'gr2-big no-i18n', a != null ? grNum(a) : avgLabel(list))); top.appendChild(l);
    var r = ttEl('div', 'gr2-sum-r'); if (a != null) r.appendChild(grDeltaChip(grDelta(list))); r.appendChild(ttEl('span', 'gr2-sub', list.length + (list.length === 1 ? ' grade' : ' grades'))); top.appendChild(r);
    card.appendChild(top);
    if (a != null) card.appendChild(grChart(list, true, Math.min(5, Math.max(1, Math.round(a)) ) + 0.5));
    ttSheetBody.appendChild(card);
    var gl = ttEl('div', 'gr2-card gr2-list');
    grSorted(list).reverse().forEach(function(g) {
      var row = ttEl('div', 'gr2-g');
      row.appendChild(ttEl('span', 'gr-val no-i18n' + (g.num != null && g.type === '1' ? ' g' + Math.round(g.num) : ''), g.value || '–'));
      var mid = ttEl('span', 'gr2-mid'); mid.appendChild(ttEl('b', 'no-i18n', g.title || '')); if (!g.title) mid.firstChild.textContent = grT('Grade');
      var d = parseEduDate(g.date), bits = [];
      if (d) bits.push(d.getDate() + '.' + (d.getMonth() + 1) + '.');
      if (g.percent != null) bits.push(g.percent + ' %');
      if (g.classAvg != null) bits.push(grT('class') + ' ' + grNum(g.classAvg));
      mid.appendChild(ttEl('span', 'gr2-meta no-i18n', bits.join(' · ')));
      if (g.comment) mid.appendChild(ttEl('span', 'gr2-meta gr2-note no-i18n', String(g.comment).slice(0, 140)));
      row.appendChild(mid);
      if (g.weight != null && g.weight !== 1) row.appendChild(ttEl('span', 'gr2-w no-i18n', '×' + (Math.round(g.weight * 100) / 100)));
      if (grIsNew(g)) row.appendChild(ttEl('span', 'gr2-new', 'NEW'));
      gl.appendChild(row);
    });
    ttSheetBody.appendChild(gl);
    var calc = grCalc(list); if (calc) ttSheetBody.appendChild(calc);
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
  }
  function openGradesSheet() {
    GR.subj = null; GR.target = null; GR.weight = null;
    renderGrades();
    openSheet(ttSheet);
  }


  /* ---------- 1.75: school lunch (the EduPage canteen) ----------
     The relay reads the menu and what you ordered from EduPage and sends your
     changes straight back. Kept here for 20 minutes; Undo sends the old choice. */
  var LUNCH_KEY = 'notesino_lunch_v1', lunchPending = null, lunchTriedAt = 0, lunchDay = '';
  function lunchMonday(d) { d = new Date(d || Date.now()); var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return isoDateLocal(d); }
  function lunchLoad() { try { return JSON.parse(localStorage.getItem(LUNCH_KEY) || 'null'); } catch (e) { return null; } }
  function lunchSave(o) { try { localStorage.setItem(LUNCH_KEY, JSON.stringify(o)); } catch (e) {} if (window.NotesinoNativeWidgetSoon) window.NotesinoNativeWidgetSoon(); }
  function lunchFrom() { var t = new Date(); return isoDateLocal(t); }
  /* One request at a time: while one is running every caller waits for that same
     answer. (Handing back the old copy at once made the tile and sheet redraw, ask
     again and get the old copy again, endlessly, which froze the app.) */
  function lunchRefresh(force) {
    if (!loadEduConn()) return Promise.resolve(lunchLoad());
    if (lunchPending) return lunchPending;
    var c = lunchLoad(), from = lunchFrom();
    if (!force && c && c.from === from && Date.now() - c.at < 20 * 60 * 1000) return Promise.resolve(c);
    lunchTriedAt = Date.now();
    lunchPending = (async function() {
      try {
        var data = await eduApi('/lunch?from=' + from + (force ? '&fresh=1' : ''), { timeout: 45000 });
        c = { at: Date.now(), from: from, none: !!data.none, days: data.days || [] }; lunchSave(c);
      } catch (e) { if (c) { c.err = eduErrorText(e); } }
      return c;
    })();
    return lunchPending.then(function(r) { lunchPending = null; return r; }, function() { lunchPending = null; return lunchLoad(); });
  }
  /* a refresh started by drawing the tile or sheet: at most once a minute, never while one runs */
  function lunchAutoOk(gap) { return !lunchPending && Date.now() - lunchTriedAt > (gap || 60 * 1000); }
  function lunchMeal(day) { return day && (day.meals.filter(function(m) { return m.k === '2'; })[0] || day.meals[0]); }
  /* a dish belongs to one or more menus (r.ns); dishes of every menu (soup, salad) show once above the menus */
  function lunchNs(r) { return r.ns && r.ns.length ? r.ns : (r.n ? [r.n] : []); }
  function lunchShared(meal, r) { var ns = lunchNs(r), ch = meal.choices || []; return !ns.length || (ch.length > 1 && ch.every(function(c) { return ns.indexOf(c) !== -1; })); }
  function lunchRowsFor(meal, letter) { return (meal.rows || []).filter(function(r) { return !lunchShared(meal, r) && lunchNs(r).indexOf(letter) !== -1; }); }
  function lunchSoup(meal) { return (meal.rows || []).filter(function(r) { return lunchShared(meal, r); }); }
  /* "Menu A" alone says nothing: the dish is in the smaller lines under it */
  function lunchDish(r) {
    var sub = r.sub || [], nm = r.name || '';
    if (sub.length && /^(menu|obed|jedlo|ponuka|hlavné jedlo)\s*[A-H0-9]?\s*:?$/i.test(nm)) return sub[0];
    if (sub.length && /^(polievka|šalát|salát|dezert|múčnik|nápoj|príloha|soup|salad|dessert|drink)\s*:?$/i.test(nm)) return nm.replace(/:$/, '') + ': ' + sub[0];
    return nm || sub[0] || '';
  }
  /* 2.0: the same dish listed twice (older relay copies) shows once */
  function lunchUniq(rows) { var seen = {}; return rows.filter(function(r) { var k = String(lunchDish(r)).toLowerCase().replace(/\s*:\s*/g, ': ').replace(/\s+/g, ' ').trim(); if (seen[k]) return false; seen[k] = 1; return true; }); }
  function lunchIsSoup(r) { return /^\s*(polievka|soup)\b/i.test(r.name || ''); }
  /* the dish to name for a menu: its main course, not the soup every menu shares */
  function lunchMainName(meal, letter) { var rs = lunchUniq(lunchRowsFor(meal, letter)), m = rs.filter(function(r) { return !lunchIsSoup(r); }); return (m.length ? m : rs).map(lunchDish).join(', '); }
  function lunchMore(r) { var d = lunchDish(r); return (r.sub || []).filter(function(x) { return x !== d && d.slice(-x.length - 2) !== ': ' + x; }); }
  function lunchUntil(meal) { var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/.exec(meal.until || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null; }
  function lunchLocked(meal) { var u = lunchUntil(meal); return !!u && Date.now() > u.getTime(); }
  function lunchDayLabel(iso) {
    var d = parseLocalDate(iso), t = new Date(); t.setHours(0, 0, 0, 0);
    var diff = Math.round((d - t) / 864e5);
    return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : DAY_FULL_NAMES[JS_DAY_TO_CODE[d.getDay()]] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
  }
  /* the day the tile shows: today until lunch is over, then the next day with a menu */
  function lunchPickDay(c) {
    if (!c || !c.days || !c.days.length) return null;
    var today = isoDateLocal(new Date()), nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    for (var i = 0; i < c.days.length; i++) {
      var d = c.days[i]; if (d.date < today) continue;
      if (d.date === today) { var m = lunchMeal(d), end = tdMin(m && m.to); if (end != null && nowMin > end) continue; }
      return d;
    }
    return null;
  }
  function lunchTile() {
    var c = lunchLoad();
    var t = tdTile('td-lunch td-wide', 'Lunch', function() { openLunchSheet(); });
    var day = lunchPickDay(c), meal = lunchMeal(day);
    if (!loadEduConn()) t.appendChild(ttEl('span', 'td-small', 'Connect EduPage'));
    else if (c && c.none) t.appendChild(ttEl('span', 'td-small', 'Your school has no lunches on EduPage'));
    else if (!meal) { t.appendChild(c ? ttEl('span', 'td-small', 'No menu yet') : nsSkel(2)); }
    else {
      var row = ttEl('span', 'td-lunch-row');
      var badge = ttEl('span', 'td-lunch-badge no-i18n', meal.ordered || '–'); if (!meal.ordered) badge.classList.add('off');
      var bl = window.NS_I18N ? NS_I18N.t(meal.ordered ? 'Menu {m} ordered' : 'Not signed in to lunch. Tap to choose', { m: meal.ordered }) : '';
      badge.title = bl; badge.setAttribute('aria-label', bl); badge.setAttribute('role', 'img');
      var tx = ttEl('span', 'td-lunch-t');
      var name = meal.ordered ? lunchMainName(meal, meal.ordered) : '';
      tx.appendChild(ttEl('span', 'td-big ' + (name ? 'no-i18n' : ''), name || (meal.off ? 'Signed off' : 'Nothing ordered')));
      tx.appendChild(ttEl('span', 'td-small', lunchDayLabel(day.date) + (meal.from ? ' · ' + meal.from + '–' + meal.to : '')));
      row.appendChild(badge); row.appendChild(tx); t.appendChild(row);
    }
    /* 1.9: the 3D lunch box lives here now (it used to sit on the school's-over card) */
    /* 2.0: the floating 3D lunch box is gone: the letter and the dish say enough */
    if (loadEduConn() && (!c || c.from !== lunchFrom() || Date.now() - c.at > 20 * 60 * 1000) && lunchAutoOk()) {
      lunchRefresh(false).then(function(n) { if (n && (!c || n.at !== c.at) && document.body.contains(t)) { var nt = lunchTile(); nt.className = t.className; t.replaceWith(nt); } });
    }
    return t;
  }
  var lunchJustOrdered = '';
  /* the menu someone had before signing off, so switching lunch back on brings it back */
  var LUNCH_PREV_KEY = 'notesino_lunch_prev_v1';
  function lunchPrevChoice(date, meal) { var m = {}; try { m = JSON.parse(localStorage.getItem(LUNCH_PREV_KEY) || '{}'); } catch (e) {} var p = m[date]; return p && meal.choices.indexOf(p) !== -1 ? p : (meal.choices[0] || 'A'); }
  function lunchRememberChoice(date, letter) { var m = {}; try { m = JSON.parse(localStorage.getItem(LUNCH_PREV_KEY) || '{}'); } catch (e) {} m[date] = letter; Object.keys(m).sort().slice(0, -30).forEach(function(k) { delete m[k]; }); try { localStorage.setItem(LUNCH_PREV_KEY, JSON.stringify(m)); } catch (e) {} }
  async function lunchOrder(date, meal, choice, undoOf, btn) {
    var c = lunchLoad();
    if (choice === 'AX' && meal.ordered) lunchRememberChoice(date, meal.ordered);
    try {
      var data = await eduApi('/lunch/order', { method: 'POST', body: { date: date, meal: meal.k, choice: choice, from: lunchFrom() }, timeout: 45000 });
      /* 1.91: the Order button shrinks into a green tick, then the menu gets its "Ordered" stamp */
      if (btn && choice !== 'AX' && !document.body.classList.contains('reduce-motion')) {
        btn.classList.add('ns-done'); btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        await new Promise(function(r) { setTimeout(r, 520); });
      }
      lunchJustOrdered = choice !== 'AX' && !undoOf ? date + '|' + choice : '';
      lunchSave({ at: Date.now(), from: lunchFrom(), none: !!data.none, days: data.days || [] });
      if (!undoOf) {
        var prev = meal.ordered || 'AX';
        showToast(choice === 'AX' ? 'Lunch signed off' : 'Lunch ' + choice + ' ordered', function() { lunchOrder(date, meal, prev, true); });
      } else showToast('Back as it was');
    } catch (e) { showToast(eduErrorText(e)); }
    if (document.body.classList.contains('lunch-open')) openLunchSheet(lunchDay);
    renderToday();
  }
  var lunchOpenRows = {};
  /* 1.91: when real content replaces the loading placeholder, it fades in once */
  function nsFadeIfWasLoading(box) { var had = !!box.querySelector('.ns-skel'); box.classList.remove('ns-in'); if (had) { void box.offsetWidth; box.classList.add('ns-in'); } }
  function openLunchSheet(dayIso) {
    var c = lunchLoad();
    nsFadeIfWasLoading(ttSheetBody);
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head'); head.style.setProperty('--lc', '#fff1dc');
    head.appendChild(ttEl('h2', 'sheet-h', 'Lunch'));
    if (!(c && c.at)) head.appendChild(ttEl('div', 'sheet-sub', 'Loading…'));
    ttSheetBody.appendChild(head);
    if (!loadEduConn()) { ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'Connect EduPage to see and order lunch.')); }
    else if (c && c.none) { ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'Your school has no lunches on EduPage')); }
    else if (c && c.days && c.days.length) {
      var today = isoDateLocal(new Date());
      var days = c.days.filter(function(d) { return d.date >= today; });
      var pick = days.filter(function(d) { return d.date === dayIso; })[0] || lunchPickDay(c) || days[0];
      lunchDay = pick ? pick.date : '';
      var chips = ttEl('div', 'lunch-days');
      days.forEach(function(d) {
        var dd = parseLocalDate(d.date), m = lunchMeal(d);
        var b = ttEl('button', 'lunch-day' + (d === pick ? ' on' : '')); b.type = 'button';
        b.appendChild(ttEl('span', 'lunch-day-w', DAY_FULL_NAMES[JS_DAY_TO_CODE[dd.getDay()]].slice(0, 2)));
        b.appendChild(ttEl('span', 'lunch-day-n no-i18n', dd.getDate() + '.'));
        b.appendChild(ttEl('span', 'lunch-day-o no-i18n' + (m && m.ordered ? '' : ' off'), m && m.ordered ? m.ordered : '–'));
        b.addEventListener('click', function() { openLunchSheet(d.date); });
        chips.appendChild(b);
      });
      ttSheetBody.appendChild(chips);
      var meal = lunchMeal(pick);
      if (meal) {
        var locked = lunchLocked(meal), u = lunchUntil(meal);
        var info = ttEl('div', 'lunch-info'), lunchTail = [];
        info.appendChild(ttEl('span', null, lunchDayLabel(pick.date)));
        if (meal.from) info.appendChild(ttEl('span', 'no-i18n', meal.from + '–' + meal.to));
        if (u && !locked) info.appendChild(ttEl('span', 'lunch-until', 'Change until ' + icsPad(u.getHours()) + ':' + icsPad(u.getMinutes()) + (isoDateLocal(u) !== pick.date ? ' · ' + u.getDate() + '.' + (u.getMonth() + 1) + '.' : '')));
        /* 1.99: nothing sits above the menus; the day, time and deadline go right under them */
        /* past the deadline: one bold line that can't be missed */
        if (u && locked) {
          var lk = ttEl('div', 'lunch-lock');
          lk.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
          lk.appendChild(ttEl('b', null, 'Changes closed ' + icsPad(u.getHours()) + ':' + icsPad(u.getMinutes())));
          lunchTail.push(lk);
        }
        /* the menus: one compact row per letter; tap it to see what that menu is, and order from there.
           1.82: nothing loose above them (lines that belong to no menu sit inside every dropdown), and menus
           that are only the soup fold into one row, like the many empty ones EduPage lists */
        var shared = lunchSoup(meal), notes = meal.note || [];
        var T = function(x) { return window.NS_I18N ? NS_I18N.t(x) : x; };
        var letters = meal.choices.length ? meal.choices : ['A'];
        var soupOnly = letters.filter(function(l) { return l !== meal.ordered && !lunchRowsFor(meal, l).some(function(r) { return !lunchIsSoup(r); }) && !shared.some(function(r) { return !lunchIsSoup(r); }); });
        if (soupOnly.length < 2 || soupOnly.length === letters.length) soupOnly = [];
        var showSoup = !!lunchOpenRows[pick.date + ':soup'];
        /* 2.0: one switch to sign in to lunch or sign off, right in the app (on: the menu you had before, else the first) */
        var sw = ttEl('label', 'sheet-switch lunch-signin' + (locked ? ' locked' : ''));
        sw.appendChild(ttEl('span', null, 'Signed in to lunch'));
        var swi = document.createElement('input'); swi.type = 'checkbox'; swi.checked = !!meal.ordered; swi.disabled = locked; swi.setAttribute('aria-label', T('Signed in to lunch'));
        swi.addEventListener('change', function() {
          swi.disabled = true;
          if (swi.checked) lunchOrder(pick.date, meal, lunchPrevChoice(pick.date, meal));
          else lunchOrder(pick.date, meal, 'AX');
        });
        sw.appendChild(swi); ttSheetBody.appendChild(sw);
        letters.forEach(function(letter) {
          if (soupOnly.indexOf(letter) !== -1 && !showSoup) return;
          var rows = lunchUniq(shared.concat(lunchRowsFor(meal, letter))), key = pick.date + ':' + letter, isOn = meal.ordered === letter;
          var card = ttEl('div', 'lunch-opt' + (isOn ? ' on' : '') + (locked ? ' locked' : ''));
          card.dataset.letter = letter;
          var hd = ttEl('button', 'lunch-opt-h'); hd.type = 'button';
          hd.appendChild(ttEl('span', 'lunch-opt-l no-i18n', letter));
          hd.appendChild(ttEl('span', 'lunch-opt-n no-i18n', 'Menu ' + letter));
          if (isOn) { var okM = ttEl('span', 'lunch-opt-ok', '✓ ' + T('Ordered')); if (lunchJustOrdered === pick.date + '|' + letter) { okM.classList.add('ns-stamp'); lunchJustOrdered = ''; } hd.appendChild(okM); }
          var chev = ttEl('span', 'lunch-opt-chev'); chev.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
          hd.appendChild(chev);
          card.appendChild(hd);
          var det = ttEl('div', 'lunch-opt-d');
          rows.forEach(function(r, i) {
            var main = lunchShared(meal, r) || lunchIsSoup(r) ? 'span' : 'b';
            det.appendChild(ttEl(main, 'lunch-line no-i18n', lunchDish(r)));
            lunchMore(r).forEach(function(l) { det.appendChild(ttEl('span', 'lunch-sub no-i18n', l)); });
            var mt = [r.w, r.al ? T('Allergens') + ' ' + r.al : ''].filter(Boolean).join(' · ');
            if (mt) det.appendChild(ttEl('span', 'lunch-meta no-i18n', mt));
          });
          notes.forEach(function(l) { det.appendChild(ttEl('span', 'lunch-sub no-i18n', l)); });
          if (!locked && !isOn) {
            var ob = ttEl('button', 'btn lunch-order no-i18n', T('Order') + ' ' + letter); ob.type = 'button';
            ob.addEventListener('click', function(e) { e.stopPropagation(); ob.disabled = true; card.classList.add('busy'); lunchOrder(pick.date, meal, letter, false, ob); });
            det.appendChild(ob);
          }
          function setOpen(o) { lunchOpenRows[key] = o; det.hidden = !o; card.classList.toggle('open', o); hd.setAttribute('aria-expanded', o ? 'true' : 'false'); }
          hd.addEventListener('click', function() { setOpen(!lunchOpenRows[key]); });
          card.appendChild(det); setOpen(!!lunchOpenRows[key]);
          ttSheetBody.appendChild(card);
        });
        if (soupOnly.length) {
          var so = ttEl('button', 'lunch-soup-more'); so.type = 'button';
          var rng = soupOnly.length > 2 && soupOnly.every(function(l, i) { return i === 0 || l.charCodeAt(0) === soupOnly[i - 1].charCodeAt(0) + 1; }) ? soupOnly[0] + '–' + soupOnly[soupOnly.length - 1] : soupOnly.join(', ');
          so.appendChild(ttEl('span', 'no-i18n', 'Menu ' + rng));
          so.appendChild(ttEl('span', 'lunch-soup-t', showSoup ? 'Hide' : 'only soup'));
          so.setAttribute('aria-expanded', showSoup ? 'true' : 'false');
          so.addEventListener('click', function() { lunchOpenRows[pick.date + ':soup'] = !showSoup; openLunchSheet(pick.date); });
          ttSheetBody.appendChild(so);
        }
        lunchTail.unshift(info); lunchTail.forEach(function(x) { ttSheetBody.appendChild(x); });
      } else ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'No lunch this day'));
    } else ttSheetBody.appendChild(c && c.err ? ttEl('p', 'sheet-p ns-error', c.err) : nsSkel(4, true));
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
    if (!ttSheet.classList.contains('open')) openSheet(ttSheet);
    document.body.classList.add('lunch-open');
    /* 2.0: opening the sheet asks EduPage again when the copy is over a minute old, so an order made on EduPage itself shows up */
    if ((!c || Date.now() - c.at > 60 * 1000 || (c.err && !c.days.length)) && lunchAutoOk(15 * 1000)) lunchRefresh(!!c).then(function(n) { if (n && (!c || n.at !== c.at || n.err !== c.err) && document.body.classList.contains('lunch-open')) openLunchSheet(dayIso); });
  }
  window.NotesinoLunch = { open: openLunchSheet, refresh: lunchRefresh };

  /* ---------- Today: the home dashboard ----------
     A bento board of what matters right now: the lesson in progress (or the
     next one), what comes after it, homework, upcoming reminders, a pinned
     note and the latest school message. Everything on it is a shortcut. */
  var LAST_MSG_KEY = 'notesino_edu_last_msg_v1';
  var todayWrap = document.getElementById('todayWrap');
  var TD_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var TD_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function tdMin(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }

  /* The lessons of one calendar day (merged multi-period blocks, no free periods). */
  function tdLessonsFor(date) {
    var code = JS_DAY_TO_CODE[date.getDay()];
    var dIdx = timetable.days.indexOf(code);
    if (dIdx === -1) return { dIdx: -1, list: [] };
    var cells = ttCellsForWeek(weekLetterForDate(date));
    var list = [];
    for (var p = 0; p < timetable.periods.length; p++) {
      var entry = cells[ttKey(dIdx, p)];
      if (!ttHasContent(entry) || entry.free) continue;
      var span = ttSpanFor(cells, dIdx, p, entry, true); /* the dashboard counts every lesson on its own */
      var last = Math.min(p + span - 1, timetable.periods.length - 1);
      list.push({ dIdx: dIdx, pIdx: p, entry: entry, name: ttPlainText(entry.subject), short: ttShortLabel(entry), room: entry.room || '', teacher: entry.teacher || '',
        start: timetable.periods[p].start, end: timetable.periods[last].end, color: ttColorFor(entry), cancelled: !!entry.cancelled });
      p = last;
    }
    return { dIdx: dIdx, list: list };
  }

  function tdNextSchoolDay(from) {
    for (var i = 1; i <= 7; i++) {
      var d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      var l = tdLessonsFor(d).list.filter(function(x) { return !x.cancelled; });
      if (l.length) return { date: d, first: l[0] };
    }
    return null;
  }

  function tdTile(cls, label, onTap) {
    var t = ttEl('button', 'td-tile ' + (cls || ''));
    t.type = 'button';
    if (label) t.appendChild(ttEl('span', 'td-k', label));
    if (onTap) t.addEventListener('click', onTap);
    return t;
  }
  /* 1.81: the next lesson of a subject (today only if it has not started yet), within 14 days.
     Homework is shown "for the next lesson", not only by date. */
  function nextLessonFor(subject, notAfterMs) {
    var key = String(subject || '').trim().toLowerCase(); if (!key) return null;
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    for (var i = 0; i < 14; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (notAfterMs && d.getTime() > notAfterMs) return null;
      var hit = tdLessonsFor(d).list.filter(function(l) { return !l.cancelled && (String(l.name).trim().toLowerCase() === key || String(l.short).trim().toLowerCase() === key) && (i > 0 || tdMin(l.start) > nowMin); })[0];
      if (hit) return { date: d, lesson: hit, word: i === 0 ? 'today' : i === 1 ? 'tomorrow' : TD_DOW[d.getDay()], period: ttPeriodNum(hit.pIdx) };
    }
    return null;
  }
  window.NotesinoNextLesson = nextLessonFor;
  /* "Tomorrow" or the weekday name for a date */
  function tdDayWord(date, now) { return date.toDateString() === new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toDateString() ? 'Tomorrow' : DAY_FULL_NAMES[JS_DAY_TO_CODE[date.getDay()]]; }
  function tdLeft(mins) { return mins >= 90 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'; }
  function tdWhen(ms) {
    var d = new Date(ms), now = new Date();
    var t = icsPad(d.getHours()) + ':' + icsPad(d.getMinutes());
    var day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return day === 0 ? t : day === 1 ? 'Tomorrow ' + t : TD_DOW[d.getDay()] + ' ' + t;
  }

  function tdOpenLesson(l) {
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    ttShowLessonDetail(l.dIdx, l.pIdx);
  }

  function tdShowMessage(msg) {
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head');
    head.style.setProperty('--lc', '#ffe8cc');
    head.appendChild(ttEl('h2', 'sheet-h', 'School message'));
    head.appendChild(ttEl('div', 'sheet-sub', [msg.from, msg.at ? String(msg.at).slice(0, 16) : ''].filter(Boolean).join(' · ')));
    ttSheetBody.appendChild(head);
    var txt = nsMsgBody('rm-msg-text allow-select', msg.text || '', msg.files);
    txt.style.padding = '4px 2px 6px';
    ttSheetBody.appendChild(txt);
    var actions = ttEl('div', 'sheet-actions');
    var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  /* ---------- Dashboard settings ----------
     Which widgets show, in what order, how wide, and how the whole board
     looks. Kept in settings.dash, so it follows the account. */
  var DASH_ICONS = {
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
    exam: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/><path d="M22 9v5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    lunch: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17"/>',
    move: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    next: '<path d="M5 12h12M13 7l5 5-5 5"/>',
    hw: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M9 11l2 2 3.5-4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    book: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h10.5M9 8.5h5"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="M9 14l-1.5 6.5L12 18l4.5 2.5L15 14"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
    up: '<path d="M12 18V6M6.5 11.5L12 6l5.5 5.5"/>', down: '<path d="M12 6v12M6.5 12.5L12 18l5.5-5.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.6A9.9 9.9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 3.9M6.6 6.7C3.9 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/>',
    wide: '<rect x="3" y="7" width="18" height="10" rx="2.5"/>', half: '<rect x="3" y="7" width="8" height="10" rx="2.5"/><rect x="13" y="7" width="8" height="10" rx="2.5" stroke-dasharray="2 2"/>',
    sCards: '<rect x="3.5" y="4" width="7.5" height="7.5" rx="2"/><rect x="13" y="4" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/>',
    sGlass: '<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M7 15l4-6M11 16l5-8" opacity=".6"/>',
    sMinimal: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    sBold: '<rect x="3.5" y="4" width="17" height="16" rx="4" fill="currentColor" stroke="none"/>',
    tM: '<path d="M6 18L10 6h1l4 12M7.5 14h6"/>', tL: '<path d="M4 19L9.5 4h1.5L16.5 19M6 14.5h9M18 10h4M20 8v4"/>',
    cozy: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/>', compact: '<rect x="4" y="4" width="16" height="4" rx="1.5"/><rect x="4" y="10" width="16" height="4" rx="1.5"/><rect x="4" y="16" width="16" height="4" rx="1.5"/>',
    hourglass: '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5"/>',
    sticky: '<path d="M5 4.5h14v10l-5 5H5z"/><path d="M14 19.5v-5h5M8.5 9h7M8.5 12.5h4"/>',
    counter: '<rect x="4.5" y="3.5" width="15" height="17" rx="3"/><path d="M8 7.5h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
    calcfull: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7 8h10"/><path d="M7.5 12.5h2M7.5 16.5h2M11 12.5h2M11 16.5h2M14.5 12.5h2M14.5 16.5h2"/>',
    flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>',
    clock2: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>', trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>'
  };
  /* ---------- Dashboard: a modular dock ----------
     The dashboard is a list of elements (settings.dash.items) the user adds,
     removes, moves and resizes in Appearance > Dashboard. Some elements exist
     once (Week, Lesson now...), counters, notes and countdowns as often as wanted. */
  /* 1.99: on phones and tablets (two columns) a small tile that would sit alone in its row stretches across it, so no empty cell is left */
  function dashFillHoles(grid) {
    if (!grid || !grid.isConnected) return; var cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length, kids = Array.prototype.slice.call(grid.children);
    kids.forEach(function(k) { k.classList.remove('td-fill'); }); if (cols !== 2) return;
    var pos = 0, prev = null;
    kids.forEach(function(k) { var big = k.classList.contains('td-wide') || k.classList.contains('td-hero') || k.classList.contains('td-week');
      if (big) { if (pos === 1 && prev) prev.classList.add('td-fill'); pos = 0; prev = null; } else { pos = (pos + 1) % 2; prev = pos === 1 ? k : null; } });
    if (pos === 1 && prev) prev.classList.add('td-fill');
  }
  window.addEventListener('resize', function() { var g = document.querySelector('#todayWrap .td-grid'); if (g) dashFillHoles(g); });
  var DASH_TYPES = {
    week: { n: 'Week', ic: 'cal', size: 'w', one: 1 },
    hero: { n: 'Lesson now', ic: 'play', size: 'w', one: 1 },
    test: { n: 'Next test', ic: 'exam', size: 'w', one: 1 },
    lunch: { n: 'Lunch', ic: 'lunch', size: 'w', one: 1 },
    next: { n: 'Next lesson', ic: 'next', size: 's', one: 1 },
    timeleft: { n: 'Time left', ic: 'hourglass', size: 's', one: 1 },
    homework: { n: 'Homework', ic: 'hw', size: 's', one: 1 },
    reminders: { n: 'Reminders', ic: 'bell', size: 'w', one: 1 },
    note: { n: 'Notebook', ic: 'book', size: 'w', one: 1 },
    grades: { n: 'Grades', ic: 'award', size: 's', one: 1 },
    messages: { n: 'Messages', ic: 'mail', size: 's', one: 1 },
    clock: { n: 'Clock', ic: 'clock2', size: 's', one: 1 },
    memo: { n: 'Quick note', ic: 'sticky', size: 'w' },
    counter: { n: 'Calculator shortcut', ic: 'counter', size: 's' }, /* 1.99: the old counter became a calculator; the id stays so saved layouts keep their place */
    calc: { n: 'Calculator', ic: 'calcfull', size: 'w' }, /* 2.0: the whole calculator right on the dashboard */
    countdown: { n: 'Countdown', ic: 'flag', size: 's' }
  };
  var DASH_W = DASH_TYPES;
  var DASH_ORDER = ['week', 'hero', 'test', 'lunch', 'next', 'timeleft', 'homework', 'reminders', 'note', 'grades', 'messages'];
  /* a new dashboard starts with the 1.81 layout; after that every element is added and removed by hand */
  var DASH_DEFAULT = DASH_ORDER;
  function dashIco(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 20) + '" height="' + (sz || 20) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (DASH_ICONS[k] || '') + '</svg>'; }
  function dashNewId(t) { return DASH_TYPES[t] && DASH_TYPES[t].one ? t : t + '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function dashCfg() {
    var d = settings.dash && typeof settings.dash === 'object' ? settings.dash : {};
    var items;
    if (Array.isArray(d.items)) {
      items = d.items.filter(function(it) { return it && DASH_TYPES[it.t] && it.id; });
      /* nothing is added on its own: the dashboard shows exactly the elements the user added */
    }
    else {
      /* older saves kept order / hidden / size: turn them into elements */
      var order = Array.isArray(d.order) ? d.order.filter(function(id) { return DASH_TYPES[id]; }) : [];
      if (!order.length) order = DASH_DEFAULT.slice();
      items = order.filter(function(id) { return !(d.hidden || {})[id]; }).map(function(id) { return { id: id, t: id, size: (d.size || {})[id] || DASH_TYPES[id].size }; });
    }
    if (settings.dash && typeof settings.dash === 'object' && !settings.dash.v17) settings.dash.v17 = 1;
    if (settings.dash && typeof settings.dash === 'object' && !settings.dash.v175) settings.dash.v175 = 1;
    return { items: items, style: d.style || 'cards', density: d.density || 'cozy', text: d.text || 'm', greet: d.greet !== false, date: d.date !== false, icons: d.icons !== false };
  }
  /* ----- what the iPhone widgets draw: the same timetable (week A and B), colours and dashboard
     modules as the app. Sent to your account; the widget reads it from there. ----- */
  function widgetSnapshot() {
    var plain = function(x) { return ttPlainText(x || '').trim(); };
    var periods = (timetable.periods || []).map(function(p, i) { return { n: p.num != null ? p.num : i + 1, s: p.start || '', e: p.end || '' }; });
    var grid = function(cells) {
      return (timetable.days || []).map(function(day, dIdx) {
        return periods.map(function(p, pIdx) {
          var e = (cells || {})[ttKey(dIdx, pIdx)];
          if (!ttHasContent(e) || e.free) return null;
          var c = { s: plain(ttShortLabel(e)) || plain(e.subject).slice(0, 4), n: plain(ttDisplayName(e)), c: ttColorFor(e) };
          if (e.room) c.r = String(e.room).slice(0, 16);
          if (e.teacher) c.t = String(e.teacher).slice(0, 30);
          if (e.span > 1) c.sp = e.span;
          if (e.cancelled) c.x = 1;
          return c;
        });
      });
    };
    var letters = {};
    var mon = startOfWeekMonday(new Date()); mon.setDate(mon.getDate() - 7);
    for (var i = 0; i < 10; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i * 7); var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); letters[key] = weekLetterForDate(d); }
    var rot = !!(timetable.rotation && timetable.rotation.enabled) && Object.keys(timetable.cellsB || {}).length > 0;
    var mods = dashCfg().items.filter(function(it) { return it.t === 'countdown' || it.t === 'memo'; }).map(function(it) {
      var c = it.cfg || {}, m = { t: it.t, l: c.label || DASH_TYPES[it.t].n };
      if (it.t === 'countdown') m.d = c.date || '';
      if (it.t === 'memo') m.x = String(c.text || '').slice(0, 400);
      return m;
    });
    var rems = window.NotesinoReminders ? window.NotesinoReminders.getAll() : [];
    var now = Date.now();
    var hw = rems.filter(function(r) { return r.kind === 'homework' && (r.due || r.start) >= now - 86400000; }).sort(function(a, b) { return (a.due || a.start) - (b.due || b.start); }).slice(0, 6).map(function(r) { return { x: String(r.title || '').slice(0, 80), d: r.due || r.start }; });
    var grades = (loadGrades().grades || []).slice(0, 40), nums = grades.filter(function(g) { return g.num != null && !g.max; }).map(function(g) { return g.num; });
    var cs = getComputedStyle(document.documentElement);
    return {
      v: 1, days: (timetable.days || []).slice(0, 7), periods: periods, rot: rot, letters: letters,
      weeks: rot ? { A: grid(timetable.cells), B: grid(timetable.cellsB) } : { A: grid(timetable.cells) },
      mods: mods, hw: hw,
      lang: NS_I18N.lang() === 'sk' ? 'sk' : 'en',
      /* 2.0.1: lunch and the next test, for the one Orbit widget */
      lunch: (function() { try { var c = lunchLoad(), day = lunchPickDay(c), meal = lunchMeal(day); if (!meal) return null; return { date: day.date, letter: meal.ordered || '', name: meal.ordered ? lunchMainName(meal, meal.ordered).slice(0, 80) : '', off: !!meal.off, from: meal.from || '' }; } catch (e) { return null; } })(),
      test: (function() { try { var t0 = new Date(); t0.setHours(0, 0, 0, 0); var nt = loadTests().map(function(t) { return { t: t, d: parseEduDate(t.date) }; }).filter(function(x) { return x.d && x.d >= t0; }).sort(function(a, b) { return a.d - b.d; })[0]; return nt ? { s: String(nt.t.subject || nt.t.kind || 'Test').slice(0, 40), k: String(nt.t.title || '').slice(0, 60), date: isoDateLocal(nt.d) } : null; } catch (e) { return null; } })(),
      /* 2.0: the calculator's last answer, for the lock-screen widget */
      calc: (function() { var cs = window.NsCalc && window.NsCalc._state; if (!cs || !cs.last) return null; var h = (cs.hist || [])[0] || {}; return { r: String(cs.last), e: h.r === cs.last ? String(h.e || '').slice(0, 60) : '', at: h.t || 0 }; })(),
      grades: { avg: nums.length ? Math.round(nums.reduce(function(a, b) { return a + b; }, 0) / nums.length * 100) / 100 : null, last: grades.slice(0, 4).map(function(g) { return { s: g.short || g.subject || '', v: g.value }; }) },
      accent: (cs.getPropertyValue('--accent-solid') || '#7c3aed').trim(), dark: document.documentElement.getAttribute('data-theme') === 'dark',
      url: /^https?:/.test(location.protocol) ? location.href.replace(/[#?].*$/, '') : 'https://tomas217chriastel-cyber.github.io/Notesino/'
    };
  }
  window.NotesinoWidgetSnapshot = widgetSnapshot;
  document.addEventListener('nscalc', function() { if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon(); nativeWidgetSoon(); });
  /* 2.0.1: the Android Orbit widget gets lunch, homework, the next test and the calculator's last answer straight
     from the app (no account needed); the timetable goes through saveTimetable as before */
  var nativeWidgetTimer = 0, nativeWidgetLast = '';
  function nativeWidgetSoon() {
    if (!window.NotesinoNative || !window.NotesinoNative.saveWidget) return;
    clearTimeout(nativeWidgetTimer);
    nativeWidgetTimer = setTimeout(function() {
      try {
        var sn = widgetSnapshot();
        var out = JSON.stringify({ lang: NS_I18N.lang() === 'sk' ? 'sk' : 'en', lunch: sn.lunch, hw: (sn.hw || []).slice(0, 3), test: sn.test, calc: sn.calc ? sn.calc.r : '' });
        if (out !== nativeWidgetLast) { nativeWidgetLast = out; window.NotesinoNative.saveWidget(out); }
      } catch (e) {}
    }, 1500);
  }
  window.NotesinoNativeWidgetSoon = nativeWidgetSoon;
  setTimeout(nativeWidgetSoon, 2500);
  /* 2.0: Orbit opened with #calc (from a lock-screen or home-screen widget) goes straight to the calculator */
  function calcFromHash() { if (location.hash !== '#calc' || !window.NsCalc) return; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} setTimeout(function() { window.NsCalc.open(); }, 300); }
  window.addEventListener('hashchange', calcFromHash); window.addEventListener('load', function() { setTimeout(calcFromHash, 900); });
  function dashSave(c, keepView) { settings.dash = c; saveSettings(); if (window.NotesinoWidgetPushSoon) window.NotesinoWidgetPushSoon(); if (!keepView && openSection === 'today') renderToday(); }
  function dashItem(c, id) { return c.items.filter(function(x) { return x.id === id; })[0]; }

  /* elements with their own data: counter, quick note, countdown */
  function dashBuildCustom(it, D) {
    var cfg = it.cfg || (it.cfg = {});
    var persist = function() { var c = dashCfg(), mine = dashItem(c, it.id); if (mine) { mine.cfg = cfg; dashSave(c, true); } };
    if (it.t === 'counter') {
      var t = ttEl('button', 'td-tile td-calc'); t.type = 'button';
      var lb = (cfg.label && cfg.label !== 'Counter') ? cfg.label : 'Calculator';
      t.setAttribute('aria-label', NS_I18N.t('Open the calculator'));
      t.appendChild(ttEl('span', 'td-k', lb));
      var face = ttEl('span', 'td-calc-face'); face.setAttribute('aria-hidden', 'true'); for (var q = 0; q < 12; q++) face.appendChild(document.createElement('i')); t.appendChild(face);
      var lastR = window.NsCalc && window.NsCalc.last && window.NsCalc.last();
      t.appendChild(ttEl('span', 'td-big td-count', lastR ? lastR : '0'));
      t.addEventListener('click', function() { if (window.NsCalc) window.NsCalc.open(); });
      return t;
    }
    if (it.t === 'calc') {
      var cw = ttEl('div', 'td-tile td-calcw');
      cw.appendChild(ttEl('span', 'td-k', cfg.label || 'Calculator'));
      if (window.NsCalc && window.NsCalc.mount) window.NsCalc.mount(cw, it.id);
      return cw;
    }
    if (it.t === 'memo') {
      var m = ttEl('div', 'td-tile td-memo');
      m.appendChild(ttEl('span', 'td-k', cfg.label || 'Quick note'));
      var ed = ttEl('div', 'td-memo-ed allow-select'); ed.setAttribute('contenteditable', 'true'); ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', cfg.label || 'Quick note'); ed.setAttribute('data-ph', 'Write something…');
      ed.textContent = cfg.text || '';
      var tmr = null;
      ed.addEventListener('input', function() { cfg.text = ed.innerText.slice(0, 2000); clearTimeout(tmr); tmr = setTimeout(persist, 500); });
      ed.addEventListener('blur', function() { cfg.text = ed.innerText.slice(0, 2000); persist(); });
      m.appendChild(ed);
      return m;
    }
    if (it.t === 'countdown') {
      var c0 = ttEl('button', 'td-tile td-countdown'); c0.type = 'button';
      c0.appendChild(ttEl('span', 'td-k', cfg.label || 'Countdown'));
      var dt = cfg.date ? new Date(cfg.date + 'T00:00:00') : null, today0 = new Date(); today0.setHours(0, 0, 0, 0);
      if (dt && !isNaN(dt)) {
        var days = Math.round((dt - today0) / 86400000);
        c0.appendChild(ttEl('span', 'td-big', days === 0 ? 'Today' : Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days')));
        c0.appendChild(ttEl('span', 'td-small', (days < 0 ? 'since ' : '') + TD_DOW[dt.getDay()] + ' ' + dt.getDate() + ' ' + TD_MONTHS[dt.getMonth()]));
      } else { c0.appendChild(ttEl('span', 'td-big', '—')); c0.appendChild(ttEl('span', 'td-small', 'Pick a date')); }
      c0.addEventListener('click', function() { dashOpen(it.id); });
      return c0;
    }
    return null;
  }

  /* the dock editor: Appearance > Dashboard (the Customize button opens it there) */
  var dashSel = '';
  /* hold a dock tile: it lifts and sparkles, follows the finger, and the others make room */
  function dashHoldToMove(tile, dock, done) {
    var timer = null, start = null, drag = null;
    var cancelHold = function() { clearTimeout(timer); timer = null; };
    var tiles = function() { return Array.prototype.filter.call(dock.children, function(t) { return t.classList.contains('dk-tile'); }); };
    var flip = function(fn) {
      var before = new Map(); tiles().forEach(function(t) { if (t !== tile) before.set(t, t.getBoundingClientRect()); });
      fn();
      before.forEach(function(r, t) { var n = t.getBoundingClientRect(), dx = r.left - n.left, dy = r.top - n.top; if (!dx && !dy) return; t.style.transition = 'none'; t.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; void t.offsetWidth; /* commit the start position, so it slides instead of jumping */ t.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; t.style.transform = ''; });
    };
    var place = function(x, y) {
      var r = tile.getBoundingClientRect(), cur = new DOMMatrix(getComputedStyle(tile).transform);
      var baseL = r.left - cur.m41, baseT = r.top - cur.m42;
      tile.style.transform = 'translate(' + (x - drag.ox - baseL) + 'px,' + (y - drag.oy - baseT) + 'px) scale(1.1)';
    };
    var move = function(e) {
      if (!drag) { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9) { cancelHold(); start = null; } return; }
      e.preventDefault();
      /* near the top or bottom edge the sheet scrolls along */
      var sc = drag.sc || (drag.sc = (function(n) { while (n && n !== document.body) { var o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return document.scrollingElement; })(dock.parentElement));
      var sr = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
      if (e.clientY < sr.top + 56) sc.scrollTop -= 10; else if (e.clientY > sr.bottom - 56) sc.scrollTop += 10;
      place(e.clientX, e.clientY);
      tile.style.pointerEvents = 'none';
      var over = document.elementFromPoint(e.clientX, e.clientY); tile.style.pointerEvents = '';
      var t = over && over.closest && over.closest('.dk-tile');
      if (t && t !== tile && t.parentNode === dock) {
        /* no ping-pong: after a swap, wait until the others have slid away and
           the finger has left the tile it just swapped with */
        if (t === drag.last || Date.now() < (drag.lockUntil || 0)) return;
        var all = tiles(), from = all.indexOf(tile), to = all.indexOf(t);
        flip(function() { dock.insertBefore(tile, from < to ? t.nextSibling : t); });
        drag.last = t; drag.lockUntil = Date.now() + 240;
        place(e.clientX, e.clientY);
      } else if (!t || t === tile) drag.last = null;
    };
    var end = function() {
      cancelHold(); start = null;
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
      if (!drag) return;
      drag = null; dock.__dragged = true; setTimeout(function() { dock.__dragged = false; }, 400);
      tile.classList.remove('dk-lift'); dock.classList.remove('dk-sorting'); tile.style.transform = ''; tile.style.zIndex = '';
      done(tiles().map(function(t) { return t.dataset.id; }));
    };
    /* registered up front: the browser decides at touchstart whether a touch may scroll */
    var stopScroll = function(e) { if (drag) e.preventDefault(); };
    tile.addEventListener('touchmove', stopScroll, { passive: false });
    tile.addEventListener('contextmenu', function(e) { e.preventDefault(); });
    tile.addEventListener('pointerdown', function(e) {
      if (e.button > 0 || (e.target.closest && e.target.closest('.dk-x'))) return;
      start = { x: e.clientX, y: e.clientY };
      document.addEventListener('pointermove', move, { passive: false }); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
      timer = setTimeout(function() {
        timer = null; if (!start) return;
        var r = tile.getBoundingClientRect();
        drag = { ox: start.x - r.left, oy: start.y - r.top };
        dock.classList.remove('dk-anim'); tile.classList.add('dk-lift'); dock.classList.add('dk-sorting');
        tile.style.transform = 'scale(1.1)';
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) {}
      }, 380);
    });
  }
  function dashPanel(box) {
    var render = function() {
      /* 1.91: remember where every tile was, so after a change the others slide to their new place */
      var before = {}; Array.prototype.forEach.call(box.querySelectorAll('.dk-grid .dk-tile'), function(t) { before[t.dataset.id] = t.getBoundingClientRect(); });
      box.innerHTML = '';
      var c = dashCfg();
      if (dashSel && !dashItem(c, dashSel)) dashSel = '';
      setTimeout(function() {
        if (document.body.classList.contains('reduce-motion')) return;
        Array.prototype.forEach.call(box.querySelectorAll('.dk-grid .dk-tile'), function(t) {
          var a = before[t.dataset.id]; if (!a || !t.animate) return; var b = t.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
          if (Math.abs(dx) + Math.abs(dy) > 2) t.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
        });
      }, 0);
      var commit = function() { dashSave(c); render(); };
      /* 1. what is on the dashboard */
      box.appendChild(ttEl('h3', 'sheet-h3', 'On your dashboard'));
      var dock = ttEl('div', 'dk-grid' + (box.__dkSeen ? '' : ' dk-anim')); box.appendChild(dock); box.__dkSeen = true;
      c.items.forEach(function(it, i) {
        var ty = DASH_TYPES[it.t], wide = (it.size || ty.size) === 'w';
        var b = ttEl('button', 'dk-tile' + (wide ? ' wide' : '') + (dashSel === it.id ? ' on' : '')); b.type = 'button';
        b.setAttribute('aria-pressed', dashSel === it.id ? 'true' : 'false');
        b.innerHTML = '<span class="dk-ic">' + dashIco(ty.ic, 18) + '</span>';
        b.appendChild(ttEl('small', null, (it.cfg && it.cfg.label) || ty.n));
        b.style.setProperty('--i', i);
        b.addEventListener('click', function(e) { if (dock.__dragged) { dock.__dragged = false; e.preventDefault(); return; } dashSel = dashSel === it.id ? '' : it.id; render(); });
        b.dataset.id = it.id;
        b.appendChild(ttEl('span', 'dk-glit'));
        dashHoldToMove(b, dock, function(order) {
          var byId = {}; c.items.forEach(function(x) { byId[x.id] = x; });
          var next = order.map(function(id) { return byId[id]; }).filter(Boolean);
          if (next.length === c.items.length && next.some(function(x, k) { return x !== c.items[k]; })) { c.items = next; dashSave(c); }
          render();
        });
        /* the "–" is for taps; with a keyboard, select the element and use Remove in the bar below (no control nested in a control) */
        var x = ttEl('span', 'dk-x'); x.innerHTML = dashIco('minus', 14); x.setAttribute('aria-hidden', 'true'); x.title = 'Remove';
        var rm = function(e) { e.stopPropagation(); c.items.splice(i, 1); if (dashSel === it.id) dashSel = ''; commit(); };
        x.addEventListener('click', rm); x.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') rm(e); });
        b.appendChild(x);
        dock.appendChild(b);
      });
      if (!c.items.length) dock.appendChild(ttEl('p', 'ui-empty', 'Empty. Add elements below.'));
      else if (c.items.length > 1) { var hh = ttEl('p', 'dk-hint-hold'); hh.innerHTML = dashIco('move', 14) + '<span>Hold an element to move it</span>'; box.appendChild(hh); }
      /* the selected element: move, size, settings */
      var sel = dashItem(c, dashSel);
      if (sel) {
        var idx = c.items.indexOf(sel), ty = DASH_TYPES[sel.t], wide = (sel.size || ty.size) === 'w';
        var bar = ttEl('div', 'dk-bar');
        var act = function(ic, label, fn, dis) { var bt = ttEl('button', 'dk-act'); bt.type = 'button'; bt.innerHTML = dashIco(ic, 20) + '<small>' + label + '</small>'; bt.disabled = !!dis; bt.addEventListener('click', function() { fn(); commit(); }); bar.appendChild(bt); };
        act('left', 'Earlier', function() { c.items.splice(idx, 1); c.items.splice(idx - 1, 0, sel); }, idx === 0);
        act('right', 'Later', function() { c.items.splice(idx, 1); c.items.splice(idx + 1, 0, sel); }, idx === c.items.length - 1);
        act(wide ? 'half' : 'wide', wide ? 'Half width' : 'Full width', function() { sel.size = wide ? 's' : 'w'; }, sel.t === 'week');
        act('trash', 'Remove', function() { c.items.splice(idx, 1); dashSel = ''; });
        box.appendChild(bar);
        if (sel.t === 'countdown' || sel.t === 'memo') {
          var cfg = sel.cfg || (sel.cfg = {}), f = ttEl('div', 'dk-fields');
          var field = function(label, type, val, set) { var l = ttEl('label', 'dk-field'); l.appendChild(ttEl('span', null, label)); var inp = document.createElement('input'); inp.type = type; inp.className = 'sheet-input'; inp.value = val || ''; if (type === 'text') { inp.maxLength = 30; inp.autocapitalize = 'sentences'; } inp.addEventListener('change', function() { set(inp.value); dashSave(c); render(); }); l.appendChild(inp); f.appendChild(l); };
          field('Name', 'text', cfg.label, function(v) { cfg.label = v.trim(); });
          if (sel.t === 'countdown') field('Date', 'date', cfg.date, function(v) { cfg.date = v; });
          box.appendChild(f);
        }
      }
      /* 2. the look: three dropdowns; the dock above previews the choice at once */
      var applyLook = function() { dock.setAttribute('data-dstyle', c.style); dock.setAttribute('data-dtext', c.text); dock.setAttribute('data-ddens', c.density); };
      applyLook();
      box.appendChild(ttEl('h3', 'sheet-h3', 'Look'));
      var lookRow = ttEl('div', 'dk-looks'); box.appendChild(lookRow);
      var dropdown = function(label, opts, val, set) {
        var l = ttEl('label', 'dk-sel'); l.appendChild(ttEl('span', null, label));
        var sl = document.createElement('select'); sl.className = 'sheet-input';
        opts.forEach(function(o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = NS_I18N.t(o[1]); if (o[0] === val) op.selected = true; sl.appendChild(op); });
        sl.addEventListener('change', function() { set(sl.value); dashSave(c, true); applyLook(); if (openSection === 'today') renderToday(); });
        l.appendChild(sl); lookRow.appendChild(l);
      };
      dropdown('Style', [['cards', 'Cards'], ['glass', 'Glass'], ['minimal', 'Minimal'], ['bold', 'Bold']], c.style, function(v) { c.style = v; });
      dropdown('Text size', [['m', 'Normal'], ['l', 'Large']], c.text, function(v) { c.text = v; });
      dropdown('Spacing', [['cozy', 'Comfortable'], ['compact', 'Compact']], c.density, function(v) { c.density = v; });
      var shows = ttEl('div', 'dk-shows'); box.appendChild(shows);
      [['greet', 'Greeting', 'sMinimal'], ['date', 'Date', 'cal'], ['icons', 'Icons', 'sCards']].forEach(function(x) {
        var b2 = ttEl('button', 'dk-chip' + (c[x[0]] ? ' on' : '')); b2.type = 'button'; b2.setAttribute('aria-pressed', c[x[0]] ? 'true' : 'false');
        b2.innerHTML = dashIco(c[x[0]] ? 'check' : x[2], 16) + '<span>' + NS_I18N.t(x[1]) + '</span>';
        b2.addEventListener('click', function() { c[x[0]] = !c[x[0]]; commit(); });
        shows.appendChild(b2);
      });
      /* 3. what can be added: category chips and a search box */
      box.appendChild(ttEl('h3', 'sheet-h3', 'Add elements'));
      var DASH_CATS = { week: 'today', hero: 'today', next: 'today', timeleft: 'today', clock: 'today', countdown: 'today', test: 'school', lunch: 'school', homework: 'school', grades: 'school', messages: 'school', reminders: 'school', note: 'tools', memo: 'tools', counter: 'tools', calc: 'tools' };
      var filt = box.__dkFilt || (box.__dkFilt = { cat: 'all', q: '' });
      var fbar = ttEl('div', 'dk-filter'); box.appendChild(fbar);
      var chips = ttEl('div', 'dk-chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', NS_I18N.t('Show')); fbar.appendChild(chips);
      var search = document.createElement('input'); search.type = 'search'; search.className = 'sheet-input dk-search'; search.placeholder = NS_I18N.t('Search elements'); search.setAttribute('aria-label', NS_I18N.t('Search elements')); search.value = filt.q; fbar.appendChild(search);
      var cat = ttEl('div', 'dk-cat'); box.appendChild(cat);
      var none = ttEl('p', 'ui-empty', 'Nothing found'); none.hidden = true; box.appendChild(none);
      var applyFilter = function() {
        var q = filt.q.trim().toLowerCase(), shown = 0;
        Array.prototype.forEach.call(cat.children, function(b3) {
          var ok = (filt.cat === 'all' || b3.dataset.cat === filt.cat) && (!q || b3.dataset.name.indexOf(q) >= 0);
          b3.hidden = !ok; if (ok) shown++;
        });
        none.hidden = shown > 0;
        Array.prototype.forEach.call(chips.children, function(ch) { var on = ch.dataset.cat === filt.cat; ch.classList.toggle('on', on); ch.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      };
      [['all', 'All'], ['today', 'Today'], ['school', 'School'], ['tools', 'Tools']].forEach(function(x) {
        var ch = ttEl('button', 'dk-chip'); ch.type = 'button'; ch.dataset.cat = x[0]; ch.textContent = NS_I18N.t(x[1]);
        ch.addEventListener('click', function() { filt.cat = x[0]; applyFilter(); }); chips.appendChild(ch);
      });
      search.addEventListener('input', function() { filt.q = search.value; applyFilter(); });
      Object.keys(DASH_TYPES).forEach(function(t) {
        var ty = DASH_TYPES[t], has = ty.one && c.items.some(function(x) { return x.t === t; });
        var b = ttEl('button', 'dk-add' + (has ? ' added' : '')); b.type = 'button'; b.disabled = !!has;
        b.dataset.cat = DASH_CATS[t] || 'tools'; b.dataset.name = (NS_I18N.t(ty.n) + ' ' + ty.n).toLowerCase();
        b.innerHTML = '<span class="dk-ic">' + dashIco(ty.ic, 20) + '</span>';
        b.appendChild(ttEl('small', null, ty.n));
        var plus = ttEl('span', 'dk-plus'); plus.innerHTML = dashIco(has ? 'check' : 'plus', 13); b.appendChild(plus);
        b.setAttribute('aria-label', has ? ty.n + ', already on the dashboard' : 'Add ' + ty.n);
        b.addEventListener('click', function() {
          var it = { id: dashNewId(t), t: t, size: ty.size };
          if (t === 'countdown') it.cfg = { label: 'Countdown' };
          if (t === 'memo') it.cfg = { label: 'Quick note', text: '' };
          filt.q = ''; c.items.push(it); dashSel = (t === 'countdown') ? it.id : ''; commit();
          if (typeof showToast === 'function') showToast(ty.n + ' added');
        });
        cat.appendChild(b);
      });
      applyFilter();
      var rs = ttEl('button', 'dz-reset'); rs.type = 'button'; rs.innerHTML = dashIco('reset', 18) + '<span>Reset dashboard</span>';
      rs.addEventListener('click', function() { if (!window.confirm('Reset the dashboard? Quick notes and countdowns are removed.')) return; settings.dash = null; saveSettings(); dashSel = ''; if (openSection === 'today') renderToday(); render(); });
      box.appendChild(rs);
    };
    render();
    return box;
  }
  /* Customize opens Appearance on its Dashboard page (optionally with one element selected) */
  function dashOpen(selId) {
    dashSel = typeof selId === 'string' ? selId : '';
    if (typeof openAppearance === 'function') {
      try { localStorage.setItem('notesino_ap_tab_v1', 'Dashboard'); } catch (e) {}
      openAppearance();
      setTimeout(function() { var on = document.querySelector('#apBody .dk-tile.on') || document.querySelector('#apBody .dk-grid'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 250);
    }
  }
  window.NotesinoDash = { panel: dashPanel, open: dashOpen };

  /* 2.0: a subject shows as a small dot next to its name, not as a coloured tile */
  function tdDotBig(color, text) { var b = ttEl('span', 'td-big td-dotbig'); var d = ttEl('span', 'td-dot'); if (color) d.style.background = color; b.appendChild(d); b.appendChild(document.createTextNode(text)); return b; }
  function renderToday() {
    if (!todayWrap) return;
    var ae0 = document.activeElement; if (ae0 && ae0.isContentEditable && todayWrap.contains(ae0)) return; // typing in a quick note
    var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    todayWrap.innerHTML = '';

    /* header */
    var u = typeof loadUser === 'function' ? loadUser() : null;
    var first = settings.profile && settings.profile.name ? settings.profile.name.split(' ')[0] : u && u.profile && u.profile.name ? u.profile.name.split(' ')[0] : '';
    var h = now.getHours();
    var hello = (h < 11 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '');
    var D = dashCfg(), T = {};
    todayWrap.setAttribute('data-dstyle', D.style); todayWrap.setAttribute('data-ddensity', D.density); todayWrap.setAttribute('data-dtext', D.text);
    var head = ttEl('div', 'td-head');
    var ht = ttEl('div', 'td-head-t');
    if (D.greet) ht.appendChild(ttEl('h1', 'td-hello', hello));
    var rot = Object.keys(timetable.cellsB || {}).length ? ' · Week ' + currentRealWeekLetter() : '';
    if (D.date) ht.appendChild(ttEl('div', 'td-date', DAY_FULL_NAMES[JS_DAY_TO_CODE[now.getDay()]] + ' ' + now.getDate() + ' ' + TD_MONTHS[now.getMonth()] + rot));
    head.appendChild(ht);
    var cz = ttEl('button', 'td-custom'); cz.type = 'button'; cz.setAttribute('aria-label', 'Customize dashboard'); cz.title = 'Customize dashboard';
    cz.innerHTML = dashIco('sliders', 22); /* 2.0: icon only; the name is in the tooltip */ cz.addEventListener('click', function() { dashOpen(); });
    head.appendChild(cz);
    todayWrap.appendChild(head);

    var grid = ttEl('div', 'td-grid');
    todayWrap.appendChild(grid);
    setTimeout(function() { dashFillHoles(grid); }, 0);
    if (typeof ap2Ready !== 'undefined' && ap2Ready) apTodayExtras();

    /* week strip */
    var rems = window.NotesinoReminders ? window.NotesinoReminders.getAll() : [];
    var weekEl = ttEl('div', 'td-week-in');
    weekEl.setAttribute('role', 'group');
    weekEl.setAttribute('aria-label', 'This week');
    var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    for (var i = 0; i < 7; i++) {
      (function(d) {
        var has = tdLessonsFor(d).list.length > 0 || rems.some(function(r) { var x = new Date(window.NotesinoReminders.nextOccurrence(r, d.getTime())); return x.toDateString() === d.toDateString(); });
        var isToday = d.toDateString() === now.toDateString();
        var b = ttEl('span', 'td-day' + (isToday ? ' on' : '') + (has ? ' has' : ''));
        b.appendChild(ttEl('b', 'no-i18n', (NS_I18N.lang() === 'sk' ? 'PUSŠPSN' : 'MTWTFSS').charAt(i)));
        b.appendChild(ttEl('span', null, String(d.getDate())));
        b.setAttribute('role', 'button');
        b.setAttribute('tabindex', '0');
        b.setAttribute('aria-label', DAY_FULL_NAMES[JS_DAY_TO_CODE[d.getDay()]] + ' ' + d.getDate() + (has ? ', has lessons or reminders' : ''));
        function go(e) {
          e.stopPropagation();
          var idx = timetable.days.indexOf(JS_DAY_TO_CODE[d.getDay()]);
          if (idx === -1) { openSectionWindow('reminders'); return; }
          openSectionWindow('timetable');
          ttDayIdx = idx; ttViewMode = 'day'; renderTimetable();
        }
        b.addEventListener('click', go);
        b.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
        weekEl.appendChild(b);
      })(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
    }
    var week = ttEl('div', 'td-tile td-week td-wide');
    week.appendChild(weekEl);
    T.week = week;

    /* hero: now / next / done */
    var today = tdLessonsFor(now).list.filter(function(l) { return !l.cancelled; });
    var current = null, upcoming = [];
    today.forEach(function(l) {
      var s = tdMin(l.start), e = tdMin(l.end);
      if (s !== null && e !== null && nowMin >= s && nowMin < e) current = l;
      else if (s !== null && s > nowMin) upcoming.push(l);
    });
    var hero, after = null, evening = false, ns = (!current && !upcoming.length) ? tdNextSchoolDay(now) : null;
    if (!Object.keys(timetable.cells || {}).length && !Object.keys(timetable.cellsB || {}).length) {
      hero = tdTile('td-hero td-wide', 'Timetable', function() { refreshEduSheet(); openSheet(ttEdupageSheet); });
      hero.appendChild(ttEl('span', 'td-hero-name', 'Connect EduPage'));
      hero.appendChild(ttEl('span', 'td-hero-meta', 'Your lessons will show up here.'));
    } else if (current) {
      var left = Math.max(0, Math.ceil(tdMin(current.end) - nowMin));
      hero = tdTile('td-hero td-wide td-live', 'Now · ends in ' + tdLeft(left), function() { tdOpenLesson(current); });
      hero.appendChild(ttEl('span', 'td-hero-name', current.name));
      hero.appendChild(ttEl('span', 'td-hero-meta', [current.room, current.teacher].filter(Boolean).join(' · ') || (current.start + '–' + current.end)));
      var bar = ttEl('span', 'td-bar'); var fill = ttEl('i');
      var s0 = tdMin(current.start), e0 = tdMin(current.end);
      fill.style.width = Math.max(4, Math.min(100, (nowMin - s0) / (e0 - s0) * 100)).toFixed(1) + '%';
      bar.appendChild(fill); hero.appendChild(bar);
      after = upcoming[0] || null;
    } else if (upcoming.length) {
      var nx = upcoming[0], inMin = Math.max(0, Math.ceil(tdMin(nx.start) - nowMin));
      hero = tdTile('td-hero td-wide td-soon', 'Next · in ' + tdLeft(inMin), function() { tdOpenLesson(nx); });
      hero.appendChild(ttEl('span', 'td-hero-name', nx.name));
      hero.appendChild(ttEl('span', 'td-hero-meta', nx.start + '–' + nx.end + (nx.room ? ' · ' + nx.room : '')));
      after = upcoming[1] || null;
    } else if (ns) {
      /* 1.9 evening mode: once today is over the hero is about the next school day (tomorrow, or Monday after a
         Friday): its first lesson and start, how many lessons, a test that day and homework due then */
      var nsl = tdLessonsFor(ns.date).list.filter(function(x) { return !x.cancelled; });
      var nsIso = isoDateLocal(ns.date), nsEnd = new Date(ns.date.getFullYear(), ns.date.getMonth(), ns.date.getDate() + 1).getTime();
      hero = tdTile('td-hero td-wide td-soon td-tomorrow', tdDayWord(ns.date, now) + ' ' + ns.date.getDate() + '.' + (ns.date.getMonth() + 1) + '.', function() { tdOpenLesson(ns.first); });
      hero.style.setProperty('--tc', ns.first.color);
      hero.appendChild(ttEl('span', 'td-hero-name no-i18n', ns.first.name));
      hero.appendChild(ttEl('span', 'td-hero-meta', 'starts at ' + ns.first.start + ' · ' + nsl.length + (nsl.length === 1 ? ' lesson' : ' lessons')));
      var chips = ttEl('span', 'td-hero-chips');
      var remsAll = window.NotesinoReminders ? window.NotesinoReminders.getAll() : [], seenT = {};
      loadTests().forEach(function(t) { if (String(t.date || '').slice(0, 10) === nsIso) { var k = (t.subject || t.title || '').toLowerCase(); if (!seenT[k]) { seenT[k] = 1; var c0 = ttEl('span', 'td-chip td-chip-test'); c0.appendChild(ttEl('span', null, 'Test')); c0.appendChild(ttEl('b', 'no-i18n', ' ' + (t.subject || t.title))); chips.appendChild(c0); } } });
      remsAll.forEach(function(r) { var due = r.due || r.start; if (!due || due < ns.date.getTime() || due >= nsEnd) return; if (r.kind === 'test') { var k = String(r.subject || r.title || '').toLowerCase(); if (seenT[k]) return; seenT[k] = 1; var c1 = ttEl('span', 'td-chip td-chip-test'); c1.appendChild(ttEl('span', null, 'Test')); c1.appendChild(ttEl('b', 'no-i18n', ' ' + (r.subject || r.title).slice(0, 30))); chips.appendChild(c1); } else if (r.kind === 'homework') { var c2 = ttEl('span', 'td-chip td-chip-hw'); c2.appendChild(ttEl('span', null, 'Homework for')); c2.appendChild(ttEl('b', 'no-i18n', ' ' + (r.subject || r.title).slice(0, 30))); chips.appendChild(c2); } });
      if (chips.children.length) hero.appendChild(chips);
      evening = true;
    } else {
      hero = tdTile('td-hero td-wide td-soon', 'No lessons today', null);
      hero.classList.add('td-rest');
      hero.appendChild(ttEl('span', 'td-hero-name', 'Free day'));
    }
    if (typeof xmTodayHero === 'function') xmTodayHero(hero);
    T.hero = hero;

    /* next tile */
    var nextT;
    if (after) {
      nextT = tdTile('td-next', 'Next', function() { tdOpenLesson(after); });
      nextT.style.setProperty('--tc', after.color);
      nextT.appendChild(tdDotBig(after.color, after.short || after.name));
      nextT.appendChild(ttEl('span', 'td-small', after.start + (after.room ? ' · ' + after.room : '')));
    } else if (ns) {
      /* after school: the next tile shows tomorrow's first lesson */
      nextT = tdTile('td-next', 'Next', function() { openSectionWindow('timetable'); });
      nextT.style.setProperty('--tc', ns.first.color);
      nextT.appendChild(tdDotBig(ns.first.color, ns.first.short || ns.first.name));
      nextT.appendChild(ttEl('span', 'td-small', tdDayWord(ns.date, now) + ' ' + ns.first.start + (ns.first.room ? ' · ' + ns.first.room : '')));
    } else {
      nextT = tdTile('td-next', 'Next', function() { openSectionWindow('timetable'); });
      nextT.appendChild(ttEl('span', 'td-big', '—'));
      nextT.appendChild(ttEl('span', 'td-small', current || upcoming.length ? 'Last lesson today' : 'Nothing more today'));
    }
    T.next = nextT;

    /* homework tile */
    var hw = rems.filter(function(r) { return r.kind === 'homework'; }).sort(function(a, b) { return (a.due || a.start) - (b.due || b.start); });
    var hwT = tdTile('td-hw', 'Homework', function() { openSectionWindow('reminders'); });
    /* 2.0: the first two things due (no big count); how many in all sits as a small badge by the name */
    if (hw.length) {
      var hk = hwT.querySelector('.td-k'); if (hk && hw.length > 1) hk.appendChild(ttEl('span', 'td-badge no-i18n', String(hw.length)));
      hw.slice(0, 2).forEach(function(h) {
        var d0 = new Date(h.due || h.start);
        var dd = Math.round((new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
        var hnl = h.subject ? nextLessonFor(h.subject, new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime()) : null;
        var row = ttEl('span', 'td-row');
        var nm = ttEl('span', 'td-row-name no-i18n'); var dot = ttEl('span', 'td-dot'); dot.style.background = (h.subject && subjectColor(h.subject)) || 'var(--accent-solid)';
        nm.appendChild(dot); nm.appendChild(document.createTextNode(String(h.title || '').slice(0, 60))); row.appendChild(nm);
        hwT.appendChild(row);
        /* which lesson it is for (1.81), in one short line under it */
        hwT.appendChild(ttEl('span', 'td-small td-hw-when', hnl ? (hnl.word === 'today' ? 'for today\'s lesson' : hnl.word === 'tomorrow' ? 'for tomorrow\'s lesson' : 'for the ' + hnl.word + ' lesson') : 'due ' + (dd <= 0 ? 'today' : dd === 1 ? 'tomorrow' : TD_DOW[d0.getDay()])));
      });
    } else hwT.appendChild(ttEl('span', 'td-small', 'Nothing due'));
    T.homework = hwT;

    /* reminders tile */
    var nowMs = Date.now();
    var upc = rems.filter(function(r) { return r.kind !== 'homework'; }).map(function(r) { return { r: r, at: window.NotesinoReminders.nextOccurrence(r, nowMs) }; })
      .filter(function(x) { return x.at >= nowMs - 5 * 60000; }).sort(function(a, b) { return a.at - b.at; }).slice(0, 4);
    var remT = tdTile('td-rem td-wide', 'Reminders', function() { openSectionWindow('reminders'); });
    if (!upc.length) remT.appendChild(ttEl('span', 'td-small', 'Nothing coming up'));
    var palette = ['#7c3aed', '#a78bfa', '#f0abfc', '#60a5fa'];
    upc.forEach(function(x, i) {
      var row = ttEl('span', 'td-row');
      var nm = ttEl('span', 'td-row-name');
      var dot = ttEl('span', 'td-dot'); dot.style.background = (x.r.subject && subjectColor(x.r.subject)) || palette[i % palette.length];
      nm.appendChild(dot); nm.appendChild(document.createTextNode(x.r.title));
      row.appendChild(nm);
      row.appendChild(ttEl('span', 'td-row-time', tdWhen(x.at) + (x.r.rrule ? ' ↻' : '')));
      remT.appendChild(row);
    });
    T.reminders = remT;

    /* the notebook page you were on */
    var nbn = nbTodayNote();
    var noteT = tdTile('td-note td-wide', nbn ? nbn.book : 'Notebook', function() { openSectionWindow('board'); });
    if (nbn) {
      noteT.style.setProperty('--tc', nbn.color);
      noteT.appendChild(ttEl('span', 'td-clip', nbn.title + (nbn.text ? ' · ' + nbn.text.slice(0, 80) : '')));
    } else noteT.appendChild(ttEl('span', 'td-small', 'No pages yet'));
    T.note = noteT;

    /* grades + next test */
    var allGrades = loadGrades().grades;
    var grT = tdTile('td-grades', 'Grades', openGradesSheet);
    grT.appendChild(ttEl('span', 'td-big', allGrades.length ? fmtAvg(gradeAverage(allGrades)) : '–'));
    var nextTest = loadTests().filter(function(t) { var d = parseEduDate(t.date); return d && d >= new Date(now.getFullYear(), now.getMonth(), now.getDate()); })[0];
    if (nextTest) {
      var td0 = parseEduDate(nextTest.date);
      var tl = ttEl('span', 'td-small td-test'); tl.style.setProperty('--sc', subjectColor(nextTest.subject) || '#fde2e8');
      tl.textContent = 'Test ' + TD_DOW[td0.getDay()] + ' · ' + (nextTest.subject || nextTest.title);
      grT.appendChild(tl);
    } else if (allGrades[0]) {
      var lg = allGrades[0];
      grT.appendChild(ttEl('span', 'td-small', 'Latest ' + (lg.short || lg.subject) + ' ' + lg.value + (lg.title ? ' · ' + lg.title : '')));
    } else grT.appendChild(ttEl('span', 'td-small', loadEduConn() ? 'No grades yet' : 'Connect EduPage'));
    T.grades = grT;
    /* 1.7: the next test, how many days are left, and one "Study" button */
    var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var nt = loadTests().map(function(t) { return { t: t, d: parseEduDate(t.date) }; }).filter(function(x) { return x.d && x.d >= todayStart; }).sort(function(a, b) { return a.d - b.d; })[0];
    var testT = tdTile('td-ntest td-wide', 'Next test', nt ? null : openGradesSheet);
    if (nt) {
      var days = Math.round((new Date(nt.d.getFullYear(), nt.d.getMonth(), nt.d.getDate()) - todayStart) / 864e5);
      var frac = Math.max(0.06, Math.min(1, 1 - days / 14)), circ = 2 * Math.PI * 22;
      var ring = ttEl('span', 'td-ring'); ring.innerHTML = '<svg viewBox="0 0 52 52" width="44" height="44"><circle cx="26" cy="26" r="22" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="5"/><circle class="td-ring-p" cx="26" cy="26" r="22" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + (circ * frac).toFixed(1) + ' ' + circ.toFixed(1) + '" transform="rotate(-90 26 26)" style="--len:' + (circ * frac).toFixed(1) + '"/></svg>';
      ring.appendChild(ttEl('b', null, String(days)));
      var tb = ttEl('span', 'td-test-t');
      tb.appendChild(ttEl('span', 'td-big no-i18n', nt.t.subject || nt.t.kind || 'Test'));
      tb.appendChild(ttEl('span', 'td-small', (days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days') + (nt.t.title ? ' · ' : '')));
      if (nt.t.title) tb.lastChild.appendChild(ttEl('span', 'no-i18n', nt.t.title.slice(0, 60)));
      var plan = testPlan(nt.t);
      var planTxt = plan ? NS_I18N.t('Start revising ' + (plan.today ? 'today' : TD_DOW[plan.start.getDay()] + ' ' + plan.start.getDate() + '.' + (plan.start.getMonth() + 1) + '.')) : '';
      var row = ttEl('span', 'td-test-row'); row.appendChild(ring); row.appendChild(tb);
      /* inside the tile button: a label that reacts to taps; keyboard users open the tile itself (no control nested in a control) */
      var go = ttEl('span', 'td-test-go', 'Study'); if (planTxt) { go.title = planTxt; go.setAttribute('aria-label', NS_I18N.t('Study') + '. ' + planTxt); }
      go.addEventListener('keydown', function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go.click(); } });
      go.addEventListener('click', function(e) { e.stopPropagation(); if (window.NotesinoMaterials) window.NotesinoMaterials(nt.t.subject || 'Other'); });
      row.appendChild(go); testT.appendChild(row);
      testT.style.setProperty('--sc', subjectColor(nt.t.subject) || 'var(--accent-solid)');
    } else testT.appendChild(ttEl('span', 'td-small', loadEduConn() ? 'No tests coming up' : 'Connect EduPage'));
    T.test = testT;
    T.lunch = lunchTile();

    /* latest school message */
    var msg = null;
    try { msg = JSON.parse(localStorage.getItem(LAST_MSG_KEY) || 'null'); } catch (e) {}
    var msgT = tdTile('td-msg', 'Messages', msg ? function() { tdShowMessage(msg); } : function() { openSectionWindow('reminders'); });
    if (msg) {
      msgT.appendChild(ttEl('span', 'td-clip', msg.text.slice(0, 90)));
      if (msg.from) msgT.appendChild(ttEl('span', 'td-small', msg.from));
    } else msgT.appendChild(ttEl('span', 'td-small', loadEduConn() ? 'No school messages yet' : 'Connect EduPage'));
    T.messages = msgT;

    /* time left: in the lesson, in the break, in the school day */
    var tl = tdTile('td-timeleft', 'Time left', function() { openSectionWindow('timetable'); });
    var lastToday = today.length ? today[today.length - 1] : null, endMin = lastToday ? tdMin(lastToday.end) : null;
    if (current) {
      tl.appendChild(ttEl('span', 'td-big', tdLeft(Math.max(0, Math.ceil(tdMin(current.end) - nowMin)))));
      tl.appendChild(ttEl('span', 'td-small', 'until the bell'));
    } else if (upcoming.length) {
      tl.appendChild(ttEl('span', 'td-big', tdLeft(Math.max(0, Math.ceil(tdMin(upcoming[0].start) - nowMin)))));
      tl.appendChild(ttEl('span', 'td-small', today.some(function(l) { return tdMin(l.end) <= nowMin; }) ? 'until the next lesson' : 'until school starts'));
    } else if (ns) {
      /* after school: how long until the first lesson of the next school day */
      var toFirst = Math.max(0, Math.ceil((ns.date - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 60000 + tdMin(ns.first.start) - nowMin));
      tl.appendChild(ttEl('span', 'td-big', tdLeft(toFirst)));
      tl.appendChild(ttEl('span', 'td-small', 'until the first lesson'));
    } else { tl.appendChild(ttEl('span', 'td-big', '0 min')); tl.appendChild(ttEl('span', 'td-small', today.length ? 'School is over' : 'No school today')); }
    T.timeleft = tl;
    var ck = tdTile('td-clock', 'Clock', null);
    ck.appendChild(ttEl('span', 'td-big td-clock-t', icsPad(now.getHours()) + ':' + icsPad(now.getMinutes())));
    ck.appendChild(ttEl('span', 'td-small', TD_DOW[now.getDay()] + ' ' + now.getDate() + ' ' + TD_MONTHS[now.getMonth()]));
    T.clock = ck;

    /* lay the elements out the way the user arranged them (they glide in only when you arrive, not on the 30 s refresh) */
    var nowT = Date.now(); if (nowT - (todayWrap.__renderAt || 0) > 45000) grid.classList.add('td-anim'); todayWrap.__renderAt = nowT;
    D.items.forEach(function(it, i) {
      var ty = DASH_TYPES[it.t]; if (!ty) return;
      var t = ty.one ? T[it.t] : dashBuildCustom(it, D);
      if (!t || t.parentNode) return;
      var wide = (it.size || ty.size) === 'w';
      t.classList.toggle('td-wide', wide); t.classList.toggle('td-narrow', !wide);
      t.setAttribute('data-w', it.t); t.setAttribute('data-id', it.id); t.style.setProperty('--i', i);
      var k = t.querySelector('.td-k');
      if (k && D.icons && !k.querySelector('svg')) k.insertAdjacentHTML('afterbegin', dashIco(ty.ic, 16));
      grid.appendChild(t);
    });
    if (!grid.querySelector('.td-tile')) { var none = ttEl('button', 'td-tile td-wide td-empty'); none.type = 'button'; none.innerHTML = dashIco('plus', 26) + '<span>Add elements</span>'; none.addEventListener('click', function() { dashOpen(); }); grid.appendChild(none); }
  }

  setInterval(function() { if (openSection === 'today' && !document.hidden) renderToday(); }, 30000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden && openSection === 'today') renderToday(); });
  window.NotesinoSubjectColor = subjectColor;
  window.NotesinoOnRemindersRender = function() { if (openSection === 'today') renderToday(); if (window.NotesinoNativeWidgetSoon) window.NotesinoNativeWidgetSoon(); };

  /* ---------- Sheets (lesson details / edit / period edit) ---------- */
  /* sheets opened from another sheet remember where they came from: the arrow goes back one level, the X closes all */
  var sheetStack = [];
  function closeSheets() {
    sheetStack = [];
    Array.prototype.forEach.call(document.querySelectorAll('.sheet.open'), function(sh) { sh.classList.remove('open'); });
    sheetBackdrop.classList.remove('open');
    document.body.classList.remove('sheet-on');
    document.body.classList.remove('lunch-open');
    try { document.dispatchEvent(new Event('sheetclose')); } catch (e) {}
  }
  function sheetBackBtn(el) {
    var row = el.querySelector(':scope > .sheet-title-row'); if (!row) return;
    var b = row.querySelector(':scope > .sheet-back');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'sheet-back'; b.setAttribute('aria-label', 'Back'); b.title = 'Back';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
      b.addEventListener('click', sheetBack);
      row.insertBefore(b, row.firstChild);
    }
    b.hidden = !sheetStack.length;
  }
  function openSheet(el, back) {
    var prev = document.querySelector('.sheet.open'), stack = sheetStack.slice();
    if (back !== true && prev && prev !== el) { stack = stack.filter(function(s) { return s !== el; }); stack.push(prev); }
    if (back !== true && !prev) stack = [];
    closeSheets();
    sheetStack = stack;
    if (window.NotesinoHideFmt) window.NotesinoHideFmt();
    el.classList.add('open');
    sheetBackdrop.classList.add('open');
    document.body.classList.add('sheet-on');
    sheetBackBtn(el);
    requestAnimationFrame(function() { nsSegAll(el); });
    try { document.dispatchEvent(new Event('sheetopen')); } catch (e) {}
  }
  function sheetBack() {
    var prev = sheetStack.pop();
    if (!prev) { closeSheets(); return; }
    openSheet(prev, true);
    try { prev.dispatchEvent(new CustomEvent('sheetback')); } catch (e) {}
  }
  window.NotesinoSheetBack = sheetBack;
  window.NotesinoCloseSheets = closeSheets;
  sheetBackdrop.addEventListener('click', closeSheets);
  Array.prototype.forEach.call(document.querySelectorAll('[data-sheet-close]'), function(b) { b.addEventListener('click', closeSheets); });
  document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && sheetBackdrop.classList.contains('open')) { if (sheetStack.length) sheetBack(); else closeSheets(); } });

  function ttSheetRow(label, value) {
    if (!value) return null;
    var r = ttEl('div', 'sheet-kv');
    r.appendChild(ttEl('span', 'sheet-k', label));
    r.appendChild(ttEl('span', 'sheet-v', value));
    return r;
  }

  function ttOpenLesson(dIdx, pIdx) {
    var entry = ttCellsForWeek(ttViewWeek)[ttKey(dIdx, pIdx)];
    if (ttHasContent(entry)) ttShowLessonDetail(dIdx, pIdx);
    else if (ttEditMode) ttShowLessonEdit(dIdx, pIdx);
  }

  function ttShowLessonDetail(dIdx, pIdx) {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var entry = cellsMap[ttKey(dIdx, pIdx)] || {};
    var span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head');
    head.style.setProperty('--lc', ttColorFor(entry));
    head.appendChild(ttEl('h2', 'sheet-h', ttPlainText(entry.subject) || 'Free period'));
    head.appendChild(ttEl('div', 'sheet-sub', dayName + ' · period ' + ttPeriodNum(pIdx) + (span > 1 ? '–' + ttPeriodNum(Math.min(pIdx + span - 1, timetable.periods.length - 1)) : '') + ' · ' + ttTimeRange(pIdx, span)));
    ttSheetBody.appendChild(head);
    [ttSheetRow('Room', entry.room), ttSheetRow('Teacher', entry.teacher), ttSheetRow('Group', entry.group), ttSheetRow('Status', entry.cancelled ? 'Cancelled' : '')].forEach(function(r) { if (r) ttSheetBody.appendChild(r); });
    var subjectName = ttPlainText(entry.subject);
    var lessonTest = ttTestFor(dIdx, entry, ttViewWeek);
    if (lessonTest) {
      var tr0 = ttEl('div', 'sheet-kv'), tv0 = ttEl('span', 'sheet-v'), dl0 = Math.round((new Date(lessonTest.d.getFullYear(), lessonTest.d.getMonth(), lessonTest.d.getDate()) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5);
      tr0.appendChild(ttEl('span', 'sheet-k', 'Test'));
      tv0.appendChild(ttEl('span', 'no-i18n', TD_DOW[lessonTest.d.getDay()] + ' ' + lessonTest.d.getDate() + '.' + (lessonTest.d.getMonth() + 1) + '. · '));
      tv0.appendChild(ttEl('span', null, dl0 <= 0 ? 'today' : dl0 === 1 ? 'tomorrow' : 'in ' + dl0 + ' days'));
      tr0.appendChild(tv0); ttSheetBody.appendChild(tr0);
    }
    if (subjectName) {
      var noteRow = ttEl('label', 'sheet-note');
      noteRow.appendChild(ttEl('span', 'sheet-k', 'Note'));
      var noteIn = ttInput('text', ttNoteFor(subjectName), 'sheet-note-input');
      noteIn.maxLength = 140;
      noteIn.placeholder = 'Add a one-line note for ' + subjectName;
      noteIn.setAttribute('aria-label', 'One-line note for ' + subjectName);
      var committed = noteIn.value;
      function commitNote() { if (noteIn.value !== committed) { committed = noteIn.value; ttSaveNote(subjectName, noteIn.value); } }
      noteIn.addEventListener('blur', commitNote);
      noteIn.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); commitNote(); noteIn.blur(); } });
      noteRow.appendChild(noteIn);
      ttSheetBody.appendChild(noteRow);
    }
    var actions = ttEl('div', 'sheet-actions');
    if (subjectName) {
      var board = ttEl('button', 'btn btn-secondary', 'Open notebook');
      board.type = 'button';
      board.addEventListener('click', function() { openSubjectBoard(subjectName, ttColorFor(entry)); });
      actions.appendChild(board);
    }
    var edit = ttEl('button', 'btn btn-secondary', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', function() { ttShowLessonEdit(dIdx, pIdx); });
    var close = ttEl('button', 'btn', 'Close');
    close.type = 'button';
    close.addEventListener('click', closeSheets);
    actions.appendChild(edit);
    actions.appendChild(close);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttField(label, input) {
    var wrap = ttEl('label', 'sheet-field');
    wrap.appendChild(ttEl('span', 'sheet-label', label));
    wrap.appendChild(input);
    return wrap;
  }
  function ttInput(type, value, cls) {
    var i = document.createElement('input');
    i.type = type;
    i.value = value || '';
    i.className = 'sheet-input' + (cls ? ' ' + cls : '');
    return i;
  }

  function ttShowLessonEdit(dIdx, pIdx) {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var key = ttKey(dIdx, pIdx);
    var entry = cellsMap[key] || {};
    var chosenColor = entry.color || null;
    ttSheetBody.innerHTML = '';
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    ttSheetBody.appendChild(ttEl('h2', 'sheet-h', ttHasContent(entry) ? 'Edit lesson' : 'Add lesson'));
    ttSheetBody.appendChild(ttEl('div', 'sheet-sub', dayName + ' · period ' + ttPeriodNum(pIdx)));
    var subject = ttInput('text', ttPlainText(entry.subject));
    var room = ttInput('text', entry.room);
    var teacher = ttInput('text', entry.teacher);
    var group = ttInput('text', entry.group);
    var spanIn = ttInput('number', String(entry.span || 1));
    spanIn.min = '1';
    spanIn.max = String(timetable.periods.length - pIdx);
    ttSheetBody.appendChild(ttField('Subject', subject));
    ttSheetBody.appendChild(ttField('Room', room));
    ttSheetBody.appendChild(ttField('Teacher', teacher));
    ttSheetBody.appendChild(ttField('Group', group));
    ttSheetBody.appendChild(ttField('Periods long', spanIn));
    var freeRow = ttEl('label', 'sheet-check');
    var free = document.createElement('input');
    free.type = 'checkbox';
    free.checked = !!entry.free;
    freeRow.appendChild(free);
    freeRow.appendChild(ttEl('span', null, 'Free period'));
    ttSheetBody.appendChild(freeRow);

    var sw = ttEl('div', 'sheet-swatches');
    function paintSwatches() {
      Array.prototype.forEach.call(sw.children, function(b) { b.classList.toggle('on', (b.getAttribute('data-c') || '') === (chosenColor || '')); });
    }
    TIMETABLE_COLORS.concat(['']).forEach(function(c) {
      var b = ttEl('button', 'sheet-swatch' + (c ? '' : ' none'));
      b.type = 'button';
      b.setAttribute('data-c', c);
      b.setAttribute('aria-label', c ? 'Color ' + c : 'Automatic color');
      if (c) b.style.background = c;
      b.addEventListener('click', function() { chosenColor = c || null; paintSwatches(); });
      sw.appendChild(b);
    });
    paintSwatches();
    ttSheetBody.appendChild(ttEl('span', 'sheet-label', 'Color'));
    ttSheetBody.appendChild(sw);

    var actions = ttEl('div', 'sheet-actions');
    var save = ttEl('button', 'btn', 'Save');
    save.type = 'button';
    save.addEventListener('click', function() {
      var name = subject.value.trim();
      if (!name && !free.checked) { delete cellsMap[key]; }
      else {
        var next = {
          subject: escapeHtmlForSearch(name),
          room: room.value.trim(),
          teacher: teacher.value.trim(),
          group: group.value.trim(),
          free: free.checked,
          cancelled: !!entry.cancelled
        };
        var sp = Math.max(1, Math.min(parseInt(spanIn.value, 10) || 1, timetable.periods.length - pIdx));
        if (sp > 1) next.span = sp;
        if (entry.short && ttPlainText(entry.subject) === name) next.short = entry.short;
        if (chosenColor) next.color = chosenColor;
        cellsMap[key] = next;
      }
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var clear = ttEl('button', 'btn btn-secondary', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', function() {
      delete cellsMap[key];
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var cancel = ttEl('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', closeSheets);
    actions.appendChild(save);
    if (ttHasContent(entry)) actions.appendChild(clear);
    actions.appendChild(cancel);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttShowPeriodEdit(pIdx) {
    var period = timetable.periods[pIdx];
    ttSheetBody.innerHTML = '';
    ttSheetBody.appendChild(ttEl('h2', 'sheet-h', 'Edit period'));
    var num = ttInput('text', ttPeriodNum(pIdx));
    var start = ttInput('time', period.start);
    var end = ttInput('time', period.end);
    ttSheetBody.appendChild(ttField('Number / name', num));
    ttSheetBody.appendChild(ttField('Starts', start));
    ttSheetBody.appendChild(ttField('Ends', end));
    var actions = ttEl('div', 'sheet-actions');
    var save = ttEl('button', 'btn', 'Save');
    save.type = 'button';
    save.addEventListener('click', function() {
      period.num = num.value.trim();
      period.start = start.value;
      period.end = end.value;
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var cancel = ttEl('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', closeSheets);
    actions.appendChild(save);
    actions.appendChild(cancel);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttSetView(mode) {
    ttViewMode = mode;
    settings.defaultView = mode;
    saveSettings();
    renderTimetable();
    if (typeof refreshSettingsUi === 'function') refreshSettingsUi();
  }
  ttViewWeekBtn.addEventListener('click', function() { ttSetView('week'); });
  ttViewDayBtn.addEventListener('click', function() { ttSetView('day'); });

  /* Options menu */
  var ttMenuBtn = document.getElementById('ttMenuBtn');
  var ttMenu = document.getElementById('ttMenu');
  var ttEditToggle = document.getElementById('ttEditToggle');
  ttMenuBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    var open = !ttMenu.classList.contains('open');
    ttMenu.classList.toggle('open', open);
    ttMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  ttMenu.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  document.addEventListener('pointerdown', function(e) {
    if (!e.target.closest('#ttMenuWrap')) ttMenu.classList.remove('open');
  });
  ttMenu.addEventListener('click', function(e) {
    if (e.target.closest('.add-menu-item')) ttMenu.classList.remove('open');
  });
  ttEditToggle.addEventListener('click', function() {
    ttEditMode = !ttEditMode;
    ttEditToggle.textContent = ttEditMode ? 'Done editing' : 'Edit timetable';
    ttMenu.classList.remove('open');
    renderTimetable();
  });

  ttAddPeriodBtn.addEventListener('click', function() {
    if (timetable.periods.length >= 14) return;
    timetable.periods.push({ start: '', end: '' });
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttRemovePeriodBtn.addEventListener('click', function() {
    if (timetable.periods.length <= 1) return;
    var removedIdx = timetable.periods.length - 1;
    timetable.periods.pop();
    timetable.days.forEach(function(d, dIdx) {
      delete timetable.cells[ttKey(dIdx, removedIdx)];
      delete timetable.cellsB[ttKey(dIdx, removedIdx)];
    });
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttAddDayBtn.addEventListener('click', function() {
    var next = DAY_ORDER.filter(function(d) { return timetable.days.indexOf(d) === -1; })[0];
    if (!next) return;
    timetable.days.push(next);
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttRemoveDayBtn.addEventListener('click', function() {
    if (timetable.days.length <= 1) return;
    var removedIdx = timetable.days.length - 1;
    timetable.periods.forEach(function(p, pIdx) {
      delete timetable.cells[ttKey(removedIdx, pIdx)];
      delete timetable.cellsB[ttKey(removedIdx, pIdx)];
    });
    timetable.days.pop();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  /* ---------- Week A/B toggle UI ---------- */
  var ttWeekToggleEl = document.getElementById('ttWeekToggle');
  var ttWeekBtnA = document.getElementById('ttWeekBtnA');
  var ttWeekBtnB = document.getElementById('ttWeekBtnB');
  var ttWeekTagA = document.getElementById('ttWeekTagA');
  var ttWeekTagB = document.getElementById('ttWeekTagB');
  var ttRotationToggle = document.getElementById('ttRotationToggle');
  var ttAnchorRow = document.getElementById('ttAnchorRow');
  var ttAnchorDateInput = document.getElementById('ttAnchorDateInput');

  function refreshWeekToggleUI() {
    var enabled = timetable.rotation.enabled;
    ttWeekToggleEl.style.display = enabled ? 'inline-flex' : 'none';
    if (!enabled) return;
    var real = currentRealWeekLetter();
    ttWeekBtnA.classList.toggle('active', ttViewWeek === 'A');
    ttWeekBtnB.classList.toggle('active', ttViewWeek === 'B');
    var T = function(x) { return window.NS_I18N ? NS_I18N.t(x) : x; };
    ['A', 'B'].forEach(function(w) {
      var b = w === 'A' ? ttWeekBtnA : ttWeekBtnB, tag = w === 'A' ? ttWeekTagA : ttWeekTagB;
      /* write only what changed: live updates call this often, and every attribute write wakes the translator */
      if (tag.textContent) tag.textContent = '';
      b.classList.toggle('now', real === w);
      var l = T('Week ' + w) + ' · ' + T(real === w ? 'this week' : 'next week'), pr = ttViewWeek === w ? 'true' : 'false';
      if (b.getAttribute('aria-label') !== l) { b.setAttribute('aria-label', l); b.title = l; }
      if (b.getAttribute('aria-pressed') !== pr) b.setAttribute('aria-pressed', pr);
    });
  }

  function setViewWeek(week) {
    var turn = week !== ttViewWeek ? (week === 'B' ? 'ns-turn-l' : 'ns-turn-r') : '';
    ttViewWeek = week;
    refreshWeekToggleUI();
    renderTimetable();
    /* 1.91: switching weeks turns the page: the grid slides in from the side the new week lies on */
    var tw = document.getElementById('ttWrap');
    if (turn && tw) { tw.classList.remove('ns-turn-l', 'ns-turn-r'); void tw.offsetWidth; tw.classList.add(turn); clearTimeout(tw.__turnT); tw.__turnT = setTimeout(function() { tw.classList.remove(turn); }, 600); }
  }

  ttWeekBtnA.addEventListener('click', function() { setViewWeek('A'); });
  ttWeekBtnB.addEventListener('click', function() { setViewWeek('B'); });

  ttRotationToggle.addEventListener('change', function() {
    timetable.rotation.enabled = ttRotationToggle.checked;
    ttAnchorRow.style.display = ttRotationToggle.checked ? 'flex' : 'none';
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttAnchorDateInput.addEventListener('change', function() {
    timetable.rotation.anchorDate = ttAnchorDateInput.value;
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  setInterval(function() {
    updateNextLessonBanner();
    highlightCurrentPeriodCells();
  }, 30000);

  /* ---------- Calendar export (.ics) + term exceptions ----------
     No OAuth/API credentials means no real push integration with Google
     or Apple Calendar — instead the timetable is exported as a standard
     .ics file (one recurring weekly VEVENT per non-free class, each with
     its own 10-minute-before VALARM), which any calendar app can import
     and will then generate its own real native notifications for, no
     ongoing connection required. "Term exceptions" are calendar dates
     with no classes (a holiday, an inset day) — encoded as RRULE EXDATE
     entries on any event whose weekday the exception date falls on. */
  function defaultTermSettings() { return { startDate: '', endDate: '', exceptions: [] }; }

  var termSettings = defaultTermSettings();

  function normalizeTermSettings(t) {
    var base = defaultTermSettings();
    if (!t) return base;
    return {
      startDate: typeof t.startDate === 'string' ? t.startDate : base.startDate,
      endDate: typeof t.endDate === 'string' ? t.endDate : base.endDate,
      exceptions: Array.isArray(t.exceptions) ? t.exceptions.filter(function(e) { return e && e.date; }) : base.exceptions
    };
  }

  var termStartInput = document.getElementById('termStartInput');
  var termEndInput = document.getElementById('termEndInput');
  var termExceptionsList = document.getElementById('termExceptionsList');
  var termExceptionDateInput = document.getElementById('termExceptionDateInput');
  var termExceptionLabelInput = document.getElementById('termExceptionLabelInput');
  var ttCalendarBtn = document.getElementById('ttCalendarBtn');
  var ttCalendarPanel = document.getElementById('ttCalendarPanel');

  function formatExceptionDate(dateStr) {
    var parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function renderTermExceptions() {
    termExceptionsList.innerHTML = '';
    termSettings.exceptions
      .slice()
      .sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
      .forEach(function(exc) {
        var row = document.createElement('div');
        row.className = 'tt-calendar-exception-row';
        var dateEl = document.createElement('span');
        dateEl.className = 'tt-exc-date';
        dateEl.textContent = formatExceptionDate(exc.date);
        var labelEl = document.createElement('span');
        labelEl.className = 'tt-exc-label';
        labelEl.textContent = exc.label || '';
        var removeBtn = document.createElement('button');
        removeBtn.className = 'tt-exc-remove';
        removeBtn.innerHTML = '&times;';
        removeBtn.setAttribute('aria-label', 'Remove exception');
        removeBtn.addEventListener('click', function() {
          termSettings.exceptions = termSettings.exceptions.filter(function(e) { return e !== exc; });
          renderTermExceptions();
          saveWorkspace();
        });
        row.appendChild(dateEl);
        row.appendChild(labelEl);
        row.appendChild(removeBtn);
        termExceptionsList.appendChild(row);
      });
  }

  var ttCalendarSheet = document.getElementById('ttCalendarSheet');
  ttCalendarBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    termStartInput.value = termSettings.startDate || '';
    termEndInput.value = termSettings.endDate || '';
    ttRotationToggle.checked = timetable.rotation.enabled;
    ttAnchorRow.style.display = timetable.rotation.enabled ? 'flex' : 'none';
    ttAnchorDateInput.value = timetable.rotation.anchorDate || '';
    renderTermExceptions();
    openSheet(ttCalendarSheet);
  });

  termStartInput.addEventListener('change', function() {
    termSettings.startDate = termStartInput.value;
    saveWorkspace();
  });
  termEndInput.addEventListener('change', function() {
    termSettings.endDate = termEndInput.value;
    saveWorkspace();
  });

  document.getElementById('termExceptionAddBtn').addEventListener('click', function() {
    var date = termExceptionDateInput.value;
    if (!date) return;
    var label = termExceptionLabelInput.value.trim();
    termSettings.exceptions.push({ date: date, label: label });
    termExceptionDateInput.value = '';
    termExceptionLabelInput.value = '';
    renderTermExceptions();
    saveWorkspace();
  });

  /* ---------- EduPage connection (log in once per device) ----------
     Logging in happens once, on the relay: it verifies the login with EduPage,
     keeps the password encrypted on its side, and hands this device a random
     token. After that the relay keeps the timetable fresh in the cloud and
     every device just reads the cached result with that token -- the password
     is never stored in the browser. */
  var EDU_CONN_KEY = 'notesino_edupage_v2';
  var EDU_META_KEY = 'notesino_edupage_meta_v1';
  var EDU_RELAY_HINT_KEY = 'notesino_relay_hint_v1';
  /* The relay this app is deployed with, so nobody has to type an address. */
  var EDU_DEFAULT_RELAY = 'https://notesino-edupage-relay.tomas217-notes.workers.dev';
  var LEGACY_EDU_KEY = 'claude_workspace_edupage_prefs_v1';

  var ttSyncChip = document.getElementById('ttSyncChip');
  var ttSyncNote = document.getElementById('ttSyncNote');
  var ttEdupageBtn = document.getElementById('ttEdupageBtn');
  var ttEdupageSheet = document.getElementById('ttEdupageSheet');
  var eduConnectView = document.getElementById('eduConnectView');
  var eduConnectedView = document.getElementById('eduConnectedView');
  var eduConnectStatus = document.getElementById('eduConnectStatus');
  var eduSyncStatus = document.getElementById('eduSyncStatus');
  var eduAccount = document.getElementById('eduAccount');
  var eduDiag = document.getElementById('eduDiag');
  var eduWeekRow = document.getElementById('eduWeekRow');
  var eduThisWeekA = document.getElementById('eduThisWeekA');
  var eduThisWeekB = document.getElementById('eduThisWeekB');
  var edupageRelayInput = document.getElementById('edupageRelayInput');
  var edupageSubdomainInput = document.getElementById('edupageSubdomainInput');
  var edupageUsernameInput = document.getElementById('edupageUsernameInput');
  var edupagePasswordInput = document.getElementById('edupagePasswordInput');
  var edupageConnectBtn = document.getElementById('edupageConnectBtn');
  var edupageSyncBtn = document.getElementById('edupageSyncBtn');
  var edupageDisconnectBtn = document.getElementById('edupageDisconnectBtn');
  var eduBusy = false;
  var eduLastWeeks = null;

  function isoDateLocal(d) { return d.getFullYear() + '-' + icsPad(d.getMonth() + 1) + '-' + icsPad(d.getDate()); }

  /* Keeps only the "https://host..." part of whatever was typed/pasted, so a
     stray label in front of the URL can't turn every request into an
     invalid URL (fetch() reports that as a bare "Failed to fetch"). */
  function sanitizeRelayUrl(raw) {
    var s = (raw || '').trim();
    var m = s.match(/https?:\/\/.*/);
    if (m) s = m[0];
    return s.replace(/\/+$/, '');
  }

  function loadEduConn() {
    try {
      var c = JSON.parse(localStorage.getItem(EDU_CONN_KEY) || 'null');
      return c && c.token && c.relayUrl ? c : null;
    } catch (err) { return null; }
  }
  function saveEduConn(c) { try { localStorage.setItem(EDU_CONN_KEY, JSON.stringify(c)); } catch (err) {} paintEduStatus(); }
  function clearEduConn() { try { localStorage.removeItem(EDU_CONN_KEY); } catch (err) {} paintEduStatus(); }
  /* 1.81: one answer to "is EduPage connected?" for Settings, the EduPage window and the Me tiles */
  function eduStatusText() { var c = loadEduConn(); return c ? c.username + ' · ' + c.subdomain + '.edupage.org' : 'Not connected'; }
  function paintEduStatus() {
    var a = document.getElementById('setEduStatus'); if (a) a.textContent = eduStatusText();
    var b = document.getElementById('eduAccount'); if (b && loadEduConn()) b.textContent = eduStatusText();
  }
  paintEduStatus();
  function loadEduMeta() { try { return JSON.parse(localStorage.getItem(EDU_META_KEY) || 'null') || {}; } catch (err) { return {}; } }
  function saveEduMeta(m) { try { localStorage.setItem(EDU_META_KEY, JSON.stringify(m)); } catch (err) {} }

  /* The old panel kept the password in localStorage. Drop it (and keep just
     the relay URL, so the connect form can be pre-filled). */
  (function migrateLegacyEduPrefs() {
    try {
      var raw = localStorage.getItem(LEGACY_EDU_KEY);
      if (!raw) return;
      var old = JSON.parse(raw);
      if (old && old.relayUrl && !localStorage.getItem(EDU_RELAY_HINT_KEY)) {
        localStorage.setItem(EDU_RELAY_HINT_KEY, sanitizeRelayUrl(old.relayUrl));
      }
      localStorage.removeItem(LEGACY_EDU_KEY);
    } catch (err) {}
  })();

  function eduKnownRelay() {
    var conn = loadEduConn();
    if (conn) return conn.relayUrl;
    try { return localStorage.getItem(EDU_RELAY_HINT_KEY) || EDU_DEFAULT_RELAY; } catch (err) { return EDU_DEFAULT_RELAY; }
  }

  var EDU_STEP_TEXT = {
    'bad-credentials': 'EduPage rejected that username or password.',
    'login-rejected': 'EduPage did not accept the sign-in right now. Try again in a few minutes.',
    'login-unavailable': 'EduPage did not accept the sign-in right now. Try again in a few minutes.',
    'timeout': 'EduPage is taking too long to answer. Try again in a moment.',
    'session-ended': 'The EduPage sign-in from the QR code has ended. Scan a new QR code.',
    'qr-expired': 'This QR code has expired. Show a new one.',
    'captcha-required': 'EduPage is asking for a captcha. Log in once on the EduPage website, then try again.',
    'two-factor-required': 'This account has two-factor login, which the relay cannot complete.',
    'unauthorized': 'This device is signed out. Connect EduPage again.',
    'auth-pending': 'Checking your EduPage sign-in… try again in a minute.',
    'login-wait': 'Too many tries. Wait 30 minutes so EduPage does not lock your account, and check the password on the EduPage website first.',
    'login-paused': 'EduPage did not accept the last sign-in, so Orbit waits a while before trying again.',
    'login-budget': 'Orbit signed in to EduPage recently and shows the saved data for now, so your account stays safe.',
    'request-fields': 'Enter your school subdomain, username and password.'
  };
  function eduErrorText(err) {
    var step = err && err.step;
    if (step && EDU_STEP_TEXT[step]) return EDU_STEP_TEXT[step];
    var msg = (err && err.message) ? err.message : String(err);
    return step ? (msg + ' (' + step + ')') : msg;
  }

  /* Attachments come through the relay with the person's EduPage session. Open shows
     the file in a new tab; Print loads it into a hidden frame and prints it (where the
     browser can't, it opens the file so the phone's viewer can print). */
  var eduFileUrls = {}, eduFileBlobs = {};
  async function eduFileBlob(f) {
    if (eduFileBlobs[f.path]) return eduFileBlobs[f.path];
    var conn = loadEduConn(); if (!conn) throw new Error('Connect EduPage first.');
    var res = await fetch(conn.relayUrl + '/edu/file?p=' + encodeURIComponent(f.path), { headers: { 'Authorization': 'Bearer ' + conn.token }, cache: 'no-store' });
    if (!res.ok) { var j = null; try { j = await res.json(); } catch (e) {} throw new Error((j && j.error) || ('HTTP ' + res.status)); }
    return (eduFileBlobs[f.path] = await res.blob());
  }
  async function eduFileBlobUrl(f) {
    if (eduFileUrls[f.path]) return eduFileUrls[f.path];
    return (eduFileUrls[f.path] = URL.createObjectURL(await eduFileBlob(f)));
  }
  window.NotesinoEduFile = async function(f, how, btn) {
    var win = null, nat = window.NotesinoNative && window.NotesinoNative.openFile ? window.NotesinoNative : null;
    if (how === 'open' && !nat) { try { win = window.open('', '_blank'); } catch (e) {} }
    if (btn) btn.classList.add('busy');
    try {
      if (nat) {
        /* Android app: the file goes to the phone's viewer, a PDF straight to Android printing */
        var bl = await eduFileBlob(f);
        var b64 = await new Promise(function(ok, no) { var r = new FileReader(); r.onload = function() { ok(String(r.result).split(',')[1] || ''); }; r.onerror = no; r.readAsDataURL(bl); });
        if (!nat.openFile(b64, f.name || 'file', bl.type || 'application/octet-stream', how)) throw new Error('No app can open this file.');
        return;
      }
      var u = await eduFileBlobUrl(f);
      if (how === 'open') { if (win && !win.closed) win.location.href = u; else { var a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = f.name || 'file'; document.body.appendChild(a); a.click(); a.remove(); } return; }
      var fr = document.getElementById('eduPrintFrame');
      if (fr) fr.remove();
      fr = document.createElement('iframe'); fr.id = 'eduPrintFrame'; fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
      var printed = false;
      fr.onload = function() { if (printed) return; printed = true; setTimeout(function() { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.open(u, '_blank'); } }, 300); };
      fr.src = u; document.body.appendChild(fr);
      setTimeout(function() { if (!printed) { printed = true; window.open(u, '_blank'); } }, 6000);
    } catch (err) {
      if (win && !win.closed) win.close();
      showToast((window.NS_I18N ? NS_I18N.t('Could not get the file') : 'Could not get the file') + ': ' + ((err && err.message) || err));
    } finally { if (btn) btn.classList.remove('busy'); }
  };
  async function eduApi(path, opts) {
    opts = opts || {};
    var conn = loadEduConn();
    if (!conn) { var e0 = new Error('Not connected'); e0.step = 'unauthorized'; throw e0; }
    var headers = { 'Authorization': 'Bearer ' + conn.token };
    if (opts.body) headers['Content-Type'] = 'application/json';
    var ac = window.AbortController ? new AbortController() : null;
    var acT = ac ? setTimeout(function() { ac.abort(); }, opts.timeout || 60000) : 0;
    var res;
    try {
      res = await fetch(conn.relayUrl + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ac ? ac.signal : undefined
      });
    } catch (fe) {
      var e3 = new Error(fe && fe.name === 'AbortError' ? 'EduPage is taking too long to answer.' : 'No connection to the relay.');
      e3.step = fe && fe.name === 'AbortError' ? 'timeout' : 'offline';
      throw e3;
    } finally { clearTimeout(acT); }
    var data = await res.json().catch(function() { return null; });
    if (res.status === 401) {
      /* 2.0.2: one "not logged in" answer is not enough to drop the connection. The relay's storage can
         answer from a copy up to a minute old, so a token made a moment ago (or one read from a stale
         copy) is rejected for a while even though it is fine. That used to delete the connection right
         after "Connect", so the same password seemed not to work. Now it is only dropped when the relay
         keeps saying no for 3 minutes, and never in the first 10 minutes after connecting. */
      var cur = loadEduConn(), now = Date.now();
      if (cur && cur.token === conn.token) {
        if (!cur.unauthAt) { cur.unauthAt = now; saveEduConn(cur); }
        var young = now - (cur.connectedAt || 0) < 10 * 60000, lasting = now - cur.unauthAt > 3 * 60000;
        if (!young && lasting) { clearEduConn(); refreshSyncChip(); var e1 = new Error('This device is signed out.'); e1.step = 'unauthorized'; throw e1; }
      }
      var eW = new Error('Checking your EduPage sign-in…'); eW.step = 'auth-pending'; throw eW;
    }
    if (conn.unauthAt) { var okC = loadEduConn(); if (okC && okC.token === conn.token && okC.unauthAt) { delete okC.unauthAt; saveEduConn(okC); } }
    if (!res.ok || !data || data.ok === false) {
      var e2 = new Error((data && data.error) || ('The relay answered with an error (' + res.status + ').'));
      e2.step = data && data.step;
      throw e2;
    }
    return data;
  }

  function eduFormatTime(ts) {
    var d = new Date(ts);
    var hm = icsPad(d.getHours()) + ':' + icsPad(d.getMinutes());
    return d.toDateString() === new Date().toDateString() ? hm : (d.getDate() + '.' + (d.getMonth() + 1) + '. ' + hm);
  }

  function refreshSyncChip(state) {
    if (window.nsCloudEdu) window.nsCloudEdu(state);
    var conn = loadEduConn();
    var meta = loadEduMeta();
    ttSyncChip.classList.remove('off', 'busy', 'error');
    if (!conn) {
      ttSyncChip.classList.add('off');
      ttSyncChip.textContent = 'Connect EduPage';
      return;
    }
    if (state === 'busy') { ttSyncChip.classList.add('busy'); ttSyncChip.textContent = 'Syncing…'; return; }
    if (state === 'error') { ttSyncChip.classList.add('error'); ttSyncChip.textContent = 'Sync failed · retry'; return; }
    ttSyncChip.textContent = meta.updatedAt ? ('↻ Synced ' + eduFormatTime(meta.updatedAt)) : '↻ Sync';
  }

  function showSyncNote(text, relogin) {
    ttSyncNote.textContent = text || '';
    ttSyncNote.style.display = text ? 'block' : 'none';
    ttSyncNote.classList.toggle('relogin', !!relogin);
    if (text && relogin) {
      var acts = document.createElement('div'); acts.className = 'tt-sync-note-acts';
      var go = document.createElement('button'); go.type = 'button'; go.className = 'go'; go.textContent = 'Sign in again'; go.setAttribute('data-relogin', '1');
      var fg = document.createElement('a'); fg.className = 'alt'; fg.textContent = 'Forgot password?'; fg.target = '_blank'; fg.rel = 'noopener'; fg.href = eduForgotUrl();
      var qr = document.createElement('button'); qr.type = 'button'; qr.className = 'alt'; qr.textContent = 'QR code'; qr.setAttribute('data-qr', '1');
      acts.appendChild(go); acts.appendChild(qr); acts.appendChild(fg); ttSyncNote.appendChild(acts);
    }
  }
  function eduForgotUrl() {
    var sub = (loadEduConn() || {}).subdomain || loadEduMeta().subdomain || '';
    return /^[a-z0-9-]{1,60}$/.test(sub) ? 'https://' + sub + '.edupage.org/login/?cmd=MainLogin' : 'https://www.edupage.org/';
  }
  /* the password stopped working: the same sheet, already filled in, cursor on the password */
  var eduRelogin = false;
  function eduOpenRelogin() {
    eduRelogin = true;
    eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet);
    setTimeout(function() { try { edupagePasswordInput.focus(); } catch (e) {} }, 350);
  }
  window.NotesinoEduRelogin = eduOpenRelogin;

  /* Week A/B: the letter of any Monday follows from one stored anchor date
     (kept across syncs, so A stays A), not from which week happens to be
     "this week" when a sync runs. */
  function ttLetterForMonday(monday) {
    var anchor = parseLocalDate(timetable.rotation.anchorDate);
    if (!anchor) return 'A';
    var diff = Math.round((startOfWeekMonday(monday) - startOfWeekMonday(anchor)) / (7 * 86400000));
    return (((diff % 2) + 2) % 2) === 0 ? 'A' : 'B';
  }

  /* names from EduPage: one clean line, and the few entries the school itself misspells in a known way */
  var EDU_FIXES = { 'Triednicka hodina': 'Triednická hodina' };
  function eduFix(x) { var t = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); return EDU_FIXES[t] || t; }
  function eduJoinUnique(a, b, sep) {
    if (!b) return a;
    if (!a) return b;
    return a.split(sep).indexOf(b) === -1 ? a + sep + b : a;
  }

  function applyServerTimetable(data) {
    var periods = (data.periods || []).map(function(p) { return { num: String(p.num), start: p.start || '', end: p.end || '' }; });
    if (!periods.length || !data.weeks || !data.weeks.w1) return 'EduPage returned no timetable.';

    var oldColors = {};
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        var c = m[k];
        var n = c && c.color ? ttPlainText(c.subject).toLowerCase() : '';
        if (n) oldColors[n] = c.color;
      });
    });

    var days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    ['Sat', 'Sun'].forEach(function(c) { if (timetable.days.indexOf(c) !== -1) days.push(c); });
    timetable.days = days;
    timetable.periods = periods;
    if (!timetable.rotation.anchorDate) timetable.rotation.anchorDate = data.weeks.w1;

    var w1 = parseLocalDate(data.weeks.w1);
    var w2 = new Date(w1.getFullYear(), w1.getMonth(), w1.getDate() + 7);
    var maps = { A: {}, B: {} };
    var firstLetter = ttLetterForMonday(w1);
    var lessonCount = 0;
    [w1, w2].forEach(function(monday) {
      var map = maps[ttLetterForMonday(monday)];
      for (var off = 0; off < 7; off++) {
        var dIdx = days.indexOf(DAY_ORDER[off]);
        if (dIdx === -1) continue;
        var iso = isoDateLocal(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + off));
        (data.days[iso] || []).forEach(function(l) {
          var key = ttKey(dIdx, l.periodIdx);
          var cur = map[key];
          if (!cur) {
            cur = { subject: escapeHtmlForSearch(eduFix(l.subject)), short: eduFix(l.short), room: eduFix(l.room), teacher: eduFix(l.teacher), group: eduFix(l.group), free: false, cancelled: !!l.cancelled };
            if (l.span > 1) cur.span = l.span;
            map[key] = cur;
            if (monday === w1) lessonCount++;
          } else {
            cur.subject = eduJoinUnique(cur.subject, escapeHtmlForSearch(eduFix(l.subject)), ' / ');
            cur.short = eduJoinUnique(cur.short, eduFix(l.short), '/');
            cur.room = eduJoinUnique(cur.room, eduFix(l.room), ', ');
            cur.teacher = eduJoinUnique(cur.teacher, eduFix(l.teacher), ', ');
            cur.group = eduJoinUnique(cur.group, eduFix(l.group), ', ');
            cur.cancelled = cur.cancelled && !!l.cancelled;
            if (l.span > (cur.span || 1)) cur.span = l.span;
          }
        });
      }
    });

    var anyDifference = false;
    var seen = {};
    Object.keys(maps.A).concat(Object.keys(maps.B)).forEach(function(k) {
      if (seen[k]) return;
      seen[k] = true;
      var a = maps.A[k], b = maps.B[k];
      if (ttPlainText(a && a.subject) !== ttPlainText(b && b.subject)) anyDifference = true;
    });

    [maps.A, maps.B].forEach(function(m) {
      Object.keys(m).forEach(function(k) {
        var n = ttPlainText(m[k].subject).toLowerCase();
        if (oldColors[n]) m[k].color = oldColors[n];
      });
    });

    if (anyDifference) {
      timetable.cells = maps.A;
      timetable.cellsB = maps.B;
      timetable.rotation.enabled = true;
    } else {
      timetable.cells = maps[firstLetter];
      timetable.cellsB = {};
      timetable.rotation.enabled = false;
    }

    eduLastWeeks = { w1: data.weeks.w1, firstLetter: firstLetter };
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
    return 'Synced ' + lessonCount + ' lessons this week' + (anyDifference ? ', alternating Week A/B' : '') + '.';
  }

  /* 2.0: what EduPage says about lunch, raw, so a school that still looks wrong can be checked from one screenshot */
  function lunchDiagText() {
    var c = typeof lunchLoad === 'function' ? lunchLoad() : null; if (!c || !c.days || !c.days.length) return '';
    return '\nLunch: ' + c.days.slice(0, 5).map(function(d) { var m = d.meals[0] || {}; return d.date.slice(5) + ' ' + (m.ordered || (m.off ? 'off' : '-')) + (m.st ? '/' + m.st : ''); }).join('  ');
  }
  function eduDiagText(data) {
    var lines = [];
    var d = data.diag || {};
    lines.push('Periods: ' + (data.periods ? data.periods.length : 0) + ' (' + (d.periodSource || '?') + ')');
    if (data.weeks) lines.push('Weeks: ' + data.weeks.w1 + ' and the following week');
    var counts = d.rawCounts || {};
    var keys = Object.keys(counts).sort();
    if (keys.length) lines.push('Raw items per day: ' + keys.map(function(k) { return k.slice(5) + '=' + counts[k]; }).join(' '));
    var failed = Object.keys(data.failedDays || {});
    if (failed.length) lines.push('Could not fetch: ' + failed.map(function(k) { return k + ' (' + data.failedDays[k].step + ')'; }).join(', '));
    if (d.grades) lines.push('Grades: ' + (d.grades.count !== undefined ? d.grades.count : 'failed') + (d.grades.error ? ' (' + d.grades.error + ')' : ''));
    if (d.messages && d.messages.tests !== undefined) lines.push('Tests: ' + d.messages.tests);
    if (d.messages && d.messages.homework !== undefined) lines.push('Homework: ' + d.messages.homework + (d.messages.hwKeys ? ' (fields: ' + d.messages.hwKeys + ')' : ''));
    if (d.messages) lines.push('Messages: ' + (d.messages.count !== undefined ? d.messages.count + ' via ' + (d.messages.source || '?') : 'failed') + (d.messages.error ? ' (' + d.messages.error + ')' : ''));
    if (d.dbiKeys) lines.push('EduPage data keys: ' + d.dbiKeys.join(', '));
    return lines.join('\n');
  }

  function refreshEduSheet() {
    var conn = loadEduConn();
    var hr = document.getElementById('eduHandleRow'); if (hr) hr.hidden = !(loadUser() && window.NotesinoProfile && !window.NotesinoProfile.hasHandle());
    var showForm = !conn || eduRelogin, qrOn = !!(eduQrView && !eduQrView.hidden);
    eduConnectView.style.display = showForm && !qrOn ? 'block' : 'none';
    eduConnectedView.style.display = showForm || qrOn ? 'none' : 'block';
    var fl = document.getElementById('eduForgotLink'); if (fl) fl.href = eduForgotUrl();
    if (showForm) {
      edupageRelayInput.value = eduKnownRelay();
      document.getElementById('eduRelayRow').style.display = edupageRelayInput.value ? 'none' : 'block';
      edupageSubdomainInput.value = (conn && conn.subdomain) || loadEduMeta().subdomain || '';
      edupageUsernameInput.value = (conn && conn.username) || loadEduMeta().username || '';
      edupagePasswordInput.value = '';
      eduConnectStatus.textContent = '';
      eduConnectStatus.className = 'sheet-status';
      return;
    }
    var meta = loadEduMeta();
    eduAccount.textContent = eduStatusText();
    eduDiag.textContent = (meta.diagText || 'No sync yet.') + lunchDiagText();
    var showWeeks = timetable.rotation.enabled && eduLastWeeks;
    eduWeekRow.style.display = showWeeks ? 'flex' : 'none';
    if (showWeeks) {
      var dd = parseLocalDate(eduLastWeeks.w1);
      eduWeekRow.querySelector('.sheet-label-inline').textContent = 'Week of ' + dd.getDate() + '.' + (dd.getMonth() + 1) + '. is';
      eduThisWeekA.classList.toggle('active', eduLastWeeks.firstLetter === 'A');
      eduThisWeekB.classList.toggle('active', eduLastWeeks.firstLetter === 'B');
    }
  }

  async function eduSync(mode) {
    if (eduBusy || !loadEduConn()) return;
    eduBusy = true;
    refreshSyncChip('busy');
    eduSyncStatus.textContent = '';
    eduSyncStatus.className = 'sheet-status';
    try {
      var data = mode === 'refresh' ? await eduApi('/timetable/refresh', { method: 'POST', body: {} }) : await eduApi('/timetable');
      if (data.pending) {
        showSyncNote('Your timetable is being fetched for the first time…');
      } else {
        var firstSync = !loadEduMeta().updatedAt;
        var summary = applyServerTimetable(data);
        if (mode === 'refresh' || firstSync) ttCascade();
        var conn = loadEduConn();
        saveEduMeta({ updatedAt: data.updatedAt || Date.now(), diagText: eduDiagText(data), summary: summary, subdomain: conn.subdomain, username: conn.username });
        var failed = Object.keys(data.failedDays || {});
        showSyncNote(failed.length ? ('Could not fetch ' + failed.length + ' day(s) from EduPage — tap to retry.') : '');
        eduSyncStatus.textContent = '';
        eduSyncStatus.className = 'sheet-status';
        if (mode !== 'refresh' && data.updatedAt && Date.now() - data.updatedAt > 30 * 60 * 1000) {
          eduBusy = false;
          setTimeout(function() { eduSync('refresh'); }, 0);
          return;
        }
      }
      refreshSyncChip();
      eduReadMessages(false);
    } catch (err) {
      showSyncNote('EduPage sync failed: ' + eduErrorText(err), err && (err.step === 'bad-credentials' || err.step === 'session-ended'));
      eduSyncStatus.textContent = eduErrorText(err);
      eduSyncStatus.className = 'sheet-status error';
      refreshSyncChip(loadEduConn() ? 'error' : undefined);
    } finally {
      eduBusy = false;
      refreshEduSheet();
    }
  }


  /* ---------- EduPage messages -> reminders ----------
     The relay keeps the account's recent school messages. Every sync we read
     them, find Slovak dates, times and lesson numbers ("15. 12.", "v utorok",
     "na 3. hodine") with NotesinoSk and add a reminder for each upcoming one.
     Each message is handled once (a reminder you delete stays deleted). */
  var MSG_SEEN_KEY = 'notesino_edu_msgs_seen_v1';
  var MSG_STAT_KEY = 'notesino_edu_msgs_stat_v1';
  var HW_SEEN_KEY = 'notesino_edu_hw_seen_v1';
  var msgBusy = false;
  function loadSeenMsgs() { try { return JSON.parse(localStorage.getItem(MSG_SEEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function setMsgStatus(text) { var el = document.getElementById('setMsgStatus'); if (el) el.textContent = text; }

  async function eduReadMessages(force) {
    if (msgBusy || !window.NotesinoSk || !window.NotesinoReminders) return;
    if (!settings.msgReminders && !force) return;
    var conn = loadEduConn();
    if (!conn) return;
    msgBusy = true;
    try {
      var data = await eduApi('/messages');
      if (data.messages && data.messages[0]) { try { localStorage.setItem('notesino_edu_last_msg_v1', JSON.stringify(data.messages[0])); } catch (e) {} }
      var seen = loadSeenMsgs();
      var added = 0, fresh = 0;
      var periods = (timetable.periods || []).map(function(p) { return { num: String(p.num), start: p.start || '', end: p.end || '' }; });
      (data.messages || []).forEach(function(msg) {
        var keep = { from: msg.from || '', at: msg.at || '', text: msg.text || '' };
        if (msg.files && msg.files.length) keep.files = msg.files.slice(0, 12).map(function(f) { return { name: String(f.name || ''), path: String(f.path || '') }; });
        if (seen[msg.id]) { window.NotesinoReminders.attachMessage('edu-' + msg.id + '-', keep); return; }
        seen[msg.id] = Date.now();
        fresh++;
        var posted = msg.at ? new Date(String(msg.at).replace(' ', 'T')) : null;
        window.NotesinoSk.extract(msg.text, { now: new Date(), postedAt: posted, periods: periods }).slice(0, 12).forEach(function(ev) {
          window.NotesinoReminders.upsertAuto('edu-' + msg.id + '-' + ev.key, 'EduPage: ' + ev.title, ev.start, { allDay: false, msg: keep });
          added++;
        });
      });
      /* Homework: one reminder per assignment, marked as homework, the evening
         before it is due. Done on EduPage -> its reminder goes away. */
      var hwSeen = syncLoad(HW_SEEN_KEY), hwAdded = 0, hwOpen = 0;
      var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
      (data.homework || []).forEach(function(h) {
        var rid = 'hw-' + h.id, exists = window.NotesinoReminders.has(rid);
        if (h.done) { if (exists) window.NotesinoReminders.removeAuto(rid); hwSeen[h.id] = 1; return; }
        var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(h.due || '');
        if (!m) return;
        var due = new Date(+m[1], +m[2] - 1, +m[3]);
        if (due < todayStart) return;
        if (!exists && hwSeen[h.id]) return; // deleted on purpose, stays deleted
        var start = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1, 17, 0);
        if (start.getTime() < Date.now()) start = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 7, 0);
        if (start.getTime() < Date.now()) start = new Date(Date.now() + 60000);
        var body = [h.title, h.text].filter(Boolean).join('\n\n');
        window.NotesinoReminders.upsertAuto(rid, (h.subject ? h.subject + ' – ' : '') + h.title, start.getTime(), { allDay: false, kind: 'homework', subject: h.subject || '', due: due.getTime(), msg: { from: h.from || '', at: h.at || '', text: body } });
        hwSeen[h.id] = 1; hwOpen++;
        if (!exists) hwAdded++;
      });
      syncStore(HW_SEEN_KEY, hwSeen);
      var testAdded = applyTests(data.tests || []);
      hwAdded += testAdded;
      eduReadGrades();
      var keys = Object.keys(seen);
      if (keys.length > 300) keys.sort(function(a, b) { return seen[a] - seen[b]; }).slice(0, keys.length - 300).forEach(function(k) { delete seen[k]; });
      try { localStorage.setItem(MSG_SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
      if (window.NotesinoSyncSoon) window.NotesinoSyncSoon();
      var stat = { at: Date.now(), total: (data.messages || []).length, fresh: fresh, added: added, hw: hwOpen, hwAdded: hwAdded };
      try { localStorage.setItem(MSG_STAT_KEY, JSON.stringify(stat)); } catch (e) {}
      if (added || hwAdded) { showToast('Added ' + (added + hwAdded) + ' reminder' + (added + hwAdded === 1 ? '' : 's') + ' from EduPage'); syncNotificationItemsNow(); }
      refreshMsgStatus();
    } catch (err) {
      setMsgStatus('Could not read messages: ' + eduErrorText(err));
    } finally { msgBusy = false; }
  }

  function refreshMsgStatus() {
    var stat = null;
    try { stat = JSON.parse(localStorage.getItem(MSG_STAT_KEY) || 'null'); } catch (e) {}
    if (!loadEduConn()) { setMsgStatus('Connect EduPage first'); return; }
    /* 1.80: no "checked at …" status; the line only speaks up when something is wrong */
    setMsgStatus(''); return;
    setMsgStatus('Checked ' + eduFormatTime(stat.at) + ' · ' + stat.total + ' message' + (stat.total === 1 ? '' : 's') + (stat.fresh ? ', ' + stat.added + ' reminder' + (stat.added === 1 ? '' : 's') + ' added' : ', nothing new') + (stat.hw !== undefined ? ' · ' + stat.hw + ' homework' : ''));
  }

  var toastEl = null, toastTimer = null;
  /* undoFn: deletes happen at once (no "are you sure?"), with an Undo button here instead */
  function nsCalm() { return document.body.classList.contains('reduce-motion'); }
  /* 1.91 Settings: segmented controls get one highlight that slides to the chosen option */
  function nsSegPill(seg) {
    if (!seg || !seg.querySelector('.seg-btn')) return;
    var on = seg.querySelector('.seg-btn.active'), pill = seg.querySelector(':scope > .ns-seg-pill');
    if (!pill) { pill = document.createElement('span'); pill.className = 'ns-seg-pill'; pill.setAttribute('aria-hidden', 'true'); seg.insertBefore(pill, seg.firstChild); seg.classList.add('ns-has-pill'); }
    if (!on) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1'; pill.style.width = on.offsetWidth + 'px'; pill.style.height = on.offsetHeight + 'px'; pill.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
  }
  function nsSegAll(root) { Array.prototype.forEach.call((root || document).querySelectorAll('.sheet .seg:not(.tt-ab)'), nsSegPill); }
  /* after a tap in a sheet (options often re-render) and when a sheet opens */
  document.addEventListener('click', function(e) { var sh = e.target.closest && e.target.closest('.sheet.open'); if (sh) requestAnimationFrame(function() { nsSegAll(sh); }); });
  document.addEventListener('toggle', function(e) { if (e.target.open && e.target.closest && e.target.closest('.sheet')) requestAnimationFrame(function() { nsSegAll(e.target); }); }, true);
  /* 1.91 Settings: tapping a tile plays its icon (on hover with a mouse) */
  document.addEventListener('pointerdown', function(e) { var ic = e.target.closest && e.target.closest('.ns-stat, .ns-sec > summary'); if (!ic) return; var i = ic.querySelector('[data-ic]'); if (!i || nsCalm()) return; i.classList.remove('ns-play'); void i.offsetWidth; i.classList.add('ns-play'); setTimeout(function() { i.classList.remove('ns-play'); }, 1000); });
  /* 1.91 3D: with a mouse, dashboard tiles lean toward the pointer with a soft glare, and the dashboard moves in layers */
  (function() {
    if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var wrap = document.getElementById('todayWrap'); if (!wrap) return;
    var raf = 0, last = null;
    wrap.addEventListener('pointermove', function(e) { last = e; if (!raf) raf = requestAnimationFrame(function() { raf = 0; if (!last || nsCalm()) return;
      var t = last.target.closest && last.target.closest('.td-tile');
      Array.prototype.forEach.call(wrap.querySelectorAll('.td-tile.ns-tilt'), function(x) { if (x !== t) { x.classList.remove('ns-tilt'); x.style.removeProperty('--tx'); x.style.removeProperty('--ty'); } });
      if (t && !t.classList.contains('td-week')) { var r = t.getBoundingClientRect(), x = (last.clientX - r.left) / r.width - .5, y = (last.clientY - r.top) / r.height - .5;
        t.classList.add('ns-tilt'); t.style.setProperty('--tx', (x * 7).toFixed(2) + 'deg'); t.style.setProperty('--ty', (-y * 7).toFixed(2) + 'deg'); t.style.setProperty('--gx', ((x + .5) * 100).toFixed(1) + '%'); t.style.setProperty('--gy', ((y + .5) * 100).toFixed(1) + '%'); }
      var w = wrap.getBoundingClientRect(), px = (last.clientX - w.left) / w.width - .5, py = (last.clientY - w.top) / Math.min(w.height, innerHeight) - .5;
      wrap.style.setProperty('--px', px.toFixed(3)); wrap.style.setProperty('--py', py.toFixed(3)); }); });
    wrap.addEventListener('pointerleave', function() { Array.prototype.forEach.call(wrap.querySelectorAll('.td-tile.ns-tilt'), function(x) { x.classList.remove('ns-tilt'); }); wrap.style.setProperty('--px', 0); wrap.style.setProperty('--py', 0); });
  })();
  /* 1.91: press ripple from the finger on the main buttons */
  document.addEventListener('pointerdown', function(e) {
    var b = e.target.closest && e.target.closest('.btn, .lunch-order, .td-test-go, .mat-act'); if (!b || b.disabled || nsCalm()) return;
    var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2, s = document.createElement('span');
    s.className = 'ns-ripple'; s.style.width = s.style.height = d + 'px'; s.style.left = (e.clientX - r.left - d / 2) + 'px'; s.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.classList.add('ns-rippling'); b.appendChild(s); setTimeout(function() { s.remove(); if (!b.querySelector('.ns-ripple')) b.classList.remove('ns-rippling'); }, 620);
  }, true);
  /* 1.91: an empty screen points at the button that fills it; once per device and screen */
  function nsPointAt(target, key, haloClass) {
    if (!target || nsCalm() || navigator.webdriver && !/[?&]hints=1/.test(location.search)) return;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { return; }
    var r = target.getBoundingClientRect(); if (!r.width) return;
    var h = document.createElement('div'); h.className = 'ns-hand'; h.setAttribute('aria-hidden', 'true');
    h.innerHTML = '<svg viewBox="0 0 24 24" width="40" height="40"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10l5.2.9a2 2 0 0 1 1.6 2.2l-.6 4.6A3 3 0 0 1 15.2 20H11a3 3 0 0 1-2.4-1.2L5.3 14.5a1.5 1.5 0 0 1 2.2-2z" fill="#fff" stroke="#241842" stroke-width="1.4"/></svg>';
    h.style.left = (r.left + r.width / 2 - 10) + 'px'; h.style.top = (r.top + r.height / 2 - 6) + 'px';
    /* the halo is set on the page (the screen may redraw its buttons meanwhile) */
    document.body.appendChild(h); if (haloClass) document.body.classList.add(haloClass);
    setTimeout(function() { h.remove(); if (haloClass) document.body.classList.remove(haloClass); }, 2600);
  }
  /* 1.91: pull the dashboard down to refresh; the sync cloud fills, then ticks */
  (function() {
    var sub = document.getElementById('sub-today'); if (!sub || !('ontouchstart' in window)) return;
    var ind = document.createElement('div'); ind.className = 'ns-ptr'; ind.setAttribute('aria-hidden', 'true');
    ind.innerHTML = '<svg viewBox="0 0 46 32" width="46" height="32"><defs><clipPath id="nsPtrClip"><path d="M12 30a9 9 0 0 1-1-18 12 12 0 0 1 23 3 7.5 7.5 0 0 1 0 15z"/></clipPath></defs><path d="M12 30a9 9 0 0 1-1-18 12 12 0 0 1 23 3 7.5 7.5 0 0 1 0 15z" fill="none" stroke="currentColor" stroke-width="2"/><g clip-path="url(#nsPtrClip)"><rect class="ns-ptr-f" x="0" y="0" width="46" height="32"/></g><path class="ns-ptr-t" pathLength="1" d="M17 20l4 4 8-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
    sub.appendChild(ind);
    var y0 = null, pull = 0, busy = false;
    sub.addEventListener('touchstart', function(e) { if (busy || sub.scrollTop > 0 || e.touches.length > 1 || document.querySelector('.sheet.open')) { y0 = null; return; } y0 = e.touches[0].clientY; pull = 0; }, { passive: true });
    sub.addEventListener('touchmove', function(e) {
      if (y0 == null) return; var dy = e.touches[0].clientY - y0; if (dy <= 0 || sub.scrollTop > 0) { pull = 0; ind.style.transform = ''; ind.classList.remove('on'); return; }
      pull = Math.min(96, dy * .5); ind.classList.add('on'); ind.style.transform = 'translate(-50%,' + pull + 'px)'; ind.style.setProperty('--fill', Math.min(1, pull / 70));
    }, { passive: true });
    sub.addEventListener('touchend', function() {
      if (y0 == null) return; y0 = null;
      if (pull < 70 || !loadEduConn()) { ind.classList.remove('on'); ind.style.transform = ''; return; }
      busy = true; ind.classList.add('busy'); ind.style.setProperty('--fill', 1);
      Promise.resolve(eduSync('refresh')).catch(function() {}).then(function() {
        ind.classList.add('ok'); setTimeout(function() { ind.classList.remove('on', 'busy', 'ok'); ind.style.transform = ''; busy = false; }, 700);
      });
    });
  })();
  /* 1.91: a long sheet keeps its title pinned and smaller while you scroll */
  document.addEventListener('scroll', function(e) { var t = e.target; if (t && t.classList && t.classList.contains('sheet')) t.classList.toggle('ns-scrolled', t.scrollTop > 28); }, true);
  /* 1.91: one loading look: soft placeholder lines (the word stays for screen readers) */
  function nsSkel(lines, wide) {
    var k = ttEl('div', 'ns-skel' + (wide ? ' wide' : '')); k.setAttribute('role', 'status'); k.setAttribute('aria-label', 'Loading…');
    for (var i = 0; i < (lines || 2); i++) { var l = ttEl('span', 'ns-skel-l'); l.style.width = [62, 88, 46, 74][i % 4] + '%'; k.appendChild(l); }
    return k;
  }
  function showToast(text, undoFn) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'mo-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = text;
    toastEl.classList.toggle('has-undo', !!undoFn);
    if (undoFn) {
      var ub = document.createElement('button'); ub.type = 'button'; ub.className = 'mo-toast-undo'; ub.textContent = 'Undo';
      ub.addEventListener('click', function() { toastEl.classList.remove('show'); clearTimeout(toastTimer); try { undoFn(); } catch (e) {} });
      toastEl.appendChild(ub);
    }
    if (undoFn) { var tb = document.createElement('i'); tb.className = 'mo-toast-bar'; tb.style.animationDuration = '6s'; toastEl.appendChild(tb); }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { toastEl.classList.remove('show'); }, undoFn ? 6000 : 3600);
  }
  window.NotesinoToast = showToast;


  /* ---------- Google account + Calendar ----------
     "Continue with Google" runs in the browser (Google's token client), asking
     for profile + Calendar in one consent. The relay only verifies the token
     belongs to our OAuth client and remembers name/picture (a small user
     record in KV). The Calendar access token itself never leaves this device. */
  var USER_KEY = 'notesino_user_v1';
  var WELCOME_KEY = 'notesino_welcome_done_v1';
  var G_SCOPE = 'openid email profile https://www.googleapis.com/auth/calendar.events';
  /* the Google access token is kept for its hour across restarts; with the relay's
     "gcal-offline" feature a fresh one comes from the relay whenever it runs out */
  var GTOK_KEY = 'notesino_gtok_v1';
  var gAccess = { token: '', exp: 0 };
  try { var gt0 = JSON.parse(localStorage.getItem(GTOK_KEY) || 'null'); if (gt0 && gt0.token && gt0.exp > Date.now()) gAccess = gt0; } catch (e) {}
  var CAL_CACHE_KEY = 'notesino_cal_cache_v1';
  function calCacheGet() { try { return JSON.parse(localStorage.getItem(CAL_CACHE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function calCacheSave(k, events) { try { var c = calCacheGet(); c[k] = { at: Date.now(), events: (events || []).slice(0, 250) }; localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(c)); } catch (e) {} }
  function calCacheClear() { try { localStorage.removeItem(CAL_CACHE_KEY); } catch (e) {} }
  function gSetAccess(token, expiresIn) {
    gAccess = token ? { token: token, exp: Date.now() + (Number(expiresIn) || 3600) * 1000 - 60000 } : { token: '', exp: 0 };
    try { if (token) localStorage.setItem(GTOK_KEY, JSON.stringify(gAccess)); else localStorage.removeItem(GTOK_KEY); } catch (e) {}
  }
  var gClient = null, gReady = false, gPreparing = null, gPending = null, gOffline = false, gCode = null, gCodePending = null;
  var gcalState = { events: null, error: '' };

  function loadUser() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; } }
  function saveUser(u) { try { if (u) localStorage.setItem(USER_KEY, JSON.stringify(u)); else localStorage.removeItem(USER_KEY); } catch (e) {} }
  function userRelay() { var u = loadUser(); return (u && u.relayUrl) || eduKnownRelay(); }

  function renderAvatar(el, profile) {
    el.textContent = '';
    el.style.removeProperty('--av-bg');
    if (!profile) { el.textContent = '?'; el.style.setProperty('--av-bg', '#a89ccc'); return; }
    var name = profile.name || '?';
    var hue = 0; for (var i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    el.style.setProperty('--av-bg', 'hsl(' + hue + ' 55% 46%)');
    var initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(function(w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
    if (profile.picture) {
      var img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.src = profile.picture.charAt(0) === '/' ? (userRelay() || '') + profile.picture : profile.picture;
      img.addEventListener('error', function() { img.remove(); el.textContent = initials; });
      el.appendChild(img);
    } else el.textContent = initials;
  }

  /* the Profile tab shows the person's username under the picture ("Me" when there is none) */
  function meTabLabel() {
    var el = document.getElementById('meTabName'); if (!el) return;
    var u = loadUser(), h = '';
    /* read-only: xpProf() would write default profile fields into the settings */
    try { if (u) { var pp = (typeof settings !== 'undefined' && settings.profile) || {}; h = pp.handle || pp.okHandle || (u.profile && u.profile.name ? u.profile.name.split(/\s+/)[0] : ''); } } catch (e) {}
    var txt = h ? h : (window.NS_I18N ? NS_I18N.t('Me') : 'Me');
    el.classList.toggle('no-i18n', !!h);
    if (el.textContent !== txt) el.textContent = txt;
    if (el.title !== (h ? '@' + h : '')) el.title = h ? '@' + h : '';
  }
  function refreshAccountUi() {
    var u = loadUser();
    var p = u && u.profile;
    renderAvatar(document.getElementById('avatarBtnFace'), p);
    renderAvatar(document.getElementById('meTabFace'), p);
    meTabLabel();
    if (typeof openSection !== 'undefined' && openSection === 'today' && typeof renderToday === 'function') renderToday();
    document.getElementById('avatarBtn').setAttribute('aria-label', p ? 'Account: ' + p.name : 'Sign in');
    renderAvatar(document.getElementById('accountFace'), p);
    document.getElementById('accountName').textContent = p ? p.name : '';
    document.getElementById('accountMail').textContent = p ? p.email : '';
    document.getElementById('setAccountStatus').textContent = p ? p.name : 'Not signed in';
    var calOn = !!(u && u.calendar);
    document.getElementById('accountCalStatus').textContent = calOn ? 'Connected' : 'Not connected';
    document.getElementById('accountCalBtn').textContent = calOn ? 'Refresh' : 'Connect';
    var cs = document.getElementById('setCloudSync'); if (cs) cs.checked = !!settings.cloudSync;
    document.getElementById('gcalBlock').hidden = !calOn;
    renderGcal();
    renderAcalAccount();
    if (typeof xpRefreshFaces === 'function') xpRefreshFaces();
  }

  function loadGsi() {
    return new Promise(function(resolve, reject) {
      if (window.google && google.accounts && google.accounts.oauth2) return resolve();
      var sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
      sc.onload = function() { resolve(); };
      sc.onerror = function() { reject(new Error('Could not load Google sign-in. Check your connection.')); };
      document.head.appendChild(sc);
    });
  }

  /* Loads Google's script and the client id ahead of the tap, so the popup is
     opened straight from the user's click (browsers block it otherwise). */
  function gPrepare(relayRaw) {
    var relay = sanitizeRelayUrl(relayRaw) || userRelay();
    if (!relay) return Promise.reject(Object.assign(new Error('Enter your relay address first.'), { step: 'no-relay' }));
    if (gReady) return Promise.resolve();
    if (gPreparing) return gPreparing;
    gPreparing = fetch(relay + '/config').then(function(r) { return r.json(); }).then(function(cfg) {
      if (!cfg || !cfg.googleClientId) throw Object.assign(new Error('Google sign-in is not set up on your relay yet. Add your Google client ID (see edupage-relay/README.md), then try again.'), { step: 'google-not-configured' });
      gOffline = (cfg.features || []).indexOf('gcal-offline') !== -1;
      return loadGsi().then(function() {
        if (gOffline) {
          try {
            gCode = google.accounts.oauth2.initCodeClient({
              client_id: cfg.googleClientId, scope: G_SCOPE, ux_mode: 'popup', select_account: true,
              callback: function(r) { if (gCodePending) gCodePending.cb(r); },
              error_callback: function(e) { if (gCodePending) gCodePending.err(e); }
            });
          } catch (e) { gCode = null; }
        }
        gClient = google.accounts.oauth2.initTokenClient({
          client_id: cfg.googleClientId,
          scope: G_SCOPE,
          callback: function(r) { if (gPending) gPending.cb(r); },
          error_callback: function(e) { if (gPending) gPending.err(e); }
        });
        gReady = true;
      });
    }).catch(function(err) { gPreparing = null; throw err; });
    return gPreparing;
  }

  function gRequestToken(prompt) {
    return new Promise(function(resolve, reject) {
      if (!gClient) return reject(new Error('Google is not ready yet.'));
      gPending = {
        cb: function(r) {
          gPending = null;
          if (r && r.access_token) {
            gSetAccess(r.access_token, r.expires_in);
            resolve(r);
          } else reject(new Error((r && (r.error_description || r.error)) || 'Google sign-in was cancelled.'));
        },
        err: function(e) { gPending = null; reject(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in could not open. Allow pop-ups and try again.')); }
      };
      gClient.requestAccessToken({ prompt: prompt });
    });
  }

  /* Google's code flow (relay has GOOGLE_CLIENT_SECRET): the relay swaps the code and keeps
     the refresh token, so the calendar keeps working after days away */
  function gRequestCode() {
    return new Promise(function(resolve, reject) {
      if (!gCode) return reject(new Error('Google is not ready yet.'));
      gCodePending = {
        cb: function(r) { gCodePending = null; if (r && r.code) resolve(r); else reject(new Error((r && (r.error_description || r.error)) || 'Google sign-in was cancelled.')); },
        err: function(e) { gCodePending = null; reject(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in could not open. Allow pop-ups and try again.')); }
      };
      gCode.requestCode();
    });
  }
  /* ----- 1.99 Consent: a plain choice before anything is stored in the cloud (2.0.2: no age question) ----- */
  var CONSENT_KEY = 'notesino_consent_v1', POLICY_V = 1;
  function consentLocal() { try { var c = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); if (c) c.current = c.v === POLICY_V; return c; } catch (e) { return null; } }
  /* 2.0.2: the under-16 parent step is gone; a consent left waiting for a parent becomes active again */
  (function consentMigrate() {
    var c = consentLocal(); if (!c) return;
    if (c.status === 'pending-parent' || 'birthYear' in c || 'ageBand' in c || 'parentToken' in c || 'parentEmail' in c || 'parentOk' in c) {
      var was = c.status === 'pending-parent'; if (was) c.status = 'active';
      delete c.birthYear; delete c.ageBand; delete c.parentToken; delete c.parentEmail; delete c.parentOk; delete c.current; consentSave(c);
      if (was) setTimeout(function() { consentPush().then(function() { if (typeof syncCycle === 'function') syncCycle(true); }); }, 1500);
    }
  })();
  function consentSave(c) { try { localStorage.setItem(CONSENT_KEY, JSON.stringify(c)); } catch (e) {} }
  var consentThen = null;
  function consentFormOk() { document.getElementById('consentGo').disabled = !document.getElementById('consentTerms').checked; }
  function askConsent(then) {
    consentThen = then || null; var c = consentLocal();
    document.getElementById('consentTerms').checked = !!(c && c.items && c.items.terms); document.getElementById('consentSharing').checked = !!(c && c.items && c.items.sharing); document.getElementById('consentSync').checked = !c || !c.items || c.items.sync !== false;
    document.getElementById('consentStatus').textContent = '';
    openSheet(document.getElementById('consentSheet')); consentFormOk();
  }
  ['consentTerms', 'consentSharing', 'consentSync'].forEach(function(id) { var e = document.getElementById(id); e.addEventListener('input', consentFormOk); e.addEventListener('change', consentFormOk); });
  document.getElementById('consentNo').addEventListener('click', function() { consentThen = null; closeSheets(); });
  document.getElementById('consentGo').addEventListener('click', function() {
    var c = { v: POLICY_V, at: Date.now(), items: { terms: true, sharing: document.getElementById('consentSharing').checked, sync: document.getElementById('consentSync').checked } };
    consentSave(c); var then = consentThen; consentThen = null; closeSheets(); if (then) setTimeout(then, 60);
  });
  /* tell the relay what was agreed (right after sign-in, and again when it is missing there) */
  async function consentPush() {
    var u = loadUser(), c = consentLocal(); if (!u || !c) return;
    try {
      var res = await fetch(u.relayUrl + '/me/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + u.token }, body: JSON.stringify({ v: c.v, items: c.items }) });
      var d = await res.json().catch(function() { return null; }); if (!d || !d.ok) return;
      c.status = d.consent.status; delete c.current; consentSave(c);
    } catch (e) {}
  }
  document.getElementById('privacyExport').addEventListener('click', async function() {
    var u = loadUser(), st = document.getElementById('privacyStatus'); if (!u) { st.textContent = NS_I18N.t('Sign in first.'); return; }
    try { var d = await (await fetch(u.relayUrl + '/me/export', { headers: { Authorization: 'Bearer ' + u.token } })).json(); if (!d.ok) throw new Error(d.error);
      var blob = new Blob([JSON.stringify(d.data, null, 2)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'orbit-my-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function() { URL.revokeObjectURL(a.href); }, 4000); st.textContent = NS_I18N.t('Downloaded'); }
    catch (e) { st.textContent = NS_I18N.t('Could not download. Try again.'); } });
  document.getElementById('privacyWithdraw').addEventListener('click', async function() {
    var u = loadUser(); if (!u) return; if (!window.confirm('Stop sharing and syncing? Your data stays on this device. You can agree again later.')) return;
    try { await fetch(u.relayUrl + '/me/consent/withdraw', { method: 'POST', headers: { Authorization: 'Bearer ' + u.token } }); settings.cloudSync = false; saveSettings(); var c = consentLocal(); if (c) { c.v = 0; c.status = 'withdrawn'; consentSave(c); } document.getElementById('privacyStatus').textContent = NS_I18N.t('Consent withdrawn'); if (window.nsCloudUpdate) window.nsCloudUpdate(); } catch (e) {} });
  window.NotesinoConsent = { ask: askConsent, push: consentPush, local: consentLocal };
  /* 2.0: the policy opens inside the app as a sheet with a back arrow (in the installed iPhone app a new
     tab replaced the app and there was no way back) */
  var policySheet = document.getElementById('policySheet');
  function openPolicy() {
    var fr = document.getElementById('policyFrame'), want = 'privacy.html?lang=' + (document.documentElement.lang === 'sk' ? 'sk' : 'en');
    if (fr.getAttribute('src') !== want) fr.setAttribute('src', want);
    openSheet(policySheet);
  }
  document.addEventListener('click', function(e) {
    var a = e.target.closest && e.target.closest('a[data-policy]'); if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); openPolicy();
  });
  window.NotesinoPolicy = openPolicy;

  async function googleSignIn(statusEl, relayRaw) {
    var relay = sanitizeRelayUrl(relayRaw) || userRelay();
    var calendarOk = true, sendBody, offline = false;
    if (gOffline && gCode) {
      var c = await gRequestCode();
      sendBody = { code: c.code, label: (navigator.platform || 'device').slice(0, 30) };
    } else {
      var r = await gRequestToken('select_account');
      try { calendarOk = google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/calendar.events'); } catch (e) {}
      sendBody = { accessToken: r.access_token, label: (navigator.platform || 'device').slice(0, 30) };
    }
    var res = await fetch(relay + '/profile/google', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sendBody)
    });
    var data = await res.json().catch(function() { return null; });
    if (!data || !data.ok) throw new Error((data && data.error) || 'The relay did not accept the sign-in.');
    if (data.google) {
      gSetAccess(data.google.accessToken, data.google.expiresIn);
      calendarOk = /auth\/calendar\.events/.test(data.google.scope || '');
      offline = !!data.google.offline;
    }
    saveUser({ relayUrl: relay, token: data.token, profile: data.profile, calendar: calendarOk, gOff: offline });
    setTimeout(consentPush, 300);
    try { localStorage.setItem(EDU_RELAY_HINT_KEY, relay); localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {}
    refreshAccountUi();
    if (calendarOk) gcalLoad(false);
    setTimeout(afterSignIn, 0);
    return data;
  }

  var welcomeSheet = document.getElementById('welcomeSheet');
  var welcomeStatus = document.getElementById('welcomeStatus');
  var googleBtn = document.getElementById('googleSignInBtn');
  var welcomeRelayInput = document.getElementById('welcomeRelayInput');

  function setStatusText(el, text, kind) { el.textContent = text || ''; el.className = 'sheet-status' + (kind ? ' ' + kind : ''); }

  function openWelcome() {
    /* inside Multiflow there is no Google sign-in here: Multiflow connects it */
    if (MF.embedded) { showToast('Connect Google in Multiflow Settings to sign in.'); mfAsk('mf:open-settings'); return; }
    var known = userRelay();
    welcomeRelayInput.value = known;
    document.getElementById('welcomeRelayRow').hidden = !!known;
    setStatusText(welcomeStatus, '', '');
    openSheet(welcomeSheet);
    gPrepare(known).catch(function(err) { setStatusText(welcomeStatus, err.step === 'no-relay' ? '' : err.message, 'error'); });
  }

  welcomeRelayInput.addEventListener('change', function() { gReady = false; gPreparing = null; gPrepare(welcomeRelayInput.value).catch(function(err) { setStatusText(welcomeStatus, err.message, 'error'); }); });
  googleBtn.addEventListener('click', function() {
    if (!consentLocal() || !consentLocal().current) { askConsent(function() { googleBtn.click(); }); return; }
    if (!gReady) {
      setStatusText(welcomeStatus, 'Getting ready…', '');
      gPrepare(welcomeRelayInput.value).then(function() { setStatusText(welcomeStatus, 'Ready. Tap Continue with Google again.', 'ok'); })
        .catch(function(err) { setStatusText(welcomeStatus, err.message, 'error'); });
      return;
    }
    setStatusText(welcomeStatus, 'Waiting for Google…', '');
    googleSignIn(welcomeStatus, welcomeRelayInput.value).then(async function(data) {
      showToast('Hi ' + (data.profile.name || '').split(' ')[0] + '!');
      var has = false;
      try { var u0 = loadUser(), r0 = await fetch(u0.relayUrl + '/me/profile', { headers: { 'Authorization': 'Bearer ' + u0.token } }), d0 = await r0.json(); has = !!(d0 && d0.profile && d0.profile.handle); } catch (e) { has = true; }
      if (has) { closeSheets(); return; }
      welcomeHandleMode(true);
    }).catch(function(err) { setStatusText(welcomeStatus, err.message, 'error'); });
  });
  document.getElementById('welcomeSkipBtn').addEventListener('click', function() { try { localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {} closeSheets(); });
  /* new people pick the username friends find them by, right after signing in */
  function welcomeHandleMode(on) {
    document.getElementById('welcomeHandleStep').hidden = !on;
    [googleBtn, document.getElementById('welcomeSkipBtn'), welcomeSheet.querySelector('.sheet-p')].forEach(function(e) { if (e) e.hidden = on; });
    welcomeSheet.querySelector('.welcome-h').textContent = on ? 'Pick a username' : 'Welcome to Orbit';
    setStatusText(welcomeStatus, '', '');
    if (on) setTimeout(function() { document.getElementById('welcomeHandleInput').focus(); }, 250);
  }
  document.getElementById('welcomeHandleSave').addEventListener('click', function() {
    var btn = this, v = document.getElementById('welcomeHandleInput').value;
    btn.disabled = true; setStatusText(welcomeStatus, 'Saving…', '');
    window.NotesinoProfile.claimHandle(v).then(function(h) { welcomeHandleMode(false); closeSheets(); showToast('You are @' + h); })
      .catch(function(err) { setStatusText(welcomeStatus, err.message, 'error'); }).then(function() { btn.disabled = false; });
  });
  document.getElementById('welcomeHandleInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('welcomeHandleSave').click(); });
  document.getElementById('welcomeHandleLater').addEventListener('click', function() { welcomeHandleMode(false); closeSheets(); });

  var accountSheet = document.getElementById('accountSheet');
  var accountStatus = document.getElementById('accountStatus');
  var accOpen = function(t) { return function() { var d = accountSheet.querySelector('.ns-sec[data-t="' + t + '"]'); if (d) { d.open = true; setTimeout(function() { d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50); } }; };
  var accShort = function(id) { var t = nsTxt(id); return !t || /^(not |nepripoj)/i.test(t) ? 'Connect' : /^(connected|pripojen)/i.test(t) ? 'Connected' : t; };
  var ACC_LAYOUT = {
    key: 'account',
    pull: ['#accountStatus', '#accountOutBtn'],
    hero: [
      { icon: 'cloud', label: 'Sync', color: '#0ea5e9', value: function() { return nsChecked('setCloudSync') ? (nsTxt('accountSyncStatus') || 'On') : 'Off'; }, on: function() { return nsChecked('setCloudSync'); }, go: accOpen('Sync between devices') },
      { icon: 'calOk', label: 'Google', color: '#4285f4', value: function() { return accShort('accountCalStatus'); }, on: function() { return accShort('accountCalStatus') === 'Connected'; }, go: accOpen('Google Calendar') },
      { icon: 'apple', label: 'Apple', color: '#475569', value: function() { return accShort('appleCalStatus'); }, on: function() { return accShort('appleCalStatus') === 'Connected'; }, go: accOpen('Apple Calendar') },
      { icon: 'widget', label: 'Widgets', color: '#f59e0b', value: function() { return 'Set up'; }, go: accOpen('Widgets') }
    ],
    cards: {
      'Google Calendar': { icon: 'calOk', color: '#4285f4', sum: function() { return nsTxt('accountCalStatus'); } },
      'Apple Calendar': { icon: 'apple', color: '#475569', sum: function() { return nsTxt('appleCalStatus'); } },
      'Sync between devices': { icon: 'cloud', color: '#0ea5e9', title: 'Sync between devices', sum: function() { return nsChecked('setCloudSync') ? nsTxt('accountSyncStatus') : 'Off'; } },
      'Widgets': { icon: 'widget', color: '#f59e0b', title: 'Widgets', sum: function() { return 'Lock Screen and Home Screen'; } },
      'Privacy and safety': { icon: 'shield', color: '#10b981', sum: function() { return 'Devices, sign out everywhere, delete account'; } }
    }
  };
  function openAccount() {
    if (!loadUser()) { openWelcome(); return; }
    refreshAccountUi();
    setStatusText(accountStatus, '', '');
    gPrepare(userRelay()).catch(function() {});
    prepareWidgetCode().catch(function() {});
    prepareWidgetScript().catch(function() {});
    widgetLinkEdu().then(function(st) { widgetEduState = st; widgetEduNote(st); });
    prepareWidgetCode().then(function() { widgetPushSnapshot(true); }).catch(function() {});
    nsCardify(accountSheet, ACC_LAYOUT);
    var ob = document.getElementById('accountOutBtn'); if (ob && !ob.__ic) { ob.__ic = 1; ob.innerHTML = nsIco('logout', 18) + '<span>Sign out</span>'; ob.classList.add('ns-out'); }
    openSheet(accountSheet);
  }
  document.getElementById('avatarBtn').addEventListener('click', openAccount);
  document.getElementById('meTab').addEventListener('click', openAccount);
  document.getElementById('moreAccountBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); openAccount(); });
  document.getElementById('setAccountBtn').addEventListener('click', openAccount);
  document.getElementById('accountCalBtn').addEventListener('click', function() {
    setStatusText(accountStatus, 'Connecting to Google Calendar…', '');
    gcalLoad(true).then(function() {
      var u = loadUser(); if (u) { u.calendar = true; saveUser(u); }
      refreshAccountUi(); setStatusText(accountStatus, 'Calendar connected.', 'ok');
    }).catch(function(err) { setStatusText(accountStatus, err.message, 'error'); });
  });
  document.getElementById('accountOutBtn').addEventListener('click', function() {
    var u = loadUser();
    if (u) fetch(u.relayUrl + '/me/logout', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token } }).catch(function() {});
    try { if (gAccess.token && window.google) google.accounts.oauth2.revoke(gAccess.token, function() {}); } catch (e) {}
    gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear();
    try { localStorage.removeItem(WIDGET_CODE_KEY); } catch (e) {}
    saveUser(null); refreshAccountUi(); closeSheets();
  });


  function accountLocalSignOut() {
    try { if (gAccess.token && window.google) google.accounts.oauth2.revoke(gAccess.token, function() {}); } catch (e) {}
    gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear();
    try { localStorage.removeItem(WIDGET_CODE_KEY); } catch (e) {}
    saveUser(null); refreshAccountUi(); closeSheets();
  }
  async function accountPost(path, body) {
    var u = loadUser(); if (!u) throw new Error('Not signed in.');
    var r = await fetch(u.relayUrl + path, { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    var d = await r.json().catch(function() { return null; });
    if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
  }
  document.getElementById('accountOutAllBtn').addEventListener('click', function() {
    if (!window.confirm('Sign out on every device, this one included? Your notes stay on each device; you can sign in again any time.')) return;
    accountPost('/me/logout-all').then(function() { accountLocalSignOut(); showToast('Signed out on all devices.'); }).catch(function(e) { setStatusText(document.getElementById('accountStatus'), e.message, 'error'); });
  });
  document.getElementById('accountDeleteBtn').addEventListener('click', function() {
    if (!window.confirm('Delete your Orbit account? Everything stored online for it is removed: synced notes, reminders, settings, your profile, username and friends. Notes on this device stay here.')) return;
    if (!window.confirm('This cannot be undone. Delete the account now?')) return;
    accountPost('/me/delete', { confirm: 'DELETE' }).then(function() { accountLocalSignOut(); showToast('Your account was deleted. Notes on this device stay here.'); }).catch(function(e) { setStatusText(document.getElementById('accountStatus'), e.message, 'error'); });
  });

  /* ---------- Multiflow ----------
     Opened inside the Multiflow app (served at notesino.localhost:<port> and framed by
     localhost:<port>), Notesino takes its sign-in and profile from Multiflow: Multiflow
     connects Google once and hands over the relay token, name, picture, pronouns and bio.
     Google sign-in, sign-out and the name/picture/about fields are hidden here; EduPage,
     calendar, banners and effects stay in Notesino. Standalone Notesino is unchanged. */
  var MF = (function() {
    var embedded = false, origins = [];
    try {
      embedded = window.parent !== window && /\.localhost$/i.test(location.hostname);
      var port = location.port ? ':' + location.port : '';
      origins = ['http://localhost' + port, 'http://127.0.0.1' + port];
    } catch (e) {}
    return { embedded: embedded, origins: origins, on: false, session: null };
  })();
  window.NotesinoMF = MF;
  if (MF.embedded) document.documentElement.classList.add('in-multiflow');
  function mfAsk(type) { if (!MF.embedded) return; MF.origins.forEach(function(o) { try { window.parent.postMessage({ type: type }, o); } catch (e) {} }); }
  function mfSig(s) { s = s || ''; var a = 0; for (var i = 0; i < s.length; i++) a = (a * 31 + s.charCodeAt(i)) | 0; return s.length + ':' + (a >>> 0).toString(36); }
  function mfApply(s) {
    var first = !MF.on; MF.on = true; MF.session = s;
    var u = loadUser(), n = s.notesino;
    if (n && n.token && /^https:\/\//.test(n.relayUrl || '')) {
      if (!u || u.token !== n.token) {
        saveUser({ relayUrl: n.relayUrl, token: n.token, profile: n.account, calendar: !!n.offline, gOff: !!n.offline, mf: true });
        try { localStorage.setItem(EDU_RELAY_HINT_KEY, n.relayUrl); localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {}
        var c = consentLocal();
        if (c && c.current) setTimeout(consentPush, 300);
        else setTimeout(function() { askConsent(function() { consentPush().then(function() { if (window.NotesinoSyncSoon) window.NotesinoSyncSoon(); }); }); }, 900);
        setTimeout(afterSignIn, 0);
        if (n.offline) gcalLoad(false).catch(function() {});
      } else if (u.profile && n.account) { u.profile = Object.assign({}, u.profile, n.account); saveUser(u); }
    } else if (u && u.mf) {
      /* Google was disconnected in Multiflow: sign out here too (notes on this device stay) */
      gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear(); saveUser(null);
    }
    /* the profile: name, pronouns, about and picture come from Multiflow */
    var p = xpProf(), mp = s.profile || {}, m = xpMedia();
    p.name = String(mp.displayName || mp.username || '').slice(0, 40);
    p.pronouns = String(mp.pronouns || '').slice(0, 24);
    p.bio = String(mp.bio || '').slice(0, 300);
    if (/^data:image\/(webp|png|jpeg);base64,/.test(mp.avatar || '') && mp.avatar.length < 150000) {
      if (m.mfSig !== mfSig(mp.avatar)) { m.avatar = mp.avatar; m.mfSig = mfSig(mp.avatar); delete m.dirtyA; xpSetMedia(m); }
    } else if (m.mfSig) { delete m.avatar; delete m.mfSig; xpSetMedia(m); p.av = 0; }
    if (/^#[0-9a-f]{6}$/i.test(mp.accent || '') && first && (!p.theme || p.theme[0] === '#7c3aed')) p.theme = [mp.accent, p.theme && p.theme[1] || '#1e1b4b'];
    saveSettings();
    var u2 = loadUser();
    if (u2 && !p.okHandle) fetch(u2.relayUrl + '/me/profile', { headers: { Authorization: 'Bearer ' + u2.token } }).then(function(r) { return r.json(); }).then(function(d) {
      if (d && d.ok && d.profile && d.profile.handle) { p.okHandle = p.handle = d.profile.handle; if (d.profile.since) p.since = d.profile.since; saveSettings(); meTabLabel(); }
    }).catch(function() {});
    refreshAccountUi();
    if (xpSheet && xpSheet.classList.contains('open')) xpRender();
    var ws = document.getElementById('welcomeSheet'); if (ws && ws.classList.contains('open') && loadUser()) closeSheets();
  }
  if (MF.embedded) {
    window.addEventListener('message', function(e) {
      if (e.source !== window.parent || MF.origins.indexOf(e.origin) === -1) return;
      var d = e.data; if (!d || typeof d !== 'object' || d.type !== 'mf:session' || d.v !== 1) return;
      try { mfApply(d); } catch (err) { console.error('Multiflow hand-off', err); }
    });
    mfAsk('mf:hello');
  }

  /* ---------- Widget code ----------
     A widget gets its own token from the relay (so it can be revoked and never
     signs a phone out). The code is fetched ahead of the tap, because iPhones
     only allow copying straight from the tap itself. */
  var WIDGET_CODE_KEY = 'notesino_widget_code_v1';
  function widgetCodeCached() { try { return localStorage.getItem(WIDGET_CODE_KEY) || ''; } catch (e) { return ''; } }
  function prepareWidgetCode() {
    var u = loadUser();
    if (!u || widgetCodeCached()) return Promise.resolve(widgetCodeCached());
    return fetch(u.relayUrl + '/me/widget-token', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function(r) { return r.json(); }).then(function(d) {
        if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
        var code = btoa(JSON.stringify({ r: u.relayUrl, t: d.token, k: 'user' }));
        try { localStorage.setItem(WIDGET_CODE_KEY, code); } catch (e) {}
        return code;
      });
  }
  function showWidgetCode(code, copied) {
    var out = document.getElementById('widgetCodeOut');
    var st = document.getElementById('widgetCodeStatus');
    st.textContent = copied ? 'Copied. Paste it in Scriptable.' : 'Select the code below and copy it.';
    out.value = code; out.hidden = copied;
    if (!copied) { out.focus(); out.select(); }
  }

  /* keep the widget's copy up to date: whenever the timetable, colours or dashboard change */
  var WSNAP_KEY = 'notesino_widget_snap_sent_v1', wsnapTimer = null;
  function widgetPushSnapshot(force) {
    var u = loadUser(); if (!u || !window.NotesinoWidgetSnapshot) return Promise.resolve(false);
    if (!force && !widgetCodeCached()) return Promise.resolve(false); // no widget set up on any device yet
    var snap; try { snap = window.NotesinoWidgetSnapshot(); } catch (e) { return Promise.resolve(false); }
    var body = JSON.stringify({ snap: snap }), h = 0;
    for (var i = 0; i < body.length; i++) h = (h * 31 + body.charCodeAt(i)) | 0;
    var sig = String(h) + ':' + body.length + ':' + new Date().toDateString();
    try { if (!force && localStorage.getItem(WSNAP_KEY) === sig) return Promise.resolve(true); } catch (e) {}
    return fetch(u.relayUrl + '/me/widget-data', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: body })
      .then(function(r) { return r.json(); }).then(function(d) { if (d && d.ok) { try { localStorage.setItem(WSNAP_KEY, sig); } catch (e) {} return true; } return false; }).catch(function() { return false; });
  }
  function widgetPushSoon() { clearTimeout(wsnapTimer); wsnapTimer = setTimeout(function() { widgetPushSnapshot(false); }, 3000); }
  setInterval(function() { if (!document.hidden) widgetPushSnapshot(false); }, 60000);
  document.addEventListener('visibilitychange', function() { if (document.hidden) widgetPushSnapshot(false); });
  setTimeout(function() { widgetPushSnapshot(false); }, 6000);
  window.NotesinoWidgetPushSoon = widgetPushSoon;
  /* the whole Scriptable script with your code already inside: copy, paste in Scriptable, done */
  var WIDGET_SCRIPT_URL = /^https?:/.test(location.protocol) ? new URL('scriptable-widget/Notesino%20Timetable.js', location.href).href : 'https://tomas217chriastel-cyber.github.io/Notesino/scriptable-widget/Notesino%20Timetable.js';
  var widgetScriptSrc = null, widgetScriptLoading = null;
  function prepareWidgetScript() {
    if (widgetScriptSrc) return Promise.resolve(widgetScriptSrc);
    if (!widgetScriptLoading) widgetScriptLoading = fetch(WIDGET_SCRIPT_URL, { cache: 'no-cache' }).then(function(r) { if (!r.ok) throw new Error('Could not load the widget script.'); return r.text(); }).then(function(t) { if (t.indexOf('const PRESET_CODE = "";') === -1) throw new Error('The widget script looks wrong. Try again later.'); widgetScriptSrc = t; return t; }).catch(function(e) { widgetScriptLoading = null; throw e; });
    return widgetScriptLoading;
  }
  /* the widget reads your timetable from your account, so make sure EduPage is linked to it
     (normally only "Sync between devices" does this) */
  function widgetLinkEdu() {
    var u = loadUser(), conn = typeof loadEduConn === 'function' ? loadEduConn() : null;
    if (!u) return Promise.resolve('signed-out');
    if (!conn || !conn.token) return Promise.resolve('no-edupage');
    var h = { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' };
    return fetch(u.relayUrl + '/me/edupage', { headers: h }).then(function(r) { return r.json(); }).then(function(st) {
      if (st && st.linked) return 'linked';
      return fetch(u.relayUrl + '/me/edupage/link', { method: 'POST', headers: h, body: JSON.stringify({ eduToken: conn.token }) }).then(function(r) { return r.json(); }).then(function(d) { return d && d.ok ? 'linked' : 'failed'; });
    }).catch(function() { return 'failed'; });
  }
  var widgetEduState = '';
  function widgetEduNote(st) {
    var el = document.getElementById('widgetScriptStatus'); if (!el) return;
    if (st === 'no-edupage') el.textContent = 'Connect EduPage first (Settings → EduPage), or the widget has no timetable to show.';
  }
  function widgetScriptWith(code, src) { return src.replace('const PRESET_CODE = "";', 'const PRESET_CODE = "' + String(code).replace(/[^A-Za-z0-9+/=]/g, '') + '";'); }
  function showWidgetScript(text, copied) {
    var st = document.getElementById('widgetScriptStatus'), out = document.getElementById('widgetScriptOut');
    st.textContent = (copied ? 'Copied. In Scriptable tap +, paste, name it Orbit.' : 'Select all the text below, copy it, and paste it in Scriptable.') + (widgetEduState === 'no-edupage' ? ' Connect EduPage too, so it can show your timetable.' : '');
    out.value = text; out.hidden = copied;
    if (!copied) { out.focus(); out.select(); }
  }
  document.getElementById('widgetScriptBtn').addEventListener('click', function() {
    var st = document.getElementById('widgetScriptStatus');
    var code = widgetCodeCached();
    /* ready: copy straight away, inside the tap (iPhone only allows copying then) */
    if (code && widgetScriptSrc) {
      var text = widgetScriptWith(code, widgetScriptSrc);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function() { showWidgetScript(text, true); }, function() { showWidgetScript(text, false); });
      else showWidgetScript(text, false);
      return;
    }
    st.textContent = 'Getting your widget script…';
    var both = Promise.all([prepareWidgetCode(), prepareWidgetScript()]).then(function(r) { return widgetScriptWith(r[0], r[1]); });
    /* still loading: Safari can copy a text that arrives a moment later */
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try {
        navigator.clipboard.write([new ClipboardItem({ 'text/plain': both.then(function(t) { return new Blob([t], { type: 'text/plain' }); }) })])
          .then(function() { both.then(function(t) { showWidgetScript(t, true); }); }, function() { both.then(function(t) { showWidgetScript(t, false); }); });
        both.catch(function(err) { st.textContent = err.message; });
        return;
      } catch (e) {}
    }
    both.then(function(t) { showWidgetScript(t, false); }).catch(function(err) { st.textContent = err.message; });
  });
  document.getElementById('widgetCodeBtn').addEventListener('click', function() {
    var code = widgetCodeCached();
    if (code) {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function() { showWidgetCode(code, true); }, function() { showWidgetCode(code, false); });
      else showWidgetCode(code, false);
      return;
    }
    document.getElementById('widgetCodeStatus').textContent = 'Getting your code…';
    prepareWidgetCode().then(function(c) { showWidgetCode(c, false); }).catch(function(err) { document.getElementById('widgetCodeStatus').textContent = err.message; });
  });

  /* ----- Calendar ----- */
  async function gcalToken(interactive) {
    if (gAccess.token && Date.now() < gAccess.exp) return gAccess.token;
    var u = loadUser();
    if (u && u.token && u.gOff) {
      var j = null;
      try { var rr = await fetch(u.relayUrl + '/me/google/token', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token } }); j = await rr.json().catch(function() { return null; }); }
      catch (e) { if (!interactive) throw new Error('You are offline. The calendar refreshes when you are back.'); }
      if (j && j.ok && j.accessToken) { gSetAccess(j.accessToken, j.expiresIn); return gAccess.token; }
      if (j && (j.step === 'google-offline-revoked' || j.step === 'google-offline-none')) { u.gOff = false; saveUser(u); }
    }
    if (!gReady) throw new Error('Google is not ready yet. Try again in a moment.');
    if (interactive && gOffline && gCode && u && u.token) {
      var c = await gRequestCode();
      var res = await fetch(u.relayUrl + '/me/google/code', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c.code }) });
      var d = await res.json().catch(function() { return null; });
      if (!d || !d.ok) throw new Error((d && d.error) || 'Google did not connect.');
      gSetAccess(d.accessToken, d.expiresIn);
      u = loadUser(); if (u) { u.gOff = !!d.offline; saveUser(u); }
      return gAccess.token;
    }
    await gRequestToken(interactive ? '' : 'none');
    return gAccess.token;
  }
  async function gcalApi(path, opts, interactive) {
    var tok = await gcalToken(interactive);
    var res = await fetch('https://www.googleapis.com/calendar/v3' + path, Object.assign({}, opts, { headers: Object.assign({ 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' }, (opts && opts.headers) || {}) }));
    if (res.status === 401) { gSetAccess('', 0); throw new Error('Google asked you to sign in again.'); }
    var data = await res.json().catch(function() { return {}; });
    if (!res.ok) throw new Error((data.error && data.error.message) || ('Calendar error ' + res.status));
    return data;
  }
  /* people see a plain sentence, never a programming error */
  function gcalErrText(e) { return !e || e instanceof ReferenceError || e instanceof TypeError || !e.message ? 'Google Calendar is not available right now.' : e.message; }
  async function gcalLoad(interactive) {
    if (!gReady) { try { await gPrepare(userRelay()); } catch (e) { gcalState.error = gcalErrText(e); renderGcal(); throw e; } }
    try {
      var now = new Date(), until = new Date(Date.now() + 14 * 86400000);
      var data = await gcalApi('/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=' + encodeURIComponent(now.toISOString()) + '&timeMax=' + encodeURIComponent(until.toISOString()), {}, interactive);
      gcalState = { events: data.items || [], error: '' };
      calCacheSave('g', gcalState.events);
    } catch (err) { gcalState.error = gcalErrText(err); renderGcal(); throw err; }
    renderGcal();
  }
  function renderGcal() {
    var u = loadUser();
    renderCalInto(document.getElementById('gcalList'), gcalState, !!(u && u.calendar), 'Google', true);
  }
  function renderCalInto(list, calState, on, label, canFix) {
    if (!list) return;
    list.textContent = '';
    if (!on) return;
    if (calState.events === null) {
      var b = document.createElement('div'); b.className = 'gcal-empty';
      b.textContent = calState.error || 'Loading…';
      list.appendChild(b);
      /* load it on its own the first time it is shown */
      if (!calState.error && !calState.auto) { calState.auto = true; setTimeout(function() { if (label === 'Google') gcalLoad(false).catch(function() {}); else acalLoad(); }, 50); }
      return;
    }
    if (calState.error) { var er = document.createElement('div'); er.className = 'gcal-empty'; er.textContent = calState.error; list.appendChild(er); }
    if (!calState.events.length) { var e0 = document.createElement('div'); e0.className = 'gcal-empty'; e0.textContent = 'Nothing in the next two weeks'; list.appendChild(e0); return; }
    /* A repeating event comes back as one entry per day; show it once, with
       how often it repeats, so a daily "Zinc" is a single line. */
    var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var groups = [], byKey = {};
    calState.events.forEach(function(ev) {
      var s0 = ev.start && (ev.start.dateTime || ev.start.date);
      var d = s0 ? new Date(s0) : null;
      if (!d) return;
      var key = ev.recurringEventId || null;
      if (key && byKey[key]) { byKey[key].days[d.getDay()] = true; byKey[key].count++; return; }
      /* the very same event added more than once collapses into one line */
      var dupKey = key ? null : 'dup:' + (ev.summary || '') + '|' + s0;
      if (dupKey && byKey[dupKey]) { byKey[dupKey].copies.push(ev); return; }
      var g = { ev: ev, d: d, timed: !!ev.start.dateTime, repeats: !!key, days: {}, count: 1, copies: [ev] };
      g.days[d.getDay()] = true;
      if (key) byKey[key] = g; else byKey[dupKey] = g;
      groups.push(g);
    });
    groups.sort(function(a, b) { return a.d - b.d; });
    var dupes = groups.filter(function(g) { return !g.repeats && g.copies.length > 1 && g.copies.every(function(c) { return /^Added from (Orbit|Notesino)$/.test(c.description || ''); }); }).map(function(g) { return g.copies; });
    groups.forEach(function(g) {
      var row = document.createElement('div'); row.className = 'gcal-ev';
      var d = g.d, t = g.timed ? icsPad(d.getHours()) + ':' + icsPad(d.getMinutes()) : '';
      var label;
      if (g.repeats && g.count > 1) {
        var n = Object.keys(g.days).length;
        var wk = [1, 2, 3, 4, 5].every(function(x) { return g.days[x]; }) && !g.days[0] && !g.days[6];
        var every = n === 7 ? 'Every day' : wk ? 'Every weekday' : 'Every ' + Object.keys(g.days).map(Number).sort(function(a, b) { return ((a + 6) % 7) - ((b + 6) % 7); }).map(function(x) { return DOW[x]; }).join(', ');
        label = every + (t ? ' ' + t : '');
      } else {
        label = DOW[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.' + (t ? ' ' + t : '');
      }
      var when = document.createElement('span'); when.className = 'gcal-when'; when.textContent = label;
      var title = document.createElement('span'); title.className = 'gcal-title'; title.textContent = g.ev.summary || '(no title)';
      if (!g.repeats && g.copies.length > 1) { var badge = document.createElement('span'); badge.className = 'gcal-dup'; badge.textContent = '×' + g.copies.length; badge.title = 'This event is in your calendar ' + g.copies.length + ' times'; title.appendChild(badge); }
      row.appendChild(when); row.appendChild(title); list.appendChild(row);
    });
    if (canFix) gcalDupes = dupes;
    var extra = canFix ? gcalDupes.reduce(function(n, c) { return n + c.length - 1; }, 0) : 0;
    if (extra) {
      var fix = document.createElement('button'); fix.type = 'button'; fix.className = 'tt-btn gcal-fix';
      fix.textContent = 'Remove ' + extra + ' extra cop' + (extra === 1 ? 'y' : 'ies');
      fix.addEventListener('click', function() {
        if (!window.confirm('Delete ' + extra + ' duplicate event' + (extra === 1 ? '' : 's') + ' from your Google Calendar? One copy of each stays. Only events added by Orbit are touched.')) return;
        fix.disabled = true; fix.textContent = 'Removing…';
        window.NotesinoCalendar.removeDuplicates().then(function(n) { showToast('Removed ' + n + ' duplicate' + (n === 1 ? '' : 's')); }).catch(function(err) { showToast(err.message); });
      });
      list.appendChild(fix);
    }
  }
  document.getElementById('gcalRefreshBtn').addEventListener('click', function() {
    gcalLoad(true).catch(function() {});
  });

  /* Used by the Reminders list: put a reminder straight into Google Calendar. */
  window.NotesinoCalendar = {
    connected: function() { return !!calWhere(); },
    where: calWhere,
    insert: async function(rem) {
      var where = calWhere(), okA = null, okG = null;
      if (where === 'apple' || where === 'both') { try { okA = await acalInsert(rem); } catch (err) { okA = false; showToast('Apple Calendar: ' + err.message); } }
      if (where === 'google' || where === 'both') okG = await this.insertGoogle(rem);
      return !!(okA || okG);
    },
    insertGoogle: async function(rem) {
      /* Safe to tap twice: one request at a time per reminder, and the event
         id is derived from the reminder, so Google refuses a second copy. */
      if (gcalInflight[rem.id]) return gcalInflight[rem.id];
      var run = (async function() {
        var tz = 'UTC'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) {}
        var start = new Date(rem.start), end = new Date(rem.allDay ? rem.start + 86400000 : rem.start + (rem.rrule ? 15 : (rem.duration || 60)) * 60000);
        var ymd = function(d) { return d.getFullYear() + '-' + icsPad(d.getMonth() + 1) + '-' + icsPad(d.getDate()); };
        var body = { id: gcalEventId(rem), summary: rem.title, description: 'Added from Orbit', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 10 }] } };
        if (rem.allDay) { body.start = { date: ymd(start) }; body.end = { date: ymd(end) }; }
        else { body.start = { dateTime: start.toISOString(), timeZone: tz }; body.end = { dateTime: end.toISOString(), timeZone: tz }; }
        try {
          try { await gcalApi('/calendars/primary/events', { method: 'POST', body: JSON.stringify(body) }, true); }
          catch (err) {
            if (!/already exists|identifier/i.test(err.message)) throw err;
            /* it is already in the calendar (or was deleted there): make sure it is back and up to date */
            var patch = Object.assign({}, body); delete patch.id; patch.status = 'confirmed';
            await gcalApi('/calendars/primary/events/' + body.id, { method: 'PATCH', body: JSON.stringify(patch) }, true);
          }
          gcalLoad(false).catch(function() {});
          return true;
        } catch (err) { showToast(err.message); return false; }
      })();
      gcalInflight[rem.id] = run;
      run.then(function() { delete gcalInflight[rem.id]; }, function() { delete gcalInflight[rem.id]; });
      return run;
    },
    /* Copies of one Notesino-made event (same title and time) -- for tidying up. */
    removeDuplicates: async function() {
      var removed = 0;
      for (var i = 0; i < gcalDupes.length; i++) {
        for (var j = 1; j < gcalDupes[i].length; j++) {
          await gcalApi('/calendars/primary/events/' + gcalDupes[i][j].id, { method: 'DELETE' }, true).catch(function() {});
          removed++;
        }
      }
      await gcalLoad(false).catch(function() {});
      return removed;
    }
  };
  var gcalInflight = {};
  var gcalDupes = [];

  /* ----- Apple Calendar (through the relay, which talks to iCloud) ----- */
  var acalState = { events: null, error: '' }, acalChecked = false;
  (function() { var c = calCacheGet(); if (c.g && loadUser() && gcalState.events === null) gcalState = { events: c.g.events, error: '', auto: true }; if (c.a && acalState.events === null) acalState = { events: c.a.events, error: '', auto: true }; })();
  function acalInfo() { var u = loadUser(); return u && u.apple && u.apple.connected ? u.apple : null; }
  function calWhere() { var u = loadUser(), g = !!(u && u.calendar), a = !!acalInfo(); if (!g) return a ? 'apple' : ''; if (!a) return 'google'; return (u.calWhere === 'google' || u.calWhere === 'both') ? u.calWhere : 'apple'; }
  async function acalApi(path, body) {
    var u = loadUser(); if (!u) throw new Error('Sign in first.');
    var res = await fetch(u.relayUrl + path, { method: body ? 'POST' : 'GET', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var d = await res.json().catch(function() { return null; });
    if (!res.ok || !d || d.ok === false) { var e = new Error((d && d.error) || 'The relay did not answer.'); e.step = d && d.step; if (e.step === 'apple-auth' && path !== '/me/apple/connect') acalNeedsReconnect(); throw e; }
    return d;
  }
  /* 1.99: Apple stopped accepting the saved app-specific password (revoked, or the Apple ID password changed) */
  function acalNeedsReconnect() { var u = loadUser(); if (u && u.apple && u.apple.connected && !u.apple.needsReconnect) { u.apple.needsReconnect = true; saveUser(u); try { renderAcalAccount(); } catch (e) {} } }
  function acalStore(d) {
    var u = loadUser(); if (!u) return;
    if (d && d.connected) u.apple = { connected: true, appleId: d.appleId, calendars: d.calendars || [], target: d.target };
    else { delete u.apple; try { var cc = calCacheGet(); delete cc.a; localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(cc)); } catch (e) {} }
    saveUser(u);
  }
  function acalToEvent(ev) {
    var ms = ev.floating ? ev.start + new Date(ev.start).getTimezoneOffset() * 60000 : ev.start;
    return { summary: ev.summary, start: ev.allDay && ev.date ? { date: ev.date + 'T00:00:00' } : { dateTime: new Date(ms).toISOString() }, recurringEventId: ev.recurringEventId || undefined, description: ev.notesino ? 'Added from Orbit' : '' };
  }
  async function acalLoad() {
    try { var d = await acalApi('/me/apple/events?days=14'); acalState = { events: (d.events || []).map(acalToEvent), error: d.failed ? 'Some calendars could not be read.' : '' }; calCacheSave('a', acalState.events); }
    catch (e) {
      acalState.error = e.message;
      if (e.step === 'apple-not-connected') { acalStore(null); refreshAccountUi(); }
    }
    renderAcal();
  }
  function renderAcal() { renderCalInto(document.getElementById('acalList'), acalState || { events: null, error: '' }, !!acalInfo(), 'Apple', false); }
  function renderAcalAccount() {
    var a = acalInfo(), btn = document.getElementById('appleCalBtn');
    document.getElementById('appleCalStatus').textContent = a ? (a.needsReconnect ? 'Needs a new password · ' : 'Connected · ') + a.appleId : 'Not connected';
    btn.textContent = a ? (a.needsReconnect ? 'Reconnect' : 'Disconnect') : 'Connect';
    document.getElementById('appleCalTestRow').hidden = !a;
    if (!a) document.getElementById('appleCalSteps').hidden = true;
    var tr = document.getElementById('appleCalTargetRow'), sel = document.getElementById('appleCalTarget');
    tr.hidden = !(a && a.calendars && a.calendars.length > 1);
    if (a) {
      sel.textContent = '';
      (a.calendars || []).forEach(function(c) { var o = document.createElement('option'); o.value = c.href; o.textContent = c.name; if (c.href === a.target) o.selected = true; sel.appendChild(o); });
    }
    var u = loadUser(), both = !!(a && u && u.calendar);
    document.getElementById('calWhereRow').hidden = !both;
    if (both) document.getElementById('calWhere').value = calWhere();
    document.getElementById('acalBlock').hidden = !a;
    renderAcal();
    /* another device may have connected it: ask the relay once */
    if (u && !a && acalChecked !== u.token) { acalChecked = u.token; acalApi('/me/apple').then(function(d) { if (d.connected) { acalStore(d); renderAcalAccount(); } }).catch(function() {}); }
  }
  var appleCalSheet = document.getElementById('appleCalSheet');
  document.getElementById('appleCalBtn').addEventListener('click', function() {
    if (acalInfo() && !acalInfo().needsReconnect) {
      if (!window.confirm('Disconnect Apple Calendar? Orbit deletes the saved app-specific password. Events it already added stay in your calendar.')) return;
      acalApi('/me/apple/disconnect', {}).catch(function() {}).then(function() { acalStore(null); acalState = { events: null, error: '' }; refreshAccountUi(); setStatusText(accountStatus, 'Apple Calendar disconnected.', 'ok'); });
      return;
    }
    setStatusText(document.getElementById('appleCalMsg'), '', '');
    document.getElementById('appleCalPw').value = '';
    openSheet(appleCalSheet);
    setTimeout(function() { var i = document.getElementById('appleCalId'); if (!i.value) i.focus(); }, 300);
  });
  document.getElementById('appleCalConnect').addEventListener('click', function() {
    var btn = this, msg = document.getElementById('appleCalMsg');
    var id = document.getElementById('appleCalId').value.trim(), pw = document.getElementById('appleCalPw').value.trim();
    if (!id || !pw) { setStatusText(msg, 'Fill in both fields.', 'error'); return; }
    btn.disabled = true; setStatusText(msg, 'Connecting to iCloud…', '');
    acalApi('/me/apple/connect', { appleId: id, password: pw }).then(function(d) {
      acalStore(d);
      var u = loadUser(); if (u && u.calendar) { u.calWhere = 'apple'; saveUser(u); }
      document.getElementById('appleCalPw').value = '';
      acalLoad(); refreshAccountUi(); nsCardify(accountSheet, ACC_LAYOUT); openSheet(accountSheet);
      setStatusText(accountStatus, 'Apple Calendar connected.', 'ok');
    }).catch(function(e) { setStatusText(msg, e.message, 'error'); }).then(function() { btn.disabled = false; });
  });
  document.getElementById('appleCalPw').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('appleCalConnect').click(); });
  document.getElementById('appleCalTarget').addEventListener('change', function() {
    var href = this.value;
    acalApi('/me/apple', { target: href }).then(function(d) { acalStore(d); showToast('Reminders now go to ' + ((d.calendars || []).filter(function(c) { return c.href === href; })[0] || {}).name); }).catch(function(e) { showToast(e.message); renderAcalAccount(); });
  });
  /* 1.99: Test connection: sign in, find calendars, write, read back, delete; every step shows for itself */
  var ACAL_STEPS = [['login', 'Sign in to iCloud'], ['calendars', 'Find your calendars'], ['write', 'Write a test event'], ['read', 'Read it back'], ['delete', 'Delete the test event']];
  document.getElementById('appleCalTestBtn').addEventListener('click', function() {
    var btn = this, list = document.getElementById('appleCalSteps'); btn.disabled = true; list.hidden = false; list.textContent = '';
    var rows = {};
    ACAL_STEPS.forEach(function(x) { var li = document.createElement('li'); li.className = 'ac-step'; li.dataset.state = 'wait'; var ic = document.createElement('span'); ic.className = 'ac-st-ic'; var tx = document.createElement('span'); tx.className = 'ac-st-tx'; tx.textContent = NS_I18N.t(x[1]); li.appendChild(ic); li.appendChild(tx); list.appendChild(li); rows[x[0]] = li; });
    acalApi('/me/apple/test', {}).then(function(d) {
      d.steps.forEach(function(st) {
        var li = rows[st.key]; if (!li) return; li.dataset.state = st.ok === true ? 'ok' : st.ok === false ? 'bad' : 'skip';
        if (st.ok === false) { var er = document.createElement('small'); er.className = 'ac-st-er'; er.textContent = NS_I18N.t(st.error || 'Something went wrong.'); li.querySelector('.ac-st-tx').appendChild(er); }
      });
      if (d.passed) showToast('Apple Calendar works');
      else if (d.revoked) acalNeedsReconnect();
    }).catch(function(e) {
      ACAL_STEPS.forEach(function(x, i) { rows[x[0]].dataset.state = i === 0 ? 'bad' : 'skip'; });
      var er = document.createElement('small'); er.className = 'ac-st-er'; er.textContent = NS_I18N.t(e.message || 'The relay did not answer.'); rows.login.querySelector('.ac-st-tx').appendChild(er);
    }).then(function() { btn.disabled = false; });
  });
  document.getElementById('calWhere').addEventListener('change', function() { var u = loadUser(); if (u) { u.calWhere = this.value; saveUser(u); } });
  document.getElementById('acalRefreshBtn').addEventListener('click', function() { acalLoad(); });
  /* both calendars refresh by themselves: on start, when the app comes back to the front,
     and every 15 minutes, never with a sign-in popup */
  var calAutoAt = 0;
  function calAutoRefresh(force) {
    if (!navigator.onLine || (!force && Date.now() - calAutoAt < 60000)) return;
    calAutoAt = Date.now();
    var u = loadUser();
    if (u && u.calendar && ((gAccess.token && Date.now() < gAccess.exp) || u.gOff)) gcalLoad(false).catch(function() {});
    if (acalInfo()) acalLoad();
  }
  setTimeout(function() { calAutoRefresh(true); }, 2500);
  setInterval(function() { if (!document.hidden) calAutoRefresh(true); }, 15 * 60000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) calAutoRefresh(false); });
  window.addEventListener('online', function() { calAutoRefresh(true); });
  async function acalInsert(rem) {
    var start = rem.start, end = rem.allDay ? rem.start + 86400000 : rem.start + (rem.rrule ? 15 : (rem.duration || 60)) * 60000;
    await acalApi('/me/apple/event', { id: gcalEventId(rem), title: rem.title, start: start, end: end, allDay: !!rem.allDay, tzOffset: new Date(start).getTimezoneOffset(), alarm: 10 });
    acalLoad();
    return true;
  }
  /* Google event ids may only use 0-9 and a-v (base32hex), 5+ characters. */
  function gcalEventId(rem) {
    var str = rem.id + '|' + rem.start, h1 = 5381, h2 = 52711;
    for (var i = 0; i < str.length; i++) { h1 = ((h1 << 5) + h1 + str.charCodeAt(i)) | 0; h2 = ((h2 << 5) ^ h2 ^ str.charCodeAt(i)) | 0; }
    return 'ns' + (h1 >>> 0).toString(32) + (h2 >>> 0).toString(32) + (str.length).toString(32);
  }

  refreshAccountUi();
  if (loadUser()) setTimeout(function() { gPrepare(userRelay()).catch(function() {}); }, 1500);
  /* getting started, the language question and What's new (1.5) */
  setTimeout(function() { if (window.NotesinoOnboard) window.NotesinoOnboard.start(); }, 900);

  function eduDelay(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

  /* a small QR code maker (byte mode, error correction M, versions 1-10),
     following the QR spec as laid out in Nayuki's reference implementation */
  function nsQr(text) {
    var bytes = Array.prototype.slice.call(new TextEncoder().encode(text));
    var ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLK = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
    function rawMods(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; } return r; }
    function dataCw(v) { return Math.floor(rawMods(v) / 8) - ECC[v] * BLK[v]; }
    var ver = 1; while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + bytes.length * 8 > dataCw(ver) * 8) ver++;
    if (ver > 10) return null;
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(function(b) { put(b, 8); });
    var cap = dataCw(ver) * 8;
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = []; for (var i = 0; i < bits.length; i += 8) { var v8 = 0; for (var k = 0; k < 8; k++) v8 = (v8 << 1) | bits[i + k]; data.push(v8); }
    function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
    function divisor(deg) { var r = []; for (var i = 0; i < deg - 1; i++) r.push(0); r.push(1); var root = 1; for (var i2 = 0; i2 < deg; i2++) { for (var j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 0x02); } return r; }
    function rem(d, dv) { var r = dv.map(function() { return 0; }); d.forEach(function(b) { var f = b ^ r.shift(); r.push(0); dv.forEach(function(c, i) { r[i] ^= mul(c, f); }); }); return r; }
    var nb = BLK[ver], eccLen = ECC[ver], raw = Math.floor(rawMods(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb);
    var dv = divisor(eccLen), blocks = [];
    for (var b = 0, at = 0; b < nb; b++) { var dat = data.slice(at, at + shortLen - eccLen + (b < nShort ? 0 : 1)); at += dat.length; var e = rem(dat, dv); if (b < nShort) dat.push(0); blocks.push(dat.concat(e)); }
    var all = []; for (var i3 = 0; i3 < blocks[0].length; i3++) blocks.forEach(function(bl, j) { if (i3 !== shortLen - eccLen || j >= nShort) all.push(bl[i3]); });
    var size = ver * 4 + 17, mods = [], fn = [];
    for (var y = 0; y < size; y++) { mods.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, d) { mods[y][x] = d; fn[y][x] = true; }
    for (var t = 0; t < size; t++) { setF(6, t, t % 2 === 0); setF(t, 6, t % 2 === 0); }
    function finder(cx, cy) { for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy; if (xx >= 0 && xx < size && yy >= 0 && yy < size) setF(xx, yy, dist !== 2 && dist !== 4); } }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver > 1) {
      var na = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, pos = [6];
      for (var p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
      pos.forEach(function(ay, ii) { pos.forEach(function(ax, jj) { if ((ii === 0 && jj === 0) || (ii === 0 && jj === pos.length - 1) || (ii === pos.length - 1 && jj === 0)) return; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }); });
    }
    function drawFormat(mask) {
      var d = (0 << 3) | mask, r = d; for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var fb = ((d << 10) | r) ^ 0x5412, bit = function(i) { return ((fb >>> i) & 1) !== 0; };
      for (var i1 = 0; i1 <= 5; i1++) setF(8, i1, bit(i1));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (var i2 = 9; i2 < 15; i2++) setF(14 - i2, 8, bit(i2));
      for (var i3 = 0; i3 < 8; i3++) setF(size - 1 - i3, 8, bit(i3));
      for (var i4 = 8; i4 < 15; i4++) setF(8, size - 15 + i4, bit(i4));
      setF(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) { var r7 = ver; for (var i7 = 0; i7 < 12; i7++) r7 = (r7 << 1) ^ ((r7 >>> 11) * 0x1F25); var vb = (ver << 12) | r7; for (var i8 = 0; i8 < 18; i8++) { var bt = ((vb >>> i8) & 1) !== 0, a = size - 11 + i8 % 3, c = Math.floor(i8 / 3); setF(a, c, bt); setF(c, a, bt); } }
    var bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j2 = 0; j2 < 2; j2++) {
        var x = right - j2, up = ((right + 1) & 2) === 0, yy2 = up ? size - 1 - vert : vert;
        if (!fn[yy2][x] && bi < all.length * 8) { mods[yy2][x] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
      }
    }
    for (var yy3 = 0; yy3 < size; yy3++) for (var xx3 = 0; xx3 < size; xx3++) if (!fn[yy3][xx3] && (xx3 + yy3) % 2 === 0) mods[yy3][xx3] = !mods[yy3][xx3];
    return { size: size, mods: mods };
  }
  function nsQrSvg(text) {
    var q = nsQr(text); if (!q) return '';
    var d = '', n = q.size + 8;
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.mods[y][x]) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + n + '" height="' + n + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  /* 1.75: sign in by scanning a QR code with the EduPage app (no password needed) */
  var eduQrState = { id: '', timer: 0, started: 0, gen: 0 };
  var eduQrView = document.getElementById('eduQrView'), eduQrBox = document.getElementById('eduQrBox'), eduQrStatus = document.getElementById('eduQrStatus');
  var eduQrNew = document.getElementById('eduQrNew'), eduQrApp = document.getElementById('eduQrApp');
  function eduQrStop() { clearTimeout(eduQrState.timer); eduQrState.gen++; eduQrState.id = ''; }
  function eduQrShow(on) {
    if (!eduQrView) return;
    eduQrView.hidden = !on;
    if (!on) eduQrStop();
    refreshEduSheet();
  }
  function eduQrRelay() { return sanitizeRelayUrl(edupageRelayInput.value) || eduKnownRelay(); }
  async function eduQrStart() {
    eduQrStop(); var gen = eduQrState.gen;
    eduQrNew.hidden = true; eduQrApp.hidden = true; eduQrBox.className = 'edu-qr-box wait'; eduQrBox.innerHTML = '';
    eduQrStatus.className = 'sheet-status'; eduQrStatus.textContent = '';
    try {
      var res = await fetch(eduQrRelay() + '/qr/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subdomain: edupageSubdomainInput.value.trim().toLowerCase() }) });
      var data = await res.json().catch(function() { return null; });
      if (gen !== eduQrState.gen) return;
      if (!res.ok || !data || !data.ok) throw Object.assign(new Error((data && data.error) || 'The relay answered with an error.'), { step: data && data.step });
      eduQrBox.className = 'edu-qr-box'; eduQrBox.innerHTML = nsQrSvg(data.qr);
      eduQrApp.href = data.qr; eduQrApp.hidden = false;
      eduQrStatus.textContent = 'Waiting for the EduPage app…';
      eduQrState.id = data.id; eduQrState.started = Date.now();
      eduQrState.timer = setTimeout(function() { eduQrPoll(gen); }, 2000);
    } catch (e) {
      if (gen !== eduQrState.gen) return;
      eduQrBox.className = 'edu-qr-box'; eduQrStatus.className = 'sheet-status error'; eduQrStatus.textContent = e.step === 'qr-unavailable' ? 'EduPage does not offer QR sign-in for this school right now.' : eduErrorText(e); eduQrNew.hidden = false;
    }
  }
  async function eduQrPoll(gen) {
    if (gen !== eduQrState.gen || !eduQrState.id) return;
    if (!ttEdupageSheet.classList.contains('open') || eduQrView.hidden) { eduQrStop(); return; }
    if (Date.now() - eduQrState.started > 5 * 60 * 1000) { eduQrExpired('This QR code has expired. Show a new one.'); return; }
    var data = null, res = null;
    try {
      res = await fetch(eduQrRelay() + '/qr/poll', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: eduQrState.id, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), label: 'QR' }) });
      data = await res.json().catch(function() { return null; });
    } catch (e) {}
    if (gen !== eduQrState.gen) return;
    if (data && data.ok && data.token) {
      eduQrStop(); eduQrBox.className = 'edu-qr-box done'; eduQrBox.textContent = '✓'; eduQrApp.hidden = true;
      eduQrStatus.className = 'sheet-status ok'; eduQrStatus.textContent = 'Signed in. Fetching your timetable…';
      await eduFinishConnect(eduQrRelay(), data, data.subdomain, data.username, eduQrStatus);
      return;
    }
    if (data && data.ok === false && data.step === 'qr-expired') { eduQrExpired(data.error); return; }
    eduQrState.timer = setTimeout(function() { eduQrPoll(gen); }, 2000);
  }
  function eduQrExpired(msg) {
    eduQrStop(); eduQrBox.classList.add('old'); eduQrApp.hidden = true;
    eduQrStatus.className = 'sheet-status error'; eduQrStatus.textContent = msg || 'This QR code has expired. Show a new one.'; eduQrNew.hidden = false;
  }
  document.getElementById('eduQrBtn').addEventListener('click', function() { eduQrShow(true); eduQrStart(); });
  eduQrNew.addEventListener('click', eduQrStart);
  document.getElementById('eduQrBack').addEventListener('click', function() { eduQrShow(false); });
  window.NotesinoEduQr = function() { eduRelogin = !!loadEduConn(); openSheet(ttEdupageSheet); eduQrShow(true); eduQrStart(); };

  /* after either sign-in: keep the device token, wait for the first timetable, show it */
  async function eduFinishConnect(relayUrl, data, subdomain, username, statusEl) {
    eduRelogin = false;
    saveEduConn({ relayUrl: relayUrl, token: data.token, subdomain: subdomain, username: username, connectedAt: Date.now() });
    try { localStorage.setItem(EDU_RELAY_HINT_KEY, relayUrl); } catch (err) {}
    saveEduMeta({ subdomain: subdomain, username: username });
    refreshSyncChip('busy');
    statusEl.textContent = 'Connected. Fetching your timetable…';
    var ready = null;
    for (var i = 0; i < 20 && !ready; i++) {
      await eduDelay(i === 0 ? 1200 : 2500);
      try { var t = await eduApi('/timetable'); if (!t.pending) ready = t; } catch (e) {}
    }
    eduQrShow(false);
    refreshEduSheet();
    if (!ready) {
      eduSyncStatus.textContent = 'Still fetching — it will appear here shortly.';
      refreshSyncChip();
      return;
    }
    eduBusy = false;
    await eduSync('cache');
    closeSheets();
  }

  edupageConnectBtn.closest('form').addEventListener('submit', async function(e) {
    e.preventDefault();
    var hIn = document.getElementById('eduHandleInput');
    if (hIn && !document.getElementById('eduHandleRow').hidden && hIn.value.trim() && window.NotesinoProfile) {
      window.NotesinoProfile.claimHandle(hIn.value).then(function(h) { document.getElementById('eduHandleRow').hidden = true; showToast('You are @' + h); }).catch(function(err) { showToast('Username: ' + err.message); });
    }
    var relayUrl = sanitizeRelayUrl(edupageRelayInput.value);
    var subdomain = edupageSubdomainInput.value.trim().toLowerCase();
    var username = edupageUsernameInput.value.trim();
    var password = edupagePasswordInput.value;
    if (!relayUrl) { document.getElementById('eduRelayRow').style.display = 'block'; }
    if (!relayUrl || !subdomain || !username || !password) {
      eduConnectStatus.textContent = !relayUrl ? 'Enter the relay URL.' : 'Enter your school subdomain, username and password.';
      eduConnectStatus.className = 'sheet-status error';
      return;
    }
    edupageConnectBtn.disabled = true;
    eduConnectStatus.className = 'sheet-status';
    eduConnectStatus.textContent = 'Logging in to EduPage…';
    try {
      var res = await fetch(relayUrl + '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subdomain: subdomain, username: username, password: password, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') })
      });
      var data = await res.json().catch(function() { return null; });
      if (!res.ok || !data || data.ok === false) {
        var ex = new Error((data && data.error) || ('The relay answered with an error (' + res.status + ').'));
        ex.step = data && data.step;
        throw ex;
      }
      edupagePasswordInput.value = '';
      await eduFinishConnect(relayUrl, data, subdomain, username, eduConnectStatus);
    } catch (err) {
      eduConnectStatus.textContent = eduErrorText(err);
      eduConnectStatus.className = 'sheet-status error';
      refreshSyncChip();
    } finally {
      edupageConnectBtn.disabled = false;
    }
  });

  edupageSyncBtn.addEventListener('click', function() { eduSync('refresh'); });
  document.getElementById('eduCopyWidgetBtn').addEventListener('click', function() {
    var conn = loadEduConn();
    if (!conn) return;
    var code = (typeof widgetCodeCached === 'function' && widgetCodeCached()) || btoa(JSON.stringify({ r: conn.relayUrl, t: conn.token }));
    function done(ok) {
      eduSyncStatus.textContent = ok ? 'Widget code copied.' : 'Could not copy automatically -- select the code below and copy it.';
      eduSyncStatus.className = 'sheet-status' + (ok ? ' ok' : ' error');
      if (!ok) eduDiag.textContent = code;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function() { done(true); }, function() { done(false); });
    else done(false);
  });
  edupageDisconnectBtn.addEventListener('click', async function() {
    try { await eduApi('/auth/logout', { method: 'POST', body: {} }); } catch (err) {}
    clearEduConn();
    saveEduMeta({});
    showSyncNote('');
    refreshSyncChip();
    refreshEduSheet();
  });
  function eduSetThisWeek(letter) {
    if (!eduLastWeeks) return;
    var w1 = parseLocalDate(eduLastWeeks.w1);
    timetable.rotation.anchorDate = isoDateLocal(letter === 'A' ? w1 : new Date(w1.getFullYear(), w1.getMonth(), w1.getDate() - 7));
    eduSync('cache');
  }
  eduThisWeekA.addEventListener('click', function() { eduSetThisWeek('A'); });
  eduThisWeekB.addEventListener('click', function() { eduSetThisWeek('B'); });

  ttSyncChip.addEventListener('click', function() {
    if (!loadEduConn()) { eduRelogin = false; eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet); return; }
    eduSync('refresh');
  });
  ttSyncNote.addEventListener('click', function(e) {
    if (e.target.closest('a')) return;
    if (e.target.closest('[data-relogin]')) { eduOpenRelogin(); return; }
    if (e.target.closest('[data-qr]')) { window.NotesinoEduQr(); return; }
    if (ttSyncNote.classList.contains('relogin')) return;
    eduSync('refresh');
  });
  ttEdupageBtn.addEventListener('click', function() { eduRelogin = false; eduQrShow(false); refreshEduSheet(); openSheet(ttEdupageSheet); });

  function eduInit() {
    refreshSyncChip();
    if (loadEduConn()) eduSync('cache');
    setInterval(function() { if (loadEduConn() && !document.hidden) eduSync('cache'); }, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', function() {
      var meta = loadEduMeta();
      if (!document.hidden && loadEduConn() && (!meta.updatedAt || Date.now() - meta.updatedAt > 5 * 60 * 1000)) eduSync('cache');
    });
  }

  var ICS_DAY_CODE = { Mon: 'MO', Tue: 'TU', Wed: 'WE', Thu: 'TH', Fri: 'FR', Sat: 'SA', Sun: 'SU' };

  function icsPad(n) { return n < 10 ? '0' + n : '' + n; }

  function icsDateTime(date, hh, mm) {
    return date.getFullYear() + icsPad(date.getMonth() + 1) + icsPad(date.getDate()) +
      'T' + icsPad(hh) + icsPad(mm) + '00';
  }

  function parseLocalDate(dateStr) {
    var parts = (dateStr || '').split('-');
    if (parts.length !== 3) return null;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function firstOccurrenceOnOrAfter(startDate, targetWeekday) {
    var d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    var diff = (targetWeekday - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + diff);
    return d;
  }

  function icsEscape(text) {
    return (text || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function generateICS() {
    var start = parseLocalDate(termSettings.startDate) || new Date();
    var end = parseLocalDate(termSettings.endDate);
    if (!end || end < start) {
      end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 16 * 7);
    }

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Notesino//Timetable//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Orbit Timetable'
    ];

    function emitEvent(week, dIdx, pIdx, jsWeekday, byDay, entry, period, firstDate, intervalWeeks) {
      var subjectText = entry && entry.subject ? stripTagsForSearch(entry.subject).trim() : '';
      if (!entry || entry.free || !subjectText) return;
      if (firstDate > end) return;

      var startParts = (period.start || '00:00').split(':');
      var endParts = (period.end || '00:00').split(':');
      var startHH = Number(startParts[0]) || 0, startMM = Number(startParts[1]) || 0;
      var endHH = Number(endParts[0]) || 0, endMM = Number(endParts[1]) || 0;

      var dtstart = icsDateTime(firstDate, startHH, startMM);
      var dtend = icsDateTime(firstDate, endHH, endMM);
      var untilDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      var until = icsDateTime(untilDate, startHH, startMM);

      var exdates = termSettings.exceptions
        .map(function(exc) { return parseLocalDate(exc.date); })
        .filter(function(d) {
          if (!d || d < start || d > end || d.getDay() !== jsWeekday) return false;
          return !week || weekLetterForDate(d) === week;
        })
        .map(function(d) { return icsDateTime(d, startHH, startMM); });

      var uidSuffix = week ? ('-' + week) : '';
      lines.push('BEGIN:VEVENT');
      lines.push('UID:tt-' + dIdx + '-' + pIdx + uidSuffix + '@notesino.local');
      lines.push('DTSTART:' + dtstart);
      lines.push('DTEND:' + dtend);
      lines.push('RRULE:FREQ=WEEKLY;INTERVAL=' + intervalWeeks + ';BYDAY=' + byDay + ';UNTIL=' + until);
      if (exdates.length) lines.push('EXDATE:' + exdates.join(','));
      lines.push('SUMMARY:' + icsEscape(subjectText));
      if (entry.room) lines.push('LOCATION:' + icsEscape(entry.room));
      if (entry.teacher) lines.push('DESCRIPTION:' + icsEscape('Teacher: ' + entry.teacher));
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + icsEscape(subjectText) + ' starts soon');
      lines.push('TRIGGER:-PT10M');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    }

    timetable.days.forEach(function(dayCode, dIdx) {
      var jsWeekday = JS_DAY_TO_CODE.indexOf(dayCode);
      if (jsWeekday === -1) return;
      var byDay = ICS_DAY_CODE[dayCode];
      if (!byDay) return;

      timetable.periods.forEach(function(period, pIdx) {
        var firstDateBase = firstOccurrenceOnOrAfter(start, jsWeekday);
        if (firstDateBase > end) return;

        if (!timetable.rotation.enabled) {
          var entry = timetable.cells[ttKey(dIdx, pIdx)];
          emitEvent(null, dIdx, pIdx, jsWeekday, byDay, entry, period, firstDateBase, 1);
          return;
        }

        ['A', 'B'].forEach(function(week) {
          var weekEntry = ttCellsForWeek(week)[ttKey(dIdx, pIdx)];
          if (!weekEntry) return;
          var firstDate = firstDateBase;
          if (weekLetterForDate(firstDate) !== week) {
            firstDate = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate() + 7);
          }
          emitEvent(week, dIdx, pIdx, jsWeekday, byDay, weekEntry, period, firstDate, 2);
        });
      });
    });

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  document.getElementById('downloadIcsBtn').addEventListener('click', function() {
    var ics = generateICS();
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'notesino-timetable.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    ttCalendarPanel.classList.remove('open');
  });

  /* ---------- Persistence (localStorage) ---------- */
  var STORAGE_KEY = 'claude_workspace_v2';
  var saveTimer = null;

  /* ---------- Undo / redo ----------
     Snapshot-based rather than tracking a "command" per mutation type —
     collectState()/applyState() already exist, are already proven (they're
     the same round-trip save/load and import/export already use), and a
     workspace is small enough that keeping ~50 JSON snapshots costs
     nothing worth optimizing for. lastSnapshotJSON is "the state as of the
     last checkpoint"; saveWorkspace() pushes it to the undo stack the
     first time it's called in a burst of changes (a pending debounce
     timer means we're still mid-burst), so rapid edits like typing
     coalesce into one undo step instead of one per keystroke. */
  var undoStack = [];
  var redoStack = [];
  var lastSnapshotJSON = null;
  var UNDO_LIMIT = 50;
  /* Every instance type's ResizeObserver fires once on its own, shortly
     after .observe() starts, to report its initial size — completely
     unrelated to the user doing anything, but its callback calls
     saveWorkspace() like any other content change. That's invisible
     during normal use (it just re-confirms the same size that was about
     to be saved anyway), but every clearWorkspaceUI()+applyState() bulk
     restore (undo, redo, import, remote sync, the initial page load)
     recreates every instance and its observer from scratch, so a whole
     wave of these "nothing really changed" saves lands a frame or two
     later — each one landing as its own undo checkpoint if left
     unguarded, which corrupts the very history undo/redo depend on
     (an undo click would silently consume one of these self-inflicted
     entries instead of actually undoing anything). This flag tells
     saveWorkspace() to keep persisting normally but skip the undo-stack
     bookkeeping while one of those restores (and its aftermath) is in
     flight; the double rAF gives the deferred observer callbacks a
     chance to land before it's lifted. */
  var isRestoringState = false;
  function withStateRestoreGuard(fn) {
    isRestoringState = true;
    fn();
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        isRestoringState = false;
      });
    });
  }

  function noteUndoCheckpoint(json) {
    lastSnapshotJSON = json;
  }

  window.NotesinoUndo = function() { performUndo(); };
  function performUndo() {
    if (!undoStack.length || lastSnapshotJSON === null) return;
    var prev = undoStack.pop();
    redoStack.push(lastSnapshotJSON);
    applyUndoRedoSnapshot(prev);
  }

  function performRedo() {
    if (!redoStack.length || lastSnapshotJSON === null) return;
    var next = redoStack.pop();
    undoStack.push(lastSnapshotJSON);
    applyUndoRedoSnapshot(next);
  }

  function applyUndoRedoSnapshot(json) {
    var state;
    try { state = JSON.parse(json); } catch (err) { return; }
    clearTimeout(saveTimer);
    saveTimer = null;
    withStateRestoreGuard(function() {
      clearWorkspaceUI();
      applyState(state);
      document.getElementById('hint').style.display = 'none';
    });
    lastSnapshotJSON = json;
    var ubase = window.NotesinoLiveBase ? window.NotesinoLiveBase(boardsManifest.activeBoardId) : null;
    try { localStorage.setItem(STORAGE_KEY, ubase ? JSON.stringify(Object.assign({}, state, { liveBase: ubase })) : json); } catch (err) {}
    pushToRoomIfActive(state);
    pushTimetableToNative();
    updateUndoRedoButtons();
  }

  function updateUndoRedoButtons() {
    var undoBtn = document.getElementById('undoBtn');
    var redoBtn = document.getElementById('redoBtn');
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
  }

  function collectNotesFrom(targetLayer) {
    return Array.prototype.map.call(targetLayer.querySelectorAll('.note:not(.sticky-canvas-card):not(.table-card):not(.checklist-card)'), function(n) {
      var b = n.querySelector('.note-text');
      var bgImg = n.style.backgroundImage;
      var bgMatch = bgImg && bgImg.match(/url\((['"]?)(.*?)\1\)/);
      var bgVideoEl = n.querySelector('.note-bg-video');
      var bgVideoSrc = (bgVideoEl && bgVideoEl.src && bgVideoEl.src.indexOf('data:') === 0) ? bgVideoEl.src : null;
      return {
        x: parseFloat(n.style.left) || 0,
        y: parseFloat(n.style.top) || 0,
        w: n.offsetWidth,
        h: n.offsetHeight,
        html: b ? b.innerHTML : '',
        color: n.querySelector('.note-dot').style.background,
        bg: bgMatch ? bgMatch[2] : null,
        bgVideo: bgVideoSrc,
        pinned: n.classList.contains('pinned'),
        linkId: n.dataset.linkId
      };
    });
  }

  function collectStickyCanvasesFrom(targetLayer) {
    return Array.prototype.map.call(targetLayer.querySelectorAll('.sticky-canvas-card'), function(n) {
      return {
        x: parseFloat(n.style.left) || 0,
        y: parseFloat(n.style.top) || 0,
        w: n.offsetWidth,
        h: n.offsetHeight,
        color: n.querySelector('.note-dot').style.background,
        drawing: n.__getDrawing ? n.__getDrawing() : null,
        linkId: n.dataset.linkId
      };
    });
  }

  function collectTablesFrom(targetLayer) {
    return Array.prototype.map.call(targetLayer.querySelectorAll('.table-card'), function(n) {
      var tData = n.__getTableData ? n.__getTableData() : { rows: 3, cols: 3, grid: [] };
      return {
        x: parseFloat(n.style.left) || 0,
        y: parseFloat(n.style.top) || 0,
        w: n.offsetWidth,
        h: n.offsetHeight,
        color: n.querySelector('.note-dot').style.background,
        rows: tData.rows,
        cols: tData.cols,
        grid: tData.grid,
        linkId: n.dataset.linkId
      };
    });
  }

  function collectChecklistsFrom(targetLayer) {
    return Array.prototype.map.call(targetLayer.querySelectorAll('.checklist-card'), function(n) {
      var items = n.__getChecklistItems ? n.__getChecklistItems() : [];
      return {
        x: parseFloat(n.style.left) || 0,
        y: parseFloat(n.style.top) || 0,
        w: n.offsetWidth,
        h: n.offsetHeight,
        color: n.querySelector('.note-dot').style.background,
        items: items,
        linkId: n.dataset.linkId
      };
    });
  }

  function collectTextLinesFrom(targetLayer) {
    var out = [];
    Array.prototype.forEach.call(targetLayer.children, function(wrap) {
      if (!wrap.__isTextLine) return;
      var el = wrap.querySelector('.text-line');
      var scale = parseFloat(getComputedStyle(wrap).getPropertyValue('--tl-scale')) || 1;
      /* Only persist explicit pixel dimensions for legacy manually-sized
         instances — everything else auto-fits its (scaled) text, and
         saving its current offsetWidth/offsetHeight here would force it
         back into fixed-size mode on the very next reload, undoing that. */
      var isManual = wrap.classList.contains('tl-manual-size');
      out.push({
        x: parseFloat(wrap.style.left) || 0,
        y: parseFloat(wrap.style.top) || 0,
        w: isManual ? wrap.offsetWidth : undefined,
        h: isManual ? wrap.offsetHeight : undefined,
        scale: scale,
        html: el ? el.innerHTML : '',
        linkId: wrap.dataset.linkId
      });
    });
    return out;
  }

  function collectImages() {
    return Array.prototype.map.call(layer.querySelectorAll('.free-image'), function(fi) {
      var o = { x: parseFloat(fi.style.left) || 0, y: parseFloat(fi.style.top) || 0, w: fi.offsetWidth, h: fi.offsetHeight, linkId: fi.dataset.linkId };
      if (fi.dataset.ph) o.ph = fi.dataset.ph; else o.src = fi.querySelector('img').src;
      var r = btRot(fi); if (r) o.rot = r;
      return o;
    });
  }
  function collectState() {
    var notes = collectNotesFrom(layer);
    var stickyCanvases = collectStickyCanvasesFrom(layer);
    var textLines = collectTextLinesFrom(layer);
    var tables = collectTablesFrom(layer);
    var checklists = collectChecklistsFrom(layer);

    var images = collectImages();

    var folders = collectFolders();
    var videos = Array.prototype.map.call(layer.querySelectorAll('.free-video'), function(fv) {
      return {
        x: parseFloat(fv.style.left) || 0,
        y: parseFloat(fv.style.top) || 0,
        w: fv.offsetWidth,
        h: fv.offsetHeight,
        src: fv.querySelector('video').src,
        linkId: fv.dataset.linkId
      };
    });


    var subjectsOut = subjects.map(function(s) {
      return { id: s.id, name: s.name, color: s.color, note: s.note || '', quickNote: subjectQuickNotes[s.id] || '' };
    });

    return {
      notes: notes,
      stickyCanvases: stickyCanvases,
      textLines: textLines,
      tables: tables,
      checklists: checklists,
      images: images,
      videos: videos,
      folders: folders,
      /* retired features: whatever an older version saved is kept as it was */
      voiceMemos: legacyState.voiceMemos,
      fileAttachments: legacyState.fileAttachments,
      workspaceBg: legacyState.workspaceBg,
      workspaceBgVideo: legacyState.workspaceBgVideo,
      subjects: subjectsOut,
      activeSubjectId: activeSubjectId,
      connections: legacyState.connections,
      timetable: timetable,
      termSettings: termSettings
    };
  }

  function flushSaveWorkspace() {
    saveTimer = null;
    if (window.__notesinoLoadFailed) return;
    var state = collectState();
    var json = JSON.stringify(state);
    noteUndoCheckpoint(json);
    var base = window.NotesinoLiveBase ? window.NotesinoLiveBase(boardsManifest.activeBoardId) : null;
    try {
      localStorage.setItem(STORAGE_KEY, base ? json.slice(0, -1) + ',"liveBase":' + JSON.stringify(base) + '}' : json);
    } catch (err) {}
    pushToRoomIfActive(state);
    pushTimetableToNative();
    maybeTakeAutosaveSnapshot(json);
    if (window.NotesinoSyncSoon) window.NotesinoSyncSoon();
  }

  function saveWorkspace() {
    /* First call in a new burst (no debounce already pending) — the
       checkpoint still reflects "before this change", which is exactly
       what undo should step back to. */
    if (!saveTimer && lastSnapshotJSON !== null && !isRestoringState) {
      undoStack.push(lastSnapshotJSON);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      redoStack = [];
      updateUndoRedoButtons();
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSaveWorkspace, 200);
  }

  /* Manual "Save Now" — writes immediately instead of waiting out the
     200ms autosave debounce. Doesn't touch the undo stack itself (that
     already happened, if anything changed, the moment saveWorkspace()
     was first called for this burst); this only decides *when* the
     write to localStorage happens. */
  function saveWorkspaceNow() {
    clearTimeout(saveTimer);
    flushSaveWorkspace();
  }

  /* ---------- Autosave snapshots ----------
     A rotating history of full workspace states, independent of the undo
     stack (which lives only in memory and is gone the moment the tab
     reloads) — the safety net for "I closed this yesterday and need to
     get back to how it looked before today's changes", which undo can't
     reach across a reload. Snapshots only every SNAPSHOT_INTERVAL_MS
     apart and capped at SNAPSHOT_LIMIT entries, since each one is a full
     copy of the workspace — images/videos included — and localStorage
     has a real, fairly small quota that the *regular* save absolutely
     has to keep fitting in. */
  var SNAPSHOTS_KEY = 'claude_workspace_snapshots_v1';
  var SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;
  var SNAPSHOT_LIMIT = 6;
  var lastSnapshotTakenAt = Date.now();

  function loadSnapshots() {
    try {
      var raw = localStorage.getItem(SNAPSHOTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) { return []; }
  }

  function maybeTakeAutosaveSnapshot(json) {
    var now = Date.now();
    if (now - lastSnapshotTakenAt < SNAPSHOT_INTERVAL_MS) return;
    lastSnapshotTakenAt = now;
    var list = loadSnapshots();
    list.push({ t: now, json: json });
    if (list.length > SNAPSHOT_LIMIT) list = list.slice(list.length - SNAPSHOT_LIMIT);
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
    } catch (err) {
      /* Quota trouble — drop the oldest snapshot and try once more. A
         failed autosave snapshot must never risk the regular save. */
      try {
        list.shift();
        localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
      } catch (err2) {}
    }
  }

  function relativeTimeLabel(ts) {
    var diffSec = Math.round((Date.now() - ts) / 1000);
    if (diffSec < 60) return 'Just now';
    var diffMin = Math.round(diffSec / 60);
    if (diffMin < 60) return diffMin + ' minute' + (diffMin === 1 ? '' : 's') + ' ago';
    var diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return diffHr + ' hour' + (diffHr === 1 ? '' : 's') + ' ago';
    var diffDay = Math.round(diffHr / 24);
    return diffDay + ' day' + (diffDay === 1 ? '' : 's') + ' ago';
  }

  function renderSnapshotsList() {
    var list = loadSnapshots();
    var container = document.getElementById('snapshotsList');
    var divider = document.getElementById('snapshotsDivider');
    var label = document.getElementById('snapshotsLabel');
    container.innerHTML = '';
    var hasAny = list.length > 0;
    divider.style.display = hasAny ? 'block' : 'none';
    label.style.display = hasAny ? 'block' : 'none';
    /* Most recent first. */
    list.slice().reverse().forEach(function(entry) {
      var btn = document.createElement('button');
      btn.className = 'add-menu-item';
      btn.textContent = relativeTimeLabel(entry.t);
      btn.addEventListener('click', function() {
        moreMenu.classList.remove('open');
        var ok = window.confirm(
          'Restore the workspace as it looked ' + relativeTimeLabel(entry.t).toLowerCase() +
          '? This replaces everything currently here (you can still undo it with Ctrl+Z right after).'
        );
        if (!ok) return;
        var state;
        try { state = JSON.parse(entry.json); } catch (err) { return; }
        /* Deliberately NOT wrapped in withStateRestoreGuard — restoring a
           snapshot is a real, undoable user action (like import), so this
           should register a normal undo checkpoint. saveWorkspace() runs
           synchronously right after, which starts its debounce timer
           before any recreated instance's ResizeObserver can fire its
           own (harmless but unrelated) first callback. */
        clearWorkspaceUI();
        applyState(state);
        document.getElementById('hint').style.display = 'none';
        saveWorkspace();
      });
      container.appendChild(btn);
    });
  }

  var legacyState = {};
  function clearWorkspaceUI() {
    layer.querySelectorAll('.note, .free-image, .free-video, .folder-card').forEach(function(el) {
      if (el.__cleanupListeners) el.__cleanupListeners();
      el.remove();
    });
    Array.prototype.forEach.call(layer.children, function(el) {
      if (el.__isTextLine) {
        if (el.__cleanupListeners) el.__cleanupListeners();
        el.remove();
      }
    });
    deselectAllTextLines();
    subjects = [];
    subjectQuickNotes = {};
    activeSubjectId = null;
    legacyState = {};
    timetable = defaultTimetable();
    termSettings = defaultTermSettings();
  }

  function applyState(state) {
    if (!state) return false;

    legacyState = { voiceMemos: state.voiceMemos, fileAttachments: state.fileAttachments, workspaceBg: state.workspaceBg, workspaceBgVideo: state.workspaceBgVideo, connections: state.connections };

    try { nbLoad(state); } catch (err) { if (window.console) console.error('Orbit: notebook load failed', err); NB.pages = NB.pages || []; NB.blocks = NB.blocks || []; }

    if (state.subjects && state.subjects.length) {
      subjects = state.subjects.map(function(s) { return { id: s.id, name: s.name, color: s.color, note: s.note || '' }; });
      state.subjects.forEach(function(s) {
        if (s.quickNote) subjectQuickNotes[s.id] = s.quickNote;
      });
    }
    if (state.activeSubjectId) {
      activeSubjectId = state.activeSubjectId;
    }


    timetable = normalizeTimetable(state.timetable);
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    termSettings = normalizeTermSettings(state.termSettings);

    return !!(NB.pages.length || (state.subjects && state.subjects.length));
  }

  function loadWorkspace() {
    var raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      return false;
    }
    if (!raw) return false;
    var state;
    try {
      state = JSON.parse(raw);
    } catch (err) {
      return false;
    }
    return applyState(state);
  }

  /* ---------- Multiple named boards ----------
     Each board is a full, independent workspace (its own notes, tables,
     subjects, timetable, connections -- everything collectState() covers).
     Rather than restructure collectState()/applyState()/saveWorkspace() to
     be board-aware, the ACTIVE board's data always simply IS whatever
     lives at STORAGE_KEY, exactly as before this feature existed --
     autosave, undo, snapshots, export/import and room sync all keep
     working completely unchanged. Switching boards just swaps what's
     sitting at STORAGE_KEY: the outgoing board's current state is frozen
     into its own claude_workspace_board_<id>_v1 slot, and the incoming
     board's frozen state (or an empty one, for a board that's brand new)
     is copied into STORAGE_KEY and loaded the same way a page load would. */
  var boardSwitcherBtn = document.getElementById('boardSwitcherBtn');
  var boardSwitcherName = document.getElementById('boardSwitcherName');
  var boardSwitcherMenu = document.getElementById('boardSwitcherMenu');
  var boardList = document.getElementById('boardList');
  var newBoardBtn = document.getElementById('newBoardBtn');
  var boardModalOverlay = document.getElementById('boardModalOverlay');
  var boardModalTitle = document.getElementById('boardModalTitle');
  var boardModalInput = document.getElementById('boardModalInput');
  var boardModalCancel = document.getElementById('boardModalCancel');
  var boardModalCreate = document.getElementById('boardModalCreate');

  var BOARDS_KEY = 'claude_workspace_boards_v1';
  var boardsManifest = null; // { boards: [{id, name}], activeBoardId }

  function boardStorageKey(id) { return 'claude_workspace_board_' + id + '_v1'; }

  function loadBoardsManifest() {
    var raw;
    try { raw = localStorage.getItem(BOARDS_KEY); } catch (err) { raw = null; }
    var manifest = null;
    if (raw) {
      try { manifest = JSON.parse(raw); } catch (err) { manifest = null; }
    }
    if (!manifest || !Array.isArray(manifest.boards) || !manifest.boards.length) {
      /* First run, or an older version with no boards yet -- whatever is
         already sitting at STORAGE_KEY (if anything) becomes "My Board"
         in place, with nothing moved or rewritten. */
      manifest = { boards: [{ id: 'default', name: window.NS_I18N ? NS_I18N.t('My notes') : 'My notes' }], activeBoardId: 'default' };
    }
    if (!manifest.activeBoardId || !manifest.boards.some(function(b) { return b.id === manifest.activeBoardId; })) {
      manifest.activeBoardId = manifest.boards[0].id;
    }
    return manifest;
  }

  function saveBoardsManifest() {
    try { localStorage.setItem(BOARDS_KEY, JSON.stringify(boardsManifest)); } catch (err) {}
    if (typeof shareReconcileSoon === 'function') shareReconcileSoon(1500);
    if (window.NotesinoSyncSoon) window.NotesinoSyncSoon();
  }

  function activeBoard() {
    return boardsManifest.boards.filter(function(b) { return b.id === boardsManifest.activeBoardId; })[0] || boardsManifest.boards[0];
  }

  function renderBoardSwitcher() {
    var current = activeBoard();
    boardSwitcherName.textContent = current ? current.name : 'Board';
    boardList.innerHTML = '';
    boardsManifest.boards.forEach(function(b) {
      var item = document.createElement('div');
      item.className = 'board-item' + (b.id === boardsManifest.activeBoardId ? ' active' : '');
      item.setAttribute('role', 'group');
      item.setAttribute('aria-label', b.name);

      var name = document.createElement('button');
      name.className = 'board-item-name';
      name.textContent = b.name;
      item.appendChild(name);

      var renameBtn = document.createElement('button');
      renameBtn.className = 'board-item-rename';
      renameBtn.setAttribute('aria-label', 'Rename ' + b.name);
      renameBtn.title = 'Rename';
      renameBtn.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
      renameBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        openBoardModal('rename', b.id);
      });
      item.appendChild(renameBtn);

      var delBtn = document.createElement('button');
      delBtn.className = 'board-item-del';
      delBtn.setAttribute('aria-label', 'Delete ' + b.name);
      delBtn.title = 'Delete';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        deleteBoard(b.id);
      });
      item.appendChild(delBtn);

      name.addEventListener('click', function() {
        if (b.id !== boardsManifest.activeBoardId) switchToBoard(b.id);
        boardSwitcherMenu.classList.remove('open');
      });

      boardList.appendChild(item);
    });
  }

  function switchToBoard(id) {
    if (id === boardsManifest.activeBoardId) return;
    /* Freeze the outgoing board's current state into its own slot first. */
    flushSaveWorkspace();
    var outgoing = localStorage.getItem(STORAGE_KEY);
    if (outgoing) {
      try { localStorage.setItem(boardStorageKey(boardsManifest.activeBoardId), outgoing); } catch (err) {}
    }

    var incomingRaw = null;
    try { incomingRaw = localStorage.getItem(boardStorageKey(id)); } catch (err) {}
    var incomingState = {};
    if (incomingRaw) {
      try { incomingState = JSON.parse(incomingRaw) || {}; } catch (err) { incomingState = {}; }
    }
    if (window.NotesinoLiveBaseSet) window.NotesinoLiveBaseSet(id, incomingState.liveBase);
    /* A subject board always shows the timetable of the board you came from
       (so a fresh EduPage sync is never missing inside it). */
    var incomingBoard = boardsManifest.boards.filter(function(x) { return x.id === id; })[0];
    if (outgoing) {
      try {
        var out = JSON.parse(outgoing);
        if (out.timetable) { incomingState.timetable = out.timetable; incomingState.termSettings = out.termSettings; incomingState.subjects = out.subjects; }
      } catch (err) {}
    }

    boardsManifest.activeBoardId = id;
    withStateRestoreGuard(function() {
      clearWorkspaceUI();
      applyState(incomingState);
      renderTimetable();
    });

    saveBoardsManifest();
    renderBoardSwitcher();
    saveWorkspaceNow();
    document.getElementById('hint').style.display = 'none';
    if (typeof liveOnBoardChanged === 'function') liveOnBoardChanged();
  }

  var boardModalMode = 'create'; // 'create' | 'rename'
  var boardModalTargetId = null;

  function openBoardModal(mode, targetId) {
    boardModalMode = mode;
    boardModalTargetId = targetId || null;
    boardModalTitle.textContent = mode === 'rename' ? 'Rename notebook' : 'New notebook';
    boardModalCreate.textContent = mode === 'rename' ? 'Rename' : 'Create';
    boardModalInput.value = mode === 'rename'
      ? (boardsManifest.boards.filter(function(b) { return b.id === targetId; })[0] || {}).name || ''
      : '';
    boardModalOverlay.classList.add('show');
    setTimeout(function() { boardModalInput.focus(); boardModalInput.select(); }, 50);
  }

  function closeBoardModal() {
    boardModalOverlay.classList.remove('show');
  }

  function confirmBoardModal() {
    var name = boardModalInput.value.trim();
    if (!name) { boardModalInput.focus(); return; }
    if (boardModalMode === 'rename') {
      var b = boardsManifest.boards.filter(function(x) { return x.id === boardModalTargetId; })[0];
      if (b) { b.name = name; saveBoardsManifest(); renderBoardSwitcher(); }
    } else {
      var id = 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
      var nbNew = { id: id, name: name };
      if (window.__nbNewIn && (boardsManifest.folders || []).some(function(f) { return f.id === window.__nbNewIn; })) nbNew.folder = window.__nbNewIn;
      window.__nbNewIn = null;
      boardsManifest.boards.push(nbNew);
      saveBoardsManifest();
      renderBoardSwitcher();
      switchToBoard(id);
    }
    closeBoardModal();
  }

  /* the open notebook's latest typing is written first, so Undo brings back everything */
  function wasActiveFlushed(id) { if (id !== boardsManifest.activeBoardId) return false; try { saveWorkspaceNow(); } catch (e) {} return true; }
  function deleteBoard(id) {
    if (boardsManifest.boards.length <= 1) {
      window.alert('You need at least one board -- create another before deleting this one.');
      return;
    }
    var b = boardsManifest.boards.filter(function(x) { return x.id === id; })[0];
    /* no question: it goes at once, and Undo puts it back exactly */
    var keepRaw = null; try { keepRaw = localStorage.getItem(boardStorageKey(id)); } catch (err) {}
    var keepAt = boardsManifest.boards.indexOf(b), keepEntry = b ? JSON.parse(JSON.stringify(b)) : null;
    if (wasActiveFlushed(id)) { try { keepRaw = localStorage.getItem(boardStorageKey(id)); } catch (err) {} }
    if (keepEntry) setTimeout(function() {
      showToast('Deleted "' + keepEntry.name + '"', function() {
        if (boardsManifest.boards.some(function(x) { return x.id === keepEntry.id; })) return;
        try { if (keepRaw != null) localStorage.setItem(boardStorageKey(keepEntry.id), keepRaw); } catch (err) {}
        boardsManifest.boards.splice(Math.min(Math.max(keepAt, 0), boardsManifest.boards.length), 0, keepEntry);
        saveBoardsManifest(); renderBoardSwitcher();
        if (typeof window.NotesinoNbRefresh === 'function') window.NotesinoNbRefresh();
      });
    }, 0);

    var wasActive = id === boardsManifest.activeBoardId;
    boardsManifest.boards = boardsManifest.boards.filter(function(x) { return x.id !== id; });
    try { localStorage.removeItem(boardStorageKey(id)); } catch (err) {}

    if (wasActive) {
      var next = boardsManifest.boards[0];
      /* Nothing to freeze -- the board being deleted is going away, so
         just load the next one straight in. */
      boardsManifest.activeBoardId = next.id;
      saveBoardsManifest();
      var incomingRaw = null;
      try { incomingRaw = localStorage.getItem(boardStorageKey(next.id)); } catch (err) {}
      var incomingState = {};
      if (incomingRaw) {
        try { incomingState = JSON.parse(incomingRaw) || {}; } catch (err) { incomingState = {}; }
      }
      withStateRestoreGuard(function() {
        clearWorkspaceUI();
        applyState(incomingState);
        renderTimetable();
      });
      saveWorkspaceNow();
      if (typeof liveOnBoardChanged === 'function') liveOnBoardChanged();
    } else {
      saveBoardsManifest();
    }
    renderBoardSwitcher();
  }

  /* ---------- A lesson's notebook ----------
     "Open notebook" on a lesson opens that subject's notebook (made on the
     spot if it is not there yet). */
  function openSubjectBoard(name, color) {
    var slug = nbSlug(name);
    var b = boardsManifest.boards.filter(function(x) { return (x.subject && nbSlug(x.subject) === slug) || nbSlug(x.name) === slug; })[0];
    if (!b) {
      b = { id: 'nb_' + slug, name: name, subject: name };
      boardsManifest.boards.push(b);
      saveBoardsManifest();
      renderBoardSwitcher();
    }
    closeSheets();
    if (b.id !== boardsManifest.activeBoardId) switchToBoard(b.id);
    openSectionWindow('board');
    showToast(b.name + ' notebook');
  }

  function initBoards() {
    boardsManifest = loadBoardsManifest();
    saveBoardsManifest();
    renderBoardSwitcher();

    boardSwitcherBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      var wasOpen = boardSwitcherMenu.classList.contains('open');
      addMenu.classList.remove('open');
      moreMenu.classList.remove('open');
      boardSwitcherMenu.classList.toggle('open', !wasOpen);
      boardSwitcherBtn.setAttribute('aria-expanded', String(!wasOpen));
    });
    newBoardBtn.addEventListener('click', function() {
      boardSwitcherMenu.classList.remove('open');
      openBoardModal('create');
    });
    boardModalCancel.addEventListener('click', closeBoardModal);
    boardModalCreate.addEventListener('click', confirmBoardModal);
    boardModalOverlay.addEventListener('click', function(e) {
      if (e.target === boardModalOverlay) closeBoardModal();
    });
    boardModalInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); confirmBoardModal(); }
    });
  }

  /* ---------- Live shared boards ----------
     Share a board with friends and edit it together in real time.
     - The relay (a Cloudflare Durable Object, one per board) keeps the board and
       passes small per-item changes between everyone who is connected.
     - Every note / sticky board / text line / table / checklist is one item,
       keyed by its stable linkId; connections between items are one more item.
       Last change wins, so two people editing the very same item at the same
       instant is the only way to lose a change.
     - Your own workspace is never overwritten: joining a link creates a new
       board on your device and keeps it in sync.
     - Images, videos, voice memos and files are not shared in this version. */
  var LIVE_KINDS = [['pages', 'page'], ['blocks', 'block']];
  var live = { ws: null, roomId: null, boardId: null, you: null, sent: {}, peers: {}, cursors: {}, status: 'off', retry: 0, timer: null, ping: null, applying: 0, deferred: {}, lastCur: 0, title: '', mine: false };
  var SYNCED_KEY = function(boardId) { return 'notesino_live_synced_' + boardId + '_v1'; };

  var shareBtn = document.getElementById('shareBtn');
  var liveDot = document.getElementById('liveDot');
  var shareModalOverlay = document.getElementById('shareModalOverlay');
  var shareModalClose = document.getElementById('shareModalClose');
  var roomInactiveView = document.getElementById('roomInactiveView');
  var roomActiveView = document.getElementById('roomActiveView');
  var createRoomBtn = document.getElementById('createRoomBtn');
  var shareLinkInput = document.getElementById('myShareCode');
  var copyShareCodeBtn = document.getElementById('copyShareCode');
  var nativeShareBtn = document.getElementById('nativeShareBtn');
  var leaveRoomBtn = document.getElementById('leaveRoomBtn');
  var shareStatusMine = document.getElementById('shareStatusMine');
  var enterShareCodeInput = document.getElementById('enterShareCode');
  var pullShareCodeBtn = document.getElementById('pullShareCode');
  var shareStatusTheirs = document.getElementById('shareStatusTheirs');
  var presenceRow = document.getElementById('presenceRow');
  var shareSignedOut = document.getElementById('shareSignedOut');
  var shareSignedIn = document.getElementById('shareSignedIn');

  function setStatus(el, text, kind) { el.textContent = text; el.className = 'share-status' + (kind ? ' ' + kind : ''); }

  function liveRound(key, v) { return typeof v === 'number' ? Math.round(v * 10) / 10 : v; }
  function liveJson(obj) { return JSON.stringify(obj, liveRound); }
  function liveCollectKind(kind) {
    if (kind === 'note') return collectNotesFrom(layer);
    if (kind === 'sticky') return collectStickyCanvasesFrom(layer);
    if (kind === 'line') return collectTextLinesFrom(layer);
    if (kind === 'table') return collectTablesFrom(layer);
    if (kind === 'checklist') return collectChecklistsFrom(layer);
    if (kind === 'folder') return collectFolders();
    if (kind === 'image') return collectImages().filter(function(i) { return i.ph; });
    if (kind === 'page') return NB.pages.map(function(p) { return Object.assign({ linkId: p.id }, p); });
    if (kind === 'block') return NB.blocks.map(function(b) { return Object.assign({ linkId: b.id }, b); });
    return [];
  }
  function liveSnapshot(state) {
    var map = {};
    LIVE_KINDS.forEach(function(pair) {
      (state[pair[0]] || []).forEach(function(it) { var id = it && (it.linkId || it.id); if (id) map[id] = { k: pair[1], j: liveJson(it) }; });
    });
    return map;
  }
  function liveSend(obj) { if (live.ws && live.ws.readyState === 1) { live.ws.send(JSON.stringify(obj)); return true; } return false; }
  function liveBoard() { return boardsManifest && boardsManifest.boards.filter(function(b) { return b.id === live.boardId; })[0]; }

  function loadSyncedIds(boardId) { try { return JSON.parse(localStorage.getItem(SYNCED_KEY(boardId)) || '{}') || {}; } catch (e) { return {}; } }
  function saveSyncedIds(boardId, ids) { try { localStorage.setItem(SYNCED_KEY(boardId), JSON.stringify(ids)); } catch (e) {} }

  /* Offline editing. For every shared item we remember a fingerprint of how it
     looked the last time this device and the room agreed. On reconnecting that
     tells us who changed what while we were apart, so work done offline is
     sent up instead of being overwritten by the room's older copy. */
  function liveHash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + '.' + str.length.toString(36); }
  function liveCanon(d) { var c = Object.assign({}, d); delete c.linkId; return liveJson(c); }
  var liveBaseCache = {};
  function liveBaseOfJson(id, j) { var c = liveBaseCache[id]; if (c && c.j === j) return c.h; var h; try { h = liveHash(liveCanon(JSON.parse(j))); } catch (e) { h = 1; } liveBaseCache[id] = { j: j, h: h }; return h; }
  var liveBaseMem = {};
  /* the fingerprints stored inside a notebook's own saved copy (written in the same write) */
  function liveStoredBase(boardId) {
    if (Object.prototype.hasOwnProperty.call(liveBaseMem, boardId)) return liveBaseMem[boardId];
    var raw = null; try { raw = localStorage.getItem(boardId === boardsManifest.activeBoardId ? STORAGE_KEY : boardStorageKey(boardId)); } catch (e) {}
    var st = null; try { st = raw ? JSON.parse(raw) : null; } catch (e) {}
    return (liveBaseMem[boardId] = st && st.liveBase && typeof st.liveBase === 'object' ? st.liveBase : null);
  }
  /* what to store with the open notebook: the live view when connected, else what we had */
  function liveBaseForSave(boardId) {
    if (live.boardId === boardId && live.status === 'on' && live.sent) return (liveBaseMem[boardId] = liveBases(live.sent));
    return liveStoredBase(boardId);
  }
  window.NotesinoLiveBaseSet = function(boardId, base) { liveBaseMem[boardId] = base && typeof base === 'object' ? base : null; };
  window.NotesinoLiveBase = function(boardId) { var b = boardsManifest && boardsManifest.boards.filter(function(x) { return x.id === boardId; })[0]; return b && b.room ? liveBaseForSave(boardId) : null; };
  function liveBases(sent) { var out = {}; Object.keys(sent).forEach(function(id) { out[id] = liveBaseOfJson(id, sent[id]); }); return out; }
  function liveMerge(local, remote, synced, readOnly, atomic) {
    var apply = [], upload = [], copies = [];
    Object.keys(remote).forEach(function(id) {
      var r = remote[id], l = local[id], base = synced[id], known = typeof base === 'string';
      if (!r || r.d === null || r.d === undefined) return;
      var rc = liveCanon(r.d);
      if (l) {
        var lc = liveCanon(l.d);
        if (lc === rc) return;
        var localChanged = known && liveHash(lc) !== base, remoteChanged = !known || liveHash(rc) !== base;
        if (readOnly || !localChanged) { apply.push({ id: id, k: r.k, d: r.d }); return; }
        if (!remoteChanged) { upload.push({ id: id, k: l.k, d: l.d }); return; }
        /* both sides wrote in the same paragraph: keep theirs and put ours right after it */
        if (r.k === 'block' && l.k === 'block' && liveCanon(Object.assign({}, l.d, { o: 0 })) !== liveCanon(Object.assign({}, r.d, { o: 0 }))) {
          apply.push({ id: id, k: r.k, d: r.d });
          var cid = (id.slice(0, 50) + '-' + Math.random().toString(36).slice(2, 8)), cd = Object.assign({}, l.d, { id: cid, o: Number(r.d.o) || 0 });
          if (cd.linkId) cd.linkId = cid;
          copies.push({ id: cid, k: 'block', d: cd });
        } else upload.push({ id: id, k: l.k, d: l.d });
      } else if (!readOnly && atomic && known && liveHash(rc) === base) upload.push({ id: id, k: r.k, d: null }); // we deleted it offline
      /* (only when the fingerprints were saved in the same write as the notebook: if the app was
         killed between receiving an item and saving it, the item is simply missing here, not deleted) */
      else apply.push({ id: id, k: r.k, d: r.d });
    });
    Object.keys(local).forEach(function(id) {
      if (remote[id]) return;
      var l = local[id], base = synced[id];
      if (readOnly) { apply.push({ id: id, k: l.k, d: null }); return; }
      if (!base) { upload.push({ id: id, k: l.k, d: l.d }); return; } // new here
      if (typeof base === 'string' && liveHash(liveCanon(l.d)) !== base) upload.push({ id: id, k: l.k, d: l.d }); // removed there, but we kept working on it
      else apply.push({ id: id, k: l.k, d: null }); // someone removed it while we were away
    });
    /* a paragraph we kept needs its page */
    var keepPage = {};
    upload.concat(copies).forEach(function(u) { if (u.k === 'block' && u.d && u.d.pg) keepPage[u.d.pg] = 1; });
    apply = apply.filter(function(a) {
      if (a.d === null && a.k === 'page' && keepPage[a.id] && local[a.id]) { upload.push({ id: a.id, k: 'page', d: local[a.id].d }); return false; }
      return true;
    });
    return { apply: apply.concat(copies), upload: upload.concat(copies) };
  }

  /* Called after every local save (see flushSaveWorkspace). */
  function pushToRoomIfActive(state) {
    if (live.status !== 'on' || live.boardId !== boardsManifest.activeBoardId) return;
    if (live.perm === 'view') return;
    if (live.applying > 0) { clearTimeout(live.retryPush); live.retryPush = setTimeout(function() { pushToRoomIfActive(collectState()); }, 80); return; }
    var snap = liveSnapshot(state), ops = [];
    Object.keys(snap).forEach(function(id) {
      if (live.sent[id] !== snap[id].j) ops.push({ id: id, k: snap[id].k, d: JSON.parse(snap[id].j) });
    });
    Object.keys(live.sent).forEach(function(id) { if (!snap[id] && id !== 'connections') ops.push({ id: id, d: null }); });
    if (!ops.length) return;
    for (var i = 0; i < ops.length; i += 80) liveSend({ t: 'ops', ops: ops.slice(i, i + 80) });
    ops.forEach(function(op) { if (op.d === null) delete live.sent[op.id]; else live.sent[op.id] = snap[op.id].j; });
    saveSyncedIds(live.boardId, liveBases(live.sent));
  }

  function liveFind(id) { return layer.querySelector('[data-link-id="' + id + '"]'); }
  function liveBusy(el) {
    return !!(el && (el.contains(document.activeElement) || el.classList.contains('dragging') || el.matches(':active')));
  }
  function liveRemoveEl(el) {
    var id = el.dataset.linkId;
    if (el.__cleanupListeners) el.__cleanupListeners();
    el.remove();
  }
  function liveCreate(kind, d) {
    if (kind === 'note') createNote(d, layer);
    else if (kind === 'sticky') createStickyCanvas(d, layer);
    else if (kind === 'line') createTextLine(d, layer);
    else if (kind === 'table') createTable(d, layer);
    else if (kind === 'checklist') createChecklistNote(d, layer);
    else if (kind === 'folder') createFolder(d, layer);
    else if (kind === 'image' && d.ph) createFreeImage(d);
  }
  function liveAbsorb(id, kind) {
    /* After applying a remote item, remember how it reads locally so our own
       layout tweaks are not sent back as if they were edits. */
    if (kind === 'connections') return;
    var found = liveCollectKind(kind).filter(function(x) { return x.linkId === id; })[0];
    if (found) live.sent[id] = liveJson(found);
  }
  function liveApplyOne(id, kind, d) {
    if (kind === 'page' || kind === 'block' || (d === null && (nbBlock(id) || nbPage(id)))) {
      nbRemote(id, kind, d);
      if (d === null) delete live.sent[id]; else { var mine = kind === 'page' ? nbPage(id) : nbBlock(id); if (mine && !NB.pending[id]) live.sent[id] = liveJson(mine); }
      return;
    }
    if (kind && kind !== 'connections') return; // free-form board items are not shown any more
    if (d === null) {
      var gone = liveFind(id);
      if (gone) { if (liveBusy(gone)) { live.deferred[id] = { k: kind, d: d, tries: 0 }; return; } liveRemoveEl(gone); }
      delete live.sent[id];
      return;
    }
    if (kind === 'connections') return; // connections were removed; older rooms may still hold one
    var existing = liveFind(id);
    if (existing && liveBusy(existing)) { live.deferred[id] = { k: kind, d: d, tries: 0 }; return; }
    if (existing) liveRemoveEl(existing);
    d.linkId = id;
    liveCreate(kind, d);
    liveAbsorb(id, kind);
    setTimeout(function() { liveAbsorb(id, kind); }, 900);
  }
  function livePersistNow() {
    clearTimeout(live.persistTimer); if (!live.persistDue) return; live.persistDue = false;
    if (typeof flushSaveWorkspace === 'function' && live.boardId === boardsManifest.activeBoardId) flushSaveWorkspace();
  }
  /* closing the app or switching away saves at once (Android may kill a background WebView) */
  window.addEventListener('pagehide', livePersistNow);
  document.addEventListener('visibilitychange', function() { if (document.hidden) livePersistNow(); });
  function liveApply(ops) {
    live.applying++;
    withStateRestoreGuard(function() {
      ops.forEach(function(op) { try { liveApplyOne(op.id, op.k, op.d); } catch (err) { if (window.console) console.warn('live apply', err); } });
    });
    setTimeout(function() { live.applying = Math.max(0, live.applying - 1); }, 300);
    /* keep what others wrote on this device too, so it is there offline and after the app is closed */
    clearTimeout(live.persistTimer); live.persistTimer = setTimeout(livePersistNow, 700); live.persistDue = true;
    document.getElementById('hint').style.display = 'none';
    saveSyncedIds(live.boardId, liveBases(live.sent));
  }
  setInterval(function() {
    Object.keys(live.deferred).forEach(function(id) {
      var q = live.deferred[id]; q.tries++;
      var el = liveFind(id);
      if (!el || !liveBusy(el) || q.tries > 20) { delete live.deferred[id]; liveApply([{ id: id, k: q.k, d: q.d }]); }
    });
  }, 700);

  function onLiveWelcome(msg) {
    live.you = msg.you; live.title = msg.title || live.title; live.peers = msg.peers || {};
    live.perm = msg.perm || 'edit';
    var wb = liveBoard(); if (wb && wb.room && !wb.room.mine && msg.perm && wb.perm !== msg.perm && msg.perm !== 'owner') { wb.perm = msg.perm; saveBoardsManifest(); nbApplyReadOnly(); }
    var atomicBase = liveStoredBase(live.boardId);
    var synced = atomicBase || loadSyncedIds(live.boardId);
    var snap = liveSnapshot(collectState()), local = {};
    Object.keys(snap).forEach(function(id) { local[id] = { k: snap[id].k, d: JSON.parse(snap[id].j) }; });
    var remote = msg.items || {};
    live.sent = {};
    Object.keys(remote).forEach(function(id) { if (snap[id] && liveCanon(local[id].d) === liveCanon(remote[id].d)) live.sent[id] = snap[id].j; });
    var m = liveMerge(local, remote, synced, live.perm === 'view', !!atomicBase);
    var ops = m.apply, uploads = m.upload;
    if (ops.length) liveApply(ops);
    for (var i = 0; i < uploads.length; i += 80) liveSend({ t: 'ops', ops: uploads.slice(i, i + 80) });
    uploads.forEach(function(u) { if (u.d === null) delete live.sent[u.id]; else live.sent[u.id] = liveJson(u.d); });
    if (uploads.length && live.perm !== 'view') { var kept = uploads.filter(function(u) { return u.d !== null; }).length; if (kept && Object.keys(synced).length) showToast(kept === 1 ? 'Your offline change was added to the notebook' : kept + ' offline changes were added to the notebook'); }
    saveSyncedIds(live.boardId, liveBases(live.sent));
    liveSetStatus('on');
    liveRenderPeers();
    if (live.fitOnWelcome) { live.fitOnWelcome = false; setTimeout(zoomToFitCanvas, 350); }
  }

  function liveSetStatus(s) {
    live.status = s;
    liveDot.classList.toggle('on', s === 'on');
    liveDot.classList.toggle('wait', s === 'connecting');
    var active = !!liveBoard();
    roomInactiveView.style.display = active ? 'none' : 'block';
    roomActiveView.style.display = active ? 'block' : 'none';
    if (active) {
      setStatus(shareStatusMine, s === 'on' ? 'Live. Everyone with the link sees your changes at once.' : s === 'connecting' ? 'Connecting…' : 'Offline. Reconnecting…', s === 'on' ? 'ok' : '');
      shareLinkInput.value = liveLink(live.roomId);
      document.getElementById('shareActiveTitle').textContent = live.title || (liveBoard() && liveBoard().name) || 'Shared board';
      leaveRoomBtn.textContent = live.mine ? 'Stop sharing' : 'Leave notebook';
    }
  }
  function liveLink(id) { return location.origin + location.pathname + '?room=' + id; }

  /* 1.80: a ring in a friend's colour on the photo they have open */
  function phPaintViews() {
    Array.prototype.forEach.call(document.querySelectorAll('.ph-peer-view'), function(x) { x.classList.remove('ph-peer-view'); x.style.removeProperty('--pv'); x.removeAttribute('data-pv'); });
    var vs = (live && live.views) || {};
    Object.keys(vs).forEach(function(by) {
      var v = vs[by], p = live.peers && live.peers[by]; if (!p) return;
      var sel = '[data-ph="' + v.i + '"], .mat-tile[data-i="' + v.i + '"], .pv-slide[data-id="' + v.i + '"]';
      Array.prototype.forEach.call(document.querySelectorAll(sel), function(x) { x.classList.add('ph-peer-view'); x.style.setProperty('--pv', p.color || '#7c3aed'); x.setAttribute('data-pv', (p.name || '').slice(0, 1).toUpperCase()); });
    });
  }
  window.NotesinoPaintViews = phPaintViews;
  function liveRenderPeers() {
    var ids = Object.keys(live.peers || {});
    presenceRow.innerHTML = '';
    ids.forEach(function(id) {
      var p = live.peers[id];
      var row = document.createElement('div'); row.className = 'peer-row';
      var av = document.createElement('span'); av.className = 'av'; renderAvatar(av, p);
      var nm = document.createElement('span'); nm.className = 'peer-name';
      nm.textContent = p.name + (live.you && id === live.you.id ? ' (you)' : '');
      row.appendChild(av); row.appendChild(nm); presenceRow.appendChild(row);
    });
    var cursorsObj = {};
    Object.keys(live.cursors).forEach(function(c) {
      var cu = live.cursors[c], p = live.peers[cu.by];
      if (!p || cu.b) return; /* pointers over a notebook page are drawn by nbRenderPointers */
      cursorsObj[c] = { name: p.name, color: p.color, x: cu.x, y: cu.y };
    });
    renderRemoteCursors(cursorsObj);
    if (typeof nbRenderPointers === 'function') nbRenderPointers();
    if (typeof nbRenderPeers === 'function') nbRenderPeers();
  }

  function liveConnect(boardId, roomId, title, mine) {
    liveDisconnect(true);
    var u = loadUser();
    if (!u) { live.boardId = boardId; live.roomId = roomId; live.title = title; live.mine = mine; liveSetStatus('off'); return; }
    live.boardId = boardId; live.roomId = roomId; live.title = title || ''; live.mine = !!mine;
    liveSetStatus('connecting');
    var ws;
    try { ws = new WebSocket(u.relayUrl.replace(/^http/, 'ws') + '/rooms/' + roomId + '/ws'); } catch (err) { liveScheduleReconnect(); return; }
    live.ws = ws;
    ws.onopen = function() { live.retry = 0; ws.send(JSON.stringify({ t: 'hello', token: u.token })); live.ping = setInterval(function() { liveSend({ t: 'ping' }); }, 25000); };
    ws.onmessage = function(ev) {
      var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.t === 'welcome') onLiveWelcome(msg);
      else if (msg.t === 'ops') { liveApply(msg.ops); if (msg.refused) showToast('Only the notebook owner can delete photos'); if (msg.ops.some(function(o) { return o.k === 'folder' || o.d === null; })) setTimeout(folderAfterRemote, 30); }
      else if (msg.t === 'peers') {
        var before = Object.keys(live.peers);
        live.peers = msg.peers || {};
        Object.keys(live.peers).forEach(function(id) { if (before.indexOf(id) === -1 && live.you && id !== live.you.id) showToast(live.peers[id].name + ' joined'); });
        Object.keys(live.cursors).forEach(function(c) { if (!live.peers[live.cursors[c].by]) delete live.cursors[c]; });
        liveRenderPeers();
      }
      else if (msg.t === 'cur') { live.cursors[msg.c] = { by: msg.by, x: msg.x, y: msg.y, b: typeof msg.b === 'string' ? msg.b : '', fx: msg.fx, fy: msg.fy, at: Date.now() }; liveRenderPeers(); }
      else if (msg.t === 'focus') nbFocusFromPeer(msg.by, msg.c, msg.b);
      else if (msg.t === 'view') { live.views = live.views || {}; if (msg.i) live.views[msg.by] = { b: msg.b, i: msg.i, at: Date.now() }; else delete live.views[msg.by]; phPaintViews(); }
      else if (msg.t === 'perm') { live.perm = msg.perm; var pb0 = liveBoard(); if (pb0) { pb0.perm = msg.perm; saveBoardsManifest(); } nbApplyReadOnly(); showToast(msg.perm === 'view' ? 'You can now only view this notebook' : 'You can edit this notebook now'); }
      else if (msg.t === 'closed') { var cb = liveBoard(); showToast(msg.reason === 'revoked' ? 'This notebook is no longer shared with you' : 'Sharing was stopped'); if (cb && cb.from) { liveDisconnect(false); shareRemoveBoard(cb.id); } else liveForget(); }
      else if (msg.t === 'error') {
        if (msg.error === 'no-access') { var nb0 = liveBoard(); liveDisconnect(false); if (nb0 && nb0.from) shareRemoveBoard(nb0.id); else if (nb0) { delete nb0.room; saveBoardsManifest(); } showToast('You no longer have access to that notebook'); }
        else if (msg.error === 'read-only') { showToast('You can only view this notebook'); }
        else if (msg.error === 'room-not-found') { showToast('That shared notebook no longer exists'); liveForget(); }
        else { liveSetStatus('off'); }
      }
    };
    ws.onclose = function() { clearInterval(live.ping); if (live.ws === ws) { live.ws = null; if (liveBoard()) { liveSetStatus('off'); liveScheduleReconnect(); } } };
    ws.onerror = function() {};
  }
  function liveScheduleReconnect() {
    clearTimeout(live.timer);
    var delay = Math.min(15000, 1000 * Math.pow(2, live.retry++));
    live.timer = setTimeout(function() {
      var b = liveBoard();
      if (b && b.room && boardsManifest.activeBoardId === b.id && !live.ws) liveConnect(b.id, b.room.id, b.room.title, b.room.mine);
    }, delay);
  }
  function liveDisconnect(keepIds) {
    clearTimeout(live.timer); clearInterval(live.ping);
    var ws = live.ws; live.ws = null;
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} }
    live.status = 'off'; live.sent = {}; live.cursors = {}; live.peers = {}; live.you = null; live.deferred = {};
    clearRemoteCursors();
    liveDot.classList.remove('on', 'wait');
    if (!keepIds) { live.boardId = null; live.roomId = null; }
  }
  /* The board is no longer shared (stopped, left, or the room is gone): it stays as an ordinary local board. */
  function liveForget() {
    var b = liveBoard();
    if (b) { delete b.room; saveBoardsManifest(); renderBoardSwitcher(); }
    try { localStorage.removeItem(SYNCED_KEY(live.boardId)); } catch (e) {}
    liveDisconnect(false);
    liveSetStatus('off');
    liveShowView();
  }
  /* Whenever the active board changes: connect if it is a shared board. */
  function liveOnBoardChanged() {
    var b = activeBoard();
    if (b && b.room) { if (live.boardId !== b.id || !live.ws) liveConnect(b.id, b.room.id, b.room.title, b.room.mine); }
    else { liveDisconnect(false); }
    liveShowView();
    if (typeof bgSync === 'function') setTimeout(bgSync, 0);
    if (typeof nbApplyReadOnly === 'function') nbApplyReadOnly();
  }
  function liveShowView() {
    var b = activeBoard();
    var shared = !!(b && b.room);
    var signedIn = !!loadUser();
    roomActiveView.style.display = shared ? 'block' : 'none';
    roomInactiveView.style.display = shared ? 'none' : 'block';
    shareSignedOut.style.display = signedIn ? 'none' : 'block';
    shareSignedIn.style.display = signedIn ? 'block' : 'none';
    if (shared) liveSetStatus(live.status);
    liveDot.classList.toggle('on', shared && live.status === 'on');
  }

  /* ----- creating, joining, leaving ----- */
  async function liveApi(path, opts) {
    var u = loadUser();
    if (!u) throw new Error('Sign in with Google first.');
    var res = await fetch(u.relayUrl + path, Object.assign({}, opts, { headers: Object.assign({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + u.token }, (opts && opts.headers) || {}) }));
    var data = await res.json().catch(function() { return null; });
    if (!data || !data.ok) throw new Error((data && data.error) || 'The relay did not answer.');
    return data;
  }
  async function liveCreateRoom() {
    var b = activeBoard();
    if (!b) return;
    createRoomBtn.disabled = true;
    setStatus(shareStatusTheirs, 'Creating…', '');
    try {
      var data = await liveApi('/rooms', { method: 'POST', body: JSON.stringify({ title: b.name, gen: 175 }) });
      b.room = { id: data.roomId, title: b.name, mine: true };
      saveBoardsManifest();
      liveConnect(b.id, data.roomId, b.name, true);
      liveShowView();
      setStatus(shareStatusTheirs, '', '');
    } catch (err) { setStatus(shareStatusTheirs, err.message, 'error'); }
    createRoomBtn.disabled = false;
  }
  function liveParseRoomId(text) {
    var m = /[?&#]room=([a-z0-9]{16})/.exec(text) || /\b([a-z0-9]{16})\b/.exec(String(text).trim().toLowerCase());
    return m ? m[1] : '';
  }
  /* a joined notebook named like one you already have gets its owner's name added */
  function liveJoinName(info) {
    var t = (info && info.title) || 'Shared notebook', who = info && !info.mine && info.ownerName ? String(info.ownerName).split(' ')[0] : '';
    var taken = boardsManifest.boards.some(function(b) { return String(b.name).toLowerCase() === t.toLowerCase(); });
    return taken && who ? (t + ' (' + who + ')').slice(0, 60) : t;
  }
  async function liveJoinRoom(raw) {
    var id = liveParseRoomId(raw);
    if (!id) throw new Error('That does not look like a share link.');
    var existing = boardsManifest.boards.filter(function(b) { return b.room && b.room.id === id; })[0];
    if (existing) { if (existing.id !== boardsManifest.activeBoardId) switchToBoard(existing.id); openSectionWindow('board'); return existing; }
    var info = await liveApi('/rooms/' + id);
    var nb = { id: 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000), name: liveJoinName(info), room: { id: id, title: info.title, mine: !!info.mine } };
    live.fitOnWelcome = true;
    boardsManifest.boards.push(nb);
    saveBoardsManifest();
    renderBoardSwitcher();
    switchToBoard(nb.id);
    openSectionWindow('board');
    return nb;
  }
  async function liveLeave() {
    var b = liveBoard() || activeBoard();
    if (!b || !b.room) return;
    if (live.mine) {
      if (!window.confirm('Stop sharing "' + b.name + '" for everyone? It stays on your device, but friends can no longer edit it.')) return;
      try { await liveApi('/rooms/' + b.room.id + '/close', { method: 'POST', body: '{}' }); } catch (err) { setStatus(shareStatusMine, err.message, 'error'); return; }
    }
    liveForget();
  }

  document.getElementById('moreShareBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); shareBtn.click(); });
  shareBtn.addEventListener('click', function() { if (typeof shareModalRender === 'function') shareModalRender.q = ''; liveShowView(); if (liveBoard()) liveSetStatus(live.status); shareModalOverlay.classList.add('show'); });
  shareModalClose.addEventListener('click', function() { shareModalOverlay.classList.remove('show'); });
  shareModalOverlay.addEventListener('click', function(e) { if (e.target === shareModalOverlay) shareModalOverlay.classList.remove('show'); });
  document.getElementById('shareSignInBtn').addEventListener('click', function() { shareModalOverlay.classList.remove('show'); openWelcome(); });
  createRoomBtn.addEventListener('click', liveCreateRoom);
  pullShareCodeBtn.addEventListener('click', function() {
    setStatus(shareStatusTheirs, 'Joining…', '');
    liveJoinRoom(enterShareCodeInput.value).then(function() { enterShareCodeInput.value = ''; setStatus(shareStatusTheirs, '', ''); shareModalOverlay.classList.remove('show'); })
      .catch(function(err) { setStatus(shareStatusTheirs, err.message, 'error'); });
  });
  enterShareCodeInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); pullShareCodeBtn.click(); } });
  copyShareCodeBtn.addEventListener('click', function() {
    navigator.clipboard.writeText(shareLinkInput.value).then(function() { setStatus(shareStatusMine, 'Link copied.', 'ok'); })
      .catch(function() { shareLinkInput.select(); setStatus(shareStatusMine, 'Select and copy the link.', ''); });
  });
  if (!navigator.share) nativeShareBtn.style.display = 'none';
  nativeShareBtn.addEventListener('click', function() { navigator.share({ title: 'Orbit', text: 'Write in this notebook with me in Orbit', url: shareLinkInput.value }).catch(function() {}); });
  leaveRoomBtn.addEventListener('click', liveLeave);
  window.NotesinoLive = { join: liveJoinRoom, create: liveCreateRoom, board: activeBoard, send: function(m) { try { return liveSend(m); } catch (e) { return false; } }, state: function() { return { status: live.status, room: live.roomId || '', board: live.boardId || '', perm: live.perm || '', peers: Object.keys(live.peers || {}).length }; } };

  /* ----- cursors ----- */
  function ensureRemoteCursorEl(id) {
    var el = remoteCursorEls[id];
    if (el) return el;
    el = document.createElement('div'); el.className = 'remote-cursor';
    var dot = document.createElement('div'); dot.className = 'remote-cursor-dot';
    var label = document.createElement('div'); label.className = 'remote-cursor-label';
    el.appendChild(dot); el.appendChild(label); layer.appendChild(el);
    remoteCursorEls[id] = el;
    return el;
  }
  var remoteCursorEls = {};
  function clearRemoteCursors() { Object.keys(remoteCursorEls).forEach(function(id) { remoteCursorEls[id].remove(); }); remoteCursorEls = {}; }
  function renderRemoteCursors(obj) {
    var seen = {};
    Object.keys(obj || {}).forEach(function(id) {
      var p = obj[id];
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return;
      seen[id] = true;
      var el = ensureRemoteCursorEl(id);
      el.style.transform = 'translate3d(' + p.x + 'px, ' + p.y + 'px, 0)';
      el.querySelector('.remote-cursor-dot').style.background = p.color;
      var label = el.querySelector('.remote-cursor-label');
      label.style.background = p.color;
      if (label.textContent !== p.name) label.textContent = p.name;
    });
    Object.keys(remoteCursorEls).forEach(function(id) { if (!seen[id]) { remoteCursorEls[id].remove(); delete remoteCursorEls[id]; } });
  }
  canvasViewport.addEventListener('pointermove', function(e) {
    if (e.pointerType !== 'mouse' || live.status !== 'on') return;
    var now = Date.now();
    if (now - live.lastCur < 90) return;
    live.lastCur = now;
    var rect = canvasViewport.getBoundingClientRect();
    liveSend({ t: 'cur', x: (e.clientX - rect.left - canvasPanX) / canvasZoom, y: (e.clientY - rect.top - canvasPanY) / canvasZoom });
  });
  document.addEventListener('visibilitychange', function() {
    var b = activeBoard();
    if (!document.hidden && b && b.room && !live.ws) { live.retry = 0; liveConnect(b.id, b.room.id, b.room.title, b.room.mine); }
  });
  /* back online: reconnect at once so offline work goes up straight away */
  window.addEventListener('online', function() {
    var b = activeBoard();
    if (b && b.room && !live.ws) { clearTimeout(live.timer); live.retry = 0; liveConnect(b.id, b.room.id, b.room.title, b.room.mine); }
    if (window.NotesinoBgLive) window.NotesinoBgLive.reconnect();
  });

  /* Signing in from a share link joins that board straight away. */
  function afterSignIn() {
    var pending = ''; try { pending = localStorage.getItem('notesino_pending_room_v1') || localStorage.getItem('notesino_pending_rooms_v1') || ''; } catch (e) {}
    if (pending) liveBoot(); else liveOnBoardChanged();
    if (window.NotesinoSyncSoon) window.NotesinoSyncSoon();
  }
  window.__notesinoAfterSignIn = afterSignIn;
  /* Opening a share link (?room=...) joins it, signing in first if needed. */
  function liveBoot() {
    var joinId = '';
    try {
      /* share links were replaced by sharing with friends */
      if (/[?&]rooms?=/.test(location.search)) { history.replaceState(null, '', location.pathname); setTimeout(function() { showToast('Share links are no longer used. Add the person as a friend and they can share notebooks with you.'); }, 1200); }
      localStorage.removeItem('notesino_pending_rooms_v1'); localStorage.removeItem('notesino_pending_room_v1');
      var m = null;
      if (m) {
        joinId = m[1];
        localStorage.setItem('notesino_pending_room_v1', joinId);
        history.replaceState(null, '', location.pathname);
      } else joinId = localStorage.getItem('notesino_pending_room_v1') || '';
    } catch (e) {}
    if (joinId) {
      if (loadUser()) {
        try { localStorage.removeItem('notesino_pending_room_v1'); } catch (e) {}
        liveJoinRoom(joinId).then(function(b) { showToast('Joined ' + b.name); }).catch(function(err) { showToast(err.message); });
        return;
      }
      setTimeout(function() { openWelcome(); setStatusText(welcomeStatus, 'Sign in to join the shared board.', ''); }, 700);
    }
    liveOnBoardChanged();
  }

  /* ----- every other shared notebook stays live in the background -----
     The open notebook uses the main connection above. Each other shared
     notebook keeps a quiet connection of its own (the room does not list it
     as someone present) and writes what arrives straight into that
     notebook's saved pages, so it is up to date the moment it is opened. */
  var BG_MAX = 24, BG_VISITS = 4, bgLive = {}, bgUnread = {}, bgVisitAt = {};
  function bgStateLoad(id) { try { return JSON.parse(localStorage.getItem(boardStorageKey(id)) || '{}') || {}; } catch (e) { return {}; } }
  function bgStateSave(id, st) { try { localStorage.setItem(boardStorageKey(id), JSON.stringify(st)); return true; } catch (e) { return false; } }
  function bgApplyTo(st, ops) {
    st.pages = Array.isArray(st.pages) ? st.pages : []; st.blocks = Array.isArray(st.blocks) ? st.blocks : [];
    var n = 0;
    ops.forEach(function(op) {
      if (!op || typeof op.id !== 'string') return;
      if (op.d === null) {
        var before = st.pages.length + st.blocks.length;
        st.pages = st.pages.filter(function(x) { return x.id !== op.id; }); st.blocks = st.blocks.filter(function(x) { return x.id !== op.id; });
        if (st.pages.length + st.blocks.length !== before) n++;
        return;
      }
      var arr = op.k === 'page' ? st.pages : op.k === 'block' ? st.blocks : null; if (!arr || !op.d || typeof op.d !== 'object') return;
      var d = Object.assign({}, op.d); d.id = op.id;
      var i = arr.findIndex(function(x) { return x.id === op.id; });
      if (i >= 0) arr[i] = d; else arr.push(d);
      n++;
    });
    return n;
  }
  function bgWelcome(id, msg, ws) {
    if (id === boardsManifest.activeBoardId) return;
    var st = bgStateLoad(id), atomicBase = st.liveBase && typeof st.liveBase === 'object' ? st.liveBase : null, synced = atomicBase || loadSyncedIds(id), remote = msg.items || {}, local = {};
    [['pages', 'page'], ['blocks', 'block']].forEach(function(pair) { (Array.isArray(st[pair[0]]) ? st[pair[0]] : []).forEach(function(it) { if (it && it.id) local[it.id] = { k: pair[1], it: it }; }); });
    var loc = {}, rem = {};
    Object.keys(local).forEach(function(lid) { loc[lid] = { k: local[lid].k, d: local[lid].it }; });
    Object.keys(remote).forEach(function(rid) { var r = remote[rid]; if (r && (r.k === 'page' || r.k === 'block')) rem[rid] = r; });
    var m = liveMerge(loc, rem, synced, msg.perm === 'view', !!atomicBase);
    var ops = m.apply, uploads = m.upload;
    if (ops.length) bgApplyTo(st, ops);
    for (var i = 0; i < uploads.length; i += 80) { try { ws.send(JSON.stringify({ t: 'ops', ops: uploads.slice(i, i + 80) })); } catch (e) {} }
    /* what both sides now agree on */
    var ids = {}, gone = {}; uploads.forEach(function(u) { if (u.d === null) gone[u.id] = 1; });
    [['pages', 'page'], ['blocks', 'block']].forEach(function(pair) { (Array.isArray(st[pair[0]]) ? st[pair[0]] : []).forEach(function(it) { if (it && it.id && !gone[it.id]) ids[it.id] = liveHash(liveCanon(it)); }); });
    st.liveBase = ids; liveBaseMem[id] = ids; bgStateSave(id, st);
    saveSyncedIds(id, ids);
  }
  function bgOps(id, ops) {
    if (id === boardsManifest.activeBoardId || !Array.isArray(ops)) return;
    var st = bgStateLoad(id);
    if (!bgApplyTo(st, ops)) return;
    var ids = st.liveBase && typeof st.liveBase === 'object' ? st.liveBase : loadSyncedIds(id); ops.forEach(function(o) { if (o.d === null) delete ids[o.id]; else ids[o.id] = liveHash(liveCanon(o.d)); });
    st.liveBase = ids; liveBaseMem[id] = ids;
    bgStateSave(id, st); saveSyncedIds(id, ids);
    bgUnread[id] = true;
    if (typeof nbRenderSide === 'function') nbRenderSide();
  }
  function bgConnect(id, w, u) {
    var ws;
    try { ws = new WebSocket(u.relayUrl.replace(/^http/, 'ws') + '/rooms/' + w.roomId + '/ws'); } catch (e) { bgRetry(id, w); return; }
    w.ws = ws;
    ws.onopen = function() { w.retry = 0; ws.send(JSON.stringify({ t: 'hello', token: u.token, bg: true })); w.ping = setInterval(function() { try { ws.send('{"t":"ping"}'); } catch (e) {} }, 25000); };
    ws.onmessage = function(ev) {
      if (bgLive[id] !== w) return;
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') { bgWelcome(id, m, ws); if (w.visit) setTimeout(function() { if (bgLive[id] === w) bgClose(id); }, 1500); }
      else if (m.t === 'ops') bgOps(id, m.ops);
      else if (m.t === 'perm') { var pb1 = boardsManifest.boards.filter(function(x) { return x.id === id; })[0]; if (pb1) { pb1.perm = m.perm; saveBoardsManifest(); if (typeof nbRenderSide === 'function') nbRenderSide(); } }
      else if (m.t === 'closed' || (m.t === 'error' && (m.error === 'room-not-found' || m.error === 'no-access'))) bgGone(id);
    };
    ws.onclose = function() { clearInterval(w.ping); if (bgLive[id] === w) { w.ws = null; if (w.visit) delete bgLive[id]; else bgRetry(id, w); } };
    ws.onerror = function() {};
  }
  function bgRetry(id, w) {
    clearTimeout(w.timer);
    if (document.hidden) return;
    w.timer = setTimeout(function() { var u = loadUser(); if (bgLive[id] === w && u && !w.ws) bgConnect(id, w, u); }, Math.min(30000, 1500 * Math.pow(2, w.retry++)));
  }
  function bgClose(id) {
    var w = bgLive[id]; delete bgLive[id]; if (!w) return;
    clearTimeout(w.timer); clearInterval(w.ping);
    if (w.ws) { try { w.ws.onclose = null; w.ws.close(); } catch (e) {} }
  }
  function bgGone(id) {
    bgClose(id);
    var b = boardsManifest.boards.filter(function(x) { return x.id === id; })[0];
    if (b && b.from) { shareRemoveBoard(id); return; }
    if (b && b.room) { delete b.room; saveBoardsManifest(); renderBoardSwitcher(); if (typeof nbRenderSide === 'function') nbRenderSide(); }
    try { localStorage.removeItem(SYNCED_KEY(id)); } catch (e) {}
  }
  function bgSync() {
    if (!boardsManifest) return;
    var u = loadUser(), want = {}, n = 0;
    var shared = u ? boardsManifest.boards.filter(function(b) { return b.room && b.room.id && b.id !== boardsManifest.activeBoardId; }) : [];
    /* the first BG_MAX stay connected; pinned notebooks first */
    shared.slice().sort(function(a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0); }).forEach(function(b) { if (n < BG_MAX) { want[b.id] = b; n++; } });
    Object.keys(bgLive).forEach(function(id) {
      var w = bgLive[id], b = shared.filter(function(x) { return x.id === id; })[0];
      if (w.visit) { if (!b || b.room.id !== w.roomId || want[id]) bgClose(id); return; }
      if (!want[id] || want[id].room.id !== w.roomId) bgClose(id);
    });
    Object.keys(want).forEach(function(id) { if (!bgLive[id]) { var w = { roomId: want[id].room.id, retry: 0 }; bgLive[id] = w; bgConnect(id, w, u); } });
    /* any number more: they take turns, a short visit to swap changes and hang up */
    var visiting = Object.keys(bgLive).filter(function(id) { return bgLive[id].visit; }).length;
    if (u && navigator.onLine !== false) shared.filter(function(b) { return !want[b.id] && !bgLive[b.id]; })
      .sort(function(a, b) { return (bgVisitAt[a.id] || 0) - (bgVisitAt[b.id] || 0); })
      .slice(0, Math.max(0, BG_VISITS - visiting))
      .forEach(function(b) { var w = { roomId: b.room.id, retry: 0, visit: true }; bgLive[b.id] = w; bgVisitAt[b.id] = Date.now(); bgConnect(b.id, w, u); });
    delete bgUnread[boardsManifest.activeBoardId];
  }
  setInterval(bgSync, 20000);
  document.addEventListener('visibilitychange', function() {
    if (document.hidden) return;
    var u = loadUser(); bgSync();
    Object.keys(bgLive).forEach(function(id) { var w = bgLive[id]; if (u && !w.ws) { w.retry = 0; clearTimeout(w.timer); bgConnect(id, w, u); } });
  });
  window.NotesinoBgLive = { reconnect: function() { var u = loadUser(); bgSync(); Object.keys(bgLive).forEach(function(id) { var w = bgLive[id]; if (u && !w.ws) { w.retry = 0; clearTimeout(w.timer); bgConnect(id, w, u); } }); }, sync: bgSync, open: function() { return Object.keys(bgLive).filter(function(id) { return bgLive[id].ws && bgLive[id].ws.readyState === 1; }); }, unread: bgUnread };

  /* ----- sharing with friends -----
     No links or codes: under each friend you pick, per notebook, Edit, View
     or Hide (nothing is shared until you turn it on). settings.shares keeps
     the choices (and follows your account); the relay enforces them in each
     notebook's room, and friends' devices add or drop the notebooks on their own. */
  var SHARE_SENT_KEY = 'notesino_share_sent_v1', SHARE_PERMS = ['edit', 'view', 'off'];
  var SHARE_LABEL = { edit: 'Can edit', view: 'Can view', off: 'Hidden' };
  var SHARE_ICON = { edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', view: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>', off: '<path d="M3 3l18 18"/><path d="M10.6 5.6A9.9 9.9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 3.9M6.6 6.7C3.9 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>' };
  function sharePrefs() { if (!settings.shares || typeof settings.shares !== 'object') settings.shares = {}; return settings.shares; }
  function shareOwnBoards() { return boardsManifest.boards.filter(function(b) { return !(b.room && !b.room.mine); }); }
  function sharePerm(fid, bid) { var p = sharePrefs()[fid]; if (!p) return 'off'; return (p.b && p.b[bid]) || p.def || 'off'; }
  function shareOn(fid) { var p = sharePrefs()[fid]; return !!(p && (p.def === 'edit' || p.def === 'view' || Object.keys(p.b || {}).some(function(k) { return p.b[k] !== 'off'; }))); }
  function shareSetPerm(fid, bid, v) { var all = sharePrefs(), p = all[fid] || (all[fid] = { def: 'off', b: {} }); p.b = p.b || {}; if (v === (p.def || 'off')) delete p.b[bid]; else p.b[bid] = v; saveSettings(); shareReconcileSoon(); }
  function shareSetPermMany(fids, bid, v) {
    var all = sharePrefs();
    fids.forEach(function(fid) { var p = all[fid] || (all[fid] = { def: 'off', b: {} }); p.b = p.b || {}; if (v === (p.def || 'off')) delete p.b[bid]; else p.b[bid] = v; });
    saveSettings(); shareReconcileSoon();
  }
  function shareSetAll(fid, v) { sharePrefs()[fid] = { def: v, b: {} }; saveSettings(); shareReconcileSoon(); }
  function shareCounts(fid) { var c = { edit: 0, view: 0, off: 0 }; shareOwnBoards().forEach(function(b) { c[sharePerm(fid, b.id)]++; }); return c; }
  function boardPerm(b) { return b && b.room && !b.room.mine && b.perm === 'view' ? 'view' : 'edit'; }
  function shareSeg(value, label, onPick) {
    var g = document.createElement('div'); g.className = 'sh-seg'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', label);
    SHARE_PERMS.forEach(function(k) {
      var bt = document.createElement('button'); bt.type = 'button'; bt.className = 'sh-opt sh-' + k + (value === k ? ' on' : '');
      bt.setAttribute('role', 'radio'); bt.setAttribute('aria-checked', value === k ? 'true' : 'false'); bt.setAttribute('aria-label', SHARE_LABEL[k]); bt.title = SHARE_LABEL[k];
      bt.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SHARE_ICON[k] + '</svg>';
      bt.addEventListener('click', function() { if (value !== k) onPick(k); });
      g.appendChild(bt);
    });
    return g;
  }
  function shareLegend() { var l = document.createElement('p'); l.className = 'sh-legend'; l.innerHTML = SHARE_PERMS.map(function(k) { return '<span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SHARE_ICON[k] + '</svg>' + SHARE_LABEL[k] + '</span>'; }).join(''); return l; }

  /* the panel under a friend's profile: all notebooks at once, or one by one */
  function shareFriendPanel(friend) {
    var box = document.createElement('div'); box.className = 'sh-panel';
    var render = function() {
      box.innerHTML = '';
      var on = shareOn(friend.id), first = (friend.name || 'Friend').split(' ')[0];
      var head = document.createElement('label'); head.className = 'sheet-switch sh-master';
      head.innerHTML = '<span>Share my notebooks with ' + first.replace(/[<>&"]/g, '') + '</span>';
      var sw = document.createElement('input'); sw.type = 'checkbox'; sw.checked = on;
      sw.addEventListener('change', function() { shareSetAll(friend.id, sw.checked ? 'view' : 'off'); render(); });
      head.appendChild(sw); box.appendChild(head);
      if (!on) return;
      box.appendChild(shareLegend());
      var c = shareCounts(friend.id), def = (sharePrefs()[friend.id] || {}).def || 'off';
      var allRow = document.createElement('div'); allRow.className = 'sh-row sh-all';
      var allName = document.createElement('span'); allName.className = 'sh-name'; allName.innerHTML = '<b>All notebooks</b><small>' + c.edit + ' edit · ' + c.view + ' view · ' + c.off + ' hidden</small>'; allRow.appendChild(allName);
      allRow.appendChild(shareSeg(c.edit && !c.view && !c.off ? 'edit' : c.view && !c.edit && !c.off ? 'view' : c.off && !c.edit && !c.view ? 'off' : '', 'All notebooks for ' + first, function(v) { shareSetAll(friend.id, v); render(); }));
      box.appendChild(allRow);
      shareOwnBoards().forEach(function(b) {
        var row = document.createElement('div'); row.className = 'sh-row';
        var nm = document.createElement('span'); nm.className = 'sh-name'; var dot = document.createElement('span'); dot.className = 'nb-dot'; if (typeof nbColorFor === 'function') dot.style.background = nbColorFor(b); nm.appendChild(dot);
        var t = document.createElement('span'); t.className = 'sh-title'; t.textContent = b.name; nm.appendChild(t); row.appendChild(nm);
        row.appendChild(shareSeg(sharePerm(friend.id, b.id), b.name + ' for ' + first, function(v) { shareSetPerm(friend.id, b.id, v); render(); }));
        box.appendChild(row);
      });
      void def;
    };
    render();
    return box;
  }
  /* the Share window of the open notebook: what each friend can do with it */
  function shareModalRender() {
    var box = document.getElementById('shareNbView'); if (!box) return;
    box.innerHTML = '';
    var b = activeBoard(), u = loadUser();
    document.getElementById('shareModalTitle').textContent = b ? 'Share “' + b.name + '”' : 'Share';
    var p = function(text, cls) { var e = document.createElement('p'); e.className = cls || 'share-status'; e.textContent = text; box.appendChild(e); return e; };
    if (!u) {
      p('Sign in with Google, add friends by their username, then choose here what each of them can do with this notebook.');
      var si = document.createElement('button'); si.className = 'share-mini-btn primary'; si.style.cssText = 'width:100%;padding:12px'; si.textContent = 'Continue with Google';
      si.addEventListener('click', function() { shareModalOverlay.classList.remove('show'); openWelcome(); }); box.appendChild(si); return;
    }
    if (b && b.room && !b.room.mine) {
      p((b.fromName || 'A friend') + ' shared this notebook with you. ' + (boardPerm(b) === 'view' ? 'You can read it; only they can change it.' : 'You can write in it together, live.'), 'share-status ok');
      return;
    }
    var fr = (window.NotesinoFriends && window.NotesinoFriends.list()) || [];
    if (!fr.length) {
      p('Add friends by their username first. Then choose here who can edit or view this notebook.');
      var af = document.createElement('button'); af.className = 'share-mini-btn primary'; af.style.cssText = 'width:100%;padding:12px'; af.textContent = 'Add friends';
      af.addEventListener('click', function() { shareModalOverlay.classList.remove('show'); if (window.NotesinoFriends) window.NotesinoFriends.open(); }); box.appendChild(af);
      if (window.NotesinoFriends) window.NotesinoFriends.load().then(function(d) { if (d && (d.friends || []).length && shareModalOverlay.classList.contains('show')) shareModalRender(); }).catch(function() {});
      return;
    }
    shareAccessInto(box, b, fr, shareModalRender);
  }
  /* who can open one notebook: everyone at once, or person by person (used in Friends → Notebooks) */
  function shareAccessInto(box, b, fr, rerender) {
    var top = document.createElement('div'); top.className = 'sh-top'; box.appendChild(top);
    top.appendChild(shareLegend());
    /* everyone at once: one tap gives the whole class the same access */
    var cnt = { edit: 0, view: 0, off: 0 }; fr.forEach(function(f) { cnt[sharePerm(f.id, b.id)]++; });
    var every = document.createElement('div'); every.className = 'sh-row sh-every';
    var en = document.createElement('span'); en.className = 'sh-name';
    en.innerHTML = '<span class="av-all" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.2c2.6.1 4.4 1.7 5 4.8"/></svg></span><span><b>All friends</b><small>' + fr.length + ' people · ' + cnt.edit + ' edit · ' + cnt.view + ' view</small></span>';
    every.appendChild(en);
    var allVal = cnt.edit === fr.length ? 'edit' : cnt.view === fr.length ? 'view' : cnt.off === fr.length ? 'off' : '';
    every.appendChild(shareSeg(allVal, b.name + ' for all friends', function(v) { shareSetPermMany(fr.map(function(f) { return f.id; }), b.id, v); rerender(); }));
    top.appendChild(every);
    var find = null;
    if (fr.length > 6) {
      find = document.createElement('input'); find.type = 'search'; find.className = 'sh-find'; find.placeholder = 'Find a friend'; find.setAttribute('aria-label', 'Find a friend');
      find.value = rerender.q || '';
      top.appendChild(find);
    }
    var none = document.createElement('p'); none.className = 'sh-none'; none.textContent = 'No friend with that name'; none.hidden = true;
    var rows = [];
    fr.forEach(function(f) {
      var row = document.createElement('div'); row.className = 'sh-row'; row.dataset.name = String(f.name || '').toLowerCase() + ' ' + String(f.handle || '').toLowerCase(); rows.push(row);
      var nm = document.createElement('span'); nm.className = 'sh-name';
      var av = document.createElement('span'); av.className = 'av'; av.style.cssText = 'width:30px;height:30px;font-size:13px;flex:none'; renderAvatar(av, { name: f.name, picture: f.picture && f.picture.indexOf('/') === 0 ? loadUser().relayUrl + f.picture : f.picture }); nm.appendChild(av);
      var t = document.createElement('span'); t.className = 'sh-title'; t.textContent = f.name; nm.appendChild(t); row.appendChild(nm);
      row.appendChild(shareSeg(sharePerm(f.id, b.id), b.name + ' for ' + f.name, function(v) { shareSetPerm(f.id, b.id, v); rerender(); }));
      box.appendChild(row);
    });
    box.appendChild(none);
    if (find) {
      var filter = function() {
        var q = find.value.trim().toLowerCase(); rerender.q = find.value; var shown = 0;
        rows.forEach(function(r) { var hit = !q || r.dataset.name.indexOf(q) !== -1; r.hidden = !hit; if (hit) shown++; });
        none.hidden = shown > 0;
      };
      find.addEventListener('input', filter); filter();
      if (rerender.q) setTimeout(function() { try { find.focus(); find.setSelectionRange(find.value.length, find.value.length); } catch (e) {} }, 0);
    }
  }

  /* send the choices to the relay (only what changed since last time) */
  var shareBusy = false, shareAgain = false, shareTimer = null;
  function shareReconcileSoon(ms) { clearTimeout(shareTimer); shareTimer = setTimeout(shareReconcile, ms == null ? 500 : ms); }
  function shareSentLoad() { try { return JSON.parse(localStorage.getItem(SHARE_SENT_KEY) || '{}') || {}; } catch (e) { return {}; } }
  async function shareReconcile() {
    var u = loadUser(); if (!u || !boardsManifest || !window.NotesinoFriends) return;
    if (shareBusy) { shareAgain = true; return; }
    shareBusy = true;
    try {
      var prefs = sharePrefs(), sent = shareSentLoad(), ids = {};
      var friends = window.NotesinoFriends.list(), isFriend = {};
      friends.forEach(function(f) { isFriend[f.id] = 1; });
      /* someone you share with is not in the list we have: it may be older than the friendship */
      if (!window.NotesinoFriends.loaded() || Object.keys(prefs).concat(Object.keys(sent)).some(function(k) { return !isFriend[k]; })) {
        friends = ((await window.NotesinoFriends.load()) || {}).friends || []; isFriend = {}; friends.forEach(function(f) { isFriend[f.id] = 1; });
      }
      Object.keys(prefs).concat(Object.keys(sent)).forEach(function(k) { ids[k] = 1; });
      var own = shareOwnBoards(), batch = [], wantBy = {};
      for (var fid in ids) {
        if (!/^[0-9a-f]{24}$/.test(fid)) continue;
        if (!isFriend[fid]) { delete sent[fid]; if (prefs[fid]) { delete prefs[fid]; saveSettings(); } continue; } // the relay already withdrew everything when you stopped being friends
        var want = {};
        for (var i = 0; i < own.length; i++) {
          var b = own[i], perm = sharePerm(fid, b.id);
          if (perm === 'off') continue;
          if (!b.room) { var made = await liveApi('/rooms', { method: 'POST', body: JSON.stringify({ title: b.name, gen: 175 }) }); b.room = { id: made.roomId, title: b.name, mine: true }; saveBoardsManifest(); }
          want[b.room.id] = { p: perm, t: b.name };
        }
        wantBy[fid] = want;
        var had = sent[fid] || {};
        Object.keys(want).forEach(function(r) { if (!had[r] || had[r].p !== want[r].p || had[r].t !== want[r].t) batch.push({ friend: fid, room: r, perm: want[r].p, title: want[r].t }); });
        Object.keys(had).forEach(function(r) { if (!want[r]) batch.push({ friend: fid, room: r, perm: null }); });
      }
      /* one request carries many people, so a whole class can be invited at once */
      for (var k = 0; k < batch.length; k += 300) {
        var part = batch.slice(k, k + 300), res = null, done = {};
        try { res = await liveApi('/share/set', { method: 'POST', body: JSON.stringify({ batch: part }) }); done = res.done || {}; }
        catch (e) {
          /* an older relay takes one friend per request */
          var per = {}; part.forEach(function(x) { (per[x.friend] = per[x.friend] || []).push({ room: x.room, perm: x.perm, title: x.title }); });
          for (var pf in per) { var r1 = await liveApi('/share/set', { method: 'POST', body: JSON.stringify({ friend: pf, items: per[pf] }) }); done[pf] = r1.done || {}; }
        }
        Object.keys(done).forEach(function(f) {
          var had2 = sent[f] || {};
          Object.keys(done[f] || {}).forEach(function(r) { var v = done[f][r], w = (wantBy[f] || {})[r]; if (v === 'edit' || v === 'view') had2[r] = { p: v, t: w ? w.t : '' }; else if (v !== 'refused') delete had2[r]; });
          if (Object.keys(had2).length) sent[f] = had2; else delete sent[f];
        });
      }
      try { localStorage.setItem(SHARE_SENT_KEY, JSON.stringify(sent)); } catch (e) {}
      renderBoardSwitcher(); if (typeof nbRenderSide === 'function') nbRenderSide();
      bgSync();
      if (activeBoard() && activeBoard().room && !live.ws) liveOnBoardChanged();
    } catch (e) { if (window.console) console.warn('share', e); }
    shareBusy = false;
    if (shareAgain) { shareAgain = false; shareReconcileSoon(); }
  }
  function shareIsShared(b) { var sent = shareSentLoad(); return !!(b.room && Object.keys(sent).some(function(f) { return sent[f][b.room.id]; })); }

  /* notebooks friends shared with you appear (and disappear) on their own */
  function shareNameFor(title, owner, selfId) {
    var t = title || 'Notebook', who = String(owner || '').split(' ')[0];
    var taken = boardsManifest.boards.some(function(b) { return b.id !== selfId && String(b.name).toLowerCase() === t.toLowerCase(); });
    return taken && who ? (t + ' (' + who + ')').slice(0, 60) : t;
  }
  function shareRemoveBoard(id) {
    var b = boardsManifest.boards.filter(function(x) { return x.id === id; })[0]; if (!b) return;
    if (boardsManifest.activeBoardId === id) { var other = boardsManifest.boards.filter(function(x) { return x.id !== id && !x.from; })[0] || boardsManifest.boards.filter(function(x) { return x.id !== id; })[0]; if (other) switchToBoard(other.id); }
    if (boardsManifest.activeBoardId === id) return;
    bgClose(id);
    boardsManifest.boards = boardsManifest.boards.filter(function(x) { return x.id !== id; });
    try { localStorage.removeItem(boardStorageKey(id)); localStorage.removeItem(SYNCED_KEY(id)); } catch (e) {}
    saveBoardsManifest(); renderBoardSwitcher(); if (typeof nbRenderSide === 'function') nbRenderSide();
  }
  var shareInBusy = false;
  async function shareIncoming() {
    if (!loadUser() || !boardsManifest || shareInBusy) return;
    shareInBusy = true;
    try {
      var d = await liveApi('/share/incoming'), list = d.shared || [], seen = {}, added = [], changed = false;
      list.forEach(function(e) {
        seen[e.room] = 1;
        var b = boardsManifest.boards.filter(function(x) { return x.room && x.room.id === e.room; })[0];
        if (b) {
          if (b.room.mine) return;
          if (b.perm !== e.perm || b.from !== e.owner.id || b.fromName !== e.owner.name) { b.perm = e.perm; b.from = e.owner.id; b.fromName = e.owner.name; changed = true; }
          if (b.room.title !== e.title) { b.room.title = e.title; b.name = shareNameFor(e.title, e.owner.name, b.id); changed = true; }
        } else {
          var nb = { id: 'shared_' + e.room, room: { id: e.room, title: e.title, mine: false }, from: e.owner.id, fromName: e.owner.name, perm: e.perm };
          nb.name = shareNameFor(e.title, e.owner.name, nb.id);
          boardsManifest.boards.push(nb); added.push(nb); changed = true;
        }
      });
      boardsManifest.boards.filter(function(b) { return b.from && b.room && !b.room.mine && !seen[b.room.id]; }).forEach(function(b) { shareRemoveBoard(b.id); changed = true; });
      if (changed) { saveBoardsManifest(); renderBoardSwitcher(); if (typeof nbRenderSide === 'function') nbRenderSide(); bgSync(); nbApplyReadOnly(); }
      if (added.length) {
        var who = added[0].fromName || 'A friend', sameOwner = added.every(function(x) { return x.from === added[0].from; });
        showToast(added.length === 1 ? who + ' shared “' + added[0].name + '” with you' : sameOwner ? who + ' shared ' + added.length + ' notebooks with you' : added.length + ' notebooks were shared with you');
      }
    } catch (e) {}
    shareInBusy = false;
  }
  setTimeout(shareIncoming, 2500);
  setInterval(function() { if (!document.hidden) shareIncoming(); }, 60000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) { shareIncoming(); shareReconcileSoon(1500); } });
  setTimeout(function() { shareReconcileSoon(0); }, 4000);

  /* view-only notebooks: nothing on the page can be changed */
  var nbRoObserver = null;
  function nbRoSweep(root) {
    (root || document).querySelectorAll('.nbk [contenteditable="true"]').forEach(function(e) { e.setAttribute('contenteditable', 'false'); e.setAttribute('data-ro', '1'); });
    (root || document).querySelectorAll('.nbk .nb-b input, .nbk .nb-b select').forEach(function(e) { if (!e.disabled) { e.disabled = true; e.setAttribute('data-ro', '1'); } });
  }
  function nbApplyReadOnly() {
    var ro = boardPerm(activeBoard()) === 'view';
    document.body.classList.toggle('nb-ro', ro);
    if (ro) {
      nbRoSweep();
      if (!nbRoObserver && window.MutationObserver) { nbRoObserver = new MutationObserver(function() { if (document.body.classList.contains('nb-ro')) nbRoSweep(); }); var host = document.getElementById('sub-board'); if (host) nbRoObserver.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['contenteditable'] }); }
      var ae = document.activeElement; if (ae && ae.closest && ae.closest('.nbk')) ae.blur();
    } else {
      document.querySelectorAll('.nbk [data-ro]').forEach(function(e) { if (e.hasAttribute('contenteditable')) e.setAttribute('contenteditable', 'true'); else e.disabled = false; e.removeAttribute('data-ro'); });
    }
  }
  shareBtn.addEventListener('click', shareModalRender);
  /* how many friends can open a notebook */
  function shareBoardCounts(b, fr) { var c = { edit: 0, view: 0, off: 0 }; (fr || []).forEach(function(f) { c[sharePerm(f.id, b.id)]++; }); return c; }
  window.NotesinoShare = { access: shareAccessInto, own: shareOwnBoards, boardCounts: shareBoardCounts, set: shareSetPerm, setAll: shareSetAll, panel: shareFriendPanel, reconcile: shareReconcileSoon, incoming: shareIncoming, perm: sharePerm, on: shareOn, counts: shareCounts, boardPerm: boardPerm, isShared: shareIsShared, applyRo: nbApplyReadOnly };

  /* ---------- Account sync (same Google account on every device) ----------
     What follows you: your boards (notes, tables, timetable, ...), reminders,
     settings, and the link to your EduPage account. Everything is stored on
     your relay as small named documents, each with its own version, so two
     devices that changed different things merge cleanly and one that changed
     the same thing later wins. EduPage: no password or token is copied; a new
     device signed in with the same Google account is handed its own token by
     the relay. Boards that are live-shared get their content from the room. */
  var SYNC_META_KEY = 'notesino_sync_meta_v1';
  var SYNC_MOD_KEY = 'notesino_sync_mod_v1';
  var SYNC_BACKUP_KEY = 'notesino_precloud_backup_v1';
  var REMINDERS_STORE_KEY = 'notesino-reminders-v1';
  var sync = { busy: false, timer: null, last: 0, status: 'idle', note: '', again: false, eduChecked: '' };

  function syncHash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) { var ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + str.length;
  }
  function syncLoad(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; } }
  function syncStore(key, obj) { try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) {} }
  function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

  /* everything about a notebook that should follow you to your other devices */
  var SYNC_BOARD_FIELDS = ['subject', 'room', 'folder', 'color', 'pinned', 'from', 'fromName', 'perm', 'kind', 'icon', 'iconColor'];
  function syncBoardFields(b) {
    var o = { id: b.id, name: b.name };
    SYNC_BOARD_FIELDS.forEach(function(k) { if (b[k] !== undefined && b[k] !== null && b[k] !== '' && b[k] !== false) o[k] = b[k]; });
    return o;
  }
  function syncManifestDoc() {
    var out = { boards: boardsManifest.boards.map(syncBoardFields) };
    if (Array.isArray(boardsManifest.folders) && boardsManifest.folders.length) out.folders = boardsManifest.folders;
    return JSON.stringify(out);
  }
  function syncLocalDocs() {
    var docs = {};
    docs.reminders = lsGet(REMINDERS_STORE_KEY) || '[]';
    var st = lsGet(SETTINGS_KEY); if (st) docs.settings = st;
    var seen = lsGet(MSG_SEEN_KEY); if (seen) docs.edumsgs = seen;
    var hws = lsGet(HW_SEEN_KEY); if (hws) docs.edu_hw = hws;
    var tss = lsGet(TEST_SEEN_KEY); if (tss) docs.edu_tests = tss;
    docs.manifest = syncManifestDoc();
    boardsManifest.boards.forEach(function(b) {
      if (b.room) return;
      var raw = b.id === boardsManifest.activeBoardId ? lsGet(STORAGE_KEY) : lsGet(boardStorageKey(b.id));
      if (raw) docs['board:' + b.id] = raw;
    });
    return docs;
  }
  function syncIsPristine(docs) {
    if ((docs.reminders || '[]') !== '[]') return false;
    if (boardsManifest.boards.length !== 1) return false;
    var raw = docs['board:' + boardsManifest.boards[0].id];
    if (!raw) return true;
    var st; try { st = JSON.parse(raw); } catch (e) { return false; }
    var n = 0;
    ['notes', 'stickyCanvases', 'textLines', 'tables', 'checklists', 'images', 'videos', 'voiceMemos', 'fileAttachments', 'connections'].forEach(function(k) { n += (st[k] || []).length; });
    n += (st.blocks || []).filter(function(b) { return b.t !== 'text' || nbPlain(b.html); }).length;
    if (st.notes && st.notes.length === 1 && n === 1) { var h = st.notes[0].html || ''; if (!htmlToPlainText(h).trim()) n = 0; }
    var tt = st.timetable && st.timetable.cells ? Object.keys(st.timetable.cells).length : 0;
    return n === 0 && tt === 0 && !(st.subjects && st.subjects.length);
  }

  function syncApi(path, body) {
    var u = loadUser();
    if (!u) return Promise.reject(new Error('Not signed in'));
    return fetch(u.relayUrl + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function(r) { return r.json().catch(function() { return null; }).then(function(d) {
      if (!d || !d.ok) { var e = new Error((d && d.error) || 'The relay did not answer.'); e.step = d && d.step; throw e; }
      return d;
    }); });
  }

  function syncSetStatus(status, note) {
    sync.status = status; sync.note = note || '';
    if (window.nsCloudUpdate) window.nsCloudUpdate();
    var el = document.getElementById('accountSyncStatus');
    if (!el) return;
    var txt = status === 'busy' ? 'Syncing…' : status === 'error' ? ('Could not sync: ' + sync.note) : status === 'paused' ? 'Paused' : status === 'off' ? 'Off' : 'On';
    el.textContent = txt;
  }

  function syncChoice() {
    return new Promise(function(resolve) {
      var sheet = document.getElementById('syncChoiceSheet');
      var done = false;
      function finish(v) { if (done) return; done = true; closeSheets(); resolve(v); }
      document.getElementById('syncChoiceCloud').onclick = function() { finish('cloud'); };
      document.getElementById('syncChoiceDevice').onclick = function() { finish('device'); };
      document.getElementById('syncChoiceLater').onclick = function() { finish(null); };
      openSheet(sheet);
    });
  }

  function syncEditing() {
    var a = document.activeElement;
    return !!(a && a.closest && a.closest('#notesLayer') && a.matches('[contenteditable="true"], input, textarea'));
  }

  function syncApplyDoc(key, d) {
    if (key === 'reminders') { try { localStorage.setItem(REMINDERS_STORE_KEY, d); } catch (e) {} if (window.NotesinoReminders && window.NotesinoReminders.reload) window.NotesinoReminders.reload(); return true; }
    if (key === 'settings') {
      try { localStorage.setItem(SETTINGS_KEY, d); Object.assign(settings, JSON.parse(d)); } catch (e) {}
      applyCursor(); applyMotionAndTags(); refreshSettingsUi(); if (typeof apApply === 'function') { apApply(); renderTimetable(); } return true;
    }
    if (key === 'edumsgs') { try { localStorage.setItem(MSG_SEEN_KEY, d); } catch (e) {} return true; }
    if (key === 'edu_hw') { try { localStorage.setItem(HW_SEEN_KEY, d); } catch (e) {} return true; }
    if (key === 'edu_tests') { try { localStorage.setItem(TEST_SEEN_KEY, d); } catch (e) {} return true; }
    if (key === 'manifest') {
      var remote; try { remote = JSON.parse(d); } catch (e) { return false; }
      if (!remote || !Array.isArray(remote.boards) || !remote.boards.length) return false;
      var keepRooms = {}; boardsManifest.boards.forEach(function(b) { if (b.room) keepRooms[b.id] = b.room; });
      var oldIds = boardsManifest.boards.map(function(b) { return b.id; });
      var oldBoards = boardsManifest.boards.slice();
      boardsManifest.boards = remote.boards.map(function(b) { var o = syncBoardFields(b); if (!o.room && keepRooms[b.id]) o.room = keepRooms[b.id]; return o; });
      if (Array.isArray(remote.folders)) boardsManifest.folders = remote.folders;
      /* shared boards joined on this device stay, even if the cloud list does not know them yet */
      var localShared = oldBoards.filter(function(b) { return b.room && !boardsManifest.boards.some(function(x) { return x.id === b.id || (x.room && x.room.id === b.room.id); }); });
      boardsManifest.boards = boardsManifest.boards.concat(localShared);
      oldIds.forEach(function(id) { if (!boardsManifest.boards.some(function(b) { return b.id === id; }) && id !== boardsManifest.activeBoardId) { try { localStorage.removeItem(boardStorageKey(id)); } catch (e) {} } });
      if (!boardsManifest.boards.some(function(b) { return b.id === boardsManifest.activeBoardId; })) {
        /* the board open here was removed on another device: fall back to the first one */
        var nextId = boardsManifest.boards[0].id;
        var raw = lsGet(boardStorageKey(nextId)); var st = {}; try { st = raw ? JSON.parse(raw) : {}; } catch (e) {}
        boardsManifest.activeBoardId = nextId;
        withStateRestoreGuard(function() { clearWorkspaceUI(); applyState(st); renderTimetable(); });
        saveWorkspaceNow();
        liveOnBoardChanged();
      }
      saveBoardsManifest(); renderBoardSwitcher(); if (typeof nbRenderSide === 'function') nbRenderSide();
      return true;
    }
    if (key.indexOf('board:') === 0) {
      var id = key.slice(6);
      if (!boardsManifest.boards.some(function(b) { return b.id === id; })) return true; // not (yet) one of our boards
      if (boardsManifest.boards.some(function(b) { return b.id === id && b.room; })) return true; // shared boards take their content from the room
      if (id !== boardsManifest.activeBoardId) { try { localStorage.setItem(boardStorageKey(id), d); } catch (e) {} return true; }
      if (syncEditing()) return false; // try again next round, never yank text out from under a finger
      var state; try { state = JSON.parse(d); } catch (e) { return false; }
      try { localStorage.setItem(STORAGE_KEY, d); } catch (e) {}
      withStateRestoreGuard(function() { clearWorkspaceUI(); applyState(state); renderTimetable(); });
      document.getElementById('hint').style.display = 'none';
      return true;
    }
    return true;
  }

  function syncMergeManifests(a, b) {
    try {
      var A = JSON.parse(a), B = JSON.parse(b), ra = A.boards, rb = B.boards, seen = {}, out = [], fseen = {}, fout = [];
      ra.concat(rb).forEach(function(x) { if (!seen[x.id]) { seen[x.id] = 1; out.push(x); } });
      (A.folders || []).concat(B.folders || []).forEach(function(f) { if (f && f.id && !fseen[f.id]) { fseen[f.id] = 1; fout.push(f); } });
      var res = { boards: out }; if (fout.length) res.folders = fout;
      return JSON.stringify(res);
    } catch (e) { return a; }
  }

  async function syncEdu() {
    var u = loadUser(); if (!u) return;
    var conn = loadEduConn();
    var tag = (conn ? conn.token : '-') + '|' + u.token;
    if (sync.eduChecked === tag) return;
    var st = await syncApi('/me/edupage');
    if (conn && !st.linked) await syncApi('/me/edupage/link', { eduToken: conn.token });
    else if (!conn && st.linked) {
      var d = await syncApi('/me/edupage/device', { label: (navigator.platform || 'device').slice(0, 30) });
      if (d.linked) {
        saveEduConn({ relayUrl: u.relayUrl, token: d.token, subdomain: d.subdomain, username: d.username });
        refreshSyncChip(); refreshSettingsUi();
        eduSync('refresh');
        showToast('EduPage connected from your account');
      }
    }
    sync.eduChecked = (loadEduConn() ? loadEduConn().token : '-') + '|' + u.token;
  }

  async function syncCycle(manual) {
    if (!loadUser() || !settings.cloudSync) { syncSetStatus('off'); return; }
    if (sync.busy) { sync.again = true; return; }
    if (!manual && Date.now() - sync.last < 4000) { syncSoon(); return; }
    sync.busy = true; syncSetStatus('busy');
    var note = '';
    try {
      try { await syncEdu(); } catch (e) { note = 'EduPage link: ' + e.message; }
      var idxRes = await syncApi('/me/sync'), index = idxRes.docs || {};
      var local = syncLocalDocs();
      /* 1.75: until the relay has its clean start too, notebooks wait (so old ones cannot come back) */
      if (!idxRes.wipe) [index, local].forEach(function(o) { Object.keys(o).forEach(function(k) { if (k === 'manifest' || k.indexOf('board:') === 0) delete o[k]; }); });
      var meta = syncLoad(SYNC_META_KEY), mod = syncLoad(SYNC_MOD_KEY);
      var first = Object.keys(meta).length === 0;
      var mode = null; // 'cloud' | 'device' on a first sync where both sides hold data
      if (first && Object.keys(index).length) {
        if (syncIsPristine(local)) mode = 'cloud-quiet';
        else {
          var choice = await syncChoice();
          if (!choice) { syncSetStatus('paused', 'choose cloud or this device'); sync.busy = false; return; }
          mode = choice;
          if (choice === 'cloud') {
            try { localStorage.setItem(SYNC_BACKUP_KEY, JSON.stringify({ at: Date.now(), docs: local })); }
            catch (e) { if (!window.confirm('Your data could not be backed up on this device first. Replace it with the cloud data anyway?')) { syncSetStatus('paused'); sync.busy = false; return; } }
          }
        }
      }
      var keys = {}; Object.keys(local).forEach(function(k) { keys[k] = 1; }); Object.keys(index).forEach(function(k) { keys[k] = 1; });
      var pulls = [], pushes = {}, merged = {};
      Object.keys(keys).forEach(function(k) {
        var lv = local[k], rem = index[k], m = meta[k];
        var lh = lv !== undefined ? syncHash(lv) : null;
        if (mode === 'cloud' || mode === 'cloud-quiet') { if (rem) pulls.push(k); return; }
        if (mode === 'device') { if (lv !== undefined) pushes[k] = { d: lv, base: rem ? rem.t : 0 }; else if (rem) pushes[k] = { deleted: true }; return; }
        if (!rem) { if (lv !== undefined) pushes[k] = { d: lv, base: 0 }; return; }
        if (lv === undefined) { pulls.push(k); return; }
        var localChanged = !m || lh !== m.h, remoteChanged = !m || rem.t !== m.t;
        if (!localChanged && !remoteChanged) return;
        if (!localChanged) { pulls.push(k); return; }
        if (!remoteChanged) { pushes[k] = { d: lv, base: rem.t }; return; }
        if (k === 'manifest') { pulls.push(k); merged[k] = true; return; }
        if ((mod[k] || Date.now()) > rem.t) pushes[k] = { d: lv, base: rem.t }; else pulls.push(k);
      });

      // pull
      var applied = 0, deferred = 0;
      if (pulls.length) {
        var got = (await syncApi('/me/sync/pull', { keys: pulls })).docs || {};
        // the manifest first, so boards exist before their content arrives
        pulls.sort(function(a, b) { return a === 'manifest' ? -1 : b === 'manifest' ? 1 : 0; });
        for (var i = 0; i < pulls.length; i++) {
          var k = pulls[i], doc = got[k];
          if (!doc) continue;
          var text = doc.d;
          if (merged[k] && local[k]) {
            text = syncMergeManifests(doc.d, local[k]);
            if (text !== doc.d) pushes[k] = { d: text, base: doc.t };
          }
          if (syncApplyDoc(k, text)) {
            applied++;
            var nowLocal = k.indexOf('board:') === 0 && k.slice(6) === boardsManifest.activeBoardId ? lsGet(STORAGE_KEY) : null;
            var stored = nowLocal !== null ? nowLocal : (k === 'reminders' ? lsGet(REMINDERS_STORE_KEY) : k === 'settings' ? lsGet(SETTINGS_KEY) : k === 'edumsgs' ? lsGet(MSG_SEEN_KEY) : k === 'edu_hw' ? lsGet(HW_SEEN_KEY) : k === 'edu_tests' ? lsGet(TEST_SEEN_KEY) : k === 'manifest' ? syncManifestDoc() : lsGet(boardStorageKey(k.slice(6))));
            meta[k] = { h: syncHash(stored === null || stored === undefined ? text : stored), t: doc.t };
            mod[k] = doc.t;
          } else deferred++;
        }
      }
      // push
      var pushKeys = Object.keys(pushes);
      var tooBig = 0, conflicts = 0;
      if (pushKeys.length) {
        var res = (await syncApi('/me/sync/push', { docs: pushes, gen: 175 })).results || {};
        pushKeys.forEach(function(k) {
          var r = res[k] || {};
          if (r.ok && pushes[k].deleted) { delete meta[k]; }
          else if (r.ok) { meta[k] = { h: syncHash(pushes[k].d), t: r.t }; mod[k] = r.t; }
          else if (r.conflict) conflicts++;
          else if (r.error === 'too-large' || r.error === 'quota') tooBig++;
        });
      }
      syncStore(SYNC_META_KEY, meta); syncStore(SYNC_MOD_KEY, mod);
      sync.last = Date.now();
      var bits = [];
      if (applied) bits.push(applied + ' updated from cloud');
      if (deferred) bits.push('waiting for you to stop typing');
      if (tooBig) bits.push(tooBig + ' too large to sync');
      if (conflicts) { bits.push('syncing again'); sync.again = true; }
      syncSetStatus('ok', (bits.join(' · ') || note));
      if (mode === 'cloud') showToast('Your cloud data is now on this device (old data kept as a backup)');
    } catch (err) {
      syncSetStatus('error', err.message || 'offline');
    } finally {
      sync.busy = false;
      if (sync.again) { sync.again = false; syncSoon(1500); }
    }
  }
  function syncSoon(ms) {
    if (!loadUser() || !settings.cloudSync) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(function() { syncCycle(false); }, ms || 4000);
  }
  window.NotesinoSyncSoon = function() { syncSoon(); };

  function syncBoot() {
    var btn = document.getElementById('accountSyncBtn');
    if (btn) btn.addEventListener('click', function() { sync.eduChecked = ''; syncCycle(true); });
    var tog = document.getElementById('setCloudSync');
    if (tog) tog.addEventListener('change', function() { settings.cloudSync = tog.checked; saveSettings(); if (tog.checked) syncCycle(true); else syncSetStatus('off'); });
    document.addEventListener('visibilitychange', function() { if (!document.hidden) syncSoon(800); });
    window.addEventListener('online', function() { syncSoon(500); });
    setInterval(function() { if (!document.hidden) syncCycle(false); }, 60000);
    syncSetStatus(loadUser() ? 'ok' : 'off');
    if (loadUser()) syncSoon(1200);
  }

  /* ---------- Notifications: connects Reminders + Subject Notes + Timetable ----------
     A subject note that mentions a date ("test tomorrow") becomes a real,
     visible reminder tied to that subject; any reminder that names a
     subject gets enriched with that subject's actual class time/room for
     that date (checking Week A/B where it applies); and, if the user turns
     notifications on, the resulting schedule is kept in sync with a
     Cloudflare Worker (edupage-relay/, extended with push support) that
     sends a real Web Push to every device sharing the same sync code,
     whether or not this tab/app is open at the time. */
  var NOTIFY_PREFS_KEY = 'claude_workspace_notify_prefs_v1';

  function loadNotifyPrefs() {
    try { return JSON.parse(localStorage.getItem(NOTIFY_PREFS_KEY) || '{}') || {}; } catch (err) { return {}; }
  }
  function saveNotifyPrefs(patch) {
    var merged = Object.assign(loadNotifyPrefs(), patch);
    try { localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(merged)); } catch (err) {}
    return merged;
  }

  function htmlToPlainText(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return tmp.textContent || '';
  }

  /* Subject Notes -> Reminders. Re-derives the set of auto-reminders for one
     subject's note text every time it's called, so edits/deletions in the
     note text are reflected (including removing an auto-reminder whose date
     phrase was edited away). Ids are stable per subject+segment-index so
     re-parsing the same text updates in place instead of duplicating. */
  function syncSubjectNoteReminders(subjectId, text) {
    if (!window.NotesinoReminders) return;
    var subject = subjects.filter(function(s) { return s.id === subjectId; })[0];
    if (!subject) return;
    var res = window.NotesinoReminders.parse(text || '');
    res.reminders.slice(0, 10).forEach(function(rem, i) {
      window.NotesinoReminders.upsertAuto('sn-' + subjectId + '-' + i, subject.name + ': ' + rem.title, rem.start, {
        subjectId: subjectId, allDay: rem.allDay
      });
    });
    for (var i = res.reminders.length; i < 10; i++) {
      window.NotesinoReminders.removeAuto('sn-' + subjectId + '-' + i);
    }
  }


  /* Reminders -> Timetable. Finds the longest subject name mentioned in a
     reminder's own title (manual reminders aren't tagged with a subjectId,
     so this is a best-effort text match) -- a subject-note-derived
     reminder already carries subjectId directly. */
  function findSubjectMentioned(text) {
    var lower = (text || '').toLowerCase();
    var best = null;
    subjects.forEach(function(s) {
      var name = (s.name || '').toLowerCase().trim();
      if (name.length < 3) return;
      if (lower.indexOf(name) !== -1 && (!best || name.length > best.name.length)) best = s;
    });
    return best;
  }

  /* Does `subject` actually meet, per the Timetable, on the calendar date
     `dateMs` falls on -- correctly following the Week A/B rotation when
     it's enabled. Returns the matching period (for its room/time) or null. */
  function timetableMatchForSubjectOnDate(subject, dateMs) {
    if (!subject) return null;
    var date = new Date(dateMs);
    var dayCode = JS_DAY_TO_CODE[date.getDay()];
    var dIdx = timetable.days.indexOf(dayCode);
    if (dIdx === -1) return null;
    var cellsMap = ttCellsForWeek(weekLetterForDate(date));
    var name = subject.name.toLowerCase();
    for (var pIdx = 0; pIdx < timetable.periods.length; pIdx++) {
      var entry = cellsMap[ttKey(dIdx, pIdx)];
      if (!entry || entry.free) continue;
      if (ttPlainText(entry.subject || '').toLowerCase().indexOf(name) !== -1) {
        return { period: timetable.periods[pIdx], entry: entry };
      }
    }
    return null;
  }

  /* The final {id,title,body,fireAt} list sent to the relay -- recomputed
     fresh each time rather than stored, so it always reflects the current
     reminders/subjects/timetable without needing invasive change hooks. */
  function computeNotificationItems() {
    if (!window.NotesinoReminders) return [];
    var now = Date.now();
    var horizon = now + 30 * 24 * 60 * 60 * 1000;
    return window.NotesinoReminders.getAll().reduce(function(items, rem) {
      var fireAt = window.NotesinoReminders.nextOccurrence(rem, now);
      if (!fireAt || fireAt < now - 5 * 60 * 1000 || fireAt > horizon) return items;
      /* 1.82: "Tests and homework" switched off in Upozornenia: their reminders stay in the app but don't ring */
      if ((rem.kind === 'test' || rem.kind === 'homework') && settings.alerts && settings.alerts.tests === false) return items;

      var subject = rem.subjectId
        ? subjects.filter(function(s) { return s.id === rem.subjectId; })[0]
        : findSubjectMentioned(rem.title);
      var body = window.NotesinoReminders.whenText(rem);
      if (subject) {
        var match = timetableMatchForSubjectOnDate(subject, fireAt);
        if (match) {
          var bits = [subject.name + ' meets ' + match.period.start + '–' + match.period.end];
          if (match.entry.room) bits.push('Room ' + match.entry.room);
          body = bits.join(' · ');
        }
      }
      items.push({ id: rem.id, title: rem.title, body: body, fireAt: fireAt });
      return items;
    }, []);
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  /* the relay hands out the public half of its signing key */
  var vapidCache = {};
  async function relayVapidKey(relayUrl) {
    if (vapidCache[relayUrl]) return vapidCache[relayUrl];
    var res = await fetch(relayUrl + '/config'), data = await res.json().catch(function() { return null; });
    if (!data || !data.vapidPublicKey) throw new Error('Notifications are not set up on the server yet.');
    return (vapidCache[relayUrl] = data.vapidPublicKey);
  }
  async function subscribeToPush(relayUrl) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      throw new Error('Push notifications are not supported in this browser.');
    }
    var key = await relayVapidKey(relayUrl);
    var permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission was not granted.');
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    /* a subscription made with another key cannot receive: make a new one */
    if (sub && sub.options && sub.options.applicationServerKey) {
      var a = new Uint8Array(sub.options.applicationServerKey), b = urlBase64ToUint8Array(key);
      if (a.length !== b.length || a.some(function(v, i) { return v !== b[i]; })) { await sub.unsubscribe(); sub = null; }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    }
    return sub.toJSON();
  }

  var notificationsPanel = document.getElementById('notificationsPanel');
  var notifyEnabledToggle = document.getElementById('notifyEnabledToggle');
  var notifyRelayInput = document.getElementById('notifyRelayInput');
  var notifySyncCodeInput = document.getElementById('notifySyncCodeInput');
  var notifyGenerateCodeBtn = document.getElementById('notifyGenerateCodeBtn');
  var notifyTestBtn = document.getElementById('notifyTestBtn');
  var notifyStatusEl = document.getElementById('notifyStatus');

  function setNotifyStatus(text, kind) {
    notifyStatusEl.textContent = text;
    notifyStatusEl.className = 'tt-edupage-status' + (kind ? ' ' + kind : '');
  }

  /* ---------- 1.82: Upozornenia ----------
     Which EduPage changes ring (substitutions, new grades, messages, tests and homework the day before), the
     evening overview of tomorrow and quiet hours. Kept in settings (so every device agrees) and sent to the relay,
     which watches EduPage and sends the alerts even when Orbit is closed. */
  var ALERT_DEF = { subs: true, grades: true, messages: false, tests: true, digest: true, digestAt: '19:00', digestDays: [0, 1, 2, 3, 4], quiet: true, quietFrom: '22:00', quietTo: '06:30' };
  function alertPrefs() { return Object.assign({}, ALERT_DEF, settings.alerts || {}); }
  var alertSendT = 0;
  function alertSendPrefs() {
    var c = loadEduConn(); if (!c) return;
    var p = alertPrefs(); p.lang = window.NS_I18N ? NS_I18N.lang() : 'sk';
    fetch(c.relayUrl + '/push/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.token }, body: JSON.stringify(p) }).catch(function() {});
  }
  function alertSave(p) { settings.alerts = p; saveSettings(); clearTimeout(alertSendT); alertSendT = setTimeout(alertSendPrefs, 700); alertRender(); }
  function alertRender() {
    var box = document.getElementById('alertsBox'); if (!box) return;
    var p = alertPrefs(); box.innerHTML = '';
    var sw = function(key, title, sub, ic, color) {
      var row = document.createElement('label'); row.className = 'al-row';
      var i = document.createElement('span'); i.className = 'al-ic'; i.style.background = color; i.innerHTML = ic; row.appendChild(i);
      var t = document.createElement('span'); t.className = 'al-t'; var b = document.createElement('b'); b.textContent = title; t.appendChild(b);
      if (sub) { var sm = document.createElement('small'); sm.textContent = sub; t.appendChild(sm); }
      row.appendChild(t);
      var inp = document.createElement('input'); inp.type = 'checkbox'; inp.className = 'al-sw'; inp.checked = !!p[key];
      inp.addEventListener('change', function() { var q = alertPrefs(); q[key] = inp.checked; alertSave(q); });
      row.appendChild(inp); return row;
    };
    var svg = function(d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; };
    var head = function(t) { var h = document.createElement('div'); h.className = 'al-head'; h.textContent = t; return h; };
    var card = function() { var c = document.createElement('div'); c.className = 'al-card'; return c; };
    box.appendChild(head('EduPage'));
    var c1 = card();
    c1.appendChild(sw('subs', 'Substitutions', 'Changes in the timetable', svg('<path d="M4 7h13l-3-3M20 17H7l3 3"/>'), 'linear-gradient(135deg,#fb923c,#f97316)'));
    c1.appendChild(sw('grades', 'New grades', 'Right after they are written', svg('<circle cx="12" cy="9" r="5"/><path d="M9 13.5L8 21l4-2 4 2-1-7.5"/>'), 'linear-gradient(135deg,#4ade80,#16a34a)'));
    c1.appendChild(sw('messages', 'Messages', 'From teachers and the class', svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'), 'linear-gradient(135deg,#60a5fa,#2563eb)'));
    c1.appendChild(sw('tests', 'Tests and homework', 'The day before', svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>'), 'linear-gradient(135deg,#f472b6,#db2777)'));
    box.appendChild(c1);
    box.appendChild(head('Overview'));
    var c2 = card();
    c2.appendChild(sw('digest', "Tomorrow's overview", 'Timetable, tests, what to bring', svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'), 'linear-gradient(135deg,#a78bfa,#7c3aed)'));
    if (p.digest) {
      var tr = document.createElement('div'); tr.className = 'al-sub-row'; var tl = document.createElement('span'); tl.textContent = 'Time'; tr.appendChild(tl);
      var ti = document.createElement('input'); ti.type = 'time'; ti.className = 'al-time'; ti.value = p.digestAt; ti.setAttribute('aria-label', 'Time of the overview');
      ti.addEventListener('change', function() { if (!ti.value) return; var q = alertPrefs(); q.digestAt = ti.value; alertSave(q); });
      tr.appendChild(ti); c2.appendChild(tr);
      var dr = document.createElement('div'); dr.className = 'al-sub-row'; var dl = document.createElement('span'); dl.textContent = 'Days'; dr.appendChild(dl);
      var chips = document.createElement('span'); chips.className = 'al-days';
      [1, 2, 3, 4, 5, 6, 0].forEach(function(d) {
        var on = p.digestDays.indexOf(d) !== -1, b = document.createElement('button'); b.type = 'button'; b.className = 'al-day' + (on ? ' on' : '');
        b.textContent = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]; b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.addEventListener('click', function() { var q = alertPrefs(), ds = q.digestDays.slice(), k = ds.indexOf(d); if (k === -1) ds.push(d); else ds.splice(k, 1); q.digestDays = ds.sort(); alertSave(q); });
        chips.appendChild(b);
      });
      dr.appendChild(chips); c2.appendChild(dr);
    }
    box.appendChild(c2);
    box.appendChild(head('Quiet mode'));
    var c3 = card();
    c3.appendChild(sw('quiet', 'Quiet hours', p.quietFrom + ' – ' + p.quietTo, svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'), 'linear-gradient(135deg,#94a3b8,#475569)'));
    if (p.quiet) {
      var qr = document.createElement('div'); qr.className = 'al-sub-row'; var ql = document.createElement('span'); ql.textContent = 'From – to'; qr.appendChild(ql);
      var qw = document.createElement('span'); qw.className = 'al-days';
      ['quietFrom', 'quietTo'].forEach(function(k) { var q0 = document.createElement('input'); q0.type = 'time'; q0.className = 'al-time'; q0.value = p[k]; q0.setAttribute('aria-label', k === 'quietFrom' ? 'Quiet from' : 'Quiet until'); q0.addEventListener('change', function() { if (!q0.value) return; var q = alertPrefs(); q[k] = q0.value; alertSave(q); }); qw.appendChild(q0); });
      qr.appendChild(qw); c3.appendChild(qr);
    }
    box.appendChild(c3);
    if (!loadEduConn()) { var n = document.createElement('p'); n.className = 'al-note'; n.textContent = 'Connect EduPage to get these alerts.'; box.appendChild(n); }
  }
  window.NotesinoAlertsRender = alertRender;
  alertRender();
  setTimeout(function() { if (loadEduConn()) alertSendPrefs(); }, 6000);

  function refreshNotifyPanel() {
    var prefs = loadNotifyPrefs();
    notifyEnabledToggle.checked = !!prefs.enabled;
    notifyRelayInput.value = prefs.relayUrl || eduKnownRelay();
    notifySyncCodeInput.value = prefs.syncCode || '';
    var connected = !!loadEduConn();
    document.getElementById('notifyLegacyFields').style.display = connected ? 'none' : 'block';
    document.getElementById('notifyConnectedHint').style.display = connected ? 'block' : 'none';
    setNotifyStatus('', '');
  }
  notificationsPanel.addEventListener('pointerdown', function(e) { e.stopPropagation(); });

  notifyGenerateCodeBtn.addEventListener('click', function() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var code = '';
    for (var i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
    notifySyncCodeInput.value = code;
    saveNotifyPrefs({ syncCode: code });
  });

  /* Push goes through the connected EduPage account (device token) when
     there is one; the old relay-URL + sync-code pair is only a fallback for
     devices that aren't connected. */
  function notifyTarget() {
    var conn = loadEduConn();
    if (conn) return { relayUrl: conn.relayUrl, headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + conn.token }, extra: {} };
    var prefs = loadNotifyPrefs();
    if (!prefs.relayUrl || !prefs.syncCode) return null;
    return { relayUrl: prefs.relayUrl, headers: { 'Content-Type': 'application/json' }, extra: { syncCode: prefs.syncCode } };
  }

  async function syncNotificationItemsNow() {
    if (!loadNotifyPrefs().enabled) return;
    var target = notifyTarget();
    if (!target) return;
    try {
      await fetch(target.relayUrl + '/push/sync', {
        method: 'POST',
        headers: target.headers,
        body: JSON.stringify(Object.assign({ items: computeNotificationItems() }, target.extra))
      });
    } catch (err) {}
  }

  async function applyNotifySettings(showStatus) {
    var enabled = notifyEnabledToggle.checked;
    if (!loadEduConn()) {
      saveNotifyPrefs({
        enabled: enabled,
        relayUrl: sanitizeRelayUrl(notifyRelayInput.value),
        syncCode: notifySyncCodeInput.value.trim().toUpperCase()
      });
    } else {
      saveNotifyPrefs({ enabled: enabled });
    }
    if (!enabled) return;
    var target = notifyTarget();
    if (!target) {
      if (showStatus) setNotifyStatus('Connect EduPage first (Timetable tab), or enter a relay URL and a sync code.', 'error');
      notifyEnabledToggle.checked = false;
      saveNotifyPrefs({ enabled: false });
      return;
    }
    try {
      var subscription = await subscribeToPush(target.relayUrl);
      await fetch(target.relayUrl + '/push/subscribe', {
        method: 'POST',
        headers: target.headers,
        body: JSON.stringify(Object.assign({ subscription: subscription }, target.extra))
      });
      await syncNotificationItemsNow();
      if (showStatus) setNotifyStatus('Notifications are on for this device.', 'ok');
    } catch (err) {
      if (showStatus) setNotifyStatus('Could not enable notifications: ' + (err && err.message ? err.message : err), 'error');
      notifyEnabledToggle.checked = false;
      saveNotifyPrefs({ enabled: false });
    }
  }

  notifyEnabledToggle.addEventListener('change', function() { applyNotifySettings(true); });
  notifyRelayInput.addEventListener('change', function() { saveNotifyPrefs({ relayUrl: sanitizeRelayUrl(notifyRelayInput.value) }); });
  notifySyncCodeInput.addEventListener('change', function() { saveNotifyPrefs({ syncCode: notifySyncCodeInput.value.trim().toUpperCase() }); });

  notifyTestBtn.addEventListener('click', async function() {
    if (!loadEduConn()) {
      saveNotifyPrefs({ relayUrl: sanitizeRelayUrl(notifyRelayInput.value), syncCode: notifySyncCodeInput.value.trim().toUpperCase() });
    }
    var target = notifyTarget();
    if (!target) { setNotifyStatus('Connect EduPage first, or enter a relay URL and a sync code.', 'error'); return; }
    setNotifyStatus('Sending test notification…', '');
    try {
      var res = await fetch(target.relayUrl + '/push/test', {
        method: 'POST', headers: target.headers, body: JSON.stringify(target.extra)
      });
      var data = await res.json().catch(function() { return null; });
      if (!res.ok || !data || data.ok === false) throw new Error((data && data.error) || 'Test failed.');
      setNotifyStatus('Sent to ' + data.sentTo + ' of ' + data.devices + ' device(s).', data.sentTo ? 'ok' : 'error');
    } catch (err) {
      setNotifyStatus('Could not send test: ' + (err && err.message ? err.message : err), 'error');
    }
  });

  setInterval(syncNotificationItemsNow, 2 * 60 * 1000);

  /* 1.5: real notifications on iPhone (Home Screen app) and computers.
     Once alerts are allowed and EduPage is connected, this device subscribes
     by itself and hands the server its schedule, so reminders arrive even
     with Orbit closed. The Android app keeps its own native alarms. */
  var pushAutoTried = false;
  function pushAuto() {
    if (pushAutoTried || window.NotesinoNative || window.TimetableBridge) return;
    if (!('PushManager' in window) || !('serviceWorker' in navigator) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (!loadEduConn() || loadNotifyPrefs().userOff) return;
    pushAutoTried = true;
    if (loadNotifyPrefs().enabled && loadNotifyPrefs().pushOk) { syncNotificationItemsNow(); return; }
    notifyEnabledToggle.checked = true;
    applyNotifySettings(false).then(function() { if (notifyEnabledToggle.checked) saveNotifyPrefs({ pushOk: true }); else pushAutoTried = false; });
  }
  notifyEnabledToggle.addEventListener('change', function() { saveNotifyPrefs({ userOff: !notifyEnabledToggle.checked }); });
  setTimeout(pushAuto, 4000); setInterval(pushAuto, 60 * 1000);
  window.NotesinoPushAuto = function() { pushAutoTried = false; pushAuto(); };

  /* ===================== Notebooks =====================
     The Notes tab is a set of notebooks (one per timetable subject, made for
     you, plus your own). A notebook is a "board" underneath, so saving,
     account sync and live sharing work per notebook as before. Each notebook
     holds pages, and each page is a column of blocks you read top to bottom:
     title, heading, text, checklist, table, photos and divider. Blocks are
     stored one by one (page id + order), so on a shared notebook two people
     can write in different blocks of the same page at the same time. */
  var NB = { pages: [], blocks: [], pageId: null, ready: false, loadedFor: null, focusId: null, pending: {}, typedSince: {}, peersAt: {}, legacy: null };
  var NB_FONTS = { clean: { label: 'Clean', css: 'var(--nb-sans)' }, book: { label: 'Book', css: "'Lora', Georgia, serif", gf: 'Lora:wght@400;600' }, hand: { label: 'Handwritten', css: "'Caveat', 'Comic Sans MS', cursive", gf: 'Caveat:wght@500;700' }, mono: { label: 'Mono', css: "'JetBrains Mono', ui-monospace, monospace", gf: 'JetBrains+Mono:wght@400;600' } };
  var NB_SIZES = { s: { label: 'Small', px: 14 }, m: { label: 'Text', px: 16 }, l: { label: 'Large', px: 19 }, xl: { label: 'Huge', px: 23 } };
  var NB_LAST_KEY = 'notesino_nb_lastpage_v1';
  var NB_TYPES = [
    { t: 'text', label: 'Text', hint: 'Plain writing', key: 't' },
    { t: 'h1', label: 'Title', hint: 'Big section title', key: 'h' },
    { t: 'h2', label: 'Heading', hint: 'Smaller heading', key: 'hh' },
    { t: 'todo', label: 'Checklist', hint: 'Tasks to tick', key: 'c' },
    { t: 'bullets', label: 'List', hint: 'Bulleted list', key: 'l' },
    { t: 'table', label: 'Table', hint: 'Rows and columns', key: 'tab' },
    { t: 'photos', label: 'Photos', hint: 'Photos of notes or the board', key: 'p' },
    { t: 'hr', label: 'Divider', hint: 'A line between parts', key: 'd' },
    { t: 'h3', label: 'Small heading', hint: 'Third-level heading', key: 'hhh' },
    { t: 'numbered', label: 'Numbered list', hint: '1. 2. 3.', key: 'n' },
    { t: 'quote', label: 'Quote', hint: 'A quoted line', key: 'q' },
    { t: 'callout', label: 'Callout', hint: 'A box with an emoji', key: 'co' },
    { t: 'toggle', label: 'Toggle', hint: 'A part that opens and closes', key: 'tg' },
    { t: 'code', label: 'Code', hint: 'Monospace text', key: 'code' }
  ];
  /* blocks that are one piece of formatted text */
  var NB_TEXTY = /^(text|h1|h2|h3|bullets|numbered|quote|code|callout)$/;
  function nbTexty(t) { return NB_TEXTY.test(t); }
  var NB_CALLOUT_EMO = ['💡', '📌', '⚠️', '✅', '❗', '📝', 'ℹ️'];
  var NB_CO_COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  var nbTgOpen = {};

  function nbBoardIdNow() {
    if (boardsManifest) return boardsManifest.activeBoardId;
    try { return (JSON.parse(localStorage.getItem(BOARDS_KEY) || '{}') || {}).activeBoardId || 'default'; } catch (e) { return 'default'; }
  }
  function nbId(prefix) { return (prefix || 'b') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  /* same order on every device: two people adding at the same spot get the same number, so the id breaks the tie */
  function nbOrder(a, b) { return ((a.o || 0) - (b.o || 0)) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0); }
  function nbSortedPages() { return NB.pages.slice().sort(nbOrder); }
  function nbPageBlocks(pid) { return NB.blocks.filter(function(b) { return b.pg === pid; }).sort(nbOrder); }
  function nbBlock(id) { for (var i = 0; i < NB.blocks.length; i++) if (NB.blocks[i].id === id) return NB.blocks[i]; return null; }
  function nbPage(id) { for (var i = 0; i < NB.pages.length; i++) if (NB.pages[i].id === id) return NB.pages[i]; return null; }
  function nbOrderAfter(pid, afterId) {
    var list = nbPageBlocks(pid);
    if (!afterId) return list.length ? list[0].o - 1 : 1;
    var i = list.findIndex(function(b) { return b.id === afterId; });
    if (i < 0 || i === list.length - 1) return (list.length ? list[list.length - 1].o : 0) + 1;
    return (list[i].o + list[i + 1].o) / 2;
  }

  /* ----- clean HTML (other people's text is shown, so only harmless markup stays) ----- */
  var NB_OK_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, MARK: 1, BR: 1, DIV: 1, P: 1, UL: 1, OL: 1, LI: 1, SPAN: 1, SUB: 1, SUP: 1, CODE: 1, A: 1 };
  function nbClean(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function(n) {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) { n.remove(); return; }
        if (n.tagName === 'FONT' && n.getAttribute('color')) { var sp = document.createElement('span'); sp.setAttribute('style', 'color: ' + n.getAttribute('color')); while (n.firstChild) sp.appendChild(n.firstChild); n.parentNode.replaceChild(sp, n); n = sp; }
        if (!NB_OK_TAGS[n.tagName]) {
          if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|svg|SVG|IMG|VIDEO|AUDIO|LINK|META)$/.test(n.tagName)) { n.remove(); return; }
          walk(n); while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); return;
        }
        Array.prototype.slice.call(n.attributes).forEach(function(a) {
          var name = a.name.toLowerCase();
          if (n.tagName === 'A' && name === 'href' && /^https?:\/\//i.test(a.value)) return;
          if (name === 'style') {
            var bg = /background(?:-color)?\s*:\s*(rgb\([\d,\s]+\)|#[0-9a-f]{3,8}|[a-z]+)/i.exec(a.value);
            var fg = /(?:^|;|\s)color\s*:\s*(rgb\([\d,\s]+\)|#[0-9a-f]{3,8}|[a-z]+)/i.exec(a.value);
            var st = [];
            if (bg && !/transparent|initial|inherit/i.test(bg[1])) st.push('background-color: ' + bg[1]);
            if (fg && !/transparent|initial|inherit|currentcolor/i.test(fg[1])) st.push('color: ' + fg[1]);
            if (st.length) { n.setAttribute('style', st.join('; ')); return; }
          }
          n.removeAttribute(a.name);
        });
        if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
        walk(n);
      });
    })(tpl.content);
    return tpl.innerHTML;
  }
  function nbPlain(html) { var d = document.createElement('div'); d.innerHTML = nbClean(html); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }

  /* ----- turning an old free-form board into a first page, in reading order ----- */
  function nbArr(x) { return Array.isArray(x) ? x : []; }
  function nbTableRows(it) {
    var grid = Array.isArray(it.grid) && it.grid.length ? it.grid : Array.isArray(it.rows) ? it.rows : Array.isArray(it.cells) ? it.cells : [];
    var rows = grid.map(function(r) { return nbArr(r).map(function(c) { return nbClean(typeof c === 'string' ? c : (c && (c.html || c.text)) || ''); }); }).filter(function(r) { return r.length; });
    if (!rows.length) {
      var nr = Math.max(1, Math.min(30, parseInt(it.rows, 10) || 3)), nc = Math.max(1, Math.min(8, parseInt(it.cols, 10) || 3));
      for (var i = 0; i < nr; i++) rows.push(new Array(nc).fill(''));
    }
    var width = rows.reduce(function(m, r) { return Math.max(m, r.length); }, 1);
    return rows.map(function(r) { while (r.length < width) r.push(''); return r; });
  }
  function nbMigrate(state, boardId) {
    var items = [];
    var add = function(list, kind) { nbArr(list).forEach(function(it) { if (it && typeof it === 'object') items.push({ k: kind, it: it, y: +it.y || 0, x: +it.x || 0 }); }); };
    add(state.textLines, 'line'); add(state.notes, 'note'); add(state.checklists, 'check'); add(state.tables, 'table');
    add(state.images, 'image'); add(state.folders, 'folder'); add(state.stickyCanvases, 'sticky');
    if (!items.length) return null;
    items.sort(function(a, b) { return Math.abs(a.y - b.y) < 60 ? a.x - b.x : a.y - b.y; });
    var pid = 'mp_' + boardId, blocks = [], o = 1, loose = [];
    var push = function(b, src) { b.id = 'm_' + String(src.linkId || (boardId + '_' + o)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60); b.pg = pid; b.o = o++; blocks.push(b); };
    items.forEach(function(e) {
      var it = e.it;
      try {
        if (e.k === 'line') { var t = nbPlain(it.html || it.text || ''); if (t) push({ t: 'h2', html: nbClean(it.html || t) }, it); }
        else if (e.k === 'note') { var h = typeof it.html === 'string' ? it.html : ''; if (nbPlain(h)) push({ t: 'text', html: nbClean(h) }, it); }
        else if (e.k === 'check') {
          var its = nbArr(it.items).map(function(x) { x = x || {}; return { id: nbId('i'), html: nbClean(x.html || x.text || ''), done: !!(x.done || x.checked) }; }).filter(function(x) { return nbPlain(x.html); });
          if (its.length) push({ t: 'todo', items: its }, it);
        } else if (e.k === 'table') {
          var rows = nbTableRows(it);
          if (rows.some(function(r) { return r.some(function(c) { return nbPlain(c); }); })) push({ t: 'table', rows: rows }, it);
        } else if (e.k === 'image' && it.ph) loose.push({ id: it.ph, name: 'Photo', at: Date.now() });
        else if (e.k === 'folder' && nbArr(it.photos).length) push({ t: 'photos', name: String(it.name || 'Photos'), sort: it.sort || 'az', photos: nbArr(it.photos).filter(function(p) { return p && p.id; }) }, it);
      } catch (err) { if (window.console) console.warn('Orbit: could not move one item into the page', err); }
    });
    if (loose.length) push({ t: 'photos', name: 'Photos', sort: 'new', photos: loose }, { linkId: boardId + '_loose' });
    if (!blocks.length) return null;
    return { pages: [{ id: pid, title: 'Notes', o: 1 }], blocks: blocks };
  }
  /* old pictures saved inside the board (data URLs) move into the photo store */
  function nbAdoptDataImages(list) {
    var imgs = (list || []).filter(function(i) { return i && !i.ph && /^data:image\//.test(i.src || ''); });
    if (!imgs.length) return;
    (async function() {
      var photos = [];
      for (var i = 0; i < imgs.length; i++) {
        try {
          var blob = await (await fetch(imgs[i].src)).blob();
          var prep = await phPrepare(blob), id = phNewId();
          await phPut({ id: id, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: '' });
          photos.push({ id: id, name: 'Picture ' + (i + 1), at: Date.now(), w: prep.w, h: prep.h });
        } catch (e) {}
      }
      if (!photos.length || !NB.pages.length) return;
      var pid = nbSortedPages()[0].id;
      NB.blocks.push({ id: 'm_pics_' + nbBoardIdNow(), pg: pid, o: nbOrderAfter(pid, null) + 0, t: 'photos', name: 'Pictures', sort: 'az', photos: photos });
      NB.legacyDataImagesAdopted = true;
      nbRenderPage(); saveWorkspace(); phFlush();
    })();
  }

  /* applyState hands each board's saved state here */
  function nbLoad(state) {
    var bid = nbBoardIdNow();
    NB.legacy = { notes: state.notes, stickyCanvases: state.stickyCanvases, textLines: state.textLines, tables: state.tables, checklists: state.checklists, images: state.images, videos: state.videos, folders: state.folders };
    NB.pages = Array.isArray(state.pages) ? state.pages.filter(function(p) { return p && p.id; }) : [];
    NB.blocks = Array.isArray(state.blocks) ? state.blocks.filter(function(b) { return b && b.id && b.pg; }) : [];
    if (!NB.pages.length && !state.nbMigrated) {
      try {
        var m = nbMigrate(state, bid);
        if (m) { NB.pages = m.pages; NB.blocks = m.blocks; }
        if (!state.pages) nbAdoptDataImages(state.images);
      } catch (err) { if (window.console) console.warn('Orbit: could not turn this board into a page', err); NB.pages = []; NB.blocks = []; }
    }
    /* anything malformed is dropped from view, never allowed to stop the app */
    NB.blocks = NB.blocks.filter(function(b) {
      if (b.t === 'table') { b.rows = nbArr(b.rows).map(nbArr); if (!b.rows.length) b.rows = [['', ''], ['', '']]; }
      if (b.t === 'todo') b.items = nbArr(b.items).filter(function(i) { return i && typeof i === 'object'; });
      if (b.t === 'photos') b.photos = nbArr(b.photos).filter(function(p) { return p && p.id; });
      return typeof b.t === 'string';
    });
    NB.migrated = true;
    NB.loadedFor = bid;
    var last = syncLoad(NB_LAST_KEY)[bid];
    NB.pageId = last && nbPage(last) ? last : (nbSortedPages()[0] || {}).id || null;
    if (NB.ready) nbRender();
  }
  function nbCollect(st) {
    var L = NB.legacy || {};
    st.notes = L.notes || []; st.stickyCanvases = L.stickyCanvases || []; st.textLines = L.textLines || []; st.tables = L.tables || [];
    st.checklists = L.checklists || []; st.images = L.images || []; st.videos = L.videos || []; st.folders = L.folders || [];
    st.pages = NB.pages; st.blocks = NB.blocks; st.nbMigrated = true;
    return st;
  }
  function nbEnsurePage() {
    if (NB.pages.length) return;
    var b = activeBoard();
    if (b && b.kind === 'materials') return; // subjects appear when something is filed there
    if (b && b.room && !(live.status === 'on' && live.boardId === b.id && live.you)) return; // a shared notebook brings its own pages
    var bid = nbBoardIdNow(), pid = 'p_' + bid + '_1';
    NB.pages.push({ id: pid, title: b && b.subject ? b.name : ((window.NS_I18N && NS_I18N.lang && NS_I18N.lang() === 'sk') ? 'Prvá strana' : 'First page'), o: 1 });
    NB.blocks.push({ id: 'b_' + bid + '_1', pg: pid, o: 1, t: 'text', html: '' });
    NB.pageId = pid;
    saveWorkspace();
  }

  /* ----- one notebook per timetable subject ----- */
  function nbSlug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); }
  function nbTimetableSubjects() {
    var seen = {}, out = [];
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        var e = m[k]; if (!e || e.free) return;
        var n = ttPlainText(e.subject || '').trim();
        if (n && n.length > 1 && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); }
      });
    });
    return out.sort(function(a, b) { return a.localeCompare(b); });
  }
  function nbHidden() { return Array.isArray(settings.nbHidden) ? settings.nbHidden : []; }
  function nbColorFor(b) {
    if (b && b.color) return b.color;
    var c = b && (b.subject ? subjectColor(b.subject) : '');
    return c || '#e6dcff';
  }

  /* ----- the view ----- */
  var nbEl = document.createElement('div');
  nbEl.className = 'nbk';
  var NB_TEXT_COLORS = [['#d44c47', 'Red'], ['#d9730d', 'Orange'], ['#448361', 'Green'], ['#337ea9', 'Blue'], ['#9065b0', 'Purple'], ['#787774', 'Gray']];
  var NB_MARKS = [['#fef08a', 'Yellow'], ['#bbf7d0', 'Green'], ['#bfdbfe', 'Blue'], ['#fbcfe8', 'Pink'], ['#fed7aa', 'Orange'], ['#ddd6fe', 'Violet']];
  function nbMarkColor() { var c = ''; try { c = localStorage.getItem('notesino_mark_color_v1') || ''; } catch (e) {} return NB_MARKS.some(function(m) { return m[0] === c; }) ? c : NB_MARKS[0][0]; }
  function nbHexRgb(h) { return 'rgb(' + parseInt(h.slice(1, 3), 16) + ', ' + parseInt(h.slice(3, 5), 16) + ', ' + parseInt(h.slice(5, 7), 16) + ')'; }
  nbEl.innerHTML =
    '<aside class="nb-side" id="nbSide" aria-label="Notebooks"><div class="nb-side-head"><b>Notebooks</b><span class="nb-side-acts"><button type="button" class="nb-icon" id="nbImportBtn" aria-label="Import from Notion" title="Import from Notion"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg></button><button type="button" class="nb-icon" id="nbNewFolderBtn" aria-label="New folder" title="New folder"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/></svg></button><button type="button" class="nb-icon" id="nbNewBookBtn" aria-label="New notebook" title="New notebook"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M11.5 9v6M8.5 12h6"/></svg></button><button type="button" class="nb-icon nb-side-close" aria-label="Close">&times;</button></span></div>' +
    '<nav class="nb-books" id="nbBooks"></nav><button type="button" class="nb-newbook" id="nbNewBook" hidden>+ New notebook</button></aside>' +
    '<div class="nb-scrim" id="nbScrim"></div>' +
    /* 2.0: the notebooks button is a tab docked to the panel's edge (it used to float in the page) */
    '<button type="button" class="nb-dock" id="nbCrumb" aria-controls="nbSide" aria-expanded="true" aria-label="Hide notebooks" title="Hide notebooks"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15"/><path class="nb-dock-ch" d="M15.5 10l-2 2 2 2"/></svg></button>' +
    '<main class="nb-main" id="nbMain"><div class="nb-paper" id="nbPaper">' +
      '<div class="nb-pagehead"><div class="nb-where"><span class="nb-dot"></span><span class="nb-crumb-path"></span><span class="nb-crumb-name"></span></div>' +
      '<span class="nb-peers" id="nbPeers"></span><button type="button" class="nb-icon nb-mat-btn" id="nbMatBtn" aria-label="Materials" title="Materials"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></button><button type="button" class="nb-icon nb-aa" id="nbAa" aria-label="Font and size" title="Font and size">Aa</button><button type="button" class="nb-icon" id="nbPageMenuBtn" aria-label="Page options" title="Page options"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button></div>' +
      '<h1 class="nb-title" id="nbTitle" contenteditable="true" spellcheck="true" data-ph="Untitled page"></h1>' +
      '<div class="nb-blocks" id="nbBlocks"></div>' +
      '<button type="button" class="nb-addrow" id="nbAddRow"><span>+</span> Add a block <em>or type / in an empty line</em></button>' +
      '<div class="nb-pager" id="nbPager"></div>' +
    '</div></main>' +
    '<div class="nb-pop" id="nbSlash" hidden role="listbox" aria-label="Add a block"></div>' +
    '<div class="nb-pop nb-menu" id="nbMenu" hidden role="menu"></div>' +
    '<div class="nb-pop nb-aa-pop" id="nbAaPop" hidden></div>' +
    '<div class="nb-fmt" id="nbFmt" hidden role="toolbar" aria-label="Formatting"><div class="nb-fmt-main">' +
      '<button type="button" class="nb-fmt-type" data-f="type" aria-label="Block type" title="Block type" aria-haspopup="true"><span class="nb-fmt-type-l">Text</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><span class="sep"></span>' +
      '<button type="button" data-f="bold" aria-label="Bold" title="Bold"><b>B</b></button><button type="button" data-f="italic" aria-label="Italic" title="Italic"><i>I</i></button><button type="button" data-f="underline" aria-label="Underline" title="Underline"><u>U</u></button><span class="sep"></span>' +
      '<span class="nb-mark-grp"><button type="button" data-f="mark" aria-label="Highlight" title="Highlight">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5l5 5L10 19l-5.5.5.5-5.5z"/><path d="M4 21.5h16" class="nb-mark-bar" stroke-width="3"/></svg>' + '</button><button type="button" class="nb-mark-pick" data-f="markpick" aria-label="Highlight colour" title="Highlight colour"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></span><span class="sep"></span>' +
      '<button type="button" class="nb-fmt-aa" data-f="aa" aria-label="Font and size" title="Font and size">Aa</button></div>' +
      '<div class="nb-fmt-pal" role="group" aria-label="Highlight colour"><button type="button" data-f="palback" aria-label="Back" title="Back"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>' + NB_MARKS.map(function(m) { return '<button type="button" class="nb-mk" data-f="mk" data-c="' + m[0] + '" aria-label="' + m[1] + '" title="' + m[1] + '"><span style="background:' + m[0] + '"></span></button>'; }).join('') + '<button type="button" class="nb-mk nb-mk-none" data-f="mk" data-c="none" aria-label="Remove highlight" title="Remove highlight"><span></span></button><span class="sep"></span>' + NB_TEXT_COLORS.map(function(m) { return '<button type="button" class="nb-tc" data-f="tc" data-c="' + m[0] + '" aria-label="' + m[1] + ' text" title="' + m[1] + ' text"><b style="color:' + m[0] + '">A</b></button>'; }).join('') + '<button type="button" class="nb-tc" data-f="tc" data-c="none" aria-label="Normal text colour" title="Normal text colour"><b>A</b></button></div></div>';
  /* 1.99 Readable text on any page: a colour with too little contrast against the page (white on white,
     black on dark) gets a thin automatic halo. The saved colour never changes. */
  function nbLum(c) { var m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c); if (!m) return null; var f = function(v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(+m[1]) + .7152 * f(+m[2]) + .0722 * f(+m[3]); }
  var nbHaloT = 0;
  function nbHalo() {
    clearTimeout(nbHaloT); nbHaloT = setTimeout(function() {
      if (!nbBlocksEl) return; var dark = document.documentElement.getAttribute('data-theme') === 'dark', glass = document.body.getAttribute('data-nbglass') || 'glass';
      /* the page under the text: light or dark theme; a clear page lets the wallpaper through, so there we judge both ways */
      var back = dark ? .02 : .8;
      Array.prototype.forEach.call(nbBlocksEl.querySelectorAll('[style*="color"], font[color], mark, span'), function(e) {
        var l = nbLum(getComputedStyle(e).color); if (l == null) return;
        var ratio = (Math.max(l, back) + .05) / (Math.min(l, back) + .05);
        var bad = ratio < 3 || (glass === 'clear' && ratio < 4.5);
        e.classList.toggle('nb-halo', bad); e.classList.toggle('nb-halo-d', bad && l > .5);
      });
    }, 250);
  }
  window.addEventListener('input', function(e) { if (e.target && e.target.closest && e.target.closest('#nbBlocks')) nbHalo(); }, true);
  var nbBooks, nbBlocksEl, nbTitleEl, nbSlashEl, nbMenuEl, nbFmtEl, nbAaPop;
  function nbInitView() {
    if (NB.ready) return;
    document.getElementById('sub-board').appendChild(nbEl);
    nbBooks = nbEl.querySelector('#nbBooks'); nbBlocksEl = nbEl.querySelector('#nbBlocks'); nbTitleEl = nbEl.querySelector('#nbTitle');
    nbSlashEl = nbEl.querySelector('#nbSlash'); nbMenuEl = nbEl.querySelector('#nbMenu'); nbFmtEl = nbEl.querySelector('#nbFmt'); nbAaPop = nbEl.querySelector('#nbAaPop');
    document.body.classList.add('nb-on');
    NB.ready = true;
    nbWire();
  }
  function nbRender() { if (!NB.ready || !boardsManifest) return; nbEnsurePage(); nbRenderSide(); nbRenderPage(); if (window.NotesinoPaintViews) window.NotesinoPaintViews(); }
  window.NotesinoNbRefresh = nbRender;

  /* ----- the notebook organiser: folders (as deep as you like), pinned notebooks, colours ----- */
  var NB_OPEN_KEY = 'notesino_nb_open_v1';
  var NB_COLORS = ['#c4b5fd', '#93c5fd', '#86efac', '#fde68a', '#fdba74', '#fca5a5', '#f9a8d4', '#5eead4', '#a5b4fc', '#cbd5e1', '#d9f99d', '#e6dcff'];
  var NB_I = {
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    chev: '<path d="M9 6l6 6-6 6"/>', pin: '<path d="M9 4h6l-1 5 3 3H7l3-3zM12 15v5"/>', more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>'
  };
  function nbIco(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 16) + '" height="' + (sz || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NB_I[k] + '</svg>'; }
  function nbFolders() { if (!Array.isArray(boardsManifest.folders)) boardsManifest.folders = []; return boardsManifest.folders; }
  function nbFolder(id) { return nbFolders().filter(function(f) { return f.id === id; })[0] || null; }
  function nbFolderPath(id) { var out = [], guard = 0, f = nbFolder(id); while (f && guard++ < 20) { out.unshift(f); f = nbFolder(f.parent); } return out; }
  function nbOpenState() { try { return JSON.parse(localStorage.getItem(NB_OPEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function nbSetOpen(id, on) { var o = nbOpenState(); if (on) o[id] = 1; else delete o[id]; try { localStorage.setItem(NB_OPEN_KEY, JSON.stringify(o)); } catch (e) {} }
  var nbEditing = null; // { kind: 'folder'|'book'|'newfolder'|'newbook'|'page', id, parent }
  /* 1.80: icons for notebooks, folders and pages, like Notion: in the accent colour, white or black */
  var NB_ICON_SET = {
    book: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h10.5"/>',
    file: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M9.5 12.5h5M9.5 16h5"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    video: '<rect x="3.5" y="6" width="12" height="12" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/>',
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4.5 18l5-5 4 4 2.5-2.5 4 4"/>',
    pdf: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/><path d="M9 16.5v-4h1.5a1.3 1.3 0 0 1 0 2.6H9"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
    flask: '<path d="M9.5 3.5h5M10.5 3.5v6L5 18.5a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5.5-9v-6"/><path d="M7.5 15h9"/>',
    calc: '<rect x="5.5" y="3.5" width="13" height="17" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.7 5.1 3.7 8.5s-1.2 6.2-3.7 8.5c-2.5-2.3-3.7-5.1-3.7-8.5S9.5 5.8 12 3.5z"/>',
    music: '<path d="M9 17.5V5.5l9-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="15.5" cy="15.5" r="2.5"/>',
    code: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4M13.5 5l-3 14"/>',
    heart: '<path d="M12 19.5s-7.5-4.4-7.5-9.7A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.2c0 5.3-7.5 9.7-7.5 9.7z"/>',
    pen: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
    flag: '<path d="M5.5 20.5v-16M5.5 4.5h11l-2 4 2 4h-11"/>'
  };
  function nbIconHtml(o, fallback, sz) {
    var k = (o && o.icon && NB_ICON_SET[o.icon]) ? o.icon : fallback, col = (o && o.iconColor) || 'accent';
    return '<span class="nb-ic nb-ic-' + col + '"><svg viewBox="0 0 24 24" width="' + (sz || 16) + '" height="' + (sz || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NB_ICON_SET[k] + '</svg></span>';
  }
  function nbPickIcon(anchor, obj, fallback, onChange) {
    nbMenuEl.innerHTML = '';
    var cols = document.createElement('div'); cols.className = 'nb-ic-cols';
    ['accent', 'white', 'black'].forEach(function(c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-ic-col nb-ic-col-' + c + (((obj.iconColor || 'accent') === c) ? ' on' : ''); b.setAttribute('aria-label', { accent: 'Accent colour', white: 'White', black: 'Black' }[c]); b.title = b.getAttribute('aria-label');
      b.addEventListener('click', function() { obj.iconColor = c; onChange(); nbPickIcon(anchor, obj, fallback, onChange); });
      cols.appendChild(b);
    });
    nbMenuEl.appendChild(cols);
    var g = document.createElement('div'); g.className = 'nb-ic-grid';
    Object.keys(NB_ICON_SET).forEach(function(k) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-ic-pick' + (((obj.icon || fallback) === k) ? ' on' : ''); b.setAttribute('aria-label', k);
      b.innerHTML = nbIconHtml({ icon: k, iconColor: obj.iconColor }, k, 18);
      b.addEventListener('click', function() { obj.icon = k; onChange(); nbMenuEl.hidden = true; });
      g.appendChild(b);
    });
    nbMenuEl.appendChild(g);
    nbPlace(nbMenuEl, anchor);
  }
  /* hold (phone) or right-click (computer) opens an item's actions */
  function nbHold(el, fn) {
    var t = null, sx = 0, sy = 0, fired = false;
    el.addEventListener('contextmenu', function(e) { e.preventDefault(); fired = false; fn(e); });
    el.addEventListener('pointerdown', function(e) {
      if (e.pointerType === 'mouse') return;
      fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(t);
      t = setTimeout(function() { fired = true; if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) {} } fn(e); }, 480);
    });
    el.addEventListener('pointermove', function(e) { if (t && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) { clearTimeout(t); t = null; } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function(ev) { el.addEventListener(ev, function() { clearTimeout(t); t = null; }); });
    el.addEventListener('click', function(e) { if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
  }
  function nbNewBookInline(folderId) {
    if (folderId) nbSetOpen(folderId, true);
    nbEditing = { kind: 'newbook', id: 'nb_new', folder: folderId || null };
    nbOpenDrawer(); nbRenderSide();
  }
  function nbNewBookRow(folderId, depth) {
    var wrap = document.createElement('div'); wrap.className = 'nb-book nb-tree'; wrap.dataset.d = String(depth); wrap.style.setProperty('--d', depth);
    var row = document.createElement('div'); row.className = 'nb-book-row'; row.insertAdjacentHTML('beforeend', nbIconHtml(null, 'book'));
    row.appendChild(nbInlineInput('', function(v) {
      if (v) {
        var id = 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000), nb = { id: id, name: v };
        if (folderId && nbFolder(folderId)) nb.folder = folderId;
        boardsManifest.boards.push(nb); saveBoardsManifest(); renderBoardSwitcher(); switchToBoard(id); nbCloseDrawerIfPhone(true);
      }
      nbRenderSide();
    }));
    wrap.appendChild(row); return wrap;
  }
  function nbInlineInput(value, onDone) {
    var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'nb-inline'; inp.value = value || ''; inp.maxLength = 60; inp.setAttribute('aria-label', 'Name');
    var done = false, finish = function(save) { if (done) return; done = true; nbEditing = null; onDone(save ? inp.value.trim() : null); };
    inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', function() { finish(true); });
    setTimeout(function() { inp.focus(); inp.select(); }, 30);
    return inp;
  }
  function nbNewFolder(parent) {
    var f = { id: 'f_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: '', parent: parent || null };
    nbEditing = { kind: 'newfolder', id: f.id, parent: f.parent, obj: f };
    if (parent) nbSetOpen(parent, true);
    nbOpenDrawer(); nbRenderSide();
  }
  function nbNewBookIn(folderId) { nbNewBookInline(folderId || null); }
  function nbDeleteFolder(f) {
    var inside = boardsManifest.boards.filter(function(b) { return b.folder === f.id; }).length + nbFolders().filter(function(x) { return x.parent === f.id; }).length;
    var before = { folders: JSON.stringify(nbFolders()), at: boardsManifest.boards.map(function(b) { return [b.id, b.folder]; }) };
    boardsManifest.boards.forEach(function(b) { if (b.folder === f.id) { if (f.parent) b.folder = f.parent; else delete b.folder; } });
    nbFolders().forEach(function(x) { if (x.parent === f.id) x.parent = f.parent || null; });
    boardsManifest.folders = nbFolders().filter(function(x) { return x.id !== f.id; });
    saveBoardsManifest(); nbRenderSide(); nbRenderCrumb();
    showToast('Folder deleted', function() {
      boardsManifest.folders = JSON.parse(before.folders);
      before.at.forEach(function(x) { var b = boardsManifest.boards.find(function(y) { return y.id === x[0]; }); if (!b) return; if (x[1]) b.folder = x[1]; else delete b.folder; });
      saveBoardsManifest(); nbRenderSide(); nbRenderCrumb();
    });
  }
  /* pick a folder: a small menu of the whole tree */
  function nbPickFolder(anchor, currentId, exclude, onPick) {
    nbMenuEl.innerHTML = '';
    var add = function(label, id, depth, dis) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item nb-menu-item nb-pick' + (id === currentId ? ' on' : ''); b.setAttribute('role', 'menuitem');
      b.style.paddingLeft = (12 + depth * 16) + 'px'; b.innerHTML = nbIco(id ? 'folder' : 'chev', 15) + '<span></span>'; b.querySelector('span').textContent = label; b.disabled = !!dis;
      b.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(id); });
      nbMenuEl.appendChild(b);
    };
    add('Top level', null, 0, currentId == null);
    var walk = function(parent, depth) { nbFolders().filter(function(f) { return (f.parent || null) === parent; }).sort(function(a, b) { return a.name.localeCompare(b.name); }).forEach(function(f) { var blocked = exclude && (f.id === exclude || nbFolderPath(f.id).some(function(x) { return x.id === exclude; })); add(f.name, f.id, depth + 1, blocked || f.id === currentId); if (!blocked) walk(f.id, depth + 1); }); };
    walk(null, 0);
    nbPlace(nbMenuEl, anchor);
  }
  function nbPickColor(anchor, current, onPick) {
    nbMenuEl.innerHTML = '';
    var g = document.createElement('div'); g.className = 'nb-swatches'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Colour');
    NB_COLORS.forEach(function(c) { var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-sw' + (c === current ? ' on' : ''); b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c); b.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(c); }); g.appendChild(b); });
    var none = document.createElement('button'); none.type = 'button'; none.className = 'nb-sw nb-sw-none'; none.setAttribute('aria-label', 'Default colour'); none.title = 'Default'; none.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(''); }); g.appendChild(none);
    nbMenuEl.appendChild(g);
    nbPlace(nbMenuEl, anchor);
  }
  function nbBookMenu(more, b) {
    if (b.from) { nbOpenMenu(more, [{ label: 'Shared by ' + (b.fromName || 'a friend') + (b.perm === 'view' ? ' · view only' : ' · you can edit'), run: function() { nbCloseDrawer(); if (b.id !== boardsManifest.activeBoardId) switchToBoard(b.id); document.getElementById('shareBtn').click(); } }]); return; }
    nbOpenMenu(more, [
      { label: b.pinned ? 'Unpin' : 'Pin to top', run: function() { if (b.pinned) delete b.pinned; else b.pinned = true; saveBoardsManifest(); nbRenderSide(); } },
      { label: 'Rename', run: function() { nbEditing = { kind: 'book', id: b.id }; nbRenderSide(); } },
      { label: 'Icon…', run: function() { nbPickIcon(more, b, 'book', function() { saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { label: 'Colour…', run: function() { nbPickColor(more, b.color, function(c) { if (c) b.color = c; else delete b.color; saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { label: 'Move to…', run: function() { nbPickFolder(more, b.folder || null, null, function(fid) { if (fid) b.folder = fid; else delete b.folder; if (fid) nbSetOpen(fid, true); saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { sep: true },
      { label: 'Delete notebook', danger: true, run: function() { nbCloseDrawer(); nbDeleteNotebook(b); } }
    ]);
  }
  function nbFolderMenu(more, f) {
    nbOpenMenu(more, [
      { label: 'New notebook here', run: function() { nbNewBookInline(f.id); } },
      { label: 'New subfolder', run: function() { nbNewFolder(f.id); } },
      { sep: true },
      { label: 'Rename', run: function() { nbEditing = { kind: 'folder', id: f.id }; nbRenderSide(); } },
      { label: 'Icon…', run: function() { nbPickIcon(more, f, 'folder', function() { saveBoardsManifest(); nbRenderSide(); }); } },
      { label: 'Colour…', run: function() { nbPickColor(more, f.color, function(c) { if (c) f.color = c; else delete f.color; saveBoardsManifest(); nbRenderSide(); }); } },
      { label: 'Move to…', run: function() { nbPickFolder(more, f.parent || null, f.id, function(fid) { f.parent = fid || null; saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { sep: true },
      { label: 'Delete folder', danger: true, run: function() { nbDeleteFolder(f); } }
    ]);
  }
  function nbBookRow(b, cur, depth) {
    var on = cur && b.id === cur.id;
    var wrap = document.createElement('div'); wrap.className = 'nb-book nb-tree' + (on ? ' on' : ''); wrap.style.setProperty('--d', depth > 0 ? depth : 0); wrap.dataset.d = String(depth > 0 ? depth : 0);
    var row = document.createElement('div'); row.className = 'nb-book-row';
    if (nbEditing && nbEditing.kind === 'book' && nbEditing.id === b.id) {
      row.insertAdjacentHTML('beforeend', nbIconHtml(b, 'book'));
      row.appendChild(nbInlineInput(b.name, function(v) { if (v) { b.name = v; saveBoardsManifest(); renderBoardSwitcher(); } nbRenderSide(); nbRenderCrumb(); }));
      wrap.appendChild(row); return wrap;
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nb-book-btn';
    btn.insertAdjacentHTML('beforeend', nbIconHtml(b, 'book'));
    var nm = document.createElement('span'); nm.className = 'nb-book-name'; nm.textContent = b.name;
    btn.appendChild(nm);
    if (b.pinned && depth === -1) { var pn = document.createElement('span'); pn.className = 'nb-pin'; pn.innerHTML = nbIco('pin', 13); btn.appendChild(pn); }
    if (b.from) {
      if (b.perm === 'view') { var ro = document.createElement('span'); ro.className = 'nb-ro-badge'; ro.title = 'View only'; ro.setAttribute('aria-label', 'view only'); ro.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>'; btn.appendChild(ro); }
    } else if (b.room && (!window.NotesinoShare || window.NotesinoShare.isShared(b) || !b.room.mine)) { var sh = document.createElement('span'); sh.className = 'nb-shared'; sh.title = 'Shared with friends'; sh.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 15c2.4 0 4.2 1.2 5 3.6"/></svg>'; btn.appendChild(sh); }
    if (!on && window.NotesinoBgLive && window.NotesinoBgLive.unread[b.id]) { var nu = document.createElement('span'); nu.className = 'nb-new'; nu.title = 'New changes from friends'; nu.setAttribute('aria-label', 'new changes'); btn.appendChild(nu); }
    btn.addEventListener('click', function(e) {
      /* tap the open notebook's name again to rename it */
      if (on && !b.from && e.target.closest('.nb-book-name')) { nbEditing = { kind: 'book', id: b.id }; nbRenderSide(); return; }
      if (!on) switchToBoard(b.id); nbCloseDrawerIfPhone(true);
    });
    nbHold(btn, function() { nbBookMenu(btn, b); });
    row.appendChild(btn); wrap.appendChild(row);
    if (on && depth !== -1) {
      var pl = document.createElement('div'); pl.className = 'nb-pages';
      nbSortedPages().forEach(function(p) {
        if (nbEditing && nbEditing.kind === 'page' && nbEditing.id === p.id) {
          var er = document.createElement('div'); er.className = 'nb-page-btn nb-page-edit'; er.insertAdjacentHTML('beforeend', nbIconHtml(p, 'file', 14));
          er.appendChild(nbInlineInput(p.title || '', function(v) { if (v) { p.title = v; saveWorkspace(); nbLiveSoon && nbLiveSoon(); nbRenderPage(); } nbRenderSide(); }));
          pl.appendChild(er); return;
        }
        var pb = document.createElement('button'); pb.type = 'button'; pb.className = 'nb-page-btn' + (p.id === NB.pageId ? ' on' : '');
        pb.insertAdjacentHTML('beforeend', nbIconHtml(p, 'file', 14));
        var pt = document.createElement('span'); pt.className = 'nb-page-name'; pt.textContent = p.title || 'Untitled page'; pb.appendChild(pt);
        pb.addEventListener('click', function() {
          if (p.id === NB.pageId && !document.body.classList.contains('nb-ro')) { nbEditing = { kind: 'page', id: p.id }; nbRenderSide(); return; }
          nbOpenPage(p.id); nbCloseDrawerIfPhone(true);
        });
        nbHold(pb, function() {
          if (document.body.classList.contains('nb-ro')) return;
          nbOpenMenu(pb, [
            { label: 'Rename', run: function() { nbEditing = { kind: 'page', id: p.id }; nbRenderSide(); } },
            { label: 'Icon…', run: function() { nbPickIcon(pb, p, 'file', function() { saveWorkspace(); nbLiveSoon && nbLiveSoon(); nbRenderSide(); }); } }
          ]);
        });
        pl.appendChild(pb);
      });
      var np = document.createElement('button'); np.type = 'button'; np.className = 'nb-page-btn nb-page-new'; np.textContent = '+ New page';
      np.addEventListener('click', function() { nbNewPage(); nbCloseDrawerIfPhone(true); });
      pl.appendChild(np);
      wrap.appendChild(pl);
    }
    return wrap;
  }
  function nbFolderRow(f, depth, count, virtual) {
    var open = virtual ? !nbOpenState()['x:' + f.id] : !!nbOpenState()[f.id];
    var wrap = document.createElement('div'); wrap.className = 'nb-folder nb-tree' + (open ? ' open' : '') + (virtual ? ' nb-from-folder' : ''); wrap.style.setProperty('--d', depth); wrap.dataset.d = String(depth);
    var row = document.createElement('div'); row.className = 'nb-folder-row';
    var ic = document.createElement('span'); ic.className = 'nb-folder-ic'; ic.innerHTML = virtual ? '<span class="nb-ic nb-ic-accent nb-ic-av">' + String(f.name || '?').trim().charAt(0).toUpperCase() + '</span>' : nbIconHtml(f, 'folder', 16); if (f.color && !f.iconColor) { var svg0 = ic.querySelector('.nb-ic'); if (svg0) svg0.style.color = f.color; }
    if (nbEditing && (nbEditing.kind === 'folder' || nbEditing.kind === 'newfolder') && nbEditing.id === f.id) {
      var chev0 = document.createElement('span'); chev0.className = 'nb-chev'; chev0.innerHTML = nbIco('chev', 14); row.appendChild(chev0); row.appendChild(ic);
      row.appendChild(nbInlineInput(f.name, function(v) {
        if (nbEditing === null && v) { f.name = v; if (!nbFolder(f.id)) nbFolders().push(f); saveBoardsManifest(); }
        nbRenderSide(); nbRenderCrumb();
      }));
      wrap.appendChild(row); return wrap;
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nb-folder-btn'; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.innerHTML = '<span class="nb-chev">' + nbIco('chev', 13) + '</span>'; btn.appendChild(ic);
    var nm = document.createElement('span'); nm.className = 'nb-book-name' + (virtual ? ' no-i18n' : ''); nm.textContent = f.name; btn.appendChild(nm);
    var ct = document.createElement('span'); ct.className = 'nb-count'; ct.textContent = String(count); btn.appendChild(ct);
    btn.addEventListener('click', function() { if (virtual) nbSetOpen('x:' + f.id, open); else nbSetOpen(f.id, !open); nbRenderSide(); });
    row.appendChild(btn);
    if (!virtual) {
      nbHold(btn, function() { nbFolderMenu(btn, f); });
      var add = document.createElement('button'); add.type = 'button'; add.className = 'nb-icon nb-folder-add'; add.setAttribute('aria-label', 'New notebook in ' + f.name); add.title = 'New notebook here';
      add.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      add.addEventListener('click', function(e) { e.stopPropagation(); nbNewBookInline(f.id); });
      row.appendChild(add);
    }
    wrap.appendChild(row);
    return wrap;
  }
  function nbRenderSide() {
    if (!NB.ready || !boardsManifest) return;
    var cur = activeBoard(), folders = nbFolders();
    var openSt = nbOpenState();
    /* when you arrive in a notebook its folders open once; after that you can fold them freely */
    if (cur && cur.folder && NB.treeOpenedFor !== cur.id) { nbFolderPath(cur.folder).forEach(function(f) { openSt[f.id] = 1; nbSetOpen(f.id, true); }); }
    NB.treeOpenedFor = cur ? cur.id : null;
    var mine = boardsManifest.boards.filter(function(b) { return !b.from && b.kind !== 'materials'; });
    var byName = function(a, b) { return String(a.name).localeCompare(String(b.name)); };
    nbBooks.innerHTML = '';
    /* 1.7: the materials library sits on top */
    var me = document.createElement('button'); me.type = 'button'; me.className = 'nb-mat-entry' + (cur && cur.kind === 'materials' ? ' on' : '');
    me.innerHTML = '<span class="nb-mat-ic"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 13h10" stroke-linecap="round"/></svg></span><span><b>Materials</b><small>Photos and PDFs</small></span>';
    me.addEventListener('click', function() { matOpen(''); });
    nbBooks.appendChild(me);
    var pinned = mine.filter(function(b) { return b.pinned; }).sort(byName);
    if (pinned.length) {
      var ph = document.createElement('div'); ph.className = 'nb-from-head'; ph.textContent = 'Pinned'; nbBooks.appendChild(ph);
      pinned.forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, -1)); });
      var lh = document.createElement('div'); lh.className = 'nb-from-head'; lh.textContent = 'All notebooks'; nbBooks.appendChild(lh);
    }
    var countIn = function(fid) { var n = mine.filter(function(b) { return b.folder === fid; }).length; folders.forEach(function(x) { if (x.parent === fid) n += countIn(x.id); }); return n; };
    var walk = function(parent, depth) {
      var subs = folders.filter(function(f) { return (f.parent || null) === parent && nbFolder(f.id); }).sort(byName);
      if (nbEditing && nbEditing.kind === 'newfolder' && (nbEditing.parent || null) === parent) subs = subs.concat([nbEditing.obj]);
      subs.forEach(function(f) {
        nbBooks.appendChild(nbFolderRow(f, depth, countIn(f.id)));
        if (openSt[f.id] && nbFolder(f.id)) walk(f.id, depth + 1);
      });
      var known = function(b) { return b.folder && nbFolder(b.folder); };
      mine.filter(function(b) { return parent ? b.folder === parent : !known(b); }).sort(function(a, b) { return (a.subject ? 1 : 0) - (b.subject ? 1 : 0) || (a.subject ? byName(a, b) : 0); })
        .forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, depth)); });
      if (nbEditing && nbEditing.kind === 'newbook' && (nbEditing.folder || null) === parent) nbBooks.appendChild(nbNewBookRow(parent, depth));
    };
    walk(null, 0);
    /* 1.80: what friends shared sits in one folder per person */
    var shared = boardsManifest.boards.filter(function(b) { return b.from; }), owners = [];
    shared.forEach(function(b) { if (owners.indexOf(b.from) === -1) owners.push(b.from); });
    if (owners.length) { var sh0 = document.createElement('div'); sh0.className = 'nb-from-head'; sh0.textContent = 'Shared with me'; nbBooks.appendChild(sh0); }
    owners.map(function(o) { var list = shared.filter(function(b) { return b.from === o; }).sort(byName); return { id: 'from:' + o, name: list[0].fromName || 'Friend', list: list }; })
      .sort(function(a, b) { return a.name.localeCompare(b.name); })
      .forEach(function(g) {
        if (cur && cur.from && 'from:' + cur.from === g.id && openSt['x:' + g.id]) { nbSetOpen('x:' + g.id, false); delete openSt['x:' + g.id]; }
        nbBooks.appendChild(nbFolderRow({ id: g.id, name: g.name }, 0, g.list.length, true));
        if (!openSt['x:' + g.id]) g.list.forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, 1)); });
      });
  }
  /* the page header: one sidebar button with where you are */
  function nbRenderCrumb() {
    if (!NB.ready) return;
    var b = activeBoard(), crumb = nbEl.querySelector('.nb-where'); if (!crumb) return;
    crumb.querySelector('.nb-crumb-name').textContent = b ? b.name : '';
    crumb.querySelector('.nb-dot').style.background = nbColorFor(b);
    crumb.querySelector('.nb-crumb-path').textContent = b && b.folder ? nbFolderPath(b.folder).map(function(f) { return f.name; }).join(' › ') + ' ›' : '';
  }
  function nbToggleSide() {
    if (window.matchMedia('(max-width: 899px)').matches) { if (nbEl.classList.contains('drawer')) nbCloseDrawer(); else nbOpenDrawer(); return; }
    var off = !nbEl.classList.contains('side-off'); nbEl.classList.toggle('side-off', off);
    try { localStorage.setItem('notesino_nb_side_off_v1', off ? '1' : ''); } catch (e) {}
    nbDockSync();
  }
  /* the docked tab says whether the panel is open */
  function nbDockSync() {
    var d = document.getElementById('nbCrumb'); if (!d) return;
    var phone = window.matchMedia('(max-width: 899px)').matches, open = phone ? nbEl.classList.contains('drawer') : !nbEl.classList.contains('side-off');
    var lb = NS_I18N.t(open ? 'Hide notebooks' : 'Show notebooks');
    d.setAttribute('aria-expanded', open ? 'true' : 'false'); d.setAttribute('aria-label', lb); d.title = lb; d.classList.toggle('open', open);
  }
  function nbDeleteNotebook(b) {
    if (boardsManifest.boards.length <= 1) { showToast('Keep at least one notebook'); return; }
    if (b.subject) { var h = nbHidden().slice(); var sl = nbSlug(b.subject); if (h.indexOf(sl) === -1) h.push(sl); settings.nbHidden = h; saveSettings(); }
    deleteBoard(b.id);
    nbRenderSide();
  }

  function nbPageNow() { return nbPage(NB.pageId) || nbSortedPages()[0] || null; }
  function nbApplyPageStyle(p) {
    var f = NB_FONTS[(p && p.font) || 'clean'] || NB_FONTS.clean, sz = NB_SIZES[(p && p.size) || 'm'] || NB_SIZES.m;
    if (f.gf) nbLoadFont(f.gf);
    var paper = document.getElementById('nbPaper');
    paper.style.setProperty('--nb-font', f.css);
    paper.style.setProperty('--nb-size', sz.px + 'px');
    paper.dataset.font = (p && p.font) || 'clean';
  }
  var nbFontsLoaded = {};
  function nbLoadFont(spec) {
    if (nbFontsLoaded[spec]) return; nbFontsLoaded[spec] = 1;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + spec + '&display=swap'; document.head.appendChild(l);
  }
  function nbRenderPage() {
    nbHalo();
    if (!NB.ready || !boardsManifest) return;
    if (matIsOpen()) { matRender(); return; }
    document.body.classList.remove('nb-mat-on');
    var p = nbPageNow(), b = activeBoard();
    nbRenderCrumb();
    document.getElementById('nbPaper').style.setProperty('--nb-accent', nbColorFor(b));
    if (!p) { nbBlocksEl.innerHTML = ''; nbTitleEl.textContent = ''; nbTitleEl.setAttribute('contenteditable', 'false'); return; }
    nbTitleEl.setAttribute('contenteditable', 'true');
    NB.pageId = p.id;
    nbApplyPageStyle(p);
    if (document.activeElement !== nbTitleEl) nbTitleEl.textContent = p.title || '';
    /* update in place: blocks are patched or moved one by one, and the block
       someone is typing in is never taken out of the page (that would drop
       the caret and close the phone keyboard) */
    var existing = {}, ae = document.activeElement, prev = null;
    Array.prototype.slice.call(nbBlocksEl.children).forEach(function(el) { if (el.dataset && el.dataset.id) existing[el.dataset.id] = el; else el.remove(); });
    nbPageBlocks(p.id).forEach(function(bl) {
      var el = existing[bl.id], sig = nbSig(bl);
      if (el) {
        delete existing[bl.id];
        if (el.__sig !== sig) { /* a friend's change to the block being typed in waits in NB.pending, so this is a local change */
          if (nbPatchText(el, bl)) el.__sig = sig;
          else { var fresh = nbBlockEl(bl); nbBlocksEl.replaceChild(fresh, el); el = fresh; }
        }
      } else el = nbBlockEl(bl);
      var want = prev ? prev.nextSibling : nbBlocksEl.firstChild;
      if (want !== el && !el.contains(ae)) nbBlocksEl.insertBefore(el, want);
      prev = el;
    });
    Object.keys(existing).forEach(function(id) { existing[id].remove(); });
    nbRenderPager();
    nbRenderPeers();
    var st = syncLoad(NB_LAST_KEY); st[nbBoardIdNow()] = p.id; syncStore(NB_LAST_KEY, st);
  }
  function nbRenderPager() {
    var pages = nbSortedPages(), i = pages.findIndex(function(p) { return p.id === NB.pageId; });
    var pg = document.getElementById('nbPager'); pg.innerHTML = '';
    if (pages.length < 2) return;
    var mk = function(p, dir) {
      var a = document.createElement('button'); a.type = 'button'; a.className = 'nb-pager-btn ' + dir;
      a.innerHTML = '<small>' + (dir === 'prev' ? '← Previous' : 'Next →') + '</small><b></b>';
      a.querySelector('b').textContent = p.title || 'Untitled page';
      a.addEventListener('click', function() { nbOpenPage(p.id, dir === 'prev' ? -1 : 1); });
      pg.appendChild(a);
    };
    if (i > 0) mk(pages[i - 1], 'prev'); else pg.appendChild(document.createElement('span'));
    if (i < pages.length - 1) mk(pages[i + 1], 'next');
  }
  function nbSig(bl) { return JSON.stringify(bl); }
  function nbOpenPage(id, dir) {
    if (!nbPage(id)) return;
    NB.pageId = id; NB.focusId = null;
    nbHidePops();
    nbRenderPage(); nbRenderSide();
    var main = document.getElementById('nbMain'); main.scrollTop = 0;
    if (dir && !prefersReducedMotion()) document.getElementById('nbPaper').animate([{ opacity: 0, transform: 'translateX(' + (dir * 28) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function prefersReducedMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function nbNewPage() {
    var pages = nbSortedPages(), pid = nbId('p');
    NB.pages.push({ id: pid, title: '', o: (pages.length ? pages[pages.length - 1].o : 0) + 1 });
    NB.blocks.push({ id: nbId('b'), pg: pid, o: 1, t: 'text', html: '' });
    saveWorkspace();
    nbOpenPage(pid, 1);
    setTimeout(function() { nbTitleEl.focus(); }, 30);
  }

  /* ----- blocks ----- */
  function nbBlockEl(bl) {
    var el = document.createElement('div');
    el.className = 'nb-b nb-' + bl.t; el.dataset.id = bl.id; el.__sig = nbSig(bl);
    var grip = document.createElement('button'); grip.type = 'button'; grip.className = 'nb-grip'; grip.setAttribute('aria-label', 'Block options');
    grip.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
    el.appendChild(grip);
    var plus = document.createElement('button'); plus.type = 'button'; plus.className = 'nb-plus'; plus.setAttribute('aria-label', 'Add a block'); plus.title = 'Add a block';
    plus.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    el.appendChild(plus);
    var c = document.createElement('div'); c.className = 'nb-c'; el.appendChild(c);
    if (nbTexty(bl.t)) {
      var ed = document.createElement('div'); ed.className = 'nb-ed'; ed.contentEditable = 'true'; ed.spellcheck = bl.t !== 'code';
      ed.setAttribute('data-ph', { h1: 'Title', h2: 'Heading', h3: 'Small heading', bullets: 'List', numbered: 'List', quote: 'Quote', code: 'Code', callout: 'Write something to notice' }[bl.t] || 'Write, or type / for blocks'); if (window.NS_I18N) ed.setAttribute('data-ph', NS_I18N.t(ed.getAttribute('data-ph')));
      ed.innerHTML = nbEdHtml(bl);
      if (bl.t === 'callout') {
        var col = NB_CO_COLORS.indexOf(bl.color) >= 0 ? bl.color : 'yellow'; el.classList.add('nb-co-' + col); el.dataset.emo = bl.emoji || '💡'; el.dataset.col = col;
        var emo = document.createElement('button'); emo.type = 'button'; emo.className = 'nb-co-emo'; emo.textContent = bl.emoji || '💡'; emo.setAttribute('aria-label', 'Change emoji');
        c.appendChild(emo);
      }
      c.appendChild(ed);
    } else if (bl.t === 'toggle') {
      var open = !!nbTgOpen[bl.id]; if (open) el.classList.add('open');
      var arr = document.createElement('button'); arr.type = 'button'; arr.className = 'nb-tg-arrow'; arr.setAttribute('aria-label', 'Open or close'); arr.setAttribute('aria-expanded', open ? 'true' : 'false');
      arr.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M9 6l7 6-7 6z"/></svg>';
      var sum = document.createElement('div'); sum.className = 'nb-ed nb-tg-sum'; sum.contentEditable = 'true'; sum.setAttribute('data-ph', 'Toggle'); sum.innerHTML = nbClean(bl.html || '');
      var body = document.createElement('div'); body.className = 'nb-ed nb-tg-body'; body.contentEditable = 'true'; body.setAttribute('data-ph', 'Hidden inside'); body.innerHTML = nbClean(bl.body || '');
      var head = document.createElement('div'); head.className = 'nb-tg-head'; head.appendChild(arr); head.appendChild(sum);
      c.appendChild(head); c.appendChild(body);
    } else if (bl.t === 'todo') {
      (bl.items || []).forEach(function(it) { c.appendChild(nbTodoRow(it)); });
      if (!(bl.items || []).length) c.appendChild(nbTodoRow({ id: nbId('i'), html: '', done: false }));
    } else if (bl.t === 'table') {
      var wrapT = document.createElement('div'); wrapT.className = 'nb-tablewrap';
      var tb = document.createElement('table'); tb.className = 'nb-table';
      (bl.rows || [['', ''], ['', '']]).forEach(function(r, ri) {
        var tr = document.createElement('tr');
        r.forEach(function(cell) { var td = document.createElement(ri === 0 ? 'th' : 'td'); var e2 = document.createElement('div'); e2.className = 'nb-cell'; e2.contentEditable = 'true'; e2.innerHTML = nbClean(cell); td.appendChild(e2); tr.appendChild(td); });
        tb.appendChild(tr);
      });
      wrapT.appendChild(tb); c.appendChild(wrapT);
      var tt = document.createElement('div'); tt.className = 'nb-tabletools';
      tt.innerHTML = '<button type="button" data-tt="row">+ Row</button><button type="button" data-tt="col">+ Column</button><button type="button" data-tt="delrow">− Row</button><button type="button" data-tt="delcol">− Column</button>';
      c.appendChild(tt);
    } else if (bl.t === 'photos') {
      c.appendChild(nbPhotosView(bl));
    } else if (bl.t === 'hr') {
      c.appendChild(document.createElement('hr'));
    } else if (bl.t === 'files') {
      c.appendChild(nbFilesView(bl));
    }
    return el;
  }
  /* text-like blocks: swap only the words, so a friend's typing doesn't flicker */
  function nbPatchText(el, bl) {
    if (bl.t === 'todo' && el.classList.contains('nb-todo')) {
      var rows = el.querySelectorAll('.nb-todo-row'), items = bl.items || [];
      if (!items.length || rows.length !== items.length) return false;
      for (var i = 0; i < items.length; i++) if (rows[i].dataset.item !== items[i].id) return false;
      items.forEach(function(it, i) {
        var r = rows[i], tx = r.querySelector('.nb-todo-t'), cb = r.querySelector('input'), h = nbClean(it.html || '');
        if (tx.innerHTML !== h && tx !== document.activeElement) tx.innerHTML = h;
        cb.checked = !!it.done; r.classList.toggle('done', !!it.done);
      });
      return true;
    }
    if (!/^(text|h1|h2|h3|bullets|numbered|quote|code)$/.test(bl.t) || !el.classList.contains('nb-' + bl.t)) return false;
    var ed = el.querySelector('.nb-ed'); if (!ed) return false;
    var html = nbEdHtml(bl);
    if (ed.innerHTML !== html) ed.innerHTML = html;
    return true;
  }
  /* code keeps its line breaks as plain text */
  function nbCodeHtml(ed) { var t = ed.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, ''); var d = document.createElement('div'); d.textContent = t; return d.innerHTML.replace(/\n/g, '<br>'); }
  function nbEdHtml(bl) {
    var html = nbClean(bl.html || '');
    if (bl.t === 'bullets' && !/<(ul|ol)\b/i.test(html)) html = '<ul><li>' + (html || '<br>') + '</li></ul>';
    if (bl.t === 'numbered' && !/<(ul|ol)\b/i.test(html)) html = '<ol><li>' + (html || '<br>') + '</li></ol>';
    return html;
  }
  function nbTodoRow(it) {
    var row = document.createElement('div'); row.className = 'nb-todo-row' + (it.done ? ' done' : ''); row.dataset.item = it.id;
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!it.done; cb.setAttribute('aria-label', 'Done');
    var tx = document.createElement('div'); tx.className = 'nb-ed nb-todo-t'; tx.contentEditable = 'true'; tx.setAttribute('data-ph', 'To do'); tx.innerHTML = nbClean(it.html || '');
    row.appendChild(cb); row.appendChild(tx);
    return row;
  }
  var nbThumbIO = window.IntersectionObserver ? new IntersectionObserver(function(es) {
    es.forEach(function(e) { if (e.isIntersecting && e.target.dataset.lazy) { phShowInto(e.target, e.target.dataset.lazy, 'thumb'); delete e.target.dataset.lazy; nbThumbIO.unobserve(e.target); } });
  }, { rootMargin: '300px' }) : null;
  /* a photo block: one photo fills the width uncropped, 2-4 make a collage, more make a grid */
  function nbPhotosView(bl) {
    var list = phSortList(bl.photos || [], bl.sort || 'az'), n = list.length, max = 9;
    var box = document.createElement('div'); box.className = 'nb-photos'; box.dataset.n = n > 4 ? 'many' : String(n);
    var named = bl.name && bl.name !== 'Photos';
    if (named) { var nm = document.createElement('div'); nm.className = 'nb-ph-title no-i18n'; nm.textContent = bl.name; box.appendChild(nm); }
    var grid = document.createElement('div'); grid.className = 'nb-ph-grid';
    if (!n) {
      var empty = document.createElement('button'); empty.type = 'button'; empty.className = 'nb-ph-empty'; empty.dataset.pa = 'add';
      empty.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg><span>Add photos</span>';
      grid.appendChild(empty);
    }
    list.slice(0, n > max ? max - 1 : max).forEach(function(p) {
      var t = document.createElement('button'); t.type = 'button'; t.className = 'nb-ph'; t.dataset.ph = p.id; t.setAttribute('aria-label', 'Open ' + p.name);
      var im = document.createElement('img'); im.alt = ''; im.draggable = false; im.decoding = 'async';
      if (nbThumbIO) { im.dataset.lazy = p.id; nbThumbIO.observe(im); } else phShowInto(im, p.id, 'thumb');
      t.appendChild(im); grid.appendChild(t);
    });
    if (n > max) { var more = document.createElement('button'); more.type = 'button'; more.className = 'nb-ph nb-ph-more'; more.dataset.pa = 'all'; more.textContent = '+' + (n - max + 1); grid.appendChild(more); }
    box.appendChild(grid);
    if (n) {
      var acts = document.createElement('div'); acts.className = 'nb-ph-acts';
      acts.innerHTML = '<button type="button" class="nb-ph-chip" data-pa="all" aria-label="Show all photos"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' + n + '</button>' +
        '<button type="button" class="nb-ph-plus" data-pa="add" aria-label="Add photos"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>';
      box.appendChild(acts);
    }
    return box;
  }

  /* model changes from the editor */
  var nbSaveT = null;
  function nbChanged(id, rerender) {
    NB.typedSince[id] = 1;
    nbOnLocalTyping(id);
    var el = nbBlocksEl.querySelector('.nb-b[data-id="' + id + '"]'), bl = nbBlock(id);
    if (el && bl && !rerender) el.__sig = nbSig(bl);
    if (rerender) nbRenderPage();
    saveWorkspace();
    nbLiveSoon();
  }
  /* friends see the letters while they are typed: the changed block goes out
     about every 70 ms (only blocks that changed are sent), not only after a pause */
  var nbLiveT = null, nbLiveLast = 0;
  function nbLiveSoon() {
    if (nbLiveT || typeof live === 'undefined' || live.status !== 'on') return;
    nbLiveT = setTimeout(function() {
      nbLiveT = null; nbLiveLast = Date.now();
      try { pushToRoomIfActive(collectState()); } catch (e) {}
    }, Math.max(0, 70 - (Date.now() - nbLiveLast)));
  }
  function nbReadBlock(el) {
    var bl = nbBlock(el.dataset.id); if (!bl) return null;
    if (nbTexty(bl.t)) { var e1 = el.querySelector('.nb-ed'); if (e1) bl.html = bl.t === 'code' ? nbCodeHtml(e1) : nbClean(e1.innerHTML); }
    else if (bl.t === 'toggle') { var s1 = el.querySelector('.nb-tg-sum'), b1 = el.querySelector('.nb-tg-body'); if (s1) bl.html = nbClean(s1.innerHTML); if (b1) bl.body = nbClean(b1.innerHTML); }
    else if (bl.t === 'todo') bl.items = Array.prototype.map.call(el.querySelectorAll('.nb-todo-row'), function(r) { return { id: r.dataset.item, html: nbClean(r.querySelector('.nb-todo-t').innerHTML), done: r.querySelector('input').checked }; });
    else if (bl.t === 'table') bl.rows = Array.prototype.map.call(el.querySelectorAll('tr'), function(tr) { return Array.prototype.map.call(tr.querySelectorAll('.nb-cell'), function(c) { return nbClean(c.innerHTML); }); });
    return bl;
  }
  function nbInsert(type, afterId, extra) {
    var p = nbPageNow(); if (!p) return null;
    var bl = Object.assign({ id: nbId('b'), pg: p.id, o: nbOrderAfter(p.id, afterId), t: type }, extra || {});
    if (nbTexty(type) || type === 'toggle') bl.html = bl.html || '';
    if (type === 'toggle') bl.body = bl.body || '';
    if (type === 'callout') { bl.emoji = bl.emoji || '💡'; bl.color = bl.color || 'yellow'; }
    if (type === 'todo') bl.items = bl.items || [{ id: nbId('i'), html: '', done: false }];
    if (type === 'table') bl.rows = bl.rows || [['', ''], ['', ''], ['', '']];
    if (type === 'photos') { bl.name = bl.name || 'Photos'; bl.sort = 'az'; bl.photos = bl.photos || []; }
    NB.blocks.push(bl);
    nbRenderPage(); saveWorkspace();
    return bl;
  }
  function nbFocus(id, atEnd) {
    var el = nbBlocksEl.querySelector('.nb-b[data-id="' + id + '"]'); if (!el) return;
    var eds = el.querySelectorAll('[contenteditable="true"]');
    var ed = atEnd === false ? eds[0] : eds[eds.length - 1];
    if (!ed) { el.querySelector('button, input') && el.querySelector('button, input').focus(); return; }
    ed.focus();
    var r = document.createRange(); r.selectNodeContents(ed); r.collapse(atEnd !== false);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  function nbRemove(id) {
    var bl = nbBlock(id); if (!bl) return;
    if (bl.t === 'photos' && (bl.photos || []).length) {
      if (!folderCanDelete()) { showToast('Only the notebook owner can delete photos'); return; }
      phQueueDelete(bl.photos.map(function(p) { return p.id; }));
    }
    NB.blocks = NB.blocks.filter(function(b) { return b.id !== id; });
    nbRenderPage(); saveWorkspace();
  }
  function nbConvert(id, type) {
    var bl = nbBlock(id); if (!bl || bl.t === type) return;
    var text = bl.t === 'todo' ? (bl.items || []).map(function(i) { return i.html; }).join('<br>') : bl.t === 'toggle' ? (bl.html || '') + (nbPlain(bl.body) ? '<br>' + bl.body : '') : (bl.t === 'bullets' || bl.t === 'numbered') ? (bl.html || '').replace(/<\/li>\s*<li>/gi, '<br>').replace(/<\/?(ul|ol|li)[^>]*>/gi, '') : (bl.html || '');
    if (type === 'todo') { bl.items = String(text).split(/<br\s*\/?>|<\/div>\s*<div>/i).map(function(h) { return { id: nbId('i'), html: nbClean(h.replace(/<\/?div>/gi, '')), done: false }; }).filter(function(x, i, a) { return nbPlain(x.html) || a.length === 1; }); delete bl.html; }
    else if (type === 'bullets') { var parts = String(text).split(/<br\s*\/?>|<\/div>\s*<div>/i).map(function(h) { return h.replace(/<\/?div>/gi, ''); }); bl.html = '<ul>' + parts.map(function(h) { return '<li>' + (h || '<br>') + '</li>'; }).join('') + '</ul>'; delete bl.items; }
    else if (type === 'numbered') { var parts2 = String(text).split(/<br\s*\/?>|<\/div>\s*<div>/i).map(function(h) { return h.replace(/<\/?div>/gi, ''); }); bl.html = '<ol>' + parts2.map(function(h) { return '<li>' + (h || '<br>') + '</li>'; }).join('') + '</ol>'; delete bl.items; }
    else if (type === 'toggle') { bl.html = nbPlain(text) ? String(text).split(/<br\s*\/?>/i)[0] : ''; bl.body = bl.body || ''; delete bl.items; }
    else if (nbTexty(type)) { bl.html = /^(h1|h2|h3)$/.test(type) ? nbPlain(text) : type === 'code' ? (function() { var d = document.createElement('div'); d.textContent = nbPlain(String(text).replace(/<br\s*\/?>/gi, '\n')); return d.innerHTML; })() : text; delete bl.items; if (type === 'callout') { bl.emoji = bl.emoji || '💡'; bl.color = bl.color || 'yellow'; } }
    else return;
    bl.t = type;
    nbChanged(id, true);
    nbFocus(id);
  }
  function nbMove(id, dir) {
    var bl = nbBlock(id); if (!bl) return;
    var list = nbPageBlocks(bl.pg), i = list.findIndex(function(b) { return b.id === id; }), j = i + dir;
    if (j < 0 || j >= list.length) return;
    var o = bl.o; bl.o = list[j].o; list[j].o = o;
    nbRenderPage(); saveWorkspace();
  }

  /* ----- slash menu ----- */
  var nbSlash = { open: false, at: null, mode: 'convert', filter: '', i: 0, list: [] };
  function nbOpenSlash(anchorEl, atId, mode) {
    nbSlash.open = true; nbSlash.at = atId; nbSlash.mode = mode; nbSlash.filter = ''; nbSlash.i = 0;
    nbDrawSlash();
    nbPlace(nbSlashEl, anchorEl);
  }
  function nbDrawSlash() {
    var f = nbSlash.filter.toLowerCase();
    nbSlash.list = NB_TYPES.filter(function(t) { return !f || t.label.toLowerCase().indexOf(f) === 0 || t.key === f || t.label.toLowerCase().indexOf(f) !== -1; });
    if (nbSlash.i >= nbSlash.list.length) nbSlash.i = 0;
    nbSlashEl.innerHTML = '';
    if (!nbSlash.list.length) { var n = document.createElement('div'); n.className = 'nb-pop-empty'; n.textContent = 'No block called "' + nbSlash.filter + '"'; nbSlashEl.appendChild(n); return; }
    nbSlash.list.forEach(function(t, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item' + (i === nbSlash.i ? ' on' : ''); b.setAttribute('role', 'option');
      b.innerHTML = '<span class="nb-pop-ico nb-ico-' + t.t + '"></span><span><b></b><small></small></span>';
      b.querySelector('b').textContent = t.label; b.querySelector('small').textContent = t.hint;
      b.addEventListener('mousedown', function(e) { e.preventDefault(); });
      b.addEventListener('click', function() { nbPickSlash(t.t); });
      nbSlashEl.appendChild(b);
    });
  }
  function nbPickSlash(type) {
    var at = nbSlash.at, mode = nbSlash.mode;
    nbCloseSlash();
    var cur = at && nbBlock(at);
    if (mode === 'convert' && cur && /^(text|h1|h2|h3)$/.test(cur.t)) {
      var el = nbBlocksEl.querySelector('.nb-b[data-id="' + at + '"] .nb-ed');
      var rest = el ? nbClean(el.innerHTML.replace(/(^|>)\/[^<\s]*/, '$1')) : '';
      if (nbTexty(type) || type === 'todo' || type === 'toggle') { cur.html = rest; nbConvert(at, type); if (type === 'text') { cur.html = rest; nbChanged(at, true); nbFocus(at); } return; }
      if (!nbPlain(rest)) {
        var o = cur.o; NB.blocks = NB.blocks.filter(function(b) { return b.id !== at; });
        var nb = nbInsert(type, nbPrevId(cur), {}); if (nb) { nb.o = o; nbRenderPage(); saveWorkspace(); nbAfterInsert(nb); }
        return;
      }
      cur.html = rest; nbChanged(at);
    }
    var nb2 = nbInsert(type, at || nbLastId(), {});
    if (nb2) nbAfterInsert(nb2);
  }
  function nbAfterInsert(bl) {
    if (bl.t === 'photos') folderPickPhotos(bl.id, false);
    else if (bl.t === 'hr') { var nx = nbInsert('text', bl.id); if (nx) nbFocus(nx.id); }
    else nbFocus(bl.id, false);
  }
  function nbPrevId(bl) { var l = nbPageBlocks(bl.pg), i = l.findIndex(function(b) { return b.id === bl.id; }); return i > 0 ? l[i - 1].id : null; }
  function nbLastId() { var l = nbPageBlocks(NB.pageId); return l.length ? l[l.length - 1].id : null; }
  function nbCloseSlash() { nbSlash.open = false; nbSlashEl.hidden = true; }

  /* ----- popovers ----- */
  function nbPlace(pop, anchor) {
    pop.hidden = false;
    var r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = (window.visualViewport ? window.visualViewport.height : window.innerHeight);
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var left = Math.max(8, Math.min(vw - w - 8, r.left));
    var top = r.bottom + 6; if (top + h > vh - 8) top = Math.max(8, r.top - h - 6);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  function nbOpenMenu(anchor, items) {
    nbMenuEl.innerHTML = '';
    items.forEach(function(it) {
      if (it.sep) { var s = document.createElement('div'); s.className = 'nb-pop-sep'; nbMenuEl.appendChild(s); return; }
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item nb-menu-item' + (it.danger ? ' danger' : ''); b.setAttribute('role', 'menuitem');
      b.textContent = it.label; b.disabled = !!it.disabled;
      b.addEventListener('click', function() { nbMenuEl.hidden = true; it.run(); });
      nbMenuEl.appendChild(b);
    });
    nbPlace(nbMenuEl, anchor);
    var first = nbMenuEl.querySelector('button:not([disabled])'); if (first) first.focus({ preventScroll: true });
  }
  function nbHidePops() { nbCloseSlash(); nbMenuEl.hidden = true; nbAaPop.hidden = true; }
  var NB_TRANSFORMS = [['text', 'Text'], ['h1', 'Title'], ['h2', 'Heading'], ['h3', 'Small heading'], ['bullets', 'List'], ['numbered', 'Numbered list'], ['todo', 'Checklist'], ['quote', 'Quote'], ['callout', 'Callout'], ['toggle', 'Toggle'], ['code', 'Code']];
  /* 1.80: the block type, from a dropdown in the formatting bar */
  function nbTypeMenu(anchor) {
    var sel = window.getSelection(), ed = sel && sel.rangeCount ? nbEditorOf(sel.anchorNode) : null;
    var block = ed && ed.closest('.nb-b'), id = block && block.dataset.id, bl = id && nbBlock(id); if (!bl) return;
    nbMenuEl.innerHTML = '';
    var list = document.createElement('div'); list.className = 'nb-bm-list nb-type-list';
    NB_TRANSFORMS.forEach(function(x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item nb-bm-opt' + (x[0] === bl.t ? ' on' : '');
      b.innerHTML = '<span class="nb-pop-ico nb-ico-' + x[0] + '"></span><span><b></b></span>'; b.querySelector('b').textContent = x[1];
      b.addEventListener('mousedown', function(e) { e.preventDefault(); });
      b.addEventListener('click', function() { nbMenuEl.hidden = true; if (x[0] !== bl.t) { nbReadBlock(block); nbConvert(id, x[0]); } });
      list.appendChild(b);
    });
    nbMenuEl.appendChild(list);
    nbPlace(nbMenuEl, anchor);
  }
  function nbBlockMenu(grip, id) {
    var bl = nbBlock(id); if (!bl) return;
    var textish = nbTexty(bl.t) || bl.t === 'todo' || bl.t === 'toggle';
    var canDel = !(bl.t === 'photos' && (bl.photos || []).length && !folderCanDelete());
    nbMenuEl.innerHTML = '';
    var row = document.createElement('div'); row.className = 'nb-bm-row';
    var tr = document.createElement('button'); tr.type = 'button'; tr.className = 'nb-bm-transform'; tr.setAttribute('aria-expanded', 'false');
    tr.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h11l-3-3M20 17H9l3 3"/></svg><span>Transform</span><svg class="chev" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
    tr.disabled = !textish;
    var dup = document.createElement('button'); dup.type = 'button'; dup.className = 'nb-bm-icon'; dup.setAttribute('aria-label', 'Duplicate'); dup.title = 'Duplicate';
    dup.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
    dup.disabled = bl.t === 'photos';
    var del = document.createElement('button'); del.type = 'button'; del.className = 'nb-bm-icon nb-bm-del'; del.setAttribute('aria-label', 'Delete'); del.title = canDel ? 'Delete' : 'Only the owner can delete photos';
    del.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.disabled = !canDel;
    tr.hidden = true; // 1.80: the type lives in the formatting bar's dropdown
    row.appendChild(dup); row.appendChild(del);
    nbMenuEl.appendChild(row);
    var list = document.createElement('div'); list.className = 'nb-bm-list'; list.hidden = true;
    NB_TRANSFORMS.forEach(function(x) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item nb-bm-opt' + (x[0] === bl.t ? ' on' : '');
      b.innerHTML = '<span class="nb-pop-ico nb-ico-' + x[0] + '"></span><span><b></b></span>'; b.querySelector('b').textContent = x[1];
      b.addEventListener('click', function() { nbMenuEl.hidden = true; if (x[0] !== bl.t) nbConvert(id, x[0]); });
      list.appendChild(b);
    });
    nbMenuEl.appendChild(list);
    tr.addEventListener('click', function() { var open = list.hidden; list.hidden = !open; tr.setAttribute('aria-expanded', String(open)); nbPlace(nbMenuEl, grip); });
    dup.addEventListener('click', function() {
      nbMenuEl.hidden = true;
      var c = JSON.parse(JSON.stringify(bl)); c.id = nbId('b'); if (c.items) c.items.forEach(function(i) { i.id = nbId('i'); });
      c.o = nbOrderAfter(bl.pg, bl.id); NB.blocks.push(c); nbRenderPage(); saveWorkspace();
    });
    del.addEventListener('click', function() {
      nbMenuEl.hidden = true;
      nbRemove(id);
      showToast('Deleted', window.NotesinoUndo);
    });
    nbPlace(nbMenuEl, grip);
    (tr.disabled ? (dup.disabled ? del : dup) : tr).focus({ preventScroll: true });
  }

  /* ----- dragging a block by its handle (mouse or thumb) ----- */
  var nbDrag = null;
  function nbDragStart(e, grip) {
    var el = grip.closest('.nb-b'); if (!el) return;
    nbDrag = { el: el, id: el.dataset.id, y0: e.clientY, pid: e.pointerId, on: false, grip: grip, index: -1 };
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function nbDragMove(e) {
    var d = nbDrag; if (!d || e.pointerId !== d.pid) return;
    var dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dy) < 6) return;
      d.on = true; nbHidePops();
      var a = document.activeElement; if (a && nbBlocksEl.contains(a)) a.blur();
      d.el.classList.add('nb-dragging');
      d.line = document.createElement('div'); d.line.className = 'nb-drop'; nbBlocksEl.appendChild(d.line);
      d.others = Array.prototype.filter.call(nbBlocksEl.querySelectorAll(':scope > .nb-b'), function(x) { return x !== d.el; });
      d.scroller = document.getElementById('nbMain'); d.s0 = d.scroller.scrollTop;
      if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
    }
    e.preventDefault();
    d.lastY = e.clientY;
    nbDragPaint();
    if (!d.raf) d.raf = requestAnimationFrame(nbDragScroll);
  }
  function nbDragPaint() {
    var d = nbDrag; if (!d || !d.on) return;
    var scrolled = d.scroller.scrollTop - d.s0;
    d.el.style.transform = 'translateY(' + (d.lastY - d.y0 + scrolled) + 'px)';
    var idx = d.others.length;
    for (var i = 0; i < d.others.length; i++) { var r = d.others[i].getBoundingClientRect(); if (d.lastY < r.top + r.height / 2) { idx = i; break; } }
    d.index = idx;
    var top = idx < d.others.length ? d.others[idx].offsetTop - 4 : (d.others.length ? d.others[d.others.length - 1].offsetTop + d.others[d.others.length - 1].offsetHeight + 2 : 0);
    d.line.style.top = top + 'px';
  }
  function nbDragScroll() {
    var d = nbDrag; if (!d || !d.on) { if (d) d.raf = null; return; }
    var r = d.scroller.getBoundingClientRect(), edge = 70, v = 0;
    if (d.lastY < r.top + edge) v = -Math.ceil((r.top + edge - d.lastY) / 6);
    else if (d.lastY > r.bottom - edge) v = Math.ceil((d.lastY - (r.bottom - edge)) / 6);
    if (v) { d.scroller.scrollTop += v; nbDragPaint(); }
    d.raf = requestAnimationFrame(nbDragScroll);
  }
  function nbDragEnd(e) {
    var d = nbDrag; if (!d || (e && e.pointerId !== d.pid)) return;
    nbDrag = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    if (!d.on) { if (e && e.type === 'pointerup') { var b0 = d.el; nbReadBlock(b0); nbBlockMenu(d.grip, d.id); } return; }
    d.el.classList.remove('nb-dragging'); d.el.style.transform = ''; if (d.line) d.line.remove();
    if (e && e.type === 'pointercancel') return;
    var bl = nbBlock(d.id); if (!bl) return;
    var others = nbPageBlocks(bl.pg).filter(function(x) { return x.id !== d.id; });
    var before = others[d.index - 1], after = others[d.index];
    var o = before && after ? (before.o + after.o) / 2 : before ? before.o + 1 : after ? after.o - 1 : 1;
    if (o !== bl.o) { bl.o = o; nbRenderPage(); saveWorkspace(); }
    var moved = nbBlocksEl.querySelector('.nb-b[data-id="' + d.id + '"]');
    if (moved && !prefersReducedMotion()) moved.animate([{ backgroundColor: 'rgba(124, 58, 237, .12)' }, { backgroundColor: 'rgba(124, 58, 237, 0)' }], { duration: 700 });
  }

  function nbPageMenu(anchor) {
    var p = nbPageNow(); if (!p) return;
    var pages = nbSortedPages(), i = pages.findIndex(function(x) { return x.id === p.id; });
    nbOpenMenu(anchor, [
      { label: 'New page', run: nbNewPage },
      { label: 'Move page up', disabled: i <= 0, run: function() { var o = p.o; p.o = pages[i - 1].o; pages[i - 1].o = o; saveWorkspace(); nbRenderSide(); nbRenderPager(); } },
      { label: 'Move page down', disabled: i >= pages.length - 1, run: function() { var o = p.o; p.o = pages[i + 1].o; pages[i + 1].o = o; saveWorkspace(); nbRenderSide(); nbRenderPager(); } },
      { sep: true },
      { label: 'Delete page', danger: true, disabled: pages.length < 2, run: function() {
        var hasPhotos = nbPageBlocks(p.id).some(function(b) { return b.t === 'photos' && (b.photos || []).length; });
        if (hasPhotos && !folderCanDelete()) { showToast('Only the notebook owner can delete pages with photos'); return; }
        nbPageBlocks(p.id).forEach(function(b) { if (b.t === 'photos') phQueueDelete((b.photos || []).map(function(x) { return x.id; })); });
        NB.blocks = NB.blocks.filter(function(b) { return b.pg !== p.id; });
        NB.pages = NB.pages.filter(function(x) { return x.id !== p.id; });
        NB.pageId = (pages[i - 1] || pages[i + 1] || {}).id;
        saveWorkspace(); nbRender();
        showToast('Page deleted', window.NotesinoUndo);
      } }
    ]);
  }
  function nbAaMenu(anchor) {
    var p = nbPageNow(); if (!p) return;
    nbAaPop.innerHTML = '<div class="nb-aa-fonts"></div><div class="nb-aa-sizes"></div>';
    var fBox = nbAaPop.querySelector('.nb-aa-fonts'), sBox = nbAaPop.querySelector('.nb-aa-sizes');
    Object.keys(NB_FONTS).forEach(function(k) {
      var f = NB_FONTS[k]; if (f.gf) nbLoadFont(f.gf);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-aa-font' + (((p.font || 'clean') === k) ? ' on' : '');
      b.style.fontFamily = f.css; b.innerHTML = '<span>Fotosyntéza</span><small></small>'; b.querySelector('small').textContent = f.label;
      b.addEventListener('click', function() { p.font = k; saveWorkspace(); nbApplyPageStyle(p); nbAaMenu(anchor); });
      fBox.appendChild(b);
    });
    Object.keys(NB_SIZES).forEach(function(k) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-aa-size' + (((p.size || 'm') === k) ? ' on' : ''); b.textContent = NB_SIZES[k].label;
      b.addEventListener('click', function() { p.size = k; saveWorkspace(); nbApplyPageStyle(p); nbAaMenu(anchor); });
      sBox.appendChild(b);
    });
    nbPlace(nbAaPop, anchor);
  }

  /* ----- the floating toolbar ----- */
  /* 1.82: the bar belongs to the note you are typing in; another window (a sheet, the photo viewer, another tab)
     closes it, and it comes back when you tap the note again */
  function nbFmtBlocked(ed) {
    if (document.body.getAttribute('data-section') !== 'board') return true;
    if (document.querySelector('.sheet.open, .pv.in, .fv-open, .ph-menu:not([hidden])')) return true;
    var a = document.activeElement;
    return !(a && (a === ed || ed.contains(a) || (a.contains && a.contains(ed))));
  }
  function nbHideFmt() {
    if (!nbFmtEl) return;
    var a = document.activeElement;
    if (a && nbBlocksEl && nbBlocksEl.contains(a) && a.blur) a.blur();
    nbFmtEl.hidden = true;
  }
  window.NotesinoHideFmt = nbHideFmt;
  function nbEditorOf(node) { var el = node && (node.nodeType === 1 ? node : node.parentElement); return el && el.closest ? el.closest('.nb-ed, .nb-cell') : null; }
  function nbShowFmt() {
    var sel = window.getSelection();
    var ed = sel && sel.rangeCount ? nbEditorOf(sel.anchorNode) : null;
    if (!ed || !nbBlocksEl.contains(ed) || nbEl.classList.contains('drawer') || nbFmtBlocked(ed)) { nbFmtEl.hidden = true; return; }
    var block = ed.closest('.nb-b'), bl = block && nbBlock(block.dataset.id);
    var inCell = ed.classList.contains('nb-cell') || ed.classList.contains('nb-todo-t');
    nbFmtEl.classList.toggle('cell', inCell);
    Array.prototype.forEach.call(nbFmtEl.querySelectorAll('[data-f]'), function(b) {
      var f = b.dataset.f;
      b.classList.toggle('on', !!bl && bl.t === f);
      if (f === 'bold' || f === 'italic' || f === 'underline') { try { b.classList.toggle('on', document.queryCommandState(f)); } catch (e) {} }
    });
    var tl = nbFmtEl.querySelector('.nb-fmt-type-l'), tt = bl && NB_TRANSFORMS.filter(function(x) { return x[0] === bl.t; })[0];
    if (tl) { tl.textContent = window.NS_I18N ? NS_I18N.t(tt ? tt[1] : 'Text') : (tt ? tt[1] : 'Text'); tl.parentElement.disabled = inCell || !tt; }
    var phone = window.matchMedia('(max-width: 899px)').matches;
    nbFmtEl.classList.toggle('docked', phone);
    if (phone) { nbFmtEl.hidden = false; return; }
    var r = sel.getRangeAt(0).getBoundingClientRect();
    if (sel.isCollapsed || (!r.width && !r.height)) { nbFmtEl.hidden = true; return; }
    nbFmtEl.hidden = false;
    var w = nbFmtEl.offsetWidth;
    nbFmtEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    nbFmtEl.style.top = Math.max(8, r.top - nbFmtEl.offsetHeight - 10) + 'px';
  }
  function nbPaintMarkBtn() { if (nbFmtEl) nbFmtEl.style.setProperty('--mk', nbMarkColor()); }
  function nbFormat(f) {
    var sel = window.getSelection(), ed = sel && sel.rangeCount ? nbEditorOf(sel.anchorNode) : null;
    if (!ed) return;
    var block = ed.closest('.nb-b'), id = block && block.dataset.id;
    if (f === 'h1' || f === 'h2' || f === 'text' || f === 'todo' || f === 'bullets') { if (!ed.classList.contains('nb-cell') && !ed.classList.contains('nb-todo-t')) { nbReadBlock(block); nbConvert(id, nbBlock(id).t === f && f !== 'text' ? 'text' : f); } return; }
    try {
      if (f === 'tc') {
        var tcol = arguments[1];
        document.execCommand('styleWithCSS', false, true);
        if (tcol === 'none') document.execCommand('removeFormat'); else document.execCommand('foreColor', false, tcol);
        nbFmtEl.classList.remove('pal');
      } else if (f === 'mark' || f === 'mk') {
        var col = f === 'mk' ? arguments[1] : nbMarkColor(), cur = '';
        try { cur = String(document.queryCommandValue('hiliteColor') || document.queryCommandValue('backColor') || '').replace(/\s/g, ''); } catch (e) {}
        if (f === 'mk' && col !== 'none') { try { localStorage.setItem('notesino_mark_color_v1', col); } catch (e) {} nbPaintMarkBtn(); }
        var off = col === 'none' || (f === 'mark' && cur === nbHexRgb(col).replace(/\s/g, ''));
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('hiliteColor', false, off ? 'transparent' : col);
        nbFmtEl.classList.remove('pal');
      } else document.execCommand(f);
    } catch (e) {}
    nbReadBlock(block); nbChanged(id);
    nbShowFmt();
  }

  /* ----- events ----- */
  function nbBlockOf(node) { var el = node && (node.nodeType === 1 ? node : node.parentElement); return el && el.closest ? el.closest('.nb-b') : null; }
  function nbCaretAtStart(ed) {
    var s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    var r = document.createRange(); r.selectNodeContents(ed); r.setEnd(s.anchorNode, s.anchorOffset);
    return r.toString().length === 0 && !/<(img|br)/i.test(r.cloneContents().textContent);
  }
  function nbCaretAtEnd(ed) {
    var s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
    var r = document.createRange(); r.selectNodeContents(ed); r.setStart(s.anchorNode, s.anchorOffset);
    return r.toString().length === 0;
  }
  function nbSplitAtCaret(ed) {
    var s = window.getSelection(); var r = document.createRange(); r.selectNodeContents(ed); r.setStart(s.anchorNode, s.anchorOffset);
    var frag = r.extractContents(), d = document.createElement('div'); d.appendChild(frag);
    return d.innerHTML.replace(/^<br>$/, '');
  }
  var nbFocusSendT = null;
  function nbSendFocus(id) {
    clearTimeout(nbFocusSendT);
    nbFocusSendT = setTimeout(function() { if (live.status === 'on' && live.boardId === nbBoardIdNow()) liveSend({ t: 'focus', b: id || '' }); }, 120);
  }
  function nbWire() {
    var main = document.getElementById('nbMain');
    document.getElementById('nbAddRow').addEventListener('click', function(e) { nbOpenSlash(e.currentTarget, nbLastId(), 'insert'); });
    nbBlocksEl.addEventListener('click', function(e) { var pl = e.target.closest('.nb-plus'); if (!pl) return; e.preventDefault(); e.stopPropagation(); var b = pl.closest('.nb-b'); nbOpenSlash(pl, b.dataset.id, 'insert'); });
    /* 1.80: no "Add a block" bar: a tap under the last line just continues writing */
    document.getElementById('nbPaper').addEventListener('click', function(e) {
      if (e.target.id !== 'nbPaper' && e.target.id !== 'nbBlocks' && e.target.id !== 'nbPager') return;
      if (matIsOpen() || document.body.classList.contains('nb-ro')) return;
      var last = nbLastId(), lb = last && nbBlock(last), lastEl = last && nbBlocksEl.querySelector('.nb-b[data-id="' + last + '"]');
      if (lastEl && e.clientY < lastEl.getBoundingClientRect().bottom) return;
      if (lb && lb.t === 'text' && !nbPlain(lb.html || '')) { var ed0 = lastEl && lastEl.querySelector('.nb-ed'); if (ed0) { ed0.focus(); return; } }
      var pid = NB.pageId; if (!pid) return;
      var nb = { id: nbId('b'), pg: pid, o: nbOrderAfter(pid, last || null), t: 'text', html: '' };
      NB.blocks.push(nb); nbRenderPage(); saveWorkspace();
      var ne = nbBlocksEl.querySelector('.nb-b[data-id="' + nb.id + '"] .nb-ed'); if (ne) ne.focus();
    });
    document.getElementById('nbPageMenuBtn').addEventListener('click', function(e) { e.stopPropagation(); nbPageMenu(e.currentTarget); });
    document.getElementById('nbAa').addEventListener('click', function(e) { e.stopPropagation(); nbAaMenu(e.currentTarget); });
    document.getElementById('nbCrumb').addEventListener('click', nbToggleSide);
    window.matchMedia('(max-width: 899px)').addEventListener('change', nbDockSync); nbDockSync();
    document.getElementById('nbNewBook').addEventListener('click', function() { nbNewBookIn(null); });
    document.getElementById('nbNewBookBtn').addEventListener('click', function() { nbNewBookIn(null); });
    document.getElementById('nbNewFolderBtn').addEventListener('click', function() { nbNewFolder(null); });
    document.getElementById('nbImportBtn').addEventListener('click', function() { nzPicker.value = ''; nzPicker.click(); });
    try { if (localStorage.getItem('notesino_nb_side_off_v1') && !window.matchMedia('(max-width: 899px)').matches) nbEl.classList.add('side-off'); } catch (e) {}
    nbDockSync();
    nbEl.querySelector('.nb-side-close').addEventListener('click', nbCloseDrawer);
    document.getElementById('nbScrim').addEventListener('click', nbCloseDrawer);
    /* page title */
    nbTitleEl.addEventListener('input', function() { var p = nbPageNow(); if (!p) return; p.title = nbTitleEl.textContent.replace(/\s+/g, ' ').slice(0, 120); NB.typedSince['pg:' + p.id] = 1; saveWorkspace(); clearTimeout(nbTitleT); nbTitleT = setTimeout(nbRenderSide, 300); });
    nbTitleEl.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); var first = nbPageBlocks(NB.pageId)[0]; if (first) nbFocus(first.id, false); else { var nb = nbInsert('text', null); if (nb) nbFocus(nb.id); } } });
    nbTitleEl.addEventListener('paste', function(e) { e.preventDefault(); var t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t.replace(/\s+/g, ' ')); });
    /* typing */
    nbBlocksEl.addEventListener('input', function(e) {
      var block = nbBlockOf(e.target); if (!block) return;
      var bl = nbReadBlock(block); if (!bl) return;
      var ed = nbEditorOf(e.target);
      if (ed && ed.classList.contains('nb-ed') && !ed.classList.contains('nb-todo-t')) {
        var txt = ed.textContent;
        if (nbSlash.open && nbSlash.at === bl.id) { var m = /\/([^\s/]*)$/.exec(txt); if (m) { nbSlash.filter = m[1]; nbDrawSlash(); } else nbCloseSlash(); }
        else if (txt === '/' && bl.t === 'text') nbOpenSlash(ed, bl.id, 'convert');
        else if (bl.t === 'text' && /^(#|##|###|-|\*|\[\]|\[ \]|1\.|>|```) ?\s?$/.test(txt) && /\s$| $/.test(txt)) {
          var mk = txt.trim(); ed.innerHTML = '';
          bl.html = ''; nbConvert(bl.id, { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'bullets', '*': 'bullets', '1.': 'numbered', '>': 'quote', '```': 'code' }[mk] || 'todo'); return;
        }
      }
      nbChanged(bl.id);
    });
    nbBlocksEl.addEventListener('change', function(e) {
      if (e.target.type === 'checkbox') { var block = nbBlockOf(e.target); var row = e.target.closest('.nb-todo-row'); if (row) row.classList.toggle('done', e.target.checked); var bl = nbReadBlock(block); if (bl) nbChanged(bl.id); }
    });
    nbBlocksEl.addEventListener('keydown', function(e) {
      var block = nbBlockOf(e.target); if (!block) return;
      var bl = nbBlock(block.dataset.id); if (!bl) return;
      var ed = nbEditorOf(e.target);
      if (!nbSlash.open && ed && !e.altKey) {
        /* code: Enter is a new line inside the block */
        if (bl.t === 'code' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
        /* toggle: Enter in the title opens it and moves into the inside; inside, Enter is a new line */
        if (bl.t === 'toggle' && ed.classList.contains('nb-tg-sum') && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); nbTgOpen[bl.id] = true; block.classList.add('open'); var tb = block.querySelector('.nb-tg-body'); if (tb) nbFocusEl(tb); return; }
        if (bl.t === 'toggle' && ed.classList.contains('nb-tg-body') && e.key === 'Backspace' && nbCaretAtStart(ed)) { e.preventDefault(); var ts = block.querySelector('.nb-tg-sum'); if (ts) nbFocusEl(ts); return; }
        if (bl.t === 'toggle' && ed.classList.contains('nb-tg-body') && (e.key === 'Enter' || e.key === 'Backspace')) return;
      }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !nbSlash.open) { e.preventDefault(); nbReadBlock(block); nbMove(bl.id, e.key === 'ArrowUp' ? -1 : 1); nbFocus(bl.id); return; }
      if (nbSlash.open) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); nbSlash.i = (nbSlash.i + (e.key === 'ArrowDown' ? 1 : -1) + nbSlash.list.length) % Math.max(1, nbSlash.list.length); nbDrawSlash(); return; }
        if (e.key === 'Enter') { e.preventDefault(); if (nbSlash.list[nbSlash.i]) nbPickSlash(nbSlash.list[nbSlash.i].t); return; }
        if (e.key === 'Escape') { e.preventDefault(); nbCloseSlash(); return; }
      }
      if (!ed) return;
      /* tables: Tab walks the cells and adds a row at the end */
      if (ed.classList.contains('nb-cell') && e.key === 'Tab') {
        var cells = Array.prototype.slice.call(block.querySelectorAll('.nb-cell')), ci = cells.indexOf(ed);
        e.preventDefault();
        if (!e.shiftKey && ci === cells.length - 1) { nbTableOp(block, 'row'); nbFocusCell(bl.id, ci + 1); return; }
        var nx = cells[ci + (e.shiftKey ? -1 : 1)]; if (nx) nbFocusEl(nx);
        return;
      }
      if (ed.classList.contains('nb-cell')) return;
      /* checklists */
      if (ed.classList.contains('nb-todo-t')) {
        var row = ed.closest('.nb-todo-row');
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (!nbPlain(ed.innerHTML)) { row.remove(); nbReadBlock(block); nbChanged(bl.id); var nt = nbInsert('text', bl.id); if (nt) nbFocus(nt.id); return; }
          var rest = nbCaretAtEnd(ed) ? '' : nbSplitAtCaret(ed);
          var nr = nbTodoRow({ id: nbId('i'), html: rest, done: false }); row.after(nr); nbReadBlock(block); nbChanged(bl.id);
          nbFocusEl(nr.querySelector('.nb-todo-t'), false); return;
        }
        if (e.key === 'Backspace' && !nbPlain(ed.innerHTML) && nbCaretAtStart(ed)) {
          e.preventDefault();
          var prevRow = row.previousElementSibling;
          if (!prevRow && !row.nextElementSibling) { nbConvert(bl.id, 'text'); return; }
          row.remove(); nbReadBlock(block); nbChanged(bl.id);
          if (prevRow) nbFocusEl(prevRow.querySelector('.nb-todo-t')); else nbFocus(bl.id, false);
          return;
        }
        return;
      }
      /* text, titles, lists */
      var inLi = (function() { var s = window.getSelection(); var n = s.anchorNode; n = n && (n.nodeType === 1 ? n : n.parentElement); return n && n.closest && n.closest('li'); })();
      if (e.key === 'Enter' && !e.shiftKey && !inLi) {
        e.preventDefault();
        var rest2 = nbCaretAtEnd(ed) ? '' : nbSplitAtCaret(ed);
        nbReadBlock(block); nbChanged(bl.id);
        var nb = nbInsert('text', bl.id, { html: nbClean(rest2) }); if (nb) nbFocus(nb.id, false);
        return;
      }
      if (e.key === 'Enter' && inLi && (bl.t === 'bullets' || bl.t === 'numbered') && !nbPlain(inLi.innerHTML) && !inLi.nextElementSibling) {
        e.preventDefault(); inLi.remove(); nbReadBlock(block); nbChanged(bl.id);
        var nb3 = nbInsert('text', bl.id); if (nb3) nbFocus(nb3.id); return;
      }
      if (e.key === 'Backspace' && nbCaretAtStart(ed) && !inLi) {
        var prevId = nbPrevId(bl), prev = prevId && nbBlock(prevId);
        if (bl.t !== 'text') { e.preventDefault(); nbConvert(bl.id, 'text'); nbFocus(bl.id, false); return; }
        if (!nbPlain(ed.innerHTML)) { e.preventDefault(); NB.blocks = NB.blocks.filter(function(b) { return b.id !== bl.id; }); nbRenderPage(); saveWorkspace(); if (prevId) nbFocus(prevId); else nbTitleEl.focus(); return; }
        if (prev && (prev.t === 'text' || prev.t === 'h1' || prev.t === 'h2')) {
          e.preventDefault();
          var joinAt = nbPlain(prev.html).length;
          prev.html = nbClean((prev.html || '') + ed.innerHTML);
          NB.blocks = NB.blocks.filter(function(b) { return b.id !== bl.id; });
          nbChanged(prev.id, true);
          nbFocusAtOffset(prev.id, joinAt);
          return;
        }
      }
      if ((e.key === 'ArrowUp' && nbCaretAtStart(ed)) || (e.key === 'ArrowDown' && nbCaretAtEnd(ed))) {
        var list = nbPageBlocks(NB.pageId), i = list.findIndex(function(b) { return b.id === bl.id; }), j = i + (e.key === 'ArrowUp' ? -1 : 1);
        if (list[j]) { e.preventDefault(); nbFocus(list[j].id, e.key === 'ArrowUp'); }
        else if (j < 0) { e.preventDefault(); nbTitleEl.focus(); }
      }
    });
    nbBlocksEl.addEventListener('pointerdown', function(e) { var g = e.target.closest('.nb-grip'); if (g && e.button <= 0) { e.preventDefault(); nbDragStart(e, g); } });
    document.addEventListener('pointermove', nbDragMove, { passive: false });
    document.addEventListener('pointerup', nbDragEnd);
    document.addEventListener('pointercancel', nbDragEnd);
    nbBlocksEl.addEventListener('focusin', function(e) {
      var block = nbBlockOf(e.target); NB.focusId = block ? block.dataset.id : null;
      nbBlocksEl.querySelectorAll('.nb-b.focus').forEach(function(x) { x.classList.remove('focus'); });
      if (block) block.classList.add('focus');
      nbSendFocus(NB.focusId);
    });
    nbBlocksEl.addEventListener('focusout', function(e) {
      var block = nbBlockOf(e.target);
      setTimeout(function() {
        if (block && block.contains(document.activeElement)) return;
        if (block) block.classList.remove('focus');
        var id = block && block.dataset.id;
        if (id && NB.focusId === id) NB.focusId = null;
        if (id && NB.pending[id]) { var pend = NB.pending[id]; delete NB.pending[id]; if (!pend.stale) nbRemote(id, pend.k, pend.d); }
        if (!NB.focusId) nbSendFocus('');
      }, 0);
    });
    nbBlocksEl.addEventListener('click', function(e) {
      var tga = e.target.closest('.nb-tg-arrow');
      if (tga) { var tbk = nbBlockOf(tga), open = !tbk.classList.contains('open'); nbTgOpen[tbk.dataset.id] = open; tbk.classList.toggle('open', open); tga.setAttribute('aria-expanded', open ? 'true' : 'false'); return; }
      var emo = e.target.closest('.nb-co-emo');
      if (emo && !document.body.classList.contains('nb-ro')) {
        var cbk = nbBlockOf(emo), cbl = nbBlock(cbk.dataset.id); if (!cbl) return;
        var i = NB_CALLOUT_EMO.indexOf(cbl.emoji || '💡'); cbl.emoji = NB_CALLOUT_EMO[(i + 1) % NB_CALLOUT_EMO.length];
        nbReadBlock(cbk); nbChanged(cbl.id, true); return;
      }
      var grip = e.target.closest('.nb-grip');
      if (grip) { e.stopPropagation(); if (e.detail === 0) { var b0 = nbBlockOf(grip); nbReadBlock(b0); nbBlockMenu(grip, b0.dataset.id); } return; }
      var tt = e.target.closest('[data-tt]');
      if (tt) { var b1 = nbBlockOf(tt); nbTableOp(b1, tt.dataset.tt); return; }
      var ph = e.target.closest('.nb-ph');
      if (ph) { var b2 = nbBlockOf(ph); if (ph.classList.contains('nb-ph-more')) openFolderView(b2.dataset.id); else openViewer(b2.dataset.id, ph.dataset.ph); return; }
      var pa = e.target.closest('[data-pa]');
      if (pa) { var b3 = nbBlockOf(pa); if (pa.dataset.pa === 'all') openFolderView(b3.dataset.id); else phAddMenu(pa, b3.dataset.id); return; }
      var a = e.target.closest('a[href]'); if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, '_blank', 'noopener');
    });
    nbBlocksEl.addEventListener('change', function(e) {
      if (e.target.classList.contains('nb-ph-name')) { var b4 = nbBlockOf(e.target), bl = nbBlock(b4.dataset.id); if (bl) { bl.name = e.target.value.trim().slice(0, 60) || 'Photos'; nbChanged(bl.id); } }
    });
    /* pasting: plain text into titles, cleaned HTML elsewhere, pictures become photos */
    nbBlocksEl.addEventListener('paste', function(e) {
      var cd = e.clipboardData; if (!cd) return;
      var files = Array.prototype.filter.call(cd.files || [], function(f) { return /^image\//.test(f.type); });
      var block = nbBlockOf(e.target);
      if (files.length) { e.preventDefault(); nbAddImagesToPage(files, block && block.dataset.id); return; }
      var bl = block && nbBlock(block.dataset.id);
      e.preventDefault();
      var html = cd.getData('text/html'), text = cd.getData('text/plain');
      if (html && bl && bl.t !== 'code' && (nbTexty(bl.t) || bl.t === 'toggle')) document.execCommand('insertHTML', false, nbClean(html));
      else document.execCommand('insertText', false, text);
    });
    document.addEventListener('selectionchange', function() { if (NB.ready && document.body.getAttribute('data-section') === 'board') nbShowFmt(); });
    nbFmtEl.addEventListener('mousedown', function(e) { e.preventDefault(); });
    nbFmtEl.addEventListener('pointerdown', function(e) { if (e.pointerType !== 'mouse') e.preventDefault(); });
    nbPaintMarkBtn();
    nbFmtEl.addEventListener('click', function(e) {
      var b = e.target.closest('[data-f]'); if (!b) return;
      if (b.dataset.f === 'markpick') { nbFmtEl.classList.add('pal'); nbFmtEl.scrollLeft = 0; var cur = nbMarkColor(); Array.prototype.forEach.call(nbFmtEl.querySelectorAll('.nb-mk'), function(x) { x.setAttribute('aria-pressed', x.dataset.c === cur ? 'true' : 'false'); }); return; }
      if (b.dataset.f === 'palback') { nbFmtEl.classList.remove('pal'); return; }
      if (b.dataset.f === 'aa') { e.stopPropagation(); nbAaMenu(b); return; }
      if (b.dataset.f === 'type') { e.stopPropagation(); nbTypeMenu(b); return; }
      nbFormat(b.dataset.f, b.dataset.c);
    });
    document.addEventListener('pointerdown', function(e) {
      if (!e.target.closest('#nbSlash, #nbMenu, #nbAaPop, #nbAddRow, #nbPageMenuBtn, #nbAa, .nb-book-more, #nbFmt, .nb-plus')) nbHidePops();
    }, true);
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && (!nbMenuEl.hidden || !nbAaPop.hidden)) { nbMenuEl.hidden = true; nbAaPop.hidden = true; } });
    /* phone: swipe between pages */
    var sw = null;
    main.addEventListener('touchstart', function(e) {
      if (e.touches.length !== 1 || e.target.closest('.nb-tablewrap, .nb-ph-grid, input')) { sw = null; return; }
      sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    main.addEventListener('touchend', function(e) {
      if (!sw) return; var t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y; var ok = Date.now() - sw.t < 600; sw = null;
      var s = window.getSelection(); if (s && !s.isCollapsed) return;
      if (!ok || Math.abs(dx) < 80 || Math.abs(dy) > 50) return;
      var pages = nbSortedPages(), i = pages.findIndex(function(p) { return p.id === NB.pageId; }), j = i + (dx < 0 ? 1 : -1);
      if (pages[j]) nbOpenPage(pages[j].id, dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  var nbTitleT = null;
  function nbFocusEl(ed, atEnd) { ed.focus(); var r = document.createRange(); r.selectNodeContents(ed); r.collapse(atEnd !== false); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
  function nbFocusCell(id, idx) { var el = nbBlocksEl.querySelector('.nb-b[data-id="' + id + '"]'); if (!el) return; var c = el.querySelectorAll('.nb-cell')[idx]; if (c) nbFocusEl(c, false); }
  function nbFocusAtOffset(id, off) {
    var el = nbBlocksEl.querySelector('.nb-b[data-id="' + id + '"] .nb-ed'); if (!el) return;
    el.focus();
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, left = off;
    while ((n = walker.nextNode())) { if (n.textContent.length >= left) { var r = document.createRange(); r.setStart(n, left); r.collapse(true); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); return; } left -= n.textContent.length; }
    nbFocus(id);
  }
  function nbTableOp(block, op) {
    var bl = nbReadBlock(block); if (!bl) return;
    var rows = bl.rows || [], cols = rows[0] ? rows[0].length : 2;
    if (op === 'row') rows.push(new Array(cols).fill(''));
    else if (op === 'col' && cols < 8) rows.forEach(function(r) { r.push(''); });
    else if (op === 'delrow' && rows.length > 1) rows.pop();
    else if (op === 'delcol' && cols > 1) rows.forEach(function(r) { r.pop(); });
    bl.rows = rows;
    nbChanged(bl.id, true);
  }
  function nbOpenDrawer() { if (!window.matchMedia('(max-width: 899px)').matches) return; var ae = document.activeElement; if (ae && nbEl.contains(ae) && ae.isContentEditable) ae.blur(); nbFmtEl.hidden = true; nbEl.classList.add('drawer'); nbDockSync(); }
  function nbCloseDrawer() { nbEl.classList.remove('drawer'); nbDockSync(); }
  function nbCloseDrawerIfPhone(really) { if (really) nbCloseDrawer(); }

  /* ----- photos in pages (they reuse the folder gallery and viewer) ----- */
  function nbAddImagesToPage(files, nearId) {
    var p = nbPageNow(); if (!p) return;
    var target = null;
    var near = nearId && nbBlock(nearId);
    if (near && near.t === 'photos') target = near;
    if (!target) { var list = nbPageBlocks(p.id).filter(function(b) { return b.t === 'photos'; }); target = list[list.length - 1] || null; }
    if (!target) target = nbInsert('photos', nearId || nbLastId(), { name: 'Photos' });
    folderAddFiles(target.id, files);
  }
  function nbPhotoProxy(id) {
    var bl = nbBlock(id);
    if (!bl || bl.t !== 'photos') return null;
    return { __folder: bl, __nb: true, dataset: { linkId: id } };
  }

  /* ----- import from Notion: the export file (HTML, or Markdown & CSV) as .zip,
     or single .html / .md / .csv files. Everything lands in a new notebook. ----- */
  var NZ_FG = { gray: '#787774', brown: '#9f6b53', orange: '#d9730d', yellow: '#cb912f', green: '#448361', blue: '#337ea9', purple: '#9065b0', pink: '#c14c8a', red: '#d44c47' };
  var NZ_BG = { gray: '#f1f1ef', brown: '#f4eeee', orange: '#fbecdd', yellow: '#fbf3db', green: '#edf3ec', blue: '#e7f3f8', purple: '#f6f3f9', pink: '#faf1f5', red: '#fdebec' };
  function nzU16(b, i) { return b[i] | (b[i + 1] << 8); }
  function nzU32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }
  function nzU64(b, i) { return nzU32(b, i) + nzU32(b, i + 4) * 4294967296; }
  async function nzInflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('old-browser');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  /* a small zip reader: the central directory says where each file is */
  async function nzUnzip(buf, prefix, out) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (nzU32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('not-zip');
    var count = nzU16(b, eocd + 10), off = nzU32(b, eocd + 16);
    if ((count === 0xffff || off === 0xffffffff) && eocd >= 20 && nzU32(b, eocd - 20) === 0x07064b50) {
      var z64 = nzU64(b, eocd - 12); if (nzU32(b, z64) === 0x06064b50) { count = nzU64(b, z64 + 32); off = nzU64(b, z64 + 48); }
    }
    var dec = new TextDecoder('utf-8');
    for (var n = 0, p = off; n < count && nzU32(b, p) === 0x02014b50; n++) {
      var method = nzU16(b, p + 10), csize = nzU32(b, p + 20), usize = nzU32(b, p + 24), nl = nzU16(b, p + 28), xl = nzU16(b, p + 30), cl = nzU16(b, p + 32), lho = nzU32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      for (var x = p + 46 + nl, xe = x + xl; x + 4 <= xe;) {
        var hid = nzU16(b, x), hs = nzU16(b, x + 2), q = x + 4;
        if (hid === 1) { if (usize === 0xffffffff) { usize = nzU64(b, q); q += 8; } if (csize === 0xffffffff) { csize = nzU64(b, q); q += 8; } if (lho === 0xffffffff) { lho = nzU64(b, q); } }
        x += 4 + hs;
      }
      p += 46 + nl + xl + cl;
      if (/\/$/.test(name) || /(^|\/)(__MACOSX|\.DS_Store)/.test(name)) continue;
      var ds = lho + 30 + nzU16(b, lho + 26) + nzU16(b, lho + 28), raw = b.subarray(ds, ds + csize);
      var data = method === 0 ? raw.slice() : method === 8 ? await nzInflate(raw) : null;
      if (!data) continue;
      if (/\.zip$/i.test(name)) { await nzUnzip(data.buffer, prefix + name.replace(/\.zip$/i, '') + '/', out); continue; }
      out.push({ path: prefix + name, data: data });
    }
    return out;
  }
  function nzTitleFromPath(path) { return decodeURIComponent(path.split('/').pop()).replace(/\.(html?|md|csv)$/i, '').replace(/_all$/, '').replace(/\s+[0-9a-f]{32}$/i, '').trim() || 'Untitled page'; }
  function nzEsc(t) { var d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
  function nzResolve(baseDir, src) {
    var parts = (baseDir ? baseDir.split('/') : []).concat(decodeURIComponent(String(src).split('#')[0].split('?')[0]).split('/'));
    var outp = []; parts.forEach(function(s) { if (!s || s === '.') return; if (s === '..') outp.pop(); else outp.push(s); });
    return outp.join('/');
  }
  function nzMime(name) { var e = (name.split('.').pop() || '').toLowerCase(); return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif' }[e] || ''; }

  /* inline text of an HTML element: Notion colours become real colours */
  function nzInline(el) {
    var c = el.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('[class*="highlight-"]'), function(m) {
      var cls = /highlight-([a-z]+)(_background)?/.exec(m.className); if (!cls) return;
      var sp = document.createElement('span'); var bg = !!cls[2];
      if (bg ? NZ_BG[cls[1]] : NZ_FG[cls[1]]) sp.setAttribute('style', (bg ? 'background-color: ' + NZ_BG[cls[1]] : 'color: ' + NZ_FG[cls[1]]));
      while (m.firstChild) sp.appendChild(m.firstChild); m.parentNode.replaceChild(sp, m);
    });
    Array.prototype.forEach.call(c.querySelectorAll('a'), function(a) { var h = a.getAttribute('href') || ''; if (!/^https?:/i.test(h)) { a.replaceWith(document.createTextNode(a.textContent)); } });
    Array.prototype.forEach.call(c.querySelectorAll('img, svg, style, script'), function(x) { x.remove(); });
    return nbClean(c.innerHTML).trim();
  }
  function nzBlockColor(el) { var m = /block-color-([a-z]+)(_background)?/.exec(el.className || ''); return m ? { name: m[1], bg: !!m[2] } : null; }

  /* one Notion HTML page -> blocks */
  function nzFromHtml(text, dir, files) {
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var title = (doc.querySelector('.page-title') || doc.querySelector('title') || {}).textContent || '';
    var root = doc.querySelector('.page-body') || doc.body, out = [];
    var push = function(t, extra) { var bl = Object.assign({ t: t }, extra); var last = out[out.length - 1];
      /* Notion writes every list item as its own list: join neighbours */
      if ((t === 'bullets' || t === 'numbered') && last && last.t === t) { last.html = last.html.replace(/<\/(ul|ol)>$/, '') + bl.html.replace(/^<(ul|ol)[^>]*>/, ''); return; }
      if (t === 'todo' && last && last.t === 'todo') { last.items = last.items.concat(bl.items); return; }
      if (t === 'photos' && last && last.t === 'photos') { last.files = last.files.concat(bl.files); return; }
      out.push(bl); };
    var imgFile = function(src) { var path = nzResolve(dir, src), f = files[path]; return f && nzMime(path) ? new File([f], path.split('/').pop(), { type: nzMime(path) }) : null; };
    var listHtml = function(el, tag) {
      var li = Array.prototype.map.call(el.children, function(item) {
        var inner = item.cloneNode(true), nested = '';
        Array.prototype.forEach.call(inner.querySelectorAll(':scope > ul, :scope > ol, :scope > details, :scope > div'), function(n) { if (n.matches('ul, ol')) nested += '<' + n.tagName.toLowerCase() + '>' + Array.prototype.map.call(n.querySelectorAll(':scope > li'), function(l) { return '<li>' + nzInline(l) + '</li>'; }).join('') + '</' + n.tagName.toLowerCase() + '>'; else nested += '<br>' + nzInline(n); n.remove(); });
        return '<li>' + (nzInline(inner) || '<br>') + nested + '</li>';
      }).join('');
      return '<' + tag + '>' + li + '</' + tag + '>';
    };
    var walk = function(parent) {
      Array.prototype.forEach.call(parent.children, function(el) {
        var tag = el.tagName.toLowerCase(), cls = el.className || '';
        var bc = nzBlockColor(el), wrapColor = function(h) { return bc && h ? '<span style="' + (bc.bg ? 'background-color: ' + NZ_BG[bc.name] : 'color: ' + NZ_FG[bc.name]) + '">' + h + '</span>' : h; };
        if (/^h[1-6]$/.test(tag)) push(tag === 'h1' ? 'h1' : tag === 'h2' ? 'h2' : 'h3', { html: nbPlain(nzInline(el)) });
        else if (tag === 'p') { var h = nzInline(el); if (nbPlain(h) || /<br/.test(h)) push('text', { html: wrapColor(h) }); }
        else if (tag === 'ul' && /to-do-list/.test(cls)) push('todo', { items: Array.prototype.map.call(el.querySelectorAll(':scope > li'), function(li) { var on = !!li.querySelector('.checkbox-on'); var sp = li.querySelector('span.to-do-children-checked, span.to-do-children-unchecked') || li; return { id: nbId('i'), html: nzInline(sp), done: on }; }) });
        else if (tag === 'ul') push('bullets', { html: listHtml(el, 'ul') });
        else if (tag === 'ol') push('numbered', { html: listHtml(el, 'ol') });
        else if (tag === 'blockquote') push('quote', { html: wrapColor(nzInline(el)) });
        else if (tag === 'pre') push('code', { html: nzEsc(el.textContent.replace(/\n$/, '')).replace(/\n/g, '<br>') });
        else if (tag === 'hr') push('hr', {});
        else if (tag === 'details') {
          var sm = el.querySelector(':scope > summary'), body = el.cloneNode(true); var s2 = body.querySelector(':scope > summary'); if (s2) s2.remove();
          var parts = []; Array.prototype.forEach.call(body.children, function(ch) { if (ch.matches('ul, ol')) parts.push(Array.prototype.map.call(ch.querySelectorAll('li'), function(li) { return '• ' + nzInline(li); }).join('<br>')); else parts.push(nzInline(ch)); });
          push('toggle', { html: sm ? nzInline(sm) : '', body: parts.filter(Boolean).join('<br>') });
        }
        else if (tag === 'figure' && /callout/.test(cls)) {
          var icon = el.querySelector('.icon'), emo = icon ? icon.textContent.trim() : '', txt = el.cloneNode(true); var ic2 = txt.querySelector('.icon'); if (ic2) ic2.parentNode.remove ? ic2.remove() : 0;
          var col = (/block-color-([a-z]+)/.exec(cls) || [])[1];
          push('callout', { html: Array.prototype.map.call(txt.querySelectorAll('div > p, div > ul, div > ol') .length ? txt.querySelectorAll('div > p, div > ul, div > ol') : [txt], function(x) { return nzInline(x); }).join('<br>').replace(/^(<div><\/div>)+/, ''), emoji: emo && emo.length <= 4 ? emo : '💡', color: NB_CO_COLORS.indexOf(col) >= 0 ? col : 'gray' });
        }
        else if (tag === 'figure' && el.querySelector('img')) { var f = imgFile(el.querySelector('img').getAttribute('src') || ''); if (f) push('photos', { files: [f] }); var cap = el.querySelector('figcaption'); if (cap && nbPlain(cap.textContent)) push('text', { html: '<i>' + nzEsc(cap.textContent) + '</i>' }); }
        else if (tag === 'img') { var f2 = imgFile(el.getAttribute('src') || ''); if (f2) push('photos', { files: [f2] }); }
        else if (tag === 'table') {
          var rows = Array.prototype.map.call(el.querySelectorAll('tr'), function(tr) { return Array.prototype.map.call(tr.children, function(td) { return nzInline(td); }); });
          if (rows.length) { var w = Math.max.apply(null, rows.map(function(r) { return r.length; })); rows = rows.map(function(r) { while (r.length < w) r.push(''); return r; }); push('table', { rows: rows }); }
        }
        else if (tag === 'figure' && /equation/.test(cls)) push('code', { html: nzEsc(el.textContent.trim()) });
        else if (tag === 'figure' && /(bookmark|link-to-page|embed)/.test(cls)) { var a = el.querySelector('a'); if (a) { var href = a.getAttribute('href') || ''; push('text', { html: /^https?:/i.test(href) ? '<a href="' + nzEsc(href) + '">' + nzEsc(a.textContent.trim() || href) + '</a>' : '↳ ' + nzEsc(a.textContent.trim()) }); } }
        else if (tag === 'div' || tag === 'section' || tag === 'figure' || tag === 'header' || tag === 'article') walk(el);
      });
    };
    walk(root);
    return { title: title.trim(), blocks: out };
  }

  /* one Notion Markdown page -> blocks */
  function nzMdInline(t) {
    var h = nzEsc(t);
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<i>$2</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
    h = h.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function(m, label, href) { href = href.replace(/&amp;/g, '&'); return /^https?:/i.test(href) ? '<a href="' + nzEsc(href) + '">' + label + '</a>' : label; });
    return h;
  }
  function nzFromMd(text, dir, files) {
    var lines = text.replace(/\r/g, '').split('\n'), out = [], title = '', para = [], i = 0;
    var flush = function() { if (para.length) { out.push({ t: 'text', html: para.map(nzMdInline).join('<br>') }); para = []; } };
    var img = function(src) { var path = nzResolve(dir, src), f = files[path]; return f && nzMime(path) ? new File([f], path.split('/').pop(), { type: nzMime(path) }) : null; };
    if (/^# /.test(lines[0] || '')) { title = lines[0].slice(2).trim(); i = 1; }
    for (; i < lines.length; i++) {
      var L = lines[i], m;
      if (/^```/.test(L)) { flush(); var code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); out.push({ t: 'code', html: nzEsc(code.join('\n')).replace(/\n/g, '<br>') }); continue; }
      if (/^\s*<aside>/.test(L)) { flush(); var box = [L.replace(/^\s*<aside>/, '')]; while (!/<\/aside>/.test(box[box.length - 1]) && i + 1 < lines.length) box.push(lines[++i]); var bt = box.join('\n').replace(/<\/aside>.*/, '').trim(); var em = /^(\p{Extended_Pictographic}️?)\s*/u.exec(bt); out.push({ t: 'callout', emoji: em ? em[1] : '💡', color: 'gray', html: (em ? bt.slice(em[0].length) : bt).split('\n').filter(function(x) { return x.trim(); }).map(nzMdInline).join('<br>') }); continue; }
      if (!L.trim()) { flush(); continue; }
      if ((m = /^(#{1,6}) (.*)$/.exec(L))) { flush(); out.push({ t: m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : 'h3', html: nzEsc(m[2].trim()) }); continue; }
      if (/^(-{3,}|\*{3,})$/.test(L.trim())) { flush(); out.push({ t: 'hr' }); continue; }
      if ((m = /^\s*!\[[^\]]*\]\(([^)]+)\)\s*$/.exec(L))) { flush(); var f = img(m[1]); if (f) { var last = out[out.length - 1]; if (last && last.t === 'photos') last.files.push(f); else out.push({ t: 'photos', files: [f] }); } continue; }
      if ((m = /^\s*[-*+] \[( |x|X)\] (.*)$/.exec(L))) { flush(); var it = { id: nbId('i'), html: nzMdInline(m[2]), done: m[1] !== ' ' }; var lt = out[out.length - 1]; if (lt && lt.t === 'todo') lt.items.push(it); else out.push({ t: 'todo', items: [it] }); continue; }
      if ((m = /^(\s*)[-*+] (.*)$/.exec(L))) { flush(); var lb = out[out.length - 1], li = '<li>' + nzMdInline(m[2]) + '</li>'; if (lb && lb.t === 'bullets') lb.html = lb.html.replace(/<\/ul>$/, li + '</ul>'); else out.push({ t: 'bullets', html: '<ul>' + li + '</ul>' }); continue; }
      if ((m = /^(\s*)\d+[.)] (.*)$/.exec(L))) { flush(); var ln = out[out.length - 1], li2 = '<li>' + nzMdInline(m[2]) + '</li>'; if (ln && ln.t === 'numbered') ln.html = ln.html.replace(/<\/ol>$/, li2 + '</ol>'); else out.push({ t: 'numbered', html: '<ol>' + li2 + '</ol>' }); continue; }
      if (/^> ?/.test(L)) { flush(); var q = [L.replace(/^> ?/, '')]; while (i + 1 < lines.length && /^> ?/.test(lines[i + 1])) q.push(lines[++i].replace(/^> ?/, '')); out.push({ t: 'quote', html: q.map(nzMdInline).join('<br>') }); continue; }
      if (/^\s*\|.*\|\s*$/.test(L)) { flush(); var rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { var r = lines[i++].trim().replace(/^\||\|$/g, '').split('|').map(function(c) { return c.trim(); }); if (!r.every(function(c) { return /^:?-{2,}:?$/.test(c); })) rows.push(r.map(nzMdInline)); } i--; if (rows.length) out.push({ t: 'table', rows: rows }); continue; }
      para.push(L);
    }
    flush();
    return { title: title, blocks: out };
  }
  function nzCsv(text) {
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function(r) { return r.some(function(c) { return c.trim(); }); }).map(function(r) { return r.map(function(c) { return nzEsc(c); }); });
  }
  async function nzImport(fileList) {
    var entries = [];
    for (var k = 0; k < fileList.length; k++) {
      var fl = fileList[k], ab = await fl.arrayBuffer();
      if (/\.zip$/i.test(fl.name) || fl.type === 'application/zip') await nzUnzip(ab, '', entries);
      else entries.push({ path: fl.name, data: new Uint8Array(ab) });
    }
    var files = {}; entries.forEach(function(e) { files[e.path] = e.data; });
    var dec = new TextDecoder('utf-8');
    var pagesIn = entries.filter(function(e) { return /\.(html?|md)$/i.test(e.path) && !/(^|\/)index\.html?$/i.test(e.path); });
    var hasHtml = pagesIn.some(function(e) { return /\.html?$/i.test(e.path); });
    var csvs = hasHtml ? [] : entries.filter(function(e) { return /\.csv$/i.test(e.path) && !(/_all\.csv$/i.test(e.path) === false && files[e.path.replace(/\.csv$/i, '_all.csv')]); });
    pagesIn.sort(function(a, b) { return a.path.split('/').length - b.path.split('/').length || (a.path < b.path ? -1 : 1); });
    var pages = [];
    pagesIn.forEach(function(e) {
      var dir = e.path.split('/').slice(0, -1).join('/'), text = dec.decode(e.data);
      var r = /\.md$/i.test(e.path) ? nzFromMd(text, dir, files) : nzFromHtml(text, dir, files);
      pages.push({ title: r.title || nzTitleFromPath(e.path), blocks: r.blocks });
    });
    csvs.forEach(function(e) { var rows = nzCsv(dec.decode(e.data)); if (rows.length) pages.push({ title: nzTitleFromPath(e.path), blocks: [{ t: 'table', rows: rows }] }); });
    if (!pages.length) throw new Error('empty');
    /* a new notebook, one page per Notion page */
    var name = pages.length === 1 ? pages[0].title : 'Notion';
    var id = 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    boardsManifest.boards.push({ id: id, name: name.slice(0, 80) });
    saveBoardsManifest(); renderBoardSwitcher(); switchToBoard(id);
    NB.pages = []; NB.blocks = [];
    var photoJobs = [];
    pages.forEach(function(pg, pi) {
      var pid = 'p_' + nbId('n'); NB.pages.push({ id: pid, title: pg.title.slice(0, 120), o: pi + 1 });
      pg.blocks.forEach(function(bl, bi) {
        var b = { id: nbId('b'), pg: pid, o: bi + 1, t: bl.t };
        if (bl.t === 'todo') b.items = bl.items.length ? bl.items : [{ id: nbId('i'), html: '', done: false }];
        else if (bl.t === 'table') b.rows = bl.rows;
        else if (bl.t === 'photos') { b.name = 'Photos'; b.sort = 'az'; b.photos = []; photoJobs.push([b.id, bl.files]); }
        else if (bl.t === 'toggle') { b.html = bl.html || ''; b.body = bl.body || ''; }
        else if (bl.t !== 'hr') { b.html = bl.html || ''; if (bl.t === 'callout') { b.emoji = bl.emoji; b.color = bl.color; } }
        NB.blocks.push(b);
      });
    });
    NB.pageId = (NB.pages[0] || {}).id;
    nbRender(); saveWorkspace();
    for (var j = 0; j < photoJobs.length; j++) { try { await folderAddFiles(photoJobs[j][0], photoJobs[j][1]); } catch (e) {} }
    return { pages: pages.length, photos: photoJobs.reduce(function(n, x) { return n + x[1].length; }, 0) };
  }
  var nzPicker = document.createElement('input'); nzPicker.type = 'file'; nzPicker.multiple = true; nzPicker.accept = '.zip,.html,.htm,.md,.csv,application/zip'; nzPicker.hidden = true; document.body.appendChild(nzPicker);
  nzPicker.addEventListener('change', function() {
    var fl = Array.prototype.slice.call(nzPicker.files || []); if (!fl.length) return;
    showToast('Importing from Notion…');
    nzImport(fl).then(function(r) { showToast('Imported ' + r.pages + (r.pages === 1 ? ' page' : ' pages') + (r.photos ? ' and ' + r.photos + (r.photos === 1 ? ' photo' : ' photos') : '')); })
      .catch(function(err) { showToast(err && err.message === 'old-browser' ? 'Update your browser to import a .zip' : err && err.message === 'empty' ? 'No Notion pages found in that file' : 'That file could not be imported'); if (window.console) console.error(err); });
  });
  window.NotesinoNotionImport = nzImport;

  /* ===== Materials (1.7): photos and PDFs per subject =====
     One special notebook (board.kind = 'materials'): every subject is a page,
     with a photos block and a files block (PDFs). So sync, sharing, offline
     edits and merging work exactly like any notebook. */
  var MAT = { filter: '', want: '', tag: '', showTags: false };
  var PDF_MAX = 25 * 1024 * 1024, PDF_PART = 1900 * 1024;
  function matBoard() { return boardsManifest ? boardsManifest.boards.filter(function(b) { return b.kind === 'materials' && !b.from; })[0] : null; }
  function matIsOpen() { var b = activeBoard(); return !!(b && b.kind === 'materials'); }
  function matOpen(subject) {
    var b = matBoard();
    if (!b) { b = { id: 'materials_' + Date.now().toString(36), name: 'Materials', kind: 'materials' }; boardsManifest.boards.push(b); saveBoardsManifest(); renderBoardSwitcher(); }
    MAT.want = subject || ''; MAT.filter = ''; MAT.tag = ''; MAT.showTags = false;
    var t = document.querySelector('.tab[data-tab="board"]'); if (t) t.click();
    if (activeBoard() && activeBoard().id === b.id) nbRender(); else switchToBoard(b.id);
    nbCloseDrawerIfPhone(true);
  }
  window.NotesinoMaterials = matOpen;
  function matPageFor(subject) { var sl = nbSlug(subject); return NB.pages.filter(function(p) { return nbSlug(p.title || '') === sl; })[0] || null; }
  /* a subject's page and its blocks, made only when something is filed there */
  function matEnsure(subject, kind) {
    var p = matPageFor(subject);
    if (!p) { p = { id: 'p_' + nbId('m'), title: subject, o: (nbSortedPages().slice(-1)[0] || { o: 0 }).o + 1 }; NB.pages.push(p); }
    var bl = nbPageBlocks(p.id).filter(function(b) { return b.t === kind; })[0];
    if (!bl) {
      bl = { id: nbId('b'), pg: p.id, o: kind === 'photos' ? 1 : 2, t: kind };
      if (kind === 'photos') { bl.name = 'Photos'; bl.sort = 'new'; bl.photos = []; } else bl.files = [];
      NB.blocks.push(bl);
    }
    return bl;
  }
  function matSubjects() {
    var have = {}, out = [];
    NB.pages.forEach(function(p) { have[nbSlug(p.title || '')] = 1; });
    (typeof nbTimetableSubjects === 'function' ? nbTimetableSubjects() : []).concat(['Other']).forEach(function(s) { if (!have[nbSlug(s)]) { have[nbSlug(s)] = 1; out.push(s); } });
    return out;
  }
  function matCurrentSubject() { var p = MAT.filter && nbPage(MAT.filter); return p ? p.title : MAT.want || 'Other'; }
  function matItems(allTags) {
    var items = [];
    nbSortedPages().forEach(function(p) {
      if (MAT.filter && p.id !== MAT.filter) return;
      if (!MAT.filter && MAT.want) return;
      nbPageBlocks(p.id).forEach(function(b) {
        if (b.t === 'photos') (b.photos || []).forEach(function(x) { items.push({ k: 'ph', b: b, it: x, pg: p }); });
        if (b.t === 'files') (b.files || []).forEach(function(x) { items.push({ k: 'pdf', b: b, it: x, pg: p }); });
      });
    });
    if (!allTags && MAT.tag) items = items.filter(function(x) { return (x.it.tag || 'Other') === MAT.tag; });
    return items.sort(function(a, b) { return (b.it.at || 0) - (a.it.at || 0); });
  }
  var MAT_IC = {
    pdf: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="M8.5 16.5h7M8.5 13h7" stroke-linecap="round"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    empty: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'
  };
  function matSizeText(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB'; }
  /* ===== 1.80 Materials: coloured folders, then items with a name and a keyword ===== */
  function matFolderColor(pg) { return (pg && pg.color) || (pg && typeof subjectColor === 'function' && subjectColor(pg.title)) || 'var(--accent-solid)'; }
  function matCount(pg) { var n = 0; nbPageBlocks(pg.id).forEach(function(b) { n += (b.photos || b.files || []).length; }); return n; }
  function matInline(el, value, save, cls) {
    var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'nb-inline ' + (cls || ''); inp.value = value || ''; inp.maxLength = 60; inp.setAttribute('aria-label', 'Name');
    el.textContent = ''; el.appendChild(inp); setTimeout(function() { inp.focus(); inp.select(); }, 20);
    var done = false, finish = function(ok) { if (done) return; done = true; var v = inp.value.trim().slice(0, 60); if (ok && v && v !== value) save(v); else matRender(); };
    inp.addEventListener('keydown', function(e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('click', function(e) { e.stopPropagation(); });
    inp.addEventListener('blur', function() { finish(true); });
  }
  function matSaved() { saveWorkspace(); if (typeof nbLiveSoon === 'function') nbLiveSoon(); matRender(); }
  function matRender() {
    document.body.classList.add('nb-mat-on');
    nbRenderCrumb();
    if (MAT.want) { var wp = matPageFor(MAT.want); MAT.filter = wp ? wp.id : ''; if (wp) MAT.want = ''; }
    if (MAT.filter && !nbPage(MAT.filter)) MAT.filter = '';
    nbTitleEl.textContent = (window.NS_I18N ? NS_I18N.t('Materials') : 'Materials'); nbTitleEl.setAttribute('contenteditable', 'false');
    var ro = document.body.classList.contains('nb-ro'), folder = MAT.filter ? nbPage(MAT.filter) : null, inFolder = !!(folder || MAT.want);
    var box = document.createElement('div'); box.className = 'mat' + (inFolder ? ' mat-in' : ' mat-home');
    if (inFolder) {
      var head = document.createElement('div'); head.className = 'mat-fhead';
      head.style.setProperty('--fc', matFolderColor(folder || { title: MAT.want }));
      head.innerHTML = '<button type="button" class="mat-back" aria-label="All folders" title="All folders"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button><span class="mat-fdot"></span>';
      var fn = document.createElement('b'); fn.className = 'mat-fname' + ((folder ? folder.title : MAT.want) === 'Other' ? '' : ' no-i18n'); fn.textContent = folder ? folder.title : MAT.want; head.appendChild(fn);
      var tags = [], items0 = matItems(true);
      items0.forEach(function(x) { var t = x.it.tag || 'Other'; if (tags.indexOf(t) === -1) tags.push(t); });
      if (tags.length > 1 || MAT.tag) {
        var fb = document.createElement('button'); fb.type = 'button'; fb.className = 'mat-filter-btn' + (MAT.showTags || MAT.tag ? ' on' : ''); fb.setAttribute('aria-label', 'Filter'); fb.title = 'Filter';
        fb.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>' + (MAT.tag ? '<span class="mat-filter-n">1</span>' : '');
        head.appendChild(fb);
      }
      box.appendChild(head);
      if ((MAT.showTags || MAT.tag) && tags.length) {
        var tr = document.createElement('div'); tr.className = 'mat-tags';
        ['__all'].concat(tags.sort(function(a, b) { return a.localeCompare(b); })).forEach(function(t) {
          var c = document.createElement('button'); c.type = 'button'; c.className = 'mat-tag-chip' + ((t === '__all' ? !MAT.tag : MAT.tag === t) ? ' on' : '') + (t === '__all' || t === 'Other' ? '' : ' no-i18n'); c.dataset.tag = t; c.textContent = t === '__all' ? 'All' : t;
          tr.appendChild(c);
        });
        box.appendChild(tr);
      }
    }
    if (!ro) {
      var acts = document.createElement('div'); acts.className = 'mat-acts';
      acts.innerHTML = '<button type="button" class="mat-act mat-act-dev"><span class="mat-act-ic">' + MAT_IC.upload + '</span><span><b>From device</b><small>Photos and PDFs</small></span></button>' +
        '<button type="button" class="mat-act mat-act-cam"><span class="mat-act-ic">' + MAT_IC.camera + '</span><span><b>Camera</b><small>Take a photo</small></span></button>';
      box.appendChild(acts);
    }
    if (!inFolder) {
      var fg = document.createElement('div'); fg.className = 'mat-folders';
      nbSortedPages().forEach(function(pg) {
        var t = document.createElement('button'); t.type = 'button'; t.className = 'mat-folder'; t.dataset.fid = pg.id; t.style.setProperty('--fc', matFolderColor(pg));
        var emj = typeof apSubjEmoji === 'function' ? apSubjEmoji(pg.title) : '';
        t.innerHTML = '<span class="mat-folder-ic"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" stroke="none"><path d="M3 7.5a2.5 2.5 0 0 1 2.5-2.5h4l2 2h7a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17z"/></svg>' + (emj ? '<i>' + emj + '</i>' : '') + '</span>';
        var nm = document.createElement('b'); nm.className = pg.title === 'Other' ? '' : 'no-i18n'; nm.textContent = pg.title || 'Other'; t.appendChild(nm);
        var ct = document.createElement('small'); ct.className = 'no-i18n'; ct.textContent = String(matCount(pg)); t.appendChild(ct);
        fg.appendChild(t);
      });
      if (!ro) {
        var nf = document.createElement('div'); nf.className = 'mat-folder mat-folder-new'; nf.setAttribute('role', 'button'); nf.tabIndex = 0;
        nf.innerHTML = '<span class="mat-folder-ic">' + MAT_IC.plus + '</span><b>New folder</b>';
        fg.appendChild(nf);
      }
      box.appendChild(fg);
      if (!nbSortedPages().length) { var em0 = document.createElement('div'); em0.className = 'mat-empty'; em0.innerHTML = MAT_IC.empty + '<b>Nothing here yet</b><span>Add photos and PDFs</span>'; box.appendChild(em0); }
    } else {
      var items = matItems();
      var grid = document.createElement('div'); grid.className = 'mat-grid';
      items.forEach(function(x) {
        var t = document.createElement('div'); t.className = 'mat-tile mat-' + x.k; t.dataset.b = x.b.id; t.dataset.i = x.it.id;
        var open = document.createElement('button'); open.type = 'button'; open.className = 'mat-open'; open.setAttribute('aria-label', 'Open ' + (x.it.name || ''));
        if (x.k === 'ph') { var im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.draggable = false; phShowInto(im, x.it.id, 'thumb'); open.appendChild(im); }
        else open.innerHTML = '<span class="mat-pdf-ic">' + MAT_IC.pdf + '<b>PDF</b></span>';
        t.appendChild(open);
        var cap = document.createElement('div'); cap.className = 'mat-cap';
        var nm2 = document.createElement('span'); nm2.className = 'mat-name no-i18n'; nm2.textContent = x.k === 'pdf' ? (x.it.name || 'PDF') : nsPhotoName(x.it.name, x.it.at, 'Photo'); cap.appendChild(nm2);
        var tg = document.createElement('span'); tg.className = 'mat-tag' + ((x.it.tag || 'Other') === 'Other' ? '' : ' no-i18n'); tg.textContent = x.it.tag || 'Other'; cap.appendChild(tg);
        t.appendChild(cap);
        grid.appendChild(t);
      });
      box.appendChild(grid);
      if (!items.length) setTimeout(function() { nsPointAt(box.querySelector('.mat-act-dev'), 'notesino_hint_mat_v1', 'ns-halo-mat'); }, 500);
      if (!items.length) { var em = document.createElement('div'); em.className = 'mat-empty'; em.innerHTML = MAT_IC.empty + '<b>Nothing here yet</b><span>Add photos and PDFs</span>'; box.appendChild(em); }
    }
    nbBlocksEl.innerHTML = ''; nbBlocksEl.appendChild(box);
    if (MAT.renameFolder) { MAT.renameFolder = false; var fe = box.querySelector('.mat-fname'); if (fe && folder) matInline(fe, folder.title, function(v) { folder.title = v; matSaved(); }); }
    if (window.NotesinoPaintViews) window.NotesinoPaintViews();
  }
  function matAdd(how) {
    var subject = MAT.filter && nbPage(MAT.filter) ? nbPage(MAT.filter).title : (MAT.want || 'Other');
    var pb = matEnsure(subject, 'photos'); MAT.filter = pb.pg; MAT.want = ''; saveWorkspace();
    folderPickPhotos(pb.id, how);
  }
  function matFindItem(blockId, itemId) {
    var bl = nbBlock(blockId); if (!bl) return null;
    var list = bl.t === 'photos' ? bl.photos : bl.files, it = (list || []).filter(function(x) { return x.id === itemId; })[0];
    return it ? { bl: bl, it: it } : null;
  }
  function matItemActions(anchor, blockId, itemId) {
    var f = matFindItem(blockId, itemId); if (!f || document.body.classList.contains('nb-ro')) return;
    var bl = f.bl, it = f.it, cur = nbPage(bl.pg);
    var items = [];
    nbSortedPages().forEach(function(pg) {
      if (cur && pg.id === cur.id) return;
      items.push({ label: '→ ' + pg.title, run: function() {
        var to = matEnsure(pg.title, bl.t);
        if (bl.t === 'photos') { bl.photos = bl.photos.filter(function(x) { return x.id !== it.id; }); to.photos = (to.photos || []).concat([it]); }
        else { bl.files = bl.files.filter(function(x) { return x.id !== it.id; }); to.files = (to.files || []).concat([it]); }
        matSaved(); showToast('Moved to ' + pg.title);
      } });
    });
    if (items.length) items.push({ sep: true });
    items.push({ label: 'Delete', danger: true, disabled: bl.t === 'photos' && !folderCanDelete(), run: function() {
      if (bl.t === 'photos') bl.photos = bl.photos.filter(function(x) { return x.id !== it.id; }); else bl.files = bl.files.filter(function(x) { return x.id !== it.id; });
      phQueueDelete([it.id]); matSaved(); showToast('Deleted', window.NotesinoUndo);
    } });
    nbOpenMenu(anchor, items);
  }
  function matFolderActions(anchor, pg) {
    if (document.body.classList.contains('nb-ro')) return;
    nbOpenMenu(anchor, [
      { label: 'Rename', run: function() { MAT.filter = pg.id; MAT.renameFolder = true; matRender(); } },
      { label: 'Colour…', run: function() { nbPickColor(anchor, pg.color, function(c) { if (c) pg.color = c; else delete pg.color; matSaved(); }); } },
      { sep: true },
      { label: 'Delete folder', danger: true, run: function() {
        var ids = []; nbPageBlocks(pg.id).forEach(function(b) { (b.photos || b.files || []).forEach(function(x) { ids.push(x.id); }); });
        NB.blocks = NB.blocks.filter(function(b) { return b.pg !== pg.id; }); NB.pages = NB.pages.filter(function(x) { return x.id !== pg.id; });
        if (ids.length) phQueueDelete(ids);
        if (MAT.filter === pg.id) MAT.filter = '';
        matSaved(); showToast('Folder deleted', window.NotesinoUndo);
      } }
    ]);
  }
  /* PDFs: kept on this device first (works offline), uploaded in parts */
  async function filesAddPdfs(targetId, files) {
    var tb = nbBlock(targetId); if (!tb) return;
    var fb = tb.t === 'files' ? tb : nbPageBlocks(tb.pg).filter(function(b) { return b.t === 'files'; })[0];
    if (!fb) { fb = { id: nbId('b'), pg: tb.pg, o: nbOrderAfter(tb.pg, tb.id), t: 'files', files: [] }; NB.blocks.push(fb); }
    var me = folderMe(), b = activeBoard(), room = b && b.room ? b.room.id : '', done = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (f.size > PDF_MAX) { showToast('That PDF is too big (max 25 MB)'); continue; }
      var head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      if (String.fromCharCode.apply(null, head) !== '%PDF') { showToast('That file is not a PDF'); continue; }
      var id = phNewId();
      await phPut({ id: id, pdf: f.slice(0, f.size, 'application/pdf'), pending: true, room: room });
      var item = { id: id, name: String(f.name || 'PDF').replace(/\.pdf$/i, '').slice(0, 80), bytes: f.size, at: Date.now() };
      if (me.by) { item.by = me.by; item.byName = me.name; }
      fb.files = (fb.files || []).concat([item]); done++;
    }
    if (!done) return;
    nbRenderPage(); saveWorkspace(); nbLiveSoon();
    showToast(done === 1 ? 'Added 1 PDF' : 'Added ' + done + ' PDFs');
    if (!phRelay()) showToast('Saved on this device. Sign in with Google to back them up.');
    phFlush();
  }
  async function pdfBlob(id) {
    var rec = await phGet(id);
    if (rec && rec.pdf) return rec.pdf;
    var u = phRelay(); if (!u) return null;
    var res = await fetch(u.relayUrl + '/files/' + id, { headers: { Authorization: 'Bearer ' + u.token } });
    if (!res.ok) return null;
    var blob = await res.blob();
    rec = (await phGet(id)) || { id: id, pending: false }; rec.pdf = blob; phPut(rec).catch(function() {});
    return blob;
  }
  async function pdfOpen(id) {
    var w = null;
    if (!window.NotesinoNative) { try { w = window.open('', '_blank'); } catch (e) {} }
    var blob = await pdfBlob(id).catch(function() { return null; });
    if (!blob) { if (w) w.close(); showToast('That PDF is not on this device yet'); return; }
    var url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    if (w) { w.location.href = url; return; }
    if (window.NotesinoNative) { showToast('Open PDFs in the browser version for now'); return; }
    var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  }
  /* rename, move to another subject, delete (Undo) */
  var matPop = null;
  function matPopEnsure() {
    if (matPop) return;
    matPop = document.createElement('div'); matPop.className = 'mat-pop'; matPop.hidden = true; document.body.appendChild(matPop);
    document.addEventListener('pointerdown', function(e) { if (!matPop.hidden && !matPop.contains(e.target) && !e.target.closest('.mat-more, .mat-chip-add')) matPop.hidden = true; }, true);
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape') matPop.hidden = true; });
  }
  function matItemMenu(anchor, blockId, itemId) {
    var bl = nbBlock(blockId); if (!bl) return;
    var list = bl.t === 'photos' ? bl.photos : bl.files, it = (list || []).filter(function(x) { return x.id === itemId; })[0]; if (!it) return;
    matPopEnsure(); matPop.innerHTML = '';
    var ro = document.body.classList.contains('nb-ro');
    var inp = document.createElement('input'); inp.className = 'mat-rename'; inp.value = it.name || ''; inp.maxLength = 80; inp.setAttribute('aria-label', 'Name'); inp.disabled = ro;
    inp.addEventListener('change', function() { it.name = inp.value.trim().slice(0, 80) || it.name; nbRenderPage(); saveWorkspace(); nbLiveSoon(); });
    inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { inp.blur(); matPop.hidden = true; } });
    matPop.appendChild(inp);
    var mv = document.createElement('div'); mv.className = 'mat-move';
    var cur = nbPage(bl.pg), names = nbSortedPages().map(function(p) { return p.title; }).concat(matSubjects());
    names.forEach(function(n) {
      if (cur && nbSlug(n) === nbSlug(cur.title)) return;
      var c = document.createElement('button'); c.type = 'button'; c.className = 'mat-chip'; c.textContent = n; if (n !== 'Other') c.classList.add('no-i18n'); c.disabled = ro;
      c.addEventListener('click', function() {
        var to = matEnsure(n, bl.t);
        if (bl.t === 'photos') { bl.photos = bl.photos.filter(function(x) { return x.id !== it.id; }); to.photos = (to.photos || []).concat([it]); }
        else { bl.files = bl.files.filter(function(x) { return x.id !== it.id; }); to.files = (to.files || []).concat([it]); }
        matPop.hidden = true; nbRenderPage(); saveWorkspace(); nbLiveSoon(); showToast('Moved to ' + n);
      });
      mv.appendChild(c);
    });
    var mvh = document.createElement('small'); mvh.textContent = 'Move to'; matPop.appendChild(mvh); matPop.appendChild(mv);
    var del = document.createElement('button'); del.type = 'button'; del.className = 'mat-del'; del.textContent = 'Delete';
    del.disabled = ro || (bl.t === 'photos' && !folderCanDelete());
    del.addEventListener('click', function() {
      if (bl.t === 'photos') bl.photos = bl.photos.filter(function(x) { return x.id !== it.id; }); else bl.files = bl.files.filter(function(x) { return x.id !== it.id; });
      phQueueDelete([it.id]); matPop.hidden = true; nbRenderPage(); saveWorkspace(); nbLiveSoon(); showToast('Deleted', window.NotesinoUndo);
    });
    matPop.appendChild(del);
    matPop.hidden = false;
    var r = anchor.getBoundingClientRect(), pw = Math.min(280, innerWidth - 16);
    matPop.style.width = pw + 'px'; matPop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.right - pw)) + 'px';
    var ph = matPop.offsetHeight; matPop.style.top = (r.bottom + 6 + ph > innerHeight - 8 ? Math.max(8, r.top - ph - 6) : r.bottom + 6) + 'px';
  }
  /* the subject menu for the + chip */
  function matSubjectMenu(anchor) {
    matPopEnsure(); matPop.innerHTML = '';
    var mv = document.createElement('div'); mv.className = 'mat-move';
    matSubjects().forEach(function(n) { var c = document.createElement('button'); c.type = 'button'; c.className = 'mat-chip'; c.textContent = n; if (n !== 'Other') c.classList.add('no-i18n');
      c.addEventListener('click', function() { matPop.hidden = true; MAT.want = n; MAT.filter = ''; matRender(); }); mv.appendChild(c); });
    if (!mv.children.length) { var none = document.createElement('small'); none.textContent = 'All subjects are here'; mv.appendChild(none); }
    matPop.appendChild(mv); matPop.hidden = false;
    var r = anchor.getBoundingClientRect(), pw = Math.min(280, innerWidth - 16);
    matPop.style.width = pw + 'px'; matPop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left)) + 'px'; matPop.style.top = (r.bottom + 6) + 'px';
  }
  document.addEventListener('click', function(e) {
    if (!e.target.closest || !e.target.closest('#nbBlocks') || !matIsOpen()) return;
    if (e.target.closest('input')) return;
    var ro = document.body.classList.contains('nb-ro');
    if (e.target.closest('.mat-back')) { MAT.filter = ''; MAT.want = ''; MAT.tag = ''; MAT.showTags = false; matRender(); return; }
    if (e.target.closest('.mat-filter-btn')) { MAT.showTags = !(MAT.showTags || MAT.tag); if (!MAT.showTags) MAT.tag = ''; matRender(); return; }
    var tc = e.target.closest('.mat-tag-chip'); if (tc) { MAT.tag = tc.dataset.tag === '__all' ? '' : tc.dataset.tag; matRender(); return; }
    var fo = e.target.closest('.mat-folder[data-fid]'); if (fo) { MAT.filter = fo.dataset.fid; MAT.want = ''; MAT.tag = ''; MAT.showTags = false; matRender(); return; }
    var nf = e.target.closest('.mat-folder-new');
    if (nf && !ro) {
      var lbl = nf.querySelector('b');
      matInline(lbl, '', function(v) {
        var used = nbSortedPages().map(function(p) { return p.color; });
        var col = NB_COLORS.filter(function(c) { return used.indexOf(c) === -1; })[0] || NB_COLORS[0];
        if (!matPageFor(v)) NB.pages.push({ id: 'p_' + nbId('m'), title: v, o: (nbSortedPages().slice(-1)[0] || { o: 0 }).o + 1, color: col });
        matSaved();
      });
      return;
    }
    var fname = e.target.closest('.mat-fname');
    if (fname && !ro && MAT.filter && nbPage(MAT.filter)) { var pg = nbPage(MAT.filter); matInline(fname, pg.title, function(v) { pg.title = v; matSaved(); }); return; }
    var nm = e.target.closest('.mat-name, .mat-tag');
    if (nm && !ro) {
      var tile = nm.closest('.mat-tile'), f = matFindItem(tile.dataset.b, tile.dataset.i); if (!f) return;
      var isTag = nm.classList.contains('mat-tag');
      matInline(nm, isTag ? (f.it.tag || '') : (f.it.name || ''), function(v) { if (isTag) f.it.tag = v; else f.it.name = v; matSaved(); }, isTag ? 'mat-tag-inp' : '');
      return;
    }
    var op = e.target.closest('.mat-open'); if (op) { var t2 = op.closest('.mat-tile'); if (t2.classList.contains('mat-pdf')) pdfOpen(t2.dataset.i); else openViewer(t2.dataset.b, t2.dataset.i); return; }
    if (e.target.closest('.mat-act-dev')) { matAdd('files'); return; }
    if (e.target.closest('.mat-act-cam')) { matAdd('cam'); return; }
  });
  /* hold (phone) or right-click (computer) on an item or a folder */
  (function() {
    var t = null, sx = 0, sy = 0, fired = false;
    function target(e) { return e.target.closest && e.target.closest('#nbBlocks') && matIsOpen() ? (e.target.closest('.mat-tile') || e.target.closest('.mat-folder[data-fid]')) : null; }
    function act(el, held) { fired = !!held; if (el.classList.contains('mat-tile')) matItemActions(el, el.dataset.b, el.dataset.i); else { var pg = nbPage(el.dataset.fid); if (pg) matFolderActions(el, pg); } }
    document.addEventListener('contextmenu', function(e) { var el = target(e); if (!el) return; e.preventDefault(); act(el); });
    document.addEventListener('pointerdown', function(e) { var el = target(e); if (!el || e.pointerType === 'mouse') return; fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(t); t = setTimeout(function() { act(el, true); }, 480); });
    document.addEventListener('pointermove', function(e) { if (t && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) { clearTimeout(t); t = null; } });
    ['pointerup', 'pointercancel'].forEach(function(ev) { document.addEventListener(ev, function() { clearTimeout(t); t = null; }); });
    document.addEventListener('click', function(e) { if (fired && target(e)) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
  })();
  document.addEventListener('click', function(e) { if (e.target.closest && e.target.closest('#nbMatBtn')) matOpen(''); });
  /* a files block inside an ordinary notebook page */
  function nbFilesView(bl) {
    var box = document.createElement('div'); box.className = 'nb-files';
    (bl.files || []).forEach(function(f) {
      var t = document.createElement('button'); t.type = 'button'; t.className = 'nb-file'; t.dataset.pdf = f.id;
      t.innerHTML = '<span class="mat-pdf-ic">' + MAT_IC.pdf + '</span>';
      var nm = document.createElement('span'); nm.className = 'nb-file-n no-i18n'; nm.textContent = f.name || 'PDF';
      var sz = document.createElement('small'); sz.textContent = f.bytes ? matSizeText(f.bytes) : 'PDF';
      var tx = document.createElement('span'); tx.className = 'nb-file-t'; tx.appendChild(nm); tx.appendChild(sz); t.appendChild(tx);
      box.appendChild(t);
    });
    return box;
  }
  document.addEventListener('click', function(e) { var f = e.target.closest && e.target.closest('#nbBlocks .nb-file[data-pdf]'); if (f) pdfOpen(f.dataset.pdf); });

  /* ----- live sharing: pages and blocks travel one by one ----- */
  function nbRemote(id, kind, d) {
    if (d === null) {
      if (NB.focusId === id && document.activeElement && nbBlocksEl.contains(document.activeElement)) { NB.pending[id] = { k: kind, d: d }; return; }
      var hadP = !!nbPage(id);
      NB.blocks = NB.blocks.filter(function(b) { return b.id !== id; });
      NB.pages = NB.pages.filter(function(p) { return p.id !== id; });
      if (hadP && NB.pageId === id) NB.pageId = (nbSortedPages()[0] || {}).id || null;
    } else if (kind === 'page') {
      d.id = id; var p = nbPage(id);
      if (p && document.activeElement === nbTitleEl && NB.pageId === id) { var keepT = p.title; Object.assign(p, d); p.title = keepT; }
      else if (p) { Object.keys(p).forEach(function(k) { if (k !== 'id') delete p[k]; }); Object.assign(p, d); }
      else NB.pages.push(d);
    } else if (kind === 'block') {
      d.id = id;
      if (NB.focusId === id && document.activeElement && nbBlocksEl.contains(document.activeElement)) { NB.pending[id] = { k: kind, d: d }; NB.typedSince[id] = 0; return; }
      var i = NB.blocks.findIndex(function(b) { return b.id === id; });
      if (i >= 0) NB.blocks[i] = d; else NB.blocks.push(d);
    }
    nbRenderSoon();
  }
  var nbRenderT = null;
  function nbRenderSoon() { clearTimeout(nbRenderT); nbRenderT = setTimeout(function() { if (!NB.pageId || !nbPage(NB.pageId)) NB.pageId = (nbSortedPages()[0] || {}).id || null; nbRenderSide(); nbRenderPage(); if (fv.open) fvRender(); if (vw.open) vwRefresh(); }, 40); }
  function nbOnLocalTyping(id) { if (NB.pending[id]) NB.pending[id].stale = true; }
  function nbFocusFromPeer(by, c, blockId) {
    NB.peersAt[c] = { by: by, b: blockId };
    nbRenderPeers();
  }
  function nbRenderPeers() {
    if (!NB.ready) return;
    nbBlocksEl.querySelectorAll('.nb-peer-tag').forEach(function(t) { t.remove(); });
    nbBlocksEl.querySelectorAll('.nb-b.peer').forEach(function(t) { t.classList.remove('peer'); t.style.removeProperty('--peer'); });
    var box = document.getElementById('nbPeers'); box.innerHTML = '';
    if (live.status !== 'on' || live.boardId !== nbBoardIdNow()) return;
    Object.keys(live.peers || {}).forEach(function(pid) {
      if (live.you && pid === live.you.id) return;
      var p = live.peers[pid]; var av = document.createElement('span'); av.className = 'av nb-peer-av'; av.title = p.name; renderAvatar(av, p); box.appendChild(av);
      av.setAttribute('role', 'button'); av.tabIndex = 0; av.setAttribute('aria-label', 'Profile of ' + p.name);
      av.addEventListener('click', function() { if (typeof xqOpen === 'function') xqOpen(pid, p); });
      av.addEventListener('keydown', function(e) { if (e.key === 'Enter') av.click(); });
    });
    Object.keys(NB.peersAt).forEach(function(c) {
      var at = NB.peersAt[c], p = live.peers && live.peers[at.by]; if (!p || !at.b) return;
      var el = nbBlocksEl.querySelector('.nb-b[data-id="' + at.b + '"]'); if (!el) return;
      el.classList.add('peer'); el.style.setProperty('--peer', p.color || '#16a34a');
      var tag = document.createElement('span'); tag.className = 'nb-peer-tag'; tag.textContent = String(p.name || '').split(' ')[0]; tag.style.background = p.color || '#16a34a';
      el.appendChild(tag);
    });
  }

  /* ----- mouse pointers on a notebook page: the spot is kept relative to the
     block under the mouse, so it lands on the same words on a phone too ----- */
  var nbPtrEls = {}, nbPtrHideT = null;
  function nbRenderPointers() {
    if (!NB.ready) return;
    var seen = {}, now = Date.now(), soonest = Infinity;
    if (live.status === 'on' && live.boardId === nbBoardIdNow()) Object.keys(live.cursors || {}).forEach(function(c) {
      var cu = live.cursors[c], p = live.peers && live.peers[cu.by];
      if (!cu.b || !p || (live.you && cu.by === live.you.id) || now - (cu.at || 0) > 4000) return;
      var blk = nbBlocksEl.querySelector('.nb-b[data-id="' + cu.b + '"]'); if (!blk) return;
      var fx = Math.min(1, Math.max(0, +cu.fx || 0)), fy = Math.min(1, Math.max(0, +cu.fy || 0));
      var el = nbPtrEls[c];
      if (!el) { el = document.createElement('div'); el.className = 'nb-ptr'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M2 1.5 14 7 8.6 8.6 6.6 14Z" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg><span></span>'; nbPtrEls[c] = el; }
      if (el.parentNode !== blk) blk.appendChild(el);
      el.style.left = (fx * 100) + '%'; el.style.top = (fy * 100) + '%';
      el.style.setProperty('--ptr', p.color || '#16a34a');
      var nm = String(p.name || '').split(' ')[0]; if (el.lastChild.textContent !== nm) el.lastChild.textContent = nm;
      seen[c] = 1; soonest = Math.min(soonest, 4000 - (now - cu.at));
    });
    Object.keys(nbPtrEls).forEach(function(c) { if (!seen[c]) { nbPtrEls[c].remove(); delete nbPtrEls[c]; } });
    clearTimeout(nbPtrHideT); if (soonest < Infinity) nbPtrHideT = setTimeout(nbRenderPointers, soonest + 50);
  }
  var nbPtrLast = 0;
  document.addEventListener('pointermove', function(e) {
    if (e.pointerType !== 'mouse' || !e.target.closest || !e.target.closest('#nbPaper') || typeof live === 'undefined' || live.status !== 'on' || live.boardId !== nbBoardIdNow()) return;
    var now = Date.now(); if (now - nbPtrLast < 60) return;
    var blk = e.target.closest && e.target.closest('.nb-b'); if (!blk || !blk.dataset.id) return;
    nbPtrLast = now;
    var r = blk.getBoundingClientRect(); if (!r.width || !r.height) return;
    liveSend({ t: 'cur', x: 0, y: 0, b: blk.dataset.id, fx: Math.round((e.clientX - r.left) / r.width * 1000) / 1000, fy: Math.round((e.clientY - r.top) / r.height * 1000) / 1000 });
  });

  /* ----- search and the Today tile read the notebook ----- */
  function nbSearch(query, matches) {
    var q = query.toLowerCase();
    var hit = function(text) { return text && text.toLowerCase().indexOf(q) !== -1; };
    var visit = function(boardId, boardName, pages, blocks, isCurrent) {
      var titleOf = {}; (pages || []).forEach(function(p) { titleOf[p.id] = p.title || 'Untitled page'; });
      (pages || []).forEach(function(p) { if (hit(p.title)) matches.push({ kind: 'Page', snippet: makeSearchSnippet((p.title || '') + ' · ' + boardName, query), action: function() { nbGo(boardId, p.id); } }); });
      (blocks || []).forEach(function(b) {
        var text = b.t === 'todo' ? (b.items || []).map(function(i) { return nbPlain(i.html); }).join(' · ') : b.t === 'table' ? (b.rows || []).map(function(r) { return r.map(nbPlain).join(' '); }).join(' · ') : b.t === 'photos' ? (b.name || '') : b.t === 'toggle' ? nbPlain((b.html || '') + ' ' + (b.body || '')) : nbPlain(b.html || '');
        if (hit(text)) matches.push({ kind: boardName, snippet: makeSearchSnippet(text + ' · ' + (titleOf[b.pg] || ''), query), action: function() { nbGo(boardId, b.pg, b.id); } });
        if (b.t === 'files') (b.files || []).forEach(function(f) { if (hit(f.name)) matches.push({ kind: 'PDF', snippet: makeSearchSnippet(f.name + ' · ' + boardName, query), action: function() { nbGo(boardId, b.pg, b.id); } }); });
        if (b.t === 'photos') (b.photos || []).forEach(function(ph) { if (hit(ph.name)) matches.push({ kind: 'Photo', snippet: makeSearchSnippet(ph.name + ' · ' + (b.name || '') + ' · ' + boardName, query), action: function() { nbGo(boardId, b.pg, b.id, ph.id); } }); });
      });
    };
    var cur = activeBoard();
    if (cur) visit(cur.id, cur.name, NB.pages, NB.blocks, true);
    (boardsManifest ? boardsManifest.boards : []).forEach(function(b) {
      if (cur && b.id === cur.id) return;
      var raw = lsGet(boardStorageKey(b.id)); if (!raw || raw.toLowerCase().indexOf(q) === -1) return;
      try { var st = JSON.parse(raw); visit(b.id, b.name, st.pages, st.blocks, false); } catch (e) {}
    });
  }
  function nbGo(boardId, pageId, blockId, photoId) {
    openSectionWindow('board');
    if (boardsManifest.activeBoardId !== boardId) switchToBoard(boardId);
    if (pageId) nbOpenPage(pageId);
    if (blockId) setTimeout(function() {
      var el = nbBlocksEl.querySelector('.nb-b[data-id="' + blockId + '"]');
      if (el) { el.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); el.classList.add('flash'); setTimeout(function() { el.classList.remove('flash'); }, 1400); }
      if (photoId) openViewer(blockId, photoId);
    }, 60);
  }
  function nbTodayNote() {
    var b = activeBoard(), p = nbPageNow(); if (!p) return null;
    var first = nbPageBlocks(p.id).filter(function(x) { return (x.t === 'text' || x.t === 'bullets') && nbPlain(x.html); })[0];
    return { book: b ? b.name : '', title: p.title || 'Untitled page', text: first ? nbPlain(first.html) : '', color: nbColorFor(b) };
  }

  var nbBaseCollect = collectState;
  collectState = function() { return nbCollect(nbBaseCollect()); };
  var nbBaseRBS = renderBoardSwitcher;
  renderBoardSwitcher = function() { nbBaseRBS(); nbRenderSide(); };

  var restored;
  try {
    withStateRestoreGuard(function() {
      restored = loadWorkspace();
      refreshWeekToggleUI();
      renderTimetable();
    });
  } catch (err) {
    /* never save over data that could not be opened */
    window.__notesinoLoadFailed = true;
    if (window.console) console.error('Orbit: could not open saved data', err);
  }
  initBoards();
  try { nbInitView(); nbRender(); } catch (err) { if (window.console) console.error('Orbit: notebook view failed', err); }
  if (window.__notesinoLoadFailed) setTimeout(function() { showToast('Some saved notes could not be opened. Nothing was changed.'); }, 600);
  if (loadNotifyPrefs().enabled) {
    notifyEnabledToggle.checked = true;
    notifyRelayInput.value = loadNotifyPrefs().relayUrl || '';
    notifySyncCodeInput.value = loadNotifyPrefs().syncCode || '';
    applyNotifySettings(false);
  }
  /* ---------- Settings (cursor, motion, timetable defaults, EduPage, notifications) ---------- */
  var settingsSheet = document.getElementById('settingsSheet');
  /* 1.80: custom cursors are gone; the system cursor is used everywhere */
  function applyCursor() {}

  /* 1.91: the phone's own Reduce Motion setting always counts, next to the app's switch */
  var sysReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (sysReduce && sysReduce.addEventListener) sysReduce.addEventListener('change', function() { applyMotionAndTags(); });
  function applyMotionAndTags() {
    document.body.classList.toggle('reduce-motion', !!settings.reduceMotion || !!(sysReduce && sysReduce.matches));
    document.body.classList.toggle('hide-week-tags', !settings.weekTags);
    document.body.classList.toggle('mesh-calm', !!settings.calmMesh);
  }

  var setReduceMotion = document.getElementById('setReduceMotion');
  var setWeekTags = document.getElementById('setWeekTags');
  var setViewWeekBtn = document.getElementById('setViewWeek');
  var setViewDayBtn = document.getElementById('setViewDay');
  setReduceMotion.addEventListener('change', function() { settings.reduceMotion = setReduceMotion.checked; saveSettings(); applyMotionAndTags(); });
  setWeekTags.addEventListener('change', function() { settings.weekTags = setWeekTags.checked; saveSettings(); applyMotionAndTags(); });
  var setMergeLessons = document.getElementById('setMergeLessons');
  setMergeLessons.addEventListener('change', function() { settings.mergeLessons = setMergeLessons.checked; saveSettings(); renderTimetable(); });
  var setCalmMesh = document.getElementById('setCalmMesh');
  setCalmMesh.addEventListener('change', function() { settings.calmMesh = setCalmMesh.checked; saveSettings(); applyMotionAndTags(); });
  var setMsgReminders = document.getElementById('setMsgReminders');
  setMsgReminders.addEventListener('change', function() { settings.msgReminders = setMsgReminders.checked; saveSettings(); if (settings.msgReminders) eduReadMessages(false); });
  document.getElementById('setMsgBtn').addEventListener('click', function() { setMsgStatus('Checking…'); eduReadMessages(true); });
  document.getElementById('setStartToday').addEventListener('click', function() { settings.startTab = 'today'; saveSettings(); refreshSettingsUi(); });
  document.getElementById('setStartLast').addEventListener('click', function() { settings.startTab = 'last'; saveSettings(); refreshSettingsUi(); });
  setViewWeekBtn.addEventListener('click', function() { ttSetView('week'); });
  setViewDayBtn.addEventListener('click', function() { ttSetView('day'); });

  function refreshSettingsUi() {
    setReduceMotion.checked = !!settings.reduceMotion;
    setWeekTags.checked = !!settings.weekTags;
    setCalmMesh.checked = !!settings.calmMesh;
    setMergeLessons.checked = settings.mergeLessons !== false;
    if (window.NotesinoAlertsRender) window.NotesinoAlertsRender();
    setMsgReminders.checked = !!settings.msgReminders;
    refreshMsgStatus();
    document.getElementById('setStartToday').classList.toggle('active', settings.startTab !== 'last');
    document.getElementById('setStartLast').classList.toggle('active', settings.startTab === 'last');
    setViewWeekBtn.classList.toggle('active', settings.defaultView !== 'day');
    setViewDayBtn.classList.toggle('active', settings.defaultView === 'day');
    var conn = loadEduConn();
    paintEduStatus();
  }

  /* ===================== Appearance =====================
     Theme (light, dark, follow the system), how lesson cards look (style,
     corners, spacing, what they show), the timetable layout, and each
     subject's colour and names. Saved in settings, so it follows your account. */
  function apDefaults() { return { theme: 'light', card: 'gradient', radius: 'round', density: 'cozy', ttLayout: 'grid', showRoom: true, showTeacher: false, periodNum: true, subj: {}, tabStyle: 'classic', tabLabels: true }; }
  var AP_PRESETS = [
    { n: 'Minimal', bg: '#f6f6f7', ac: '#475569', set: { theme: 'light', accent: 'graphite', card: 'flat', radius: 'soft', density: 'cozy', tabStyle: 'classic', font: 'default' } },
    { n: 'Pastel', bg: '#fdf2f8', ac: '#be123c', set: { theme: 'light', accent: 'rose', card: 'gradient', radius: 'round', density: 'cozy', tabStyle: 'float', font: 'rounded' } },
    { n: 'Midnight', bg: '#120d22', ac: '#8b5cf6', set: { theme: 'dark', accent: 'violet', card: 'glass', radius: 'round', density: 'cozy', tabStyle: 'float', font: 'default' } },
    { n: 'Paper', bg: '#fbf6ea', ac: '#b45309', set: { theme: 'light', accent: 'amber', card: 'outline', radius: 'soft', density: 'cozy', tabStyle: 'classic', font: 'serif' } },
    { n: 'Forest', bg: '#0f1f17', ac: '#047857', set: { theme: 'dark', accent: 'mint', card: 'gradient', radius: 'soft', density: 'compact', tabStyle: 'classic', font: 'readable' } },
    { n: 'Neon', bg: '#0b0b14', ac: '#06b6d4', set: { theme: 'dark', accent: 'custom', accentHex: '#06b6d4', card: 'glow', radius: 'square', density: 'compact', tabStyle: 'float', font: 'mono' } }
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
  var AP_SWATCHES = ['#e6dcff', '#d6ecff', '#ffe0ea', '#d9f3df', '#fff0c9', '#ffe1d2', '#e1e6ff', '#f3dcff', '#d3f4ee', '#efe9c9',
    '#c4b5fd', '#93c5fd', '#f9a8d4', '#86efac', '#fde68a', '#fdba74', '#a5b4fc', '#5eead4', '#fca5a5', '#cbd5e1'];
  function ap() {
    if (!settings.appearance || typeof settings.appearance !== 'object') settings.appearance = {};
    var a = settings.appearance;
    var D = apDefaults(); Object.keys(D).forEach(function(k) { if (a[k] === undefined) a[k] = D[k]; });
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
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#120d22' : '#ffffff');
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
    if (h[1] < 0.08) { h[0] = 0.72; h[1] = 0.3; } // plain greys and white take the app's violet tint
    if (a < 0.6) { // tints and veils
      if (h[2] < 0.42) return dkOut([226, 220, 255], Math.min(0.5, a * 1.15));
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
    return dkOut([226, 220, 255], Math.min(0.3, Math.max(0.1, a * 1.1)));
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
    return 'd6-' + n;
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
      var custom = document.createElement('input'); custom.type = 'color'; custom.className = 'ap-sw-custom'; custom.value = /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#c4b5fd'; custom.setAttribute('aria-label', 'Any colour');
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

  /* ===================== Christmas event, profiles and friends =====================
     One WebGL program draws every animated banner, shader name style and the
     flame ring (warped noise, contour bands, a slight red/cyan split and grain,
     after the filtr tool). Profiles live in settings.profile (synced like the
     rest of the settings); the picture and banner image are uploaded to the
     relay so friends see them. The advent calendar is settings.advent. */
  function xmReduced() { return !!settings.reduceMotion || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /* ----- shader engine ----- */
  var XFX = {
    snowfall: { n: 'Snowfall Night', m: 1, c: ['#081226', '#10204a', '#1d3a70', '#3a5f9a'], p: [0, .25, 0, .05], sn: 1, fest: 1 },
    aurora: { n: 'Northern Lights', m: 0, c: ['#04101c', '#0c3d4a', '#2fd38a', '#c7a6ff'], p: [0, .45, 1.2, .05], sn: .25, fest: 1 },
    candy: { n: 'Candy Cane', m: 2, c: ['#fff5f5', '#ffe3e3', '#e5383b', '#a4161a'], p: [0, .18, 1, .04], sn: 0, fest: 1 },
    ember: { n: 'Fireplace', m: 3, c: ['#0b0303', '#7a1208', '#f26419', '#ffd166'], p: [0, .2, 1.5, .06], sn: 0, fest: 1 },
    tinsel: { n: 'Gold Tinsel', m: 4, c: ['#2a1803', '#a8741a', '#f2c14e', '#fff3c4'], p: [3.2, .35, 2.5, .05], sn: .3, fest: 1 },
    frost: { n: 'Frosted Glass', m: 5, c: ['#0b2440', '#3f7fb3', '#bfe4ff', '#ffffff'], p: [0, .3, 1, .05], sn: .6, fest: 1 },
    plasma: { n: 'Violet Plasma', m: 6, c: ['#13072e', '#5b21b6', '#a78bfa', '#f5d0fe'], p: [1.6, .4, 2, .05], sn: 0 },
    chroma: { n: 'Chroma Waves', m: 7, c: ['#000000', '#5235ff', '#ff3b6b', '#ffffff'], p: [0, .3, 3.5, .06], sn: 0 },
    metal: { n: 'Soft Metal', m: 8, c: ['#1b1b24', '#6b6b80', '#d9d6ea', '#ffffff'], p: [4.5, .35, 1.5, .05], sn: 0 },
    flame: { n: 'Flames', m: 3, c: ['#1a0402', '#b3200d', '#ff7a1a', '#ffe08a'], p: [0, 0, 0, 0], sn: 0, ring: 1 },
    /* five more after the filtr presets (Mosaic Reflection, Bubble Wrap, Molten Scars Relief, Soft Errors, Metaphysics Pool) */
    mosaic: { n: 'Mosaic Reflection', m: 9, c: ['#14001f', '#ff0070', '#ffb3d1', '#ffffff'], p: [0, .25, 2, .05], sn: 0 },
    bubble: { n: 'Bubble Wrap', m: 10, c: ['#4200ff', '#ff0027', '#ff814a', '#ffc1c1'], p: [0, .3, 1.5, .04], sn: 0 },
    molten: { n: 'Molten Relief', m: 11, c: ['#0b0000', '#7a0000', '#ff2c2c', '#faffbc'], p: [0, .25, 1, .05], sn: 0 },
    errors: { n: 'Soft Errors', m: 12, c: ['#05060f', '#00f7ff', '#ff3b6b', '#ffffff'], p: [0, .2, 3, .07], sn: 0 },
    pool: { n: 'Metaphysics Pool', m: 13, c: ['#000000', '#003fff', '#f300ff', '#ffffff'], p: [0, .25, 2.5, .05], sn: 0 },
    /* brighter palettes for shader name styles, so letters stay readable on the dark card */
    t_plasma: { m: 6, c: ['#8b5cf6', '#a78bfa', '#e9d5ff', '#ffffff'], p: [1.6, .4, 1.2, 0], sn: 0 },
    t_chroma: { m: 7, c: ['#5c8bff', '#7a5cff', '#ff4f7b', '#ffffff'], p: [0, .3, 2, 0], sn: 0 },
    t_metal: { m: 8, c: ['#8e8ea6', '#b9b8cc', '#e6e4f2', '#ffffff'], p: [4.5, .35, 1, 0], sn: 0 },
    t_mosaic: { m: 9, c: ['#ff2f86', '#ff5fa2', '#ffb3d1', '#ffffff'], p: [0, .25, 1, 0], sn: 0 },
    t_bubble: { m: 10, c: ['#ff3d6e', '#ff814a', '#ffc1c1', '#ffffff'], p: [0, .3, 1, 0], sn: 0 },
    t_molten: { m: 11, c: ['#ff3b2f', '#ff6a3d', '#ffb36b', '#fff6c8'], p: [0, .25, .8, 0], sn: 0 },
    t_errors: { m: 12, c: ['#00e5ff', '#7af9ff', '#ff4f7b', '#ffffff'], p: [0, .2, 2, 0], sn: 0 },
    t_pool: { m: 13, c: ['#5b8cff', '#9b6bff', '#f05bff', '#ffffff'], p: [0, .25, 1.5, 0], sn: 0 },
    t_frost: { m: 5, c: ['#7fb8e6', '#a8d4f5', '#d9f0ff', '#ffffff'], p: [0, .3, .6, 0], sn: 0 },
    t_tinsel: { m: 4, c: ['#c9921f', '#e9b543', '#fde68a', '#fff8dc'], p: [3.2, .35, 1.5, 0], sn: 0 },
    t_candy: { m: 2, c: ['#ffffff', '#ffe3e3', '#ff4d4f', '#d61f22'], p: [0, .18, .8, 0], sn: 0 },
    /* picture-effect rings */
    r_halo: { n: 'Plasma Halo', m: 0, c: ['#13072e', '#7c3aed', '#c4b5fd', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 2 },
    r_chroma: { n: 'Chroma Ring', m: 0, c: ['#000000', '#5235ff', '#ff3b6b', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 3 },
    r_toxic: { n: 'Toxic Aura', m: 0, c: ['#0b1a05', '#3a7d0a', '#a3ff12', '#f4ffb0'], p: [0, 0, 0, 0], sn: 0, ring: 4 },
    r_chrome: { n: 'Liquid Chrome', m: 0, c: ['#1b1b24', '#6b6b80', '#d9d6ea', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 5 },
    r_glitch: { n: 'Glitch Halo', m: 0, c: ['#0a0a12', '#ff0070', '#00e1ff', '#ffffff'], p: [0, 0, 0, 0], sn: 0, ring: 6 },
    /* app backgrounds: soft, one palette per theme so text stays readable */
    bg_aurora: { n: 'Aurora Drift', m: 0, c: ['#faf8ff', '#efe9ff', '#d6f3e6', '#e4d6ff'], cd: ['#110c20', '#151c33', '#173f39', '#2f2563'], p: [0, .4, 0, .02], sn: 0 },
    bg_mist: { n: 'Plasma Mist', m: 6, c: ['#faf8ff', '#f3edff', '#e9ddff', '#fbe7f6'], cd: ['#120d22', '#1a1333', '#271c4c', '#32193f'], p: [0, .35, 0, .02], sn: 0 },
    bg_silk: { n: 'Chroma Silk', m: 7, c: ['#faf8ff', '#f1ecff', '#ffe9f1', '#e6eeff'], cd: ['#120d22', '#1a1532', '#2a1736', '#16203f'], p: [0, .3, 1, .02], sn: 0 },
    bg_metal: { n: 'Liquid Metal', m: 8, c: ['#f6f5fb', '#eceaf4', '#dfdcec', '#ffffff'], cd: ['#110f18', '#1a1824', '#272533', '#353245'], p: [3, .3, 0, .02], sn: 0 },
    bg_pool: { n: 'Ink Ripples', m: 13, c: ['#faf8ff', '#f2edff', '#e7defd', '#fbf5ff'], cd: ['#120d22', '#18122d', '#221a40', '#2c2150'], p: [0, .25, 0, .02], sn: 0 }
  };
  var XFX_BANNERS = ['plasma', 'chroma', 'metal', 'mosaic', 'bubble', 'molten', 'errors', 'pool', 'snowfall', 'aurora', 'candy', 'ember', 'tinsel', 'frost'];
  var XBG = ['bg_aurora', 'bg_mist', 'bg_silk', 'bg_metal', 'bg_pool'];
  var XCARDFX = { holo: 'Holo', chroma: 'Chroma Edge', grain: 'Film Grain', liquid: 'Liquid Glow', scan: 'Scanlines' };
  var XFS = [
    'precision highp float;uniform vec2 R;uniform float T;uniform float M;uniform float RG;uniform vec3 C0,C1,C2,C3;uniform vec4 P;uniform float SN;',
    'vec3 m3(vec3 x){return x-floor(x*(1./289.))*289.;}vec2 m2(vec2 x){return x-floor(x*(1./289.))*289.;}vec3 pm(vec3 x){return m3(((x*34.)+1.)*x);}',
    'float sn(vec2 v){const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);vec2 i=floor(v+dot(v,C.yy));vec2 x0=v-i+dot(i,C.xx);vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;i=m2(i);vec3 p=pm(pm(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.);m=m*m;m=m*m;vec3 x=2.*fract(p*C.www)-1.;vec3 h=abs(x)-.5;vec3 ox=floor(x+.5);vec3 a0=x-ox;m*=1.79284291400159-.85373472095314*(a0*a0+h*h);vec3 g;g.x=a0.x*x0.x+h.x*x0.y;g.yz=a0.yz*x12.xz+h.yz*x12.yw;return 130.*dot(m,g);}',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*sn(p);p=p*2.03+17.1;a*=.5;}return s;}',
    'vec3 gm(float t){t=clamp(t,0.,1.);if(t<.333)return mix(C0,C1,t*3.);if(t<.666)return mix(C1,C2,(t-.333)*3.);return mix(C2,C3,(t-.666)*3.);}',
    'float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float fld(vec2 p){float t=T;vec2 q=p+P.y*vec2(fbm(p*1.2+vec2(0.,t*.06)),fbm(p*1.2+vec2(4.3,-t*.05)));float v;',
    'if(M<.5){v=.5+.6*fbm(vec2(q.x*1.5,q.y*.25-t*.05));v*=smoothstep(.75,-.2,p.y+.12*sin(p.x*2.+t*.3));v=pow(clamp(v,0.,1.),1.3);}',
    'else if(M<1.5){v=.18+.5*(p.y+.5)+.1*fbm(q*1.5+t*.03);v-=.25*smoothstep(-.18,-.45,p.y+.08*sin(p.x*3.));}',
    'else if(M<2.5){float s=fract((q.x+q.y*.7)*2.4-t*.12);v=smoothstep(.0,.03,s)*(1.-smoothstep(.47,.5,s));v=v*.85+.08*fbm(q*3.);}',
    'else if(M<3.5){vec2 f=vec2(p.x*2.4,p.y*1.7-t*.6);float n=fbm(f+.6*fbm(f*1.7+t*.2));v=clamp(.55-p.y*1.05+n*.55,0.,1.);}',
    'else if(M<4.5){v=.5+.5*fbm(q*1.6+t*.04);}',
    'else if(M<5.5){float r=1.-abs(fbm(q*2.4+t*.02));v=pow(r,3.)*.85+.25*(p.y+.5);}',
    'else if(M<6.5){v=.5+.5*sin(q.x*3.+fbm(q+t*.1)*4.+t*.4);}',
    'else if(M<7.5){v=.5+.5*sin((q.y+.18*sin(q.x*4.+t))*9.-t*.8);}',
    'else if(M<8.5){v=.5+.5*fbm(q*1.1+t*.03);}',
    'else if(M<9.5){vec2 g=q*4.;vec2 id=floor(g),f=fract(g)-.5;float r=length(f);vec2 pp=(id+.5+f*(1.-.6*r*r)*1.6)/4.;v=.5+.5*sin(pp.x*5.+sin(pp.y*4.+t*.6)*2.+t*.5);v=mix(v,v*.5,smoothstep(.4,.5,max(abs(f.x),abs(f.y))));}',
    'else if(M<10.5){vec2 g=p*5.;g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-.5;float r=length(f);float b=smoothstep(.43,.37,r);float h=fbm(q*1.5+t*.08)*.5+.5;float sp=pow(max(0.,1.-length(f-vec2(-.12,.14))*4.5),2.);v=mix(h*.55,h*.7+.3*(1.-r*2.)+sp*.7,b);}',
    'else if(M<11.5){float e=.012;vec2 z=q*2.2+t*.05;float h0=fbm(z),hx=fbm(z+vec2(e*2.2,0.)),hy=fbm(z+vec2(0.,e*2.2));vec3 n=normalize(vec3((h0-hx)/e*.05,(h0-hy)/e*.05,1.));float l=dot(n,normalize(vec3(-.5,.6,.62)));v=clamp(mix(l*(.55+.45*h0),.5+.5*h0,.3),0.,1.);}',
    'else if(M<12.5){float row=floor((p.y+.5)*14.);float jit=step(.72,hs(vec2(row,floor(t*3.))))*(hs(vec2(row,7.))-.5)*.35;vec2 z=q+vec2(jit,0.);v=.5+.5*sin(z.x*4.+fbm(z*1.3+t*.1)*3.);v=floor(v*6.)/6.;}',
    'else{float r=length(q*vec2(1.,1.3));v=.5+.5*sin(r*18.-t*1.6+fbm(q*2.+t*.1)*2.5);v=v*(smoothstep(1.2,.2,r)*.5+.5);}',
    'if(P.x>0.){float b=.5-.5*cos(6.2831*(P.x*v+t*.05));v=mix(v,b,.85);}return v;}',
    'float snw(vec2 uv){float s=0.;for(int l=0;l<3;l++){float fl=float(l);vec2 g=uv*vec2(R.x/R.y,1.)*(5.+fl*4.);g.y+=T*(.5+fl*.3);g.x+=sin(T*.5+fl*2.)*.3;vec2 id=floor(g),f=fract(g)-.5;if(hs(id+fl*7.)>.5){vec2 o=vec2(hs(id+1.3)-.5,hs(id+2.9)-.5)*.6;s+=smoothstep(.1-fl*.025,0.,length(f-o))*(1.-fl*.25);}}return s;}',
    'void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=(gl_FragCoord.xy-.5*R)/R.y;',
    'if(RG>.5){float r=length(p);float a=atan(p.y,p.x);float band=smoothstep(.5,.31,r)*smoothstep(.27,.34,r);float v;',
    'if(RG<1.5){float n=fbm(vec2(a*2.6+T*.25,r*8.-T*2.4));v=clamp(band*(.5+.65*n)*(.6+.4*sin(a))+band*.15,0.,1.);}',
    'else if(RG<2.5){v=band*(.5+.5*sin(a*3.+T*1.2+fbm(vec2(a,r*6.)+T*.2)*4.));}',
    'else if(RG<3.5){v=band*(.5+.5*sin(a*6.-T*2.));}',
    'else if(RG<4.5){float n=fbm(vec2(a*2.+T*.1,r*5.-T*.8));v=band*smoothstep(-.2,.6,n);}',
    'else if(RG<5.5){float n=fbm(vec2(a*.8,r*2.)+T*.05);v=band*(.55+.45*cos(a*2.+4.*n+T*.6));}',
    'else{float sg=floor((a+3.1416)/6.2831*16.);v=band*step(.35,hs(vec2(sg,floor(T*6.))))*(.55+.45*hs(vec2(sg,1.)));}',
    'vec3 c=gm(v);float al=smoothstep(.05,.4,v);',
    'if(RG>2.5&&RG<3.5){float vr=band*(.5+.5*sin(a*6.-T*2.+.6)),vb=band*(.5+.5*sin(a*6.-T*2.-.6));c=vec3(gm(vr).r,c.g,gm(vb).b);al=smoothstep(.05,.4,max(v,max(vr,vb)));}',
    'gl_FragColor=vec4(c*al,al);return;}',
    'float sh=P.z/R.y;vec3 col;if(sh>0.){col=vec3(gm(fld(p+vec2(sh,0.))).r,gm(fld(p)).g,gm(fld(p-vec2(sh,0.))).b);}else col=gm(fld(p));',
    'col+=SN*snw(uv);col+=(hs(gl_FragCoord.xy+fract(T*7.)*91.)-.5)*P.w;gl_FragColor=vec4(col,1.);}'
  ].join('\n');
  var XG = null;
  function xgInit() {
    if (XG !== null) return XG;
    XG = false;
    try {
      var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      var gl = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true });
      if (!gl) return XG;
      var mk = function(t, src) { var o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; };
      var pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
      gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, XFS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return XG;
      gl.useProgram(pr);
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var al = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      var u = {}; ['R', 'T', 'M', 'RG', 'C0', 'C1', 'C2', 'C3', 'P', 'SN'].forEach(function(k) { u[k] = gl.getUniformLocation(pr, k); });
      XG = { cv: cv, gl: gl, u: u };
    } catch (e) { XG = false; }
    return XG;
  }
  var xgTargets = [], xgRunning = false, xgLast = 0;
  var xgIO = window.IntersectionObserver ? new IntersectionObserver(function(es) { es.forEach(function(e) { xgTargets.forEach(function(t) { if (t.cv === e.target) t.vis = e.isIntersecting; }); }); }) : null;
  function xgHex(h) { return [1, 3, 5].map(function(i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); }
  /* paint(canvas, fx) keeps that canvas animated while it is on screen; with
     opts.text the shader only shows through the letters. */
  function xfxPaint(cv, fx, opts) {
    var t = null; xgTargets.forEach(function(x) { if (x.cv === cv) t = x; });
    if (!t) { t = { cv: cv, ctx: cv.getContext('2d'), vis: true }; xgTargets.push(t); if (xgIO) xgIO.observe(cv); }
    t.fx = fx; t.text = opts && opts.text; t.font = opts && opts.font; t.scale = opts && opts.scale; t.seed = (fx.length * 7.3) % 40; t.done = false;
    if (!xgInit()) {
      var f = XFX[fx];
      if (!t.text && cv.parentNode) cv.parentNode.style.background = f.ring ? 'radial-gradient(closest-side, transparent 64%, ' + f.c[2] + ' 70%, transparent 100%)' : 'linear-gradient(135deg,' + f.c.slice(1).join(',') + ')';
      if (t.text) xgDrawText(t, null);
      return;
    }
    if (!xgRunning) { xgRunning = true; requestAnimationFrame(xgFrame); }
  }
  function xgDrawText(t, src) {
    var cv = t.cv, ctx = t.ctx, f = XFX[t.fx];
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (src) ctx.drawImage(src.cv, 0, src.cv.height - cv.height, cv.width, cv.height, 0, 0, cv.width, cv.height);
    else { var g = ctx.createLinearGradient(0, 0, cv.width, 0); f.c.slice(1).forEach(function(c, i) { g.addColorStop(i / 2, c); }); ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.font = t.font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#000';
    ctx.fillText(t.text, 2 * (cv.width / cv.clientWidth || 1), cv.height * 0.78);
    ctx.globalCompositeOperation = 'source-over';
  }
  function xgFrame(now) {
    xgTargets = xgTargets.filter(function(t) { if (!t.cv.isConnected) { if (xgIO) xgIO.unobserve(t.cv); return false; } return true; });
    if (!xgTargets.length) { xgRunning = false; return; }
    requestAnimationFrame(xgFrame);
    if (document.hidden || now - xgLast < (typeof XQ !== 'undefined' && XQ && XQ.calm ? 66 : 33)) return;
    xgLast = now;
    var G = XG; if (!G) return;
    var gl = G.gl, u = G.u, rm = xmReduced(), dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    xgTargets.forEach(function(t) {
      if (!t.vis || (rm && t.done)) return;
      var r = t.cv.getBoundingClientRect(); if (!r.width || !r.height) return;
      var sc = t.scale || dpr, w = Math.max(2, Math.round(r.width * sc)), h = Math.max(2, Math.round(r.height * sc));
      if (t.cv.width !== w || t.cv.height !== h) { t.cv.width = w; t.cv.height = h; }
      if (G.cv.width < w || G.cv.height < h) { G.cv.width = Math.max(G.cv.width, w); G.cv.height = Math.max(G.cv.height, h); }
      var f = XFX[t.fx]; if (!f) return;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, (rm ? 4 : now / 1000) + t.seed); gl.uniform1f(u.M, f.m); gl.uniform1f(u.RG, f.ring || 0);
      (f.cd && apIsDark() ? f.cd : f.c).forEach(function(c, i) { gl.uniform3fv(u['C' + i], xgHex(c)); }); gl.uniform4fv(u.P, f.p); gl.uniform1f(u.SN, f.sn);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (t.text) xgDrawText(t, G);
      else { t.ctx.clearRect(0, 0, w, h); t.ctx.drawImage(G.cv, 0, G.cv.height - h, w, h, 0, 0, w, h); }
      t.done = true;
    });
  }

  /* ----- falling snow and starlight (profile effects, snowy background) ----- */
  function xmParticles(cv, st, density) {
    var ctx = cv.getContext('2d'), W = 0, H = 0, ps = [];
    function reset() { var r = cv.getBoundingClientRect(); W = cv.width = Math.round(r.width); H = cv.height = Math.round(r.height); var n = Math.min(260, Math.round(W * H / density)); ps = []; for (var i = 0; i < n; i++) ps.push({ x: Math.random() * W, y: Math.random() * H, r: .8 + Math.random() * 2.2, s: .25 + Math.random() * .7, w: Math.random() * 6.28, p: Math.random() * 6.28 }); }
    if (window.ResizeObserver) new ResizeObserver(reset).observe(cv);
    reset();
    (function tick(t) {
      if (!cv.isConnected) return;
      requestAnimationFrame(tick);
      if (document.hidden) return;
      if (typeof XQ !== 'undefined' && XQ && XQ.calm && (st.f = (st.f || 0) + 1) % 2) return;
      ctx.clearRect(0, 0, W, H);
      if (!st.kind || !W) return;
      var rm = xmReduced();
      for (var i = 0; i < ps.length; i++) {
        var q = ps[i];
        if (st.kind === 'stars') {
          var a = rm ? .8 : .5 + .5 * Math.sin(t / 400 + q.p), s = q.r * 1.5 * a + .5;
          ctx.fillStyle = 'rgba(255,236,170,' + (a * .9).toFixed(2) + ')'; ctx.beginPath();
          ctx.moveTo(q.x, q.y - s * 2); ctx.lineTo(q.x + s * .5, q.y - s * .5); ctx.lineTo(q.x + s * 2, q.y); ctx.lineTo(q.x + s * .5, q.y + s * .5);
          ctx.lineTo(q.x, q.y + s * 2); ctx.lineTo(q.x - s * .5, q.y + s * .5); ctx.lineTo(q.x - s * 2, q.y); ctx.lineTo(q.x - s * .5, q.y - s * .5); ctx.fill();
          continue;
        }
        var k = st.kind;
        if (k === 'bubbles' || k === 'embers') {
          if (!rm) { q.y -= q.s * (k === 'embers' ? 1.3 : .8); q.x += Math.sin(t / 700 + q.w) * (k === 'embers' ? .6 : .35); if (q.y < -6) { q.y = H + 6; q.x = Math.random() * W; } }
          if (k === 'bubbles') { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 2.2, 0, 6.283); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(q.x - q.r * .9, q.y - q.r * .9, 1.6, 1.6); }
          else { var life = Math.max(0, Math.min(1, q.y / H)); ctx.fillStyle = 'rgba(255,' + Math.round(120 + 100 * life) + ',40,' + (.25 + .7 * life).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .8, 0, 6.283); ctx.fill(); }
          continue;
        }
        if (k === 'leaves' || k === 'petals') {
          if (!rm) { q.y += q.s * .9; q.x += Math.sin(t / 900 + q.w) * .8; if (q.y > H + 10) { q.y = -10; q.x = Math.random() * W; } }
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(rm ? q.w : t / 700 + q.w);
          ctx.fillStyle = k === 'leaves' ? ['rgba(234,88,12,.8)', 'rgba(217,119,6,.8)', 'rgba(185,28,28,.72)', 'rgba(161,98,7,.8)'][Math.floor(q.p) % 4] : ['rgba(249,168,212,.85)', 'rgba(251,207,232,.9)', 'rgba(244,114,182,.75)'][Math.floor(q.p) % 3];
          ctx.beginPath(); ctx.ellipse(0, 0, q.r * 2.4, q.r * 1.15, 0, 0, 6.283); ctx.fill(); ctx.restore();
          continue;
        }
        if (k === 'motes') {
          if (!rm) { q.y -= q.s * .25; q.x += Math.sin(t / 1600 + q.w) * .3; if (q.y < -6) { q.y = H + 6; q.x = Math.random() * W; } }
          ctx.fillStyle = 'rgba(250,204,21,' + (.3 + .3 * Math.sin(t / 900 + q.p)).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .9, 0, 6.283); ctx.fill();
          continue;
        }
        if (k === 'fireflies') {
          if (!rm) { q.x += Math.sin(t / 1500 + q.w) * .5; q.y += Math.cos(t / 1300 + q.p) * .4; q.x = (q.x + W) % W; q.y = (q.y + H) % H; }
          var g = rm ? .7 : .45 + .55 * Math.max(0, Math.sin(t / 500 + q.p * 3));
          ctx.fillStyle = 'rgba(214,255,120,' + (g * .22).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * 3.2, 0, 6.283); ctx.fill();
          ctx.fillStyle = 'rgba(240,255,170,' + g.toFixed(2) + ')'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .9, 0, 6.283); ctx.fill();
          continue;
        }
        if (k === 'confetti') {
          if (!rm) { q.y += q.s * 1.4; q.x += Math.sin(t / 600 + q.w) * .6; if (q.y > H + 6) { q.y = -6; q.x = Math.random() * W; } }
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(rm ? q.w : t / 300 + q.w); ctx.fillStyle = ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#b69cff'][Math.floor(q.p) % 5]; ctx.fillRect(-q.r * 1.4, -q.r * .6, q.r * 2.8, q.r * 1.2); ctx.restore();
          continue;
        }
        if (k === 'glitter') {
          var tw = rm ? .8 : Math.max(0, Math.sin(t / 260 + q.p * 2));
          ctx.fillStyle = ['rgba(255,214,102,', 'rgba(255,170,220,', 'rgba(170,220,255,', 'rgba(255,255,255,'][Math.floor(q.p) % 4] + tw.toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r * .75 * (.4 + tw), 0, 6.283); ctx.fill();
          continue;
        }
        if (!rm) { q.y += q.s; q.x += Math.sin(t / 1200 + q.w) * .3; if (q.y > H + 4) { q.y = -4; q.x = Math.random() * W; } }
        ctx.fillStyle = st.color || 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (st.scale || 1), 0, 6.283); ctx.fill();
      }
    })(0);
    return st;
  }

  /* ----- picture effects and name styles ----- */
  var XFL = 'M0 -6V6M-5.2 -3 5.2 3M-5.2 3 5.2 -3';
  function xmRing(n, rad, fn) { var out = ''; for (var i = 0; i < n; i++) { var a = i / n * 6.283; out += fn(44 + rad * Math.cos(a), 44 + rad * Math.sin(a), i, a); } return out; }
  var XDECO = {
    none: { n: 'None' },
    glow: { n: 'Glow', cls: 'xd-glow' },
    spin: { n: 'Spin Ring', cls: 'xd-spin' },
    flames: { n: 'Flames', shader: 'flame' },
    halo: { n: 'Plasma Halo', shader: 'r_halo' },
    chromaring: { n: 'Chroma Ring', shader: 'r_chroma' },
    toxic: { n: 'Toxic Aura', shader: 'r_toxic' },
    chrome: { n: 'Liquid Chrome', shader: 'r_chrome' },
    glitch: { n: 'Glitch Halo', shader: 'r_glitch' },
    hat: { n: 'Santa Hat', fest: 1, svg: '<g transform="translate(46 -6) rotate(24)"><path d="M-26 14 C-20 -18 10 -30 30 -8 C22 -6 18 2 16 14Z" fill="#d62839"/><path d="M-26 14 C-20 -18 10 -30 30 -8" fill="none" stroke="#a4161a" stroke-width="3" opacity=".5"/><rect x="-31" y="10" width="52" height="13" rx="6.5" fill="#fff"/><circle cx="31" cy="-9" r="7" fill="#fff"/></g>' },
    snow: { n: 'Snow Orbit', fest: 1, svg: '<g class="xd-ring">' + xmRing(8, 52, function(x, y, i) { return '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + (i % 2 ? .7 : 1) + ')"><path d="' + XFL + '" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>'; }) + '</g>' },
    wreath: { n: 'Holly Wreath', fest: 1, svg: xmRing(18, 48, function(x, y, i, a) { return '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="9" ry="4.5" fill="' + (i % 2 ? '#2f7a57' : '#3fa36f') + '" transform="rotate(' + (a * 57.3 + 90).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; }) + [0, 6, 12].map(function(i) { var a = i / 18 * 6.283 + .3; return '<circle cx="' + (44 + 48 * Math.cos(a)).toFixed(1) + '" cy="' + (44 + 48 * Math.sin(a)).toFixed(1) + '" r="4" fill="#e5383b"/>'; }).join('') },
    lights: { n: 'Fairy Lights', fest: 1, svg: '<circle cx="44" cy="44" r="50" fill="none" stroke="#1f3d2c" stroke-width="2"/>' + xmRing(12, 50, function(x, y, i) { var c = ['#ffd166', '#ff6b6b', '#6fdc9a', '#7cc4ff'][i % 4]; return '<circle class="xd-bulb" style="animation-delay:' + (i * .23).toFixed(2) + 's" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.6" fill="' + c + '"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="9" fill="' + c + '" opacity=".18"/>'; }) },
    frost: { n: 'Frost Aura', fest: 1, cls: 'xd-frost', svg: [20, 110, 200, 290].map(function(a) { return '<g transform="translate(' + (44 + 54 * Math.cos(a / 57.3)).toFixed(1) + ' ' + (44 + 54 * Math.sin(a / 57.3)).toFixed(1) + ')"><path d="' + XFL + '" stroke="#e0f2ff" stroke-width="1.6" stroke-linecap="round"/></g>'; }).join('') },
    krampus: { n: 'Krampus', fest: 1, cls: 'xd-krampus', svg: '<defs><linearGradient id="xkH" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2b1d14"/><stop offset="1" stop-color="#a07a52"/></linearGradient></defs>' +
      '<g id="xkL"><path d="M28 14 C16 4 4 2 -4 -14 C-8 0 2 14 20 24 Z" fill="url(#xkH)"/><path d="M8 -2 L14 6 M2 -8 L8 2 M16 6 L20 12" stroke="#1a110b" stroke-width="1.6" opacity=".55"/></g>' +
      '<use href="#xkL" transform="translate(88 0) scale(-1 1)"/>' +
      '<g fill="none" stroke="#9ca3af" stroke-width="2.6">' + [40, 58, 76, 94, 112, 130].map(function(d, i) { var a = d / 57.3, x = 44 + 50 * Math.cos(a), y = 44 + 50 * Math.sin(a); return '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="6" ry="3.6" transform="rotate(' + (d + 90 + (i % 2 ? 60 : 0)) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; }).join('') + '</g>' +
      '<g transform="translate(44 99)"><path d="M-7 4 C-7 -6 7 -6 7 4 Z" fill="#c9971c"/><circle cy="5" r="2" fill="#7a5a10"/></g>' }
  };
  var XNAMES = { plain: { n: 'Plain' }, plasma: { n: 'Plasma', fx: 'plasma' }, chroma: { n: 'Chroma Waves', fx: 'chroma' }, metal: { n: 'Soft Metal', fx: 'metal' }, mosaic: { n: 'Mosaic', fx: 'mosaic' }, bubble: { n: 'Bubble Wrap', fx: 'bubble' }, molten: { n: 'Molten', fx: 'molten' }, errors: { n: 'Soft Errors', fx: 'errors' }, pool: { n: 'Pool', fx: 'pool' }, frost: { n: 'Frosted', fx: 'frost', fest: 1 }, candy: { n: 'Candy Cane', fx: 'candy', fest: 1 }, gold: { n: 'Gold Tinsel', fx: 'tinsel', fest: 1 }, jingle: { n: 'Jingle', fest: 1 } };
  var XEFFECTS = { none: 'None', bubbles: 'Bubbles', embers: 'Embers', fireflies: 'Fireflies', confetti: 'Confetti', glitter: 'Glitter', snow: 'Snowfall', stars: 'Starlight' };
  function xmDeco(el, k) {
    var d = XDECO[k] || XDECO.none;
    el.className = 'xc-deco' + (d.cls ? ' ' + d.cls : '');
    el.innerHTML = d.svg ? '<svg viewBox="-14 -14 116 116" aria-hidden="true">' + d.svg + '</svg>' : '';
    if (d.shader) { var c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:-4px;width:calc(100% + 8px);height:calc(100% + 8px)'; el.appendChild(c); xfxPaint(c, d.shader); }
  }
  /* a display name in a shader style: the real text stays for screen readers */
  function xmName(el, text, style, px) {
    el.textContent = '';
    var s = XNAMES[style] || XNAMES.plain;
    el.className = el.className.replace(/\bns-\w+/g, '').trim();
    if (style === 'jingle') { el.classList.add('ns-jingle'); Array.prototype.forEach.call(String(text), function(ch, i) { var sp = document.createElement('span'); sp.textContent = ch === ' ' ? ' ' : ch; sp.style.animationDelay = ((i * 0.11) % .7).toFixed(2) + 's'; el.appendChild(sp); }); return; }
    if (!s.fx) { el.textContent = text; return; }
    var sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = text; sr.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; el.appendChild(sr);
    var cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'display:block;max-width:100%;';
    el.appendChild(cv);
    var size = px || 23;
    var place = function() {
      var m = document.createElement('canvas').getContext('2d'); var font = '800 ' + size + 'px Poppins, -apple-system, sans-serif'; m.font = font;
      var w = Math.ceil(m.measureText(text).width) + 6, h = Math.ceil(size * 1.32);
      cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.style.aspectRatio = w + ' / ' + h; cv.style.height = 'auto';
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      xfxPaint(cv, XFX['t_' + s.fx] ? 't_' + s.fx : s.fx, { text: text, font: '800 ' + Math.round(size * dpr) + 'px Poppins, -apple-system, sans-serif' });
    };
    place();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
  }

  /* ----- the 25 rewards ----- */
  var XREW = [];
  ['snowfall', 'aurora', 'candy', 'ember', 'tinsel', 'frost'].forEach(function(k) { XREW.push({ id: 'b-' + k, kind: 'Profile banner', n: XFX[k].n, t: 'banner', v: k }); });
  ['hat', 'snow', 'wreath', 'lights', 'frost', 'krampus'].forEach(function(k) { XREW.push({ id: 'd-' + k, kind: 'Profile picture effect', n: XDECO[k].n, t: 'deco', v: k }); });
  ['frost', 'candy', 'gold', 'jingle'].forEach(function(k) { XREW.push({ id: 'n-' + k, kind: 'Name style', n: XNAMES[k].n, t: 'name', v: k }); });
  XREW.push({ id: 'e-snow', kind: 'Profile effect', n: 'Snowfall', t: 'effect', v: 'snow' }, { id: 'e-stars', kind: 'Profile effect', n: 'Starlight', t: 'effect', v: 'stars' });
  [['a-snow', 'Snowy background', 'snow', 'on'], ['a-fest', 'Festive timetable colours', 'tt', 'fest'], ['a-wint', 'Winter timetable colours', 'tt', 'wint'], ['a-tw', 'Twinkling lesson cards', 'cards', 'tw'], ['a-fr', 'Frosted lesson cards', 'cards', 'fr'], ['a-garl', 'Garland', 'garland', 'on'], ['a-tree', 'Christmas Today', 'tree', 'on']].forEach(function(a) { XREW.push({ id: a[0], kind: 'App look', n: a[1], t: 'look', v: [a[2], a[3]] }); });
  var XDAYS = XREW.length; // 25: December 1 to 25
  function xmRew(id) { for (var i = 0; i < XREW.length; i++) if (XREW[i].id === id) return XREW[i]; return null; }

  /* ----- event state ----- */
  function xmNow() { return new Date(); }
  function xmEvent() {
    var d = xmNow(), m = d.getMonth(), y = m === 11 ? d.getFullYear() : d.getFullYear() - 1;
    var active = m === 11 || (m === 0 && d.getDate() <= 6);
    return { active: active, year: y, open: m === 11 ? Math.min(XDAYS, d.getDate()) : XDAYS };
  }
  function xmRng(seed) { var s = (seed % 2147483646) + 1; return function() { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function xmShuffle(a, r) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function xmState() {
    var ev = xmEvent();
    var s = settings.advent;
    if (!s || typeof s !== 'object' || s.y !== ev.year) {
      var u = loadUser(), id = (u && u.profile && u.profile.id) || String(Math.random()), h = 7;
      for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 2147483000;
      s = settings.advent = { y: ev.year, seed: (h + ev.year * 101) % 2147483000 || 99, got: {}, snooze: '' };
    }
    if (!s.got || typeof s.got !== 'object') s.got = {};
    return s;
  }
  /* everyone has the same 25 rewards, each person in their own order */
  function xmOrder() { var s = xmState(); return xmShuffle(XREW.map(function(r) { return r.id; }), xmRng(s.seed)); }
  function xmSlots() { var s = xmState(), a = []; for (var i = 1; i <= XDAYS; i++) a.push(i); return xmShuffle(a, xmRng(s.seed + 17)); }
  function xmRewardFor(day) {
    var s = xmState(); if (s.got[day]) return xmRew(s.got[day]);
    var owned = {}; Object.keys(s.got).forEach(function(d) { owned[s.got[d]] = 1; });
    var rest = xmOrder().filter(function(id) { return !owned[id]; });
    var unopened = []; for (var d = 1; d <= XDAYS; d++) if (!s.got[d]) unopened.push(d);
    return xmRew(rest[unopened.indexOf(day)]);
  }
  function xmWaiting() { var ev = xmEvent(); if (!ev.active) return []; var s = xmState(), out = []; for (var d = 1; d <= ev.open; d++) if (!s.got[d]) out.push(d); return out; }
  function xmOwned(id) { var a = settings.advent; if (!a || !a.got) return false; for (var d in a.got) if (a.got[d] === id) return true; return false; }
  function xmGiftColor(day) { return ['red', 'green', 'blue'][Math.floor(xmRng(xmState().seed + day * 13)() * 3)]; }
  function xmTodayKey() { var d = xmNow(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function xmBadges() {
    var out = [], a = settings.advent;
    if (a && a.got && Object.keys(a.got).length >= XDAYS) out.push('advent-' + a.y);
    return out;
  }
  function xmBadgeLabel(b) { var m = /^advent-(\d{4})$/.exec(b); return m ? 'Advent ' + m[1] : ''; }

  /* ----- festive looks ----- */
  var XM_FEST = ['#c1121f', '#2f7a57', '#8a6508', '#9d174d', '#1b5e45', '#a4161a', '#3c6e47', '#7a4b0a'];
  var XM_WINT = ['#cfe8ff', '#dbe4f0', '#e4dcff', '#bfe4ff', '#e8f1f8', '#d6f0ff'];
  function xmFx() { var a = ap(); if (!a.fx || typeof a.fx !== 'object') a.fx = {}; return a.fx; }
  function xmLookOn(key, val) { if (!XREW) return false; var fx = (settings.appearance && settings.appearance.fx) || {}; if (fx[key] !== val) return false; var r = null; XREW.forEach(function(x) { if (x.t === 'look' && x.v[0] === key && x.v[1] === val) r = x; }); return !!(r && xmOwned(r.id)); }
  function ttLessonColor(entry) {
    var pal = xmLookOn('tt', 'fest') ? XM_FEST : xmLookOn('tt', 'wint') ? XM_WINT : null;
    if (!pal || !entry) return ttColorFor(entry);
    var n = ttPlainText(entry.subject || ''), h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 9973;
    return pal[h % pal.length];
  }
  var xmSnowSt = null, xmSnowCv = null;
  function xmGarlandSvg(cls) {
    var g = '<path d="M0 6 Q 37.5 22 75 6 T 150 6 T 225 6 T 300 6 T 375 6 T 450 6 T 525 6 T 600 6" fill="none" stroke="#2f7a57" stroke-width="5" stroke-dasharray="3 2"/>';
    for (var i = 0; i < 16; i++) { var x = 18 + i * 37.5, y = 6 + 12 * Math.abs(Math.sin((x / 75) * Math.PI)); g += '<circle class="xm-bulb" style="animation-delay:' + (i * .19).toFixed(2) + 's" cx="' + x + '" cy="' + (y + 3).toFixed(1) + '" r="4" fill="' + ['#ffd166', '#ff6b6b', '#6fdc9a', '#7cc4ff'][i % 4] + '"/>'; }
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'xm-garl ' + cls); s.setAttribute('viewBox', '0 0 600 24'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = g; return s;
  }
  function xmApplyLooks() {
    var b = document.body;
    b.setAttribute('data-ttpal', xmLookOn('tt', 'fest') ? 'fest' : xmLookOn('tt', 'wint') ? 'wint' : '');
    var fxs = (settings.appearance && settings.appearance.fx) || {};
    b.setAttribute('data-cardfx', XCARDFX[fxs.cards] ? fxs.cards : xmLookOn('cards', 'tw') ? 'tw' : xmLookOn('cards', 'fr') ? 'fr' : '');
    var bgId = XBG.indexOf('bg_' + fxs.bg) >= 0 ? 'bg_' + fxs.bg : '', host = document.querySelector('.bg'), bgc = document.getElementById('xmBg');
    if (bgId && host) { if (!bgc) { bgc = document.createElement('canvas'); bgc.id = 'xmBg'; bgc.setAttribute('aria-hidden', 'true'); host.appendChild(bgc); } xfxPaint(bgc, bgId, { scale: typeof XQ !== 'undefined' && XQ && XQ.calm ? .22 : .34 }); }
    else if (bgc) bgc.remove();
    b.setAttribute('data-garland', xmLookOn('garland', 'on') ? 'on' : '');
    if (xmLookOn('garland', 'on') && !document.querySelector('.xm-garl')) {
      var hd = document.querySelector('header'); if (hd) { if (getComputedStyle(hd).position === 'static') hd.style.position = 'relative'; hd.appendChild(xmGarlandSvg('top')); }
      var tb = document.querySelector('.tabs-bottom'); if (tb) tb.appendChild(xmGarlandSvg('tabs'));
    }
    var snow = xmLookOn('snow', 'on') && !xmReduced();
    if (snow && !xmSnowCv) { xmSnowCv = document.createElement('canvas'); xmSnowCv.id = 'xmSnow'; xmSnowCv.setAttribute('aria-hidden', 'true'); document.body.appendChild(xmSnowCv); xmSnowSt = xmParticles(xmSnowCv, { kind: 'snow', scale: .8 }, 15000); }
    if (xmSnowSt) { xmSnowSt.kind = snow ? 'snow' : ''; xmSnowSt.color = apIsDark() ? 'rgba(255,255,255,.75)' : 'rgba(150,182,232,.8)'; }
  }
  var XM_TREE = '<ellipse cx="45" cy="104" rx="30" ry="5" fill="rgba(0,0,0,.18)"/><rect x="40" y="88" width="10" height="16" rx="2" fill="#7a4b0a"/>' + [[45, 20, 30, 50, '#2f7a57'], [45, 38, 36, 70, '#3fa36f'], [45, 56, 42, 92, '#2f7a57']].map(function(t) { return '<path d="M' + t[0] + ' ' + t[1] + ' L' + (t[0] + t[2]) + ' ' + t[3] + ' L' + (t[0] - t[2]) + ' ' + t[3] + 'Z" fill="' + t[4] + '"/><path d="M' + t[0] + ' ' + t[1] + ' L' + (t[0] - t[2]) + ' ' + t[3] + ' L' + t[0] + ' ' + t[3] + 'Z" fill="rgba(0,0,0,.14)"/>'; }).join('') + [[38, 48, '#ffd166'], [55, 62, '#ff6b6b'], [33, 72, '#7cc4ff'], [52, 80, '#ffd166'], [42, 86, '#6fdc9a'], [60, 88, '#ff6b6b']].map(function(b, i) { return '<circle class="xm-bulb" style="animation-delay:' + (i * .3) + 's" cx="' + b[0] + '" cy="' + b[1] + '" r="3.2" fill="' + b[2] + '"/>'; }).join('') + '<path class="xm-bulb" d="M45 6l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#f2c14e"/>';
  function xmTodayHero(hero) {
    if (!hero || !xmLookOn('tree', 'on')) return;
    hero.classList.add('td-xmas');
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'xm-tree'); s.setAttribute('viewBox', '0 0 90 110'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = XM_TREE; hero.appendChild(s);
  }

  /* ----- profile data ----- */
  var XP_MEDIA = 'notesino_profile_media_v1';
  function xpProf() {
    if (!settings.profile || typeof settings.profile !== 'object') settings.profile = {};
    var p = settings.profile, D = { name: '', handle: '', pronouns: '', bio: '', statusText: '', theme: ['#7c3aed', '#1e1b4b'], banner: { k: 'fx', v: 'plasma' }, deco: '', effect: '', nameStyle: '', av: 0, bv: 0 };
    Object.keys(D).forEach(function(k) { if (p[k] === undefined) p[k] = D[k]; });
    return p;
  }
  function xpMedia() { try { return JSON.parse(localStorage.getItem(XP_MEDIA) || '{}') || {}; } catch (e) { return {}; } }
  function xpSetMedia(m) { try { localStorage.setItem(XP_MEDIA, JSON.stringify(m)); return true; } catch (e) { showToast('Not enough space on this device for that picture.'); return false; } }
  function xpRelUrl(src) { return src && src.charAt(0) === '/' ? (userRelay() || '') + src : src; }
  /* items you only get from the calendar are checked here, so a synced
     profile from another device never shows something you do not own */
  function xpAllowed(kind, v) {
    if (kind === 'banner') return !(XFX[v] && XFX[v].fest) || xmOwned('b-' + v);
    if (kind === 'deco') return !(XDECO[v] && XDECO[v].fest) || xmOwned('d-' + v);
    if (kind === 'name') return !(XNAMES[v] && XNAMES[v].fest) || xmOwned('n-' + v);
    if (kind === 'effect') return !(v === 'snow' || v === 'stars') || xmOwned('e-' + v);
    return true;
  }
  function xpMine() {
    var u = loadUser(), g = (u && u.profile) || null, p = xpProf(), m = xpMedia();
    var banner = p.banner && p.banner.k === 'fx' && !xpAllowed('banner', p.banner.v) ? { k: 'fx', v: 'plasma' } : p.banner;
    return {
      id: g && g.id, name: p.name || (g && g.name) || 'You', handle: p.handle, pronouns: p.pronouns, bio: p.bio, statusText: p.statusText, theme: p.theme, banner: banner,
      deco: xpAllowed('deco', p.deco) ? p.deco : '', effect: xpAllowed('effect', p.effect) ? p.effect : '', nameStyle: xpAllowed('name', p.nameStyle) ? p.nameStyle : '',
      badges: xmBadges(), since: p.since || 0,
      picture: m.avatar || (p.av && g ? '/avatar/' + g.id + '?v=' + p.av : (g && g.picture) || ''),
      bannerImage: m.banner || (p.bv && g ? '/banner/' + g.id + '?v=' + p.bv : '')
    };
  }
  function xpRefreshFaces() {
    if (!XFX) return;
    var u = loadUser(), p = xpProf(), mine = xpMine();
    if (!u && !p.name && !xpMedia().avatar) return;
    var face = { name: mine.name, picture: xpRelUrl(mine.picture) };
    ['avatarBtnFace', 'meTabFace', 'accountFace'].forEach(function(id) { var el = document.getElementById(id); if (el) renderAvatar(el, face); });
    var an = document.getElementById('accountName'); if (an && u) an.textContent = mine.name;
    meTabLabel();
    xsRenderSettingsRow();
  }

  /* ----- the profile card ----- */
  function xcCard(d, opts) {
    opts = opts || {};
    var card = ttEl('div', 'xc');
    card.style.setProperty('--p1', (d.theme && d.theme[0]) || '#7c3aed'); card.style.setProperty('--p2', (d.theme && d.theme[1]) || '#1e1b4b');
    var inn = ttEl('div', 'xc-in'), ban = ttEl('div', 'xc-ban');
    var bk = d.banner || { k: 'fx', v: 'plasma' };
    if (bk.k === 'image' && d.bannerImage) ban.style.backgroundImage = 'url("' + xpRelUrl(d.bannerImage).replace(/"/g, '%22') + '")';
    else if (bk.k === 'color' && /^#[0-9a-f]{6}$/i.test(bk.v || '')) ban.style.setProperty('--bc', bk.v);
    else { var bc = document.createElement('canvas'); ban.appendChild(bc); xfxPaint(bc, XFX[bk.v] && !XFX[bk.v].ring ? bk.v : 'plasma'); }
    inn.appendChild(ban);
    var body = ttEl('div', 'xc-body'), avw = ttEl('div', 'xc-avw');
    var av = ttEl('span', 'av xc-av'); renderAvatar(av, { name: d.name, picture: xpRelUrl(d.picture) }); avw.appendChild(av);
    var dec = ttEl('span'); xmDeco(dec, d.deco); avw.appendChild(dec);
    body.appendChild(avw);
    var nm = ttEl('div', 'xc-name'); xmName(nm, d.name || 'You', d.nameStyle, 23); body.appendChild(nm);
    var sub = [d.handle ? '@' + d.handle : '', d.pronouns].filter(Boolean).join(' · ');
    if (sub) body.appendChild(ttEl('div', 'xc-sub', sub));
    if (d.statusText) body.appendChild(ttEl('div', 'xc-bub', d.statusText));
    var about = ttEl('div', 'xc-about'), any = false;
    if (d.bio) { about.appendChild(ttEl('b', null, 'About me')); about.appendChild(ttEl('span', null, d.bio)); any = true; }
    if (d.since) { about.appendChild(ttEl('b', null, 'Member since')); about.appendChild(ttEl('span', null, new Date(d.since).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))); any = true; }
    var badges = (d.badges || []).map(xmBadgeLabel).filter(Boolean);
    if (badges.length) { var bw = ttEl('div', 'xc-badges'); badges.forEach(function(b) { bw.appendChild(ttEl('span', 'xc-badge', b)); }); about.appendChild(bw); any = true; }
    if (any) body.appendChild(about);
    inn.appendChild(body); card.appendChild(inn);
    if (d.effect && d.effect !== 'none') { var fx = document.createElement('canvas'); fx.className = 'xc-fx'; fx.setAttribute('aria-hidden', 'true'); card.appendChild(fx); requestAnimationFrame(function() { xmParticles(fx, { kind: d.effect, scale: .6, color: 'rgba(255,255,255,.6)' }, 5200); }); }
    if (opts.actions) card.appendChild(opts.actions);
    return card;
  }

  /* ----- saving the profile (and sending it to the relay) ----- */
  var xpPushT = null, xpPushing = false;
  function xpChanged(full) { saveSettings(); xpRefreshFaces(); if (full !== false) xpRenderCard(); clearTimeout(xpPushT); xpPushT = setTimeout(xpPush, 1500); }
  async function xpClaimHandle(v) {
    v = String(v || '').trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9._]{3,32}$/.test(v)) throw new Error('Use 3 to 32 letters, numbers, dots or underscores.');
    var p = xpProf(), old = p.okHandle || '';
    p.handle = v; saveSettings();
    for (var i = 0; xpPushing && i < 50; i++) await new Promise(function(r) { setTimeout(r, 200); });
    clearTimeout(xpPushT); await xpPush();
    if (p.okHandle !== v) { p.handle = old; saveSettings(); throw new Error(navigator.onLine === false ? 'You are offline. Try again in a moment.' : 'That username is taken. Try another.'); }
    if (typeof meRender === 'function') meRender();
    return v;
  }
  window.NotesinoProfile = { claimHandle: xpClaimHandle, hasHandle: function() { return !!xpProf().okHandle; } };
  async function xpPush() {
    var u = loadUser(); if (!u || xpPushing) return;
    var p = xpProf(), m = xpMedia(), mine = xpMine();
    var body = { profile: { name: p.name, handle: (p.handle || p.okHandle) ? p.handle : undefined, pronouns: p.pronouns, bio: p.bio, statusText: p.statusText, theme: p.theme, banner: mine.banner, deco: mine.deco, effect: mine.effect, nameStyle: mine.nameStyle, badges: mine.badges } };
    if (m.dirtyA) body.avatar = m.avatar || '';
    if (m.dirtyB) body.bannerImage = m.banner || '';
    xpPushing = true;
    try {
      var res = await fetch(u.relayUrl + '/me/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + u.token }, body: JSON.stringify(body) });
      var data = await res.json().catch(function() { return null; });
      if (!data || !data.ok) {
        if (data && data.step === 'handle-taken') { p.handle = p.okHandle || ''; saveSettings(); xpStatus(data.error, 'error'); var hi = document.getElementById('xpHandle'); if (hi) hi.value = p.handle; }
        else xpStatus((data && data.error) || 'Could not save your profile online. It is saved on this device.', 'error');
      } else {
        var pr = data.profile || {}, va = /[?&]v=(\d+)/.exec(pr.picture || ''), vb = /[?&]v=(\d+)/.exec(pr.bannerImage || '');
        p.av = va ? +va[1] : 0; p.bv = vb ? +vb[1] : 0; p.okHandle = p.handle; if (pr.since) p.since = pr.since;
        if (m.dirtyA || m.dirtyB) { delete m.dirtyA; delete m.dirtyB; if (p.av) delete m.avatar; if (p.bv) delete m.banner; xpSetMedia(m); }
        saveSettings(); xpStatus('Saved', 'ok');
        if (window.NotesinoLive) window.NotesinoLive.send({ t: 'profile' });
      }
    } catch (e) { xpStatus('Offline. Your profile is saved on this device and goes online later.', ''); }
    xpPushing = false;
  }
  function xpStatus(text, kind) { var el = document.getElementById('xpStatus'); if (el) { el.textContent = text || ''; el.className = 'sheet-status' + (kind ? ' ' + kind : ''); } }
  function xpResize(file, w, h, max) {
    return new Promise(function(resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function() {
        URL.revokeObjectURL(url);
        var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d');
        var s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
        x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        var out = '', q = .86;
        for (var i = 0; i < 6; i++) { out = c.toDataURL('image/webp', q); if (out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/jpeg', q); if (out.length <= max) break; q -= .12; }
        out.length <= max ? resolve(out) : reject(new Error('That picture is too big.'));
      };
      img.onerror = function() { URL.revokeObjectURL(url); reject(new Error('That file is not a picture.')); };
      img.src = url;
    });
  }

  /* ----- the profile editor ----- */
  var xpSheet = document.getElementById('profileSheet');
  function xpRenderCard() { var box = document.getElementById('xpCard'); if (!box) return; box.innerHTML = ''; box.appendChild(xcCard(xpMine())); }
  function xpLockedTap() { showToast(xmEvent().active ? 'Open it in the advent calendar.' : 'This one came from the advent calendar.'); }
  function xpOpt(label, pressed, locked, art, onPick) {
    var b = ttEl('button', 'xp-opt' + (locked ? ' locked' : '')); b.type = 'button'; b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (locked) b.setAttribute('aria-disabled', 'true');
    var th = ttEl('span', 'xp-th'); if (art) art(th); if (locked) th.appendChild(ttEl('span', 'xp-lock', 'Advent'));
    b.appendChild(th); b.appendChild(ttEl('span', null, label));
    b.addEventListener('click', function() { if (locked) xpLockedTap(); else onPick(); });
    return b;
  }
  function xpRender() {
    var body = document.getElementById('xpBody'); if (!body) return;
    var p = xpProf(), u = loadUser(), mine = xpMine();
    body.innerHTML = '';
    var cw = ttEl('div', 'xp-card'); cw.id = 'xpCard'; body.appendChild(cw); xpRenderCard();
    var st = ttEl('div', 'sheet-status'); st.id = 'xpStatus'; st.setAttribute('role', 'status'); body.appendChild(st);
    var mfOn = MF.embedded;
    if (mfOn) {
      var mfBox = ttEl('div', 'xp-mf');
      mfBox.appendChild(ttEl('span', null, u ? 'Your name, picture, pronouns, About me and username come from your Multiflow profile. Banner, colours and effects are set here.' : 'Connect Google in Multiflow Settings to show this profile to friends.'));
      var mfB = ttEl('button', 'btn btn-secondary btn-small', u ? 'Edit in Multiflow' : 'Open Multiflow Settings'); mfB.type = 'button';
      mfB.addEventListener('click', function() { closeSheets(); mfAsk(u ? 'mf:open-profile' : 'mf:open-settings'); });
      mfBox.appendChild(mfB); body.appendChild(mfBox);
    } else if (!u) body.appendChild(ttEl('p', 'xp-note', 'You are not signed in, so this profile stays on this device. Sign in with Google to show it to friends and to add friends.'));
    var sec = function(t, note) { var h = ttEl('div', 'xp-sec'); h.appendChild(ttEl('h3', 'sheet-h3', t)); if (note) h.appendChild(ttEl('span', 'xp-note', note)); body.appendChild(h); };
    var field = function(label, id, val, max, multi, onSave, onInput) {
      var l = ttEl('label', 'xp-field'), top = ttEl('span'); top.appendChild(ttEl('b', null, label)); var cnt = ttEl('small'); top.appendChild(cnt); l.appendChild(top);
      var inp = document.createElement(multi ? 'textarea' : 'input'); inp.id = id; inp.value = val || ''; inp.maxLength = max; l.appendChild(inp);
      var c = function() { cnt.textContent = multi ? inp.value.length + ' / ' + max : ''; }; c();
      inp.addEventListener('input', function() { c(); if (onInput) onInput(inp.value); });
      inp.addEventListener('change', function() { onSave(inp.value); });
      body.appendChild(l); return inp;
    };

    if (!mfOn) {
    sec('Picture');
    var pr = ttEl('div', 'xp-row');
    var up = ttEl('button', 'btn btn-secondary btn-small', 'Upload a picture'); up.type = 'button';
    var fileA = document.createElement('input'); fileA.type = 'file'; fileA.accept = 'image/*'; fileA.hidden = true;
    up.addEventListener('click', function() { fileA.click(); });
    fileA.addEventListener('change', function() { var f = fileA.files && fileA.files[0]; if (!f) return; xpResize(f, 256, 256, 120000).then(function(d) { var m = xpMedia(); m.avatar = d; m.dirtyA = 1; if (xpSetMedia(m)) xpChanged(); }).catch(function(e) { xpStatus(e.message, 'error'); }); fileA.value = ''; });
    pr.appendChild(up); pr.appendChild(fileA);
    if (xpMedia().avatar || p.av) { var rm = ttEl('button', 'btn btn-secondary btn-small', u && u.profile && u.profile.picture ? 'Use my Google picture' : 'Remove picture'); rm.type = 'button'; rm.addEventListener('click', function() { var m = xpMedia(); delete m.avatar; m.dirtyA = 1; xpSetMedia(m); p.av = 0; xpChanged(); xpRender(); }); pr.appendChild(rm); }
    body.appendChild(pr);
    }

    sec('Banner', 'Animated with shaders');
    var bg = ttEl('div', 'xp-grid');
    XFX_BANNERS.forEach(function(k) {
      var f = XFX[k], locked = !xpAllowed('banner', k);
      bg.appendChild(xpOpt(f.n, p.banner.k === 'fx' && p.banner.v === k, locked, function(th) { var c = document.createElement('canvas'); th.appendChild(c); xfxPaint(c, k); }, function() { p.banner = { k: 'fx', v: k }; xpChanged(); xpRender(); }));
    });
    body.appendChild(bg);
    var br = ttEl('div', 'xp-row'); br.style.marginTop = '10px';
    ['#7c3aed', '#db2777', '#2563eb', '#059669', '#d97706', '#a4161a', '#1f2937'].forEach(function(c) { var s = ttEl('button', 'xp-sw'); s.type = 'button'; s.style.background = c; s.setAttribute('aria-label', 'Banner colour ' + c); s.setAttribute('aria-pressed', p.banner.k === 'color' && p.banner.v === c ? 'true' : 'false'); s.addEventListener('click', function() { p.banner = { k: 'color', v: c }; xpChanged(); xpRender(); }); br.appendChild(s); });
    var upB = ttEl('button', 'btn btn-secondary btn-small', p.banner.k === 'image' ? 'Change banner image' : 'Your own image'); upB.type = 'button';
    var fileB = document.createElement('input'); fileB.type = 'file'; fileB.accept = 'image/*'; fileB.hidden = true;
    upB.addEventListener('click', function() { fileB.click(); });
    fileB.addEventListener('change', function() { var f = fileB.files && fileB.files[0]; if (!f) return; xpResize(f, 960, 330, 400000).then(function(d) { var m = xpMedia(); m.banner = d; m.dirtyB = 1; if (xpSetMedia(m)) { p.banner = { k: 'image', v: '' }; xpChanged(); xpRender(); } }).catch(function(e) { xpStatus(e.message, 'error'); }); fileB.value = ''; });
    br.appendChild(upB); br.appendChild(fileB); body.appendChild(br);

    sec('Profile colours');
    var pairs = [['#7c3aed', '#1e1b4b'], ['#2f7a57', '#1b3a4b'], ['#a4161a', '#3b0d11'], ['#f2c14e', '#7a4b0a'], ['#5aa9e6', '#1b2a4b'], ['#db2777', '#3b0a2a'], ['#111827', '#374151']];
    var pc = ttEl('div', 'xp-row');
    pairs.forEach(function(t) { var s = ttEl('button', 'xp-pair'); s.type = 'button'; s.style.background = 'linear-gradient(180deg,' + t[0] + ',' + t[1] + ')'; s.setAttribute('aria-label', 'Colours ' + t.join(' and ')); s.setAttribute('aria-pressed', p.theme[0] === t[0] && p.theme[1] === t[1] ? 'true' : 'false'); s.addEventListener('click', function() { p.theme = t.slice(); xpChanged(); xpRender(); }); pc.appendChild(s); });
    [0, 1].forEach(function(i) { var ci = document.createElement('input'); ci.type = 'color'; ci.className = 'xp-color'; ci.value = p.theme[i] || '#7c3aed'; ci.setAttribute('aria-label', i ? 'Bottom colour' : 'Top colour'); ci.addEventListener('input', function() { p.theme = p.theme.slice(); p.theme[i] = ci.value; xpRenderCard(); }); ci.addEventListener('change', function() { xpChanged(false); }); pc.appendChild(ci); });
    body.appendChild(pc);

    sec(mfOn ? 'Status' : 'About you');
    if (!mfOn) {
    field('Display name', 'xpName', p.name, 40, false, function(v) { p.name = v.trim(); xpChanged(); }, function(v) { p.name = v.trim(); xpRenderCard(); });
    var hi = field('Username', 'xpHandle', p.handle, 32, false, function(v) {
      v = v.trim().toLowerCase().replace(/^@/, '');
      if (v && !/^[a-z0-9._]{3,32}$/.test(v)) { xpStatus('Usernames are 3 to 32 letters, numbers, dots or underscores.', 'error'); return; }
      p.handle = v; hi.value = v; xpChanged();
    });
    hi.autocapitalize = 'none'; hi.spellcheck = false; hi.placeholder = 'e.g. alex.studies';
    body.appendChild(ttEl('p', 'xp-note', 'Friends add you with your username. It has to be unique.'));
    field('Pronouns', 'xpPron', p.pronouns, 24, false, function(v) { p.pronouns = v.trim(); xpChanged(); }, function(v) { p.pronouns = v.trim(); xpRenderCard(); });
    field('About me', 'xpBio', p.bio, 300, true, function(v) { p.bio = v; xpChanged(); }, function(v) { p.bio = v; xpRenderCard(); });
    }

    var sti = field('Status message', 'xpStatusText', p.statusText, 80, false, function(v) { p.statusText = v.trim(); xpChanged(); }, function(v) { p.statusText = v.trim(); xpRenderCard(); });
    sti.placeholder = 'e.g. Studying for the biology test';

    sec('Picture effect');
    var dg = ttEl('div', 'xp-grid');
    Object.keys(XDECO).forEach(function(k) {
      var locked = !xpAllowed('deco', k);
      dg.appendChild(xpOpt(XDECO[k].n, (p.deco || 'none') === k, locked, function(th) { var w = ttEl('span', 'xp-mini'); var a = ttEl('span', 'av'); renderAvatar(a, { name: mine.name, picture: xpRelUrl(mine.picture) }); w.appendChild(a); var d = ttEl('span'); xmDeco(d, k); w.appendChild(d); th.appendChild(w); }, function() { p.deco = k === 'none' ? '' : k; xpChanged(); xpRender(); }));
    });
    body.appendChild(dg);

    sec('Name style', 'Drawn with shaders');
    var ng = ttEl('div', 'xp-grid');
    Object.keys(XNAMES).forEach(function(k) {
      var locked = !xpAllowed('name', k);
      ng.appendChild(xpOpt(XNAMES[k].n, (p.nameStyle || 'plain') === k, locked, function(th) { var s = ttEl('span', 'xp-ns'); th.appendChild(s); xmName(s, (mine.name || 'You').split(' ')[0], k, 16); }, function() { p.nameStyle = k === 'plain' ? '' : k; xpChanged(); xpRender(); }));
    });
    body.appendChild(ng);

    sec('Profile effect');
    var eg = ttEl('div', 'seg'); eg.setAttribute('role', 'group'); eg.setAttribute('aria-label', 'Profile effect');
    Object.keys(XEFFECTS).forEach(function(k) { var locked = !xpAllowed('effect', k), on = (p.effect || 'none') === k; var b = ttEl('button', 'seg-btn' + (on ? ' active' : ''), XEFFECTS[k] + (locked ? ' (Advent)' : '')); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.addEventListener('click', function() { if (locked) return xpLockedTap(); p.effect = k === 'none' ? '' : k; xpChanged(); xpRender(); }); eg.appendChild(b); });
    body.appendChild(eg);

    var acts = ttEl('div', 'sheet-actions'); acts.style.marginTop = '18px';
    var fr = ttEl('button', 'btn btn-secondary', 'Friends'); fr.type = 'button'; fr.addEventListener('click', xfOpen); acts.appendChild(fr);
    if (xmEvent().active) { var adv = ttEl('button', 'btn btn-secondary', 'Advent calendar'); adv.type = 'button'; adv.addEventListener('click', xaOpen); acts.appendChild(adv); }
    body.appendChild(acts);
  }
  async function xpOpen() {
    xpRender(); openSheet(xpSheet);
    var u = loadUser(), p = xpProf();
    if (u && !p.since) { try { var r = await fetch(u.relayUrl + '/me/profile', { headers: { 'Authorization': 'Bearer ' + u.token } }); var d = await r.json(); if (d && d.ok && d.profile) { if (d.profile.since) p.since = d.profile.since; if (!p.okHandle && d.profile.handle) { p.okHandle = d.profile.handle; if (!p.handle) p.handle = d.profile.handle; } saveSettings(); xpRenderCard(); } } catch (e) {} }
  }

  /* settings: your card at the top */
  function xsRenderSettingsRow() {
    var row = document.getElementById('setProfileRow'); if (!row) return;
    var m = xpMine(); row.innerHTML = '';
    var box = ttEl('div', 'xs-prof'); box.style.setProperty('--p1', m.theme[0]); box.style.setProperty('--p2', m.theme[1]);
    var av = ttEl('span', 'av'); renderAvatar(av, { name: m.name, picture: xpRelUrl(m.picture) }); box.appendChild(av);
    var t = ttEl('span'); t.appendChild(ttEl('b', null, m.name)); t.appendChild(ttEl('small', null, m.handle ? '@' + m.handle : 'Pick a username so friends can add you')); box.appendChild(t);
    var b = ttEl('button', 'btn btn-small', 'Edit profile'); b.type = 'button'; b.addEventListener('click', xpOpen); box.appendChild(b);
    row.appendChild(box);
  }

  /* ----- someone else's card ----- */
  var xqSheet = document.getElementById('peerSheet');
  async function xqOpen(id, fallback, focusShare) {
    var box = document.getElementById('xqBody'); if (!box) return;
    box.innerHTML = ''; box.appendChild(xcCard({ name: (fallback && fallback.name) || 'Friend', picture: fallback && fallback.picture, deco: fallback && fallback.deco, nameStyle: fallback && fallback.ns }));
    openSheet(xqSheet);
    var u = loadUser(); if (!u || !/^[0-9a-f]{24}$/.test(id || '')) return;
    try {
      var r = await fetch(u.relayUrl + '/profile/' + id, { headers: { 'Authorization': 'Bearer ' + u.token } }); var d = await r.json();
      if (!d || !d.ok) return;
      var acts = ttEl('div', 'sheet-actions'); acts.style.margin = '12px 0 0';
      if (u.profile && u.profile.id !== id) {
        var known = xfData && xfData.friends && xfData.friends.some(function(f) { return f.id === id; });
        if (!known) { var add = ttEl('button', 'btn', 'Add friend'); add.type = 'button'; add.addEventListener('click', function() { xfRequest({ id: id }, add); }); acts.appendChild(add); }
      }
      box.innerHTML = ''; box.appendChild(xcCard(d.profile)); if (acts.children.length) box.appendChild(acts);
      var fr = xfData && xfData.friends && xfData.friends.filter(function(f) { return f.id === id; })[0];
      if (fr && window.NotesinoShare) {
        box.appendChild(ttEl('h3', 'sheet-h3', 'Your notebooks'));
        box.appendChild(window.NotesinoShare.panel(fr));
        if (focusShare) setTimeout(function() { var h = box.querySelector('.sh-panel'); if (h && h.scrollIntoView) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 250);
      }
    } catch (e) {}
  }

  /* ----- friends ----- */
  var xfSheet = document.getElementById('friendsSheet'), xfData = null;
  async function xfApi(path, body) {
    var u = loadUser(); if (!u) throw new Error('Sign in with Google first.');
    var res = await fetch(u.relayUrl + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + u.token }, body: JSON.stringify(body) } : { headers: { 'Authorization': 'Bearer ' + u.token } });
    var d = await res.json().catch(function() { return null; });
    if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
    return d;
  }
  async function xfLoad() { xfData = await xfApi('/friends'); if (window.NotesinoShare) window.NotesinoShare.reconcile(800); return xfData; }
  function xfRow(person, buttons) {
    var r = ttEl('div', 'xa-item');
    var w = ttEl('span', 'xp-mini'); w.style.cssText = 'width:40px;height:40px;flex:none;cursor:pointer';
    var av = ttEl('span', 'av'); av.style.cssText = 'width:40px;height:40px;font-size:16px'; renderAvatar(av, { name: person.name, picture: xpRelUrl(person.picture) }); w.appendChild(av);
    w.addEventListener('click', function() { xqOpen(person.id, person); });
    r.appendChild(w);
    var t = ttEl('span'); t.appendChild(ttEl('b', null, person.name)); t.appendChild(ttEl('small', null, [person.handle ? '@' + person.handle : '', person.statusText].filter(Boolean).join(' · '))); r.appendChild(t);
    buttons.forEach(function(b) { r.appendChild(b); });
    return r;
  }
  function xfBtn(label, primary, fn) { var b = ttEl('button', 'btn btn-small' + (primary ? '' : ' btn-secondary'), label); b.type = 'button'; b.addEventListener('click', function() { fn(b); }); return b; }
  /* icon buttons with a small caption, for the friends list */
  function xfIco(icon, caption, primary, fn, label) { var b = ttEl('button', 'xf-ico' + (primary ? ' pri' : '')); b.type = 'button'; nsCapBtn(b, icon, caption, label); b.addEventListener('click', function() { fn(b); }); return b; }
  async function xfRequest(target, btn) {
    if (btn) btn.disabled = true;
    try { var d = await xfApi('/friends/request', target); showToast(d.state === 'friends' ? 'You are friends now.' : 'Friend request sent.'); await xfLoad(); xfRender(); }
    catch (e) { showToast(e.message); }
    if (btn) btn.disabled = false;
  }
  async function xfAct(path, id, msg) { try { await xfApi(path, { id: id }); if (msg) showToast(msg); await xfLoad(); xfRender(); } catch (e) { showToast(e.message); } }
  async function xfInvite(friend, btn) {
    var L = window.NotesinoLive; if (!L) return;
    if (btn) btn.disabled = true;
    try {
      var b = L.board();
      if (!b) throw new Error('Open a notebook first.');
      if (!b.room) { await L.create(); b = L.board(); }
      if (!b || !b.room) throw new Error('Could not start sharing this notebook.');
      await xfApi('/friends/invite', { id: friend.id, room: b.room.id, title: b.name });
      showToast(friend.name.split(' ')[0] + ' is invited to "' + b.name + '".');
      if (btn) btn.textContent = 'Invited';
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  async function xfInviteAll(friend, btn) {
    var L = window.NotesinoLive; if (!L) return;
    if (btn) btn.disabled = true;
    try {
      var boards = await L.shareAll(), n = 0;
      for (var i = 0; i < boards.length; i++) { await xfApi('/friends/invite', { id: friend.id, room: boards[i].room.id, title: boards[i].name }); n++; }
      showToast(friend.name.split(' ')[0] + ' is invited to all ' + n + ' notebooks.');
      if (btn) btn.textContent = 'Invited';
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  window.NotesinoFriends = {
    list: function() { return (xfData && xfData.friends) || []; },
    loaded: function() { return !!xfData; },
    load: function() { return loadUser() ? xfLoad() : Promise.resolve(null); },
    open: function() { xfOpen(); },
    row: function(f, label, fn) { return xfRow(f, [xfBtn(label, true, fn)]); },
    inviteAll: xfInviteAll
  };
  async function xfJoinAll(invs, btn) {
    if (btn) btn.disabled = true;
    try {
      var added = await window.NotesinoLive.joinMany(invs.map(function(v) { return v.room; }));
      for (var i = 0; i < invs.length; i++) { try { await xfApi('/friends/invites/dismiss', { room: invs[i].room }); } catch (e) {} }
      Array.prototype.forEach.call(document.querySelectorAll('.xf-banner'), function(o) { o.remove(); });
      closeSheets(); showToast('Joined ' + added.length + ' notebook' + (added.length === 1 ? '' : 's'));
      xfLoad().catch(function() {});
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  async function xfJoin(inv) {
    try { await window.NotesinoLive.join(inv.room); closeSheets(); try { await xfApi('/friends/invites/dismiss', { room: inv.room }); } catch (e) {} }
    catch (e) { showToast(e.message); }
  }
  function xfRender() {
    var body = document.getElementById('xfBody'); if (!body) return;
    nsFadeIfWasLoading(body);
    body.innerHTML = '';
    var u = loadUser();
    if (!u) { body.appendChild(ttEl('p', 'ui-empty', 'Sign in to add friends')); var si = xfBtn('Continue with Google', true, function() { closeSheets(); openWelcome(); }); body.appendChild(si); return; }
    var p = xpProf();
    var me = ttEl('p', 'sheet-hint'); me.style.marginTop = '0';
    me.textContent = p.okHandle ? 'Your username is @' + p.okHandle + '. Friends add you with it.' : 'Pick a username in your profile so friends can find you.';
    body.appendChild(me);
    if (!p.okHandle) body.appendChild(xfBtn('Edit profile', false, xpOpen));
    var addRow = ttEl('div', 'share-code-row'); addRow.style.margin = '10px 0 4px';
    var inp = document.createElement('input'); inp.className = 'subject-modal-input no-caps'; inp.placeholder = 'Friend’s username'; inp.autocomplete = 'off'; inp.setAttribute('autocorrect', 'off'); inp.autocapitalize = 'none'; inp.spellcheck = false; inp.setAttribute('aria-label', 'Friend’s username');
    var addB = xfIco('userAdd', 'Add', true, function() { var h = inp.value.trim(); if (!h) return inp.focus(); xfRequest({ handle: h }, addB).then(function() { inp.value = ''; }); }, 'Add friend');
    inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addB.click(); } });
    addRow.appendChild(inp); addRow.appendChild(addB); body.appendChild(addRow);
    if (!xfData) { body.appendChild(nsSkel(3, true)); return; }
    /* People | Notebooks: who your friends are, and what each of them can open */
    var tab = 'people'; try { tab = localStorage.getItem('notesino_xf_tab_v1') || 'people'; } catch (e) {}
    var tabs = ttEl('div', 'xf-tabs'); tabs.setAttribute('role', 'tablist');
    [['people', 'friends', 'People', (xfData.friends || []).length], ['notebooks', 'book', 'Notebooks', (window.NotesinoShare ? window.NotesinoShare.own().length : 0)]].forEach(function(t) {
      var b = ttEl('button', 'xf-tab' + (tab === t[0] ? ' on' : '')); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', tab === t[0] ? 'true' : 'false');
      b.innerHTML = nsIco(t[1] === 'friends' ? 'user' : t[1], 18) + '<span>' + t[2] + '</span><em>' + t[3] + '</em>';
      b.addEventListener('click', function() { try { localStorage.setItem('notesino_xf_tab_v1', t[0]); } catch (e) {} xfRender(); });
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    if (tab === 'notebooks') { xfNotebooks(body); return; }
    var list = function(title, items, mk) { if (!items.length) return; if (title) body.appendChild(ttEl('h3', 'sheet-h3', title)); var box = ttEl('div', 'xa-items'); items.forEach(function(x) { box.appendChild(mk(x)); }); body.appendChild(box); };
    if (false) { body.appendChild(ttEl('h3', 'sheet-h3', 'Invitations')); var ja = xfBtn('Join all ' + xfData.invites.length + ' notebooks', true, function(btn) { xfJoinAll(xfData.invites, btn); }); ja.style.width = '100%'; body.appendChild(ja); }
    list('Invitations', [], function(v) { var r = xfRow(v.who, [xfBtn('Join', true, function() { xfJoin(v); }), xfBtn('×', false, function() { xfApi('/friends/invites/dismiss', { room: v.room }).then(xfLoad).then(xfRender); })]); r.querySelector('small').textContent = 'invited you to "' + v.title + '"'; return r; });
    list('Friend requests', xfData.incoming || [], function(x) { return xfRow(x, [xfIco('check', 'Accept', true, function() { xfAct('/friends/accept', x.id, 'You are friends now.'); }), xfIco('close', 'Decline', false, function() { xfAct('/friends/decline', x.id); })]); });
    var L = window.NotesinoLive, b = L && L.board();
    list('Friends', xfData.friends || [], function(x) {
      var S = window.NotesinoShare, btns = [];
      btns.push(xfIco('book', 'Notebooks', true, function() { xqOpen(x.id, x, true); }, 'Notebooks shared with ' + x.name));
      btns.push(xfIco('userMinus', 'Remove', false, function() { if (window.confirm('Remove ' + x.name + ' from your friends? Everything you shared with each other stops being shared.')) xfAct('/friends/remove', x.id); }, 'Remove ' + x.name));
      var r = xfRow(x, btns);
      if (S) { var sm = r.querySelector('small'); if (sm) { var c = S.counts(x.id); sm.textContent = S.on(x.id) ? 'Can edit ' + c.edit + ' · view ' + c.view + (c.off ? ' · ' + c.off + ' hidden' : '') : 'Nothing shared yet'; } }
      return r;
    });
    list('Sent', xfData.outgoing || [], function(x) { return xfRow(x, [xfIco('close', 'Cancel', false, function() { xfAct('/friends/cancel', x.id); }, 'Cancel request')]); });
    if (!(xfData.friends || []).length && !(xfData.incoming || []).length) body.appendChild(ttEl('p', 'ui-empty', 'No friends yet'));
  }
  /* Friends → Notebooks: each of your notebooks, who can open it, and what friends shared with you */
  function xfNotebooks(body) {
    var S = window.NotesinoShare; if (!S) return;
    var fr = (xfData && xfData.friends) || [];
    if (!fr.length) { body.appendChild(ttEl('p', 'ui-empty', 'Add friends first, then choose who can open each notebook.')); return; }
    var openId = ''; try { openId = localStorage.getItem('notesino_xf_nb_open_v1') || ''; } catch (e) {}
    var wrap = ttEl('div', 'ns-secs xf-nbs'); body.appendChild(wrap);
    S.own().forEach(function(b) {
      var d = document.createElement('details'); d.className = 'ns-sec';
      var sm = document.createElement('summary');
      var col = typeof nbColorFor === 'function' ? nbColorFor(b) : 'var(--accent-solid)';
      sm.innerHTML = '<span class="ns-sec-ic soft" style="--c:' + col + '">' + nsIco('book', 19) + '</span><span class="ns-sec-t"><b></b><small></small></span><span class="ns-sec-chev">' + nsIco('chevron', 18) + '</span>';
      sm.querySelector('b').textContent = b.name;
      var small = sm.querySelector('small');
      var sum = function() { var c = S.boardCounts(b, fr); small.textContent = c.edit || c.view ? (c.edit === fr.length ? 'All friends can edit' : c.view === fr.length ? 'All friends can view' : [c.edit ? c.edit + ' can edit' : '', c.view ? c.view + ' can view' : ''].filter(Boolean).join(' · ')) : 'Only you'; d.classList.toggle('xf-shared', !!(c.edit || c.view)); };
      sum();
      d.appendChild(sm);
      var inner = ttEl('div', 'ns-sec-body'); d.appendChild(inner);
      var draw = function() { inner.innerHTML = ''; S.access(inner, b, fr, draw); sum(); };
      d.addEventListener('toggle', function() { if (d.open) { draw(); try { localStorage.setItem('notesino_xf_nb_open_v1', b.id); } catch (e) {} } });
      if (openId === b.id) d.open = true;
      wrap.appendChild(d);
    });
    var mine = (boardsManifest && boardsManifest.boards || []).filter(function(b) { return b.from; });
    if (mine.length) {
      body.appendChild(ttEl('h3', 'sheet-h3', 'Shared with you'));
      var list = ttEl('div', 'xa-items');
      mine.forEach(function(b) {
        var row = ttEl('button', 'xf-in'); row.type = 'button';
        row.innerHTML = '<span class="ns-sec-ic soft" style="--c:' + (typeof nbColorFor === 'function' ? nbColorFor(b) : '#7c3aed') + '">' + nsIco('book', 17) + '</span><span class="ns-sec-t"><b></b><small></small></span>';
        row.querySelector('b').textContent = b.name; row.querySelector('small').textContent = (b.fromName || 'A friend') + ' · ' + (b.perm === 'view' ? 'you can view' : 'you can edit');
        row.addEventListener('click', function() { closeSheets(); if (typeof switchToBoard === 'function' && b.id !== boardsManifest.activeBoardId) switchToBoard(b.id); var t = document.querySelector('.tab[data-tab="board"]'); if (t) t.click(); });
        list.appendChild(row);
      });
      body.appendChild(list);
    }
  }
  function xfOpen() { xfRender(); openSheet(xfSheet); if (loadUser()) xfLoad().then(xfRender).catch(function(e) { var b = document.getElementById('xfBody'); if (b) b.appendChild(ttEl('p', 'sheet-status error', e.message)); }); }
  function xfPoll() { if (!loadUser() || document.hidden) return; xfLoad().then(function() { if (xfSheet.classList.contains('open')) xfRender(); }).catch(function() {}); }
  setTimeout(xfPoll, 4000); setInterval(xfPoll, 180000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) xfPoll(); });
  /* the share window lists friends to invite */
  function xfShareList() {
    var box = document.getElementById('shareFriends'); if (!box) return;
    box.innerHTML = '';
    if (!loadUser()) return;
    var render = function() {
      box.innerHTML = '';
      var fr = (xfData && xfData.friends) || [];
      box.appendChild(ttEl('div', 'subject-modal-label', 'Invite friends'));
      if (!fr.length) { var none = ttEl('div', 'share-status'); none.textContent = 'Add friends by their username, then invite them here without any link.'; box.appendChild(none); box.appendChild(xfBtn('Add friends', false, function() { document.getElementById('shareModalOverlay').classList.remove('show'); xfOpen(); })); return; }
      var list = ttEl('div', 'xa-items'); fr.forEach(function(f) { list.appendChild(xfRow(f, [xfBtn('Invite', true, function(btn) { xfInvite(f, btn); })])); }); box.appendChild(list);

      if (window.NotesinoLive && window.NotesinoLive.renderAll) window.NotesinoLive.renderAll();
    };
    render(); xfLoad().then(render).catch(function() {});
  }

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

  /* ===================== Appearance, part two: accent, background, paper, font, season, app icon ===================== */
  var ap2Ready = false, apOpenPal = '';
  function ap2Svg(inner, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>'; }

  /* ----- accent colour -----
     Every violet in the app's stylesheets (light and dark) is turned to the
     chosen hue once, saved, and loaded before the first paint next time.
     Each colour keeps its brightness, so contrast never changes. */
  var AP_ACCENTS = { violet: { n: 'Violet', c: '#7c3aed' }, ocean: { n: 'Ocean', c: '#0369a1', h: 199 }, rose: { n: 'Rose', c: '#be123c', h: 343 }, mint: { n: 'Mint', c: '#047857', h: 160, s: .75 }, amber: { n: 'Amber', c: '#b45309', h: 30 }, graphite: { n: 'Graphite', c: '#475569', h: 222, s: .14 } };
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
    if (h[1] < .22 || deg < 228 || deg > 305) return null;
    var nh = ((((A.h + (deg - 263)) % 360) + 360) % 360) / 360, ns = A.s != null ? Math.min(h[1], A.s) : h[1];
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
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta && !apIsDark()) meta.setAttribute('content', '#ffffff');
  }

  /* ----- background: gradients and your own photo (the animated ones live in fx.bg) ----- */
  var AP_WALLS = {
    sunset: { n: 'Sunset', l: 'linear-gradient(160deg,#ffe2cc,#fbd0e6 52%,#e3dcff)', d: 'linear-gradient(160deg,#3a1d2e,#2a1840 52%,#120d22)' },
    ocean: { n: 'Ocean', l: 'linear-gradient(165deg,#dff3ff,#e3ecff 50%,#efe7ff)', d: 'linear-gradient(165deg,#0b2236,#13213f 50%,#120d22)' },
    forest: { n: 'Forest', l: 'linear-gradient(165deg,#e5f6ea,#eef6e6 50%,#f4efe2)', d: 'linear-gradient(165deg,#0f241c,#14231c 50%,#111a14)' },
    lavender: { n: 'Lavender', l: 'linear-gradient(165deg,#f4ecff,#ffe9f6 55%,#eef0ff)', d: 'linear-gradient(165deg,#221636,#2a1630 55%,#15122a)' },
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
  var AP_APPICONS = { classic: { n: 'Classic', c: ['#a78bfa', '#6d28d9', '#ffffff'] }, night: { n: 'Night', c: ['#2a2140', '#120d22', '#b69cff'] }, sunrise: { n: 'Sunrise', c: ['#fcd34d', '#f472b6', '#ffffff'] }, mint: { n: 'Mint', c: ['#6ee7b7', '#047857', '#ffffff'] }, ocean: { n: 'Ocean', c: ['#7dd3fc', '#1d4ed8', '#ffffff'] }, paper: { n: 'Paper', c: ['#ffffff', '#ece8f7', '#241842'] } };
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
      var acc = (getComputedStyle(document.body).getPropertyValue('--accent-solid') || '#7c3aed').trim() || '#7c3aed';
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
  var AP_ACC = { classic: '#fcd34d', night: '#fcd34d', sunrise: '#6d28d9', mint: '#fde68a', ocean: '#fcd34d', paper: '#7c3aed' };
  function apIconPrefs() { var a = ap(); return { k: a.appIcon || 'paper', mark: AP_MARKS[a.appMark] ? a.appMark : 'buddy', style: AP_STYLES[a.appStyle] ? a.appStyle : 'mono' }; }
  function apDrawMark(x, size, k, mark, style, o) {
    o = o || {}; var cw = AP_APPICONS[k] || AP_APPICONS.paper, c = cw.c, small = size <= 32, sw = small ? 7 : 5, mono = style === 'mono' && !o.bare;
    var ink = mono ? (k === 'paper' ? '#241842' : c[1]) : (o.ink || c[2]), acc = mono ? ink : (o.acc || AP_ACC[k] || '#fcd34d');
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
  var AP_CAT_ORDER = ['Presets', 'Theme', 'Accent', 'Tab bar', 'Dashboard', 'Lesson cards', 'Card effect', 'Timetable', 'Subjects', 'Background', 'Paper', 'Font', 'Season', 'App icon', 'Festive'];
  var AP_CAT_ICONS = {
    'Presets': '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><path d="M17.2 13.5l1.1 2.3 2.4.4-1.8 1.7.5 2.5-2.2-1.2-2.2 1.2.5-2.5-1.8-1.7 2.4-.4z"/>',
    'Tab bar': '<rect x="3" y="15" width="18" height="6" rx="3"/><circle cx="8" cy="18" r=".8" fill="currentColor"/><circle cx="12" cy="18" r=".8" fill="currentColor"/><circle cx="16" cy="18" r=".8" fill="currentColor"/>',
    'Theme': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
    'Accent': '<path d="M12 3s7 7.6 7 12a7 7 0 0 1-14 0c0-4.4 7-12 7-12z"/>',
    'Lesson cards': '<rect x="3" y="5" width="14" height="10" rx="2.5"/><path d="M7 19h12a2 2 0 0 0 2-2V9"/>',
    'Dashboard': '<rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13" y="3.5" width="7.5" height="5.5" rx="2"/><rect x="13" y="11" width="7.5" height="9.5" rx="2"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="2"/>',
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
    { k: 'Layout', ic: '<rect x="3.5" y="4" width="17" height="6" rx="2"/><rect x="3.5" y="13" width="7.5" height="7" rx="2"/><rect x="13" y="13" width="7.5" height="7" rx="2"/>', main: ['Dashboard', 'Lesson cards', 'Timetable', 'Tab bar', 'Notes page'], adv: ['Card effect'] },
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
    cust.innerHTML = '<span class="ap-opt-art"><span class="ap-dot ap-dot-any" style="background:' + (a.accent === 'custom' && a.accentHex ? a.accentHex : 'conic-gradient(#f43f5e,#f59e0b,#10b981,#0ea5e9,#8b5cf6,#f43f5e)') + '"></span></span><span class="ap-opt-l">Your colour</span>';
    var ci = document.createElement('input'); ci.type = 'color'; ci.value = /^#[0-9a-f]{6}$/i.test(a.accentHex || '') ? a.accentHex : '#0ea5e9'; ci.className = 'ap-color-cover'; ci.setAttribute('aria-label', 'Pick your own accent colour');
    var ciT = null;
    ci.addEventListener('input', function() { var dot = cust.querySelector('.ap-dot'); if (dot) dot.style.background = ci.value; clearTimeout(ciT); ciT = setTimeout(function() { setCustom(ci.value); }, 450); });
    ci.addEventListener('change', function() { clearTimeout(ciT); setCustom(ci.value); });
    cust.appendChild(ci); g1.appendChild(cust);
    var more = ttEl('div', 'ap-swatch-row'); more.setAttribute('role', 'group'); more.setAttribute('aria-label', 'More accent colours');
    ['#0d9488', '#4f46e5', '#65a30d', '#e11d48', '#c026d3', '#0284c7', '#92400e', '#ea580c', '#ca8a04', '#334155', '#db2777', '#16a34a'].forEach(function(h) {
      var sw = ttEl('button', 'ap-swatch' + (a.accent === 'custom' && (a.accentHex || '').toLowerCase() === h ? ' on' : '')); sw.type = 'button'; sw.style.background = h; sw.setAttribute('aria-label', 'Accent ' + h); sw.title = h;
      sw.addEventListener('click', function() { setCustom(h); });
      more.appendChild(sw);
    });
    body.appendChild(more);
    var hexRow = ttEl('div', 'ap-hex-row');
    var hx = document.createElement('input'); hx.type = 'text'; hx.className = 'sheet-input ap-hex'; hx.placeholder = '#7c3aed'; hx.maxLength = 7; hx.value = a.accent === 'custom' ? (a.accentHex || '') : ''; hx.setAttribute('aria-label', 'Accent colour as hex code'); hx.autocapitalize = 'none'; hx.spellcheck = false;
    var hb = ttEl('button', 'btn btn-small', 'Use'); hb.type = 'button';
    var useHex = function() { if (!setCustom(hx.value)) { hx.classList.add('bad'); setTimeout(function() { hx.classList.remove('bad'); }, 900); } };
    hb.addEventListener('click', useHex); hx.addEventListener('keydown', function(e) { if (e.key === 'Enter') useHex(); });
    hexRow.appendChild(hx); hexRow.appendChild(hb); body.appendChild(hexRow);

    sec('Dashboard');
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

    sec('Season', 'Auto follows the calendar. Exam season shows your next test on the dashboard and stays calm.');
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

  var SET_LAYOUT = {
    key: 'settings',
    hide: ['Account'],
    hero: [
      { icon: 'user', label: 'Account', color: '#7c3aed', value: function() { var u = loadUser(); return u ? (u.profile && u.profile.name || 'Signed in') : 'Sign in'; }, on: function() { return !!loadUser(); }, go: function() { document.getElementById('setAccountBtn').click(); } },
      { icon: 'school', label: 'EduPage', color: '#2563eb', value: function() { return loadEduConn() ? 'Connected' : 'Connect'; }, on: function() { return !!loadEduConn(); }, go: function() { document.getElementById('setEduBtn').click(); } },
      { icon: 'bell', label: 'Alerts', color: '#ef4444', value: function() { var st = window.NotesinoNotify ? window.NotesinoNotify.state() : 'unsupported'; return st === 'granted' ? 'On' : st === 'denied' ? 'Blocked' : st === 'unsupported' ? 'Not here' : 'Off'; }, on: function() { return window.NotesinoNotify && window.NotesinoNotify.state() === 'granted'; }, go: function() { var d = settingsSheet.querySelector('.ns-sec[data-t="Notifications"]'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } },
      { icon: 'palette', label: 'Appearance', color: '#db2777', value: function() { return 'Colours'; }, go: function() { document.getElementById('setAppearanceBtn').click(); } },
      { icon: 'globe', label: 'Language', color: '#0d9488', value: function() { return NS_I18N.lang() === 'sk' ? 'Slovenčina' : 'English'; }, go: function() { if (window.NotesinoOnboard) window.NotesinoOnboard.lang(); } }
    ],
    cards: {
      'Start': { icon: 'play', color: '#0ea5e9', title: 'When the app opens', sum: function() { return document.getElementById('setStartLast').classList.contains('active') ? 'Where you left off' : 'On the Dashboard'; } },
      'Motion': { icon: 'wave', color: '#f59e0b', title: 'Motion', sum: function() { var on = []; if (nsChecked('setCalmMesh')) on.push('Calm background'); if (nsChecked('setReduceMotion')) on.push('Reduced motion'); return on.join(' · ') || 'Full motion'; } },
      'Timetable': { icon: 'week', color: '#10b981', sum: function() { return (document.getElementById('setViewDay').classList.contains('active') ? 'Day view' : 'Week view') + (nsChecked('setWeekTags') ? ' · week tags' : ''); } },
      'EduPage': { icon: 'school', color: '#2563eb', sum: function() { return eduStatusText() + (nsChecked('setMsgReminders') ? ' · dates from messages' : ''); } },
      'Notifications': { icon: 'bell', color: '#ef4444', sum: function() { if (window.NotesinoNotifyPaint) window.NotesinoNotifyPaint(); var st = window.NotesinoNotify ? window.NotesinoNotify.state() : ''; return st === 'granted' ? 'On' : st === 'denied' ? 'Blocked in system settings' : 'Off'; } }
    }
  };
  function openSettings() {
    refreshSettingsUi();
    refreshNotifyPanel();
    if (window.matchMedia && matchMedia('(hover: none)').matches) SET_LAYOUT.hide = ['Account'];
    nsCardify(document.getElementById('setBody') || settingsSheet, SET_LAYOUT);
    var about = settingsSheet.querySelector('.ns-about'); if (about && about.parentNode !== settingsSheet) settingsSheet.appendChild(about);
    openSheet(settingsSheet);
  }
  document.getElementById('settingsBtn').addEventListener('click', openSettings);
  document.getElementById('moreSettingsBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); openSettings(); });
  document.getElementById('setEduBtn').addEventListener('click', function() { refreshEduSheet(); openSheet(ttEdupageSheet); });
  applyCursor();
  applyMotionAndTags();

  eduInit();
  try {
    var lastTab = localStorage.getItem(LAST_TAB_KEY);
    var startTab = settings.startTab === 'last' ? (lastTab || 'today') : 'today';
    if (startTab !== 'board') openSectionWindow(startTab);
  } catch (err) {}
  document.getElementById('moreFitBtn').addEventListener('click', function() {
    moreMenu.classList.remove('open');
    zoomToFitCanvas();
  });
  /* Baseline checkpoint so the very first local edit has something to
     undo back to. For a fresh install this gets set again (to the same
     thing) a moment later when the starter note's saveWorkspace() call
     debounces through — harmless, just redundant. */
  noteUndoCheckpoint(JSON.stringify(collectState()));
  updateUndoRedoButtons();

  liveBoot();
  syncBoot();

  if (!restored) {
    /* Mobile already defaults new notes to a smaller 132px card (see the
       @media rule on .note), but the very first starter note can be
       smaller still since it's just a placeholder to get going with. Its
       position also needs to move in for mobile - x:320 assumes a wide
       desktop canvas and would push a narrow phone's note half off the
       visible screen (clipped by the canvas viewport, not scrollable
       back into view). */
    var starterIsMobile = window.matchMedia('(max-width: 720px)').matches;
    var starterNote = starterIsMobile
      ? { x: 20, y: 220, w: 120, h: 100, html: '', color: colors[1] }
      : { x: 320, y: 300, html: '', color: colors[1] };
    withStateRestoreGuard(function() {
      createNote(starterNote, layer);
      document.getElementById('hint').style.display = 'none';
    });
    noteUndoCheckpoint(JSON.stringify(collectState()));
    saveWorkspace();
  } else {
    document.getElementById('hint').style.display = 'none';
  }

  /* ---------- 1.5: getting started (language → account → EduPage → look),
     the language picker, "What's new" and the sync cloud in the top bar ---------- */
  (function() {
    var OB_KEY = 'notesino_onboard_v1', NEW_KEY = 'notesino_seen_v2_0';
    var auto = !navigator.webdriver || /[?&]welcome=1/.test(location.search);
    function g(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
    function sv(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    var SV = function(d, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 26) + '" height="' + (size || 26) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var IC = {
      lunch: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17"/>',
      qr: '<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2.5v2.5M20.5 17.5v3h-6"/>',
      globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
      school: '<path d="M3 9l9-5 9 5-9 5z"/><path d="M7 11v5c3 2 7 2 10 0v-5"/>',
      palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.2-1.6-1.2-3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
      sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
      megaphone: '<path d="M3.5 10v4a1 1 0 0 0 1 1H7l9 4.5v-15L7 9H4.5a1 1 0 0 0-1 1z"/><path d="M7 15l1.6 4.5h2.6L10 15.6"/><path d="M19 9.5a3.5 3.5 0 0 1 0 5"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
      auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
      pointer: '<path d="M5 3l14 7-6 2-2 6z"/>',
      photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
      download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
      blocks: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><path d="M4 13h10M4 17h7"/><path d="M17 14l3 2.5-3 2.5z" fill="currentColor"/>',
      undo: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
      cloud: '<path d="M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 18z"/>',
      bell: '<path d="M12 2a6 6 0 0 0-6 6c0 5-2 6-2 7h16s-2-1-2-7a6 6 0 0 0-6-6Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
      flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>',
      trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
      smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r=".8" fill="currentColor"/><circle cx="15" cy="10" r=".8" fill="currentColor"/>',
      dock: '<rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13" y="3.5" width="7.5" height="5.5" rx="2"/><rect x="13" y="11" width="7.5" height="9.5" rx="2"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="2"/>'
    };
    var dots = function(n) { var h = '<div class="ob-dots" aria-hidden="true">'; for (var i = 1; i <= 4; i++) h += '<i' + (i === n ? ' class="on"' : i < n ? ' class="done"' : '') + '></i>'; return h + '</div>'; };
    function mk(id, label, html) {
      var el = document.createElement('div'); el.className = 'sheet ob-sheet'; el.id = id; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
      el.innerHTML = '<div class="sheet-grip"></div>' + html;
      (welcomeSheet.parentNode || document.body).appendChild(el); return el;
    }
    /* when a step's sheet closes (button, backdrop or Escape) the next one opens */
    function watch(el, fn) {
      var mo = new MutationObserver(function() {
        if (el.classList.contains('open')) return;
        mo.disconnect();
        setTimeout(function() { if (!document.querySelector('.sheet.open')) fn(); }, 380);
      });
      mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    }

    /* 1. language: always asked, never guessed */
    var langSheet = mk('obLangSheet', 'Language', dots(1) + '<div class="ob-icon">' + SV(IC.globe) + '</div><h2 class="sheet-h ob-h no-i18n">Jazyk · Language</h2>' +
      '<div class="ob-langs no-i18n"><button type="button" data-l="sk"><span class="ob-flag">SK</span><b>Slovenčina</b></button><button type="button" data-l="en"><span class="ob-flag">EN</span><b>English</b></button></div>');
    var langMode = 'start';
    langSheet.addEventListener('click', function(e) {
      var b = e.target.closest('[data-l]'); if (!b) return;
      var l = b.dataset.l, change = l !== NS_I18N.lang();
      if (langMode === 'start') { var fresh = !g(WELCOME_KEY) && !loadUser(); sv(OB_KEY, fresh ? 'account' : (g(OB_KEY) && g(OB_KEY) !== 'lang' ? g(OB_KEY) : 'done')); }
      NS_I18N.set(l, true);
      if (change) { location.reload(); return; }
      closeSheets();
      if (langMode === 'start') setTimeout(start, 380);
    });
    function openLang(mode) {
      langMode = mode || 'start';
      langSheet.querySelector('.ob-dots').hidden = langMode !== 'start' || !!g(WELCOME_KEY) || !!loadUser();
      Array.prototype.forEach.call(langSheet.querySelectorAll('[data-l]'), function(b) { b.classList.toggle('on', NS_I18N.chosen() === b.dataset.l); });
      openSheet(langSheet);
    }

    /* 2. account: the existing welcome sheet (Google, username) */
    function stepAccount() { if (window.NotesinoMF && NotesinoMF.embedded) { stepEdu(); return; } sv(OB_KEY, 'account'); openWelcome(); watch(welcomeSheet, stepEdu); }

    /* 3. EduPage, skippable */
    var eduSheet = mk('obEduSheet', 'EduPage', dots(3) + '<div class="ob-icon">' + SV(IC.school) + '</div><h2 class="sheet-h ob-h">EduPage</h2>' +
      '<button class="btn" type="button" data-ob="edu">Connect EduPage</button><button class="btn btn-secondary" type="button" data-ob="skip">Skip</button>');
    eduSheet.addEventListener('click', function(e) {
      var b = e.target.closest('[data-ob]'); if (!b) return;
      if (b.dataset.ob === 'edu') { refreshEduSheet(); openSheet(ttEdupageSheet); watch(ttEdupageSheet, stepLook); }
      else closeSheets();
    });
    function stepEdu() { sv(OB_KEY, 'edu'); if (loadEduConn()) { stepLook(); return; } openSheet(eduSheet); watch(eduSheet, stepLook); }

    /* 4. the first look: light / dark / auto and an accent colour */
    var acc = Object.keys(AP_ACCENTS).slice(0, 8);
    var lookSheet = mk('obLookSheet', 'Your look', dots(4) + '<div class="ob-icon">' + SV(IC.palette) + '</div><h2 class="sheet-h ob-h">Your look</h2>' +
      '<div class="ob-themes"><button type="button" data-th="light">' + SV(IC.sun, 22) + '<span>Light</span></button><button type="button" data-th="dark">' + SV(IC.moon, 22) + '<span>Dark</span></button><button type="button" data-th="system">' + SV(IC.auto, 22) + '<span>Auto</span></button></div>' +
      '<div class="ob-accents">' + acc.map(function(k) { return '<button type="button" data-ac="' + k + '" aria-label="' + AP_ACCENTS[k].n + '" title="' + AP_ACCENTS[k].n + '" style="--c:' + AP_ACCENTS[k].c + '"></button>'; }).join('') + '</div>' +
      '<button class="btn" type="button" data-ob="done">Done</button>');
    function paintLook() {
      var a = ap();
      Array.prototype.forEach.call(lookSheet.querySelectorAll('[data-th]'), function(b) { b.classList.toggle('on', a.theme === b.dataset.th); });
      Array.prototype.forEach.call(lookSheet.querySelectorAll('[data-ac]'), function(b) { b.classList.toggle('on', (a.accent || 'violet') === b.dataset.ac); });
    }
    lookSheet.addEventListener('click', function(e) {
      var t = e.target.closest('[data-th]'), c = e.target.closest('[data-ac]'), d = e.target.closest('[data-ob="done"]');
      if (t) { ap().theme = t.dataset.th; apSave(); paintLook(); }
      if (c) { ap().accent = c.dataset.ac; apSave(); paintLook(); }
      if (d) closeSheets();
    });
    function stepLook() { sv(OB_KEY, 'look'); paintLook(); openSheet(lookSheet); watch(lookSheet, finish); }
    function finish() { sv(OB_KEY, 'done'); sv(WELCOME_KEY, '1'); sv(NEW_KEY, '1'); showToast('Ready'); }

    /* What's new: once after the update, and any time from Settings */
    var NEWS = [['trend', 'Grades with graphs: a red or green line for every subject, the limit to the next mark and “What do I need?”'], ['bell', 'Alerts from EduPage: substitutions, new grades, messages and an evening overview of tomorrow, with quiet hours'], ['lunch', 'Lunch: every menu shows its own soup and dish, menus with only soup are folded, no loose text above'], ['blocks', 'Dashboard: after school it shows the next school day and the closest test; tiles stay exactly where you put them'], ['palette', 'Subjects: full names and a different colour for each; the timetable without emoji'], ['globe', 'Everything in Slovak and English, with correct counts (1 deň, 2 dni, 5 dní)'], ['photo', 'Photos always load, the carousel never zooms by mistake, only the arrows move to the next photo, iPhone photo names look tidy'], ['cloud', 'Smaller fixes: the text bar closes with other windows, Materials named once, a bigger sync cloud'], ['megaphone', 'What\'s new: a clear megaphone button, and every earlier version to look back at']];
    /* every release's list, newest first; the chips switch between them */
    var RELEASES = [
      { v: '2.0', items: [['lock', 'No age question any more: sign-in, sync and EduPage work for everyone again'], ['lock', 'Safer EduPage sign-in: Orbit signs in rarely, reuses one login and never retries a refused password'], ['pointer', 'The privacy policy opens inside the app, with a way back'], ['school', 'Lunch: every dish shows once in each menu'], ['cloud', 'One sync cloud: the second one on Notes is gone'], ['blocks', 'Notes: the notebooks tab sits on the side panel’s edge, and the panel is slimmer'], ['gear', 'A full calculator right on the dashboard, in the calculator’s own look'], ['palette', 'A calmer dashboard: one card look, less text and no floating extras'], ['gear', 'One Orbit widget: on Android with Today and Calculator tabs; on iPhone it fills itself for its size, no parameter needed'], ['school', 'Lunch shows what you ordered on EduPage, with a switch to sign in or out']] },
      { v: '1.99', items: [['sparkle', 'Orbit: a new name and a friendly planet icon, in your colours'],['blocks', 'The Orbit menu sits on one even arch with room around every icon'],['cloud', 'A cloud icon on every page shows whether you are synced; hover it for the time'],['palette', 'Notes page: see-through glass (Solid, Glass or Clear) and text that stays readable'],['blocks', 'A calculator replaces the counter: full window, scientific keys, history and memory'],['gear', 'Dashboard editor: dropdowns for style, text and spacing, filters and search for elements'],['palette', 'Appearance in four groups: Look, Layout, Subjects and App'],['school', 'Apple Calendar: test the connection step by step and reconnect clearly'],['moon', 'Privacy: your choices at first sign-in, download your data'],['pointer', 'Easier on small screens: bigger tap targets, no text under 12 px, a dashboard without holes']] },
      { v: '1.95', items: [['blocks', 'New navigation: your profile floats in the corner and opens a ring of shortcuts; a liquid tab bar, jelly switches and a particle logo'], ['photo', 'Adding photos: + opens your phone\'s picker straight away, one list instead of two'], ['palette', 'One consistent look: the same corners, text sizes and spacing everywhere'], ['moon', 'Easier to read: stronger contrast, also in dark mode'], ['cloud', 'Clearer loading, empty and error screens'], ['blocks', 'Calmer motion; the phone\'s Reduce Motion setting is always respected'], ['globe', 'Reminder dates and EduPage notes in Slovak; no more "NaN" times'], ['sparkle', 'Smoother motion: windows open with depth, grade lines draw in, ticks pop, Undo shows its time left'], ['pointer', 'Tour, hints, pull to refresh: the app shows you around and answers every tap'], ['gear', 'Settings come alive: icons move, switches spring, highlights slide, a new colour spreads in a circle; with a mouse, dashboard tiles tilt in 3D']] },
      { v: '1.9', items: NEWS },
      { v: '1.81', items: [['globe', 'Slovak and English no longer mix; font and key names stay as they are'], ['bell', 'Your first reminder asks to allow alerts, so it can really ring'], ['blocks', 'Identical lessons in a row join into one block; after school the dashboard shows tomorrow'], ['trend', 'Grades: "What do I need?" works out the mark for your target average'], ['school', 'Tests show in the timetable with a tip when to start revising; homework says which lesson it is for']] },
      { v: '1.80', items: [['blocks', 'Notes: the whole width, + and / to add, a cleaner left panel with icons'], ['photo', 'Photos: new carousel, zoom and pan on computers, see what friends are looking at'], ['folder', 'Materials: your own coloured folders and keywords'], ['school', 'EduPage messages: tap links, open and print attachments'], ['lunch', 'Lunch: every dish of the menu, folded into tidy rows'], ['cloud', 'Calendars stay connected and refresh by themselves; the timetable fits your phone']] },
      { v: '1.75', items: [['lunch', 'School lunch: see the menu, order or sign off'], ['qr', 'Sign in to EduPage with a QR code'], ['school', 'EduPage sign-in fixed, re-login in one tap'], ['folder', 'Materials easier to find, add from device or camera'], ['sparkle', 'A clean start: everyone\'s notes were reset']] },
      { v: '1.7', items: [['folder', 'Materials: photos and PDFs per subject'], ['flag', 'Next test with days left and Study'], ['trend', 'Grade trends per subject'], ['palette', 'Six one-tap looks'], ['dock', 'Floating tab bar, icons only if you like'], ['smile', 'An emoji for every subject'], ['photo', 'Accent colour from your wallpaper']] },
      { v: '1.5', items: [['globe', 'Slovenčina & English'], ['pointer', 'Write together without interruptions'], ['photo', 'One button for photos'], ['download', 'Import from Notion'], ['blocks', 'Toggles, callouts, code and colours'], ['undo', 'Delete with Undo'], ['bell', 'Notifications on iPhone and computer'], ['cloud', 'Sync status in the top bar'], ['dock', 'Smoother dashboard dock']] }
    ];
    var newSheet = mk('obNewSheet', 'What\'s new', '<div class="ob-icon">' + SV(IC.megaphone) + '</div><h2 class="sheet-h ob-h" id="obNewTitle"></h2>' +
      '<div class="ob-vers" role="tablist" aria-label="Versions">' + RELEASES.map(function(r, k) { return '<button type="button" role="tab" class="ob-ver no-i18n" data-ver="' + k + '">' + r.v + (k === 0 ? '<i>●</i>' : '') + '</button>'; }).join('') + '</div>' +
      '<ul class="ob-news" id="obNewList"></ul><button class="btn" type="button" data-ob="ok">OK</button>');
    function showRelease(k) {
      var r = RELEASES[k] || RELEASES[0];
      var h = newSheet.querySelector('#obNewTitle'); h.textContent = NS_I18N.t('What\'s new in ' + r.v);
      newSheet.querySelector('#obNewList').innerHTML = r.items.map(function(n) { return '<li><span>' + SV(IC[n[0]] || IC.sparkle, 20) + '</span>' + n[1] + '</li>'; }).join('');
      newSheet.querySelectorAll('.ob-ver').forEach(function(b) { var on = +b.dataset.ver === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    }
    newSheet.addEventListener('click', function(e) {
      var vb = e.target.closest('.ob-ver'); if (vb) { showRelease(+vb.dataset.ver); return; }
      if (e.target.closest('[data-ob="ok"]')) closeSheets();
    });
    function openNews() { sv(NEW_KEY, '1'); showRelease(0); openSheet(newSheet); }

    function start() {
      if (!auto || document.querySelector('.sheet.open')) return;
      var step = g(OB_KEY), welcomed = !!g(WELCOME_KEY) || !!loadUser();
      if (!NS_I18N.chosen()) { openLang('start'); return; }
      if (step === 'account' || (!welcomed && step !== 'done')) { stepAccount(); return; }
      if (step === 'edu') { stepEdu(); return; }
      if (step === 'look') { stepLook(); return; }
      if (!g(NEW_KEY)) { openNews(); return; }
      if (!g(TOUR_KEY)) setTimeout(runTour, 700);
    }
    /* 1.91: a short tour of the four tabs, once per device: a spotlight walks across them */
    var TOUR_KEY = 'notesino_tour_v1';
    function runTour() {
      if (document.querySelector('.sheet.open') || document.querySelector('.ns-tour')) return;
      var bar = Array.prototype.find.call(document.querySelectorAll('.tabs-bottom, .tabs-top'), function(t) { return t.getBoundingClientRect().width > 0; }); if (!bar) return;
      var tourEl = function(k) { return k.charAt(0) === '#' ? document.querySelector(k) : bar.querySelector('[data-tab="' + k + '"]'); };
      var STEPS = [['board', 'Notes', 'Notebooks and materials for every subject'], ['timetable', 'Timetable', 'Week A and B, with substitutions from EduPage'], ['today', 'Dashboard', 'What is on today and your next test'], ['reminders', 'Reminders', 'Reminders, homework and tests in one list'], ['#orbBtn', 'You', 'Your profile, settings and more']]
        .filter(function(x) { var t = tourEl(x[0]); return t && t.getBoundingClientRect().width > 0; });
      if (!STEPS.length) return; sv(TOUR_KEY, '1');
      var ov = document.createElement('div'); ov.className = 'ns-tour'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', NS_I18N.t('Quick tour'));
      ov.innerHTML = '<div class="ns-tour-spot"></div><div class="ns-tour-tip"><b></b><span></span><div class="ns-tour-row"><div class="ns-tour-dots">' + STEPS.map(function() { return '<i></i>'; }).join('') + '</div><button type="button" class="ns-tour-skip"></button><button type="button" class="btn ns-tour-next"></button></div></div>';
      document.body.appendChild(ov);
      var i = 0, spot = ov.querySelector('.ns-tour-spot'), tip = ov.querySelector('.ns-tour-tip');
      ov.querySelector('.ns-tour-skip').textContent = NS_I18N.t('Skip');
      function show() {
        var st = STEPS[i], r = tourEl(st[0]).getBoundingClientRect(), pad = 6;
        spot.style.left = (r.left - pad) + 'px'; spot.style.top = (r.top - pad) + 'px'; spot.style.width = (r.width + 2 * pad) + 'px'; spot.style.height = (r.height + 2 * pad) + 'px';
        tip.querySelector('b').textContent = NS_I18N.t(st[1]); tip.querySelector('span').textContent = NS_I18N.t(st[2]);
        var below = r.top < window.innerHeight / 2; tip.style.top = below ? (r.bottom + 16) + 'px' : ''; tip.style.bottom = below ? '' : (window.innerHeight - r.top + 16) + 'px';
        ov.querySelectorAll('.ns-tour-dots i').forEach(function(d, k) { d.classList.toggle('on', k === i); });
        ov.querySelector('.ns-tour-next').textContent = NS_I18N.t(i === STEPS.length - 1 ? 'Done' : 'Next');
      }
      function end() { ov.classList.add('out'); setTimeout(function() { ov.remove(); }, 260); }
      ov.querySelector('.ns-tour-next').addEventListener('click', function() { if (++i >= STEPS.length) end(); else show(); });
      ov.querySelector('.ns-tour-skip').addEventListener('click', end);
      ov.addEventListener('keydown', function(e) { if (e.key === 'Escape') end(); });
      show(); setTimeout(function() { ov.querySelector('.ns-tour-next').focus(); }, 50);
    }
    window.NotesinoOnboard = { start: start, lang: function() { openLang('settings'); }, news: openNews, tour: runTour };
    var newsTb = document.getElementById('newsBtn'); if (newsTb) newsTb.addEventListener('click', openNews);

    /* Settings: a small "What's new" icon next to Close */
    var setRow = document.querySelector('#settingsSheet .sheet-title-row');
    if (setRow) {
      var nb = document.createElement('button'); nb.type = 'button'; nb.className = 'sheet-x set-news'; nb.setAttribute('aria-label', 'What\'s new'); nb.title = 'What\'s new'; nb.innerHTML = SV(IC.megaphone, 20);
      nb.addEventListener('click', openNews); setRow.insertBefore(nb, setRow.querySelector('.sheet-x'));
    }

    /* 2.0: the old Notes sync cloud is gone; the one cloud in the top bar (nsCloud) covers shared notebooks too */
    window.addEventListener('online', function() { if (window.nsCloudUpdate) window.nsCloudUpdate(); });
    window.addEventListener('offline', function() { if (window.nsCloudUpdate) window.nsCloudUpdate(); });
  })();
})();
