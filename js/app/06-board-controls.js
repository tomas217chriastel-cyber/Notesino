/** Board chrome: zoom control, the + menu, workspace export/import, keyboard shortcuts and their help panel, the modal focus trap, subject notes.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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
    addMenu.classList.toggle('open', !wasOpen);
  });

  var moreMenuBtn = document.getElementById('moreMenuBtn');
  var moreMenu = document.getElementById('moreMenu');
  moreMenuBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    var wasOpen = moreMenu.classList.contains('open');
    addMenu.classList.remove('open');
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
      { keys: [isMac ? '⌘' : 'Ctrl', 'K'], desc: 'Search everything' },
      { keys: [isMac ? '⌘' : 'Ctrl', 'B'], desc: 'Bold' },
      { keys: ['/'], desc: 'Add a heading, list, table or photo' },
      { keys: ['Esc'], desc: 'Close a menu or panel' },
      { keys: ['?'], desc: 'Show this shortcuts panel' }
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

  /* sheets: closing one gives the focus back to the button that opened it */
  var focusOutside = null;
  document.addEventListener('focusin', function(e) { if (e.target && e.target.closest && !e.target.closest('.sheet')) focusOutside = e.target; });
  document.addEventListener('sheetclose', function() {
    setTimeout(function() {
      var a = document.activeElement;
      if (document.querySelector('.sheet.open') || (a && a !== document.body && !a.closest('.sheet'))) return;
      if (focusOutside && focusOutside.isConnected && focusOutside.matches('button, a, summary')) focusOutside.focus({ preventScroll: true });
    }, 0);
  });

  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab') return;
    var openOverlay = document.querySelector('.subject-modal-overlay.show'), openSheetEl = openOverlay ? null : document.querySelector('.sheet.open');
    if (!openOverlay && !openSheetEl) return;
    var calcOpen = document.getElementById('calcWin'); if (calcOpen && calcOpen.classList.contains('open')) return; /* keeps its own focus */
    var box = openSheetEl || openOverlay.querySelector('[role="dialog"]') || openOverlay.firstElementChild;
    if (openSheetEl && !box.contains(document.activeElement)) { var f0 = getFocusableIn(box)[0]; if (f0) { e.preventDefault(); f0.focus(); } return; }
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

