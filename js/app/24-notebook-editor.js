/** The notebook page editor: blocks, slash menu, popovers, block dragging, the floating toolbar, editor events and photos in pages.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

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

