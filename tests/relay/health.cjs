const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert'); const { S, handler } = require('./fake_edupage.cjs');
const mk = (pass) => new Miniflare({ modules: true, scriptPath: require('path').resolve(__dirname,'../../edupage-relay/worker.js'), modulesRoot: require('path').resolve(__dirname,'../../edupage-relay'), compatibilityDate: '2024-09-01', kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: { className: 'Vault', useSQLite: true } },
  bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url'), GOOGLE_CLIENT_ID: 'cid', ADMIN_EMAIL: 'o@example.com', HEALTH_EDU_SUBDOMAIN: 'gymtest', HEALTH_EDU_USER: 'ziak', HEALTH_EDU_PASS: pass }, outboundService: async (req) => { if (new URL(req.url).pathname === '/znamky/') return new Response('<script>$j("#x").znamkyStudentViewer({"data":{"vsetkyZnamky":[],"predmety":{}},"dbi":{}});</script>', { headers: { 'Content-Type': 'text/html' } }); return handler(req); } });
(async () => {
  for (const [pass, expect] of [['heslo123', false], ['wrong-pass', false]]) {
    const mf = mk(pass); await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV'); const tok = 'T'.repeat(43); const h = crypto.createHash('sha256').update(tok).digest('hex');
    await kv.put('admin:' + h, JSON.stringify({ email: 'o***@example.com', at: Date.now() }));
    const r = await (await mf.dispatchFetch('http://relay/admin/health/run', { method: 'POST', headers: { Authorization: 'Bearer adm.' + tok, 'Content-Type': 'application/json' }, body: '{}' })).json();
    console.log(pass, JSON.stringify(r.result.steps.map(s => s.name + ':' + (s.ok ? 'ok' : 'FAIL ' + s.error))));
    assert.strictEqual(r.result.ok, expect, 'health ok=' + expect);
    if (pass === 'heslo123') { assert(['login', 'grades', 'messages', 'lunch'].every(n => r.result.steps.some(s => s.name === n && s.ok)), 'login, grades, messages and lunch pass'); const tt = r.result.steps.find(s => s.name === 'timetable'); assert(tt && !tt.ok && /gpid/.test(tt.error), 'the fake EduPage has no timetable security token, and that is reported as a timetable failure (not a crash)'); assert.deepStrictEqual((await (await mf.dispatchFetch('http://relay/admin/health', { headers: { Authorization: 'Bearer adm.' + tok } })).json()).history[0].failed, ['timetable']); }
    else assert(r.result.steps[0].name === 'login' && !r.result.steps[0].ok, 'login failure is reported');
    const hh = await (await mf.dispatchFetch('http://relay/admin/health', { headers: { Authorization: 'Bearer adm.' + tok } })).json(); assert(hh.configured && hh.history.length === 1 && hh.history[0].ok === expect);
    assert(!JSON.stringify(hh).includes(pass) , 'the test password is never returned');
    await mf.dispose();
  }
  console.log('health e2e passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
