import assert from 'node:assert/strict';
import worker from '../worker.js';

const BASE = 'https://testschool.edupage.org';
const dbi = {
  subjects: { s1: { name: 'Matematika', short: 'MAT' }, s2: { name: 'Odborný výcvik', short: 'OVY' } },
  classrooms: { c1: { short: 'D1 204' } },
  teachers: { t1: { firstname: 'Miroslav', lastname: 'Slotta' } },
  periods: {
    '1': { id: '1', short: '1', starttime: '08:00', endtime: '08:45' },
    '2': { id: '2', short: '2', starttime: '08:55', endtime: '09:40' },
    '3': { id: '3', short: '3', starttime: '09:45', endtime: '10:30' }
  }
};
const lessonFor = date => {
  const dow = new Date(date + 'T00:00:00Z').getUTCDay();
  if (dow === 2) return []; // a free Tuesday
  return [
    { subjectid: 's1', classroomids: ['c1'], teacherids: ['t1'], starttime: '08:00', endtime: '08:45', uniperiod: '1', durationperiods: 1, groupnames: ['1. Sk'] },
    { subjectid: 's2', classroomids: [], teacherids: [], starttime: '08:55', endtime: '10:30', uniperiod: '2', durationperiods: 2 },
    { type: '', starttime: '10:45', endtime: '11:30' } // blank filler -> dropped
  ];
};

let loginCalls = 0, gcalls = 0, failLogin = false;
globalThis.fetch = async (url, opts = {}) => {
  url = String(url);
  const text = (t, status = 200) => new Response(t, { status });
  if (url.endsWith('/login/?cmd=MainLogin')) return text('');
  if (url.includes('akcia=getToken')) return text('eqz:' + btoa(JSON.stringify({ token: 'tok' })));
  if (url.includes('akcia=login')) {
    loginCalls++;
    if (failLogin) return text('eqz:' + btoa(JSON.stringify({ err: { error_id: 'bad' } })));
    return text('eqz:' + btoa(JSON.stringify({ redirectUrl: '/user/' })));
  }
  if (url === BASE + '/user/') return text('userhome(' + JSON.stringify({ userid: 'Student1', dbi, userProps: { '14': { doneMaxCas: '2026-12-03 10:00:00' } } }) + ');\nx);\ny');
  if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
    return url.includes('good-token-aaaaaaaaaaaaaaaa') ? text(JSON.stringify({ aud: 'client-123', sub: '999', scope: 'x' })) : text('{}', 400);
  }
  if (url.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
    return text(JSON.stringify({ sub: '999', name: 'Jana Nováková', email: 'jana@example.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/x' }));
  }
  if (url.includes('/timeline/') && url.includes('akcia=getData')) {
    return text(JSON.stringify({ timelineItems: [
      { timelineid: '11', typ: 'sprava', cas_pridania: '2026-12-01 10:00:00', vlastnik_meno: 'Mgr. Test', data: JSON.stringify({ messageContent: '<p>Exkurzia bude <b>15. 12.</b> na 3. hodine.</p>' }), text: 'x' },
      { timelineid: '12', typ: 'homework', text: 'Cvičenia 4 a 5 na strane 32', cas_udalosti: '2026-12-10 00:00:00', cas_pridania: '2026-12-02 12:00:00', data: JSON.stringify({ predmetid: 's1', popis: '<p>Prosím aj <b>zošit</b>.</p>' }) },
      { timelineid: '14', typ: 'homework', text: 'Hotová úloha', cas_udalosti: '2026-12-09 00:00:00' },
      { timelineid: '21', typ: 'bexam', text: 'Písomka z derivácií', cas_udalosti: '2026-12-11 00:00:00', data: JSON.stringify({ predmetid: 's1' }) },
      { timelineid: '13', typ: 'sprava', removed: '1', text: 'gone' }
    ] }));
  }
  if (url.endsWith('/znamky/')) {
    return text('<script>$j(function(){ $j("#x").znamkyStudentViewer(' + JSON.stringify({
      vsetkyZnamky: [{ udalostid: '501', data: '1 (pekne)', datum: '2026-11-20 10:00:00' }, { udalostid: '502', data: '18', datum: '2026-11-25 10:00:00' }, { udalostid: '503', data: '3', datum: '2026-11-26 10:00:00' }],
      vsetkyUdalosti: { edupage: { '501': { p_meno: 'Písomka', PredmetID: 's1', p_typ_udalosti: '1', p_vaha: '20', priemer: '2.1' }, '502': { p_meno: 'Projekt', PredmetID: 's1', p_typ_udalosti: '2', p_vaha: '20' }, '503': { p_meno: 'Ústne', PredmetID: 'vsetky', p_typ_udalosti: '1' } } }
    }) + ');\r\n\t\t});\r\n\t\t</script>');
  }
  if (url.includes('/dashboard/eb.php')) return text('x?gpid=5&z gsh=abc" end');
  if (url.endsWith('/gcall')) {
    gcalls++;
    const body = new URLSearchParams(opts.body);
    const date = body.get('date');
    return text('junk Student1",' + JSON.stringify({ dates: { [date]: { plan: lessonFor(date) } } }));
  }
  throw new Error('unexpected fetch ' + url);
};

const kv = new Map();
const env = {
  CRED_KEY_V2: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
  PUSH_KV: {
    get: async k => kv.has(k) ? kv.get(k) : null,
    put: async (k, v) => { kv.set(k, v); },
    delete: async k => { kv.delete(k); },
    list: async ({ prefix }) => ({ keys: [...kv.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true })
  }
};
const pending = [];
const ctx = { waitUntil: p => pending.push(p) };
const call = async (path, { method = 'GET', body, token } = {}) => {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await worker.fetch(new Request('https://relay.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, ctx);
  return { status: res.status, data: await res.json() };
};

// unauthenticated
assert.equal((await call('/timetable')).status, 401);

// bad credentials are rejected without creating an account
failLogin = true;
let r = await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'kid', password: 'x' } });
assert.equal(r.data.ok, false);
assert.equal([...kv.keys()].filter(k => k.startsWith('acct:')).length, 0);

// 2.0.3: at most 2 refused sign-ins per account in 30 minutes, on every route, so EduPage never locks the account
const lc0 = loginCalls;
for (let i = 0; i < 2; i++) assert.equal((await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'other', password: 'wrong' } })).data.ok, false);
r = await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'other', password: 'wrong' } });
assert.equal(r.status, 429); assert.equal(r.data.step, 'login-wait');
r = await call('/', { method: 'POST', body: { subdomain: 'testschool', username: 'Other', password: 'guess', dateFrom: '2026-11-23', dateTo: '2026-11-23' } });
assert.equal(r.status, 429, 'the old route shares the limit');
assert.equal(loginCalls, lc0 + 2, 'EduPage was asked only twice');
failLogin = false;

// login once -> token; initial sync runs in the background
r = await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'kid', password: 'secret-pw', tz: 'Europe/Bratislava' } });
assert.equal(r.data.ok, true);
const token = r.data.token;
await Promise.all(pending);
const stored = [...kv.entries()].find(([k]) => k.startsWith('acct:'))[1];
assert.ok(!stored.includes('secret-pw'), 'password must not be stored in clear');
assert.ok(!stored.includes(token.split('.')[1]), 'device secret must not be stored in clear');

r = await call('/timetable', { token });
assert.equal(r.data.ok, true);
assert.equal(r.data.pending, undefined);
assert.equal(r.data.periods.length, 3);
assert.equal(r.data.diag.periodSource, 'edupage');
const w1 = r.data.weeks.w1;
const monday = r.data.days[w1];
assert.equal(monday.length, 2, 'blank filler dropped');
assert.equal(monday[0].short, 'MAT');
assert.equal(monday[0].group, '1. Sk');
assert.equal(monday[1].span, 2);
const tuesday = new Date(Date.parse(w1 + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
assert.deepEqual(r.data.days[tuesday], [], 'free Tuesday is a synced empty day');
assert.equal(Object.keys(r.data.days).length, 10, 'two weeks of weekdays');
assert.equal(r.data.snapshot, undefined);

// messages: shaped, html stripped, only real message types, auth required
assert.equal((await call('/messages')).status, 401);
r = await call('/messages', { token });
assert.equal(r.data.messages.length, 1);
assert.equal(r.data.messages[0].text, 'Exkurzia bude 15. 12. na 3. hodine.');
assert.equal(r.data.messages[0].from, 'Mgr. Test');
assert.equal(r.data.homework.length, 2);
assert.equal(r.data.tests.length, 1); assert.equal(r.data.tests[0].subject, 'Matematika'); assert.equal(r.data.tests[0].kind, 'Test'); assert.equal(r.data.tests[0].date, '2026-12-11 00:00:00');
const gr = (await call('/grades', { token })).data.grades;
assert.equal(gr.length, 2, 'whole-school "vsetky" event skipped');
const g1 = gr.find(g => g.title === 'Písomka'); assert.equal(g1.value, '1'); assert.equal(g1.num, 1); assert.equal(g1.comment, 'pekne'); assert.equal(g1.weight, 1); assert.equal(g1.classAvg, 2.1); assert.equal(g1.subject, 'Matematika');
const g2 = gr.find(g => g.title === 'Projekt'); assert.equal(g2.max, 20); assert.equal(g2.percent, 90); assert.equal(g2.weight, null);
const hw = r.data.homework.find(h => h.id === '12');
assert.equal(hw.title, 'Cvičenia 4 a 5 na strane 32'); assert.equal(hw.due, '2026-12-10 00:00:00'); assert.equal(hw.subject, 'Matematika'); assert.equal(hw.text, 'Prosím aj zošit.'); assert.equal(hw.done, false); assert.equal(r.data.homework.find(h => h.id === '14').done, true);

// a second device logs in again -> same account, two devices
const loginsBefore = loginCalls;
r = await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'kid', password: 'secret-pw' } });
assert.equal(r.data.accountId, token.split('.')[0]);
await Promise.all(pending);
const token2 = r.data.token;
assert.equal((await call('/auth/me', { token: token2 })).data.devices, 2);
assert.equal((await call('/auth/me', { token })).data.ok, true);

// forged token
assert.equal((await call('/timetable', { token: token.split('.')[0] + '.' + 'A'.repeat(43) })).status, 401);

// refresh cooldown returns the cache without another login
const before = loginCalls;
r = await call('/timetable/refresh', { method: 'POST', token });
assert.equal(r.data.cached, true);
assert.equal(loginCalls, before);

// cron path refreshes the account (cache is old enough once we age it)
const ck = [...kv.keys()].find(k => k.startsWith('cache:'));
const aged = JSON.parse(kv.get(ck)); aged.updatedAt = 1; kv.set(ck, JSON.stringify(aged));
const b2 = loginCalls;
await worker.scheduled({ scheduledTime: Date.parse('2026-12-20T10:02:00Z') }, env, ctx); // a refresh minute (the cron refreshes in minutes 0-4 of every 10)
await Promise.all(pending);
assert.equal(loginCalls, b2, 'the refresh reuses the EduPage session: no new password login');
assert.ok(JSON.parse(kv.get(ck)).updatedAt > 1000);

// refresh (after aging) works and is not cached
const aged2 = JSON.parse(kv.get(ck)); aged2.updatedAt = 1; kv.set(ck, JSON.stringify(aged2));
r = await call('/timetable/refresh', { method: 'POST', token });
assert.equal(r.data.ok, true);
assert.equal(r.data.cached, undefined);

// logout removes this device only; last device removes the account
await call('/auth/logout', { method: 'POST', token });
assert.equal((await call('/timetable', { token })).status, 401);
assert.equal((await call('/timetable', { token: token2 })).data.ok, true);
await call('/auth/logout', { method: 'POST', token: token2 });
assert.equal([...kv.keys()].filter(k => k.startsWith('acct:') || k.startsWith('cache:')).length, 0);

// Google profile "database"
env.GOOGLE_CLIENT_ID = '';
assert.equal((await call('/profile/google', { method: 'POST', body: { accessToken: 'good-token-aaaaaaaaaaaaaaaa' } })).status, 503);
env.GOOGLE_CLIENT_ID = 'client-123';
assert.equal((await call('/config')).data.googleClientId, 'client-123');
assert.equal((await call('/profile/google', { method: 'POST', body: { accessToken: 'bad-token-bbbbbbbbbbbbbbbbbb' } })).status, 401);
r = await call('/profile/google', { method: 'POST', body: { accessToken: 'good-token-aaaaaaaaaaaaaaaa', label: 'Phone' } });
assert.equal(r.data.ok, true); assert.equal(r.data.profile.name, 'Jana Nováková'); assert.equal(r.data.firstTime, true);
const gtoken = r.data.token;
assert.equal((await call('/me', { token: gtoken })).data.profile.picture, 'https://lh3.googleusercontent.com/a/x');
assert.equal((await call('/me', { token: 'f'.repeat(24) + '.' + 'A'.repeat(43) })).status, 401);
const gid = gtoken.split('.')[0];
assert.equal((await call('/users?ids=' + gid, { token: gtoken })).data.users[gid].name, 'Jana Nováková');
assert.ok(!(await call('/users?ids=' + gid, { token: gtoken })).data.users[gid].email, 'email not shared');
assert.equal((await call('/profile/google', { method: 'POST', body: { accessToken: 'good-token-aaaaaaaaaaaaaaaa' } })).data.firstTime, false);

// cloud sync documents: versions, conflicts, delete
r = await call('/me/sync/push', { method: 'POST', token: gtoken, body: { gen: 175, docs: { reminders: { d: '[1]', base: 0 }, 'board:a': { d: '{"x":1}', base: 0 }, 'bad key!': { d: 'x', base: 0 } } } });
assert.equal(r.data.results.reminders.ok, true); assert.equal(r.data.results['bad key!'].ok, false);
const t1 = r.data.results.reminders.t;
r = await call('/me/sync/push', { method: 'POST', token: gtoken, body: { docs: { reminders: { d: '[2]', base: 0 } } } });
assert.equal(r.data.results.reminders.conflict, true, 'stale base is a conflict');
r = await call('/me/sync/push', { method: 'POST', token: gtoken, body: { docs: { reminders: { d: '[2]', base: t1 } } } });
assert.ok(r.data.results.reminders.t > t1);
r = await call('/me/sync', { token: gtoken }); assert.deepEqual(Object.keys(r.data.docs).sort(), ['board:a', 'reminders']);
r = await call('/me/sync/pull', { method: 'POST', token: gtoken, body: { keys: ['reminders', 'nope'] } });
assert.equal(r.data.docs.reminders.d, '[2]'); assert.equal(r.data.docs.nope, undefined);
assert.equal((await call('/me/sync', {})).status, 401);
r = await call('/me/sync/push', { method: 'POST', token: gtoken, body: { gen: 175, docs: { 'board:a': { deleted: true } } } });
assert.equal((await call('/me/sync', { token: gtoken })).data.docs['board:a'], undefined);
// EduPage link: a second device gets its own token, no password involved
assert.equal((await call('/me/edupage/device', { method: 'POST', token: gtoken, body: {} })).data.linked, false);
r = await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'kid2', password: 'pw' } });
await Promise.all(pending);
assert.equal((await call('/me/edupage/link', { method: 'POST', token: gtoken, body: { eduToken: 'f'.repeat(24) + '.' + 'A'.repeat(30) } })).status, 400);
r = await call('/me/edupage/link', { method: 'POST', token: gtoken, body: { eduToken: (await call('/auth/login', { method: 'POST', body: { subdomain: 'testschool', username: 'kid2', password: 'pw' } })).data.token } });
await Promise.all(pending);
assert.equal(r.data.username, 'kid2');
r = await call('/me/edupage/device', { method: 'POST', token: gtoken, body: { label: 'Laptop' } });
assert.equal(r.data.linked, true); assert.ok(!JSON.stringify(r.data).includes('pw'));
assert.equal((await call('/timetable', { token: r.data.token })).data.ok, true, 'new device token works for EduPage');

// widget: own token, now/next from the linked EduPage cache, reminders from sync
r = await call('/me/widget-token', { method: 'POST', token: gtoken, body: {} });
const wtoken = r.data.token; assert.ok(wtoken && wtoken !== gtoken);
await call('/me/sync/push', { method: 'POST', token: gtoken, body: { docs: { reminders: { d: JSON.stringify([{ id: 'a', title: 'Zinc', start: Date.now() - 864e5 + 3600e3, rrule: 'FREQ=DAILY' }, { id: 'hw-1', title: 'Cvičenia', kind: 'homework', start: Date.now() + 3600e3, due: Date.now() + 864e5 }]), base: (await call('/me/sync', { token: gtoken })).data.docs.reminders.t } } } });
r = await call('/widget', { token: wtoken });
assert.equal(r.data.ok, true); assert.equal(r.data.reminders[0].title, 'Zinc'); assert.equal(r.data.reminders[0].repeats, true);
assert.ok(r.data.reminders[0].at > Date.now() - 6 * 60000, 'repeating reminder rolled forward');
assert.equal(r.data.homework[0].title, 'Cvičenia');
assert.equal(typeof r.data.lessonsToday, 'number');
assert.equal((await call('/widget', {})).status, 401);
await call('/me/logout', { method: 'POST', token: gtoken });
assert.equal((await call('/me', { token: gtoken })).status, 401);

// v1 root endpoint still answers with the old shape
r = await call('/', { method: 'POST', body: { subdomain: 'testschool', username: 'kid', password: 'x', dateFrom: '2026-11-23', dateTo: '2026-11-23' } });
assert.equal(r.data.ok, true);
assert.equal(r.data.days['2026-11-23'].length, 2);
// ...and signs in at most once per 15 minutes per account
const lc1 = loginCalls;
r = await call('/', { method: 'POST', body: { subdomain: 'testschool', username: 'kid', password: 'x', dateFrom: '2026-11-23', dateTo: '2026-11-23' } });
assert.equal(r.status, 429); assert.equal(loginCalls, lc1);

// health check: a refused test password is never tried again until it changes
Object.assign(env, { HEALTH_EDU_SUBDOMAIN: 'testschool', HEALTH_EDU_USER: 'probe', HEALTH_EDU_PASS: 'old' });
const at5 = { scheduledTime: Date.parse('2026-12-20T05:01:00Z') };
const tick = async () => { kv.delete('health:day'); await worker.scheduled(at5, env, ctx); await Promise.all(pending); };
failLogin = true; const lc2 = loginCalls;
await tick(); assert.equal(loginCalls, lc2 + 1);
await tick(); assert.equal(loginCalls, lc2 + 1, 'a refused test password is not tried again');
failLogin = false; env.HEALTH_EDU_PASS = 'new';
await tick(); assert.equal(loginCalls, lc2 + 2, 'a changed password is tried');

console.log('relay tests passed (gcalls:', gcalls + ')');
