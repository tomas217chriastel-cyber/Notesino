/** School lunch from the EduPage canteen.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- 1.75: school lunch (the EduPage canteen) ----------
     The relay reads the menu and what you ordered from EduPage and sends your
     changes straight back. Kept here for 20 minutes; Undo sends the old choice. */
  var LUNCH_KEY = 'notesino_lunch_v1', lunchPending = null, lunchTriedAt = 0, lunchDay = '';
  function lunchMonday(d) { d = new Date(d || Date.now()); var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return isoDateLocal(d); }
  function lunchLoad() { try { return JSON.parse(localStorage.getItem(LUNCH_KEY) || 'null'); } catch (e) { return null; } }
  function lunchSave(o) { try { localStorage.setItem(LUNCH_KEY, JSON.stringify(o)); } catch (e) {} if (window.NotesinoNativeWidgetSoon) window.NotesinoNativeWidgetSoon(); }
  function lunchFrom() { var t = new Date(); return isoDateLocal(t); }
  /* One request at a time: while one is running every caller waits for that same
     answer. (Handing back the old copy at once made the tile and sheet redraw, ask
     again and get the old copy again, endlessly, which froze the app.) */
  function lunchRefresh(force) {
    if (!loadEduConn()) return Promise.resolve(lunchLoad());
    if (lunchPending) return lunchPending;
    var c = lunchLoad(), from = lunchFrom();
    if (!force && c && c.from === from && Date.now() - c.at < 20 * 60 * 1000) return Promise.resolve(c);
    lunchTriedAt = Date.now();
    lunchPending = (async function() {
      try {
        var data = await eduApi('/lunch?from=' + from + (force ? '&fresh=1' : ''), { timeout: 45000 });
        c = { at: Date.now(), from: from, none: !!data.none, days: data.days || [] }; lunchSave(c);
      } catch (e) { if (c) { c.err = eduErrorText(e); } }
      return c;
    })();
    return lunchPending.then(function(r) { lunchPending = null; return r; }, function() { lunchPending = null; return lunchLoad(); });
  }
  /* a refresh started by drawing the tile or sheet: at most once a minute, never while one runs */
  function lunchAutoOk(gap) { return !lunchPending && Date.now() - lunchTriedAt > (gap || 60 * 1000); }
  function lunchMeal(day) { return day && (day.meals.filter(function(m) { return m.k === '2'; })[0] || day.meals[0]); }
  /* a dish belongs to one or more menus (r.ns); dishes of every menu (soup, salad) show once above the menus */
  function lunchNs(r) { return r.ns && r.ns.length ? r.ns : (r.n ? [r.n] : []); }
  function lunchShared(meal, r) { var ns = lunchNs(r), ch = meal.choices || []; return !ns.length || (ch.length > 1 && ch.every(function(c) { return ns.indexOf(c) !== -1; })); }
  function lunchRowsFor(meal, letter) { return (meal.rows || []).filter(function(r) { return !lunchShared(meal, r) && lunchNs(r).indexOf(letter) !== -1; }); }
  function lunchSoup(meal) { return (meal.rows || []).filter(function(r) { return lunchShared(meal, r); }); }
  /* "Menu A" alone says nothing: the dish is in the smaller lines under it */
  function lunchDish(r) {
    var sub = r.sub || [], nm = r.name || '';
    if (sub.length && /^(menu|obed|jedlo|ponuka|hlavné jedlo)\s*[A-H0-9]?\s*:?$/i.test(nm)) return sub[0];
    if (sub.length && /^(polievka|šalát|salát|dezert|múčnik|nápoj|príloha|soup|salad|dessert|drink)\s*:?$/i.test(nm)) return nm.replace(/:$/, '') + ': ' + sub[0];
    return nm || sub[0] || '';
  }
  /* 2.0: the same dish listed twice (older relay copies) shows once */
  function lunchUniq(rows) { var seen = {}; return rows.filter(function(r) { var k = String(lunchDish(r)).toLowerCase().replace(/\s*:\s*/g, ': ').replace(/\s+/g, ' ').trim(); if (seen[k]) return false; seen[k] = 1; return true; }); }
  function lunchIsSoup(r) { return /^\s*(polievka|soup)\b/i.test(r.name || ''); }
  /* the dish to name for a menu: its main course, not the soup every menu shares */
  function lunchMainName(meal, letter) { var rs = lunchUniq(lunchRowsFor(meal, letter)), m = rs.filter(function(r) { return !lunchIsSoup(r); }); return (m.length ? m : rs).map(lunchDish).join(', '); }
  function lunchMore(r) { var d = lunchDish(r); return (r.sub || []).filter(function(x) { return x !== d && d.slice(-x.length - 2) !== ': ' + x; }); }
  function lunchUntil(meal) { var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/.exec(meal.until || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null; }
  function lunchLocked(meal) { var u = lunchUntil(meal); return !!u && Date.now() > u.getTime(); }
  function lunchDayLabel(iso) {
    var d = parseLocalDate(iso), t = new Date(); t.setHours(0, 0, 0, 0);
    var diff = Math.round((d - t) / 864e5);
    return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : DAY_FULL_NAMES[JS_DAY_TO_CODE[d.getDay()]] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
  }
  /* the day the tile shows: today until lunch is over, then the next day with a menu */
  function lunchPickDay(c) {
    if (!c || !c.days || !c.days.length) return null;
    var today = isoDateLocal(new Date()), nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    for (var i = 0; i < c.days.length; i++) {
      var d = c.days[i]; if (d.date < today) continue;
      if (d.date === today) { var m = lunchMeal(d), end = tdMin(m && m.to); if (end != null && nowMin > end) continue; }
      return d;
    }
    return null;
  }
  function lunchTile() {
    var c = lunchLoad();
    var t = tdTile('td-lunch td-wide', 'Lunch', function() { openLunchSheet(); });
    var day = lunchPickDay(c), meal = lunchMeal(day);
    if (!loadEduConn()) t.appendChild(ttEl('span', 'td-small', 'Connect EduPage'));
    else if (c && c.none) t.appendChild(ttEl('span', 'td-small', 'Your school has no lunches on EduPage'));
    else if (!meal) { t.appendChild(c ? ttEl('span', 'td-small', 'No menu yet') : nsSkel(2)); }
    else {
      var row = ttEl('span', 'td-lunch-row');
      var badge = ttEl('span', 'td-lunch-badge no-i18n', meal.ordered || '–'); if (!meal.ordered) badge.classList.add('off');
      var bl = window.NS_I18N ? NS_I18N.t(meal.ordered ? 'Menu {m} ordered' : 'Not signed in to lunch. Tap to choose', { m: meal.ordered }) : '';
      badge.title = bl; badge.setAttribute('aria-label', bl); badge.setAttribute('role', 'img');
      var tx = ttEl('span', 'td-lunch-t');
      var name = meal.ordered ? lunchMainName(meal, meal.ordered) : '';
      tx.appendChild(ttEl('span', 'td-big ' + (name ? 'no-i18n' : ''), name || (meal.off ? 'Signed off' : 'Nothing ordered')));
      tx.appendChild(ttEl('span', 'td-small', lunchDayLabel(day.date) + (meal.from ? ' · ' + meal.from + '–' + meal.to : '')));
      row.appendChild(badge); row.appendChild(tx); t.appendChild(row);
    }
    /* 1.9: the 3D lunch box lives here now (it used to sit on the school's-over card) */
    /* 2.0: the floating 3D lunch box is gone: the letter and the dish say enough */
    if (loadEduConn() && (!c || c.from !== lunchFrom() || Date.now() - c.at > 20 * 60 * 1000) && lunchAutoOk()) {
      lunchRefresh(false).then(function(n) { if (n && (!c || n.at !== c.at) && document.body.contains(t)) { var nt = lunchTile(); nt.className = t.className; t.replaceWith(nt); } });
    }
    return t;
  }
  var lunchJustOrdered = '';
  /* the menu someone had before signing off, so switching lunch back on brings it back */
  var LUNCH_PREV_KEY = 'notesino_lunch_prev_v1';
  function lunchPrevChoice(date, meal) { var m = {}; try { m = JSON.parse(localStorage.getItem(LUNCH_PREV_KEY) || '{}'); } catch (e) {} var p = m[date]; return p && meal.choices.indexOf(p) !== -1 ? p : (meal.choices[0] || 'A'); }
  function lunchRememberChoice(date, letter) { var m = {}; try { m = JSON.parse(localStorage.getItem(LUNCH_PREV_KEY) || '{}'); } catch (e) {} m[date] = letter; Object.keys(m).sort().slice(0, -30).forEach(function(k) { delete m[k]; }); try { localStorage.setItem(LUNCH_PREV_KEY, JSON.stringify(m)); } catch (e) {} }
  async function lunchOrder(date, meal, choice, undoOf, btn) {
    var c = lunchLoad();
    if (choice === 'AX' && meal.ordered) lunchRememberChoice(date, meal.ordered);
    try {
      var data = await eduApi('/lunch/order', { method: 'POST', body: { date: date, meal: meal.k, choice: choice, from: lunchFrom() }, timeout: 45000 });
      /* 1.91: the Order button shrinks into a green tick, then the menu gets its "Ordered" stamp */
      if (btn && choice !== 'AX' && !document.body.classList.contains('reduce-motion')) {
        btn.classList.add('ns-done'); btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        await new Promise(function(r) { setTimeout(r, 520); });
      }
      lunchJustOrdered = choice !== 'AX' && !undoOf ? date + '|' + choice : '';
      lunchSave({ at: Date.now(), from: lunchFrom(), none: !!data.none, days: data.days || [] });
      if (!undoOf) {
        var prev = meal.ordered || 'AX';
        showToast(choice === 'AX' ? 'Lunch signed off' : 'Lunch ' + choice + ' ordered', function() { lunchOrder(date, meal, prev, true); });
      } else showToast('Back as it was');
    } catch (e) { showToast(eduErrorText(e)); }
    if (document.body.classList.contains('lunch-open')) openLunchSheet(lunchDay);
    renderToday();
  }
  var lunchOpenRows = {};
  /* 1.91: when real content replaces the loading placeholder, it fades in once */
  function nsFadeIfWasLoading(box) { var had = !!box.querySelector('.ns-skel'); box.classList.remove('ns-in'); if (had) { void box.offsetWidth; box.classList.add('ns-in'); } }
  function openLunchSheet(dayIso) {
    var c = lunchLoad();
    nsFadeIfWasLoading(ttSheetBody);
    ttSheetBody.innerHTML = '';
    var head = ttEl('div', 'sheet-lesson-head'); head.style.setProperty('--lc', '#fff1dc');
    head.appendChild(ttEl('h2', 'sheet-h', 'Lunch'));
    if (!(c && c.at)) head.appendChild(ttEl('div', 'sheet-sub', 'Loading…'));
    ttSheetBody.appendChild(head);
    if (!loadEduConn()) { ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'Connect EduPage to see and order lunch.')); }
    else if (c && c.none) { ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'Your school has no lunches on EduPage')); }
    else if (c && c.days && c.days.length) {
      var today = isoDateLocal(new Date());
      var days = c.days.filter(function(d) { return d.date >= today; });
      var pick = days.filter(function(d) { return d.date === dayIso; })[0] || lunchPickDay(c) || days[0];
      lunchDay = pick ? pick.date : '';
      var chips = ttEl('div', 'lunch-days');
      days.forEach(function(d) {
        var dd = parseLocalDate(d.date), m = lunchMeal(d);
        var b = ttEl('button', 'lunch-day' + (d === pick ? ' on' : '')); b.type = 'button';
        b.appendChild(ttEl('span', 'lunch-day-w', DAY_FULL_NAMES[JS_DAY_TO_CODE[dd.getDay()]].slice(0, 2)));
        b.appendChild(ttEl('span', 'lunch-day-n no-i18n', dd.getDate() + '.'));
        b.appendChild(ttEl('span', 'lunch-day-o no-i18n' + (m && m.ordered ? '' : ' off'), m && m.ordered ? m.ordered : '–'));
        b.addEventListener('click', function() { openLunchSheet(d.date); });
        chips.appendChild(b);
      });
      ttSheetBody.appendChild(chips);
      var meal = lunchMeal(pick);
      if (meal) {
        var locked = lunchLocked(meal), u = lunchUntil(meal);
        var info = ttEl('div', 'lunch-info'), lunchTail = [];
        info.appendChild(ttEl('span', null, lunchDayLabel(pick.date)));
        if (meal.from) info.appendChild(ttEl('span', 'no-i18n', meal.from + '–' + meal.to));
        if (u && !locked) info.appendChild(ttEl('span', 'lunch-until', 'Change until ' + icsPad(u.getHours()) + ':' + icsPad(u.getMinutes()) + (isoDateLocal(u) !== pick.date ? ' · ' + u.getDate() + '.' + (u.getMonth() + 1) + '.' : '')));
        /* 1.99: nothing sits above the menus; the day, time and deadline go right under them */
        /* past the deadline: one bold line that can't be missed */
        if (u && locked) {
          var lk = ttEl('div', 'lunch-lock');
          lk.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
          lk.appendChild(ttEl('b', null, 'Changes closed ' + icsPad(u.getHours()) + ':' + icsPad(u.getMinutes())));
          lunchTail.push(lk);
        }
        /* the menus: one compact row per letter; tap it to see what that menu is, and order from there.
           1.82: nothing loose above them (lines that belong to no menu sit inside every dropdown), and menus
           that are only the soup fold into one row, like the many empty ones EduPage lists */
        var shared = lunchSoup(meal), notes = meal.note || [];
        var T = function(x) { return window.NS_I18N ? NS_I18N.t(x) : x; };
        var letters = meal.choices.length ? meal.choices : ['A'];
        var soupOnly = letters.filter(function(l) { return l !== meal.ordered && !lunchRowsFor(meal, l).some(function(r) { return !lunchIsSoup(r); }) && !shared.some(function(r) { return !lunchIsSoup(r); }); });
        if (soupOnly.length < 2 || soupOnly.length === letters.length) soupOnly = [];
        var showSoup = !!lunchOpenRows[pick.date + ':soup'];
        /* 2.0: one switch to sign in to lunch or sign off, right in the app (on: the menu you had before, else the first) */
        var sw = ttEl('label', 'sheet-switch lunch-signin' + (locked ? ' locked' : ''));
        sw.appendChild(ttEl('span', null, 'Signed in to lunch'));
        var swi = document.createElement('input'); swi.type = 'checkbox'; swi.checked = !!meal.ordered; swi.disabled = locked; swi.setAttribute('aria-label', T('Signed in to lunch'));
        swi.addEventListener('change', function() {
          swi.disabled = true;
          if (swi.checked) lunchOrder(pick.date, meal, lunchPrevChoice(pick.date, meal));
          else lunchOrder(pick.date, meal, 'AX');
        });
        sw.appendChild(swi); ttSheetBody.appendChild(sw);
        letters.forEach(function(letter) {
          if (soupOnly.indexOf(letter) !== -1 && !showSoup) return;
          var rows = lunchUniq(shared.concat(lunchRowsFor(meal, letter))), key = pick.date + ':' + letter, isOn = meal.ordered === letter;
          var card = ttEl('div', 'lunch-opt' + (isOn ? ' on' : '') + (locked ? ' locked' : ''));
          card.dataset.letter = letter;
          var hd = ttEl('button', 'lunch-opt-h'); hd.type = 'button';
          hd.appendChild(ttEl('span', 'lunch-opt-l no-i18n', letter));
          hd.appendChild(ttEl('span', 'lunch-opt-n no-i18n', 'Menu ' + letter));
          if (isOn) { var okM = ttEl('span', 'lunch-opt-ok', '✓ ' + T('Ordered')); if (lunchJustOrdered === pick.date + '|' + letter) { okM.classList.add('ns-stamp'); lunchJustOrdered = ''; } hd.appendChild(okM); }
          var chev = ttEl('span', 'lunch-opt-chev'); chev.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
          hd.appendChild(chev);
          card.appendChild(hd);
          var det = ttEl('div', 'lunch-opt-d');
          rows.forEach(function(r, i) {
            var main = lunchShared(meal, r) || lunchIsSoup(r) ? 'span' : 'b';
            det.appendChild(ttEl(main, 'lunch-line no-i18n', lunchDish(r)));
            lunchMore(r).forEach(function(l) { det.appendChild(ttEl('span', 'lunch-sub no-i18n', l)); });
            var mt = [r.w, r.al ? T('Allergens') + ' ' + r.al : ''].filter(Boolean).join(' · ');
            if (mt) det.appendChild(ttEl('span', 'lunch-meta no-i18n', mt));
          });
          notes.forEach(function(l) { det.appendChild(ttEl('span', 'lunch-sub no-i18n', l)); });
          if (!locked && !isOn) {
            var ob = ttEl('button', 'btn lunch-order no-i18n', T('Order') + ' ' + letter); ob.type = 'button';
            ob.addEventListener('click', function(e) { e.stopPropagation(); ob.disabled = true; card.classList.add('busy'); lunchOrder(pick.date, meal, letter, false, ob); });
            det.appendChild(ob);
          }
          function setOpen(o) { lunchOpenRows[key] = o; det.hidden = !o; card.classList.toggle('open', o); hd.setAttribute('aria-expanded', o ? 'true' : 'false'); }
          hd.addEventListener('click', function() { setOpen(!lunchOpenRows[key]); });
          card.appendChild(det); setOpen(!!lunchOpenRows[key]);
          ttSheetBody.appendChild(card);
        });
        if (soupOnly.length) {
          var so = ttEl('button', 'lunch-soup-more'); so.type = 'button';
          var rng = soupOnly.length > 2 && soupOnly.every(function(l, i) { return i === 0 || l.charCodeAt(0) === soupOnly[i - 1].charCodeAt(0) + 1; }) ? soupOnly[0] + '–' + soupOnly[soupOnly.length - 1] : soupOnly.join(', ');
          so.appendChild(ttEl('span', 'no-i18n', 'Menu ' + rng));
          so.appendChild(ttEl('span', 'lunch-soup-t', showSoup ? 'Hide' : 'only soup'));
          so.setAttribute('aria-expanded', showSoup ? 'true' : 'false');
          so.addEventListener('click', function() { lunchOpenRows[pick.date + ':soup'] = !showSoup; openLunchSheet(pick.date); });
          ttSheetBody.appendChild(so);
        }
        lunchTail.unshift(info); lunchTail.forEach(function(x) { ttSheetBody.appendChild(x); });
      } else ttSheetBody.appendChild(ttEl('p', 'sheet-p', 'No lunch this day'));
    } else ttSheetBody.appendChild(c && c.err ? ttEl('p', 'sheet-p ns-error', c.err) : nsSkel(4, true));
    var actions = ttEl('div', 'sheet-actions'); var close = ttEl('button', 'btn', 'Close'); close.type = 'button'; close.addEventListener('click', closeSheets);
    actions.appendChild(close); ttSheetBody.appendChild(actions);
    if (!ttSheet.classList.contains('open')) openSheet(ttSheet);
    document.body.classList.add('lunch-open');
    /* 2.0: opening the sheet asks EduPage again when the copy is over a minute old, so an order made on EduPage itself shows up */
    if ((!c || Date.now() - c.at > 60 * 1000 || (c.err && !c.days.length)) && lunchAutoOk(15 * 1000)) lunchRefresh(!!c).then(function(n) { if (n && (!c || n.at !== c.at || n.err !== c.err) && document.body.classList.contains('lunch-open')) openLunchSheet(dayIso); });
  }
  window.NotesinoLunch = { open: openLunchSheet, refresh: lunchRefresh };

