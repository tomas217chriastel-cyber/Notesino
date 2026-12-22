/** Profile data, the profile card, saving it to the relay, the profile editor and other people's cards.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ----- profile data ----- */
  var XP_MEDIA = 'notesino_profile_media_v1';
  function xpProf() {
    if (!settings.profile || typeof settings.profile !== 'object') settings.profile = {};
    var p = settings.profile, D = { name: '', handle: '', pronouns: '', bio: '', statusText: '', theme: ['#3759df', '#212128'], banner: { k: 'color', v: '#3759df' }, deco: '', effect: '', nameStyle: '', av: 0, bv: 0 };
    Object.keys(D).forEach(function(k) { if (p[k] === undefined) p[k] = D[k]; });
    return p;
  }
  function xpMedia() { try { return JSON.parse(localStorage.getItem(XP_MEDIA) || '{}') || {}; } catch (e) { return {}; } }
  function xpSetMedia(m) { try { localStorage.setItem(XP_MEDIA, JSON.stringify(m)); return true; } catch (e) { showToast('Not enough space on this device for that picture.'); return false; } }
  function xpRelUrl(src) { return src && src.charAt(0) === '/' ? (userRelay() || '') + src : src; }
  /* items you only get from the calendar are checked here, so a synced
     profile from another device never shows something you do not own */
  /* the everyday shader looks are gone; what you won in the Advent calendar stays yours */
  function xpAllowed(kind, v) {
    if (kind === 'banner') return !!(XFX[v] && XFX[v].fest) && xmOwned('b-' + v);
    if (kind === 'deco') return !v || v === 'none' || (!!(XDECO[v] && XDECO[v].fest) && xmOwned('d-' + v));
    if (kind === 'name') return !v || v === 'plain' || (!!(XNAMES[v] && XNAMES[v].fest) && xmOwned('n-' + v));
    if (kind === 'effect') return !v || v === 'none' || ((v === 'snow' || v === 'stars') && xmOwned('e-' + v));
    return true;
  }
  function xpPlainBanner(theme) { var c = theme && theme[0]; return { k: 'color', v: /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#3759df' }; }
  function xpMine() {
    var u = loadUser(), g = (u && u.profile) || null, p = xpProf(), m = xpMedia();
    var banner = p.banner && p.banner.k === 'fx' && !xpAllowed('banner', p.banner.v) ? xpPlainBanner(p.theme) : p.banner;
    return {
      id: g && g.id, name: p.name || (g && g.name) || 'You', handle: p.handle, pronouns: p.pronouns, bio: p.bio, statusText: p.statusText, theme: p.theme, banner: banner,
      deco: xpAllowed('deco', p.deco) ? p.deco : '', effect: xpAllowed('effect', p.effect) ? p.effect : '', nameStyle: xpAllowed('name', p.nameStyle) ? p.nameStyle : '',
      badges: xmBadges(), since: p.since || 0,
      picture: m.avatar || (p.av && g ? '/avatar/' + g.id + '?v=' + p.av : (g && g.picture) || ''),
      bannerImage: m.banner || (p.bv && g ? '/banner/' + g.id + '?v=' + p.bv : '')
    };
  }
  function xpRefreshFaces() {
    if (!XFX) return;
    var u = loadUser(), p = xpProf(), mine = xpMine();
    if (!u && !p.name && !xpMedia().avatar) return;
    var face = { name: mine.name, picture: xpRelUrl(mine.picture) };
    ['avatarBtnFace', 'meTabFace', 'accountFace'].forEach(function(id) { var el = document.getElementById(id); if (el) renderAvatar(el, face); });
    var an = document.getElementById('accountName'); if (an && u) an.textContent = mine.name;
    meTabLabel();
    xsRenderSettingsRow();
  }

  /* ----- the profile card ----- */
  function xcCard(d, opts) {
    opts = opts || {};
    var card = ttEl('div', 'xc');
    card.style.setProperty('--p1', (d.theme && d.theme[0]) || '#3759df'); card.style.setProperty('--p2', (d.theme && d.theme[1]) || '#212128');
    var inn = ttEl('div', 'xc-in'), ban = ttEl('div', 'xc-ban');
    var bk = d.banner || {}; if (bk.k !== 'image' && bk.k !== 'color' && !(XFX[bk.v] && XFX[bk.v].fest)) bk = xpPlainBanner(d.theme);
    if (bk.k === 'image' && d.bannerImage) ban.style.backgroundImage = 'url("' + xpRelUrl(d.bannerImage).replace(/"/g, '%22') + '")';
    else if (bk.k === 'color' && /^#[0-9a-f]{6}$/i.test(bk.v || '')) ban.style.setProperty('--bc', bk.v);
    else { var bc = document.createElement('canvas'); ban.appendChild(bc); xfxPaint(bc, bk.v); }
    inn.appendChild(ban);
    var body = ttEl('div', 'xc-body'), avw = ttEl('div', 'xc-avw');
    var av = ttEl('span', 'av xc-av'); renderAvatar(av, { name: d.name, picture: xpRelUrl(d.picture) }); avw.appendChild(av);
    var dec = ttEl('span'); xmDeco(dec, d.deco); avw.appendChild(dec);
    body.appendChild(avw);
    var nm = ttEl('div', 'xc-name'); xmName(nm, d.name || 'You', d.nameStyle, 23); body.appendChild(nm);
    var sub = [d.handle ? '@' + d.handle : '', d.pronouns].filter(Boolean).join(' · ');
    if (sub) body.appendChild(ttEl('div', 'xc-sub', sub));
    if (d.statusText) body.appendChild(ttEl('div', 'xc-bub', d.statusText));
    var about = ttEl('div', 'xc-about'), any = false;
    if (d.bio) { about.appendChild(ttEl('b', null, 'About me')); about.appendChild(ttEl('span', null, d.bio)); any = true; }
    if (d.since) { about.appendChild(ttEl('b', null, 'Member since')); about.appendChild(ttEl('span', null, new Date(d.since).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))); any = true; }
    var badges = (d.badges || []).map(xmBadgeLabel).filter(Boolean);
    if (badges.length) { var bw = ttEl('div', 'xc-badges'); badges.forEach(function(b) { bw.appendChild(ttEl('span', 'xc-badge', b)); }); about.appendChild(bw); any = true; }
    if (any) body.appendChild(about);
    inn.appendChild(body); card.appendChild(inn);
    if (d.effect === 'snow' || d.effect === 'stars') { var fx = document.createElement('canvas'); fx.className = 'xc-fx'; fx.setAttribute('aria-hidden', 'true'); card.appendChild(fx); requestAnimationFrame(function() { xmParticles(fx, { kind: d.effect, scale: .6, color: 'rgba(255,255,255,.6)' }, 5200); }); }
    if (opts.actions) card.appendChild(opts.actions);
    return card;
  }

  /* ----- saving the profile (and sending it to the relay) ----- */
  var xpPushT = null, xpPushing = false;
  function xpChanged(full) { saveSettings(); xpRefreshFaces(); if (full !== false) xpRenderCard(); clearTimeout(xpPushT); xpPushT = setTimeout(xpPush, 1500); }
  async function xpClaimHandle(v) {
    v = String(v || '').trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9._]{3,32}$/.test(v)) throw new Error('Use 3 to 32 letters, numbers, dots or underscores.');
    var p = xpProf(), old = p.okHandle || '';
    p.handle = v; saveSettings();
    for (var i = 0; xpPushing && i < 50; i++) await new Promise(function(r) { setTimeout(r, 200); });
    clearTimeout(xpPushT); await xpPush();
    if (p.okHandle !== v) { p.handle = old; saveSettings(); throw new Error(navigator.onLine === false ? 'You are offline. Try again in a moment.' : 'That username is taken. Try another.'); }
    if (typeof meRender === 'function') meRender();
    return v;
  }
  window.NotesinoProfile = { claimHandle: xpClaimHandle, hasHandle: function() { return !!xpProf().okHandle; } };
  async function xpPush() {
    var u = loadUser(); if (!u || xpPushing) return;
    var p = xpProf(), m = xpMedia(), mine = xpMine();
    var body = { profile: { name: p.name, handle: (p.handle || p.okHandle) ? p.handle : undefined, pronouns: p.pronouns, bio: p.bio, statusText: p.statusText, theme: p.theme, banner: mine.banner, deco: mine.deco, effect: mine.effect, nameStyle: mine.nameStyle, badges: mine.badges } };
    if (m.dirtyA) body.avatar = m.avatar || '';
    if (m.dirtyB) body.bannerImage = m.banner || '';
    xpPushing = true;
    try {
      var res = await fetch(u.relayUrl + '/me/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + u.token }, body: JSON.stringify(body) });
      var data = await res.json().catch(function() { return null; });
      if (!data || !data.ok) {
        if (data && data.step === 'handle-taken') { p.handle = p.okHandle || ''; saveSettings(); xpStatus(data.error, 'error'); var hi = document.getElementById('xpHandle'); if (hi) hi.value = p.handle; }
        else xpStatus((data && data.error) || 'Could not save your profile online. It is saved on this device.', 'error');
      } else {
        var pr = data.profile || {}, va = /[?&]v=(\d+)/.exec(pr.picture || ''), vb = /[?&]v=(\d+)/.exec(pr.bannerImage || '');
        p.av = va ? +va[1] : 0; p.bv = vb ? +vb[1] : 0; p.okHandle = p.handle; if (pr.since) p.since = pr.since;
        if (m.dirtyA || m.dirtyB) { delete m.dirtyA; delete m.dirtyB; if (p.av) delete m.avatar; if (p.bv) delete m.banner; xpSetMedia(m); }
        saveSettings(); xpStatus('Saved', 'ok');
        if (window.NotesinoLive) window.NotesinoLive.send({ t: 'profile' });
      }
    } catch (e) { xpStatus('Offline. Your profile is saved on this device and goes online later.', ''); }
    xpPushing = false;
  }
  function xpStatus(text, kind) { var el = document.getElementById('xpStatus'); if (el) { el.textContent = text || ''; el.className = 'sheet-status' + (kind ? ' ' + kind : ''); } }
  function xpResize(file, w, h, max) {
    return new Promise(function(resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function() {
        URL.revokeObjectURL(url);
        var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d');
        var s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
        x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        var out = '', q = .86;
        for (var i = 0; i < 6; i++) { out = c.toDataURL('image/webp', q); if (out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/jpeg', q); if (out.length <= max) break; q -= .12; }
        out.length <= max ? resolve(out) : reject(new Error('That picture is too big.'));
      };
      img.onerror = function() { URL.revokeObjectURL(url); reject(new Error('That file is not a picture.')); };
      img.src = url;
    });
  }

  /* ----- the profile editor ----- */
  var xpSheet = document.getElementById('profileSheet');
  function xpRenderCard() { var box = document.getElementById('xpCard'); if (!box) return; box.innerHTML = ''; box.appendChild(xcCard(xpMine())); }
  function xpLockedTap() { showToast(xmEvent().active ? 'Open it in the advent calendar.' : 'This one came from the advent calendar.'); }
  function xpOpt(label, pressed, locked, art, onPick) {
    var b = ttEl('button', 'xp-opt' + (locked ? ' locked' : '')); b.type = 'button'; b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (locked) b.setAttribute('aria-disabled', 'true');
    var th = ttEl('span', 'xp-th'); if (art) art(th); if (locked) th.appendChild(ttEl('span', 'xp-lock', 'Advent'));
    b.appendChild(th); b.appendChild(ttEl('span', null, label));
    b.addEventListener('click', function() { if (locked) xpLockedTap(); else onPick(); });
    return b;
  }
  function xpRender() {
    var body = document.getElementById('xpBody'); if (!body) return;
    var p = xpProf(), u = loadUser(), mine = xpMine();
    body.innerHTML = '';
    var cw = ttEl('div', 'xp-card'); cw.id = 'xpCard'; body.appendChild(cw); xpRenderCard();
    var st = ttEl('div', 'sheet-status'); st.id = 'xpStatus'; st.setAttribute('role', 'status'); body.appendChild(st);
    var mfOn = MF.embedded;
    if (mfOn) {
      var mfBox = ttEl('div', 'xp-mf');
      mfBox.appendChild(ttEl('span', null, u ? 'Your name, picture, pronouns, About me and username come from your Multiflow profile. Banner, colours and effects are set here.' : 'Connect Google in Multiflow Settings to show this profile to friends.'));
      var mfB = ttEl('button', 'btn btn-secondary btn-small', u ? 'Edit in Multiflow' : 'Open Multiflow Settings'); mfB.type = 'button';
      mfB.addEventListener('click', function() { closeSheets(); mfAsk(u ? 'mf:open-profile' : 'mf:open-settings'); });
      mfBox.appendChild(mfB); body.appendChild(mfBox);
    } else if (!u) body.appendChild(ttEl('p', 'xp-note', 'You are not signed in, so this profile stays on this device. Sign in with Multiflow to show it to friends and to add friends.'));
    var sec = function(t, note) { var h = ttEl('div', 'xp-sec'); h.appendChild(ttEl('h3', 'sheet-h3', t)); if (note) h.appendChild(ttEl('span', 'xp-note', note)); body.appendChild(h); };
    var field = function(label, id, val, max, multi, onSave, onInput) {
      var l = ttEl('label', 'xp-field'), top = ttEl('span'); top.appendChild(ttEl('b', null, label)); var cnt = ttEl('small'); top.appendChild(cnt); l.appendChild(top);
      var inp = document.createElement(multi ? 'textarea' : 'input'); inp.id = id; inp.value = val || ''; inp.maxLength = max; l.appendChild(inp);
      var c = function() { cnt.textContent = multi ? inp.value.length + ' / ' + max : ''; }; c();
      inp.addEventListener('input', function() { c(); if (onInput) onInput(inp.value); });
      inp.addEventListener('change', function() { onSave(inp.value); });
      body.appendChild(l); return inp;
    };

    if (!mfOn) {
    sec('Picture');
    var pr = ttEl('div', 'xp-row');
    var up = ttEl('button', 'btn btn-secondary btn-small', 'Upload a picture'); up.type = 'button';
    var fileA = document.createElement('input'); fileA.type = 'file'; fileA.accept = 'image/*'; fileA.hidden = true;
    up.addEventListener('click', function() { fileA.click(); });
    fileA.addEventListener('change', function() { var f = fileA.files && fileA.files[0]; if (!f) return; xpResize(f, 256, 256, 120000).then(function(d) { var m = xpMedia(); m.avatar = d; m.dirtyA = 1; if (xpSetMedia(m)) xpChanged(); }).catch(function(e) { xpStatus(e.message, 'error'); }); fileA.value = ''; });
    pr.appendChild(up); pr.appendChild(fileA);
    if (xpMedia().avatar || p.av) { var rm = ttEl('button', 'btn btn-secondary btn-small', u && u.profile && u.profile.picture ? 'Use my Google picture' : 'Remove picture'); rm.type = 'button'; rm.addEventListener('click', function() { var m = xpMedia(); delete m.avatar; m.dirtyA = 1; xpSetMedia(m); p.av = 0; xpChanged(); xpRender(); }); pr.appendChild(rm); }
    body.appendChild(pr);
    }

    sec('Banner');
    var bg = ttEl('div', 'xp-grid');
    XFX_BANNERS.filter(function(k) { return xpAllowed('banner', k); }).forEach(function(k) {
      var f = XFX[k], locked = !xpAllowed('banner', k);
      bg.appendChild(xpOpt(f.n, p.banner.k === 'fx' && p.banner.v === k, locked, function(th) { var c = document.createElement('canvas'); th.appendChild(c); xfxPaint(c, k); }, function() { p.banner = { k: 'fx', v: k }; xpChanged(); xpRender(); }));
    });
    if (bg.children.length) body.appendChild(bg);
    var br = ttEl('div', 'xp-row'); br.style.marginTop = '10px';
    ['#3759df', '#db2777', '#2563eb', '#059669', '#d97706', '#a4161a', '#1f2937'].forEach(function(c) { var s = ttEl('button', 'xp-sw'); s.type = 'button'; s.style.background = c; s.setAttribute('aria-label', 'Banner colour ' + c); s.setAttribute('aria-pressed', p.banner.k === 'color' && p.banner.v === c ? 'true' : 'false'); s.addEventListener('click', function() { p.banner = { k: 'color', v: c }; xpChanged(); xpRender(); }); br.appendChild(s); });
    var upB = ttEl('button', 'btn btn-secondary btn-small', p.banner.k === 'image' ? 'Change banner image' : 'Your own image'); upB.type = 'button';
    var fileB = document.createElement('input'); fileB.type = 'file'; fileB.accept = 'image/*'; fileB.hidden = true;
    upB.addEventListener('click', function() { fileB.click(); });
    fileB.addEventListener('change', function() { var f = fileB.files && fileB.files[0]; if (!f) return; xpResize(f, 960, 330, 400000).then(function(d) { var m = xpMedia(); m.banner = d; m.dirtyB = 1; if (xpSetMedia(m)) { p.banner = { k: 'image', v: '' }; xpChanged(); xpRender(); } }).catch(function(e) { xpStatus(e.message, 'error'); }); fileB.value = ''; });
    br.appendChild(upB); br.appendChild(fileB); body.appendChild(br);

    sec('Profile colours');
    var pairs = [['#3759df', '#212128'], ['#2f7a57', '#1b3a4b'], ['#a4161a', '#3b0d11'], ['#f2c14e', '#7a4b0a'], ['#5aa9e6', '#1b2a4b'], ['#db2777', '#1e1e24'], ['#111827', '#374151']];
    var pc = ttEl('div', 'xp-row');
    pairs.forEach(function(t) { var s = ttEl('button', 'xp-pair'); s.type = 'button'; s.style.background = 'linear-gradient(180deg,' + t[0] + ',' + t[1] + ')'; s.setAttribute('aria-label', 'Colours ' + t.join(' and ')); s.setAttribute('aria-pressed', p.theme[0] === t[0] && p.theme[1] === t[1] ? 'true' : 'false'); s.addEventListener('click', function() { p.theme = t.slice(); xpChanged(); xpRender(); }); pc.appendChild(s); });
    [0, 1].forEach(function(i) { var ci = document.createElement('input'); ci.type = 'color'; ci.className = 'xp-color'; ci.value = p.theme[i] || '#3759df'; ci.setAttribute('aria-label', i ? 'Bottom colour' : 'Top colour'); ci.addEventListener('input', function() { p.theme = p.theme.slice(); p.theme[i] = ci.value; xpRenderCard(); }); ci.addEventListener('change', function() { xpChanged(false); }); pc.appendChild(ci); });
    body.appendChild(pc);

    sec(mfOn ? 'Status' : 'About you');
    if (!mfOn) {
    field('Display name', 'xpName', p.name, 40, false, function(v) { p.name = v.trim(); xpChanged(); }, function(v) { p.name = v.trim(); xpRenderCard(); });
    var hi = field('Username', 'xpHandle', p.handle, 32, false, function(v) {
      v = v.trim().toLowerCase().replace(/^@/, '');
      if (v && !/^[a-z0-9._]{3,32}$/.test(v)) { xpStatus('Usernames are 3 to 32 letters, numbers, dots or underscores.', 'error'); return; }
      p.handle = v; hi.value = v; xpChanged();
    });
    hi.autocapitalize = 'none'; hi.spellcheck = false; hi.placeholder = 'e.g. alex.studies';
    body.appendChild(ttEl('p', 'xp-note', 'Friends add you with your username. It has to be unique.'));
    field('Pronouns', 'xpPron', p.pronouns, 24, false, function(v) { p.pronouns = v.trim(); xpChanged(); }, function(v) { p.pronouns = v.trim(); xpRenderCard(); });
    field('About me', 'xpBio', p.bio, 300, true, function(v) { p.bio = v; xpChanged(); }, function(v) { p.bio = v; xpRenderCard(); });
    }

    var sti = field('Status message', 'xpStatusText', p.statusText, 80, false, function(v) { p.statusText = v.trim(); xpChanged(); }, function(v) { p.statusText = v.trim(); xpRenderCard(); });
    sti.placeholder = 'e.g. Studying for the biology test';

    var decos = Object.keys(XDECO).filter(function(k) { return xpAllowed('deco', k); });
    if (decos.length > 1) {
    sec('Picture effect');
    var dg = ttEl('div', 'xp-grid');
    decos.forEach(function(k) {
      var locked = !xpAllowed('deco', k);
      dg.appendChild(xpOpt(XDECO[k].n, (p.deco || 'none') === k, locked, function(th) { var w = ttEl('span', 'xp-mini'); var a = ttEl('span', 'av'); renderAvatar(a, { name: mine.name, picture: xpRelUrl(mine.picture) }); w.appendChild(a); var d = ttEl('span'); xmDeco(d, k); w.appendChild(d); th.appendChild(w); }, function() { p.deco = k === 'none' ? '' : k; xpChanged(); xpRender(); }));
    });
    body.appendChild(dg);
    }

    var nstyles = Object.keys(XNAMES).filter(function(k) { return xpAllowed('name', k); });
    if (nstyles.length > 1) {
    sec('Name style');
    var ng = ttEl('div', 'xp-grid');
    nstyles.forEach(function(k) {
      var locked = !xpAllowed('name', k);
      ng.appendChild(xpOpt(XNAMES[k].n, (p.nameStyle || 'plain') === k, locked, function(th) { var s = ttEl('span', 'xp-ns'); th.appendChild(s); xmName(s, (mine.name || 'You').split(' ')[0], k, 16); }, function() { p.nameStyle = k === 'plain' ? '' : k; xpChanged(); xpRender(); }));
    });
    body.appendChild(ng);
    }

    var fxs = Object.keys(XEFFECTS).filter(function(k) { return xpAllowed('effect', k); });
    if (fxs.length > 1) {
    sec('Profile effect');
    var eg = ttEl('div', 'seg'); eg.setAttribute('role', 'group'); eg.setAttribute('aria-label', 'Profile effect');
    fxs.forEach(function(k) { var locked = !xpAllowed('effect', k), on = (p.effect || 'none') === k; var b = ttEl('button', 'seg-btn' + (on ? ' active' : ''), XEFFECTS[k] + (locked ? ' (Advent)' : '')); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.addEventListener('click', function() { if (locked) return xpLockedTap(); p.effect = k === 'none' ? '' : k; xpChanged(); xpRender(); }); eg.appendChild(b); });
    body.appendChild(eg);
    }

    var acts = ttEl('div', 'sheet-actions'); acts.style.marginTop = '18px';
    var fr = ttEl('button', 'btn btn-secondary', 'Friends'); fr.type = 'button'; fr.addEventListener('click', xfOpen); acts.appendChild(fr);
    if (xmEvent().active) { var adv = ttEl('button', 'btn btn-secondary', 'Advent calendar'); adv.type = 'button'; adv.addEventListener('click', xaOpen); acts.appendChild(adv); }
    body.appendChild(acts);
  }
  async function xpOpen() {
    xpRender(); openSheet(xpSheet);
    var u = loadUser(), p = xpProf();
    if (u && !p.since) { try { var r = await fetch(u.relayUrl + '/me/profile', { headers: { 'Authorization': 'Bearer ' + u.token } }); var d = await r.json(); if (d && d.ok && d.profile) { if (d.profile.since) p.since = d.profile.since; if (!p.okHandle && d.profile.handle) { p.okHandle = d.profile.handle; if (!p.handle) p.handle = d.profile.handle; } saveSettings(); xpRenderCard(); } } catch (e) {} }
  }

  /* settings: your card at the top */
  function xsRenderSettingsRow() {
    var row = document.getElementById('setProfileRow'); if (!row) return;
    var m = xpMine(); row.innerHTML = '';
    var box = ttEl('div', 'xs-prof'); box.style.setProperty('--p1', m.theme[0]); box.style.setProperty('--p2', m.theme[1]);
    var av = ttEl('span', 'av'); renderAvatar(av, { name: m.name, picture: xpRelUrl(m.picture) }); box.appendChild(av);
    var t = ttEl('span'); t.appendChild(ttEl('b', null, m.name)); t.appendChild(ttEl('small', null, m.handle ? '@' + m.handle : 'Pick a username so friends can add you')); box.appendChild(t);
    var b = ttEl('button', 'btn btn-small', 'Edit profile'); b.type = 'button'; b.addEventListener('click', xpOpen); box.appendChild(b);
    row.appendChild(box);
  }

  /* ----- someone else's card ----- */
  var xqSheet = document.getElementById('peerSheet');
  async function xqOpen(id, fallback, focusShare) {
    var box = document.getElementById('xqBody'); if (!box) return;
    box.innerHTML = ''; box.appendChild(xcCard({ name: (fallback && fallback.name) || 'Friend', picture: fallback && fallback.picture, deco: fallback && fallback.deco, nameStyle: fallback && fallback.ns }));
    openSheet(xqSheet);
    var u = loadUser(); if (!u || !/^[0-9a-f]{24}$/.test(id || '')) return;
    try {
      var r = await fetch(u.relayUrl + '/profile/' + id, { headers: { 'Authorization': 'Bearer ' + u.token } }); var d = await r.json();
      if (!d || !d.ok) return;
      var acts = ttEl('div', 'sheet-actions'); acts.style.margin = '12px 0 0';
      if (u.profile && u.profile.id !== id) {
        var known = xfData && xfData.friends && xfData.friends.some(function(f) { return f.id === id; });
        if (!known) { var add = ttEl('button', 'btn', 'Add friend'); add.type = 'button'; add.addEventListener('click', function() { xfRequest({ id: id }, add); }); acts.appendChild(add); }
      }
      box.innerHTML = ''; box.appendChild(xcCard(d.profile)); if (acts.children.length) box.appendChild(acts);
      var fr = xfData && xfData.friends && xfData.friends.filter(function(f) { return f.id === id; })[0];
      if (fr && window.NotesinoShare) {
        box.appendChild(ttEl('h3', 'sheet-h3', 'Your notebooks'));
        box.appendChild(window.NotesinoShare.panel(fr));
        if (focusShare) setTimeout(function() { var h = box.querySelector('.sh-panel'); if (h && h.scrollIntoView) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 250);
      }
    } catch (e) {}
  }

