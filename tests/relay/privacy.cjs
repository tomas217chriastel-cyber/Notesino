// 1.99: encrypted e-mails, consent (incl. under 16 + parent), owner console, audit log, health check, and no password anywhere
const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert');
const G = { users: { 'ATOK-ANNA-aaaaaaaaaaaaaaaaaaaa': { sub: 'g-1', name: 'Anna Nová', email: 'anna@example.com' }, 'ATOK-OWNER-aaaaaaaaaaaaaaaaaaa': { sub: 'g-owner', name: 'Owner', email: 'owner@example.com' }, 'ATOK-EVIL-aaaaaaaaaaaaaaaaaaaa': { sub: 'g-evil', name: 'Evil', email: 'evil@example.com' }, 'ATOK-KID-aaaaaaaaaaaaaaaaaaaaa': { sub: 'g-kid', name: 'Kid', email: 'kid@example.com' } } };
async function google(req) { const u = new URL(req.url), J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json' } });
  if (u.pathname === '/tokeninfo') return J({ aud: 'cid', azp: 'cid' });
  if (u.host === 'openidconnect.googleapis.com') { const t = (req.headers.get('authorization') || '').replace('Bearer ', ''), p = G.users[t]; return p ? J(Object.assign({ email_verified: true }, p)) : J({}, 401); }
  return new Response('?', { status: 404 }); }
const call = (mf, path, tok, body, method) => mf.dispatchFetch('http://relay' + path, { method: method || (body ? 'POST' : 'GET'), headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: require('path').resolve(__dirname,'../../edupage-relay/worker.js'), modulesRoot: require('path').resolve(__dirname,'../../edupage-relay'), compatibilityDate: '2024-09-01', kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: { className: 'Vault', useSQLite: true } },
    bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url'), GOOGLE_CLIENT_ID: 'cid', ADMIN_EMAIL: 'owner@example.com' }, outboundService: google });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const login = async (at) => (await (await call(mf, '/profile/google', null, { accessToken: at })).json());
  const anna = await login('ATOK-ANNA-aaaaaaaaaaaaaaaaaaaa'); if (!anna.ok) console.log(JSON.stringify(anna)); assert(anna.ok && anna.profile.email === 'anna@example.com', 'sign-in works and the person still sees their e-mail');
  // 1 e-mail is encrypted at rest
  const raw = await kv.get('user:' + anna.profile.id); assert(!raw.includes('anna@example.com'), 'e-mail not in storage in the clear'); assert(raw.includes('emailEnc'), 'encrypted e-mail present');
  const me = await (await call(mf, '/me/profile', anna.token)).json().catch(() => ({})); 
  // 2 consent: adult
  let r = await (await call(mf, '/me/consent', anna.token, { items: { terms: false }, birthYear: 2000 })).json(); assert(!r.ok && r.step === 'consent-terms', 'terms are required');
  r = await (await call(mf, '/me/consent', anna.token, { items: { terms: true, sharing: true, sync: true }, birthYear: 2000 })).json(); assert(r.ok && r.consent.status === 'active' && r.consent.ageBand === '16plus' && !r.parentToken, 'adult consent active');
  // 3 consent: under 16 needs a parent, sync is blocked until they confirm
  const kid = await login('ATOK-KID-aaaaaaaaaaaaaaaaaaaaa'); const yr = new Date().getUTCFullYear();
  r = await (await call(mf, '/me/consent', kid.token, { items: { terms: true, sharing: false, sync: true }, birthYear: yr - 13 })).json(); assert(!r.ok && r.step === 'consent-parent', 'parent e-mail required under 16');
  r = await (await call(mf, '/me/consent', kid.token, { items: { terms: true, sharing: false, sync: true }, birthYear: yr - 13, parentEmail: 'mum@example.com' })).json(); assert(r.ok && r.consent.status === 'pending-parent' && r.parentToken.length > 30, 'pending parent');
  const kv2 = await kv.get('consent:' + kid.profile.id); assert(!kv2.includes('mum@example.com'), 'parent e-mail encrypted');
  let blocked = await call(mf, '/me/sync', kid.token); assert.strictEqual(blocked.status, 403, 'sync blocked before parent confirms'); assert((await blocked.json()).step === 'consent-required');
  r = await (await call(mf, '/consent/parent', null, { token: r.parentToken })).json(); assert(r.ok && r.confirmed, 'parent confirmed');
  blocked = await call(mf, '/me/sync', kid.token); assert.notStrictEqual(blocked.status, 403, 'sync allowed after confirmation');
  r = await (await call(mf, '/consent/parent', null, { token: 'x'.repeat(40) })).json(); assert(!r.ok, 'bad parent token refused');
  // withdraw
  const w = await (await call(mf, '/me/consent/withdraw', kid.token, {})).json(); assert(w.ok && w.consent.status === 'withdrawn'); assert.strictEqual((await call(mf, '/me/sync', kid.token)).status, 403, 'blocked after withdrawing');
  // 4 owner console: only the allowed Google account
  assert.strictEqual((await call(mf, '/admin/stats')).status, 401, 'no token, no console');
  let a = await call(mf, '/admin/login', null, { accessToken: 'ATOK-EVIL-aaaaaaaaaaaaaaaaaaaa' }); assert.strictEqual(a.status, 403, 'a stranger is refused');
  a = await (await call(mf, '/admin/login', null, { accessToken: 'ATOK-OWNER-aaaaaaaaaaaaaaaaaaa' })).json(); assert(a.ok && /^adm\./.test(a.token), 'owner gets a token'); const T = a.token;
  assert.strictEqual((await call(mf, '/admin/stats', anna.token)).status, 401, 'a normal user token is not an admin token');
  const st = await (await call(mf, '/admin/stats', T)).json(); assert(st.ok && st.stats.users >= 2 && st.stats.consent.active >= 1, 'stats ' + JSON.stringify(st.stats));
  let us = await (await call(mf, '/admin/users', T)).json(); const ua = us.users.find(u => u.id === anna.profile.id); assert(ua.email === 'a***@example.com', 'masked by default: ' + ua.email);
  us = await (await call(mf, '/admin/users?reveal=1', T)).json(); assert(us.users.find(u => u.id === anna.profile.id).email === 'anna@example.com', 'reveal shows the decrypted e-mail');
  // 5 nothing returns a password, key or token hash
  const dump = JSON.stringify([us, await (await call(mf, '/admin/export?id=' + anna.profile.id, T)).json(), st, await (await call(mf, '/me/export', anna.token)).json()]);
  assert(!/password|"h":|gRefresh|emailEnc|secret/i.test(dump), 'no secrets or password fields in any response'); 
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
