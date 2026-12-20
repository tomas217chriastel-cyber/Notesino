/** Live sharing of notebook pages and blocks, mouse pointers on a page, and notebook search / Today tile.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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
