const { Miniflare } = require('miniflare'); const crypto = require('crypto'); const assert = require('assert');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const PW = 'abcd-efgh-ijkl-mnop', AID = 'anna.k@icloud.com';
const seen = [], puts = {}; let revoke = false, failWrite = false;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function ics(evs) { return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + evs.join('') + 'END:VCALENDAR\r\n'; }
const d = new Date(Date.now() + 2 * 86400000), ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
const EV1 = 'BEGIN:VEVENT\r\nUID:dent-1\r\nDTSTART;TZID=Europe/Bratislava:' + ymd + 'T143000\r\nDTEND;TZID=Europe/Bratislava:' + ymd + 'T150000\r\nSUMMARY:Zubár\\, kontrola\r\nEND:VEVENT\r\n';
const EV2 = 'BEGIN:VEVENT\r\nUID:gym-7\r\nRECURRENCE-ID:' + ymd + 'T170000Z\r\nDTSTART:' + ymd + 'T170000Z\r\nDTEND:' + ymd + 'T180000Z\r\nSUMMARY:Gym\r\nEND:VEVENT\r\n';
const EV3 = 'BEGIN:VEVENT\r\nUID:bday\r\nDTSTART;VALUE=DATE:' + ymd + '\r\nDTEND;VALUE=DATE:' + ymd + '\r\nSUMMARY:Mamine\r\n  meniny\r\nEND:VEVENT\r\n';
async function icloud(req) {
  const u = new URL(req.url), auth = req.headers.get('authorization') || '';
  seen.push(req.method + ' ' + u.host + u.pathname);
  if (revoke || auth !== 'Basic ' + Buffer.from(AID + ':' + PW).toString('base64')) return new Response('no', { status: 401 });
  const ms = b => new Response("<?xml version='1.0' encoding='UTF-8'?><multistatus xmlns='DAV:'>" + b + '</multistatus>', { status: 207, headers: { 'Content-Type': 'text/xml' } });
  if (u.host === 'caldav.icloud.com' && u.pathname === '/') return new Response(null, { status: 301, headers: { Location: 'https://p42-caldav.icloud.com/' } });
  if (u.host !== 'p42-caldav.icloud.com') return new Response('host?', { status: 500 });
  if (req.method === 'PROPFIND' && u.pathname === '/') return ms("<response><href>/</href><propstat><prop><current-user-principal><href>/12345/principal/</href></current-user-principal></prop><status>HTTP/1.1 200 OK</status></propstat></response>");
  if (req.method === 'PROPFIND' && u.pathname === '/12345/principal/') return ms("<response><href>/12345/principal/</href><propstat><prop><calendar-home-set xmlns='urn:ietf:params:xml:ns:caldav'><href xmlns='DAV:'>https://p42-caldav.icloud.com:443/12345/calendars/</href></calendar-home-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>");
  if (req.method === 'PROPFIND' && u.pathname === '/12345/calendars/') return ms(
    "<response><href>/12345/calendars/</href><propstat><prop><resourcetype><collection/></resourcetype></prop></propstat></response>" +
    "<response><href>/12345/calendars/home/</href><propstat><prop><resourcetype><collection/><calendar xmlns='urn:ietf:params:xml:ns:caldav'/></resourcetype><displayname>Domov</displayname><calendar-color xmlns='http://apple.com/ns/ical/' symbolic-color='blue'>#1BADF8FF</calendar-color><supported-calendar-component-set xmlns='urn:ietf:params:xml:ns:caldav'><comp name='VEVENT'/></supported-calendar-component-set><current-user-privilege-set><privilege><read/></privilege><privilege><write/></privilege></current-user-privilege-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>" +
    "<response><href>/12345/calendars/tasks/</href><propstat><prop><resourcetype><collection/><calendar xmlns='urn:ietf:params:xml:ns:caldav'/></resourcetype><displayname>Reminders</displayname><supported-calendar-component-set xmlns='urn:ietf:params:xml:ns:caldav'><comp name='VTODO'/></supported-calendar-component-set></prop></propstat></response>" +
    "<response><href>/12345/calendars/school/</href><propstat><prop><resourcetype><collection/><calendar xmlns='urn:ietf:params:xml:ns:caldav'/></resourcetype><displayname>Škola &amp; krúžky</displayname><supported-calendar-component-set xmlns='urn:ietf:params:xml:ns:caldav'><comp name='VEVENT'/></supported-calendar-component-set><current-user-privilege-set><privilege><read/></privilege></current-user-privilege-set></prop></propstat></response>");
  if (req.method === 'REPORT') {
    const body = await req.text(); assert(/time-range start="\d{8}T\d{6}Z"/.test(body), 'time range');
    const evs = u.pathname.includes('home') ? [EV1, EV2] : [EV3];
    return ms('<response><href>' + u.pathname + 'x.ics</href><propstat><prop><calendar-data xmlns="urn:ietf:params:xml:ns:caldav">' + esc(ics(evs)) + '</calendar-data></prop></propstat></response>');
  }
  if (req.method === 'PUT') { if (failWrite) return new Response('no', { status: 507 }); puts[u.pathname] = await req.text(); return new Response(null, { status: 201 }); }
  if (req.method === 'GET') return puts[u.pathname] ? new Response(puts[u.pathname], { status: 200 }) : new Response('x', { status: 404 });
  if (req.method === 'DELETE') { const had = !!puts[u.pathname]; delete puts[u.pathname]; return new Response(null, { status: had ? 204 : 404 }); }
  return new Response('?', { status: 405 });
}
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: require('path').resolve(__dirname,'../../edupage-relay/worker.js'), modulesRoot: require('path').resolve(__dirname,'../../edupage-relay'), compatibilityDate: '2024-09-01', kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: { className: 'Vault', useSQLite: true } }, bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url') }, outboundService: icloud });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const id = sha('u1').slice(0, 24), sec = 'S'.repeat(20) + '1' + 'x'.repeat(20); await kv.put('user:' + id, JSON.stringify({ name: 'Anna', devices: [{ h: sha(sec) }] }));
  const tok = id + '.' + sec;
  const call = async (path, body, ip) => { const r = await mf.dispatchFetch('http://relay' + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, ip ? { 'CF-Connecting-IP': ip } : {}), body: body ? JSON.stringify(body) : undefined }); return [r.status, await r.json()]; };
  let [st, j] = await call('/me/apple'); console.log('status before', st, j.connected); assert(!j.connected);
  [st, j] = await call('/me/apple/connect', { appleId: AID, password: 'MyRealPassword1' }); console.log('normal password refused', st, j.step); assert(st === 400 && j.step === 'apple-password');
  [st, j] = await call('/me/apple/connect', { appleId: AID, password: 'zzzz-zzzz-zzzz-zzzz' }); console.log('wrong app password', st, j.step, j.error); assert(st === 400 && j.step === 'apple-auth');
  [st, j] = await call('/me/apple/connect', { appleId: AID, password: 'ABCD EFGH IJKL MNOP' }); console.log('connect', st, JSON.stringify(j)); assert(st === 200 && j.connected && j.calendars.length === 1 && j.target.endsWith('/home/'));
  const raw = await kv.get('acal:' + id); console.log('stored sealed?', !raw.includes(PW) && !raw.includes(AID), Object.keys(JSON.parse(raw)).join(','));
  assert(!raw.includes('abcd') && !raw.includes('anna'));
  [st, j] = await call('/me/apple/events?days=14'); console.log('events', st, j.failed, JSON.stringify(j.events.map(e => [e.summary, new Date(e.start).toISOString(), e.allDay, e.recurringEventId, e.cal])));
  assert(j.events.length === 3);
  const dent = j.events.find(e => e.summary === 'Zubár, kontrola'); const exp = new Date(d.toISOString().slice(0, 10) + 'T14:30:00+01:00').getTime(); assert(dent.start === exp, 'TZID converted');
  assert(j.events.find(e => e.summary === 'Mamine meniny').allDay);
  const start = Date.now() + 86400000;
  [st, j] = await call('/me/apple/event', { id: 'r_abc123', title: 'Odovzdať projekt, ANJ; strana 4', start, end: start + 3600000, alarm: 10 }); console.log('add', st, JSON.stringify(j)); assert(st === 200);
  [st, j] = await call('/me/apple/event', { id: 'r_abc123', title: 'Odovzdať projekt, ANJ; strana 4', start, end: start + 3600000 });
  const paths = Object.keys(puts); console.log('put paths', paths); assert(paths.length === 1 && paths[0] === '/12345/calendars/home/notesino-r_abc123.ics');
  console.log(puts[paths[0]].split('\r\n').filter(l => /SUMMARY|DTSTART|UID|TRIGGER/.test(l)).join(' | '));
  // 1.99: delete one event, and the connection test
  [st, j] = await call('/me/apple/event/delete', { id: 'r_abc123' }); console.log('delete event', st, JSON.stringify(j)); assert(st === 200 && j.removed && Object.keys(puts).length === 0, 'event removed');
  [st, j] = await call('/me/apple/event/delete', { id: 'r_abc123' }); assert(st === 200 && j.removed === false, 'deleting twice is fine');
  [st, j] = await call('/me/apple/test', {}); console.log('test', st, JSON.stringify(j.steps.map(x => x.key + ':' + x.ok))); assert(st === 200 && j.passed && j.steps.map(x => x.key).join() === 'login,calendars,write,read,delete' && j.steps.every(x => x.ok === true), 'all five steps pass');
  assert(Object.keys(puts).length === 0, 'the test event is cleaned up');
  assert(j.steps[1].detail === '2/1', 'calendar counts: ' + j.steps[1].detail);
  failWrite = true; [st, j] = await call('/me/apple/test', {}); failWrite = false;
  console.log('write fails', JSON.stringify(j.steps.map(x => x.key + ':' + x.ok))); assert(!j.passed && j.steps[2].ok === false && /507/.test(j.steps[2].error) && j.steps[3].ok === null && j.steps[4].ok === true, 'a failed write stops the chain, cleanup still runs');
  revoke = true; [st, j] = await call('/me/apple/test', {}); revoke = false;
  console.log('revoked', JSON.stringify(j.steps.map(x => x.key + ':' + x.ok)), j.revoked); assert(!j.passed && j.revoked && j.steps[0].ok === false && j.steps[0].revoked && j.steps[1].ok === null, 'a revoked password is named as such');
  assert(!JSON.stringify(j).includes(PW) && !JSON.stringify(j).includes('MyReal'), 'no password in the answer');
  revoke = true; [st, j] = await call('/me/apple/events?days=3'); revoke = false; console.log('events revoked', st, j.step); assert(st === 400 && j.step === 'apple-auth');
  [st, j] = await call('/me/apple', { target: 'https://evil.example/x/' }); console.log('foreign target refused', st);
  assert(st === 400);
  [st, j] = await call('/me/apple', { target: 'https://p42-caldav.icloud.com:443/12345/calendars/school/' }); console.log('read-only target refused', st); assert(st === 400);
  [st, j] = await call('/me/apple/disconnect', {}); console.log('disconnect', st, j.connected, 'kv gone', !(await kv.get('acal:' + id)));
  [st, j] = await call('/me/apple/events'); console.log('events after disconnect', st, j.step);
  console.log('hosts seen', [...new Set(seen.map(s => s.split(' ')[1].split('/')[0]))]);
  console.log('acal e2e passed'); await mf.dispose();
})().catch(e => { console.error(e); process.exit(1); });
