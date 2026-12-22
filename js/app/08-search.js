/** Search across boards, notebooks and the timetable; item ids.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Search ----------
     One window (the icon in the top bar, or Ctrl K) over notebooks, lessons, reminders, homework, tests and
     grades. Picking a result closes the window and opens that thing. */
  var searchBtn = document.getElementById('searchBtn');
  var searchInput = document.getElementById('searchInput');
  var searchResultsEl = document.getElementById('searchResults');

  function stripTagsForSearch(html) {
    var scratch = document.createElement('div');
    scratch.innerHTML = html || '';
    return scratch.textContent || '';
  }

  function escapeHtmlForSearch(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function makeSearchSnippet(text, query) {
    text = text.replace(/\s+/g, ' ').trim();
    var idx = text.toLowerCase().indexOf(query);
    if (idx === -1) return escapeHtmlForSearch(text.slice(0, 60));
    var start = Math.max(0, idx - 18);
    var end = Math.min(text.length, idx + query.length + 34);
    var snippet = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
    var esc = escapeHtmlForSearch(snippet);
    var reIdx = esc.toLowerCase().indexOf(query.toLowerCase());
    if (reIdx !== -1) {
      esc = esc.slice(0, reIdx) + '<b>' + esc.slice(reIdx, reIdx + query.length) + '</b>' + esc.slice(reIdx + query.length);
    }
    return esc;
  }

  function highlightAfterJump(el) {
    el.classList.remove('search-highlight');
    void el.offsetWidth; /* restart the animation if it's already mid-pulse */
    el.classList.add('search-highlight');
    setTimeout(function() { el.classList.remove('search-highlight'); }, 1700);
  }

  function jumpToCanvasEl(el) {
    var vpW = canvasViewport.clientWidth;
    var vpH = canvasViewport.clientHeight;
    var targetZoom = Math.max(CANVAS_ZOOM_MIN, Math.min(CANVAS_ZOOM_MAX, canvasZoom < 0.5 ? 1 : canvasZoom));
    var centerX = el.offsetLeft + el.offsetWidth / 2;
    var centerY = el.offsetTop + el.offsetHeight / 2;
    canvasZoom = targetZoom;
    canvasPanX = vpW / 2 - centerX * targetZoom;
    canvasPanY = vpH / 2 - centerY * targetZoom;
    layer.style.transition = 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)';
    applyCanvasTransform();
    canvasSaveViewDebounced();
    setTimeout(function() { layer.style.transition = ''; }, 380);
    setTimeout(function() { highlightAfterJump(el); }, 200);
  }

  function jumpToTimetableCell(key, week) {
    openSectionWindow('timetable');
    if (week && timetable.rotation.enabled && week !== ttViewWeek) {
      setViewWeek(week);
    }
    setTimeout(function() {
      var cellEl = ttCellEls[key];
      if (!cellEl) return;
      cellEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      setTimeout(function() { highlightAfterJump(cellEl); }, 250);
    }, 50);
  }

  function jumpToSubject(id) {
    openSectionWindow('timetable');
  }

  function runSearch(rawQuery) {
    var query = rawQuery.trim().toLowerCase();
    searchResultsEl.innerHTML = '';
    if (!query) return;

    var matches = [];

    nbSearch(query, matches);
    var hit = function(t) { return String(t || '').toLowerCase().indexOf(query) !== -1; };
    var soon = function(ms) { var d = new Date(ms); return d.getDate() + '. ' + (d.getMonth() + 1) + '.'; };
    (window.NotesinoReminders ? window.NotesinoReminders.getAll() : []).forEach(function(r) {
      if (hit(r.title) || hit(r.subject)) matches.push({ kind: r.kind === 'homework' ? 'Homework' : r.kind === 'test' ? 'Test' : 'Reminder', snippet: makeSearchSnippet([r.title, r.subject, r.start ? soon(r.due || r.start) : ''].filter(Boolean).join(' · '), query), action: function() { openSectionWindow('reminders'); } });
    });
    var gradeSeen = {};
    (loadGrades().grades || []).forEach(function(g) {
      var s = g.subject || g.short || ''; if (!s || gradeSeen[s] || !hit(s)) return; gradeSeen[s] = 1;
      matches.push({ kind: 'Grades', snippet: makeSearchSnippet(s, query), action: function() { openGradesSheet(); GR.subj = s; renderGrades(); } });
    });

    var lessonSeen = {};
    ['A', 'B'].forEach(function(week) {
      var cellsMap = ttCellsForWeek(week);
      if (week === 'B' && !timetable.rotation.enabled) return;
      Object.keys(cellsMap || {}).forEach(function(key) {
        var cell = cellsMap[key];
        if (!cell) return;
        var combined = [stripTagsForSearch(cell.subject), cell.room, cell.teacher].filter(Boolean).join(' · ');
        if (combined.toLowerCase().indexOf(query) !== -1 && !lessonSeen[combined]) {
          lessonSeen[combined] = 1;
          var label = 'Lesson';
          matches.push({ kind: label, snippet: makeSearchSnippet(combined, query), action: function() { jumpToTimetableCell(key, week); } });
        }
      });
    });

    subjects.forEach(function(s) {
      var combined = s.name + ' ' + stripTagsForSearch(subjectQuickNotes[s.id] || '');
      if (combined.toLowerCase().indexOf(query) !== -1) {
        matches.push({ kind: 'Subject', snippet: makeSearchSnippet(combined, query), action: function() { jumpToSubject(s.id); } });
      }
    });

    if (!matches.length) {
      var empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = 'No matches';
      searchResultsEl.appendChild(empty);
      return;
    }

    matches.slice(0, 30).forEach(function(m) {
      var item = document.createElement('button');
      item.className = 'add-menu-item search-result-item';
      item.type = 'button';
      item.innerHTML = '<span class="search-result-t no-i18n">' + m.snippet + '</span>'; item.appendChild(ttEl('span', 'search-result-kind', m.kind));
      item.addEventListener('click', function() {
        closeSheets();
        m.action();
      });
      searchResultsEl.appendChild(item);
    });
  }

  function openSearch() {
    addMenu.classList.remove('open'); moreMenu.classList.remove('open');
    var sh = document.getElementById('searchSheet'); if (!sh.classList.contains('open')) openSheet(sh);
    searchInput.focus(); searchInput.select();
  }
  searchBtn.addEventListener('click', openSearch);
  document.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openSearch(); }
  });
  searchInput.addEventListener('input', function() { runSearch(searchInput.value); });
  searchInput.addEventListener('keydown', function(e) {
    var first = searchResultsEl.querySelector('.search-result-item');
    if (first && e.key === 'Enter') { e.preventDefault(); first.click(); }
    if (first && e.key === 'ArrowDown') { e.preventDefault(); first.focus(); }
  });
  searchResultsEl.addEventListener('keydown', function(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
    var n = document.activeElement[e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling']; (n || (e.key === 'ArrowUp' ? searchInput : document.activeElement)).focus();
  });

  function showOverlay() { dropOverlay.classList.add('show'); }
  function hideOverlay() { dropOverlay.classList.remove('show'); dragCounter = 0; }

  document.getElementById('addMedia').addEventListener('click', function() {
    /* Touch devices have no real drag-and-drop \u2014 go straight to the native
       photo/video picker (Photo Library, Take Photo/Video, Choose File on
       iOS; similar chooser on Android) instead of showing the drop
       overlay. */
    if (isTouchDevice) {
      mediaFileInput.click();
    } else {
      showOverlay();
    }
    addMenu.classList.remove('open');
  });

  document.getElementById('dropOverlayClose').addEventListener('click', function(e) {
    e.stopPropagation();
    hideOverlay();
  });

  dropOverlay.addEventListener('click', function(e) {
    if (e.target === dropOverlay) mediaFileInput.click();
  });
  dropOverlay.querySelector('.drop-overlay-box').addEventListener('click', function() {
    mediaFileInput.click();
  });

  /* Images become a free-image card (unchanged); videos become a
     free-video card with native <video controls>. Any other file type
     (accept="image/*,video/*" already steers pickers away from these,
     but a drag-and-drop drop can still bypass that) is ignored. */
  /* A photo put straight on the board is kept like folder photos: shrunk,
     saved on this device and uploaded, so everyone on a shared board sees it. */
  async function boardImageFromFile(file) {
    try {
      var prep = await phPrepare(file), id = phNewId(), b = activeBoard();
      await phPut({ id: id, full: prep.full, mid: prep.mid, thumb: prep.thumb, pending: true, room: b && b.room ? b.room.id : '' });
      var w = 260, h = Math.round(260 * prep.h / Math.max(1, prep.w));
      var pos = screenToCanvas(window.innerWidth / 2 - w / 2, window.innerHeight / 2 - h / 2);
      createFreeImage({ ph: id, x: pos.x, y: pos.y, w: w, h: h });
      document.getElementById('hint').style.display = 'none';
      saveWorkspace();
      phFlush();
    } catch (e) { showToast('That photo could not be read'); }
  }

  function handleMediaFile(file) {
    if (!file) return;
    var isImage = file.type.indexOf('image/') === 0;
    var isVideo = file.type.indexOf('video/') === 0;
    if (!isImage && !isVideo) return;

    if (file.size > MEDIA_WARN_BYTES) {
      window.alert('That ' + (isVideo ? 'video' : 'image') + ' is ' +
        Math.round(file.size / 1024 / 1024) + 'MB. Everything here is stored ' +
        'directly in the browser (and synced the same way if you\'re in a ' +
        'live room), so a file this large may fail to save or sync ' +
        'reliably \u2014 a shorter clip or smaller file tends to work better.');
    }

    var reader = new FileReader();
    reader.onload = function(ev) {
      var pos = screenToCanvas(
        window.innerWidth / 2 - (isVideo ? 110 : 90),
        window.innerHeight / 2 - 90
      );
      createFreeVideo({ src: ev.target.result, x: pos.x, y: pos.y });
      saveWorkspace();
    };
    if (isImage) { if (NB.ready) nbAddImagesToPage([file]); else boardImageFromFile(file); return; }
    reader.readAsDataURL(file);
  }

  mediaFileInput.addEventListener('change', function(e) {
    var file = e.target.files && e.target.files[0];
    handleMediaFile(file);
    hideOverlay();
    mediaFileInput.value = '';
  });

  ['dragenter'].forEach(function(evt) {
    document.addEventListener(evt, function(e) {
      if (isTouchDevice) return;
      if (!notesSubs.board.classList.contains('active')) return;
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1) {
        dragCounter++;
        showOverlay();
      }
    });
  });

  function folderAtPoint(x, y) {
    var pe = dropOverlay.style.pointerEvents; dropOverlay.style.pointerEvents = 'none';
    var hit = document.elementFromPoint(x, y);
    dropOverlay.style.pointerEvents = pe;
    return hit && hit.closest ? hit.closest('.folder-card') : null;
  }
  var dropFolderHi = null;
  document.addEventListener('dragover', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    e.preventDefault();
    var fc = folderAtPoint(e.clientX, e.clientY);
    if (fc !== dropFolderHi) { if (dropFolderHi) dropFolderHi.classList.remove('drop-on'); dropFolderHi = fc; if (fc) fc.classList.add('drop-on'); }
    dropOverlay.classList.toggle('over-folder', !!fc);
  });

  document.addEventListener('dragleave', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    dragCounter--;
    if (dragCounter <= 0) hideOverlay();
  });

  document.addEventListener('drop', function(e) {
    if (!dropOverlay.classList.contains('show')) return;
    e.preventDefault();
    if (dropFolderHi) { dropFolderHi.classList.remove('drop-on'); dropFolderHi = null; }
    dropOverlay.classList.remove('over-folder');
    var imgs = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function(f) { return /^image\//.test(f.type); });
    var fc = folderAtPoint(e.clientX, e.clientY);
    if (imgs.length && NB.ready) { hideOverlay(); nbAddImagesToPage(imgs); return; }
    if (imgs.length && (fc || imgs.length > 1)) {
      hideOverlay();
      if (!fc) { var at = screenToCanvas(e.clientX - 115, e.clientY - 100); fc = newFolder(folderNameForNow(), { x: at.x, y: at.y }); }
      folderAddFiles(fc.dataset.linkId, imgs);
      return;
    }
    var file = e.dataTransfer.files && e.dataTransfer.files[0];
    handleMediaFile(file);
    hideOverlay();
  });

  /* ---------- Item ids ----------
     Every board item carries a stable id (data-link-id) used for saving,
     undo, live sharing and selection. Lines connecting items were removed;
     connections saved by older versions stay in the board data unchanged. */
  var linkIdSeq = 0;
  function nextLinkId() { return 'x' + (++linkIdSeq) + Math.random().toString(36).slice(2, 10); }
  function giveItemId(el, existingId) { var id = existingId || nextLinkId(); el.dataset.linkId = id; return id; }

