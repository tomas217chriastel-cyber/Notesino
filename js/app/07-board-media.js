/** Images, photo folders (gallery and full-screen viewer), videos and drag-and-drop media on the board.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Free-floating images ---------- */
  function createFreeImage(data) {
    var fi = document.createElement('div');
    fi.className = 'free-image';
    var defaultPos = screenToCanvas(window.innerWidth / 2 - 90, window.innerHeight / 2 - 90);
    var x = (data && data.x !== undefined) ? data.x : defaultPos.x;
    var y = (data && data.y !== undefined) ? data.y : defaultPos.y;
    fi.style.left = x + 'px';
    fi.style.top = y + 'px';
    fi.style.width = ((data && data.w) || 180) + 'px';
    fi.style.height = ((data && data.h) || 180) + 'px';
    fi.style.zIndex = ++topZ;

    var imgClip = document.createElement('div');
    imgClip.className = 'img-clip';
    var img = document.createElement('img');
    img.draggable = false;
    if (data.ph) { fi.dataset.ph = data.ph; phShowInto(img, data.ph, false); phURL(data.ph, true).then(function(u) { if (u && img.dataset.ph === data.ph) img.src = u; }); }
    else img.src = data.src;
    imgClip.appendChild(img);
    fi.appendChild(imgClip);

    var closeBtn = document.createElement('button');
    closeBtn.className = 'fi-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove image');
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (fi.dataset.ph) phQueueDelete([fi.dataset.ph]);
      if (fi.__cleanupListeners) fi.__cleanupListeners();
      fi.remove();
      saveWorkspace();
    });
    fi.appendChild(closeBtn);


    var fiResizeHandle = document.createElement('div');
    fiResizeHandle.className = 'resize-handle';
    fi.appendChild(fiResizeHandle);

    layer.appendChild(fi);
    giveItemId(fi, data && data.linkId);
    makeImageDraggable(fi);
    makeResizable(fi, fiResizeHandle);
    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(fi);
      fi.__cleanupListeners = function() { ro.disconnect(); };
    }
    return fi;
  }

  function makeImageDraggable(fi) {
    var offsetX = 0, offsetY = 0, dragging = false;
    fi.style.touchAction = 'none';

    fi.addEventListener('pointerdown', function(e) {
      if (e.target.closest('.fi-close') || e.target.closest('.fi-set-note-bg') || e.target.closest('.resize-handle')) return;
      dragging = true;
      fi.style.zIndex = ++topZ;
      var rect = fi.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      fi.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    fi.addEventListener('pointermove', function(e) {
      if (!dragging) return;
      var p = screenToCanvas(e.clientX - offsetX, e.clientY - offsetY);
      fi.style.left = p.x + 'px';
      fi.style.top = p.y + 'px';
      
      e.preventDefault();
    });

    function endDrag() {
      if (dragging) { dragging = false; saveWorkspace(); }
    }
    fi.addEventListener('pointerup', endDrag);
    fi.addEventListener('pointercancel', endDrag);
  }

  /* ---------- Folders of photos on the board ----------
     A folder is a card on the board (moved, scaled and turned like any item)
     holding learning-material photos. Tap it twice, double-click it, or press
     Open to see the photos in a gallery; tap a photo for the full-screen
     viewer. Photos are shrunk on this device (about 1600 px plus a small
     thumbnail), kept here in IndexedDB so they open offline, and uploaded to
     the relay whenever you are signed in, so they appear on your other
     devices and for everyone on a shared board. Only the folder's list (ids,
     names, who added what) lives in the board itself. On a shared board
     visitors can add, rename and move photos; only the owner deletes. */
  var PH = { db: null, url: {}, fullUrl: {}, fullOrder: [], flushing: false };
  var PH_DELQ_KEY = 'notesino_photo_delq_v1';
  function phDb() {
    if (!PH.db) PH.db = new Promise(function(res, rej) {
      var r = indexedDB.open('notesino-photos', 1);
      r.onupgradeneeded = function() { r.result.createObjectStore('p', { keyPath: 'id' }); };
      r.onsuccess = function() { res(r.result); };
      r.onerror = function() { rej(r.error); };
    });
    return PH.db;
  }
  function phReq(mode, fn) {
    return phDb().then(function(db) {
      return new Promise(function(res, rej) {
        var tx = db.transaction('p', mode), req = fn(tx.objectStore('p'));
        tx.oncomplete = function() { res(req ? req.result : undefined); };
        tx.onerror = tx.onabort = function() { rej(tx.error); };
      });
    });
  }
  function phGet(id) { return phReq('readonly', function(s) { return s.get(id); }).catch(function() { return null; }); }
  function phPut(rec) { return phReq('readwrite', function(s) { return s.put(rec); }); }
  function phDel(id) { return phReq('readwrite', function(s) { return s.delete(id); }).catch(function() {}); }
  function phPending() { return phReq('readonly', function(s) { return s.getAll(); }).then(function(all) { return (all || []).filter(function(r) { return r.pending; }); }).catch(function() { return []; }); }
  function phNewId() {
    var a = crypto.getRandomValues(new Uint8Array(18)), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', s = '';
    for (var i = 0; i < a.length; i++) s += abc[a[i] & 63];
    return s + Date.now().toString(36);
  }

  /* Make the photo small enough to keep and send. */
  function phDecode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function() { return createImageBitmap(file); }).catch(phDecodeImg.bind(null, file));
    }
    return phDecodeImg(file);
  }
  function phDecodeImg(file) {
    return new Promise(function(res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function() { res(im); setTimeout(function() { URL.revokeObjectURL(u); }, 1000); };
      im.onerror = function() { URL.revokeObjectURL(u); rej(new Error('That file is not a photo this device can open.')); };
      im.src = u;
    });
  }
  function phCanvas(src, max) {
    var w = src.width || src.naturalWidth, h = src.height || src.naturalHeight, k = Math.min(1, max / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function phBlob(c, type, q) { return new Promise(function(res) { c.toBlob(function(b) { res(b); }, type, q); }); }
  var phWebp = null;
  /* Encode at the given size: WebP where the browser can write it (smaller at
     the same sharpness), else JPEG; lower the quality, then the size, until it
     fits the limit. */
  async function phEncode(src, max, q, limit) {
    for (var tries = 0; tries < 6; tries++) {
      var c = phCanvas(src, max), b = null;
      if (phWebp !== false) { b = await phBlob(c, 'image/webp', q); if (!b || b.type !== 'image/webp') { phWebp = false; b = null; } else phWebp = true; }
      if (!b) b = await phBlob(c, 'image/jpeg', q);
      if (b && b.size <= limit) return { blob: b, w: c.width, h: c.height };
      if (q > 0.62) q -= 0.1; else max = Math.round(max * 0.82);
    }
    return { blob: b, w: c.width, h: c.height };
  }
  /* Three sizes: a small thumbnail for grids, a sharp screen-sized copy for
     the viewer, and the full-detail copy (up to 3200 px) that loads when you
     zoom in, so small handwriting stays readable. */
  async function phPrepare(file) {
    var src = await phDecode(file);
    var full = await phEncode(src, 3200, 0.84, 1850 * 1024);
    var big = Math.max(full.w, full.h) > 1700 || full.blob.size > 860 * 1024;
    var mid = big ? await phEncode(src, 1600, 0.8, 860 * 1024) : null;
    var thumb = await phEncode(src, 420, 0.72, 150 * 1024);
    if (src.close) src.close();
    return { full: full.blob, mid: mid ? mid.blob : null, thumb: thumb.blob, w: full.w, h: full.h };
  }

  function phRelay() { var u = loadUser(); return u && u.token ? u : null; }
  async function phUpload(rec) {
    var u = phRelay(); if (!u || !navigator.onLine) return false;
    if (rec.pdf) {
      var parts = Math.max(1, Math.ceil(rec.pdf.size / PDF_PART));
      for (var pi = 0; pi < parts; pi++) {
        var pr = await fetch(u.relayUrl + '/files/' + rec.id + '?g=175&part=' + pi + '&of=' + parts + (rec.room ? '&room=' + rec.room : ''), { method: 'PUT', body: rec.pdf.slice(pi * PDF_PART, (pi + 1) * PDF_PART), headers: { Authorization: 'Bearer ' + u.token } });
        if (!pr.ok) { if (pr.status === 409 || pr.status === 413 || pr.status === 415) break; return false; }
      }
      rec.pending = false; await phPut(rec); return true;
    }
    var fd = new FormData();
    var ext = function(b) { return b && b.type === 'image/webp' ? '.webp' : '.jpg'; };
    fd.append('full', rec.full, 'photo' + ext(rec.full));
    if (rec.mid) fd.append('mid', rec.mid, 'mid' + ext(rec.mid));
    if (rec.thumb) fd.append('thumb', rec.thumb, 'thumb' + ext(rec.thumb));
    if (rec.room) fd.append('room', rec.room);
    var res = await fetch(u.relayUrl + '/photos/' + rec.id + '?g=175', { method: 'PUT', body: fd, headers: { Authorization: 'Bearer ' + u.token } });
    if (res.ok || res.status === 409 || res.status === 413 || res.status === 415) { rec.pending = false; await phPut(rec); return true; }
    return false;
  }
  async function phFlush() {
    if (PH.flushing || !phRelay()) return;
    PH.flushing = true;
    try {
      var list = await phPending();
      for (var i = 0; i < list.length; i++) { try { if (!(await phUpload(list[i]))) break; } catch (e) { break; } }
      if (list.length) folderRefreshBadges();
    } finally { PH.flushing = false; }
    phCollect();
  }
  window.addEventListener('online', function() { phFlush(); });
  setInterval(phFlush, 45000);
  setTimeout(phFlush, 4000);

  /* A URL to show a photo: from this device, or fetched once from the relay. */
  function phSize(x) { return x === true ? 'full' : x === 'mid' || x === 'full' ? x : 'thumb'; }
  PH.midUrl = {}; PH.midOrder = [];
  async function phURL(id, size) {
    size = phSize(size);
    var cache = size === 'full' ? PH.fullUrl : size === 'mid' ? PH.midUrl : PH.url;
    if (cache[id]) return cache[id];
    var rec = await phGet(id);
    var blob = rec && (size === 'full' ? rec.full : size === 'mid' ? (rec.mid || rec.full) : (rec.thumb || rec.mid || rec.full));
    if (!blob) {
      var u = phRelay(); if (!u) return null;
      try {
        var res = await fetch(u.relayUrl + '/photos/' + id + (size === 'full' ? '' : '?size=' + size), { headers: { Authorization: 'Bearer ' + u.token } });
        if (!res.ok) return null;
        blob = await res.blob();
        if (!blob || !blob.size || /json|html|text\//i.test(blob.type || '')) return null; /* an error page is not a photo */
        rec = (await phGet(id)) || { id: id, pending: false };
        rec[size] = blob;
        phPut(rec).catch(function() {});
      } catch (e) { return null; }
    }
    if (cache[id]) return cache[id];
    cache[id] = URL.createObjectURL(blob);
    var order = size === 'full' ? PH.fullOrder : size === 'mid' ? PH.midOrder : null;
    if (order) { order.push(id); while (order.length > (size === 'full' ? 6 : 24)) { var old = order.shift(); phRevoke(cache[old]); delete cache[old]; } }
    return cache[id];
  }
  /* 1.82: a URL still shown by an <img> is never revoked: iPhone drops pictures that are off screen and loads
     them again from the same URL later, and a revoked one showed as a broken "?" */
  function phRevoke(u) {
    if (!u) return;
    try { if (document.querySelector('img[src="' + u + '"]')) return; } catch (e) { return; }
    URL.revokeObjectURL(u);
  }
  /* any photo that fails to show is rebuilt from this device's copy or fetched again, then falls back to a
     smaller copy, and at worst becomes a soft placeholder instead of the broken-image icon */
  var PH_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function phRepair(im) {
    var id = im.dataset.ph; if (!id) return;
    var bad = im.getAttribute('src'); if (bad === PH_BLANK) return;
    var tries = +(im.dataset.fix || 0);
    [PH.url, PH.midUrl, PH.fullUrl].forEach(function(c) { Object.keys(c).forEach(function(k) { if (c[k] === bad) delete c[k]; }); });
    if (tries >= 3) { im.src = PH_BLANK; im.classList.add('ph-missing'); return; }
    im.dataset.fix = String(tries + 1);
    var size = tries === 0 ? (im.dataset.full ? 'full' : im.closest('.pv-slide') ? 'mid' : 'thumb') : tries === 1 ? 'mid' : 'thumb';
    phURL(id, size).then(function(u) {
      if (im.dataset.ph !== id) return;
      if (u && u !== bad) im.src = u; else phRepair(im);
    });
  }
  document.addEventListener('error', function(e) { var im = e.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.ph) phRepair(im); }, true);
  document.addEventListener('load', function(e) { var im = e.target; if (im && im.tagName === 'IMG' && im.dataset && im.dataset.fix && im.getAttribute('src') !== PH_BLANK) { delete im.dataset.fix; im.classList.remove('ph-missing'); } }, true);
  function phShowInto(img, id, size) {
    img.dataset.ph = id;
    phURL(id, size).then(function(u) {
      if (img.dataset.ph !== id) return;
      if (u) { img.src = u; img.classList.remove('ph-missing'); }
      else { img.src = PH_BLANK; img.classList.add('ph-missing'); }
    });
  }

  /* Deleting is undoable for a few minutes: a photo's file is only removed
     once no board on this device lists it any more. */
  function phQueueDelete(ids) {
    var q = syncLoad(PH_DELQ_KEY), now = Date.now();
    ids.forEach(function(id) { q[id] = now; });
    syncStore(PH_DELQ_KEY, q);
  }
  function phReferenced(id) {
    try {
      if (layer.querySelector('.folder-card') && collectFolders().some(function(f) { return f.photos.some(function(p) { return p.id === id; }); })) return true;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('claude_workspace_board_') === 0 && (localStorage.getItem(k) || '').indexOf(id) !== -1) return true;
      }
    } catch (e) {}
    return false;
  }
  async function phCollect() {
    var q = syncLoad(PH_DELQ_KEY), ids = Object.keys(q), u = phRelay(), changed = false;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (Date.now() - q[id] < 3 * 60 * 1000) continue;
      if (phReferenced(id)) { delete q[id]; changed = true; continue; }
      var rec = await phGet(id);
      if (u && !(rec && rec.pending)) {
        try { var res = await fetch(u.relayUrl + '/photos/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + u.token } }); if (!res.ok && res.status !== 403) continue; } catch (e) { continue; }
      }
      await phDel(id);
      delete q[id]; changed = true;
    }
    if (changed) syncStore(PH_DELQ_KEY, q);
  }

  /* ----- who may delete ----- */
  function folderCanDelete() { var b = activeBoard(); return !(b && b.room && !b.room.mine); }
  function folderMe() { var u = loadUser(), p = (u && u.profile) || {}; return { by: p.id || '', name: String(p.name || '').split(' ')[0] }; }

  /* ----- names ----- */
  function phSortList(list, mode) {
    var out = list.slice();
    var byName = function(a, b) { return String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' }); };
    if (mode === 'za') out.sort(function(a, b) { return byName(b, a); });
    else if (mode === 'new') out.sort(function(a, b) { return (b.at || 0) - (a.at || 0); });
    else if (mode === 'old') out.sort(function(a, b) { return (a.at || 0) - (b.at || 0); });
    else out.sort(byName);
    return out;
  }
  function phDefaultName(file, i, n) {
    var base = String(file.name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
    if (!base || /^(image|img ?\d*|photo|dsc ?\d*|pxl ?[\d ]*|\d{6,}.*)$/i.test(base) || /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-/i.test(base)) {
      var d = new Date();
      base = (window.NS_I18N ? NS_I18N.t('Photo') : 'Photo') + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '. ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + (n > 1 ? ' (' + (i + 1) + ')' : '');
    }
    return base.slice(0, 80);
  }

  /* ----- the folder card ----- */
  function collectFolders() {
    return Array.prototype.map.call(layer.querySelectorAll('.folder-card'), function(el) {
      var f = el.__folder, o = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0, w: el.offsetWidth, h: el.offsetHeight, linkId: el.dataset.linkId, name: f.name, sort: f.sort || 'az', photos: f.photos.slice() };
      var r = btRot(el); if (r) o.rot = r;
      if (el.classList.contains('pinned')) o.pinned = true;
      return o;
    });
  }
  function createFolder(data, targetLayer) {
    data = data || {};
    var el = document.createElement('div');
    el.className = 'folder-card';
    var def = screenToCanvas(window.innerWidth / 2 - 115, window.innerHeight / 2 - 100);
    el.style.left = (data.x !== undefined ? data.x : def.x) + 'px';
    el.style.top = (data.y !== undefined ? data.y : def.y) + 'px';
    el.style.width = (data.w || 230) + 'px';
    el.style.height = (data.h || 200) + 'px';
    el.style.zIndex = ++topZ;
    el.__folder = { name: data.name || 'New folder', sort: data.sort || 'az', photos: Array.isArray(data.photos) ? data.photos.filter(function(p) { return p && p.id; }) : [] };
    el.innerHTML = '<div class="fc-tab"></div><div class="fc-body"><div class="fc-mosaic"></div><div class="fc-meta"><b class="fc-name"></b><span class="fc-count"></span></div>' +
      '<div class="fc-actions"><button type="button" class="fc-add" aria-label="Add photos"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" class="fc-open">Open</button></div></div>';
    if (data.pinned) el.classList.add('pinned');
    (targetLayer || layer).appendChild(el);
    giveItemId(el, data.linkId);
    if (data.rot) btSetRot(el, data.rot);
    el.querySelector('.fc-open').addEventListener('click', function(e) { e.stopPropagation(); openFolderView(el.dataset.linkId); });
    el.querySelector('.fc-add').addEventListener('click', function(e) { e.stopPropagation(); phAddMenu(e.currentTarget, el.dataset.linkId); });
    el.addEventListener('dblclick', function(e) { e.stopPropagation(); openFolderView(el.dataset.linkId); });
    el.addEventListener('dragover', function(e) { if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.items || [], function(it) { return it.kind === 'file'; })) { e.preventDefault(); e.stopPropagation(); el.classList.add('drop-on'); } });
    el.addEventListener('dragleave', function() { el.classList.remove('drop-on'); });
    el.addEventListener('drop', function(e) {
      el.classList.remove('drop-on');
      var files = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function(f) { return /^image\//.test(f.type); });
      if (!files.length) return;
      e.preventDefault(); e.stopPropagation();
      folderAddFiles(el.dataset.linkId, files);
    });
    if (window.ResizeObserver) {
      var first = true, ro = new ResizeObserver(function() { if (first) { first = false; return; } saveWorkspace(); });
      ro.observe(el);
      el.__cleanupListeners = function() { ro.disconnect(); };
    }
    folderRender(el);
    return el;
  }
  function folderRender(el) {
    if (el.__nb) { nbChanged(el.dataset.linkId, true); return; }
    var f = el.__folder;
    el.querySelector('.fc-name').textContent = f.name;
    el.querySelector('.fc-count').textContent = f.photos.length ? f.photos.length + (f.photos.length === 1 ? ' photo' : ' photos') : 'Empty · drop photos here';
    var mo = el.querySelector('.fc-mosaic'), shown = phSortList(f.photos, f.sort).slice(0, 4);
    mo.className = 'fc-mosaic n' + shown.length;
    var key = shown.map(function(p) { return p.id; }).join(',');
    if (mo.dataset.key === key) return;
    mo.dataset.key = key;
    mo.innerHTML = '';
    if (!shown.length) { mo.innerHTML = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><rect x="6" y="10" width="36" height="28" rx="5" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="17" cy="20" r="3.5" fill="currentColor"/><path d="M8 34l10-9 7 6 6-5 9 8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>'; return; }
    shown.forEach(function(p) { var im = document.createElement('img'); im.alt = ''; im.draggable = false; im.decoding = 'async'; phShowInto(im, p.id, false); mo.appendChild(im); });
  }
  function folderRefreshBadges() { if (fv.open) fvRender(); }
  function folderEl(id) { if (!id) return null; return nbPhotoProxy(id) || layer.querySelector('.folder-card[data-link-id="' + id + '"]'); }
  function folderChange(id, fn) {
    var el = folderEl(id); if (!el) return;
    fn(el.__folder);
    folderRender(el);
    saveWorkspace();
    if (fv.open && fv.id === id) fvRender();
  }
  function folderAllOnBoard() {
    if (NB.ready) return NB.blocks.filter(function(b) { return b.t === 'photos'; }).map(function(b) { var pg = nbPage(b.pg); return { id: b.id, name: (b.name || 'Photos') + (pg ? ' · ' + (pg.title || 'Untitled page') : ''), n: (b.photos || []).length }; });
    return Array.prototype.map.call(layer.querySelectorAll('.folder-card'), function(el) { return { id: el.dataset.linkId, name: el.__folder.name, n: el.__folder.photos.length }; })
      .sort(function(a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); });
  }
  function newFolder(name, at) {
    if (NB.ready) { var nbBl = nbInsert('photos', nbLastId(), { name: name }); return nbPhotoProxy(nbBl.id); }
    var el = createFolder(Object.assign({ name: name }, at || {}), layer);
    document.getElementById('hint').style.display = 'none';
    saveWorkspace();
    return el;
  }

  /* ----- adding photos ----- */
  var phPicker = document.createElement('input'); phPicker.type = 'file'; phPicker.accept = 'image/*'; phPicker.multiple = true; phPicker.hidden = true;
  var phCamera = document.createElement('input'); phCamera.type = 'file'; phCamera.accept = 'image/*'; phCamera.setAttribute('capture', 'environment'); phCamera.hidden = true;
  var phFiles = document.createElement('input'); phFiles.type = 'file'; phFiles.multiple = true; phFiles.hidden = true; phFiles.accept = 'image/*,application/pdf,.pdf';
  document.body.appendChild(phPicker); document.body.appendChild(phCamera); document.body.appendChild(phFiles);
  var phTarget = null;
  /* how: 'cam' (true), 'files', or the gallery */
  function folderPickPhotos(id, how) {
    phTarget = id;
    var inp = (how === true || how === 'cam') ? phCamera : how === 'files' ? phFiles : phPicker;
    inp.value = '';
    inp.click();
  }
  var PH_IMG_RE = /\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i;
  /* one "Add photos" for everything: + opens the system picker straight away. On iPhone that
     sheet already offers Photo Library, Take Photo and Choose File, so our own menu in front of it
     only added a second list of the same choices. */
  function phAddMenu(anchor, id) { folderPickPhotos(id, 'files'); }
  window.NotesinoPhotoMenu = phAddMenu;
  [phPicker, phCamera, phFiles].forEach(function(inp) {
    inp.addEventListener('change', function() {
      var files = Array.prototype.slice.call(inp.files || []), pdfs = [];
      if (inp === phFiles) {
        pdfs = files.filter(function(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); });
        files = files.filter(function(f) { return /^image\//.test(f.type) || PH_IMG_RE.test(f.name); });
      }
      if (pdfs.length && NB.ready && nbBlock(phTarget)) filesAddPdfs(phTarget, pdfs);
      if (!files.length) { if (inp === phFiles && !pdfs.length && inp.files && inp.files.length) showToast('Pick a photo, picture or PDF'); return; }
      var id = phTarget;
      if (!folderEl(id)) { var el = newFolder(folderNameForNow()); id = el.dataset.linkId; openFolderView(id); }
      folderAddFiles(id, files);
    });
  });
  function folderNameForNow() { var d = new Date(); return 'Photos ' + d.getDate() + '.' + (d.getMonth() + 1) + '.'; }
  async function folderAddFiles(id, files) {
    var me = folderMe(), b = activeBoard(), room = b && b.room ? b.room.id : '';
    var done = 0, failed = 0;
    fvProgress(0, files.length);
    for (var i = 0; i < files.length; i++) {
      try {
        var prep = await phPrepare(files[i]);
        var pid = phNewId();
        await phPut({ id: pid, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: room });
        var item = { id: pid, name: phDefaultName(files[i], i, files.length), at: Date.now(), w: prep.w, h: prep.h };
        if (me.by) { item.by = me.by; item.byName = me.name; }
        folderChange(id, function(f) { f.photos.push(item); });
        done++;
      } catch (e) { failed++; }
      fvProgress(done + failed, files.length);
    }
    fvProgress(-1);
    showToast(done ? 'Added ' + done + (done === 1 ? ' photo' : ' photos') + (failed ? ' · ' + failed + ' could not be read' : '') : 'Those files could not be read as photos');
    if (!phRelay()) showToast('Saved on this device. Sign in with Multiflow to back them up.');
    phFlush();
  }

  /* ----- the gallery ----- */
  var fv = { open: false, id: null, select: false, picked: {} };
  var fvEl = document.createElement('div');
  fvEl.className = 'fv-sheet'; fvEl.hidden = true;
  fvEl.setAttribute('role', 'dialog'); fvEl.setAttribute('aria-modal', 'true'); fvEl.setAttribute('aria-label', 'Folder');
  fvEl.innerHTML =
    '<header class="fv-head"><button type="button" class="fv-back" aria-label="Back to the board"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
    '<input class="fv-name" aria-label="Folder name" maxlength="60"><button type="button" class="fv-selbtn">Select</button></header>' +
    '<div class="fv-bar"><span class="fv-count"></span><label class="fv-sortl">Sort <select class="fv-sort"><option value="az">Name A–Z</option><option value="za">Name Z–A</option><option value="new">Newest</option><option value="old">Oldest</option></select></label></div>' +
    '<div class="fv-note" hidden></div><div class="fv-progress" hidden><i></i><span></span></div>' +
    '<div class="fv-grid"></div>' +
    '<footer class="fv-foot">' +
    '<button type="button" class="fv-addp"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Add photos</button></footer>' +
    '<footer class="fv-selfoot" hidden><span class="fv-picked"></span><button type="button" class="fv-move">Move to…</button><button type="button" class="fv-del">Delete</button></footer>';
  document.body.appendChild(fvEl);
  var fvGrid = fvEl.querySelector('.fv-grid'), fvName = fvEl.querySelector('.fv-name'), fvSort = fvEl.querySelector('.fv-sort');

  function openFolderView(id, photoId) {
    if (!folderEl(id)) return;
    fv.open = true; fv.id = id; fv.select = false; fv.picked = {};
    fvEl.hidden = false;
    document.body.classList.add('fv-on');
    fvRender();
    requestAnimationFrame(function() { fvEl.classList.add('in'); });
    if (photoId) openViewer(id, photoId);
    phFlush();
  }
  function closeFolderView() {
    if (!fv.open) return;
    fv.open = false;
    fvEl.classList.remove('in');
    document.body.classList.remove('fv-on');
    setTimeout(function() { if (!fv.open) fvEl.hidden = true; }, 220);
  }
  function fvPhotos() { var el = folderEl(fv.id); return el ? phSortList(el.__folder.photos, el.__folder.sort) : []; }
  async function fvRender() {
    var el = folderEl(fv.id);
    if (!el) { closeFolderView(); closeViewer(); return; }
    var f = el.__folder, list = fvPhotos(), pend = {};
    (await phPending()).forEach(function(r) { pend[r.id] = 1; });
    if (document.activeElement !== fvName) fvName.value = f.name;
    fvSort.value = f.sort || 'az';
    fvEl.querySelector('.fv-count').textContent = list.length + (list.length === 1 ? ' photo' : ' photos');
    var note = fvEl.querySelector('.fv-note'), b = activeBoard();
    note.hidden = !!(phRelay() && !(b && b.room && !b.room.mine));
    note.textContent = !phRelay() ? 'Photos are saved on this device. Sign in with Multiflow to back them up and see them everywhere.' : 'Shared board: you can add, rename and move photos. Only the owner can delete.';
    fvEl.classList.toggle('selecting', fv.select);
    fvEl.querySelector('.fv-selbtn').textContent = fv.select ? 'Done' : 'Select';
    fvEl.querySelector('.fv-foot').hidden = fv.select;
    fvEl.querySelector('.fv-selfoot').hidden = !fv.select;
    var n = Object.keys(fv.picked).length;
    fvEl.querySelector('.fv-picked').textContent = n ? n + ' selected' : 'Tap photos to select';
    fvEl.querySelector('.fv-move').disabled = !n;
    var delBtn = fvEl.querySelector('.fv-del'); delBtn.hidden = !folderCanDelete(); delBtn.disabled = !n;
    var keep = {};
    Array.prototype.forEach.call(fvGrid.children, function(t) { keep[t.dataset.id] = t; });
    fvGrid.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('div'); empty.className = 'fv-empty';
      empty.innerHTML = '<b>No photos yet</b><span>Add photos of notes, worksheets or the board. Pick several at once.</span>';
      fvGrid.appendChild(empty);
    }
    list.forEach(function(p) {
      var t = keep[p.id];
      if (!t) {
        t = document.createElement('button'); t.type = 'button'; t.className = 'fv-tile'; t.dataset.id = p.id;
        t.innerHTML = '<span class="fv-img"><img alt="" draggable="false" decoding="async"></span><span class="fv-cap"></span><span class="fv-tick" aria-hidden="true"></span><span class="fv-up" title="Waiting to upload" aria-hidden="true"></span>';
        phShowInto(t.querySelector('img'), p.id, false);
      }
      t.querySelector('.fv-cap').textContent = p.name;
      t.setAttribute('aria-label', p.name);
      t.classList.toggle('picked', !!fv.picked[p.id]);
      t.classList.toggle('pending', !!pend[p.id]);
      fvGrid.appendChild(t);
    });
  }
  function fvProgress(done, total) {
    var bar = fvEl.querySelector('.fv-progress');
    if (done < 0) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.querySelector('i').style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    bar.querySelector('span').textContent = 'Adding ' + Math.min(total, done + 1) + ' of ' + total + '…';
  }
  fvEl.querySelector('.fv-back').addEventListener('click', closeFolderView);
  fvEl.querySelector('.fv-addp').addEventListener('click', function(e) { phAddMenu(e.currentTarget, fv.id); });
  fvEl.querySelector('.fv-selbtn').addEventListener('click', function() { fv.select = !fv.select; fv.picked = {}; fvRender(); });
  fvSort.addEventListener('change', function() { folderChange(fv.id, function(f) { f.sort = fvSort.value; }); });
  fvName.addEventListener('change', function() { var v = fvName.value.trim().slice(0, 60); if (v) folderChange(fv.id, function(f) { f.name = v; }); else fvRender(); });
  fvName.addEventListener('keydown', function(e) { if (e.key === 'Enter') fvName.blur(); });
  fvGrid.addEventListener('click', function(e) {
    var t = e.target.closest('.fv-tile'); if (!t) return;
    if (fv.select) { if (fv.picked[t.dataset.id]) delete fv.picked[t.dataset.id]; else fv.picked[t.dataset.id] = 1; fvRender(); return; }
    openViewer(fv.id, t.dataset.id);
  });
  fvEl.querySelector('.fv-move').addEventListener('click', function() { folderMoveDialog(fv.id, Object.keys(fv.picked), function() { fv.select = false; fv.picked = {}; fvRender(); }); });
  fvEl.querySelector('.fv-del').addEventListener('click', function() {
    var ids = Object.keys(fv.picked);
    if (!ids.length || !folderCanDelete()) return;
    folderRemovePhotos(fv.id, ids);
    fv.select = false; fv.picked = {}; fvRender();
  });
  function folderRemovePhotos(id, ids) {
    var set = {}; ids.forEach(function(x) { set[x] = 1; });
    folderChange(id, function(f) { f.photos = f.photos.filter(function(p) { return !set[p.id]; }); });
    phQueueDelete(ids);
    showToast(ids.length === 1 ? 'Photo deleted' : ids.length + ' photos deleted', window.NotesinoUndo);
  }

  /* Move photos to another folder (or a new one) on this board. */
  var mvEl = document.createElement('div'); mvEl.className = 'fv-move-sheet'; mvEl.hidden = true;
  mvEl.innerHTML = '<div class="fv-move-card" role="dialog" aria-label="Move to folder"><h3>Move to</h3><div class="fv-move-list"></div><button type="button" class="fv-move-new">New folder…</button><button type="button" class="fv-move-cancel">Cancel</button></div>';
  document.body.appendChild(mvEl);
  function folderMoveDialog(fromId, ids, done) {
    if (!ids.length) return;
    var list = mvEl.querySelector('.fv-move-list'); list.innerHTML = '';
    var finish = function(toId) { mvEl.hidden = true; if (toId) folderMovePhotos(fromId, toId, ids); if (done) done(); };
    folderAllOnBoard().forEach(function(f) {
      if (f.id === fromId) return;
      var b = document.createElement('button'); b.type = 'button'; b.className = 'fv-move-item';
      b.innerHTML = '<span class="fv-move-ico"></span><b></b><span></span>';
      b.querySelector('b').textContent = f.name; b.querySelector('span:last-child').textContent = f.n + (f.n === 1 ? ' photo' : ' photos');
      b.addEventListener('click', function() { finish(f.id); });
      list.appendChild(b);
    });
    if (!list.children.length) list.innerHTML = '<p class="fv-move-none">No other folders on this board yet.</p>';
    mvEl.querySelector('.fv-move-new').onclick = function() {
      var name = window.prompt('Name of the new folder', '');
      if (!name || !name.trim()) return;
      var src = folderEl(fromId);
      var at = src ? { x: (parseFloat(src.style.left) || 0) + src.offsetWidth + 24, y: parseFloat(src.style.top) || 0 } : null;
      finish(newFolder(name.trim().slice(0, 60), at).dataset.linkId);
    };
    mvEl.querySelector('.fv-move-cancel').onclick = function() { finish(null); };
    mvEl.hidden = false;
  }
  mvEl.addEventListener('click', function(e) { if (e.target === mvEl) mvEl.hidden = true; });
  function folderMovePhotos(fromId, toId, ids) {
    var a = folderEl(fromId), b = folderEl(toId); if (!a || !b) return;
    var set = {}; ids.forEach(function(x) { set[x] = 1; });
    var moving = a.__folder.photos.filter(function(p) { return set[p.id]; });
    a.__folder.photos = a.__folder.photos.filter(function(p) { return !set[p.id]; });
    b.__folder.photos = b.__folder.photos.concat(moving);
    folderRender(a); folderRender(b);
    saveWorkspace();
    if (fv.open) fvRender();
    showToast('Moved ' + moving.length + (moving.length === 1 ? ' photo' : ' photos') + ' to ' + b.__folder.name);
  }

  /* ----- the full-screen viewer ----- */
  var vw = { open: false, folder: null, list: [], i: 0, z: 1, x: 0, y: 0 };
  var vwEl = document.createElement('div');
  vwEl.className = 'pv'; vwEl.hidden = true;
  vwEl.setAttribute('role', 'dialog'); vwEl.setAttribute('aria-modal', 'true'); vwEl.setAttribute('aria-label', 'Photo');
  vwEl.innerHTML =
    '<div class="pv-track"></div>' +
    '<header class="pv-top"><button type="button" class="pv-close" aria-label="Close"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="pv-title"><b class="pv-name"></b><span class="pv-sub"></span></div><span class="pv-idx"></span></header>' +
    '<button type="button" class="pv-nav pv-prev" aria-label="Previous photo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
    '<button type="button" class="pv-nav pv-next" aria-label="Next photo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>' +
    '<footer class="pv-bot"><button type="button" class="pv-del" aria-label="Delete photo" title="Delete photo"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5a2 2 0 0 0 2 1.5h6a2 2 0 0 0 2-1.5L18 7M9 7V4.5h6V7"/></svg></button></footer>';
  document.body.appendChild(vwEl);
  var vwTrack = vwEl.querySelector('.pv-track');

  function openViewer(folderId, photoId) {
    var el = folderEl(folderId); if (!el) return;
    if (window.NotesinoHideFmt) window.NotesinoHideFmt();
    vw.open = true; vw.folder = folderId;
    vw.list = phSortList(el.__folder.photos, el.__folder.sort);
    vw.i = Math.max(0, vw.list.findIndex(function(p) { return p.id === photoId; }));
    vwBuild();
    vwEl.hidden = false;
    requestAnimationFrame(function() { vwEl.classList.add('in'); vwGo(vw.i, true); });
  }
  function closeViewer() {
    if (!vw.open) return;
    vw.open = false; vwSendView();
    vwEl.classList.remove('in');
    setTimeout(function() { if (!vw.open) { vwEl.hidden = true; vwTrack.innerHTML = ''; } }, 200);
  }
  function vwBuild() {
    vwTrack.innerHTML = '';
    vw.list.forEach(function(p, i) {
      var s = document.createElement('div'); s.className = 'pv-slide'; s.dataset.i = i; s.dataset.id = p.id;
      var im = document.createElement('img'); im.alt = p.name; im.draggable = false;
      s.appendChild(im); vwTrack.appendChild(s);
    });
    vwBar();
  }
  function vwLoad(i) {
    [i - 1, i, i + 1].forEach(function(k) {
      var s = vwTrack.children[k]; if (!s || s.dataset.loaded) return;
      s.dataset.loaded = '1';
      var im = s.querySelector('img'), id = vw.list[k].id;
      phShowInto(im, id, 'thumb');
      phURL(id, 'mid').then(function(u) { if (u && im.dataset.ph === id && !im.dataset.full) im.src = u; });
    });
  }
  function vwGo(i, instant) {
    i = Math.max(0, Math.min(vw.list.length - 1, i));
    vwZoom(1, 0, 0);
    vp.pts = {}; vp.start = null; vp.lastTap = 0;
    if (i !== vw.i) vw.moving = Date.now();
    vw.i = i;
    vwPlace(instant);
    vwLoad(i); vwBar(); vwSendView();
    if (window.NotesinoPaintViews) window.NotesinoPaintViews();
  }
  /* 1.80 carousel: the photo in the middle, its neighbours small and faded at the sides */
  function vwPlace(instant) {
    vwTrack.classList.toggle('instant', !!instant);
    Array.prototype.forEach.call(vwTrack.children, function(s, k) {
      var d = k - vw.i; s.dataset.pos = d === 0 ? 'cur' : d === -1 ? 'prev' : d === 1 ? 'next' : d < 0 ? 'far-prev' : 'far-next';
      s.style.transform = '';
    });
    if (instant) requestAnimationFrame(function() { vwTrack.classList.remove('instant'); });
  }
  function vwSendView() {
    try { if (live.status === 'on' && live.boardId === nbBoardIdNow()) liveSend({ t: 'view', b: vw.open ? (vw.folder || '') : '', i: vw.open && vw.list[vw.i] ? vw.list[vw.i].id : '' }); } catch (e) {}
  }
  function vwBar() {
    var p = vw.list[vw.i]; if (!p) return;
    vwEl.querySelector('.pv-name').textContent = nsPhotoName(p.name, p.at);
    var d = p.at ? new Date(p.at) : null;
    vwEl.querySelector('.pv-sub').textContent = [p.byName ? 'Added by ' + p.byName : '', d ? d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() : ''].filter(Boolean).join(' · ');
    vwEl.querySelector('.pv-idx').textContent = (vw.i + 1) + ' / ' + vw.list.length;
    vwEl.querySelector('.pv-prev').disabled = vw.i === 0;
    vwEl.querySelector('.pv-next').disabled = vw.i >= vw.list.length - 1;
    vwEl.querySelector('.pv-del').hidden = !folderCanDelete();
  }
  /* 1.9: the faded neighbours are only a preview: they cannot be tapped, the arrows (or a swipe) move */
  function vwImg() { var s = vwTrack.children[vw.i]; return s && s.querySelector('img'); }
  function vwZoom(z, x, y) {
    var im = vwImg(); vw.z = z; vw.x = x; vw.y = y;
    if (im) im.style.transform = z === 1 ? '' : 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')';
    if (im && z > 1.2 && !im.dataset.full && vw.list[vw.i]) {
      im.dataset.full = '1';
      var fid = vw.list[vw.i].id;
      phURL(fid, 'full').then(function(u) { if (u && im.dataset.ph === fid) im.src = u; });
    }
    vwEl.classList.toggle('zoomed', z > 1);
  }
  /* pinch and double-tap zoom; one finger pans a zoomed photo */
  /* 1.82: only a short, still touch is a tap (two quick swipes used to count as a double-tap and zoom in),
     a fresh first finger forgets pointers whose "up" never arrived, and a swipe that starts while the last
     one is still sliding waits for it instead of stacking */
  var vp = { pts: {}, start: null, lastTap: 0, lastTapX: 0, lastTapY: 0, downAt: 0, downX: 0, downY: 0, moved: false };
  vwTrack.addEventListener('pointerdown', function(e) {
    if (e.isPrimary) vp.pts = {};
    if (e.isPrimary) { vp.downAt = Date.now(); vp.downX = e.clientX; vp.downY = e.clientY; vp.moved = false; }
    vp.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(vp.pts);
    if (ids.length === 2) {
      var a = vp.pts[ids[0]], b = vp.pts[ids[1]];
      vp.start = { d: Math.hypot(b.x - a.x, b.y - a.y), z: vw.z, x: vw.x, y: vw.y, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    } else if (ids.length === 1 && vw.z > 1) {
      vp.start = { pan: true, px: e.clientX, py: e.clientY, x: vw.x, y: vw.y };
      try { vwTrack.setPointerCapture(e.pointerId); } catch (err) {}
    } else if (ids.length === 1) {
      vp.start = { swipe: true, px: e.clientX, py: e.clientY };
      vw.drag = false;
    }
  });
  vwTrack.addEventListener('pointermove', function(e) {
    if (!vp.pts[e.pointerId]) return;
    vp.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Math.abs(e.clientX - vp.downX) > 10 || Math.abs(e.clientY - vp.downY) > 10) vp.moved = true;
    var ids = Object.keys(vp.pts);
    if (ids.length === 2 && vp.start && vp.start.d) {
      var a = vp.pts[ids[0]], b = vp.pts[ids[1]];
      var z = Math.max(1, Math.min(6, vp.start.z * Math.hypot(b.x - a.x, b.y - a.y) / vp.start.d));
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      vwZoom(z, z === 1 ? 0 : vp.start.x + (mx - vp.start.mx), z === 1 ? 0 : vp.start.y + (my - vp.start.my));
      e.preventDefault();
    } else if (vp.start && vp.start.pan) {
      vwZoom(vw.z, vp.start.x + e.clientX - vp.start.px, vp.start.y + e.clientY - vp.start.py);
      e.preventDefault();
    } else if (vp.start && vp.start.swipe && Date.now() - (vw.moving || 0) > 220) {
      var dx = e.clientX - vp.start.px;
      if (Math.abs(dx) > 6) { vw.drag = true; vwTrack.classList.add('instant'); var cs = vwTrack.children[vw.i]; if (cs) cs.style.transform = 'translateX(' + dx + 'px)'; }
    }
  });
  function vpEnd(e) {
    var wasTap = e.isPrimary && !vp.moved && Date.now() - vp.downAt < 250 && Object.keys(vp.pts).length <= 1;
    if (vp.start && vp.start.swipe && vw.drag) {
      var dx = e.clientX - vp.start.px; vwTrack.classList.remove('instant');
      if (dx < -60 && vw.i < vw.list.length - 1) vwGo(vw.i + 1); else if (dx > 60 && vw.i > 0) vwGo(vw.i - 1); else vwPlace(false);
      setTimeout(function() { vw.drag = false; }, 50);
      wasTap = false;
    } else if (vp.start && vp.start.pan && vw.z > 1 && e.type === 'pointerup') {
      /* zoomed and pushed past the edge of the photo: the next photo, like a photo app */
      var im = vwImg(), r = im && im.getBoundingClientRect(), dxp = e.clientX - vp.start.px;
      if (r && Math.abs(dxp) > 80 && ((dxp < 0 && r.right < window.innerWidth - 40 && vw.i < vw.list.length - 1) || (dxp > 0 && r.left > 40 && vw.i > 0))) vwGo(vw.i + (dxp < 0 ? 1 : -1));
    }
    delete vp.pts[e.pointerId];
    if (Object.keys(vp.pts).length < 2 && vp.start && vp.start.d) vp.start = null;
    if (!Object.keys(vp.pts).length) {
      vp.start = null;
      if (e.type === 'pointerup' && e.pointerType !== 'mouse' && wasTap) {
        var now = Date.now();
        if (now - vp.lastTap < 300 && Math.abs(e.clientX - vp.lastTapX) < 30 && Math.abs(e.clientY - vp.lastTapY) < 30) { vp.lastTap = 0; vwDoubleTap(e); }
        else { vp.lastTap = now; vp.lastTapX = e.clientX; vp.lastTapY = e.clientY; }
      } else if (!wasTap) vp.lastTap = 0;
    }
  }
  vwTrack.addEventListener('pointerup', vpEnd);
  vwTrack.addEventListener('pointercancel', vpEnd);
  vwTrack.addEventListener('dblclick', vwDoubleTap);
  function vwDoubleTap(e) {
    /* only the photo in the middle zooms, and never from clicks that were really "next, next" on the arrows */
    if (Date.now() - (vw.moving || 0) < 600) return;
    var sl = vwTrack.children[vw.i], sr = sl && sl.getBoundingClientRect();
    if (!sr || e.clientX < sr.left || e.clientX > sr.right || e.clientY < sr.top || e.clientY > sr.bottom) return;
    if (vw.z > 1) { vwZoom(1, 0, 0); return; }
    vwZoomAt(2.5, e.clientX, e.clientY);
  }
  function vwZoomAt(z, px, py) {
    z = Math.max(1, Math.min(6, z));
    if (z === 1) { vwZoom(1, 0, 0); return; }
    var r = vwTrack.getBoundingClientRect(), cx = px - r.left - r.width / 2, cy = py - r.top - r.height / 2, k = z / vw.z;
    vwZoom(z, cx - k * (cx - vw.x), cy - k * (cy - vw.y));
  }
  vwTrack.addEventListener('wheel', function(e) {
    e.preventDefault();
    vwZoomAt(vw.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
  }, { passive: false });
  vwEl.querySelector('.pv-close').addEventListener('click', closeViewer);
  vwEl.querySelector('.pv-prev').addEventListener('click', function() { vwGo(vw.i - 1); });
  vwEl.querySelector('.pv-next').addEventListener('click', function() { vwGo(vw.i + 1); });
  ['.pv-prev', '.pv-next'].forEach(function(q) { vwEl.querySelector(q).addEventListener('dblclick', function(e) { e.preventDefault(); e.stopPropagation(); }); });
  /* tap the name to rename it right there */
  vwEl.querySelector('.pv-name').addEventListener('click', function() {
    var p = vw.list[vw.i], nameEl = this; if (!p || document.body.classList.contains('nb-ro') || nameEl.querySelector('input')) return;
    var inp = document.createElement('input'); inp.className = 'pv-rename-inp'; inp.value = p.name || ''; inp.maxLength = 80; inp.setAttribute('aria-label', 'Photo name');
    nameEl.textContent = ''; nameEl.appendChild(inp); inp.focus(); inp.select();
    var done = false, finish = function(save) {
      if (done) return; done = true;
      var name = inp.value.trim().slice(0, 80);
      if (save && name && name !== p.name) { folderChange(vw.folder, function(f) { f.photos.forEach(function(q) { if (q.id === p.id) q.name = name; }); }); p.name = name; }
      vwBar();
    };
    inp.addEventListener('keydown', function(e) { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', function() { finish(true); });
  });
  vwEl.querySelector('.pv-del').addEventListener('click', function() {
    var p = vw.list[vw.i]; if (!p || !folderCanDelete()) return;
    folderRemovePhotos(vw.folder, [p.id]);
    vwRefresh();
  });
  function vwRefresh() {
    var el = folderEl(vw.folder); if (!el) { closeViewer(); return; }
    var cur = vw.list[vw.i] && vw.list[vw.i].id;
    vw.list = phSortList(el.__folder.photos, el.__folder.sort);
    if (!vw.list.length) { closeViewer(); return; }
    var i = vw.list.findIndex(function(p) { return p.id === cur; });
    vwBuild(); vwGo(i < 0 ? Math.min(vw.i, vw.list.length - 1) : i, true);
  }
  document.addEventListener('keydown', function(e) {
    if (vw.open) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeViewer(); }
      else if (e.key === 'ArrowLeft') vwGo(vw.i - 1);
      else if (e.key === 'ArrowRight') vwGo(vw.i + 1);
      return;
    }
    if (fv.open && e.key === 'Escape' && document.activeElement !== fvName) { e.preventDefault(); e.stopPropagation(); if (!mvEl.hidden) mvEl.hidden = true; else closeFolderView(); }
  }, true);

  /* someone on a shared board changed a folder: keep open views current */
  function folderAfterRemote() {
    if (fv.open) fvRender();
    if (vw.open) vwRefresh();
  }

  /* add menu */
  document.getElementById('addFolder').addEventListener('click', function() {
    addMenu.classList.remove('open');
    var name = window.prompt('Folder name', 'New folder');
    if (name === null) return;
    var el = newFolder((name.trim() || 'New folder').slice(0, 60));
    btSelect(el);
  });
  document.getElementById('addPhotos').addEventListener('click', function() {
    addMenu.classList.remove('open');
    var sel = bt.sel && bt.sel.classList.contains('folder-card') ? bt.sel.dataset.linkId : null;
    folderPickPhotos(sel, false);
  });

  /* ---------- Free-floating video (Insert Media — video branch) ----------
     A video needs its own native <video controls> UI to stay reachable
     for play/pause/seek/volume, so unlike free-image (which is draggable
     everywhere), this has a dedicated header strip to grab — same
     drag/resize machinery as notes/tables (makeDraggable/makeResizable). */
  function createFreeVideo(data) {
    var fv = document.createElement('div');
    fv.className = 'free-video';
    var defaultPos = screenToCanvas(window.innerWidth / 2 - 110, window.innerHeight / 2 - 90);
    var x = (data && data.x !== undefined) ? data.x : defaultPos.x;
    var y = (data && data.y !== undefined) ? data.y : defaultPos.y;
    fv.style.left = x + 'px';
    fv.style.top = y + 'px';
    fv.style.width = ((data && data.w) || 220) + 'px';
    fv.style.height = ((data && data.h) || 160) + 'px';
    fv.style.zIndex = ++topZ;

    var head = document.createElement('div');
    head.className = 'fv-head';
    var grip = document.createElement('div');
    grip.className = 'fv-grip';
    head.appendChild(grip);

    var closeBtn = document.createElement('button');
    closeBtn.className = 'fv-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.setAttribute('aria-label', 'Remove video');
    closeBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
    closeBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (fv.__cleanupListeners) fv.__cleanupListeners();
      fv.remove();
      saveWorkspace();
    });
    head.appendChild(closeBtn);
    fv.appendChild(head);

    var vidClip = document.createElement('div');
    vidClip.className = 'fv-clip';
    var video = document.createElement('video');
    video.src = data.src;
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    vidClip.appendChild(video);
    fv.appendChild(vidClip);


    var fvResizeHandle = document.createElement('div');
    fvResizeHandle.className = 'resize-handle';
    fv.appendChild(fvResizeHandle);

    layer.appendChild(fv);
    giveItemId(fv, data && data.linkId);
    makeDraggable(fv, head);
    makeResizable(fv, fvResizeHandle, 160, 120);
    if (window.ResizeObserver) {
      var roFirstFire = true;
      var ro = new ResizeObserver(function() {
        
        if (roFirstFire) { roFirstFire = false; return; }
        saveWorkspace();
      });
      ro.observe(fv);
      fv.__cleanupListeners = function() { ro.disconnect(); };
    }
    return fv;
  }

  /* ---------- Drag & drop overlay (images and videos - "Insert Media") ---------- */
  var dropOverlay = document.getElementById('dropOverlay');
  var mediaFileInput = document.getElementById('mediaFileInput');
  var dragCounter = 0;
  /* Everything is stored inline (data URLs, in localStorage/live-room
     sync) rather than uploaded anywhere, so there's no hard cap - just a
     friendly heads-up past a size where that storage tends to get iffy. */
  var MEDIA_WARN_BYTES = 20 * 1024 * 1024;


  document.getElementById('undoBtn').addEventListener('click', function() { performUndo(); });
  document.getElementById('redoBtn').addEventListener('click', function() { performRedo(); });
  document.getElementById('zoomFitBtn').addEventListener('click', function() { zoomToFitCanvas(); });

