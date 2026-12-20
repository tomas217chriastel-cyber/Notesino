/** Settings values: cursor, motion, timetable defaults, EduPage and notifications.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Settings (cursor, motion, timetable defaults, EduPage, notifications) ---------- */
  var settingsSheet = document.getElementById('settingsSheet');
  /* 1.80: custom cursors are gone; the system cursor is used everywhere */
  function applyCursor() {}

  /* 1.91: the phone's own Reduce Motion setting always counts, next to the app's switch */
  var sysReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (sysReduce && sysReduce.addEventListener) sysReduce.addEventListener('change', function() { applyMotionAndTags(); });
  function applyMotionAndTags() {
    document.body.classList.toggle('reduce-motion', !!settings.reduceMotion || !!(sysReduce && sysReduce.matches));
    document.body.classList.toggle('hide-week-tags', !settings.weekTags);
    document.body.classList.toggle('mesh-calm', !!settings.calmMesh);
  }

  var setReduceMotion = document.getElementById('setReduceMotion');
  var setWeekTags = document.getElementById('setWeekTags');
  var setViewWeekBtn = document.getElementById('setViewWeek');
  var setViewDayBtn = document.getElementById('setViewDay');
  setReduceMotion.addEventListener('change', function() { settings.reduceMotion = setReduceMotion.checked; saveSettings(); applyMotionAndTags(); });
  setWeekTags.addEventListener('change', function() { settings.weekTags = setWeekTags.checked; saveSettings(); applyMotionAndTags(); });
  var setMergeLessons = document.getElementById('setMergeLessons');
  setMergeLessons.addEventListener('change', function() { settings.mergeLessons = setMergeLessons.checked; saveSettings(); renderTimetable(); });
  var setCalmMesh = document.getElementById('setCalmMesh');
  setCalmMesh.addEventListener('change', function() { settings.calmMesh = setCalmMesh.checked; saveSettings(); applyMotionAndTags(); });
  var setMsgReminders = document.getElementById('setMsgReminders');
  setMsgReminders.addEventListener('change', function() { settings.msgReminders = setMsgReminders.checked; saveSettings(); if (settings.msgReminders) eduReadMessages(false); });
  document.getElementById('setMsgBtn').addEventListener('click', function() { setMsgStatus('Checking…'); eduReadMessages(true); });
  document.getElementById('setStartToday').addEventListener('click', function() { settings.startTab = 'today'; saveSettings(); refreshSettingsUi(); });
  document.getElementById('setStartLast').addEventListener('click', function() { settings.startTab = 'last'; saveSettings(); refreshSettingsUi(); });
  setViewWeekBtn.addEventListener('click', function() { ttSetView('week'); });
  setViewDayBtn.addEventListener('click', function() { ttSetView('day'); });

  function refreshSettingsUi() {
    setReduceMotion.checked = !!settings.reduceMotion;
    setWeekTags.checked = !!settings.weekTags;
    setCalmMesh.checked = !!settings.calmMesh;
    setMergeLessons.checked = settings.mergeLessons !== false;
    if (window.NotesinoAlertsRender) window.NotesinoAlertsRender();
    setMsgReminders.checked = !!settings.msgReminders;
    refreshMsgStatus();
    document.getElementById('setStartToday').classList.toggle('active', settings.startTab !== 'last');
    document.getElementById('setStartLast').classList.toggle('active', settings.startTab === 'last');
    setViewWeekBtn.classList.toggle('active', settings.defaultView !== 'day');
    setViewDayBtn.classList.toggle('active', settings.defaultView === 'day');
    var conn = loadEduConn();
    paintEduStatus();
  }

