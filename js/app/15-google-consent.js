/** Google account and Google Calendar, and the cloud-consent choice.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Google account + Calendar ----------
     "Continue with Google" runs in the browser (Google's token client), asking
     for profile + Calendar in one consent. The relay only verifies the token
     belongs to our OAuth client and remembers name/picture (a small user
     record in KV). The Calendar access token itself never leaves this device. */
  var USER_KEY = 'notesino_user_v1';
  var WELCOME_KEY = 'notesino_welcome_done_v1';
  var G_SCOPE = 'openid email profile https://www.googleapis.com/auth/calendar.events';
  /* the Google access token is kept for its hour across restarts; with the relay's
     "gcal-offline" feature a fresh one comes from the relay whenever it runs out */
  var GTOK_KEY = 'notesino_gtok_v1';
  var gAccess = { token: '', exp: 0 };
  try { var gt0 = JSON.parse(localStorage.getItem(GTOK_KEY) || 'null'); if (gt0 && gt0.token && gt0.exp > Date.now()) gAccess = gt0; } catch (e) {}
  var CAL_CACHE_KEY = 'notesino_cal_cache_v1';
  function calCacheGet() { try { return JSON.parse(localStorage.getItem(CAL_CACHE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function calCacheSave(k, events) { try { var c = calCacheGet(); c[k] = { at: Date.now(), events: (events || []).slice(0, 250) }; localStorage.setItem(CAL_CACHE_KEY, JSON.stringify(c)); } catch (e) {} }
  function calCacheClear() { try { localStorage.removeItem(CAL_CACHE_KEY); } catch (e) {} }
  function gSetAccess(token, expiresIn) {
    gAccess = token ? { token: token, exp: Date.now() + (Number(expiresIn) || 3600) * 1000 - 60000 } : { token: '', exp: 0 };
    try { if (token) localStorage.setItem(GTOK_KEY, JSON.stringify(gAccess)); else localStorage.removeItem(GTOK_KEY); } catch (e) {}
  }
  var gClient = null, gReady = false, gPreparing = null, gPending = null, gOffline = false, gCode = null, gCodePending = null;
  var gcalState = { events: null, error: '' };

  function loadUser() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; } }
  function saveUser(u) { try { if (u) localStorage.setItem(USER_KEY, JSON.stringify(u)); else localStorage.removeItem(USER_KEY); } catch (e) {} }
  function userRelay() { var u = loadUser(); return (u && u.relayUrl) || eduKnownRelay(); }

  function renderAvatar(el, profile) {
    el.textContent = '';
    el.style.removeProperty('--av-bg');
    if (!profile) { el.innerHTML = '<svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="var(--p-ink2)" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.4-3.8 13.6-3.8 15 0"/></svg>'; el.style.setProperty('--av-bg', 'var(--p-line)'); return; } /* not signed in: a plain person outline, not a question mark */
    var name = profile.name || '?';
    var hue = 0; for (var i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
    el.style.setProperty('--av-bg', 'hsl(' + hue + ' 55% 32%)');
    var initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(function(w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
    if (profile.picture) {
      var img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.src = profile.picture.charAt(0) === '/' ? (userRelay() || '') + profile.picture : profile.picture;
      img.addEventListener('error', function() { img.remove(); el.textContent = initials; });
      el.appendChild(img);
    } else el.textContent = initials;
  }

  /* the Profile tab shows the person's username under the picture ("Me" when there is none) */
  function meTabLabel() {
    var el = document.getElementById('meTabName'); if (!el) return;
    var u = loadUser(), h = '';
    /* read-only: xpProf() would write default profile fields into the settings */
    try { if (u) { var pp = (typeof settings !== 'undefined' && settings.profile) || {}; h = pp.handle || pp.okHandle || (u.profile && u.profile.name ? u.profile.name.split(/\s+/)[0] : ''); } } catch (e) {}
    var txt = h ? h : (window.NS_I18N ? NS_I18N.t('Me') : 'Me');
    el.classList.toggle('no-i18n', !!h);
    if (el.textContent !== txt) el.textContent = txt;
    if (el.title !== (h ? '@' + h : '')) el.title = h ? '@' + h : '';
  }
  function refreshAccountUi() {
    var u = loadUser();
    var p = u && u.profile;
    renderAvatar(document.getElementById('avatarBtnFace'), p);
    renderAvatar(document.getElementById('meTabFace'), p);
    meTabLabel();
    if (typeof openSection !== 'undefined' && openSection === 'today' && typeof renderToday === 'function') renderToday();
    document.getElementById('avatarBtn').setAttribute('aria-label', p ? 'Account: ' + p.name : 'Sign in');
    renderAvatar(document.getElementById('accountFace'), p);
    document.getElementById('accountName').textContent = p ? p.name : '';
    document.getElementById('accountMail').textContent = p ? p.email : '';
    document.getElementById('setAccountStatus').textContent = p ? p.name : 'Not signed in';
    var calOn = !!(u && u.calendar);
    document.getElementById('accountCalStatus').textContent = calOn ? 'Connected' : 'Not connected';
    document.getElementById('accountCalBtn').textContent = calOn ? 'Refresh' : 'Connect';
    var cs = document.getElementById('setCloudSync'); if (cs) cs.checked = !!settings.cloudSync;
    document.getElementById('gcalBlock').hidden = !calOn;
    renderGcal();
    renderAcalAccount();
    if (typeof xpRefreshFaces === 'function') xpRefreshFaces();
  }

  function loadGsi() {
    return new Promise(function(resolve, reject) {
      if (window.google && google.accounts && google.accounts.oauth2) return resolve();
      var sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
      sc.onload = function() { resolve(); };
      sc.onerror = function() { reject(new Error('Could not load Google sign-in. Check your connection.')); };
      document.head.appendChild(sc);
    });
  }

  /* Loads Google's script and the client id ahead of the tap, so the popup is
     opened straight from the user's click (browsers block it otherwise). */
  function gPrepare(relayRaw) {
    var relay = sanitizeRelayUrl(relayRaw) || userRelay();
    if (!relay) return Promise.reject(Object.assign(new Error('Enter your relay address first.'), { step: 'no-relay' }));
    if (gReady) return Promise.resolve();
    if (gPreparing) return gPreparing;
    gPreparing = fetch(relay + '/config').then(function(r) { return r.json(); }).then(function(cfg) {
      if (!cfg || !cfg.googleClientId) throw Object.assign(new Error('Google sign-in is not set up on your relay yet. Add your Google client ID (see edupage-relay/README.md), then try again.'), { step: 'google-not-configured' });
      gOffline = (cfg.features || []).indexOf('gcal-offline') !== -1;
      return loadGsi().then(function() {
        if (gOffline) {
          try {
            gCode = google.accounts.oauth2.initCodeClient({
              client_id: cfg.googleClientId, scope: G_SCOPE, ux_mode: 'popup', select_account: true,
              callback: function(r) { if (gCodePending) gCodePending.cb(r); },
              error_callback: function(e) { if (gCodePending) gCodePending.err(e); }
            });
          } catch (e) { gCode = null; }
        }
        gClient = google.accounts.oauth2.initTokenClient({
          client_id: cfg.googleClientId,
          scope: G_SCOPE,
          callback: function(r) { if (gPending) gPending.cb(r); },
          error_callback: function(e) { if (gPending) gPending.err(e); }
        });
        gReady = true;
      });
    }).catch(function(err) { gPreparing = null; throw err; });
    return gPreparing;
  }

  function gRequestToken(prompt) {
    return new Promise(function(resolve, reject) {
      if (!gClient) return reject(new Error('Google is not ready yet.'));
      gPending = {
        cb: function(r) {
          gPending = null;
          if (r && r.access_token) {
            gSetAccess(r.access_token, r.expires_in);
            resolve(r);
          } else reject(new Error((r && (r.error_description || r.error)) || 'Google sign-in was cancelled.'));
        },
        err: function(e) { gPending = null; reject(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in could not open. Allow pop-ups and try again.')); }
      };
      gClient.requestAccessToken({ prompt: prompt });
    });
  }

  /* Google's code flow (relay has GOOGLE_CLIENT_SECRET): the relay swaps the code and keeps
     the refresh token, so the calendar keeps working after days away */
  function gRequestCode() {
    return new Promise(function(resolve, reject) {
      if (!gCode) return reject(new Error('Google is not ready yet.'));
      gCodePending = {
        cb: function(r) { gCodePending = null; if (r && r.code) resolve(r); else reject(new Error((r && (r.error_description || r.error)) || 'Google sign-in was cancelled.')); },
        err: function(e) { gCodePending = null; reject(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in could not open. Allow pop-ups and try again.')); }
      };
      gCode.requestCode();
    });
  }
  /* ----- 1.99 Consent: a plain choice before anything is stored in the cloud (2.0.2: no age question) ----- */
  var CONSENT_KEY = 'notesino_consent_v1', POLICY_V = 1;
  function consentLocal() { try { var c = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); if (c) c.current = c.v === POLICY_V; return c; } catch (e) { return null; } }
  /* 2.0.2: the under-16 parent step is gone; a consent left waiting for a parent becomes active again */
  (function consentMigrate() {
    var c = consentLocal(); if (!c) return;
    if (c.status === 'pending-parent' || 'birthYear' in c || 'ageBand' in c || 'parentToken' in c || 'parentEmail' in c || 'parentOk' in c) {
      var was = c.status === 'pending-parent'; if (was) c.status = 'active';
      delete c.birthYear; delete c.ageBand; delete c.parentToken; delete c.parentEmail; delete c.parentOk; delete c.current; consentSave(c);
      if (was) setTimeout(function() { consentPush().then(function() { if (typeof syncCycle === 'function') syncCycle(true); }); }, 1500);
    }
  })();
  function consentSave(c) { try { localStorage.setItem(CONSENT_KEY, JSON.stringify(c)); } catch (e) {} }
  var consentThen = null;
  function consentFormOk() { document.getElementById('consentGo').disabled = !document.getElementById('consentTerms').checked; }
  function askConsent(then) {
    consentThen = then || null; var c = consentLocal();
    document.getElementById('consentTerms').checked = !!(c && c.items && c.items.terms); document.getElementById('consentSharing').checked = !!(c && c.items && c.items.sharing); document.getElementById('consentSync').checked = !c || !c.items || c.items.sync !== false;
    document.getElementById('consentStatus').textContent = '';
    openSheet(document.getElementById('consentSheet')); consentFormOk();
  }
  ['consentTerms', 'consentSharing', 'consentSync'].forEach(function(id) { var e = document.getElementById(id); e.addEventListener('input', consentFormOk); e.addEventListener('change', consentFormOk); });
  document.getElementById('consentNo').addEventListener('click', function() { consentThen = null; closeSheets(); });
  document.getElementById('consentGo').addEventListener('click', function() {
    var c = { v: POLICY_V, at: Date.now(), items: { terms: true, sharing: document.getElementById('consentSharing').checked, sync: document.getElementById('consentSync').checked } };
    consentSave(c); var then = consentThen; consentThen = null; closeSheets(); if (then) setTimeout(then, 60);
  });
  /* tell the relay what was agreed (right after sign-in, and again when it is missing there) */
  async function consentPush() {
    var u = loadUser(), c = consentLocal(); if (!u || !c) return;
    try {
      var res = await fetch(u.relayUrl + '/me/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + u.token }, body: JSON.stringify({ v: c.v, items: c.items }) });
      var d = await res.json().catch(function() { return null; }); if (!d || !d.ok) return;
      c.status = d.consent.status; delete c.current; consentSave(c);
    } catch (e) {}
  }
  document.getElementById('privacyExport').addEventListener('click', async function() {
    var u = loadUser(), st = document.getElementById('privacyStatus'); if (!u) { st.textContent = NS_I18N.t('Sign in first.'); return; }
    try { var d = await (await fetch(u.relayUrl + '/me/export', { headers: { Authorization: 'Bearer ' + u.token } })).json(); if (!d.ok) throw new Error(d.error);
      var blob = new Blob([JSON.stringify(d.data, null, 2)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'orbit-my-data.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function() { URL.revokeObjectURL(a.href); }, 4000); st.textContent = NS_I18N.t('Downloaded'); }
    catch (e) { st.textContent = NS_I18N.t('Could not download. Try again.'); } });
  document.getElementById('privacyWithdraw').addEventListener('click', async function() {
    var u = loadUser(); if (!u) return; if (!window.confirm('Stop sharing and syncing? Your data stays on this device. You can agree again later.')) return;
    try { await fetch(u.relayUrl + '/me/consent/withdraw', { method: 'POST', headers: { Authorization: 'Bearer ' + u.token } }); settings.cloudSync = false; saveSettings(); var c = consentLocal(); if (c) { c.v = 0; c.status = 'withdrawn'; consentSave(c); } document.getElementById('privacyStatus').textContent = NS_I18N.t('Consent withdrawn'); if (window.nsCloudUpdate) window.nsCloudUpdate(); } catch (e) {} });
  window.NotesinoConsent = { ask: askConsent, push: consentPush, local: consentLocal };
  /* 2.0: the policy opens inside the app as a sheet with a back arrow (in the installed iPhone app a new
     tab replaced the app and there was no way back) */
  var policySheet = document.getElementById('policySheet');
  function openPolicy() {
    var fr = document.getElementById('policyFrame'), want = 'privacy.html?lang=' + (document.documentElement.lang === 'sk' ? 'sk' : 'en');
    if (fr.getAttribute('src') !== want) fr.setAttribute('src', want);
    openSheet(policySheet);
  }
  document.addEventListener('click', function(e) {
    var a = e.target.closest && e.target.closest('a[data-policy]'); if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); openPolicy();
  });
  window.NotesinoPolicy = openPolicy;


  var welcomeSheet = document.getElementById('welcomeSheet');
  var welcomeStatus = document.getElementById('welcomeStatus');
  var googleBtn = document.getElementById('googleSignInBtn');
  var welcomeRelayInput = document.getElementById('welcomeRelayInput');

  function setStatusText(el, text, kind) { el.textContent = text || ''; el.className = 'sheet-status' + (kind ? ' ' + kind : ''); }

  function openWelcome() {
    /* inside Multiflow there is no Google sign-in here: Multiflow connects it */
    if (MF.embedded) { showToast('Connect Google in Multiflow Settings to sign in.'); mfAsk('mf:open-settings'); return; }
    var known = userRelay();
    welcomeRelayInput.value = known;
    document.getElementById('welcomeRelayRow').hidden = true;
    setStatusText(welcomeStatus, '', '');
    openSheet(welcomeSheet);
  }

  /* Orbit has no Google sign-in of its own: you sign in to Multiflow, which hands Orbit its account (see MF below) */
  googleBtn.addEventListener('click', function() { try { localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {} closeSheets(); });
  document.getElementById('welcomeSkipBtn').addEventListener('click', function() { try { localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {} closeSheets(); });
  /* new people pick the username friends find them by, right after signing in */
  function welcomeHandleMode(on) {
    document.getElementById('welcomeHandleStep').hidden = !on;
    [googleBtn, document.getElementById('welcomeSkipBtn'), welcomeSheet.querySelector('.sheet-p')].forEach(function(e) { if (e) e.hidden = on; });
    welcomeSheet.querySelector('.welcome-h').textContent = on ? 'Pick a username' : 'Welcome to Orbit';
    setStatusText(welcomeStatus, '', '');
    if (on) setTimeout(function() { document.getElementById('welcomeHandleInput').focus(); }, 250);
  }
  document.getElementById('welcomeHandleSave').addEventListener('click', function() {
    var btn = this, v = document.getElementById('welcomeHandleInput').value;
    btn.disabled = true; setStatusText(welcomeStatus, 'Saving…', '');
    window.NotesinoProfile.claimHandle(v).then(function(h) { welcomeHandleMode(false); closeSheets(); showToast('You are @' + h); })
      .catch(function(err) { setStatusText(welcomeStatus, err.message, 'error'); }).then(function() { btn.disabled = false; });
  });
  document.getElementById('welcomeHandleInput').addEventListener('keydown', function(e) { if (e.key === 'Enter') document.getElementById('welcomeHandleSave').click(); });
  document.getElementById('welcomeHandleLater').addEventListener('click', function() { welcomeHandleMode(false); closeSheets(); });

  var accountSheet = document.getElementById('accountSheet');
  var accountStatus = document.getElementById('accountStatus');
  var accOpen = function(t) { return function() { var d = accountSheet.querySelector('.ns-sec[data-t="' + t + '"]'); if (d) { d.open = true; setTimeout(function() { d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50); } }; };
  var accShort = function(id) { var t = nsTxt(id); return !t || /^(not |nepripoj)/i.test(t) ? 'Connect' : /^(connected|pripojen)/i.test(t) ? 'Connected' : t; };
  var ACC_LAYOUT = {
    key: 'account',
    pull: ['#accountStatus', '#accountOutBtn'],
    hero: [
      { icon: 'cloud', label: 'Sync', color: '#0ea5e9', value: function() { return nsChecked('setCloudSync') ? (nsTxt('accountSyncStatus') || 'On') : 'Off'; }, on: function() { return nsChecked('setCloudSync'); }, go: accOpen('Sync between devices') },
      { icon: 'calOk', label: 'Google', color: '#4285f4', value: function() { return accShort('accountCalStatus'); }, on: function() { return accShort('accountCalStatus') === 'Connected'; }, go: accOpen('Google Calendar') },
      { icon: 'apple', label: 'Apple', color: '#475569', value: function() { return accShort('appleCalStatus'); }, on: function() { return accShort('appleCalStatus') === 'Connected'; }, go: accOpen('Apple Calendar') },
      { icon: 'widget', label: 'Widgets', color: '#f59e0b', value: function() { return 'Set up'; }, go: accOpen('Widgets') }
    ],
    cards: {
      'Google Calendar': { icon: 'calOk', color: '#4285f4', sum: function() { return nsTxt('accountCalStatus'); } },
      'Apple Calendar': { icon: 'apple', color: '#475569', sum: function() { return nsTxt('appleCalStatus'); } },
      'Sync between devices': { icon: 'cloud', color: '#0ea5e9', title: 'Sync between devices', sum: function() { return nsChecked('setCloudSync') ? nsTxt('accountSyncStatus') : 'Off'; } },
      'Widgets': { icon: 'widget', color: '#f59e0b', title: 'Widgets', sum: function() { return 'Lock Screen and Home Screen'; } },
      'Privacy and safety': { icon: 'shield', color: '#10b981', sum: function() { return 'Devices, sign out everywhere, delete account'; } }
    }
  };
  function openAccount() {
    if (!loadUser()) { openWelcome(); return; }
    refreshAccountUi();
    setStatusText(accountStatus, '', '');
    gPrepare(userRelay()).catch(function() {});
    prepareWidgetCode().catch(function() {});
    prepareWidgetScript().catch(function() {});
    widgetLinkEdu().then(function(st) { widgetEduState = st; widgetEduNote(st); });
    prepareWidgetCode().then(function() { widgetPushSnapshot(true); }).catch(function() {});
    nsCardify(accountSheet, ACC_LAYOUT);
    var ob = document.getElementById('accountOutBtn'); if (ob && !ob.__ic) { ob.__ic = 1; ob.innerHTML = nsIco('logout', 18) + '<span>Sign out</span>'; ob.classList.add('ns-out'); }
    openSheet(accountSheet);
  }
  document.getElementById('avatarBtn').addEventListener('click', openAccount);
  document.getElementById('meTab').addEventListener('click', openAccount);
  document.getElementById('moreAccountBtn').addEventListener('click', function() { moreMenu.classList.remove('open'); openAccount(); });
  document.getElementById('setAccountBtn').addEventListener('click', openAccount);
  document.getElementById('accountCalBtn').addEventListener('click', function() {
    setStatusText(accountStatus, 'Connecting to Google Calendar…', '');
    gcalLoad(true).then(function() {
      var u = loadUser(); if (u) { u.calendar = true; saveUser(u); }
      refreshAccountUi(); setStatusText(accountStatus, 'Calendar connected.', 'ok');
    }).catch(function(err) { setStatusText(accountStatus, err.message, 'error'); });
  });
  document.getElementById('accountOutBtn').addEventListener('click', function() {
    var u = loadUser();
    if (u) fetch(u.relayUrl + '/me/logout', { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token } }).catch(function() {});
    try { if (gAccess.token && window.google) google.accounts.oauth2.revoke(gAccess.token, function() {}); } catch (e) {}
    gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear();
    try { localStorage.removeItem(WIDGET_CODE_KEY); } catch (e) {}
    saveUser(null); refreshAccountUi(); closeSheets();
  });


  function accountLocalSignOut() {
    try { if (gAccess.token && window.google) google.accounts.oauth2.revoke(gAccess.token, function() {}); } catch (e) {}
    gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear();
    try { localStorage.removeItem(WIDGET_CODE_KEY); } catch (e) {}
    saveUser(null); refreshAccountUi(); closeSheets();
  }
  async function accountPost(path, body) {
    var u = loadUser(); if (!u) throw new Error('Not signed in.');
    var r = await fetch(u.relayUrl + path, { method: 'POST', headers: { 'Authorization': 'Bearer ' + u.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    var d = await r.json().catch(function() { return null; });
    if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
  }
  document.getElementById('accountOutAllBtn').addEventListener('click', function() {
    if (!window.confirm('Sign out on every device, this one included? Your notes stay on each device; you can sign in again any time.')) return;
    accountPost('/me/logout-all').then(function() { accountLocalSignOut(); showToast('Signed out on all devices.'); }).catch(function(e) { setStatusText(document.getElementById('accountStatus'), e.message, 'error'); });
  });
  document.getElementById('accountDeleteBtn').addEventListener('click', function() {
    if (!window.confirm('Delete your Orbit account? Everything stored online for it is removed: synced notes, reminders, settings, your profile, username and friends. Notes on this device stay here.')) return;
    if (!window.confirm('This cannot be undone. Delete the account now?')) return;
    accountPost('/me/delete', { confirm: 'DELETE' }).then(function() { accountLocalSignOut(); showToast('Your account was deleted. Notes on this device stay here.'); }).catch(function(e) { setStatusText(document.getElementById('accountStatus'), e.message, 'error'); });
  });

