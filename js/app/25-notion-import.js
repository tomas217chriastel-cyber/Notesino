/** Importing a Notion export (.zip of HTML or Markdown & CSV) into notebooks.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ----- import from Notion: the export file (HTML, or Markdown & CSV) as .zip,
     or single .html / .md / .csv files. Everything lands in a new notebook. ----- */
  var NZ_FG = { gray: '#787774', brown: '#9f6b53', orange: '#d9730d', yellow: '#cb912f', green: '#448361', blue: '#337ea9', purple: '#9065b0', pink: '#c14c8a', red: '#d44c47' };
  var NZ_BG = { gray: '#f1f1ef', brown: '#f4eeee', orange: '#fbecdd', yellow: '#fbf3db', green: '#edf3ec', blue: '#e7f3f8', purple: '#f6f3f9', pink: '#faf1f5', red: '#fdebec' };
  function nzU16(b, i) { return b[i] | (b[i + 1] << 8); }
  function nzU32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }
  function nzU64(b, i) { return nzU32(b, i) + nzU32(b, i + 4) * 4294967296; }
  async function nzInflate(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('old-browser');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  /* a small zip reader: the central directory says where each file is */
  async function nzUnzip(buf, prefix, out) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (nzU32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('not-zip');
    var count = nzU16(b, eocd + 10), off = nzU32(b, eocd + 16);
    if ((count === 0xffff || off === 0xffffffff) && eocd >= 20 && nzU32(b, eocd - 20) === 0x07064b50) {
      var z64 = nzU64(b, eocd - 12); if (nzU32(b, z64) === 0x06064b50) { count = nzU64(b, z64 + 32); off = nzU64(b, z64 + 48); }
    }
    var dec = new TextDecoder('utf-8');
    for (var n = 0, p = off; n < count && nzU32(b, p) === 0x02014b50; n++) {
      var method = nzU16(b, p + 10), csize = nzU32(b, p + 20), usize = nzU32(b, p + 24), nl = nzU16(b, p + 28), xl = nzU16(b, p + 30), cl = nzU16(b, p + 32), lho = nzU32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      for (var x = p + 46 + nl, xe = x + xl; x + 4 <= xe;) {
        var hid = nzU16(b, x), hs = nzU16(b, x + 2), q = x + 4;
        if (hid === 1) { if (usize === 0xffffffff) { usize = nzU64(b, q); q += 8; } if (csize === 0xffffffff) { csize = nzU64(b, q); q += 8; } if (lho === 0xffffffff) { lho = nzU64(b, q); } }
        x += 4 + hs;
      }
      p += 46 + nl + xl + cl;
      if (/\/$/.test(name) || /(^|\/)(__MACOSX|\.DS_Store)/.test(name)) continue;
      var ds = lho + 30 + nzU16(b, lho + 26) + nzU16(b, lho + 28), raw = b.subarray(ds, ds + csize);
      var data = method === 0 ? raw.slice() : method === 8 ? await nzInflate(raw) : null;
      if (!data) continue;
      if (/\.zip$/i.test(name)) { await nzUnzip(data.buffer, prefix + name.replace(/\.zip$/i, '') + '/', out); continue; }
      out.push({ path: prefix + name, data: data });
    }
    return out;
  }
  function nzTitleFromPath(path) { return decodeURIComponent(path.split('/').pop()).replace(/\.(html?|md|csv)$/i, '').replace(/_all$/, '').replace(/\s+[0-9a-f]{32}$/i, '').trim() || 'Untitled page'; }
  function nzEsc(t) { var d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
  function nzResolve(baseDir, src) {
    var parts = (baseDir ? baseDir.split('/') : []).concat(decodeURIComponent(String(src).split('#')[0].split('?')[0]).split('/'));
    var outp = []; parts.forEach(function(s) { if (!s || s === '.') return; if (s === '..') outp.pop(); else outp.push(s); });
    return outp.join('/');
  }
  function nzMime(name) { var e = (name.split('.').pop() || '').toLowerCase(); return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif' }[e] || ''; }

  /* inline text of an HTML element: Notion colours become real colours */
  function nzInline(el) {
    var c = el.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('[class*="highlight-"]'), function(m) {
      var cls = /highlight-([a-z]+)(_background)?/.exec(m.className); if (!cls) return;
      var sp = document.createElement('span'); var bg = !!cls[2];
      if (bg ? NZ_BG[cls[1]] : NZ_FG[cls[1]]) sp.setAttribute('style', (bg ? 'background-color: ' + NZ_BG[cls[1]] : 'color: ' + NZ_FG[cls[1]]));
      while (m.firstChild) sp.appendChild(m.firstChild); m.parentNode.replaceChild(sp, m);
    });
    Array.prototype.forEach.call(c.querySelectorAll('a'), function(a) { var h = a.getAttribute('href') || ''; if (!/^https?:/i.test(h)) { a.replaceWith(document.createTextNode(a.textContent)); } });
    Array.prototype.forEach.call(c.querySelectorAll('img, svg, style, script'), function(x) { x.remove(); });
    return nbClean(c.innerHTML).trim();
  }
  function nzBlockColor(el) { var m = /block-color-([a-z]+)(_background)?/.exec(el.className || ''); return m ? { name: m[1], bg: !!m[2] } : null; }

  /* one Notion HTML page -> blocks */
  function nzFromHtml(text, dir, files) {
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var title = (doc.querySelector('.page-title') || doc.querySelector('title') || {}).textContent || '';
    var root = doc.querySelector('.page-body') || doc.body, out = [];
    var push = function(t, extra) { var bl = Object.assign({ t: t }, extra); var last = out[out.length - 1];
      /* Notion writes every list item as its own list: join neighbours */
      if ((t === 'bullets' || t === 'numbered') && last && last.t === t) { last.html = last.html.replace(/<\/(ul|ol)>$/, '') + bl.html.replace(/^<(ul|ol)[^>]*>/, ''); return; }
      if (t === 'todo' && last && last.t === 'todo') { last.items = last.items.concat(bl.items); return; }
      if (t === 'photos' && last && last.t === 'photos') { last.files = last.files.concat(bl.files); return; }
      out.push(bl); };
    var imgFile = function(src) { var path = nzResolve(dir, src), f = files[path]; return f && nzMime(path) ? new File([f], path.split('/').pop(), { type: nzMime(path) }) : null; };
    var listHtml = function(el, tag) {
      var li = Array.prototype.map.call(el.children, function(item) {
        var inner = item.cloneNode(true), nested = '';
        Array.prototype.forEach.call(inner.querySelectorAll(':scope > ul, :scope > ol, :scope > details, :scope > div'), function(n) { if (n.matches('ul, ol')) nested += '<' + n.tagName.toLowerCase() + '>' + Array.prototype.map.call(n.querySelectorAll(':scope > li'), function(l) { return '<li>' + nzInline(l) + '</li>'; }).join('') + '</' + n.tagName.toLowerCase() + '>'; else nested += '<br>' + nzInline(n); n.remove(); });
        return '<li>' + (nzInline(inner) || '<br>') + nested + '</li>';
      }).join('');
      return '<' + tag + '>' + li + '</' + tag + '>';
    };
    var walk = function(parent) {
      Array.prototype.forEach.call(parent.children, function(el) {
        var tag = el.tagName.toLowerCase(), cls = el.className || '';
        var bc = nzBlockColor(el), wrapColor = function(h) { return bc && h ? '<span style="' + (bc.bg ? 'background-color: ' + NZ_BG[bc.name] : 'color: ' + NZ_FG[bc.name]) + '">' + h + '</span>' : h; };
        if (/^h[1-6]$/.test(tag)) push(tag === 'h1' ? 'h1' : tag === 'h2' ? 'h2' : 'h3', { html: nbPlain(nzInline(el)) });
        else if (tag === 'p') { var h = nzInline(el); if (nbPlain(h) || /<br/.test(h)) push('text', { html: wrapColor(h) }); }
        else if (tag === 'ul' && /to-do-list/.test(cls)) push('todo', { items: Array.prototype.map.call(el.querySelectorAll(':scope > li'), function(li) { var on = !!li.querySelector('.checkbox-on'); var sp = li.querySelector('span.to-do-children-checked, span.to-do-children-unchecked') || li; return { id: nbId('i'), html: nzInline(sp), done: on }; }) });
        else if (tag === 'ul') push('bullets', { html: listHtml(el, 'ul') });
        else if (tag === 'ol') push('numbered', { html: listHtml(el, 'ol') });
        else if (tag === 'blockquote') push('quote', { html: wrapColor(nzInline(el)) });
        else if (tag === 'pre') push('code', { html: nzEsc(el.textContent.replace(/\n$/, '')).replace(/\n/g, '<br>') });
        else if (tag === 'hr') push('hr', {});
        else if (tag === 'details') {
          var sm = el.querySelector(':scope > summary'), body = el.cloneNode(true); var s2 = body.querySelector(':scope > summary'); if (s2) s2.remove();
          var parts = []; Array.prototype.forEach.call(body.children, function(ch) { if (ch.matches('ul, ol')) parts.push(Array.prototype.map.call(ch.querySelectorAll('li'), function(li) { return '• ' + nzInline(li); }).join('<br>')); else parts.push(nzInline(ch)); });
          push('toggle', { html: sm ? nzInline(sm) : '', body: parts.filter(Boolean).join('<br>') });
        }
        else if (tag === 'figure' && /callout/.test(cls)) {
          var icon = el.querySelector('.icon'), emo = icon ? icon.textContent.trim() : '', txt = el.cloneNode(true); var ic2 = txt.querySelector('.icon'); if (ic2) ic2.parentNode.remove ? ic2.remove() : 0;
          var col = (/block-color-([a-z]+)/.exec(cls) || [])[1];
          push('callout', { html: Array.prototype.map.call(txt.querySelectorAll('div > p, div > ul, div > ol') .length ? txt.querySelectorAll('div > p, div > ul, div > ol') : [txt], function(x) { return nzInline(x); }).join('<br>').replace(/^(<div><\/div>)+/, ''), emoji: emo && emo.length <= 4 ? emo : '💡', color: NB_CO_COLORS.indexOf(col) >= 0 ? col : 'gray' });
        }
        else if (tag === 'figure' && el.querySelector('img')) { var f = imgFile(el.querySelector('img').getAttribute('src') || ''); if (f) push('photos', { files: [f] }); var cap = el.querySelector('figcaption'); if (cap && nbPlain(cap.textContent)) push('text', { html: '<i>' + nzEsc(cap.textContent) + '</i>' }); }
        else if (tag === 'img') { var f2 = imgFile(el.getAttribute('src') || ''); if (f2) push('photos', { files: [f2] }); }
        else if (tag === 'table') {
          var rows = Array.prototype.map.call(el.querySelectorAll('tr'), function(tr) { return Array.prototype.map.call(tr.children, function(td) { return nzInline(td); }); });
          if (rows.length) { var w = Math.max.apply(null, rows.map(function(r) { return r.length; })); rows = rows.map(function(r) { while (r.length < w) r.push(''); return r; }); push('table', { rows: rows }); }
        }
        else if (tag === 'figure' && /equation/.test(cls)) push('code', { html: nzEsc(el.textContent.trim()) });
        else if (tag === 'figure' && /(bookmark|link-to-page|embed)/.test(cls)) { var a = el.querySelector('a'); if (a) { var href = a.getAttribute('href') || ''; push('text', { html: /^https?:/i.test(href) ? '<a href="' + nzEsc(href) + '">' + nzEsc(a.textContent.trim() || href) + '</a>' : '↳ ' + nzEsc(a.textContent.trim()) }); } }
        else if (tag === 'div' || tag === 'section' || tag === 'figure' || tag === 'header' || tag === 'article') walk(el);
      });
    };
    walk(root);
    return { title: title.trim(), blocks: out };
  }

  /* one Notion Markdown page -> blocks */
  function nzMdInline(t) {
    var h = nzEsc(t);
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<i>$2</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
    h = h.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function(m, label, href) { href = href.replace(/&amp;/g, '&'); return /^https?:/i.test(href) ? '<a href="' + nzEsc(href) + '">' + label + '</a>' : label; });
    return h;
  }
  function nzFromMd(text, dir, files) {
    var lines = text.replace(/\r/g, '').split('\n'), out = [], title = '', para = [], i = 0;
    var flush = function() { if (para.length) { out.push({ t: 'text', html: para.map(nzMdInline).join('<br>') }); para = []; } };
    var img = function(src) { var path = nzResolve(dir, src), f = files[path]; return f && nzMime(path) ? new File([f], path.split('/').pop(), { type: nzMime(path) }) : null; };
    if (/^# /.test(lines[0] || '')) { title = lines[0].slice(2).trim(); i = 1; }
    for (; i < lines.length; i++) {
      var L = lines[i], m;
      if (/^```/.test(L)) { flush(); var code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); out.push({ t: 'code', html: nzEsc(code.join('\n')).replace(/\n/g, '<br>') }); continue; }
      if (/^\s*<aside>/.test(L)) { flush(); var box = [L.replace(/^\s*<aside>/, '')]; while (!/<\/aside>/.test(box[box.length - 1]) && i + 1 < lines.length) box.push(lines[++i]); var bt = box.join('\n').replace(/<\/aside>.*/, '').trim(); var em = /^(\p{Extended_Pictographic}️?)\s*/u.exec(bt); out.push({ t: 'callout', emoji: em ? em[1] : '💡', color: 'gray', html: (em ? bt.slice(em[0].length) : bt).split('\n').filter(function(x) { return x.trim(); }).map(nzMdInline).join('<br>') }); continue; }
      if (!L.trim()) { flush(); continue; }
      if ((m = /^(#{1,6}) (.*)$/.exec(L))) { flush(); out.push({ t: m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : 'h3', html: nzEsc(m[2].trim()) }); continue; }
      if (/^(-{3,}|\*{3,})$/.test(L.trim())) { flush(); out.push({ t: 'hr' }); continue; }
      if ((m = /^\s*!\[[^\]]*\]\(([^)]+)\)\s*$/.exec(L))) { flush(); var f = img(m[1]); if (f) { var last = out[out.length - 1]; if (last && last.t === 'photos') last.files.push(f); else out.push({ t: 'photos', files: [f] }); } continue; }
      if ((m = /^\s*[-*+] \[( |x|X)\] (.*)$/.exec(L))) { flush(); var it = { id: nbId('i'), html: nzMdInline(m[2]), done: m[1] !== ' ' }; var lt = out[out.length - 1]; if (lt && lt.t === 'todo') lt.items.push(it); else out.push({ t: 'todo', items: [it] }); continue; }
      if ((m = /^(\s*)[-*+] (.*)$/.exec(L))) { flush(); var lb = out[out.length - 1], li = '<li>' + nzMdInline(m[2]) + '</li>'; if (lb && lb.t === 'bullets') lb.html = lb.html.replace(/<\/ul>$/, li + '</ul>'); else out.push({ t: 'bullets', html: '<ul>' + li + '</ul>' }); continue; }
      if ((m = /^(\s*)\d+[.)] (.*)$/.exec(L))) { flush(); var ln = out[out.length - 1], li2 = '<li>' + nzMdInline(m[2]) + '</li>'; if (ln && ln.t === 'numbered') ln.html = ln.html.replace(/<\/ol>$/, li2 + '</ol>'); else out.push({ t: 'numbered', html: '<ol>' + li2 + '</ol>' }); continue; }
      if (/^> ?/.test(L)) { flush(); var q = [L.replace(/^> ?/, '')]; while (i + 1 < lines.length && /^> ?/.test(lines[i + 1])) q.push(lines[++i].replace(/^> ?/, '')); out.push({ t: 'quote', html: q.map(nzMdInline).join('<br>') }); continue; }
      if (/^\s*\|.*\|\s*$/.test(L)) { flush(); var rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { var r = lines[i++].trim().replace(/^\||\|$/g, '').split('|').map(function(c) { return c.trim(); }); if (!r.every(function(c) { return /^:?-{2,}:?$/.test(c); })) rows.push(r.map(nzMdInline)); } i--; if (rows.length) out.push({ t: 'table', rows: rows }); continue; }
      para.push(L);
    }
    flush();
    return { title: title, blocks: out };
  }
  function nzCsv(text) {
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function(r) { return r.some(function(c) { return c.trim(); }); }).map(function(r) { return r.map(function(c) { return nzEsc(c); }); });
  }
  async function nzImport(fileList) {
    var entries = [];
    for (var k = 0; k < fileList.length; k++) {
      var fl = fileList[k], ab = await fl.arrayBuffer();
      if (/\.zip$/i.test(fl.name) || fl.type === 'application/zip') await nzUnzip(ab, '', entries);
      else entries.push({ path: fl.name, data: new Uint8Array(ab) });
    }
    var files = {}; entries.forEach(function(e) { files[e.path] = e.data; });
    var dec = new TextDecoder('utf-8');
    var pagesIn = entries.filter(function(e) { return /\.(html?|md)$/i.test(e.path) && !/(^|\/)index\.html?$/i.test(e.path); });
    var hasHtml = pagesIn.some(function(e) { return /\.html?$/i.test(e.path); });
    var csvs = hasHtml ? [] : entries.filter(function(e) { return /\.csv$/i.test(e.path) && !(/_all\.csv$/i.test(e.path) === false && files[e.path.replace(/\.csv$/i, '_all.csv')]); });
    pagesIn.sort(function(a, b) { return a.path.split('/').length - b.path.split('/').length || (a.path < b.path ? -1 : 1); });
    var pages = [];
    pagesIn.forEach(function(e) {
      var dir = e.path.split('/').slice(0, -1).join('/'), text = dec.decode(e.data);
      var r = /\.md$/i.test(e.path) ? nzFromMd(text, dir, files) : nzFromHtml(text, dir, files);
      pages.push({ title: r.title || nzTitleFromPath(e.path), blocks: r.blocks });
    });
    csvs.forEach(function(e) { var rows = nzCsv(dec.decode(e.data)); if (rows.length) pages.push({ title: nzTitleFromPath(e.path), blocks: [{ t: 'table', rows: rows }] }); });
    if (!pages.length) throw new Error('empty');
    /* a new notebook, one page per Notion page */
    var name = pages.length === 1 ? pages[0].title : 'Notion';
    var id = 'board_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    boardsManifest.boards.push({ id: id, name: name.slice(0, 80) });
    saveBoardsManifest(); renderBoardSwitcher(); switchToBoard(id);
    NB.pages = []; NB.blocks = [];
    var photoJobs = [];
    pages.forEach(function(pg, pi) {
      var pid = 'p_' + nbId('n'); NB.pages.push({ id: pid, title: pg.title.slice(0, 120), o: pi + 1 });
      pg.blocks.forEach(function(bl, bi) {
        var b = { id: nbId('b'), pg: pid, o: bi + 1, t: bl.t };
        if (bl.t === 'todo') b.items = bl.items.length ? bl.items : [{ id: nbId('i'), html: '', done: false }];
        else if (bl.t === 'table') b.rows = bl.rows;
        else if (bl.t === 'photos') { b.name = 'Photos'; b.sort = 'az'; b.photos = []; photoJobs.push([b.id, bl.files]); }
        else if (bl.t === 'toggle') { b.html = bl.html || ''; b.body = bl.body || ''; }
        else if (bl.t !== 'hr') { b.html = bl.html || ''; if (bl.t === 'callout') { b.emoji = bl.emoji; b.color = bl.color; } }
        NB.blocks.push(b);
      });
    });
    NB.pageId = (NB.pages[0] || {}).id;
    nbRender(); saveWorkspace();
    for (var j = 0; j < photoJobs.length; j++) { try { await folderAddFiles(photoJobs[j][0], photoJobs[j][1]); } catch (e) {} }
    return { pages: pages.length, photos: photoJobs.reduce(function(n, x) { return n + x[1].length; }, 0) };
  }
  var nzPicker = document.createElement('input'); nzPicker.type = 'file'; nzPicker.multiple = true; nzPicker.accept = '.zip,.html,.htm,.md,.csv,application/zip'; nzPicker.hidden = true; document.body.appendChild(nzPicker);
  nzPicker.addEventListener('change', function() {
    var fl = Array.prototype.slice.call(nzPicker.files || []); if (!fl.length) return;
    showToast('Importing from Notion…');
    nzImport(fl).then(function(r) { showToast('Imported ' + r.pages + (r.pages === 1 ? ' page' : ' pages') + (r.photos ? ' and ' + r.photos + (r.photos === 1 ? ' photo' : ' photos') : '')); })
      .catch(function(err) { showToast(err && err.message === 'old-browser' ? 'Update your browser to import a .zip' : err && err.message === 'empty' ? 'No Notion pages found in that file' : 'That file could not be imported'); if (window.console) console.error(err); });
  });
  window.NotesinoNotionImport = nzImport;

