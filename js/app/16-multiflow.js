/** Multiflow: signing in and the profile come from the Multiflow hub this app is opened in.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ---------- Multiflow ----------
     Opened inside the Multiflow app (served at notesino.localhost:<port> and framed by
     localhost:<port>), Notesino takes its sign-in and profile from Multiflow: Multiflow
     connects Google once and hands over the relay token, name, picture, pronouns and bio.
     Google sign-in, sign-out and the name/picture/about fields are hidden here; EduPage,
     calendar, banners and effects stay in Notesino. Standalone Notesino is unchanged. */
  var MF = (function() {
    var embedded = false, origins = [];
    try {
      embedded = window.parent !== window;
      var port = location.port ? ':' + location.port : '';
      origins = ['http://localhost' + port, 'http://127.0.0.1' + port, 'http://localhost:5317', 'http://127.0.0.1:5317', 'https://tomas217chriastel-cyber.github.io'].filter(function(o, i, a) { return a.indexOf(o) === i; });
    } catch (e) {}
    return { embedded: embedded, origins: origins, on: false, session: null };
  })();
  window.NotesinoMF = MF;
  if (MF.embedded) document.documentElement.classList.add('in-multiflow');
  function mfAsk(type) { if (!MF.embedded) return; MF.origins.forEach(function(o) { try { window.parent.postMessage({ type: type }, o); } catch (e) {} }); }
  function mfSig(s) { s = s || ''; var a = 0; for (var i = 0; i < s.length; i++) a = (a * 31 + s.charCodeAt(i)) | 0; return s.length + ':' + (a >>> 0).toString(36); }
  function mfApply(s) {
    var first = !MF.on; MF.on = true; MF.session = s;
    var u = loadUser(), n = s.notesino;
    if (n && n.token && /^https:\/\//.test(n.relayUrl || '')) {
      if (!u || u.token !== n.token) {
        saveUser({ relayUrl: n.relayUrl, token: n.token, profile: n.account, calendar: !!n.offline, gOff: !!n.offline, mf: true });
        try { localStorage.setItem(EDU_RELAY_HINT_KEY, n.relayUrl); localStorage.setItem(WELCOME_KEY, '1'); } catch (e) {}
        var c = consentLocal();
        if (c && c.current) setTimeout(consentPush, 300);
        else setTimeout(function() { askConsent(function() { consentPush().then(function() { if (window.NotesinoSyncSoon) window.NotesinoSyncSoon(); }); }); }, 900);
        setTimeout(afterSignIn, 0);
        if (n.offline) gcalLoad(false).catch(function() {});
      } else if (u.profile && n.account) { u.profile = Object.assign({}, u.profile, n.account); saveUser(u); }
    } else if (u && u.mf) {
      /* Google was disconnected in Multiflow: sign out here too (notes on this device stay) */
      gSetAccess('', 0); gcalState = { events: null, error: '' }; calCacheClear(); saveUser(null);
    }
    /* the profile: name, pronouns, about and picture come from Multiflow */
    var p = xpProf(), mp = s.profile || {}, m = xpMedia();
    p.name = String(mp.displayName || mp.username || '').slice(0, 40);
    p.pronouns = String(mp.pronouns || '').slice(0, 24);
    p.bio = String(mp.bio || '').slice(0, 300);
    if (/^data:image\/(webp|png|jpeg);base64,/.test(mp.avatar || '') && mp.avatar.length < 150000) {
      if (m.mfSig !== mfSig(mp.avatar)) { m.avatar = mp.avatar; m.mfSig = mfSig(mp.avatar); delete m.dirtyA; xpSetMedia(m); }
    } else if (m.mfSig) { delete m.avatar; delete m.mfSig; xpSetMedia(m); p.av = 0; }
    if (/^#[0-9a-f]{6}$/i.test(mp.accent || '') && first && (!p.theme || p.theme[0] === '#3759df')) p.theme = [mp.accent, p.theme && p.theme[1] || '#212128'];
    saveSettings();
    var u2 = loadUser();
    if (u2 && !p.okHandle) fetch(u2.relayUrl + '/me/profile', { headers: { Authorization: 'Bearer ' + u2.token } }).then(function(r) { return r.json(); }).then(function(d) {
      if (d && d.ok && d.profile && d.profile.handle) { p.okHandle = p.handle = d.profile.handle; if (d.profile.since) p.since = d.profile.since; saveSettings(); meTabLabel(); }
    }).catch(function() {});
    refreshAccountUi();
    if (xpSheet && xpSheet.classList.contains('open')) xpRender();
    var ws = document.getElementById('welcomeSheet'); if (ws && ws.classList.contains('open') && loadUser()) closeSheets();
  }
  if (MF.embedded) {
    window.addEventListener('message', function(e) {
      if (e.source !== window.parent || MF.origins.indexOf(e.origin) === -1) return;
      var d = e.data; if (!d || typeof d !== 'object' || d.type !== 'mf:session' || d.v !== 1) return;
      try { mfApply(d); } catch (err) { console.error('Multiflow hand-off', err); }
    });
    mfAsk('mf:hello');
  }

