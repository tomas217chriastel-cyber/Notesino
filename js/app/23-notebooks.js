/** Notebooks: page data, clean HTML, converting old boards, one notebook per subject, the view and the notebook organiser (folders, pins, colours).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ===================== Notebooks =====================
     The Notes tab is a set of notebooks (one per timetable subject, made for
     you, plus your own). A notebook is a "board" underneath, so saving,
     account sync and live sharing work per notebook as before. Each notebook
     holds pages, and each page is a column of blocks you read top to bottom:
     title, heading, text, checklist, table, photos and divider. Blocks are
     stored one by one (page id + order), so on a shared notebook two people
     can write in different blocks of the same page at the same time. */
  var NB = { pages: [], blocks: [], pageId: null, ready: false, loadedFor: null, focusId: null, pending: {}, typedSince: {}, peersAt: {}, legacy: null };
  var NB_FONTS = { clean: { label: 'Clean', css: 'var(--nb-sans)' }, book: { label: 'Book', css: "'Lora', Georgia, serif", gf: 'Lora:wght@400;600' }, hand: { label: 'Handwritten', css: "'Caveat', 'Comic Sans MS', cursive", gf: 'Caveat:wght@500;700' }, mono: { label: 'Mono', css: "'JetBrains Mono', ui-monospace, monospace", gf: 'JetBrains+Mono:wght@400;600' } };
  var NB_SIZES = { s: { label: 'Small', px: 14 }, m: { label: 'Text', px: 16 }, l: { label: 'Large', px: 19 }, xl: { label: 'Huge', px: 23 } };
  var NB_LAST_KEY = 'notesino_nb_lastpage_v1';
  var NB_TYPES = [
    { t: 'text', label: 'Text', hint: 'Plain writing', key: 't' },
    { t: 'h1', label: 'Title', hint: 'Big section title', key: 'h' },
    { t: 'h2', label: 'Heading', hint: 'Smaller heading', key: 'hh' },
    { t: 'todo', label: 'Checklist', hint: 'Tasks to tick', key: 'c' },
    { t: 'bullets', label: 'List', hint: 'Bulleted list', key: 'l' },
    { t: 'table', label: 'Table', hint: 'Rows and columns', key: 'tab' },
    { t: 'photos', label: 'Photos', hint: 'Photos of notes or the board', key: 'p' },
    { t: 'hr', label: 'Divider', hint: 'A line between parts', key: 'd' },
    { t: 'h3', label: 'Small heading', hint: 'Third-level heading', key: 'hhh' },
    { t: 'numbered', label: 'Numbered list', hint: '1. 2. 3.', key: 'n' },
    { t: 'quote', label: 'Quote', hint: 'A quoted line', key: 'q' },
    { t: 'callout', label: 'Callout', hint: 'A box with an emoji', key: 'co' },
    { t: 'toggle', label: 'Toggle', hint: 'A part that opens and closes', key: 'tg' },
    { t: 'code', label: 'Code', hint: 'Monospace text', key: 'code' }
  ];
  /* blocks that are one piece of formatted text */
  var NB_TEXTY = /^(text|h1|h2|h3|bullets|numbered|quote|code|callout)$/;
  function nbTexty(t) { return NB_TEXTY.test(t); }
  var NB_CALLOUT_EMO = ['💡', '📌', '⚠️', '✅', '❗', '📝', 'ℹ️'];
  var NB_CO_COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  var nbTgOpen = {};

  function nbBoardIdNow() {
    if (boardsManifest) return boardsManifest.activeBoardId;
    try { return (JSON.parse(localStorage.getItem(BOARDS_KEY) || '{}') || {}).activeBoardId || 'default'; } catch (e) { return 'default'; }
  }
  function nbId(prefix) { return (prefix || 'b') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  /* same order on every device: two people adding at the same spot get the same number, so the id breaks the tie */
  function nbOrder(a, b) { return ((a.o || 0) - (b.o || 0)) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0); }
  function nbSortedPages() { return NB.pages.slice().sort(nbOrder); }
  function nbPageBlocks(pid) { return NB.blocks.filter(function(b) { return b.pg === pid; }).sort(nbOrder); }
  function nbBlock(id) { for (var i = 0; i < NB.blocks.length; i++) if (NB.blocks[i].id === id) return NB.blocks[i]; return null; }
  function nbPage(id) { for (var i = 0; i < NB.pages.length; i++) if (NB.pages[i].id === id) return NB.pages[i]; return null; }
  function nbOrderAfter(pid, afterId) {
    var list = nbPageBlocks(pid);
    if (!afterId) return list.length ? list[0].o - 1 : 1;
    var i = list.findIndex(function(b) { return b.id === afterId; });
    if (i < 0 || i === list.length - 1) return (list.length ? list[list.length - 1].o : 0) + 1;
    return (list[i].o + list[i + 1].o) / 2;
  }

  /* ----- clean HTML (other people's text is shown, so only harmless markup stays) ----- */
  var NB_OK_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, MARK: 1, BR: 1, DIV: 1, P: 1, UL: 1, OL: 1, LI: 1, SPAN: 1, SUB: 1, SUP: 1, CODE: 1, A: 1 };
  function nbClean(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function(n) {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1) { n.remove(); return; }
        if (n.tagName === 'FONT' && n.getAttribute('color')) { var sp = document.createElement('span'); sp.setAttribute('style', 'color: ' + n.getAttribute('color')); while (n.firstChild) sp.appendChild(n.firstChild); n.parentNode.replaceChild(sp, n); n = sp; }
        if (!NB_OK_TAGS[n.tagName]) {
          if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|svg|SVG|IMG|VIDEO|AUDIO|LINK|META)$/.test(n.tagName)) { n.remove(); return; }
          walk(n); while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); return;
        }
        Array.prototype.slice.call(n.attributes).forEach(function(a) {
          var name = a.name.toLowerCase();
          if (n.tagName === 'A' && name === 'href' && /^https?:\/\//i.test(a.value)) return;
          if (name === 'style') {
            var bg = /background(?:-color)?\s*:\s*(rgb\([\d,\s]+\)|#[0-9a-f]{3,8}|[a-z]+)/i.exec(a.value);
            var fg = /(?:^|;|\s)color\s*:\s*(rgb\([\d,\s]+\)|#[0-9a-f]{3,8}|[a-z]+)/i.exec(a.value);
            var st = [];
            if (bg && !/transparent|initial|inherit/i.test(bg[1])) st.push('background-color: ' + bg[1]);
            if (fg && !/transparent|initial|inherit|currentcolor/i.test(fg[1])) st.push('color: ' + fg[1]);
            if (st.length) { n.setAttribute('style', st.join('; ')); return; }
          }
          n.removeAttribute(a.name);
        });
        if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
        walk(n);
      });
    })(tpl.content);
    return tpl.innerHTML;
  }
  function nbPlain(html) { var d = document.createElement('div'); d.innerHTML = nbClean(html); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }

  /* ----- turning an old free-form board into a first page, in reading order ----- */
  function nbArr(x) { return Array.isArray(x) ? x : []; }
  function nbTableRows(it) {
    var grid = Array.isArray(it.grid) && it.grid.length ? it.grid : Array.isArray(it.rows) ? it.rows : Array.isArray(it.cells) ? it.cells : [];
    var rows = grid.map(function(r) { return nbArr(r).map(function(c) { return nbClean(typeof c === 'string' ? c : (c && (c.html || c.text)) || ''); }); }).filter(function(r) { return r.length; });
    if (!rows.length) {
      var nr = Math.max(1, Math.min(30, parseInt(it.rows, 10) || 3)), nc = Math.max(1, Math.min(8, parseInt(it.cols, 10) || 3));
      for (var i = 0; i < nr; i++) rows.push(new Array(nc).fill(''));
    }
    var width = rows.reduce(function(m, r) { return Math.max(m, r.length); }, 1);
    return rows.map(function(r) { while (r.length < width) r.push(''); return r; });
  }
  function nbMigrate(state, boardId) {
    var items = [];
    var add = function(list, kind) { nbArr(list).forEach(function(it) { if (it && typeof it === 'object') items.push({ k: kind, it: it, y: +it.y || 0, x: +it.x || 0 }); }); };
    add(state.textLines, 'line'); add(state.notes, 'note'); add(state.checklists, 'check'); add(state.tables, 'table');
    add(state.images, 'image'); add(state.folders, 'folder'); add(state.stickyCanvases, 'sticky');
    if (!items.length) return null;
    items.sort(function(a, b) { return Math.abs(a.y - b.y) < 60 ? a.x - b.x : a.y - b.y; });
    var pid = 'mp_' + boardId, blocks = [], o = 1, loose = [];
    var push = function(b, src) { b.id = 'm_' + String(src.linkId || (boardId + '_' + o)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60); b.pg = pid; b.o = o++; blocks.push(b); };
    items.forEach(function(e) {
      var it = e.it;
      try {
        if (e.k === 'line') { var t = nbPlain(it.html || it.text || ''); if (t) push({ t: 'h2', html: nbClean(it.html || t) }, it); }
        else if (e.k === 'note') { var h = typeof it.html === 'string' ? it.html : ''; if (nbPlain(h)) push({ t: 'text', html: nbClean(h) }, it); }
        else if (e.k === 'check') {
          var its = nbArr(it.items).map(function(x) { x = x || {}; return { id: nbId('i'), html: nbClean(x.html || x.text || ''), done: !!(x.done || x.checked) }; }).filter(function(x) { return nbPlain(x.html); });
          if (its.length) push({ t: 'todo', items: its }, it);
        } else if (e.k === 'table') {
          var rows = nbTableRows(it);
          if (rows.some(function(r) { return r.some(function(c) { return nbPlain(c); }); })) push({ t: 'table', rows: rows }, it);
        } else if (e.k === 'image' && it.ph) loose.push({ id: it.ph, name: 'Photo', at: Date.now() });
        else if (e.k === 'folder' && nbArr(it.photos).length) push({ t: 'photos', name: String(it.name || 'Photos'), sort: it.sort || 'az', photos: nbArr(it.photos).filter(function(p) { return p && p.id; }) }, it);
      } catch (err) { if (window.console) console.warn('Orbit: could not move one item into the page', err); }
    });
    if (loose.length) push({ t: 'photos', name: 'Photos', sort: 'new', photos: loose }, { linkId: boardId + '_loose' });
    if (!blocks.length) return null;
    return { pages: [{ id: pid, title: 'Notes', o: 1 }], blocks: blocks };
  }
  /* old pictures saved inside the board (data URLs) move into the photo store */
  function nbAdoptDataImages(list) {
    var imgs = (list || []).filter(function(i) { return i && !i.ph && /^data:image\//.test(i.src || ''); });
    if (!imgs.length) return;
    (async function() {
      var photos = [];
      for (var i = 0; i < imgs.length; i++) {
        try {
          var blob = await (await fetch(imgs[i].src)).blob();
          var prep = await phPrepare(blob), id = phNewId();
          await phPut({ id: id, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: '' });
          photos.push({ id: id, name: 'Picture ' + (i + 1), at: Date.now(), w: prep.w, h: prep.h });
        } catch (e) {}
      }
      if (!photos.length || !NB.pages.length) return;
      var pid = nbSortedPages()[0].id;
      NB.blocks.push({ id: 'm_pics_' + nbBoardIdNow(), pg: pid, o: nbOrderAfter(pid, null) + 0, t: 'photos', name: 'Pictures', sort: 'az', photos: photos });
      NB.legacyDataImagesAdopted = true;
      nbRenderPage(); saveWorkspace(); phFlush();
    })();
  }

  /* applyState hands each board's saved state here */
  function nbLoad(state) {
    var bid = nbBoardIdNow();
    NB.legacy = { notes: state.notes, stickyCanvases: state.stickyCanvases, textLines: state.textLines, tables: state.tables, checklists: state.checklists, images: state.images, videos: state.videos, folders: state.folders };
    NB.pages = Array.isArray(state.pages) ? state.pages.filter(function(p) { return p && p.id; }) : [];
    NB.blocks = Array.isArray(state.blocks) ? state.blocks.filter(function(b) { return b && b.id && b.pg; }) : [];
    if (!NB.pages.length && !state.nbMigrated) {
      try {
        var m = nbMigrate(state, bid);
        if (m) { NB.pages = m.pages; NB.blocks = m.blocks; }
        if (!state.pages) nbAdoptDataImages(state.images);
      } catch (err) { if (window.console) console.warn('Orbit: could not turn this board into a page', err); NB.pages = []; NB.blocks = []; }
    }
    /* anything malformed is dropped from view, never allowed to stop the app */
    NB.blocks = NB.blocks.filter(function(b) {
      if (b.t === 'table') { b.rows = nbArr(b.rows).map(nbArr); if (!b.rows.length) b.rows = [['', ''], ['', '']]; }
      if (b.t === 'todo') b.items = nbArr(b.items).filter(function(i) { return i && typeof i === 'object'; });
      if (b.t === 'photos') b.photos = nbArr(b.photos).filter(function(p) { return p && p.id; });
      return typeof b.t === 'string';
    });
    NB.migrated = true;
    NB.loadedFor = bid;
    var last = syncLoad(NB_LAST_KEY)[bid];
    NB.pageId = last && nbPage(last) ? last : (nbSortedPages()[0] || {}).id || null;
    if (NB.ready) nbRender();
  }
  function nbCollect(st) {
    var L = NB.legacy || {};
    st.notes = L.notes || []; st.stickyCanvases = L.stickyCanvases || []; st.textLines = L.textLines || []; st.tables = L.tables || [];
    st.checklists = L.checklists || []; st.images = L.images || []; st.videos = L.videos || []; st.folders = L.folders || [];
    st.pages = NB.pages; st.blocks = NB.blocks; st.nbMigrated = true;
    return st;
  }
  function nbEnsurePage() {
    if (NB.pages.length) return;
    var b = activeBoard();
    if (b && b.kind === 'materials') return; // subjects appear when something is filed there
    if (b && b.room && !(live.status === 'on' && live.boardId === b.id && live.you)) return; // a shared notebook brings its own pages
    var bid = nbBoardIdNow(), pid = 'p_' + bid + '_1';
    NB.pages.push({ id: pid, title: b && b.subject ? b.name : ((window.NS_I18N && NS_I18N.lang && NS_I18N.lang() === 'sk') ? 'Prvá strana' : 'First page'), o: 1 });
    NB.blocks.push({ id: 'b_' + bid + '_1', pg: pid, o: 1, t: 'text', html: '' });
    NB.pageId = pid;
    saveWorkspace();
  }

  /* ----- one notebook per timetable subject ----- */
  function nbSlug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); }
  function nbTimetableSubjects() {
    var seen = {}, out = [];
    [timetable.cells, timetable.cellsB].forEach(function(m) {
      Object.keys(m || {}).forEach(function(k) {
        var e = m[k]; if (!e || e.free) return;
        var n = ttPlainText(e.subject || '').trim();
        if (n && n.length > 1 && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); }
      });
    });
    return out.sort(function(a, b) { return a.localeCompare(b); });
  }
  function nbHidden() { return Array.isArray(settings.nbHidden) ? settings.nbHidden : []; }
  function nbColorFor(b) {
    if (b && b.color) return b.color;
    var c = b && (b.subject ? subjectColor(b.subject) : '');
    return c || '#e6dcff';
  }

  /* ----- the view ----- */
  var nbEl = document.createElement('div');
  nbEl.className = 'nbk';
  var NB_TEXT_COLORS = [['#d44c47', 'Red'], ['#d9730d', 'Orange'], ['#448361', 'Green'], ['#337ea9', 'Blue'], ['#9065b0', 'Purple'], ['#787774', 'Gray']];
  var NB_MARKS = [['#fef08a', 'Yellow'], ['#bbf7d0', 'Green'], ['#bfdbfe', 'Blue'], ['#fbcfe8', 'Pink'], ['#fed7aa', 'Orange'], ['#ddd6fe', 'Violet']];
  function nbMarkColor() { var c = ''; try { c = localStorage.getItem('notesino_mark_color_v1') || ''; } catch (e) {} return NB_MARKS.some(function(m) { return m[0] === c; }) ? c : NB_MARKS[0][0]; }
  function nbHexRgb(h) { return 'rgb(' + parseInt(h.slice(1, 3), 16) + ', ' + parseInt(h.slice(3, 5), 16) + ', ' + parseInt(h.slice(5, 7), 16) + ')'; }
  nbEl.innerHTML =
    '<aside class="nb-side" id="nbSide" aria-label="Notebooks"><div class="nb-side-head"><b>Notebooks</b><span class="nb-side-acts"><button type="button" class="nb-icon" id="nbImportBtn" aria-label="Import from Notion" title="Import from Notion"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg></button><button type="button" class="nb-icon" id="nbNewFolderBtn" aria-label="New folder" title="New folder"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/></svg></button><button type="button" class="nb-icon" id="nbNewBookBtn" aria-label="New notebook" title="New notebook"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M11.5 9v6M8.5 12h6"/></svg></button><button type="button" class="nb-icon nb-side-close" aria-label="Close">&times;</button></span></div>' +
    '<nav class="nb-books" id="nbBooks"></nav><button type="button" class="nb-newbook" id="nbNewBook" hidden>+ New notebook</button></aside>' +
    '<div class="nb-scrim" id="nbScrim"></div>' +
    /* 2.0: the notebooks button is a tab docked to the panel's edge (it used to float in the page) */
    '<button type="button" class="nb-dock" id="nbCrumb" aria-controls="nbSide" aria-expanded="true" aria-label="Hide notebooks" title="Hide notebooks"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15"/><path class="nb-dock-ch" d="M15.5 10l-2 2 2 2"/></svg></button>' +
    '<main class="nb-main" id="nbMain"><div class="nb-paper" id="nbPaper">' +
      '<div class="nb-pagehead"><div class="nb-where"><span class="nb-dot"></span><span class="nb-crumb-path"></span><span class="nb-crumb-name"></span></div>' +
      '<span class="nb-peers" id="nbPeers"></span><button type="button" class="nb-icon nb-mat-btn" id="nbMatBtn" aria-label="Materials" title="Materials"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></button><button type="button" class="nb-icon nb-aa" id="nbAa" aria-label="Font and size" title="Font and size">Aa</button><button type="button" class="nb-icon" id="nbPageMenuBtn" aria-label="Page options" title="Page options"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button></div>' +
      '<h1 class="nb-title" id="nbTitle" contenteditable="true" spellcheck="true" data-ph="Untitled page"></h1>' +
      '<div class="nb-blocks" id="nbBlocks"></div>' +
      '<button type="button" class="nb-addrow" id="nbAddRow"><span>+</span> Add a block <em>or type / in an empty line</em></button>' +
      '<div class="nb-pager" id="nbPager"></div>' +
    '</div></main>' +
    '<div class="nb-pop" id="nbSlash" hidden role="listbox" aria-label="Add a block"></div>' +
    '<div class="nb-pop nb-menu" id="nbMenu" hidden role="menu"></div>' +
    '<div class="nb-pop nb-aa-pop" id="nbAaPop" hidden></div>' +
    '<div class="nb-fmt" id="nbFmt" hidden role="toolbar" aria-label="Formatting"><div class="nb-fmt-main">' +
      '<button type="button" class="nb-fmt-type" data-f="type" aria-label="Block type" title="Block type" aria-haspopup="true"><span class="nb-fmt-type-l">Text</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><span class="sep"></span>' +
      '<button type="button" data-f="bold" aria-label="Bold" title="Bold"><b>B</b></button><button type="button" data-f="italic" aria-label="Italic" title="Italic"><i>I</i></button><button type="button" data-f="underline" aria-label="Underline" title="Underline"><u>U</u></button><span class="sep"></span>' +
      '<span class="nb-mark-grp"><button type="button" data-f="mark" aria-label="Highlight" title="Highlight">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5l5 5L10 19l-5.5.5.5-5.5z"/><path d="M4 21.5h16" class="nb-mark-bar" stroke-width="3"/></svg>' + '</button><button type="button" class="nb-mark-pick" data-f="markpick" aria-label="Highlight colour" title="Highlight colour"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></span><span class="sep"></span>' +
      '<button type="button" class="nb-fmt-aa" data-f="aa" aria-label="Font and size" title="Font and size">Aa</button></div>' +
      '<div class="nb-fmt-pal" role="group" aria-label="Highlight colour"><button type="button" data-f="palback" aria-label="Back" title="Back"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>' + NB_MARKS.map(function(m) { return '<button type="button" class="nb-mk" data-f="mk" data-c="' + m[0] + '" aria-label="' + m[1] + '" title="' + m[1] + '"><span style="background:' + m[0] + '"></span></button>'; }).join('') + '<button type="button" class="nb-mk nb-mk-none" data-f="mk" data-c="none" aria-label="Remove highlight" title="Remove highlight"><span></span></button><span class="sep"></span>' + NB_TEXT_COLORS.map(function(m) { return '<button type="button" class="nb-tc" data-f="tc" data-c="' + m[0] + '" aria-label="' + m[1] + ' text" title="' + m[1] + ' text"><b style="color:' + m[0] + '">A</b></button>'; }).join('') + '<button type="button" class="nb-tc" data-f="tc" data-c="none" aria-label="Normal text colour" title="Normal text colour"><b>A</b></button></div></div>';
  /* 1.99 Readable text on any page: a colour with too little contrast against the page (white on white,
     black on dark) gets a thin automatic halo. The saved colour never changes. */
  function nbLum(c) { var m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(c); if (!m) return null; var f = function(v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(+m[1]) + .7152 * f(+m[2]) + .0722 * f(+m[3]); }
  var nbHaloT = 0;
  function nbHalo() {
    clearTimeout(nbHaloT); nbHaloT = setTimeout(function() {
      if (!nbBlocksEl) return; var dark = document.documentElement.getAttribute('data-theme') === 'dark', glass = document.body.getAttribute('data-nbglass') || 'glass';
      /* the page under the text: light or dark theme; a clear page lets the wallpaper through, so there we judge both ways */
      var back = dark ? .02 : .8;
      Array.prototype.forEach.call(nbBlocksEl.querySelectorAll('[style*="color"], font[color], mark, span'), function(e) {
        var l = nbLum(getComputedStyle(e).color); if (l == null) return;
        var ratio = (Math.max(l, back) + .05) / (Math.min(l, back) + .05);
        var bad = ratio < 3 || (glass === 'clear' && ratio < 4.5);
        e.classList.toggle('nb-halo', bad); e.classList.toggle('nb-halo-d', bad && l > .5);
      });
    }, 250);
  }
  window.addEventListener('input', function(e) { if (e.target && e.target.closest && e.target.closest('#nbBlocks')) nbHalo(); }, true);
  var nbBooks, nbBlocksEl, nbTitleEl, nbSlashEl, nbMenuEl, nbFmtEl, nbAaPop;
  function nbInitView() {
    if (NB.ready) return;
    document.getElementById('sub-board').appendChild(nbEl);
    nbBooks = nbEl.querySelector('#nbBooks'); nbBlocksEl = nbEl.querySelector('#nbBlocks'); nbTitleEl = nbEl.querySelector('#nbTitle');
    nbSlashEl = nbEl.querySelector('#nbSlash'); nbMenuEl = nbEl.querySelector('#nbMenu'); nbFmtEl = nbEl.querySelector('#nbFmt'); nbAaPop = nbEl.querySelector('#nbAaPop');
    document.body.classList.add('nb-on');
    NB.ready = true;
    nbWire();
  }
  function nbRender() { if (!NB.ready || !boardsManifest) return; nbEnsurePage(); nbRenderSide(); nbRenderPage(); if (window.NotesinoPaintViews) window.NotesinoPaintViews(); }
  window.NotesinoNbRefresh = nbRender;

  /* ----- the notebook organiser: folders (as deep as you like), pinned notebooks, colours ----- */
  var NB_OPEN_KEY = 'notesino_nb_open_v1';
  var NB_COLORS = ['#c4b5fd', '#93c5fd', '#86efac', '#fde68a', '#fdba74', '#fca5a5', '#f9a8d4', '#5eead4', '#a5b4fc', '#cbd5e1', '#d9f99d', '#e6dcff'];
  var NB_I = {
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    chev: '<path d="M9 6l6 6-6 6"/>', pin: '<path d="M9 4h6l-1 5 3 3H7l3-3zM12 15v5"/>', more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>'
  };
  function nbIco(k, sz) { return '<svg viewBox="0 0 24 24" width="' + (sz || 16) + '" height="' + (sz || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NB_I[k] + '</svg>'; }
  function nbFolders() { if (!Array.isArray(boardsManifest.folders)) boardsManifest.folders = []; return boardsManifest.folders; }
  function nbFolder(id) { return nbFolders().filter(function(f) { return f.id === id; })[0] || null; }
  function nbFolderPath(id) { var out = [], guard = 0, f = nbFolder(id); while (f && guard++ < 20) { out.unshift(f); f = nbFolder(f.parent); } return out; }
  function nbOpenState() { try { return JSON.parse(localStorage.getItem(NB_OPEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function nbSetOpen(id, on) { var o = nbOpenState(); if (on) o[id] = 1; else delete o[id]; try { localStorage.setItem(NB_OPEN_KEY, JSON.stringify(o)); } catch (e) {} }
  var nbEditing = null; // { kind: 'folder'|'book'|'newfolder'|'newbook'|'page', id, parent }
  /* 1.80: icons for notebooks, folders and pages, like Notion: in the accent colour, white or black */
  var NB_ICON_SET = {
    book: '<path d="M5 4.5h10.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h10.5"/>',
    file: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4M9.5 12.5h5M9.5 16h5"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    video: '<rect x="3.5" y="6" width="12" height="12" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/>',
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M4.5 18l5-5 4 4 2.5-2.5 4 4"/>',
    pdf: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/><path d="M9 16.5v-4h1.5a1.3 1.3 0 0 1 0 2.6H9"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
    flask: '<path d="M9.5 3.5h5M10.5 3.5v6L5 18.5a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5.5-9v-6"/><path d="M7.5 15h9"/>',
    calc: '<rect x="5.5" y="3.5" width="13" height="17" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.7 5.1 3.7 8.5s-1.2 6.2-3.7 8.5c-2.5-2.3-3.7-5.1-3.7-8.5S9.5 5.8 12 3.5z"/>',
    music: '<path d="M9 17.5V5.5l9-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="15.5" cy="15.5" r="2.5"/>',
    code: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4M13.5 5l-3 14"/>',
    heart: '<path d="M12 19.5s-7.5-4.4-7.5-9.7A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.2c0 5.3-7.5 9.7-7.5 9.7z"/>',
    pen: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
    flag: '<path d="M5.5 20.5v-16M5.5 4.5h11l-2 4 2 4h-11"/>'
  };
  function nbIconHtml(o, fallback, sz) {
    var k = (o && o.icon && NB_ICON_SET[o.icon]) ? o.icon : fallback, col = (o && o.iconColor) || 'accent';
    return '<span class="nb-ic nb-ic-' + col + '"><svg viewBox="0 0 24 24" width="' + (sz || 16) + '" height="' + (sz || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NB_ICON_SET[k] + '</svg></span>';
  }
  function nbPickIcon(anchor, obj, fallback, onChange) {
    nbMenuEl.innerHTML = '';
    var cols = document.createElement('div'); cols.className = 'nb-ic-cols';
    ['accent', 'white', 'black'].forEach(function(c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-ic-col nb-ic-col-' + c + (((obj.iconColor || 'accent') === c) ? ' on' : ''); b.setAttribute('aria-label', { accent: 'Accent colour', white: 'White', black: 'Black' }[c]); b.title = b.getAttribute('aria-label');
      b.addEventListener('click', function() { obj.iconColor = c; onChange(); nbPickIcon(anchor, obj, fallback, onChange); });
      cols.appendChild(b);
    });
    nbMenuEl.appendChild(cols);
    var g = document.createElement('div'); g.className = 'nb-ic-grid';
    Object.keys(NB_ICON_SET).forEach(function(k) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-ic-pick' + (((obj.icon || fallback) === k) ? ' on' : ''); b.setAttribute('aria-label', k);
      b.innerHTML = nbIconHtml({ icon: k, iconColor: obj.iconColor }, k, 18);
      b.addEventListener('click', function() { obj.icon = k; onChange(); nbMenuEl.hidden = true; });
      g.appendChild(b);
    });
    nbMenuEl.appendChild(g);
    nbPlace(nbMenuEl, anchor);
  }
  /* hold (phone) or right-click (computer) opens an item's actions */
  function nbHold(el, fn) {
    var t = null, sx = 0, sy = 0, fired = false;
    el.addEventListener('contextmenu', function(e) { e.preventDefault(); fired = false; fn(e); });
    el.addEventListener('pointerdown', function(e) {
      if (e.pointerType === 'mouse') return;
      fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(t);
      t = setTimeout(function() { fired = true; if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) {} } fn(e); }, 480);
    });
    el.addEventListener('pointermove', function(e) { if (t && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) { clearTimeout(t); t = null; } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function(ev) { el.addEventListener(ev, function() { clearTimeout(t); t = null; }); });
    el.addEventListener('click', function(e) { if (fired) { e.preventDefault(); e.stopImmediatePropagation(); fired = false; } }, true);
  }
  function nbNewBookInline(folderId) {
    if (folderId) nbSetOpen(folderId, true);
    nbEditing = { kind: 'newbook', id: 'nb_new', folder: folderId || null };
    nbOpenDrawer(); nbRenderSide();
  }
  function nbNewBookRow(folderId, depth) {
    var wrap = document.createElement('div'); wrap.className = 'nb-book nb-tree'; wrap.dataset.d = String(depth); wrap.style.setProperty('--d', depth);
    var row = document.createElement('div'); row.className = 'nb-book-row'; row.insertAdjacentHTML('beforeend', nbIconHtml(null, 'book'));
    row.appendChild(nbInlineInput('', function(v) {
      if (v) {
        var id = 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000), nb = { id: id, name: v };
        if (folderId && nbFolder(folderId)) nb.folder = folderId;
        boardsManifest.boards.push(nb); saveBoardsManifest(); renderBoardSwitcher(); switchToBoard(id); nbCloseDrawerIfPhone(true);
      }
      nbRenderSide();
    }));
    wrap.appendChild(row); return wrap;
  }
  function nbInlineInput(value, onDone) {
    var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'nb-inline'; inp.value = value || ''; inp.maxLength = 60; inp.setAttribute('aria-label', 'Name');
    var done = false, finish = function(save) { if (done) return; done = true; nbEditing = null; onDone(save ? inp.value.trim() : null); };
    inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    inp.addEventListener('blur', function() { finish(true); });
    setTimeout(function() { inp.focus(); inp.select(); }, 30);
    return inp;
  }
  function nbNewFolder(parent) {
    var f = { id: 'f_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: '', parent: parent || null };
    nbEditing = { kind: 'newfolder', id: f.id, parent: f.parent, obj: f };
    if (parent) nbSetOpen(parent, true);
    nbOpenDrawer(); nbRenderSide();
  }
  function nbNewBookIn(folderId) { nbNewBookInline(folderId || null); }
  function nbDeleteFolder(f) {
    var inside = boardsManifest.boards.filter(function(b) { return b.folder === f.id; }).length + nbFolders().filter(function(x) { return x.parent === f.id; }).length;
    var before = { folders: JSON.stringify(nbFolders()), at: boardsManifest.boards.map(function(b) { return [b.id, b.folder]; }) };
    boardsManifest.boards.forEach(function(b) { if (b.folder === f.id) { if (f.parent) b.folder = f.parent; else delete b.folder; } });
    nbFolders().forEach(function(x) { if (x.parent === f.id) x.parent = f.parent || null; });
    boardsManifest.folders = nbFolders().filter(function(x) { return x.id !== f.id; });
    saveBoardsManifest(); nbRenderSide(); nbRenderCrumb();
    showToast('Folder deleted', function() {
      boardsManifest.folders = JSON.parse(before.folders);
      before.at.forEach(function(x) { var b = boardsManifest.boards.find(function(y) { return y.id === x[0]; }); if (!b) return; if (x[1]) b.folder = x[1]; else delete b.folder; });
      saveBoardsManifest(); nbRenderSide(); nbRenderCrumb();
    });
  }
  /* pick a folder: a small menu of the whole tree */
  function nbPickFolder(anchor, currentId, exclude, onPick) {
    nbMenuEl.innerHTML = '';
    var add = function(label, id, depth, dis) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-pop-item nb-menu-item nb-pick' + (id === currentId ? ' on' : ''); b.setAttribute('role', 'menuitem');
      b.style.paddingLeft = (12 + depth * 16) + 'px'; b.innerHTML = nbIco(id ? 'folder' : 'chev', 15) + '<span></span>'; b.querySelector('span').textContent = label; b.disabled = !!dis;
      b.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(id); });
      nbMenuEl.appendChild(b);
    };
    add('Top level', null, 0, currentId == null);
    var walk = function(parent, depth) { nbFolders().filter(function(f) { return (f.parent || null) === parent; }).sort(function(a, b) { return a.name.localeCompare(b.name); }).forEach(function(f) { var blocked = exclude && (f.id === exclude || nbFolderPath(f.id).some(function(x) { return x.id === exclude; })); add(f.name, f.id, depth + 1, blocked || f.id === currentId); if (!blocked) walk(f.id, depth + 1); }); };
    walk(null, 0);
    nbPlace(nbMenuEl, anchor);
  }
  function nbPickColor(anchor, current, onPick) {
    nbMenuEl.innerHTML = '';
    var g = document.createElement('div'); g.className = 'nb-swatches'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Colour');
    NB_COLORS.forEach(function(c) { var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-sw' + (c === current ? ' on' : ''); b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c); b.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(c); }); g.appendChild(b); });
    var none = document.createElement('button'); none.type = 'button'; none.className = 'nb-sw nb-sw-none'; none.setAttribute('aria-label', 'Default colour'); none.title = 'Default'; none.addEventListener('click', function() { nbMenuEl.hidden = true; onPick(''); }); g.appendChild(none);
    nbMenuEl.appendChild(g);
    nbPlace(nbMenuEl, anchor);
  }
  function nbBookMenu(more, b) {
    if (b.from) { nbOpenMenu(more, [{ label: 'Shared by ' + (b.fromName || 'a friend') + (b.perm === 'view' ? ' · view only' : ' · you can edit'), run: function() { nbCloseDrawer(); if (b.id !== boardsManifest.activeBoardId) switchToBoard(b.id); document.getElementById('shareBtn').click(); } }]); return; }
    nbOpenMenu(more, [
      { label: b.pinned ? 'Unpin' : 'Pin to top', run: function() { if (b.pinned) delete b.pinned; else b.pinned = true; saveBoardsManifest(); nbRenderSide(); } },
      { label: 'Rename', run: function() { nbEditing = { kind: 'book', id: b.id }; nbRenderSide(); } },
      { label: 'Icon…', run: function() { nbPickIcon(more, b, 'book', function() { saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { label: 'Colour…', run: function() { nbPickColor(more, b.color, function(c) { if (c) b.color = c; else delete b.color; saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { label: 'Move to…', run: function() { nbPickFolder(more, b.folder || null, null, function(fid) { if (fid) b.folder = fid; else delete b.folder; if (fid) nbSetOpen(fid, true); saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { sep: true },
      { label: 'Delete notebook', danger: true, run: function() { nbCloseDrawer(); nbDeleteNotebook(b); } }
    ]);
  }
  function nbFolderMenu(more, f) {
    nbOpenMenu(more, [
      { label: 'New notebook here', run: function() { nbNewBookInline(f.id); } },
      { label: 'New subfolder', run: function() { nbNewFolder(f.id); } },
      { sep: true },
      { label: 'Rename', run: function() { nbEditing = { kind: 'folder', id: f.id }; nbRenderSide(); } },
      { label: 'Icon…', run: function() { nbPickIcon(more, f, 'folder', function() { saveBoardsManifest(); nbRenderSide(); }); } },
      { label: 'Colour…', run: function() { nbPickColor(more, f.color, function(c) { if (c) f.color = c; else delete f.color; saveBoardsManifest(); nbRenderSide(); }); } },
      { label: 'Move to…', run: function() { nbPickFolder(more, f.parent || null, f.id, function(fid) { f.parent = fid || null; saveBoardsManifest(); nbRenderSide(); nbRenderCrumb(); }); } },
      { sep: true },
      { label: 'Delete folder', danger: true, run: function() { nbDeleteFolder(f); } }
    ]);
  }
  function nbBookRow(b, cur, depth) {
    var on = cur && b.id === cur.id;
    var wrap = document.createElement('div'); wrap.className = 'nb-book nb-tree' + (on ? ' on' : ''); wrap.style.setProperty('--d', depth > 0 ? depth : 0); wrap.dataset.d = String(depth > 0 ? depth : 0);
    var row = document.createElement('div'); row.className = 'nb-book-row';
    if (nbEditing && nbEditing.kind === 'book' && nbEditing.id === b.id) {
      row.insertAdjacentHTML('beforeend', nbIconHtml(b, 'book'));
      row.appendChild(nbInlineInput(b.name, function(v) { if (v) { b.name = v; saveBoardsManifest(); renderBoardSwitcher(); } nbRenderSide(); nbRenderCrumb(); }));
      wrap.appendChild(row); return wrap;
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nb-book-btn';
    btn.insertAdjacentHTML('beforeend', nbIconHtml(b, 'book'));
    var nm = document.createElement('span'); nm.className = 'nb-book-name'; nm.textContent = b.name;
    btn.appendChild(nm);
    if (b.pinned && depth === -1) { var pn = document.createElement('span'); pn.className = 'nb-pin'; pn.innerHTML = nbIco('pin', 13); btn.appendChild(pn); }
    if (b.from) {
      if (b.perm === 'view') { var ro = document.createElement('span'); ro.className = 'nb-ro-badge'; ro.title = 'View only'; ro.setAttribute('aria-label', 'view only'); ro.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>'; btn.appendChild(ro); }
    } else if (b.room && (!window.NotesinoShare || window.NotesinoShare.isShared(b) || !b.room.mine)) { var sh = document.createElement('span'); sh.className = 'nb-shared'; sh.title = 'Shared with friends'; sh.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M15 15c2.4 0 4.2 1.2 5 3.6"/></svg>'; btn.appendChild(sh); }
    if (!on && window.NotesinoBgLive && window.NotesinoBgLive.unread[b.id]) { var nu = document.createElement('span'); nu.className = 'nb-new'; nu.title = 'New changes from friends'; nu.setAttribute('aria-label', 'new changes'); btn.appendChild(nu); }
    btn.addEventListener('click', function(e) {
      /* tap the open notebook's name again to rename it */
      if (on && !b.from && e.target.closest('.nb-book-name')) { nbEditing = { kind: 'book', id: b.id }; nbRenderSide(); return; }
      if (!on) switchToBoard(b.id); nbCloseDrawerIfPhone(true);
    });
    nbHold(btn, function() { nbBookMenu(btn, b); });
    row.appendChild(btn); wrap.appendChild(row);
    if (on && depth !== -1) {
      var pl = document.createElement('div'); pl.className = 'nb-pages';
      nbSortedPages().forEach(function(p) {
        if (nbEditing && nbEditing.kind === 'page' && nbEditing.id === p.id) {
          var er = document.createElement('div'); er.className = 'nb-page-btn nb-page-edit'; er.insertAdjacentHTML('beforeend', nbIconHtml(p, 'file', 14));
          er.appendChild(nbInlineInput(p.title || '', function(v) { if (v) { p.title = v; saveWorkspace(); nbLiveSoon && nbLiveSoon(); nbRenderPage(); } nbRenderSide(); }));
          pl.appendChild(er); return;
        }
        var pb = document.createElement('button'); pb.type = 'button'; pb.className = 'nb-page-btn' + (p.id === NB.pageId ? ' on' : '');
        pb.insertAdjacentHTML('beforeend', nbIconHtml(p, 'file', 14));
        var pt = document.createElement('span'); pt.className = 'nb-page-name'; pt.textContent = p.title || 'Untitled page'; pb.appendChild(pt);
        pb.addEventListener('click', function() {
          if (p.id === NB.pageId && !document.body.classList.contains('nb-ro')) { nbEditing = { kind: 'page', id: p.id }; nbRenderSide(); return; }
          nbOpenPage(p.id); nbCloseDrawerIfPhone(true);
        });
        nbHold(pb, function() {
          if (document.body.classList.contains('nb-ro')) return;
          nbOpenMenu(pb, [
            { label: 'Rename', run: function() { nbEditing = { kind: 'page', id: p.id }; nbRenderSide(); } },
            { label: 'Icon…', run: function() { nbPickIcon(pb, p, 'file', function() { saveWorkspace(); nbLiveSoon && nbLiveSoon(); nbRenderSide(); }); } }
          ]);
        });
        pl.appendChild(pb);
      });
      var np = document.createElement('button'); np.type = 'button'; np.className = 'nb-page-btn nb-page-new'; np.textContent = '+ New page';
      np.addEventListener('click', function() { nbNewPage(); nbCloseDrawerIfPhone(true); });
      pl.appendChild(np);
      wrap.appendChild(pl);
    }
    return wrap;
  }
  function nbFolderRow(f, depth, count, virtual) {
    var open = virtual ? !nbOpenState()['x:' + f.id] : !!nbOpenState()[f.id];
    var wrap = document.createElement('div'); wrap.className = 'nb-folder nb-tree' + (open ? ' open' : '') + (virtual ? ' nb-from-folder' : ''); wrap.style.setProperty('--d', depth); wrap.dataset.d = String(depth);
    var row = document.createElement('div'); row.className = 'nb-folder-row';
    var ic = document.createElement('span'); ic.className = 'nb-folder-ic'; ic.innerHTML = virtual ? '<span class="nb-ic nb-ic-accent nb-ic-av">' + String(f.name || '?').trim().charAt(0).toUpperCase() + '</span>' : nbIconHtml(f, 'folder', 16); if (f.color && !f.iconColor) { var svg0 = ic.querySelector('.nb-ic'); if (svg0) svg0.style.color = f.color; }
    if (nbEditing && (nbEditing.kind === 'folder' || nbEditing.kind === 'newfolder') && nbEditing.id === f.id) {
      var chev0 = document.createElement('span'); chev0.className = 'nb-chev'; chev0.innerHTML = nbIco('chev', 14); row.appendChild(chev0); row.appendChild(ic);
      row.appendChild(nbInlineInput(f.name, function(v) {
        if (nbEditing === null && v) { f.name = v; if (!nbFolder(f.id)) nbFolders().push(f); saveBoardsManifest(); }
        nbRenderSide(); nbRenderCrumb();
      }));
      wrap.appendChild(row); return wrap;
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nb-folder-btn'; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.innerHTML = '<span class="nb-chev">' + nbIco('chev', 13) + '</span>'; btn.appendChild(ic);
    var nm = document.createElement('span'); nm.className = 'nb-book-name' + (virtual ? ' no-i18n' : ''); nm.textContent = f.name; btn.appendChild(nm);
    var ct = document.createElement('span'); ct.className = 'nb-count'; ct.textContent = String(count); btn.appendChild(ct);
    btn.addEventListener('click', function() { if (virtual) nbSetOpen('x:' + f.id, open); else nbSetOpen(f.id, !open); nbRenderSide(); });
    row.appendChild(btn);
    if (!virtual) {
      nbHold(btn, function() { nbFolderMenu(btn, f); });
      var add = document.createElement('button'); add.type = 'button'; add.className = 'nb-icon nb-folder-add'; add.setAttribute('aria-label', 'New notebook in ' + f.name); add.title = 'New notebook here';
      add.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      add.addEventListener('click', function(e) { e.stopPropagation(); nbNewBookInline(f.id); });
      row.appendChild(add);
    }
    wrap.appendChild(row);
    return wrap;
  }
  function nbRenderSide() {
    if (!NB.ready || !boardsManifest) return;
    var cur = activeBoard(), folders = nbFolders();
    var openSt = nbOpenState();
    /* when you arrive in a notebook its folders open once; after that you can fold them freely */
    if (cur && cur.folder && NB.treeOpenedFor !== cur.id) { nbFolderPath(cur.folder).forEach(function(f) { openSt[f.id] = 1; nbSetOpen(f.id, true); }); }
    NB.treeOpenedFor = cur ? cur.id : null;
    var mine = boardsManifest.boards.filter(function(b) { return !b.from && b.kind !== 'materials'; });
    var byName = function(a, b) { return String(a.name).localeCompare(String(b.name)); };
    nbBooks.innerHTML = '';
    /* 1.7: the materials library sits on top */
    var me = document.createElement('button'); me.type = 'button'; me.className = 'nb-mat-entry' + (cur && cur.kind === 'materials' ? ' on' : '');
    me.innerHTML = '<span class="nb-mat-ic"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 13h10" stroke-linecap="round"/></svg></span><span><b>Materials</b><small>Photos and PDFs</small></span>';
    me.addEventListener('click', function() { matOpen(''); });
    nbBooks.appendChild(me);
    var pinned = mine.filter(function(b) { return b.pinned; }).sort(byName);
    if (pinned.length) {
      var ph = document.createElement('div'); ph.className = 'nb-from-head'; ph.textContent = 'Pinned'; nbBooks.appendChild(ph);
      pinned.forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, -1)); });
      var lh = document.createElement('div'); lh.className = 'nb-from-head'; lh.textContent = 'All notebooks'; nbBooks.appendChild(lh);
    }
    var countIn = function(fid) { var n = mine.filter(function(b) { return b.folder === fid; }).length; folders.forEach(function(x) { if (x.parent === fid) n += countIn(x.id); }); return n; };
    var walk = function(parent, depth) {
      var subs = folders.filter(function(f) { return (f.parent || null) === parent && nbFolder(f.id); }).sort(byName);
      if (nbEditing && nbEditing.kind === 'newfolder' && (nbEditing.parent || null) === parent) subs = subs.concat([nbEditing.obj]);
      subs.forEach(function(f) {
        nbBooks.appendChild(nbFolderRow(f, depth, countIn(f.id)));
        if (openSt[f.id] && nbFolder(f.id)) walk(f.id, depth + 1);
      });
      var known = function(b) { return b.folder && nbFolder(b.folder); };
      mine.filter(function(b) { return parent ? b.folder === parent : !known(b); }).sort(function(a, b) { return (a.subject ? 1 : 0) - (b.subject ? 1 : 0) || (a.subject ? byName(a, b) : 0); })
        .forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, depth)); });
      if (nbEditing && nbEditing.kind === 'newbook' && (nbEditing.folder || null) === parent) nbBooks.appendChild(nbNewBookRow(parent, depth));
    };
    walk(null, 0);
    /* 1.80: what friends shared sits in one folder per person */
    var shared = boardsManifest.boards.filter(function(b) { return b.from; }), owners = [];
    shared.forEach(function(b) { if (owners.indexOf(b.from) === -1) owners.push(b.from); });
    if (owners.length) { var sh0 = document.createElement('div'); sh0.className = 'nb-from-head'; sh0.textContent = 'Shared with me'; nbBooks.appendChild(sh0); }
    owners.map(function(o) { var list = shared.filter(function(b) { return b.from === o; }).sort(byName); return { id: 'from:' + o, name: list[0].fromName || 'Friend', list: list }; })
      .sort(function(a, b) { return a.name.localeCompare(b.name); })
      .forEach(function(g) {
        if (cur && cur.from && 'from:' + cur.from === g.id && openSt['x:' + g.id]) { nbSetOpen('x:' + g.id, false); delete openSt['x:' + g.id]; }
        nbBooks.appendChild(nbFolderRow({ id: g.id, name: g.name }, 0, g.list.length, true));
        if (!openSt['x:' + g.id]) g.list.forEach(function(b) { nbBooks.appendChild(nbBookRow(b, cur, 1)); });
      });
  }
  /* the page header: one sidebar button with where you are */
  function nbRenderCrumb() {
    if (!NB.ready) return;
    var b = activeBoard(), crumb = nbEl.querySelector('.nb-where'); if (!crumb) return;
    crumb.querySelector('.nb-crumb-name').textContent = b ? b.name : '';
    crumb.querySelector('.nb-dot').style.background = nbColorFor(b);
    crumb.querySelector('.nb-crumb-path').textContent = b && b.folder ? nbFolderPath(b.folder).map(function(f) { return f.name; }).join(' › ') + ' ›' : '';
  }
  function nbToggleSide() {
    if (window.matchMedia('(max-width: 899px)').matches) { if (nbEl.classList.contains('drawer')) nbCloseDrawer(); else nbOpenDrawer(); return; }
    var off = !nbEl.classList.contains('side-off'); nbEl.classList.toggle('side-off', off);
    try { localStorage.setItem('notesino_nb_side_off_v1', off ? '1' : ''); } catch (e) {}
    nbDockSync();
  }
  /* the docked tab says whether the panel is open */
  function nbDockSync() {
    var d = document.getElementById('nbCrumb'); if (!d) return;
    var phone = window.matchMedia('(max-width: 899px)').matches, open = phone ? nbEl.classList.contains('drawer') : !nbEl.classList.contains('side-off');
    var lb = NS_I18N.t(open ? 'Hide notebooks' : 'Show notebooks');
    d.setAttribute('aria-expanded', open ? 'true' : 'false'); d.setAttribute('aria-label', lb); d.title = lb; d.classList.toggle('open', open);
  }
  function nbDeleteNotebook(b) {
    if (boardsManifest.boards.length <= 1) { showToast('Keep at least one notebook'); return; }
    if (b.subject) { var h = nbHidden().slice(); var sl = nbSlug(b.subject); if (h.indexOf(sl) === -1) h.push(sl); settings.nbHidden = h; saveSettings(); }
    deleteBoard(b.id);
    nbRenderSide();
  }

  function nbPageNow() { return nbPage(NB.pageId) || nbSortedPages()[0] || null; }
  function nbApplyPageStyle(p) {
    var f = NB_FONTS[(p && p.font) || 'clean'] || NB_FONTS.clean, sz = NB_SIZES[(p && p.size) || 'm'] || NB_SIZES.m;
    if (f.gf) nbLoadFont(f.gf);
    var paper = document.getElementById('nbPaper');
    paper.style.setProperty('--nb-font', f.css);
    paper.style.setProperty('--nb-size', sz.px + 'px');
    paper.dataset.font = (p && p.font) || 'clean';
  }
  var nbFontsLoaded = {};
  function nbLoadFont(spec) {
    if (nbFontsLoaded[spec]) return; nbFontsLoaded[spec] = 1;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + spec + '&display=swap'; document.head.appendChild(l);
  }
  function nbRenderPage() {
    nbHalo();
    if (!NB.ready || !boardsManifest) return;
    if (matIsOpen()) { matRender(); return; }
    document.body.classList.remove('nb-mat-on');
    var p = nbPageNow(), b = activeBoard();
    nbRenderCrumb();
    document.getElementById('nbPaper').style.setProperty('--nb-accent', nbColorFor(b));
    if (!p) { nbBlocksEl.innerHTML = ''; nbTitleEl.textContent = ''; nbTitleEl.setAttribute('contenteditable', 'false'); return; }
    nbTitleEl.setAttribute('contenteditable', 'true');
    NB.pageId = p.id;
    nbApplyPageStyle(p);
    if (document.activeElement !== nbTitleEl) nbTitleEl.textContent = p.title || '';
    /* update in place: blocks are patched or moved one by one, and the block
       someone is typing in is never taken out of the page (that would drop
       the caret and close the phone keyboard) */
    var existing = {}, ae = document.activeElement, prev = null;
    Array.prototype.slice.call(nbBlocksEl.children).forEach(function(el) { if (el.dataset && el.dataset.id) existing[el.dataset.id] = el; else el.remove(); });
    nbPageBlocks(p.id).forEach(function(bl) {
      var el = existing[bl.id], sig = nbSig(bl);
      if (el) {
        delete existing[bl.id];
        if (el.__sig !== sig) { /* a friend's change to the block being typed in waits in NB.pending, so this is a local change */
          if (nbPatchText(el, bl)) el.__sig = sig;
          else { var fresh = nbBlockEl(bl); nbBlocksEl.replaceChild(fresh, el); el = fresh; }
        }
      } else el = nbBlockEl(bl);
      var want = prev ? prev.nextSibling : nbBlocksEl.firstChild;
      if (want !== el && !el.contains(ae)) nbBlocksEl.insertBefore(el, want);
      prev = el;
    });
    Object.keys(existing).forEach(function(id) { existing[id].remove(); });
    nbRenderPager();
    nbRenderPeers();
    var st = syncLoad(NB_LAST_KEY); st[nbBoardIdNow()] = p.id; syncStore(NB_LAST_KEY, st);
  }
  function nbRenderPager() {
    var pages = nbSortedPages(), i = pages.findIndex(function(p) { return p.id === NB.pageId; });
    var pg = document.getElementById('nbPager'); pg.innerHTML = '';
    if (pages.length < 2) return;
    var mk = function(p, dir) {
      var a = document.createElement('button'); a.type = 'button'; a.className = 'nb-pager-btn ' + dir;
      a.innerHTML = '<small>' + (dir === 'prev' ? '← Previous' : 'Next →') + '</small><b></b>';
      a.querySelector('b').textContent = p.title || 'Untitled page';
      a.addEventListener('click', function() { nbOpenPage(p.id, dir === 'prev' ? -1 : 1); });
      pg.appendChild(a);
    };
    if (i > 0) mk(pages[i - 1], 'prev'); else pg.appendChild(document.createElement('span'));
    if (i < pages.length - 1) mk(pages[i + 1], 'next');
  }
  function nbSig(bl) { return JSON.stringify(bl); }
  function nbOpenPage(id, dir) {
    if (!nbPage(id)) return;
    NB.pageId = id; NB.focusId = null;
    nbHidePops();
    nbRenderPage(); nbRenderSide();
    var main = document.getElementById('nbMain'); main.scrollTop = 0;
    if (dir && !prefersReducedMotion()) document.getElementById('nbPaper').animate([{ opacity: 0, transform: 'translateX(' + (dir * 28) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function prefersReducedMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function nbNewPage() {
    var pages = nbSortedPages(), pid = nbId('p');
    NB.pages.push({ id: pid, title: '', o: (pages.length ? pages[pages.length - 1].o : 0) + 1 });
    NB.blocks.push({ id: nbId('b'), pg: pid, o: 1, t: 'text', html: '' });
    saveWorkspace();
    nbOpenPage(pid, 1);
    setTimeout(function() { nbTitleEl.focus(); }, 30);
  }

