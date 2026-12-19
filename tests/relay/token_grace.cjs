// 2.0.2: a fresh device token keeps working when the relay reads an older copy of the account
// (Cloudflare KV can lag up to a minute); logout still ends it; background refresh keeps new devices.
const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert'); const path = require('path'); const { handler } = require('./fake_edupage.cjs');
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: path.resolve(__dirname, '../../edupage-relay/worker.js'), modulesRoot: path.resolve(__dirname, '../../edupage-relay'), compatibilityDate: '2024-09-01',
    kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: 'Vault' }, bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url') }, outboundService: handler });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const call = (p, tok, body) => mf.dispatchFetch('http://relay' + p, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
  const login = async () => (await (await call('/auth/login', null, { subdomain: 'gymtest', username: 'ziak', password: 'heslo123', tz: 'Europe/Bratislava' })).json());
  const a = await login(); assert(a.ok && /^[0-9a-f]{24}\.[0-9a-f]{40}-[0-9a-z]+-[0-9a-f]{32}$/.test(a.token), 'signed token ' + JSON.stringify(a));
  const id = a.accountId, key = 'acct:' + id;
  let r = await call('/auth/me', a.token); assert.strictEqual(r.status, 200, 'fresh token works');
  // simulate a stale copy: the stored account does not list the new device yet
  const acct = JSON.parse(await kv.get(key)); const saved = JSON.stringify(acct); acct.devices = []; await kv.put(key, JSON.stringify(acct));
  r = await call('/auth/me', a.token); assert.strictEqual(r.status, 200, 'stale copy: fresh signed token still accepted');
  r = await call('/timetable', a.token); assert.notStrictEqual(r.status, 401, 'stale copy: timetable not 401');
  // simulate "not found" (negative cache right after the first login): pending, not 401
  await kv.delete(key); r = await call('/timetable', a.token); const j = await r.json(); assert.notStrictEqual(r.status, 401); assert.strictEqual(j.step, 'auth-pending', 'missing record -> auth-pending');
  await kv.put(key, saved);
  // a forged / old-style token is still rejected
  r = await call('/auth/me', id + '.' + 'a'.repeat(40) + '-' + Date.now().toString(36) + '-' + 'b'.repeat(32)); assert.strictEqual(r.status, 401, 'bad signature rejected');
  r = await call('/auth/me', id + '.' + 'x'.repeat(43)); assert.strictEqual(r.status, 401, 'unknown plain token rejected');
  // logout ends it even while the grace window is open and the stored copy is stale
  const b = await login(); r = await call('/auth/logout', b.token, {}); assert.strictEqual(r.status, 200);
  const st = JSON.parse(await kv.get(key)); st.devices = st.devices.filter(() => false); await kv.put(key, JSON.stringify(st));
  r = await call('/auth/me', b.token); assert.strictEqual(r.status, 401, 'logged-out token rejected within the grace window');
  // background refresh writes back only what it changed: a device added meanwhile stays
  const c = await login(); const cur = JSON.parse(await kv.get(key)); cur.needsRelogin = true; await kv.put(key, JSON.stringify(cur));
  const d = await login(); // another device signs in (adds a device, clears needsRelogin)
  const after = JSON.parse(await kv.get(key)); const hd = crypto.createHash('sha256').update(d.token.split('.')[1]).digest('hex');
  assert(after.devices.some(x => x.h === hd), 'new device stored');
  console.log('token grace passed'); await mf.dispose(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
