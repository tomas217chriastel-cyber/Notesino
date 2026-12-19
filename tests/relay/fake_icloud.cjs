const assert = require('assert');
const PW = 'abcd-efgh-ijkl-mnop', AID = 'anna.k@icloud.com';
const seen = [], puts = {};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function ics(evs) { return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + evs.join('') + 'END:VCALENDAR\r\n'; }
const d = new Date(Date.now() + 2 * 86400000), ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
const EV1 = 'BEGIN:VEVENT\r\nUID:dent-1\r\nDTSTART;TZID=Europe/Bratislava:' + ymd + 'T143000\r\nDTEND;TZID=Europe/Bratislava:' + ymd + 'T150000\r\nSUMMARY:Zubár\\, kontrola\r\nEND:VEVENT\r\n';
const EV2 = 'BEGIN:VEVENT\r\nUID:gym-7\r\nRECURRENCE-ID:' + ymd + 'T170000Z\r\nDTSTART:' + ymd + 'T170000Z\r\nDTEND:' + ymd + 'T180000Z\r\nSUMMARY:Gym\r\nEND:VEVENT\r\n';
const EV3 = 'BEGIN:VEVENT\r\nUID:bday\r\nDTSTART;VALUE=DATE:' + ymd + '\r\nDTEND;VALUE=DATE:' + ymd + '\r\nSUMMARY:Mamine\r\n  meniny\r\nEND:VEVENT\r\n';
async function icloud(req) {
  const u = new URL(req.url), auth = req.headers.get('authorization') || '';
  seen.push(req.method + ' ' + u.host + u.pathname);
  if (state.revoke || auth !== 'Basic ' + Buffer.from(AID + ':' + PW).toString('base64')) return new Response('no', { status: 401 });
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
  if (req.method === 'PUT') { puts[u.pathname] = await req.text(); return new Response(null, { status: 201 }); }
  if (req.method === 'GET') return puts[u.pathname] ? new Response(puts[u.pathname], { status: 200 }) : new Response('x', { status: 404 });
  if (req.method === 'DELETE') { const had = !!puts[u.pathname]; delete puts[u.pathname]; return new Response(null, { status: had ? 204 : 404 }); }
  return new Response('?', { status: 405 });
}

const state = { revoke: false };
module.exports = { icloud, puts, seen, PW, AID, state };
