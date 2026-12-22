/** Getting started (language, account, EduPage, look), the tour and What's new.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- 1.5: getting started (language → account → EduPage → look),
     the language picker, "What's new" and the sync cloud in the top bar ---------- */
  (function() {
    var OB_KEY = 'notesino_onboard_v1', NEW_KEY = 'notesino_seen_v2_1';
    var auto = !navigator.webdriver || /[?&]welcome=1/.test(location.search);
    function g(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
    function sv(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    var SV = function(d, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 26) + '" height="' + (size || 26) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var IC = {
      lunch: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2.2 1.2-3.5 3.6-3.5 7v3H17"/>',
      qr: '<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2.5v2.5M20.5 17.5v3h-6"/>',
      globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
      school: '<path d="M3 9l9-5 9 5-9 5z"/><path d="M7 11v5c3 2 7 2 10 0v-5"/>',
      palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.2-1.6-1.2-3 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
      sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
      megaphone: '<path d="M3.5 10v4a1 1 0 0 0 1 1H7l9 4.5v-15L7 9H4.5a1 1 0 0 0-1 1z"/><path d="M7 15l1.6 4.5h2.6L10 15.6"/><path d="M19 9.5a3.5 3.5 0 0 1 0 5"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
      auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
      pointer: '<path d="M5 3l14 7-6 2-2 6z"/>',
      photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
      download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
      blocks: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><path d="M4 13h10M4 17h7"/><path d="M17 14l3 2.5-3 2.5z" fill="currentColor"/>',
      undo: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
      cloud: '<path d="M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 18z"/>',
      bell: '<path d="M12 2a6 6 0 0 0-6 6c0 5-2 6-2 7h16s-2-1-2-7a6 6 0 0 0-6-6Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
      flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>',
      trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
      smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r=".8" fill="currentColor"/><circle cx="15" cy="10" r=".8" fill="currentColor"/>',
      dock: '<rect x="3.5" y="3.5" width="7.5" height="9" rx="2"/><rect x="13" y="3.5" width="7.5" height="5.5" rx="2"/><rect x="13" y="11" width="7.5" height="9.5" rx="2"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="2"/>'
    };
    var dots = function(n) { var h = '<div class="ob-dots" aria-hidden="true">'; for (var i = 1; i <= 4; i++) h += '<i' + (i === n ? ' class="on"' : i < n ? ' class="done"' : '') + '></i>'; return h + '</div>'; };
    function mk(id, label, html) {
      var el = document.createElement('div'); el.className = 'sheet ob-sheet'; el.id = id; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
      el.innerHTML = '<div class="sheet-grip"></div>' + html;
      (welcomeSheet.parentNode || document.body).appendChild(el); return el;
    }
    /* when a step's sheet closes (button, backdrop or Escape) the next one opens */
    function watch(el, fn) {
      var mo = new MutationObserver(function() {
        if (el.classList.contains('open')) return;
        mo.disconnect();
        setTimeout(function() { if (!document.querySelector('.sheet.open')) fn(); }, 380);
      });
      mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    }

    /* 1. language: always asked, never guessed */
    var langSheet = mk('obLangSheet', 'Language', dots(1) + '<div class="ob-icon">' + SV(IC.globe) + '</div><h2 class="sheet-h ob-h no-i18n">Jazyk · Language</h2>' +
      '<div class="ob-langs no-i18n"><button type="button" data-l="sk"><span class="ob-flag">SK</span><b>Slovenčina</b></button><button type="button" data-l="en"><span class="ob-flag">EN</span><b>English</b></button></div>');
    var langMode = 'start';
    langSheet.addEventListener('click', function(e) {
      var b = e.target.closest('[data-l]'); if (!b) return;
      var l = b.dataset.l, change = l !== NS_I18N.lang();
      if (langMode === 'start') { var fresh = !g(WELCOME_KEY) && !loadUser(); sv(OB_KEY, fresh ? 'account' : (g(OB_KEY) && g(OB_KEY) !== 'lang' ? g(OB_KEY) : 'done')); }
      NS_I18N.set(l, true);
      if (change) { location.reload(); return; }
      closeSheets();
      if (langMode === 'start') setTimeout(start, 380);
    });
    function openLang(mode) {
      langMode = mode || 'start';
      langSheet.querySelector('.ob-dots').hidden = langMode !== 'start' || !!g(WELCOME_KEY) || !!loadUser();
      Array.prototype.forEach.call(langSheet.querySelectorAll('[data-l]'), function(b) { b.classList.toggle('on', NS_I18N.chosen() === b.dataset.l); });
      openSheet(langSheet);
    }

    /* 2. account: the existing welcome sheet (Google, username) */
    function stepAccount() { if (window.NotesinoMF && NotesinoMF.embedded) { stepEdu(); return; } sv(OB_KEY, 'account'); openWelcome(); watch(welcomeSheet, stepEdu); }

    /* 3. EduPage, skippable */
    var eduSheet = mk('obEduSheet', 'EduPage', dots(3) + '<div class="ob-icon">' + SV(IC.school) + '</div><h2 class="sheet-h ob-h">EduPage</h2>' +
      '<button class="btn" type="button" data-ob="edu">Connect EduPage</button><button class="btn btn-secondary" type="button" data-ob="skip">Skip</button>');
    eduSheet.addEventListener('click', function(e) {
      var b = e.target.closest('[data-ob]'); if (!b) return;
      if (b.dataset.ob === 'edu') { refreshEduSheet(); openSheet(ttEdupageSheet); watch(ttEdupageSheet, stepLook); }
      else closeSheets();
    });
    function stepEdu() { sv(OB_KEY, 'edu'); if (loadEduConn()) { stepLook(); return; } openSheet(eduSheet); watch(eduSheet, stepLook); }

    /* 4. the first look: light / dark / auto and an accent colour */
    var acc = Object.keys(AP_ACCENTS).slice(0, 8);
    var lookSheet = mk('obLookSheet', 'Your look', dots(4) + '<div class="ob-icon">' + SV(IC.palette) + '</div><h2 class="sheet-h ob-h">Your look</h2>' +
      '<div class="ob-themes"><button type="button" data-th="light">' + SV(IC.sun, 22) + '<span>Light</span></button><button type="button" data-th="dark">' + SV(IC.moon, 22) + '<span>Dark</span></button><button type="button" data-th="system">' + SV(IC.auto, 22) + '<span>Auto</span></button></div>' +
      '<div class="ob-accents">' + acc.map(function(k) { return '<button type="button" data-ac="' + k + '" aria-label="' + AP_ACCENTS[k].n + '" title="' + AP_ACCENTS[k].n + '" style="--c:' + AP_ACCENTS[k].c + '"></button>'; }).join('') + '</div>' +
      '<button class="btn" type="button" data-ob="done">Done</button>');
    function paintLook() {
      var a = ap();
      Array.prototype.forEach.call(lookSheet.querySelectorAll('[data-th]'), function(b) { b.classList.toggle('on', a.theme === b.dataset.th); });
      Array.prototype.forEach.call(lookSheet.querySelectorAll('[data-ac]'), function(b) { b.classList.toggle('on', (a.accent || 'violet') === b.dataset.ac); });
    }
    lookSheet.addEventListener('click', function(e) {
      var t = e.target.closest('[data-th]'), c = e.target.closest('[data-ac]'), d = e.target.closest('[data-ob="done"]');
      if (t) { ap().theme = t.dataset.th; apSave(); paintLook(); }
      if (c) { ap().accent = c.dataset.ac; apSave(); paintLook(); }
      if (d) closeSheets();
    });
    function stepLook() { sv(OB_KEY, 'look'); paintLook(); openSheet(lookSheet); watch(lookSheet, finish); }
    function finish() { sv(OB_KEY, 'done'); sv(WELCOME_KEY, '1'); sv(NEW_KEY, '1'); showToast('Ready'); }

    /* What's new: once after the update, and any time from Settings */
    var NEWS = [['trend', 'Grades with graphs: a red or green line for every subject, the limit to the next mark and “What do I need?”'], ['bell', 'Alerts from EduPage: substitutions, new grades, messages and an evening overview of tomorrow, with quiet hours'], ['lunch', 'Lunch: every menu shows its own soup and dish, menus with only soup are folded, no loose text above'], ['blocks', 'Dashboard: after school it shows the next school day and the closest test; tiles stay exactly where you put them'], ['palette', 'Subjects: full names and a different colour for each; the timetable without emoji'], ['globe', 'Everything in Slovak and English, with correct counts (1 deň, 2 dni, 5 dní)'], ['photo', 'Photos always load, the carousel never zooms by mistake, only the arrows move to the next photo, iPhone photo names look tidy'], ['cloud', 'Smaller fixes: the text bar closes with other windows, Materials named once, a bigger sync cloud'], ['megaphone', 'What\'s new: a clear megaphone button, and every earlier version to look back at']];
    /* every release's list, newest first; the chips switch between them */
    var RELEASES = [
      { v: '2.1', items: [['palette', 'A new look: calm paper colours, one ink blue and clearer text, in light and dark'], ['blocks', 'Today: your next lesson, the whole day as one line, and everything coming up in one list'], ['gear', 'You: your profile, school, friends and settings on one screen'], ['pointer', 'Search across notes, lessons, reminders and grades, also with Ctrl K'], ['trend', '“What do I need?” now answers right in Grades'], ['blocks', 'On a computer, everything sits in one bar on the left'], ['bell', 'Repairs: missing grade values, cut-off subject names and lunch stuck on loading']] },
      { v: '2.0', items: [['lock', 'No age question any more: sign-in, sync and EduPage work for everyone again'], ['lock', 'Safer EduPage sign-in: Orbit signs in rarely, reuses one login and never retries a refused password'], ['pointer', 'The privacy policy opens inside the app, with a way back'], ['school', 'Lunch: every dish shows once in each menu'], ['cloud', 'One sync cloud: the second one on Notes is gone'], ['blocks', 'Notes: the notebooks tab sits on the side panel’s edge, and the panel is slimmer'], ['gear', 'A full calculator right on the dashboard, in the calculator’s own look'], ['palette', 'A calmer dashboard: one card look, less text and no floating extras'], ['gear', 'One Orbit widget: on Android with Today and Calculator tabs; on iPhone it fills itself for its size, no parameter needed'], ['school', 'Lunch shows what you ordered on EduPage, with a switch to sign in or out']] },
      { v: '1.99', items: [['sparkle', 'Orbit: a new name and a friendly planet icon, in your colours'],['blocks', 'The Orbit menu sits on one even arch with room around every icon'],['cloud', 'A cloud icon on every page shows whether you are synced; hover it for the time'],['palette', 'Notes page: see-through glass (Solid, Glass or Clear) and text that stays readable'],['blocks', 'A calculator replaces the counter: full window, scientific keys, history and memory'],['gear', 'Dashboard editor: dropdowns for style, text and spacing, filters and search for elements'],['palette', 'Appearance in four groups: Look, Layout, Subjects and App'],['school', 'Apple Calendar: test the connection step by step and reconnect clearly'],['moon', 'Privacy: your choices at first sign-in, download your data'],['pointer', 'Easier on small screens: bigger tap targets, no text under 12 px, a dashboard without holes']] },
      { v: '1.95', items: [['blocks', 'New navigation: your profile floats in the corner and opens a ring of shortcuts; a liquid tab bar, jelly switches and a particle logo'], ['photo', 'Adding photos: + opens your phone\'s picker straight away, one list instead of two'], ['palette', 'One consistent look: the same corners, text sizes and spacing everywhere'], ['moon', 'Easier to read: stronger contrast, also in dark mode'], ['cloud', 'Clearer loading, empty and error screens'], ['blocks', 'Calmer motion; the phone\'s Reduce Motion setting is always respected'], ['globe', 'Reminder dates and EduPage notes in Slovak; no more "NaN" times'], ['sparkle', 'Smoother motion: windows open with depth, grade lines draw in, ticks pop, Undo shows its time left'], ['pointer', 'Tour, hints, pull to refresh: the app shows you around and answers every tap'], ['gear', 'Settings come alive: icons move, switches spring, highlights slide, a new colour spreads in a circle; with a mouse, dashboard tiles tilt in 3D']] },
      { v: '1.9', items: NEWS },
      { v: '1.81', items: [['globe', 'Slovak and English no longer mix; font and key names stay as they are'], ['bell', 'Your first reminder asks to allow alerts, so it can really ring'], ['blocks', 'Identical lessons in a row join into one block; after school the dashboard shows tomorrow'], ['trend', 'Grades: "What do I need?" works out the mark for your target average'], ['school', 'Tests show in the timetable with a tip when to start revising; homework says which lesson it is for']] },
      { v: '1.80', items: [['blocks', 'Notes: the whole width, + and / to add, a cleaner left panel with icons'], ['photo', 'Photos: new carousel, zoom and pan on computers, see what friends are looking at'], ['folder', 'Materials: your own coloured folders and keywords'], ['school', 'EduPage messages: tap links, open and print attachments'], ['lunch', 'Lunch: every dish of the menu, folded into tidy rows'], ['cloud', 'Calendars stay connected and refresh by themselves; the timetable fits your phone']] },
      { v: '1.75', items: [['lunch', 'School lunch: see the menu, order or sign off'], ['qr', 'Sign in to EduPage with a QR code'], ['school', 'EduPage sign-in fixed, re-login in one tap'], ['folder', 'Materials easier to find, add from device or camera'], ['sparkle', 'A clean start: everyone\'s notes were reset']] },
      { v: '1.7', items: [['folder', 'Materials: photos and PDFs per subject'], ['flag', 'Next test with days left and Study'], ['trend', 'Grade trends per subject'], ['palette', 'Six one-tap looks'], ['dock', 'Floating tab bar, icons only if you like'], ['smile', 'An emoji for every subject'], ['photo', 'Accent colour from your wallpaper']] },
      { v: '1.5', items: [['globe', 'Slovenčina & English'], ['pointer', 'Write together without interruptions'], ['photo', 'One button for photos'], ['download', 'Import from Notion'], ['blocks', 'Toggles, callouts, code and colours'], ['undo', 'Delete with Undo'], ['bell', 'Notifications on iPhone and computer'], ['cloud', 'Sync status in the top bar'], ['dock', 'Smoother dashboard dock']] }
    ];
    var newSheet = mk('obNewSheet', 'What\'s new', '<div class="ob-icon">' + SV(IC.megaphone) + '</div><h2 class="sheet-h ob-h" id="obNewTitle"></h2>' +
      '<div class="ob-vers" role="tablist" aria-label="Versions">' + RELEASES.map(function(r, k) { return '<button type="button" role="tab" class="ob-ver no-i18n" data-ver="' + k + '">' + r.v + (k === 0 ? '<i>●</i>' : '') + '</button>'; }).join('') + '</div>' +
      '<ul class="ob-news" id="obNewList"></ul><button class="btn" type="button" data-ob="ok">OK</button>');
    function showRelease(k) {
      var r = RELEASES[k] || RELEASES[0];
      var h = newSheet.querySelector('#obNewTitle'); h.textContent = NS_I18N.t('What\'s new in ' + r.v);
      newSheet.querySelector('#obNewList').innerHTML = r.items.map(function(n) { return '<li><span>' + SV(IC[n[0]] || IC.sparkle, 20) + '</span>' + n[1] + '</li>'; }).join('');
      newSheet.querySelectorAll('.ob-ver').forEach(function(b) { var on = +b.dataset.ver === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    }
    newSheet.addEventListener('click', function(e) {
      var vb = e.target.closest('.ob-ver'); if (vb) { showRelease(+vb.dataset.ver); return; }
      if (e.target.closest('[data-ob="ok"]')) closeSheets();
    });
    function openNews() { sv(NEW_KEY, '1'); showRelease(0); openSheet(newSheet); }

    function start() {
      if (!auto || document.querySelector('.sheet.open')) return;
      var step = g(OB_KEY), welcomed = !!g(WELCOME_KEY) || !!loadUser();
      if (!NS_I18N.chosen()) { openLang('start'); return; }
      if (step === 'account' || (!welcomed && step !== 'done')) { stepAccount(); return; }
      if (step === 'edu') { stepEdu(); return; }
      if (step === 'look') { stepLook(); return; }
      if (!g(NEW_KEY)) { openNews(); return; }
      if (!g(TOUR_KEY)) setTimeout(runTour, 700);
    }
    /* 1.91: a short tour of the four tabs, once per device: a spotlight walks across them */
    var TOUR_KEY = 'notesino_tour_v1';
    function runTour() {
      if (document.querySelector('.sheet.open') || document.querySelector('.ns-tour')) return;
      var bar = Array.prototype.find.call(document.querySelectorAll('.tabs-bottom, .tabs-top'), function(t) { return t.getBoundingClientRect().width > 0; }); if (!bar) return;
      var tourEl = function(k) { return k.charAt(0) === '#' ? document.querySelector(k) : bar.querySelector('[data-tab="' + k + '"]'); };
      var STEPS = [['today', 'Today', 'Your next lesson, tests and homework'], ['timetable', 'Timetable', 'Week A and B, with substitutions from EduPage'], ['board', 'Notes', 'Notebooks and materials for every subject'], ['reminders', 'Reminders', 'Reminders, homework and tests in one list'], ['#avatarBtn', 'You', 'Your profile, settings and more']]
        .filter(function(x) { var t = tourEl(x[0]); return t && t.getBoundingClientRect().width > 0; });
      if (!STEPS.length) return; sv(TOUR_KEY, '1');
      var ov = document.createElement('div'); ov.className = 'ns-tour'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', NS_I18N.t('Quick tour'));
      ov.innerHTML = '<div class="ns-tour-spot"></div><div class="ns-tour-tip"><b></b><span></span><div class="ns-tour-row"><div class="ns-tour-dots">' + STEPS.map(function() { return '<i></i>'; }).join('') + '</div><button type="button" class="ns-tour-skip"></button><button type="button" class="btn ns-tour-next"></button></div></div>';
      document.body.appendChild(ov);
      var i = 0, spot = ov.querySelector('.ns-tour-spot'), tip = ov.querySelector('.ns-tour-tip');
      ov.querySelector('.ns-tour-skip').textContent = NS_I18N.t('Skip');
      function show() {
        var st = STEPS[i], r = tourEl(st[0]).getBoundingClientRect(), pad = 6;
        spot.style.left = (r.left - pad) + 'px'; spot.style.top = (r.top - pad) + 'px'; spot.style.width = (r.width + 2 * pad) + 'px'; spot.style.height = (r.height + 2 * pad) + 'px';
        tip.querySelector('b').textContent = NS_I18N.t(st[1]); tip.querySelector('span').textContent = NS_I18N.t(st[2]);
        var below = r.top < window.innerHeight / 2; tip.style.top = below ? (r.bottom + 16) + 'px' : ''; tip.style.bottom = below ? '' : (window.innerHeight - r.top + 16) + 'px';
        ov.querySelectorAll('.ns-tour-dots i').forEach(function(d, k) { d.classList.toggle('on', k === i); });
        ov.querySelector('.ns-tour-next').textContent = NS_I18N.t(i === STEPS.length - 1 ? 'Done' : 'Next');
      }
      function end() { ov.classList.add('out'); setTimeout(function() { ov.remove(); }, 260); }
      ov.querySelector('.ns-tour-next').addEventListener('click', function() { if (++i >= STEPS.length) end(); else show(); });
      ov.querySelector('.ns-tour-skip').addEventListener('click', end);
      ov.addEventListener('keydown', function(e) { if (e.key === 'Escape') end(); });
      show(); setTimeout(function() { ov.querySelector('.ns-tour-next').focus(); }, 50);
    }
    window.NotesinoOnboard = { start: start, lang: function() { openLang('settings'); }, news: openNews, tour: runTour };
    var newsTb = document.getElementById('newsBtn'); if (newsTb) newsTb.addEventListener('click', openNews);


    /* 2.0: the old Notes sync cloud is gone; the one cloud in the top bar (nsCloud) covers shared notebooks too */
    window.addEventListener('online', function() { if (window.nsCloudUpdate) window.nsCloudUpdate(); });
    window.addEventListener('offline', function() { if (window.nsCloudUpdate) window.nsCloudUpdate(); });
  })();
