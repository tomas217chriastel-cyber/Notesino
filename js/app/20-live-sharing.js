/** Live shared boards: creating/joining/leaving, cursors, background live notebooks, sharing with friends.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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
    if (!u) throw new Error('Sign in with Multiflow first.');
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
      p('Sign in with Multiflow, add friends by their username, then choose here what each of them can do with this notebook.');
      var si = document.createElement('button'); si.className = 'share-mini-btn primary'; si.style.cssText = 'width:100%;padding:12px'; si.textContent = 'Sign in with Multiflow';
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

