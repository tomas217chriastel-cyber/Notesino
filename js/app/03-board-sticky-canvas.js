/** Sticky Canvas: the note-card-sized drawing area on the board.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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

