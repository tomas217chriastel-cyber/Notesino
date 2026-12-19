// 2.0.2: the relay must not get EduPage accounts locked: a signed-in session is reused, a refused
// saved password is never tried again, and sign-ins from the app are limited to 2 refusals per 30 min (2.0.3).
const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert'); const path = require('path'); const { S, handler } = require('./fake_edupage.cjs');
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: path.resolve(__dirname, '../../edupage-relay/worker.js'), modulesRoot: path.resolve(__dirname, '../../edupage-relay'), compatibilityDate: '2024-09-01',
    kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: 'Vault' }, bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url') }, outboundService: handler });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const call = (p, tok, body) => mf.dispatchFetch('http://relay' + p, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
  const logins = () => S.hits.filter(h => /akcia=login|edubarLogin/.test(h)).length;
  const signIn = (pw) => call('/auth/login', null, { subdomain: 'gymtest', username: 'ziak', password: pw, tz: 'Europe/Bratislava' });
  const a = await (await signIn('heslo123')).json(); assert(a.ok, JSON.stringify(a));
  // the session from the sign-in is reused: lunch views do not log in again
  let n0 = logins();
  for (let i = 0; i < 3; i++) { const r = await (await call('/lunch?fresh=1', a.token)).json(); assert(r.ok, 'lunch ok ' + JSON.stringify(r)); }
  assert.strictEqual(logins(), n0, 'lunch reuses the EduPage session (no new logins)');
  // the person changes the password on EduPage; the saved session ends
  S.pass = 'nove-heslo'; await kv.delete('edusess:' + a.accountId);
  n0 = logins();
  let r = await (await call('/lunch?fresh=1', a.token)).json(); assert(!r.ok && r.step === 'bad-credentials', 'refused ' + JSON.stringify(r));
  const one = logins() - n0; assert(one >= 1 && one <= 1, 'exactly one attempt with the old password, got ' + one);
  for (let i = 0; i < 4; i++) { r = await (await call('/lunch?fresh=1', a.token)).json(); assert(!r.ok); }
  r = await (await call('/timetable/refresh', a.token, {})).json(); assert(!r.ok);
  assert.strictEqual(logins() - n0, 1, 'the refused password is never tried again');
  // sign-ins from the app: two refusals, then Orbit stops before EduPage locks the account
  n0 = logins();
  for (let i = 0; i < 2; i++) { r = await (await signIn('zle-heslo')).json(); assert.strictEqual(r.step, 'bad-credentials'); }
  const w = await signIn('nove-heslo'); r = await w.json(); assert.strictEqual(r.step, 'login-wait', 'third try waits'); assert.strictEqual(w.status, 429);
  assert.strictEqual(logins() - n0, 2, 'the waiting try never reached EduPage');
  // after the wait the right password works and clears the pause
  await kv.delete('logintry:' + a.accountId);
  const b = await (await signIn('nove-heslo')).json(); assert(b.ok, 'new password signs in');
  n0 = logins(); r = await (await call('/lunch?fresh=1', b.token)).json(); assert(r.ok, 'lunch works again ' + JSON.stringify(r)); assert.strictEqual(logins(), n0, 'and reuses the new session');
  // hard limits: one automatic login per 15 minutes per account; meanwhile lunch shows the saved copy
  await kv.delete('edusess:' + b.accountId); await kv.delete('edulast:' + b.accountId); n0 = logins();
  r = await (await call('/lunch?fresh=1', b.token)).json(); assert(r.ok && !r.stale, 'first automatic login allowed ' + JSON.stringify(r));
  assert.strictEqual(logins() - n0, 1);
  await kv.delete('edusess:' + b.accountId);
  for (let i = 0; i < 5; i++) { r = await (await call('/lunch?fresh=1', b.token)).json(); assert(r.ok && r.stale, 'saved lunch while waiting ' + JSON.stringify(r)); }
  r = await (await call('/timetable/refresh', b.token, {})).json(); assert(!r.ok && r.step === 'login-budget', 'refresh waits ' + JSON.stringify(r));
  assert.strictEqual(logins() - n0, 1, 'no second login within 15 minutes');
  // the daily cap
  const day = 'edulog:' + b.accountId + ':' + new Date().toISOString().slice(0, 10);
  await kv.delete('edulast:' + b.accountId); await kv.put(day, '6'); n0 = logins();
  r = await (await call('/lunch?fresh=1', b.token)).json(); assert(r.ok && r.stale, 'daily cap uses saved data');
  assert.strictEqual(logins(), n0, 'no login past the daily cap');
  S.pass = 'heslo123';
  console.log('login guard passed'); await mf.dispose(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
