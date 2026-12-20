/** Multiple named boards and a lesson's notebook.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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

