/** Materials: photos and PDFs per subject, in coloured folders.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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
    if (!phRelay()) showToast('Saved on this device. Sign in with Multiflow to back them up.');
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

