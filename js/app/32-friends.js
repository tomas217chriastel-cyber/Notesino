/** Friends.
    Part of the app script: every js/app file is joined, in file-name order, inside one shared function scope (see vite.config.js). */

  /* ----- friends ----- */
  var xfSheet = document.getElementById('friendsSheet'), xfData = null;
  async function xfApi(path, body) {
    var u = loadUser(); if (!u) throw new Error('Sign in with Multiflow first.');
    var res = await fetch(u.relayUrl + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + u.token }, body: JSON.stringify(body) } : { headers: { 'Authorization': 'Bearer ' + u.token } });
    var d = await res.json().catch(function() { return null; });
    if (!d || !d.ok) throw new Error((d && d.error) || 'The relay did not answer.');
    return d;
  }
  async function xfLoad() { xfData = await xfApi('/friends'); if (window.NotesinoShare) window.NotesinoShare.reconcile(800); return xfData; }
  function xfRow(person, buttons) {
    var r = ttEl('div', 'xa-item');
    var w = ttEl('span', 'xp-mini'); w.style.cssText = 'width:40px;height:40px;flex:none;cursor:pointer';
    var av = ttEl('span', 'av'); av.style.cssText = 'width:40px;height:40px;font-size:16px'; renderAvatar(av, { name: person.name, picture: xpRelUrl(person.picture) }); w.appendChild(av);
    w.addEventListener('click', function() { xqOpen(person.id, person); });
    r.appendChild(w);
    var t = ttEl('span'); t.appendChild(ttEl('b', null, person.name)); t.appendChild(ttEl('small', null, [person.handle ? '@' + person.handle : '', person.statusText].filter(Boolean).join(' · '))); r.appendChild(t);
    buttons.forEach(function(b) { r.appendChild(b); });
    return r;
  }
  function xfBtn(label, primary, fn) { var b = ttEl('button', 'btn btn-small' + (primary ? '' : ' btn-secondary'), label); b.type = 'button'; b.addEventListener('click', function() { fn(b); }); return b; }
  /* icon buttons with a small caption, for the friends list */
  function xfIco(icon, caption, primary, fn, label) { var b = ttEl('button', 'xf-ico' + (primary ? ' pri' : '')); b.type = 'button'; nsCapBtn(b, icon, caption, label); b.addEventListener('click', function() { fn(b); }); return b; }
  async function xfRequest(target, btn) {
    if (btn) btn.disabled = true;
    try { var d = await xfApi('/friends/request', target); showToast(d.state === 'friends' ? 'You are friends now.' : 'Friend request sent.'); await xfLoad(); xfRender(); }
    catch (e) { showToast(e.message); }
    if (btn) btn.disabled = false;
  }
  async function xfAct(path, id, msg) { try { await xfApi(path, { id: id }); if (msg) showToast(msg); await xfLoad(); xfRender(); } catch (e) { showToast(e.message); } }
  async function xfInvite(friend, btn) {
    var L = window.NotesinoLive; if (!L) return;
    if (btn) btn.disabled = true;
    try {
      var b = L.board();
      if (!b) throw new Error('Open a notebook first.');
      if (!b.room) { await L.create(); b = L.board(); }
      if (!b || !b.room) throw new Error('Could not start sharing this notebook.');
      await xfApi('/friends/invite', { id: friend.id, room: b.room.id, title: b.name });
      showToast(friend.name.split(' ')[0] + ' is invited to "' + b.name + '".');
      if (btn) btn.textContent = 'Invited';
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  async function xfInviteAll(friend, btn) {
    var L = window.NotesinoLive; if (!L) return;
    if (btn) btn.disabled = true;
    try {
      var boards = await L.shareAll(), n = 0;
      for (var i = 0; i < boards.length; i++) { await xfApi('/friends/invite', { id: friend.id, room: boards[i].room.id, title: boards[i].name }); n++; }
      showToast(friend.name.split(' ')[0] + ' is invited to all ' + n + ' notebooks.');
      if (btn) btn.textContent = 'Invited';
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  window.NotesinoFriends = {
    list: function() { return (xfData && xfData.friends) || []; },
    loaded: function() { return !!xfData; },
    load: function() { return loadUser() ? xfLoad() : Promise.resolve(null); },
    open: function() { xfOpen(); },
    row: function(f, label, fn) { return xfRow(f, [xfBtn(label, true, fn)]); },
    inviteAll: xfInviteAll
  };
  async function xfJoinAll(invs, btn) {
    if (btn) btn.disabled = true;
    try {
      var added = await window.NotesinoLive.joinMany(invs.map(function(v) { return v.room; }));
      for (var i = 0; i < invs.length; i++) { try { await xfApi('/friends/invites/dismiss', { room: invs[i].room }); } catch (e) {} }
      Array.prototype.forEach.call(document.querySelectorAll('.xf-banner'), function(o) { o.remove(); });
      closeSheets(); showToast('Joined ' + added.length + ' notebook' + (added.length === 1 ? '' : 's'));
      xfLoad().catch(function() {});
    } catch (e) { showToast(e.message); if (btn) btn.disabled = false; }
  }
  async function xfJoin(inv) {
    try { await window.NotesinoLive.join(inv.room); closeSheets(); try { await xfApi('/friends/invites/dismiss', { room: inv.room }); } catch (e) {} }
    catch (e) { showToast(e.message); }
  }
  function xfRender() {
    var body = document.getElementById('xfBody'); if (!body) return;
    nsFadeIfWasLoading(body);
    body.innerHTML = '';
    var u = loadUser();
    if (!u) { body.appendChild(ttEl('p', 'ui-empty', 'Sign in to add friends')); var si = xfBtn('Sign in with Multiflow', true, function() { closeSheets(); openWelcome(); }); body.appendChild(si); return; }
    var p = xpProf();
    var me = ttEl('p', 'sheet-hint'); me.style.marginTop = '0';
    me.textContent = p.okHandle ? 'Your username is @' + p.okHandle + '. Friends add you with it.' : 'Pick a username in your profile so friends can find you.';
    body.appendChild(me);
    if (!p.okHandle) body.appendChild(xfBtn('Edit profile', false, xpOpen));
    var addRow = ttEl('div', 'share-code-row'); addRow.style.margin = '10px 0 4px';
    var inp = document.createElement('input'); inp.className = 'subject-modal-input no-caps'; inp.placeholder = 'Friend’s username'; inp.autocomplete = 'off'; inp.setAttribute('autocorrect', 'off'); inp.autocapitalize = 'none'; inp.spellcheck = false; inp.setAttribute('aria-label', 'Friend’s username');
    var addB = xfIco('userAdd', 'Add', true, function() { var h = inp.value.trim(); if (!h) return inp.focus(); xfRequest({ handle: h }, addB).then(function() { inp.value = ''; }); }, 'Add friend');
    inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addB.click(); } });
    addRow.appendChild(inp); addRow.appendChild(addB); body.appendChild(addRow);
    if (!xfData) { body.appendChild(nsSkel(3, true)); return; }
    /* People | Notebooks: who your friends are, and what each of them can open */
    var tab = 'people'; try { tab = localStorage.getItem('notesino_xf_tab_v1') || 'people'; } catch (e) {}
    var tabs = ttEl('div', 'xf-tabs'); tabs.setAttribute('role', 'tablist');
    [['people', 'friends', 'People', (xfData.friends || []).length], ['notebooks', 'book', 'Notebooks', (window.NotesinoShare ? window.NotesinoShare.own().length : 0)]].forEach(function(t) {
      var b = ttEl('button', 'xf-tab' + (tab === t[0] ? ' on' : '')); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', tab === t[0] ? 'true' : 'false');
      b.innerHTML = nsIco(t[1] === 'friends' ? 'user' : t[1], 18) + '<span>' + t[2] + '</span><em>' + t[3] + '</em>';
      b.addEventListener('click', function() { try { localStorage.setItem('notesino_xf_tab_v1', t[0]); } catch (e) {} xfRender(); });
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    if (tab === 'notebooks') { xfNotebooks(body); return; }
    var list = function(title, items, mk) { if (!items.length) return; if (title) body.appendChild(ttEl('h3', 'sheet-h3', title)); var box = ttEl('div', 'xa-items'); items.forEach(function(x) { box.appendChild(mk(x)); }); body.appendChild(box); };
    if (false) { body.appendChild(ttEl('h3', 'sheet-h3', 'Invitations')); var ja = xfBtn('Join all ' + xfData.invites.length + ' notebooks', true, function(btn) { xfJoinAll(xfData.invites, btn); }); ja.style.width = '100%'; body.appendChild(ja); }
    list('Invitations', [], function(v) { var r = xfRow(v.who, [xfBtn('Join', true, function() { xfJoin(v); }), xfBtn('×', false, function() { xfApi('/friends/invites/dismiss', { room: v.room }).then(xfLoad).then(xfRender); })]); r.querySelector('small').textContent = 'invited you to "' + v.title + '"'; return r; });
    list('Friend requests', xfData.incoming || [], function(x) { return xfRow(x, [xfIco('check', 'Accept', true, function() { xfAct('/friends/accept', x.id, 'You are friends now.'); }), xfIco('close', 'Decline', false, function() { xfAct('/friends/decline', x.id); })]); });
    var L = window.NotesinoLive, b = L && L.board();
    list('Friends', xfData.friends || [], function(x) {
      var S = window.NotesinoShare, btns = [];
      btns.push(xfIco('book', 'Notebooks', true, function() { xqOpen(x.id, x, true); }, 'Notebooks shared with ' + x.name));
      btns.push(xfIco('userMinus', 'Remove', false, function() { if (window.confirm('Remove ' + x.name + ' from your friends? Everything you shared with each other stops being shared.')) xfAct('/friends/remove', x.id); }, 'Remove ' + x.name));
      var r = xfRow(x, btns);
      if (S) { var sm = r.querySelector('small'); if (sm) { var c = S.counts(x.id); sm.textContent = S.on(x.id) ? 'Can edit ' + c.edit + ' · view ' + c.view + (c.off ? ' · ' + c.off + ' hidden' : '') : 'Nothing shared yet'; } }
      return r;
    });
    list('Sent', xfData.outgoing || [], function(x) { return xfRow(x, [xfIco('close', 'Cancel', false, function() { xfAct('/friends/cancel', x.id); }, 'Cancel request')]); });
    if (!(xfData.friends || []).length && !(xfData.incoming || []).length) body.appendChild(ttEl('p', 'ui-empty', 'No friends yet'));
  }
  /* Friends → Notebooks: each of your notebooks, who can open it, and what friends shared with you */
  function xfNotebooks(body) {
    var S = window.NotesinoShare; if (!S) return;
    var fr = (xfData && xfData.friends) || [];
    if (!fr.length) { body.appendChild(ttEl('p', 'ui-empty', 'Add friends first, then choose who can open each notebook.')); return; }
    var openId = ''; try { openId = localStorage.getItem('notesino_xf_nb_open_v1') || ''; } catch (e) {}
    var wrap = ttEl('div', 'ns-secs xf-nbs'); body.appendChild(wrap);
    S.own().forEach(function(b) {
      var d = document.createElement('details'); d.className = 'ns-sec';
      var sm = document.createElement('summary');
      var col = typeof nbColorFor === 'function' ? nbColorFor(b) : 'var(--accent-solid)';
      sm.innerHTML = '<span class="ns-sec-ic soft" style="--c:' + col + '">' + nsIco('book', 19) + '</span><span class="ns-sec-t"><b></b><small></small></span><span class="ns-sec-chev">' + nsIco('chevron', 18) + '</span>';
      sm.querySelector('b').textContent = b.name;
      var small = sm.querySelector('small');
      var sum = function() { var c = S.boardCounts(b, fr); small.textContent = c.edit || c.view ? (c.edit === fr.length ? 'All friends can edit' : c.view === fr.length ? 'All friends can view' : [c.edit ? c.edit + ' can edit' : '', c.view ? c.view + ' can view' : ''].filter(Boolean).join(' · ')) : 'Only you'; d.classList.toggle('xf-shared', !!(c.edit || c.view)); };
      sum();
      d.appendChild(sm);
      var inner = ttEl('div', 'ns-sec-body'); d.appendChild(inner);
      var draw = function() { inner.innerHTML = ''; S.access(inner, b, fr, draw); sum(); };
      d.addEventListener('toggle', function() { if (d.open) { draw(); try { localStorage.setItem('notesino_xf_nb_open_v1', b.id); } catch (e) {} } });
      if (openId === b.id) d.open = true;
      wrap.appendChild(d);
    });
    var mine = (boardsManifest && boardsManifest.boards || []).filter(function(b) { return b.from; });
    if (mine.length) {
      body.appendChild(ttEl('h3', 'sheet-h3', 'Shared with you'));
      var list = ttEl('div', 'xa-items');
      mine.forEach(function(b) {
        var row = ttEl('button', 'xf-in'); row.type = 'button';
        row.innerHTML = '<span class="ns-sec-ic soft" style="--c:' + (typeof nbColorFor === 'function' ? nbColorFor(b) : '#3759df') + '">' + nsIco('book', 17) + '</span><span class="ns-sec-t"><b></b><small></small></span>';
        row.querySelector('b').textContent = b.name; row.querySelector('small').textContent = (b.fromName || 'A friend') + ' · ' + (b.perm === 'view' ? 'you can view' : 'you can edit');
        row.addEventListener('click', function() { closeSheets(); if (typeof switchToBoard === 'function' && b.id !== boardsManifest.activeBoardId) switchToBoard(b.id); var t = document.querySelector('.tab[data-tab="board"]'); if (t) t.click(); });
        list.appendChild(row);
      });
      body.appendChild(list);
    }
  }
  function xfOpen() { xfRender(); openSheet(xfSheet); if (loadUser()) xfLoad().then(xfRender).catch(function(e) { var b = document.getElementById('xfBody'); if (b) b.appendChild(ttEl('p', 'sheet-status error', e.message)); }); }
  function xfPoll() { if (!loadUser() || document.hidden) return; xfLoad().then(function() { if (xfSheet.classList.contains('open')) xfRender(); }).catch(function() {}); }
  setTimeout(xfPoll, 4000); setInterval(xfPoll, 180000);
  document.addEventListener('visibilitychange', function() { if (!document.hidden) xfPoll(); });
  /* the share window lists friends to invite */
  function xfShareList() {
    var box = document.getElementById('shareFriends'); if (!box) return;
    box.innerHTML = '';
    if (!loadUser()) return;
    var render = function() {
      box.innerHTML = '';
      var fr = (xfData && xfData.friends) || [];
      box.appendChild(ttEl('div', 'subject-modal-label', 'Invite friends'));
      if (!fr.length) { var none = ttEl('div', 'share-status'); none.textContent = 'Add friends by their username, then invite them here without any link.'; box.appendChild(none); box.appendChild(xfBtn('Add friends', false, function() { document.getElementById('shareModalOverlay').classList.remove('show'); xfOpen(); })); return; }
      var list = ttEl('div', 'xa-items'); fr.forEach(function(f) { list.appendChild(xfRow(f, [xfBtn('Invite', true, function(btn) { xfInvite(f, btn); })])); }); box.appendChild(list);

      if (window.NotesinoLive && window.NotesinoLive.renderAll) window.NotesinoLive.renderAll();
    };
    render(); xfLoad().then(render).catch(function() {});
  }

