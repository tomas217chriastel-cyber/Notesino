/** Account sync: the same account on every device.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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

