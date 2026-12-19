/* 1.75: a clean start. Every notebook and all materials made before 1.75 are
   removed from this device once (the relay removes its copies too). Kept: the
   timetable, reminders, settings and look, your account, friends and EduPage. */
(function() {
  var FLAG = 'notesino_wipe_v175';
  try {
    if (localStorage.getItem(FLAG)) return;
    var get = function(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    var cur = get('claude_workspace_v2') || {}, keepTt = cur.timetable ? cur : null;
    var drop = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      if (k.indexOf('claude_workspace_board_') === 0) { if (!keepTt) { var st = get(k); if (st && st.timetable) keepTt = st; } drop.push(k); }
      else if (k.indexOf('notesino_live_synced_') === 0 || k.indexOf('notesino-backup-') === 0) drop.push(k);
    }
    ['claude_workspace_snapshots_v1', 'notesino_precloud_backup_v1', 'notesino_nb_lastpage_v1', 'notesino_nb_open_v1', 'notesino_photo_delq_v1',
     'notesino_share_sent_v1', 'notesino_pending_room_v1', 'notesino_pending_rooms_v1', 'notesino_xf_nb_open_v1'].forEach(function(k) { drop.push(k); });
    var src = keepTt || {}, fresh = { pages: [], blocks: [], nbMigrated: true, notes: [], stickyCanvases: [], textLines: [], tables: [], checklists: [], images: [], videos: [], folders: [] };
    ['timetable', 'termSettings', 'activeSubjectId'].forEach(function(k) { if (src[k] !== undefined) fresh[k] = src[k]; });
    if (Array.isArray(src.subjects)) fresh.subjects = src.subjects.map(function(x) { return { id: x.id, name: x.name, color: x.color, note: '', quickNote: '' }; });
    var name = 'My notes'; try { if (window.NS_I18N) name = NS_I18N.t('My notes'); } catch (e) {}
    drop.forEach(function(k) { try { localStorage.removeItem(k); } catch (e) {} });
    localStorage.setItem('claude_workspace_v2', JSON.stringify(fresh));
    localStorage.setItem('claude_workspace_boards_v1', JSON.stringify({ boards: [{ id: 'nb175', name: name }], activeBoardId: 'nb175' }));
    /* sync: forget what we knew about the old notebook documents */
    ['notesino_sync_meta_v1', 'notesino_sync_mod_v1'].forEach(function(mk) {
      var m = get(mk); if (!m || typeof m !== 'object') return;
      Object.keys(m).forEach(function(k) { if (k === 'manifest' || k.indexOf('board:') === 0) delete m[k]; });
      localStorage.setItem(mk, JSON.stringify(m));
    });
    try { if (window.indexedDB) indexedDB.deleteDatabase('notesino-photos'); } catch (e) {}
    localStorage.setItem(FLAG, String(Date.now()));
  } catch (e) {}
})();
