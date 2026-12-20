/** Lesson detail/edit/period sheets, the week A/B toggle, .ics calendar export and term exceptions.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Sheets (lesson details / edit / period edit) ---------- */
  /* sheets opened from another sheet remember where they came from: the arrow goes back one level, the X closes all */
  var sheetStack = [];
  function closeSheets() {
    sheetStack = [];
    Array.prototype.forEach.call(document.querySelectorAll('.sheet.open'), function(sh) { sh.classList.remove('open'); });
    sheetBackdrop.classList.remove('open');
    document.body.classList.remove('sheet-on');
    document.body.classList.remove('lunch-open');
    try { document.dispatchEvent(new Event('sheetclose')); } catch (e) {}
  }
  function sheetBackBtn(el) {
    var row = el.querySelector(':scope > .sheet-title-row'); if (!row) return;
    var b = row.querySelector(':scope > .sheet-back');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'sheet-back'; b.setAttribute('aria-label', 'Back'); b.title = 'Back';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
      b.addEventListener('click', sheetBack);
      row.insertBefore(b, row.firstChild);
    }
    b.hidden = !sheetStack.length;
  }
  function openSheet(el, back) {
    var prev = document.querySelector('.sheet.open'), stack = sheetStack.slice();
    if (back !== true && prev && prev !== el) { stack = stack.filter(function(s) { return s !== el; }); stack.push(prev); }
    if (back !== true && !prev) stack = [];
    closeSheets();
    sheetStack = stack;
    if (window.NotesinoHideFmt) window.NotesinoHideFmt();
    el.classList.add('open');
    sheetBackdrop.classList.add('open');
    document.body.classList.add('sheet-on');
    sheetBackBtn(el);
    requestAnimationFrame(function() { nsSegAll(el); });
    try { document.dispatchEvent(new Event('sheetopen')); } catch (e) {}
  }
  function sheetBack() {
    var prev = sheetStack.pop();
    if (!prev) { closeSheets(); return; }
    openSheet(prev, true);
    try { prev.dispatchEvent(new CustomEvent('sheetback')); } catch (e) {}
  }
  window.NotesinoSheetBack = sheetBack;
  window.NotesinoCloseSheets = closeSheets;
  sheetBackdrop.addEventListener('click', closeSheets);
  Array.prototype.forEach.call(document.querySelectorAll('[data-sheet-close]'), function(b) { b.addEventListener('click', closeSheets); });
  document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && sheetBackdrop.classList.contains('open')) { if (sheetStack.length) sheetBack(); else closeSheets(); } });

  function ttSheetRow(label, value) {
    if (!value) return null;
    var r = ttEl('div', 'sheet-kv');
    r.appendChild(ttEl('span', 'sheet-k', label));
    r.appendChild(ttEl('span', 'sheet-v', value));
    return r;
  }

  function ttOpenLesson(dIdx, pIdx) {
    var entry = ttCellsForWeek(ttViewWeek)[ttKey(dIdx, pIdx)];
    if (ttHasContent(entry)) ttShowLessonDetail(dIdx, pIdx);
    else if (ttEditMode) ttShowLessonEdit(dIdx, pIdx);
  }

  function ttShowLessonDetail(dIdx, pIdx) {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var entry = cellsMap[ttKey(dIdx, pIdx)] || {};
    var span = ttSpanFor(cellsMap, dIdx, pIdx, entry);
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head');
    head.style.setProperty('--lc', ttColorFor(entry));
    head.appendChild(ttEl('h2', 'sheet-h', ttPlainText(entry.subject) || 'Free period'));
    head.appendChild(ttEl('div', 'sheet-sub', dayName + ' · period ' + ttPeriodNum(pIdx) + (span > 1 ? '–' + ttPeriodNum(Math.min(pIdx + span - 1, timetable.periods.length - 1)) : '') + ' · ' + ttTimeRange(pIdx, span)));
    ttSheetBody.appendChild(head);
    [ttSheetRow('Room', entry.room), ttSheetRow('Teacher', entry.teacher), ttSheetRow('Group', entry.group), ttSheetRow('Status', entry.cancelled ? 'Cancelled' : '')].forEach(function(r) { if (r) ttSheetBody.appendChild(r); });
    var subjectName = ttPlainText(entry.subject);
    var lessonTest = ttTestFor(dIdx, entry, ttViewWeek);
    if (lessonTest) {
      var tr0 = ttEl('div', 'sheet-kv'), tv0 = ttEl('span', 'sheet-v'), dl0 = Math.round((new Date(lessonTest.d.getFullYear(), lessonTest.d.getMonth(), lessonTest.d.getDate()) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5);
      tr0.appendChild(ttEl('span', 'sheet-k', 'Test'));
      tv0.appendChild(ttEl('span', 'no-i18n', TD_DOW[lessonTest.d.getDay()] + ' ' + lessonTest.d.getDate() + '.' + (lessonTest.d.getMonth() + 1) + '. · '));
      tv0.appendChild(ttEl('span', null, dl0 <= 0 ? 'today' : dl0 === 1 ? 'tomorrow' : 'in ' + dl0 + ' days'));
      tr0.appendChild(tv0); ttSheetBody.appendChild(tr0);
    }
    if (subjectName) {
      var noteRow = ttEl('label', 'sheet-note');
      noteRow.appendChild(ttEl('span', 'sheet-k', 'Note'));
      var noteIn = ttInput('text', ttNoteFor(subjectName), 'sheet-note-input');
      noteIn.maxLength = 140;
      noteIn.placeholder = 'Add a one-line note for ' + subjectName;
      noteIn.setAttribute('aria-label', 'One-line note for ' + subjectName);
      var committed = noteIn.value;
      function commitNote() { if (noteIn.value !== committed) { committed = noteIn.value; ttSaveNote(subjectName, noteIn.value); } }
      noteIn.addEventListener('blur', commitNote);
      noteIn.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); commitNote(); noteIn.blur(); } });
      noteRow.appendChild(noteIn);
      ttSheetBody.appendChild(noteRow);
    }
    var actions = ttEl('div', 'sheet-actions');
    if (subjectName) {
      var board = ttEl('button', 'btn btn-secondary', 'Open notebook');
      board.type = 'button';
      board.addEventListener('click', function() { openSubjectBoard(subjectName, ttColorFor(entry)); });
      actions.appendChild(board);
    }
    var edit = ttEl('button', 'btn btn-secondary', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', function() { ttShowLessonEdit(dIdx, pIdx); });
    var close = ttEl('button', 'btn', 'Close');
    close.type = 'button';
    close.addEventListener('click', closeSheets);
    actions.appendChild(edit);
    actions.appendChild(close);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttField(label, input) {
    var wrap = ttEl('label', 'sheet-field');
    wrap.appendChild(ttEl('span', 'sheet-label', label));
    wrap.appendChild(input);
    return wrap;
  }
  function ttInput(type, value, cls) {
    var i = document.createElement('input');
    i.type = type;
    i.value = value || '';
    i.className = 'sheet-input' + (cls ? ' ' + cls : '');
    return i;
  }

  function ttShowLessonEdit(dIdx, pIdx) {
    var cellsMap = ttCellsForWeek(ttViewWeek);
    var key = ttKey(dIdx, pIdx);
    var entry = cellsMap[key] || {};
    var chosenColor = entry.color || null;
    ttSheetBody.innerHTML = '';
    var dayName = DAY_FULL_NAMES[timetable.days[dIdx]] || timetable.days[dIdx];
    ttSheetBody.appendChild(ttEl('h2', 'sheet-h', ttHasContent(entry) ? 'Edit lesson' : 'Add lesson'));
    ttSheetBody.appendChild(ttEl('div', 'sheet-sub', dayName + ' · period ' + ttPeriodNum(pIdx)));
    var subject = ttInput('text', ttPlainText(entry.subject));
    var room = ttInput('text', entry.room);
    var teacher = ttInput('text', entry.teacher);
    var group = ttInput('text', entry.group);
    var spanIn = ttInput('number', String(entry.span || 1));
    spanIn.min = '1';
    spanIn.max = String(timetable.periods.length - pIdx);
    ttSheetBody.appendChild(ttField('Subject', subject));
    ttSheetBody.appendChild(ttField('Room', room));
    ttSheetBody.appendChild(ttField('Teacher', teacher));
    ttSheetBody.appendChild(ttField('Group', group));
    ttSheetBody.appendChild(ttField('Periods long', spanIn));
    var freeRow = ttEl('label', 'sheet-check');
    var free = document.createElement('input');
    free.type = 'checkbox';
    free.checked = !!entry.free;
    freeRow.appendChild(free);
    freeRow.appendChild(ttEl('span', null, 'Free period'));
    ttSheetBody.appendChild(freeRow);

    var sw = ttEl('div', 'sheet-swatches');
    function paintSwatches() {
      Array.prototype.forEach.call(sw.children, function(b) { b.classList.toggle('on', (b.getAttribute('data-c') || '') === (chosenColor || '')); });
    }
    TIMETABLE_COLORS.concat(['']).forEach(function(c) {
      var b = ttEl('button', 'sheet-swatch' + (c ? '' : ' none'));
      b.type = 'button';
      b.setAttribute('data-c', c);
      b.setAttribute('aria-label', c ? 'Color ' + c : 'Automatic color');
      if (c) b.style.background = c;
      b.addEventListener('click', function() { chosenColor = c || null; paintSwatches(); });
      sw.appendChild(b);
    });
    paintSwatches();
    ttSheetBody.appendChild(ttEl('span', 'sheet-label', 'Color'));
    ttSheetBody.appendChild(sw);

    var actions = ttEl('div', 'sheet-actions');
    var save = ttEl('button', 'btn', 'Save');
    save.type = 'button';
    save.addEventListener('click', function() {
      var name = subject.value.trim();
      if (!name && !free.checked) { delete cellsMap[key]; }
      else {
        var next = {
          subject: escapeHtmlForSearch(name),
          room: room.value.trim(),
          teacher: teacher.value.trim(),
          group: group.value.trim(),
          free: free.checked,
          cancelled: !!entry.cancelled
        };
        var sp = Math.max(1, Math.min(parseInt(spanIn.value, 10) || 1, timetable.periods.length - pIdx));
        if (sp > 1) next.span = sp;
        if (entry.short && ttPlainText(entry.subject) === name) next.short = entry.short;
        if (chosenColor) next.color = chosenColor;
        cellsMap[key] = next;
      }
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var clear = ttEl('button', 'btn btn-secondary', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', function() {
      delete cellsMap[key];
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var cancel = ttEl('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', closeSheets);
    actions.appendChild(save);
    if (ttHasContent(entry)) actions.appendChild(clear);
    actions.appendChild(cancel);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttShowPeriodEdit(pIdx) {
    var period = timetable.periods[pIdx];
    ttSheetBody.innerHTML = '';
    ttSheetBody.appendChild(ttEl('h2', 'sheet-h', 'Edit period'));
    var num = ttInput('text', ttPeriodNum(pIdx));
    var start = ttInput('time', period.start);
    var end = ttInput('time', period.end);
    ttSheetBody.appendChild(ttField('Number / name', num));
    ttSheetBody.appendChild(ttField('Starts', start));
    ttSheetBody.appendChild(ttField('Ends', end));
    var actions = ttEl('div', 'sheet-actions');
    var save = ttEl('button', 'btn', 'Save');
    save.type = 'button';
    save.addEventListener('click', function() {
      period.num = num.value.trim();
      period.start = start.value;
      period.end = end.value;
      saveWorkspace();
      pushTimetableToNative();
      closeSheets();
      renderTimetable();
    });
    var cancel = ttEl('button', 'btn btn-secondary', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', closeSheets);
    actions.appendChild(save);
    actions.appendChild(cancel);
    ttSheetBody.appendChild(actions);
    openSheet(ttSheet);
  }

  function ttSetView(mode) {
    ttViewMode = mode;
    settings.defaultView = mode;
    saveSettings();
    renderTimetable();
    if (typeof refreshSettingsUi === 'function') refreshSettingsUi();
  }
  ttViewWeekBtn.addEventListener('click', function() { ttSetView('week'); });
  ttViewDayBtn.addEventListener('click', function() { ttSetView('day'); });

  /* Options menu */
  var ttMenuBtn = document.getElementById('ttMenuBtn');
  var ttMenu = document.getElementById('ttMenu');
  var ttEditToggle = document.getElementById('ttEditToggle');
  ttMenuBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    var open = !ttMenu.classList.contains('open');
    ttMenu.classList.toggle('open', open);
    ttMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  ttMenu.addEventListener('pointerdown', function(e) { e.stopPropagation(); });
  document.addEventListener('pointerdown', function(e) {
    if (!e.target.closest('#ttMenuWrap')) ttMenu.classList.remove('open');
  });
  ttMenu.addEventListener('click', function(e) {
    if (e.target.closest('.add-menu-item')) ttMenu.classList.remove('open');
  });
  ttEditToggle.addEventListener('click', function() {
    ttEditMode = !ttEditMode;
    ttEditToggle.textContent = ttEditMode ? 'Done editing' : 'Edit timetable';
    ttMenu.classList.remove('open');
    renderTimetable();
  });

  ttAddPeriodBtn.addEventListener('click', function() {
    if (timetable.periods.length >= 14) return;
    timetable.periods.push({ start: '', end: '' });
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttRemovePeriodBtn.addEventListener('click', function() {
    if (timetable.periods.length <= 1) return;
    var removedIdx = timetable.periods.length - 1;
    timetable.periods.pop();
    timetable.days.forEach(function(d, dIdx) {
      delete timetable.cells[ttKey(dIdx, removedIdx)];
      delete timetable.cellsB[ttKey(dIdx, removedIdx)];
    });
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttAddDayBtn.addEventListener('click', function() {
    var next = DAY_ORDER.filter(function(d) { return timetable.days.indexOf(d) === -1; })[0];
    if (!next) return;
    timetable.days.push(next);
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttRemoveDayBtn.addEventListener('click', function() {
    if (timetable.days.length <= 1) return;
    var removedIdx = timetable.days.length - 1;
    timetable.periods.forEach(function(p, pIdx) {
      delete timetable.cells[ttKey(removedIdx, pIdx)];
      delete timetable.cellsB[ttKey(removedIdx, pIdx)];
    });
    timetable.days.pop();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  /* ---------- Week A/B toggle UI ---------- */
  var ttWeekToggleEl = document.getElementById('ttWeekToggle');
  var ttWeekBtnA = document.getElementById('ttWeekBtnA');
  var ttWeekBtnB = document.getElementById('ttWeekBtnB');
  var ttWeekTagA = document.getElementById('ttWeekTagA');
  var ttWeekTagB = document.getElementById('ttWeekTagB');
  var ttRotationToggle = document.getElementById('ttRotationToggle');
  var ttAnchorRow = document.getElementById('ttAnchorRow');
  var ttAnchorDateInput = document.getElementById('ttAnchorDateInput');

  function refreshWeekToggleUI() {
    var enabled = timetable.rotation.enabled;
    ttWeekToggleEl.style.display = enabled ? 'inline-flex' : 'none';
    if (!enabled) return;
    var real = currentRealWeekLetter();
    ttWeekBtnA.classList.toggle('active', ttViewWeek === 'A');
    ttWeekBtnB.classList.toggle('active', ttViewWeek === 'B');
    var T = function(x) { return window.NS_I18N ? NS_I18N.t(x) : x; };
    ['A', 'B'].forEach(function(w) {
      var b = w === 'A' ? ttWeekBtnA : ttWeekBtnB, tag = w === 'A' ? ttWeekTagA : ttWeekTagB;
      /* write only what changed: live updates call this often, and every attribute write wakes the translator */
      if (tag.textContent) tag.textContent = '';
      b.classList.toggle('now', real === w);
      var l = T('Week ' + w) + ' · ' + T(real === w ? 'this week' : 'next week'), pr = ttViewWeek === w ? 'true' : 'false';
      if (b.getAttribute('aria-label') !== l) { b.setAttribute('aria-label', l); b.title = l; }
      if (b.getAttribute('aria-pressed') !== pr) b.setAttribute('aria-pressed', pr);
    });
  }

  function setViewWeek(week) {
    var turn = week !== ttViewWeek ? (week === 'B' ? 'ns-turn-l' : 'ns-turn-r') : '';
    ttViewWeek = week;
    refreshWeekToggleUI();
    renderTimetable();
    /* 1.91: switching weeks turns the page: the grid slides in from the side the new week lies on */
    var tw = document.getElementById('ttWrap');
    if (turn && tw) { tw.classList.remove('ns-turn-l', 'ns-turn-r'); void tw.offsetWidth; tw.classList.add(turn); clearTimeout(tw.__turnT); tw.__turnT = setTimeout(function() { tw.classList.remove(turn); }, 600); }
  }

  ttWeekBtnA.addEventListener('click', function() { setViewWeek('A'); });
  ttWeekBtnB.addEventListener('click', function() { setViewWeek('B'); });

  ttRotationToggle.addEventListener('change', function() {
    timetable.rotation.enabled = ttRotationToggle.checked;
    ttAnchorRow.style.display = ttRotationToggle.checked ? 'flex' : 'none';
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  ttAnchorDateInput.addEventListener('change', function() {
    timetable.rotation.anchorDate = ttAnchorDateInput.value;
    ttViewWeek = defaultViewWeekLetter();
    refreshWeekToggleUI();
    renderTimetable();
    saveWorkspace();
    pushTimetableToNative();
  });

  setInterval(function() {
    updateNextLessonBanner();
    highlightCurrentPeriodCells();
  }, 30000);

  /* ---------- Calendar export (.ics) + term exceptions ----------
     No OAuth/API credentials means no real push integration with Google
     or Apple Calendar — instead the timetable is exported as a standard
     .ics file (one recurring weekly VEVENT per non-free class, each with
     its own 10-minute-before VALARM), which any calendar app can import
     and will then generate its own real native notifications for, no
     ongoing connection required. "Term exceptions" are calendar dates
     with no classes (a holiday, an inset day) — encoded as RRULE EXDATE
     entries on any event whose weekday the exception date falls on. */
  function defaultTermSettings() { return { startDate: '', endDate: '', exceptions: [] }; }

  var termSettings = defaultTermSettings();

  function normalizeTermSettings(t) {
    var base = defaultTermSettings();
    if (!t) return base;
    return {
      startDate: typeof t.startDate === 'string' ? t.startDate : base.startDate,
      endDate: typeof t.endDate === 'string' ? t.endDate : base.endDate,
      exceptions: Array.isArray(t.exceptions) ? t.exceptions.filter(function(e) { return e && e.date; }) : base.exceptions
    };
  }

  var termStartInput = document.getElementById('termStartInput');
  var termEndInput = document.getElementById('termEndInput');
  var termExceptionsList = document.getElementById('termExceptionsList');
  var termExceptionDateInput = document.getElementById('termExceptionDateInput');
  var termExceptionLabelInput = document.getElementById('termExceptionLabelInput');
  var ttCalendarBtn = document.getElementById('ttCalendarBtn');
  var ttCalendarPanel = document.getElementById('ttCalendarPanel');

  function formatExceptionDate(dateStr) {
    var parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function renderTermExceptions() {
    termExceptionsList.innerHTML = '';
    termSettings.exceptions
      .slice()
      .sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
      .forEach(function(exc) {
        var row = document.createElement('div');
        row.className = 'tt-calendar-exception-row';
        var dateEl = document.createElement('span');
        dateEl.className = 'tt-exc-date';
        dateEl.textContent = formatExceptionDate(exc.date);
        var labelEl = document.createElement('span');
        labelEl.className = 'tt-exc-label';
        labelEl.textContent = exc.label || '';
        var removeBtn = document.createElement('button');
        removeBtn.className = 'tt-exc-remove';
        removeBtn.innerHTML = '&times;';
        removeBtn.setAttribute('aria-label', 'Remove exception');
        removeBtn.addEventListener('click', function() {
          termSettings.exceptions = termSettings.exceptions.filter(function(e) { return e !== exc; });
          renderTermExceptions();
          saveWorkspace();
        });
        row.appendChild(dateEl);
        row.appendChild(labelEl);
        row.appendChild(removeBtn);
        termExceptionsList.appendChild(row);
      });
  }

  var ttCalendarSheet = document.getElementById('ttCalendarSheet');
  ttCalendarBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    termStartInput.value = termSettings.startDate || '';
    termEndInput.value = termSettings.endDate || '';
    ttRotationToggle.checked = timetable.rotation.enabled;
    ttAnchorRow.style.display = timetable.rotation.enabled ? 'flex' : 'none';
    ttAnchorDateInput.value = timetable.rotation.anchorDate || '';
    renderTermExceptions();
    openSheet(ttCalendarSheet);
  });

  termStartInput.addEventListener('change', function() {
    termSettings.startDate = termStartInput.value;
    saveWorkspace();
  });
  termEndInput.addEventListener('change', function() {
    termSettings.endDate = termEndInput.value;
    saveWorkspace();
  });

  document.getElementById('termExceptionAddBtn').addEventListener('click', function() {
    var date = termExceptionDateInput.value;
    if (!date) return;
    var label = termExceptionLabelInput.value.trim();
    termSettings.exceptions.push({ date: date, label: label });
    termExceptionDateInput.value = '';
    termExceptionLabelInput.value = '';
    renderTermExceptions();
    saveWorkspace();
  });

