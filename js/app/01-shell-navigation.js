/** Device detection, tab/section switching, the on-screen keyboard helpers and calm touch behaviour (no page zoom).
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Device detection ---------- */
  var isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
  if (isTouchDevice) document.body.classList.add('touch-device');

  /* ---------- Section navigation ----------
     Notes / Timetable / Reminders are three tabs (bottom bar on phones, top
     bar on desktop). Nothing is destroyed when switching -- all state lives
     in the same place it always has (localStorage / collectState()), so
     reopening a section just reveals the same DOM exactly as it was left. */
  var notesSubs = {
    board: document.getElementById('sub-board'),
    today: document.getElementById('sub-today'),
    timetable: document.getElementById('sub-timetable'),
    reminders: document.getElementById('sub-reminders')
  };
  var notesToolbar = document.getElementById('notesToolbar');
  var shareToolbar = document.getElementById('shareToolbar');
  var LAST_TAB_KEY = 'notesino_last_tab_v1';
  var openSection = 'board';

  function updateChromeForSection(key) {
    var isBoard = key === 'board';
    notesToolbar.style.display = isBoard ? 'flex' : 'none';
    shareToolbar.style.display = isBoard ? 'flex' : 'none';
    document.body.setAttribute('data-section', key);
    document.getElementById('appbarTitle').textContent = { board: 'Notes', timetable: 'Timetable', today: 'Today', reminders: 'Reminders' }[key] || '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function(b) {
      var on = b.getAttribute('data-tab') === key;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }


  /* Keep --kb / --vvh in step with the on-screen keyboard and bring a focused
     field into view above it. */
  (function() {
    var vv = window.visualViewport;
    if (!vv) return;
    var root = document.documentElement;
    function update() {
      var kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--kb', kb + 'px');
      root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
      document.body.classList.toggle('kb-open', kb > 80);
    }
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    document.addEventListener('focusin', function(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (!t.closest('.sheet, .link-type-picker, .subject-modal, .rm-wrap')) return;
      setTimeout(function() { try { t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err) {} }, 320);
    });
  })();


  /* ---------- Calm touch behaviour (script half) ----------
     iOS Safari ignores user-scalable=no, so pinch/double-tap page zoom is
     cancelled here. The canvas keeps its own two-finger zoom (it handles
     pointer events itself, which this does not touch). */
  (function() {
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function(t) {
      document.addEventListener(t, function(e) { if (e.target && e.target.closest && e.target.closest('.canvas-viewport')) e.preventDefault(); }, { passive: false }); /* pinch-zoom works everywhere else (accessibility) */
    });
    function editable(el) {
      if (!el) return false;
      if (el.nodeType === 3) el = el.parentElement;
      return !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"], .allow-select, .sheet-details pre'));
    }
    document.addEventListener('selectstart', function(e) { if (!editable(e.target)) e.preventDefault(); });
    document.addEventListener('contextmenu', function(e) {
      if (editable(e.target)) return;
      var touchy = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (touchy) e.preventDefault();
    });
    document.addEventListener('dragstart', function(e) { if (e.target && e.target.tagName === 'IMG' && !e.target.closest('.free-image, .note')) e.preventDefault(); });
    /* After the keyboard closes iOS can leave the page nudged up. */
    window.addEventListener('focusout', function() {
      setTimeout(function() { if (!document.activeElement || document.activeElement === document.body) window.scrollTo(0, 0); }, 250);
    });
  })();


  /* 3D hero objects lean toward a mouse pointer and pause while the app is hidden. */
  document.addEventListener('visibilitychange', function() { document.body.classList.toggle('page-hidden', document.hidden); });
  if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.addEventListener('pointermove', function(e) {
      if (document.body.classList.contains('reduce-motion')) return;
      var objs = document.querySelectorAll('.sheet.open .h3-obj, #sub-today.active .h3-obj');
      if (!objs.length) return;
      var x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      Array.prototype.forEach.call(objs, function(o) { o.style.setProperty('--oz', (x * 24).toFixed(1) + 'deg'); o.style.setProperty('--ox', (-y * 24).toFixed(1) + 'deg'); });
    }, { passive: true });
  }

  var TAB_ORDER = ['today', 'timetable', 'board', 'reminders'];

  /* Sliding highlight: one pill per tab bar, moved with a transform.
     Batched into the next frame so it never forces an extra layout while
     the app is still being built. */
  var tabPillRaf = null;
  function positionTabPills() {
    if (tabPillRaf) return;
    tabPillRaf = requestAnimationFrame(function() { tabPillRaf = null; positionTabPillsNow(); });
  }
  function positionTabPillsNow() {
    Array.prototype.forEach.call(document.querySelectorAll('.tabs'), function(nav) {
      var pill = nav.querySelector('.tab-pill');
      if (!pill) { pill = document.createElement('span'); pill.className = 'tab-pill'; pill.setAttribute('aria-hidden', 'true'); nav.insertBefore(pill, nav.firstChild); }
      var active = nav.querySelector('.tab.active');
      if (!active || !active.offsetWidth || (nav.classList.contains('tabs-bottom') && active.classList.contains('tab-today'))) { pill.classList.remove('ready'); return; }
      var bar = nav.classList.contains('tabs-bottom');
      var w = bar ? 32 : active.offsetWidth;
      var x = bar ? active.offsetLeft + (active.offsetWidth - w) / 2 : active.offsetLeft;
      var first = !pill.classList.contains('ready');
      if (first) pill.style.transition = 'none';
      pill.style.width = w + 'px';
      pill.style.transform = 'translateX(' + x + 'px)'; pill.__x = x;
      if (!bar) pill.style.top = active.offsetTop + 'px';
      pill.classList.add('ready');
      if (first) { void pill.offsetWidth; pill.style.transition = ''; }
    });
  }
  window.addEventListener('resize', positionTabPills);

  function openSectionWindow(key) {
    if (!notesSubs[key]) return;
    if (window.nsCloudUpdate) setTimeout(window.nsCloudUpdate, 0);
    if (key !== 'board' && window.NotesinoHideFmt) window.NotesinoHideFmt();
    var prevKey = openSection;
    openSection = key;
    /* Depth transition: the screen you leave drifts back and fades while the
       new one arrives from slightly closer, sideways in the tab order. */
    var toRight = TAB_ORDER.indexOf(key) > TAB_ORDER.indexOf(prevKey);
    var calm = document.body.classList.contains('reduce-motion');
    Object.keys(notesSubs).forEach(function(k) {
      notesSubs[k].classList.remove('glide-l', 'glide-r');
      if (k !== key && !(k === prevKey && !calm)) notesSubs[k].classList.remove('active', 'leave-l', 'leave-r');
    });
    notesSubs[key].classList.remove('leave-l', 'leave-r');
    notesSubs[key].classList.add('active');
    if (prevKey !== key && notesSubs[prevKey]) {
      var leaving = notesSubs[prevKey];
      notesSubs[key].classList.add(toRight ? 'glide-r' : 'glide-l');
      /* drop the glide class once it has played: its z-index would otherwise keep the
         section in its own layer, under the top bar, and trap the notebook drawer there */
      (function(el) { clearTimeout(el.__glideTimer); el.__glideTimer = setTimeout(function() { el.classList.remove('glide-l', 'glide-r'); }, 480); })(notesSubs[key]);
      if (!calm) {
        leaving.classList.add(toRight ? 'leave-l' : 'leave-r');
        clearTimeout(leaving.__leaveTimer);
        leaving.__leaveTimer = setTimeout(function() { if (openSection !== prevKey) leaving.classList.remove('active', 'leave-l', 'leave-r'); }, 340);
      }
    }
    updateChromeForSection(key);
    positionTabPills();
    if (key === 'timetable' && typeof window.NotesinoTtFit === 'function') { window.NotesinoTtFit(); setTimeout(window.NotesinoTtFit, 520); }
    try { localStorage.setItem(LAST_TAB_KEY, key); } catch (err) {}
    if (key === 'today') renderToday();
    if (key === 'timetable') {
      ttViewWeek = defaultViewWeekLetter();
      refreshWeekToggleUI();
      renderTimetable();
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function(btn) {
    btn.addEventListener('click', function() { openSectionWindow(btn.getAttribute('data-tab')); });
  });
  updateChromeForSection('board');
  positionTabPills();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(positionTabPills);

