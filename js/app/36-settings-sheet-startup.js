/** The Settings sheet layout and the app start-up sequence (first tab, undo baseline, live and sync boot).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */


  var SET_LAYOUT = {
    key: 'settings',
    hide: ['Account'],
    hero: [],
    cards: {
      'Start': { icon: 'play', color: '#0ea5e9', title: 'When the app opens', sum: function() { return document.getElementById('setStartLast').classList.contains('active') ? 'Where you left off' : 'On Today'; } },
      'Motion': { icon: 'wave', color: '#f59e0b', title: 'Motion', sum: function() { var on = []; if (nsChecked('setCalmMesh')) on.push('Calm background'); if (nsChecked('setReduceMotion')) on.push('Reduced motion'); return on.join(' · ') || 'Full motion'; } },
      'Timetable': { icon: 'week', color: '#10b981', sum: function() { return (document.getElementById('setViewDay').classList.contains('active') ? 'Day view' : 'Week view') + (nsChecked('setWeekTags') ? ' · week tags' : ''); } },
      'EduPage': { icon: 'school', color: '#2563eb', sum: function() { return eduStatusText() + (nsChecked('setMsgReminders') ? ' · dates from messages' : ''); } },
      'Notifications': { icon: 'bell', color: '#ef4444', sum: function() { if (window.NotesinoNotifyPaint) window.NotesinoNotifyPaint(); var st = window.NotesinoNotify ? window.NotesinoNotify.state() : ''; return st === 'granted' ? 'On' : st === 'denied' ? 'Blocked in system settings' : 'Off'; } }
    }
  };
  /* the You screen: profile, look, school, friends, then the settings folds */
  function openSettings() {
    refreshSettingsUi();
    refreshNotifyPanel();
    meRender();
    nsCardify(document.getElementById('setBody'), SET_LAYOUT);
    var about = meSheet.querySelector('.ns-about'); if (about && about.parentNode !== meSheet) meSheet.appendChild(about);
    openSheet(meSheet);
  }
  document.getElementById('settingsBtn').addEventListener('click', openSettings);
  document.getElementById('moreSettingsBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); openSettings(); });
  document.getElementById('setEduBtn').addEventListener('click', function() { refreshEduSheet(); openSheet(ttEdupageSheet); });
  applyCursor();
  applyMotionAndTags();

  eduInit();
  try {
    var lastTab = localStorage.getItem(LAST_TAB_KEY);
    var startTab = settings.startTab === 'last' ? (lastTab || 'today') : 'today';
    if (startTab !== 'board') openSectionWindow(startTab);
  } catch (err) {}
  document.getElementById('moreFitBtn').addEventListener('click', function() {
    moreMenu.classList.remove('open');
    zoomToFitCanvas();
  });
  /* Baseline checkpoint so the very first local edit has something to
     undo back to. For a fresh install this gets set again (to the same
     thing) a moment later when the starter note's saveWorkspace() call
     debounces through — harmless, just redundant. */
  noteUndoCheckpoint(JSON.stringify(collectState()));
  updateUndoRedoButtons();

  liveBoot();
  syncBoot();

  if (!restored) {
    /* Mobile already defaults new notes to a smaller 132px card (see the
       @media rule on .note), but the very first starter note can be
       smaller still since it's just a placeholder to get going with. Its
       position also needs to move in for mobile - x:320 assumes a wide
       desktop canvas and would push a narrow phone's note half off the
       visible screen (clipped by the canvas viewport, not scrollable
       back into view). */
    var starterIsMobile = window.matchMedia('(max-width: 720px)').matches;
    var starterNote = starterIsMobile
      ? { x: 20, y: 220, w: 120, h: 100, html: '', color: colors[1] }
      : { x: 320, y: 300, html: '', color: colors[1] };
    withStateRestoreGuard(function() {
      createNote(starterNote, layer);
      document.getElementById('hint').style.display = 'none';
    });
    noteUndoCheckpoint(JSON.stringify(collectState()));
    saveWorkspace();
  } else {
    document.getElementById('hint').style.display = 'none';
  }

