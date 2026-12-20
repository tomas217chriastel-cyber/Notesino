/** Saving to localStorage, undo/redo and autosave snapshots.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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

