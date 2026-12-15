// 1.99/2.0.2: encrypted e-mails, consent (no age question since 2.0.2; accounts left waiting for a parent work again),
// owner console, audit log, health check, and no password anywhere
const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert');
const G = { users: { 'ATOK-ANNA-aaaaaaaaaaaaaaaaaaaa': { sub: 'g-1', name: 'Anna Nová', email: 'anna@example.com' }, 'ATOK-OWNER-aaaaaaaaaaaaaaaaaaa': { sub: 'g-owner', name: 'Owner', email: 'owner@example.com' }, 'ATOK-EVIL-aaaaaaaaaaaaaaaaaaaa': { sub: 'g-evil', name: 'Evil', email: 'evil@example.com' }, 'ATOK-KID-aaaaaaaaaaaaaaaaaaaaa': { sub: 'g-kid', name: 'Kid', email: 'kid@example.com' } } };
async function google(req) { const u = new URL(req.url), J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname === '/tokeninfo') return J({ aud: 'cid', azp: 'cid' });
  if (u.host === 'openidconnect.googleapis.com') { const t = (req.headers.get('authorization') || '').replace('Bearer ', ''), p = G.users[t]; return p ? J(Object.assign({ email_verified: true }, p)) : J({}, 401); }
  return new Response('?', { status: 404 }); }
const call = (mf, path, tok, body, method) => mf.dispatchFetch('http://relay' + path, { method: method || (body ? 'POST' : 'GET'), headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
const AGE = /ageBand|parentOk|parentToken|parentEmail|birthYear/;
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: require('path').resolve(__dirname,'../../edupage-relay/worker.js'), modulesRoot: require('path').resolve(__dirname,'../../edupage-relay'), compatibilityDate: '2024-09-01', kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: { className: 'Vault', useSQLite: true } },
    bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url'), GOOGLE_CLIENT_ID: 'cid', ADMIN_EMAIL: 'owner@example.com' }, outboundService: google });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const login = async (at) => (await (await call(mf, '/profile/google', null, { accessToken: at })).json());
  const anna = await login('ATOK-ANNA-aaaaaaaaaaaaaaaaaaaa'); if (!anna.ok) console.log(JSON.stringify(anna)); assert(anna.ok && anna.profile.email === 'anna@example.com', 'sign-in works and the person still sees their e-mail');
  // 1 e-mail is encrypted at rest
  const raw = await kv.get('user:' + anna.profile.id); assert(!raw.includes('anna@example.com'), 'e-mail not in storage in the clear'); assert(raw.includes('emailEnc'), 'encrypted e-mail present');
  // 2 consent: only the privacy policy tick is needed, no age question
  let r = await (await call(mf, '/me/consent', anna.token, { items: { terms: false } })).json(); assert(!r.ok && r.step === 'consent-terms', 'terms are required');
  r = await (await call(mf, '/me/consent', anna.token, { items: { terms: true, sharing: true, sync: true } })).json();
  assert(r.ok && r.consent.status === 'active' && r.consent.items.terms && r.consent.items.sharing && r.consent.current, 'consent active without a birth year: ' + JSON.stringify(r));
  assert(!AGE.test(JSON.stringify(r)), 'no age or parent fields in the answer: ' + JSON.stringify(r));
  // an old app that still sends a birth year and parent e-mail gets an active consent too, and nothing of it is stored
  const kid = await login('ATOK-KID-aaaaaaaaaaaaaaaaaaaaa'); const yr = new Date().getUTCFullYear();
  r = await (await call(mf, '/me/consent', kid.token, { items: { terms: true, sharing: false, sync: true }, birthYear: yr - 13, parentEmail: 'mum@example.com' })).json();
  assert(r.ok && r.consent.status === 'active' && !AGE.test(JSON.stringify(r)), 'under-16 birth year ignored: ' + JSON.stringify(r));
  let kvc = await kv.get('consent:' + kid.profile.id); assert(!/mum@example\.com|under16|parentEmailEnc|ageBand/.test(kvc), 'no age data stored: ' + kvc);
  assert.notStrictEqual((await call(mf, '/me/sync', kid.token)).status, 403, 'sync works right away');
  // the parent link endpoint is gone (unknown paths fall through to the old timetable POST handler, so not a 404)
  for (const res of [await call(mf, '/consent/parent', null, { token: 'a'.repeat(40) }), await call(mf, '/consent/parent?t=' + 'a'.repeat(40))]) {
    const d = await res.json().catch(() => ({})); assert(res.status >= 400 && !d.ok && !d.confirmed && !d.pending && d.step !== 'parent-token', '/consent/parent removed: ' + res.status + ' ' + JSON.stringify(d));
  }
  // 3 an account stuck waiting for a parent (stored before 2.0.2) works again
  await kv.put('consent:' + kid.profile.id, JSON.stringify({ v: 1, status: 'pending-parent', ageBand: 'under16', parentOk: false }));
  const notGated = async (path, body, what) => { const res = await call(mf, path, kid.token, body); const d = await res.json().catch(() => ({}));
    assert(!(res.status === 403 || d.step === 'consent-required'), what + ' is not gated: ' + res.status + ' ' + JSON.stringify(d)); return d; };
  let d = await notGated('/me/sync', null, 'GET /me/sync'); assert(d.ok, 'sync index answers: ' + JSON.stringify(d));
  d = await notGated('/me/edupage', null, 'GET /me/edupage'); assert(d.ok && d.linked === false, 'edupage status answers: ' + JSON.stringify(d));
  d = await notGated('/me/edupage/link', { eduToken: 'nope' }, 'POST /me/edupage/link'); assert.strictEqual(d.step, 'edu-token', 'link reaches the handler: ' + JSON.stringify(d));
  r = await (await call(mf, '/me/consent', kid.token)).json();
  assert(r.ok && r.consent && r.consent.status === 'active' && !('ageBand' in r.consent) && !AGE.test(JSON.stringify(r)), 'GET consent: active, no age data: ' + JSON.stringify(r));
  kvc = JSON.parse(await kv.get('consent:' + kid.profile.id)); assert(kvc.status === 'active' && !('ageBand' in kvc) && !('parentOk' in kvc) && !('parentEmailEnc' in kvc), 'stored record migrated: ' + JSON.stringify(kvc));
  // also when the first thing it does is read its consent, and a stored parent e-mail is dropped
  await kv.put('consent:' + kid.profile.id, JSON.stringify({ v: 1, at: 1, items: { terms: true, sync: true }, status: 'pending-parent', ageBand: 'under16', parentOk: false, parentEmailEnc: 'x.y' }));
  r = await (await call(mf, '/me/consent', kid.token)).json(); assert(r.consent.status === 'active' && r.consent.items.terms && !AGE.test(JSON.stringify(r)), 'GET first: ' + JSON.stringify(r));
  kvc = await kv.get('consent:' + kid.profile.id); assert(!/parentEmailEnc|ageBand|parentOk|pending-parent/.test(kvc), 'parent e-mail dropped: ' + kvc);
  // an adult record from 1.99 (16plus, parentOk true) stays active and loses the age data
  await kv.put('consent:' + anna.profile.id, JSON.stringify({ v: 1, at: 1, items: { terms: true, sharing: true, sync: true }, status: 'active', ageBand: '16plus', parentOk: true }));
  r = await (await call(mf, '/me/consent', anna.token)).json(); assert(r.consent.status === 'active' && r.consent.items.sharing && !AGE.test(JSON.stringify(r)), 'adult 1.99 record: ' + JSON.stringify(r));
  // withdrawing still blocks sync, EduPage and linking
  const w = await (await call(mf, '/me/consent/withdraw', kid.token, {})).json(); assert(w.ok && w.consent.status === 'withdrawn');
  for (const [path, body] of [['/me/sync'], ['/me/edupage'], ['/me/edupage/link', { eduToken: 'nope' }]]) {
    const res = await call(mf, path, kid.token, body); assert.strictEqual(res.status, 403, 'blocked after withdrawing: ' + path); assert.strictEqual((await res.json()).step, 'consent-required', path);
  }
  // agreeing again lifts it
  r = await (await call(mf, '/me/consent', kid.token, { items: { terms: true, sync: true } })).json(); assert(r.ok && r.consent.status === 'active');
  assert.notStrictEqual((await call(mf, '/me/sync', kid.token)).status, 403, 'sync allowed after agreeing again');
  // 4 owner console: only the allowed Google account
  assert.strictEqual((await call(mf, '/admin/stats')).status, 401, 'no token, no console');
  let a = await call(mf, '/admin/login', null, { accessToken: 'ATOK-EVIL-aaaaaaaaaaaaaaaaaaaa' }); assert.strictEqual(a.status, 403, 'a stranger is refused');
  a = await (await call(mf, '/admin/login', null, { accessToken: 'ATOK-OWNER-aaaaaaaaaaaaaaaaaaa' })).json(); assert(a.ok && /^adm\./.test(a.token), 'owner gets a token'); const T = a.token;
  assert.strictEqual((await call(mf, '/admin/stats', anna.token)).status, 401, 'a normal user token is not an admin token');
  const st = await (await call(mf, '/admin/stats', T)).json(); assert(st.ok && st.stats.users >= 2 && st.stats.consent.active >= 2 && !st.stats.consent['pending-parent'] && !('under16' in st.stats), 'stats ' + JSON.stringify(st.stats));
  let us = await (await call(mf, '/admin/users', T)).json(); const ua = us.users.find(u => u.id === anna.profile.id); assert(ua.email === 'a***@example.com', 'masked by default: ' + ua.email);
  assert(!AGE.test(JSON.stringify(us)), 'no age data in the console list');
  us = await (await call(mf, '/admin/users?reveal=1', T)).json(); assert(us.users.find(u => u.id === anna.profile.id).email === 'anna@example.com', 'reveal shows the decrypted e-mail');
  // 5 nothing returns a password, key or token hash
  const dump = JSON.stringify([us, await (await call(mf, '/admin/export?id=' + anna.profile.id, T)).json(), st, await (await call(mf, '/me/export', anna.token)).json()]);
  assert(!/password|"h":|gRefresh|emailEnc|secret/i.test(dump), 'no secrets or password fields in any response');
  assert(!AGE.test(dump), 'no age or parent fields in any response');
  // 6 export, reset, delete
  const ex = await (await call(mf, '/admin/export?id=' + anna.profile.id, T)).json(); assert(ex.ok && ex.data.email === 'anna@example.com' && ex.data.consent.status === 'active');
  assert((await (await call(mf, '/admin/reset-connection?id=' + anna.profile.id, T, {})).json()).ok);
  assert((await (await call(mf, '/admin/delete?id=' + kid.profile.id, T, {})).json()).ok); assert(!(await kv.get('user:' + kid.profile.id)) && !(await kv.get('consent:' + kid.profile.id)), 'person and consent deleted');
  // 7 audit log shows who looked at what
  const au = await (await call(mf, '/admin/audit', T)).json(); const acts = au.entries.map(e => e.action); ['admin-login', 'admin-login-failed', 'users-list', 'users-list-with-email', 'export', 'reset-connection', 'delete'].forEach(x => assert(acts.includes(x), 'audit has ' + x + ' in ' + acts));
  assert(au.entries[0].at >= au.entries[au.entries.length - 1].at, 'newest first');
  // 8 five wrong tries lock the console for that address
  for (let i = 0; i < 6; i++) await call(mf, '/admin/login', null, { accessToken: 'ATOK-EVIL-aaaaaaaaaaaaaaaaaaaa' });
  assert.strictEqual((await call(mf, '/admin/login', null, { accessToken: 'ATOK-OWNER-aaaaaaaaaaaaaaaaaaa' })).status, 429, 'locked after repeated failures');
  // 9 health check without a test account says so
  const hh = await (await call(mf, '/admin/health', T)).json(); assert(hh.ok && hh.configured === false);
  // 10 export of my own data
  const mine = await (await call(mf, '/me/export', anna.token)).json(); assert(mine.ok && mine.data.email === 'anna@example.com' && mine.data.consent.status === 'active');
  // 11 delete my account removes consent too
  assert((await (await call(mf, '/me/delete', anna.token, { confirm: 'DELETE' })).json()).ok); assert(!(await kv.get('consent:' + anna.profile.id)), 'consent removed with the account');
  console.log('privacy e2e passed'); await mf.dispose(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
