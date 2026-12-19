/*
 * Notesino relay (Cloudflare Worker)
 * ---------------------------------------------------------------
 * Two unrelated jobs living in one deployed Worker so there's only
 * one thing to set up:
 *
 * 1. EduPage sync (unchanged from before): edupage.org has no public
 *    API and no CORS, and its login is a multi-step cookie-bound
 *    flow, so this performs that flow server-side, on each request,
 *    and stores nothing. POST to "/" (or any path other than the
 *    ones below).
 *    Request:  POST { subdomain, username, password, dateFrom, dateTo }
 *    Response: { ok: true, days: { "YYYY-MM-DD": [ {start,end,subject,room,teacher,free,cancelled,raw} ] } }
 *           or { ok: false, step: "...", error: "..." }
 *    `cancelled` is true when EduPage itself marked the lesson removed or
 *    teacher-absent. `raw` is the untouched EduPage plan item for that
 *    lesson -- kept only so a substitution/room-change field can be found
 *    later from a real example (none is confirmed yet; see README).
 *
 * 2. Push notifications: browsers can't push to a closed app/device
 *    by themselves -- that needs a server holding the device's push
 *    subscription and sending to it at the right time. This Worker
 *    stores (in KV) a small per-"sync code" group of push
 *    subscriptions and upcoming {title, body, fireAt} items the
 *    client computed locally (from reminders/subject notes/
 *    timetable), and a Cron Trigger sweeps every few minutes for
 *    items whose time has come and sends a real Web Push (RFC 8291 +
 *    VAPID) to every device in that group.
 *      POST /push/subscribe  { syncCode, subscription }
 *      POST /push/sync       { syncCode, items: [{id,title,body,fireAt}] }
 *      POST /push/test       { syncCode }   -- sends an immediate test push
 *
 * 3. Accounts + cached timetable (v2): log in to EduPage once per device.
 *    The login is verified for real, the password is kept AES-GCM
 *    encrypted (key: CRED_KEY_V2, created by the deploy workflow), and the
 *    device gets a random token (only its SHA-256 is stored). The cron
 *    syncs this week + next week server-side into a cache every device
 *    reads with one GET, and pushes a notification when it changes.
 *      POST /auth/login       { subdomain, username, password, tz }  -> { token }
 *      GET  /auth/me          (Authorization: Bearer <token>)
 *      POST /auth/logout      (Authorization: Bearer <token>)
 *      GET  /timetable        (Authorization: Bearer <token>) -> cached result
 *      POST /timetable/refresh (Authorization: Bearer <token>) -> sync now
 *    Push endpoints accept the same token instead of a sync code.
 *
 * Reverse-engineered from the reference implementation at
 * https://github.com/EdupageAPI/edupage-api (GPL-3.0, Python) --
 * this is an UNOFFICIAL integration against undocumented endpoints.
 * EduPage can change its site at any time and break this; if a step
 * fails, the error response names which step failed so it can be
 * fixed without guessing.
 *
 * Deploy: `wrangler deploy` from this directory (see README.md) --
 * needs a KV namespace bound as PUSH_KV and a VAPID_PRIVATE_KEY_JWK
 * secret; see README.md for exact commands.
 */

import { buildTimetableModel } from './timetable-model.mjs';

const ALLOWED_ORIGIN = '*'; // tighten to your Orbit origin if you want to lock this down

/* Public half of your VAPID key pair -- safe to be public (it's also
   embedded in the client's subscribe call, where it MUST match exactly).
   The private half lives only in the VAPID_PRIVATE_KEY_JWK secret. Generate
   your own pair; see README.md for the exact command and where each half
   goes. Do not reuse any example key pair. */
/* The public half is worked out from the private key secret (its x and y),
   so the app can fetch it from /config and nothing has to be pasted. */
function vapidPublicKey(env) {
  try {
    const j = JSON.parse(env.VAPID_PRIVATE_KEY_JWK || 'null'); if (!j || !j.x || !j.y) return '';
    const x = b64urlDecode(j.x), y = b64urlDecode(j.y), raw = new Uint8Array(65);
    raw[0] = 4; raw.set(x, 1); raw.set(y, 33);
    return b64urlEncode(raw);
  } catch (e) { return ''; }
}

function withCors(res) {
  res.headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  return res;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

class StepError extends Error {
  constructor(step, detail) {
    super(step + ': ' + detail);
    this.step = step;
    this.detail = detail;
  }
}

/* ---------- Cookie jar (Workers' fetch doesn't keep one for you) ---------- */
class CookieJar {
  constructor() { this.cookies = new Map(); }
  updateFrom(response) {
    const list = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : []);
    for (const sc of list) {
      const first = sc.split(';')[0];
      const eq = first.indexOf('=');
      if (eq > 0) this.cookies.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
    }
  }
  header() {
    return Array.from(this.cookies.entries()).map(([k, v]) => k + '=' + v).join('; ');
  }
}

async function jarFetch(jar, url, options = {}) {
  const headers = new Headers(options.headers || {});
  const cookieHeader = jar.header();
  if (cookieHeader) headers.set('Cookie', cookieHeader);
  headers.set('User-Agent', 'Mozilla/5.0 (compatible; NotesinoEduPageRelay/1.0)');
  const res = await fetch(url, { ...options, headers, redirect: 'manual' });
  jar.updateFrom(res);
  return res;
}

async function followRedirects(jar, res, baseUrl, maxHops = 6) {
  let current = res;
  let from = baseUrl;
  let hops = 0;
  while ([301, 302, 303, 307, 308].includes(current.status) && hops < maxHops) {
    const loc = current.headers.get('location');
    if (!loc) break;
    const nextUrl = new URL(loc, from).toString();
    current = await jarFetch(jar, nextUrl, { method: 'GET' });
    from = nextUrl;
    hops++;
  }
  return current;
}

/* ---------- form encoding ---------- */
function toFormUrlEncoded(obj) {
  return Object.entries(obj)
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v === null || v === undefined ? '' : v))
    .join('&');
}

/* ---------- login RPC wire format (zlib raw-deflate + base64 + sha1), mirrors
   edupage_api/compression.py's RequestData.encode_request_body ---------- */
async function sha1Hex(str) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function rawDeflateBase64(str) {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(new TextEncoder().encode(str));
  writer.close();
  const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  return bytesToBase64(compressed);
}

async function encodeRpcBody(paramsObj) {
  const formData = toFormUrlEncoded({ rpcparams: JSON.stringify(paramsObj) });
  const dz = await rawDeflateBase64(formData);
  const eqap = 'dz:' + dz;
  const eqacs = await sha1Hex(eqap);
  return toFormUrlEncoded({ eqap, eqacs, eqaz: '1' });
}

/* The reference implementation's "eqz:"/"eqwd:" responses are base64 only --
   despite the "z" in the name, decode_response never calls zlib.decompress;
   __decode_data is just chromium_base64_decode. Only requests are compressed. */
function decodeRpcResponse(text) {
  if (text.startsWith('eqwd:')) return atob(text.slice(5).replace(/[\t\n\f\r]/g, ''));
  if (text.startsWith('eqz:')) return atob(text.slice(4).replace(/[\t\n\f\r]/g, ''));
  return text;
}

/* rsplit(sep, n)[0] equivalent: strip at most the last n occurrences of sep
   and everything after the first of those. */
function rsplitKeepHead(str, sep, n) {
  const parts = str.split(sep);
  if (parts.length <= n) return parts[0];
  return parts.slice(0, parts.length - n).join(sep);
}

/* Balanced-brace scan: find the JSON object starting at the first "{" at or
   after `from`, matching up the braces so trailing non-JSON text (if any) is
   ignored instead of guessed at with a fixed-offset slice. */
function extractBalancedJsonObject(text, from) {
  const start = text.indexOf('{', from);
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) { esc = false; }
      else if (ch === '\\') { esc = true; }
      else if (ch === '"') { inStr = false; }
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/* ---------- main flow ---------- */
/* Split into login + fetch so the auto-refresh cron can log in once and
   fetch both weeks, instead of logging in twice per group per sweep. */
async function loginToEdupage({ subdomain, username, password, edupage }) {
  const jar = new CookieJar();
  const base = 'https://' + subdomain + '.edupage.org';

  let res = await jarFetch(jar, base + '/login/?cmd=MainLogin');
  if (!res.ok) throw new StepError('login-page', 'HTTP ' + res.status + ' loading the login page');
  const loginPageHtml = await res.text();

  /* 1) the RPC login the website uses today (mainlogin.js). Any error it
     answers with -- an expired form token, a busy server -- is NOT taken as a
     wrong password: like the reference library, we then try the older form
     login, and only EduPage's own "bad=1" answer means a wrong password. */
  let landing = null;
  let rpcError = '';
  try {
    const tokenBody = await encodeRpcBody({ username, edupage: edupage || '' });
    res = await jarFetch(jar, base + '/login/?cmd=MainLogin&akcia=getToken', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: tokenBody
    });
    const tokenJson = JSON.parse(decodeRpcResponse(await res.text()));
    const userToken = tokenJson && tokenJson.token;
    if (!userToken) throw new Error('no token');
    const loginBody = await encodeRpcBody({
      username, password, userToken, edupage: edupage || '', ctxt: '', tu: null, gu: null, au: null
    });
    res = await jarFetch(jar, base + '/login/?cmd=MainLogin&akcia=login', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: loginBody
    });
    const loginJson = JSON.parse(decodeRpcResponse(await res.text()));
    rpcError = (loginJson && loginJson.err && loginJson.err.error_id) || '';
    /* 2.0.2: EduPage said plainly "wrong name/password": do not try the older form login too. Two
       failed attempts per sign-in made EduPage lock accounts, also on its own website. */
    if (rpcError === 'invalid') throw new StepError('bad-credentials', 'EduPage rejected the username/password.');
    if (/captcha/i.test(rpcError)) throw new StepError('captcha-required', 'EduPage is asking for a captcha -- log in once in a real browser, then try again.');
    const redirectUrl = loginJson && loginJson.redirectUrl;
    if (!rpcError && redirectUrl) {
      const redirectAbs = new URL(redirectUrl, base).toString();
      res = await jarFetch(jar, redirectAbs);
      landing = await followRedirects(jar, res, redirectAbs);
    }
  } catch (e) { if (e instanceof StepError) throw e; rpcError = rpcError || 'rpc'; }

  /* 2) the older form login, with the page's csrf token */
  if (!landing) {
    let csrf = '';
    try { csrf = loginPageHtml.split('"csrftoken":"', 2)[1].split('"', 1)[0]; } catch (e) {}
    if (!csrf) {
      res = await jarFetch(jar, base + '/login/?cmd=MainLogin');
      const again = await res.text();
      try { csrf = again.split('"csrftoken":"', 2)[1].split('"', 1)[0]; } catch (e) {}
    }
    if (!csrf) throw new StepError('login-unavailable', 'EduPage did not accept the sign-in right now' + (rpcError ? ' (' + rpcError + ')' : '') + '. Try again later.');
    const formUrl = base + '/login/edubarLogin.php';
    res = await jarFetch(jar, formUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: toFormUrlEncoded({ csrfauth: csrf, username, password })
    });
    landing = await followRedirects(jar, res, formUrl);
  }

  const finalUrl = landing.url || '';
  if (/[?&](cap=1|lerr=b43b43)/.test(finalUrl)) {
    throw new StepError('captcha-required', 'EduPage is asking for a captcha -- log in once in a real browser, then try again.');
  }
  if (/[?&]bad=1(&|$)/.test(finalUrl)) {
    throw new StepError('bad-credentials', 'EduPage rejected the username/password.');
  }
  if (/\/login\/twofactor/.test(finalUrl)) {
    throw new StepError('two-factor-required', 'This account has two-factor login enabled, which this relay cannot complete.');
  }
  return parseUserhome(jar, base, await landing.text());
}

/* the signed-in home page carries everything we need in userhome({...}) */
function parseUserhome(jar, base, homeHtml) {
  const uhMarker = 'userhome(';
  const uhIdx = homeHtml.indexOf(uhMarker);
  if (uhIdx === -1) throw new StepError('userhome-missing', 'Could not find the post-login data block. EduPage may have changed its page.');
  const afterMarker = homeHtml.slice(uhIdx + uhMarker.length);
  const jsonStr = rsplitKeepHead(afterMarker, ');', 2).replace(/[\t\n\r]/g, '');
  let data;
  try { data = JSON.parse(jsonStr); } catch (e) {
    throw new StepError('userhome-parse', 'Could not parse the post-login data block as JSON.');
  }
  const userId = data && data.userid;
  const dbi = (data && data.dbi) || {};
  if (!userId) throw new StepError('userid-missing', 'Logged in, but could not find the account id.');

  return { jar, base, userId, dbi, userProps: (data.userProps && typeof data.userProps === 'object') ? data.userProps : {}, items: Array.isArray(data.items) ? data.items : (data.items && typeof data.items === 'object' ? Object.values(data.items) : []) };
}

async function fetchTimetableRange({ jar, base, userId, dbi, dateFrom, dateTo, keepRaw }) {
  let res = await jarFetch(jar, base + '/dashboard/eb.php?mode=ttday');
  const ebHtml = await res.text();
  let gpidRaw, gsh;
  try {
    gpidRaw = ebHtml.split('gpid=')[1].split('&')[0];
    gsh = ebHtml.split('gsh=')[1].split('"')[0];
  } catch (e) {
    throw new StepError('gpid-gsh-missing', 'Could not find the timetable security token on the dashboard page.');
  }
  if (!gpidRaw || !gsh) throw new StepError('gpid-gsh-empty', 'Timetable security token was empty.');
  const gpid = String((parseInt(gpidRaw, 10) || 0) + 1);

  const gcallBody = toFormUrlEncoded({
    action: 'loadData',
    gpid,
    gsh,
    user: userId,
    date: dateFrom,
    dateto: dateTo
  });
  res = await jarFetch(jar, base + '/gcall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: gcallBody
  });
  const gcallText = await res.text();
  const marker = userId + '",';
  const markerIdx = gcallText.indexOf(marker);
  const searchFrom = markerIdx === -1 ? 0 : markerIdx + marker.length;
  const objText = extractBalancedJsonObject(gcallText, searchFrom) || extractBalancedJsonObject(gcallText, 0);
  if (!objText) throw new StepError('timetable-parse', 'Could not find timetable data in EduPage\'s response.');
  let planData;
  try { planData = JSON.parse(objText); } catch (e) {
    throw new StepError('timetable-json', 'Timetable data did not parse as JSON.');
  }
  const dates = planData.dates || planData;
  if (!dates || typeof dates !== 'object') throw new StepError('timetable-empty', 'EduPage returned no per-day schedule.');

  // EduPage entries sometimes carry doubled or trailing spaces ("Miroslav  Dzur"); names are shown as one clean line.
  const tidy = x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
  function subjectName(id) {
    const s = dbi.subjects && dbi.subjects[String(id)];
    return s ? tidy(s.name || s.short || '') : '';
  }
  function subjectShort(id) {
    const s = dbi.subjects && dbi.subjects[String(id)];
    return s ? tidy(s.short || s.name || '') : '';
  }
  function classroomName(id) {
    const c = dbi.classrooms && dbi.classrooms[String(id)];
    return c ? tidy(c.short || c.name || '') : '';
  }
  function teacherName(id) {
    const t = dbi.teachers && dbi.teachers[String(id)];
    if (!t) return '';
    if (t.firstname || t.lastname) return tidy([t.firstname, t.lastname].filter(Boolean).join(' '));
    return tidy(t.name || t.short || '');
  }
  function fixTime(t) { return t === '24:00' ? '23:59' : t; }

  const days = {};
  // Tracks, per day, how many raw EduPage plan items existed before any
  // filtering -- lets the client's diagnostic tell apart "EduPage genuinely
  // sent nothing for this day" from "EduPage sent items but every one got
  // filtered out here" (calendar 'event' entries, or the blank-filler skip)
  // instead of both looking identically like a plain 0.
  const rawCounts = {};
  for (const dateKey of Object.keys(dates)) {
    const dayObj = dates[dateKey];
    const plan = (dayObj && dayObj.plan) || [];
    rawCounts[dateKey] = plan.length;
    const lessons = [];
    for (const item of plan) {
      // "event" items are calendar entries, not real lessons -- skip those,
      // but keep removed/absent lessons (marked cancelled) instead of
      // dropping them, so the client can show them struck through.
      if (!item || item.type === 'event') continue;
      const subjIds = item.subjectid !== undefined ? [item.subjectid] : [];
      const classroomIds = Array.isArray(item.classroomids) ? item.classroomids : [];
      const teacherIds = Array.isArray(item.teacherids) ? item.teacherids : [];
      const subject = subjIds.map(subjectName).filter(Boolean).join(', ');
      const room = classroomIds.map(classroomName).filter(Boolean).join(', ');
      const teacher = teacherIds.map(teacherName).filter(Boolean).join(', ');
      // `item.type === ''` turned out to also match ordinary blank schedule
      // slots (confirmed against a real account), not just real cancelled
      // lessons -- only `removed`/`absent` are confirmed-reliable signals.
      const cancelled = !!(item.removed || item.type === 'absent');
      // A blank filler slot (no subject/room/teacher at all, and not an
      // actual cancellation of a named lesson) isn't a real lesson -- skip
      // it so it reads as an ordinary empty period, not a phantom cancelled one.
      if (!subject && !room && !teacher && !cancelled) continue;
      const shortSubject = subjIds.map(subjectShort).filter(Boolean).join(', ');
      const group = Array.isArray(item.groupnames) ? item.groupnames.filter(Boolean).join(', ') : '';
      const lesson = {
        start: fixTime(item.starttime || ''),
        end: fixTime(item.endtime || ''),
        subject,
        short: shortSubject,
        room,
        teacher,
        group,
        periodId: item.uniperiod !== undefined && item.uniperiod !== null ? String(item.uniperiod) : (item.period !== undefined && item.period !== null ? String(item.period) : ''),
        duration: Number(item.durationperiods) || 0,
        free: false,
        cancelled
      };
      if (keepRaw) lesson.raw = item;
      lessons.push(lesson);
    }
    lessons.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    days[dateKey] = lessons;
  }

  return { ok: true, days, rawCounts };
}

/* EduPage's day-plan endpoint has been confirmed (against a real account) to
   silently return entries for only the first couple of days of a multi-day
   date-range request, no matter how wide a range is actually asked for --
   not just empty, genuinely absent from the response. Fetching one day at a
   time sidesteps that, whatever its exact cause: each request's own range
   is a single day, so there's nothing left for EduPage to truncate. */
function enumerateDates(dateFromStr, dateToStr) {
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const fmt = ms => {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  };
  const out = [];
  for (let t = parse(dateFromStr); t <= parse(dateToStr); t += 86400000) out.push(fmt(t));
  return out;
}

/* Days are fetched a few at a time (each one is its own gpid/gsh + gcall pair,
   see above for why a multi-day range can't be trusted), skipping Sat/Sun
   unless asked, then every day that came back empty or failed is retried once
   on its own, sequentially. That retry both covers a transient bad handshake
   and keeps a free weekday from looking like a failure. A day that still
   fails is reported in `failedDays` instead of aborting the others. */
function isWeekendDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

async function fetchTimetableRangeByDay(session, dateFrom, dateTo, opts = {}) {
  const all = enumerateDates(dateFrom, dateTo);
  const dates = opts.weekend ? all : all.filter(d => !isWeekendDate(d));
  const days = {};
  const failedDays = {};
  const rawCounts = {};
  const keepRaw = !!opts.keepRaw;

  async function fetchOne(dateKey) {
    const r = await fetchTimetableRange({ ...session, dateFrom: dateKey, dateTo: dateKey, keepRaw });
    days[dateKey] = r.days[dateKey] || [];
    rawCounts[dateKey] = r.rawCounts[dateKey] || 0;
    delete failedDays[dateKey];
  }

  const queue = dates.slice();
  async function pool() {
    while (queue.length) {
      const dateKey = queue.shift();
      try { await fetchOne(dateKey); }
      catch (e) { failedDays[dateKey] = { step: (e && e.step) || 'unknown', message: (e && e.message) || String(e) }; }
    }
  }
  const width = Math.max(1, Math.min(opts.concurrency || 3, dates.length));
  await Promise.all(Array.from({ length: width }, pool));

  for (const dateKey of dates) {
    if (days[dateKey] && days[dateKey].length) continue;
    try { await fetchOne(dateKey); }
    catch (e) { failedDays[dateKey] = { step: (e && e.step) || 'unknown', message: (e && e.message) || String(e) }; }
  }
  return { ok: true, days, failedDays, rawCounts };
}


/* 2.0.3: every sign-in that carries a typed password goes through this guard, whichever route it comes in by.
   EduPage locks an account after a few refused passwords, also from its own website, so at most 2 refused
   sign-ins per account in 30 minutes. Any refusal counts (wrong password, captcha, an unclear "not now"),
   only trouble on our own side (no network, a timeout, the login page not loading) does not. */
const LOGIN_TRIES = 2, LOGIN_TRY_TTL = 30 * 60;
const NOT_A_REFUSAL = new Set(['timeout', 'offline', 'login-page']);
const loginTryKey = (id) => 'logintry:' + id;
const eduAcctId = async (subdomain, username) => (await sha256Hex(String(subdomain).toLowerCase() + ':' + String(username).toLowerCase())).slice(0, 24);
async function loginTriesLeft(env, id) {
  const tries = parseInt((await env.PUSH_KV.get(loginTryKey(id))) || '0', 10) || 0;
  return { tries, left: Math.max(0, LOGIN_TRIES - tries) };
}
async function guardedLogin(env, id, creds) {
  const { tries, left } = await loginTriesLeft(env, id);
  if (!left) throw new StepError('login-wait', 'Too many tries. Wait 30 minutes so EduPage does not lock your account, and check the password on the EduPage website first.');
  /* count the try before asking EduPage, so two requests at once cannot both get through */
  try { await env.PUSH_KV.put(loginTryKey(id), String(tries + 1), { expirationTtl: LOGIN_TRY_TTL }); } catch (e) {}
  try {
    const session = await loginToEdupage(creds);
    try { await env.PUSH_KV.delete(loginTryKey(id)); } catch (e) {} /* EduPage took the password */
    return session;
  } catch (e) {
    if (e && NOT_A_REFUSAL.has(e.step)) { try { if (tries) await env.PUSH_KV.put(loginTryKey(id), String(tries), { expirationTtl: LOGIN_TRY_TTL }); else await env.PUSH_KV.delete(loginTryKey(id)); } catch (e2) {} }
    throw e;
  }
}

async function handleEdupageSync(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, step: 'method', error: 'Use POST' }, 405));

  let body;
  try { body = await request.json(); } catch (e) {
    return withCors(json({ ok: false, step: 'request-body', error: 'Invalid JSON body' }, 400));
  }

  const { subdomain, username, password, dateFrom, dateTo } = body || {};
  if (!subdomain || !username || !password || !dateFrom || !dateTo) {
    return withCors(json({
      ok: false,
      step: 'request-fields',
      error: 'Missing one of: subdomain, username, password, dateFrom, dateTo'
    }, 400));
  }

  /* the old v1 route signs in on every call: guarded like the others, and once per 15 minutes per account */
  const id = await eduAcctId(subdomain, username), gapKey = 'v1gap:' + id;
  if (await env.PUSH_KV.get(gapKey)) return withCors(json({ ok: false, step: 'login-wait', error: 'Signed in to EduPage a moment ago. Wait 15 minutes, or update Orbit.' }, 429));
  try {
    const session = await guardedLogin(env, id, { subdomain, username, password });
    try { await env.PUSH_KV.put(gapKey, '1', { expirationTtl: 15 * 60 }); } catch (e) {}
    const result = await fetchTimetableRangeByDay(session, dateFrom, dateTo);
    return withCors(json(result, 200));
  } catch (err) {
    if (err && err.step === 'login-wait') return withCors(json({ ok: false, step: err.step, error: err.message }, 429));
    const step = err && err.step ? err.step : 'unknown';
    const message = err && err.message ? err.message : String(err);
    return withCors(json({ ok: false, step, error: message }, 502));
  }
}

/* ---------- Push notifications (Web Push: RFC 8291 encryption + RFC 8292 VAPID) ----------
   No npm dependency -- implemented directly against WebCrypto so it runs in the
   Workers runtime with nothing extra to bundle. */

const VAPID_SUBJECT = 'mailto:notesino-push@example.com';

function groupKvKey(syncCode) { return 'group:' + syncCode; }

async function loadGroup(env, syncCode) {
  const raw = await env.PUSH_KV.get(groupKvKey(syncCode));
  if (!raw) return { subscriptions: [], items: [] };
  try {
    const parsed = JSON.parse(raw);
    return {
      subscriptions: parsed.subscriptions || [],
      items: parsed.items || []
    };
  } catch (e) {
    return { subscriptions: [], items: [] };
  }
}

async function saveGroup(env, syncCode, group) {
  await env.PUSH_KV.put(groupKvKey(syncCode), JSON.stringify(group));
}

async function handlePushSubscribe(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const { subscription } = body || {};
  const syncCode = await resolveSyncCode(request, env, body);
  if (!syncCode || !subscription || !subscription.endpoint || !subscription.keys) {
    return withCors(json({ ok: false, error: 'Missing syncCode or subscription' }, 400));
  }
  const group = await loadGroup(env, syncCode);
  group.subscriptions = group.subscriptions.filter(s => s.endpoint !== subscription.endpoint);
  group.subscriptions.push({ endpoint: subscription.endpoint, keys: subscription.keys, addedAt: Date.now() });
  await saveGroup(env, syncCode, group);
  return withCors(json({ ok: true, deviceCount: group.subscriptions.length }, 200));
}

async function handlePushSync(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const { items } = body || {};
  const syncCode = await resolveSyncCode(request, env, body);
  if (!syncCode || !Array.isArray(items)) {
    return withCors(json({ ok: false, error: 'Missing syncCode or items' }, 400));
  }
  const group = await loadGroup(env, syncCode);
  const prevById = new Map(group.items.map(it => [it.id, it]));
  group.items = items
    .filter(it => it && it.id && it.fireAt)
    .map(it => {
      const prev = prevById.get(it.id);
      const sent = prev && prev.fireAt === it.fireAt ? !!prev.sent : false;
      return { id: it.id, title: String(it.title || 'Reminder').slice(0, 120), body: String(it.body || '').slice(0, 200), fireAt: it.fireAt, sent };
    });
  await saveGroup(env, syncCode, group);
  return withCors(json({ ok: true, itemCount: group.items.length, deviceCount: group.subscriptions.length }, 200));
}

async function handlePushTest(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  if (!vapidPublicKey(env)) {
    return withCors(json({ ok: false, error: 'This Worker has no VAPID key pair set up yet -- see README.md.' }, 500));
  }
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const syncCode = await resolveSyncCode(request, env, body);
  if (!syncCode) return withCors(json({ ok: false, error: 'Missing syncCode' }, 400));
  const group = await loadGroup(env, syncCode);
  if (!group.subscriptions.length) {
    return withCors(json({ ok: false, error: 'No devices registered for this sync code yet.' }, 400));
  }
  const results = await sendToAll(env, group.subscriptions, { title: 'Orbit', body: 'Test notification — push is working.' });
  const stillValid = group.subscriptions.filter((s, i) => results[i] !== 'gone');
  if (stillValid.length !== group.subscriptions.length) {
    group.subscriptions = stillValid;
    await saveGroup(env, syncCode, group);
  }
  return withCors(json({ ok: true, sentTo: results.filter(r => r === 'sent').length, devices: group.subscriptions.length }, 200));
}

function b64urlEncode(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  // Strips anything that isn't valid base64url first -- a secret pasted in
  // via `wrangler secret put` has been seen to pick up a trailing newline
  // (from copying a console.log'd value), which made atob() throw outright
  // ("invalid base64-encoded data") instead of just decoding the real key.
  str = (str || '').replace(/[^A-Za-z0-9_-]/g, '');
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function concatBytes(...arrs) {
  const total = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}
async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, dataBytes));
}
async function hkdfExpandOneBlock(prk, info, length) {
  const t1 = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return t1.slice(0, length);
}

function credKeySecret(env) { return env.CRED_KEY_V2 || env.CRED_ENCRYPTION_KEY || ''; }

async function importCredKey(env) {
  const secret = credKeySecret(env);
  if (!secret) throw new Error('This Worker has no credential encryption key yet -- redeploy it (the deploy workflow creates one automatically).');
  const raw = b64urlDecode(secret);
  if (raw.length !== 32) throw new Error('The credential key secret has the wrong length (' + (raw.length * 8) + ' bits, need 256).');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptCredential(env, plaintext) {
  const key = await importCredKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)));
  return { iv: b64urlEncode(iv), ciphertext: b64urlEncode(ciphertext) };
}

async function decryptCredential(env, enc) {
  const key = await importCredKey(env);
  const iv = b64urlDecode(enc.iv);
  const ciphertext = b64urlDecode(enc.ciphertext);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

async function importVapidPrivateKey(env) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_KEY_JWK);
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

async function signVapidJwt(privateKey, endpointUrl) {
  const aud = new URL(endpointUrl).origin;
  const header = { typ: 'JWT', alg: 'ES256' };
  const claims = { aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: VAPID_SUBJECT };
  const unsigned = b64urlEncode(new TextEncoder().encode(JSON.stringify(header))) + '.' +
    b64urlEncode(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(unsigned));
  return unsigned + '.' + b64urlEncode(new Uint8Array(sig));
}

/* RFC 8291 "aes128gcm" encryption of a Web Push message body. */
async function encryptWebPush(uaPublicB64url, authB64url, plaintextBytes) {
  const uaPublic = b64urlDecode(uaPublicB64url);
  const authSecret = b64urlDecode(authB64url);

  const uaPublicKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const senderKeyPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPublicKey }, senderKeyPair.privateKey, 256));
  const asPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', senderKeyPair.publicKey));

  const prkKey = await hmacSha256(authSecret, sharedSecret);
  const keyInfo = concatBytes(new TextEncoder().encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublicRaw);
  const ikm = await hkdfExpandOneBlock(prkKey, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandOneBlock(prk, concatBytes(new TextEncoder().encode('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdfExpandOneBlock(prk, concatBytes(new TextEncoder().encode('Content-Encoding: nonce'), new Uint8Array([0])), 12);

  const padded = concatBytes(plaintextBytes, new Uint8Array([2]));
  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cekKey, padded));

  const rsBuf = new Uint8Array(4);
  new DataView(rsBuf.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rsBuf, new Uint8Array([asPublicRaw.length]), asPublicRaw);
  return concatBytes(header, ciphertext);
}

/* Sends one Web Push message; returns 'sent', 'gone' (404/410 -- caller should
   drop this subscription), or 'failed'. */
async function sendWebPush(env, subscription, payloadObj) {
  try {
    const vapidKey = await importVapidPrivateKey(env);
    const jwt = await signVapidJwt(vapidKey, subscription.endpoint);
    const plaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
    const body = await encryptWebPush(subscription.keys.p256dh, subscription.keys.auth, plaintext);

    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        'TTL': '86400',
        'Authorization': 'vapid t=' + jwt + ', k=' + vapidPublicKey(env)
      },
      body
    });
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.ok ? 'sent' : 'failed';
  } catch (e) {
    return 'failed';
  }
}

async function sendToAll(env, subscriptions, payloadObj) {
  return Promise.all(subscriptions.map(s => sendWebPush(env, s, payloadObj)));
}

/* Cron entry point: find due, unsent items across every sync-code group and push them. */
async function sweepAndSendPushes(env) {
  const now = Date.now();
  let cursor;
  do {
    const listed = await env.PUSH_KV.list({ prefix: 'group:', cursor });
    for (const key of listed.keys) {
      const syncCode = key.name.slice('group:'.length);
      const group = await loadGroup(env, syncCode);
      /* the cron runs every 5 minutes: send what is due within the next 2.5, so it lands on time on average */
      const due = group.items.filter(it => !it.sent && it.fireAt <= now + 150000);
      if (!due.length || !group.subscriptions.length) continue;

      let subscriptionsChanged = false;
      for (const item of due) {
        const results = await sendToAll(env, group.subscriptions, { title: item.title, body: item.body });
        const stillValid = group.subscriptions.filter((s, i) => results[i] !== 'gone');
        if (stillValid.length !== group.subscriptions.length) {
          group.subscriptions = stillValid;
          subscriptionsChanged = true;
        }
        item.sent = true;
      }
      if (due.length || subscriptionsChanged) await saveGroup(env, syncCode, group);
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

/* ---------- v2: accounts, device tokens, cached timetable ----------
   One EduPage login per device: /auth/login verifies the login for real, keeps
   the password AES-GCM encrypted, and hands back a random device token (only
   its SHA-256 is stored). The cron and /timetable/refresh sync the timetable
   server-side into a cache every device reads with a single GET. */
const DEFAULT_TZ = 'Europe/Bratislava';
const REFRESH_COOLDOWN_MS = 30 * 1000;
const MAX_DEVICES = 10;

async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function acctKey(id) { return 'acct:' + id; }
function cacheKey(id) { return 'cache:' + id; }
function msgsKey(id) { return 'msgs:' + id; }

async function loadAcct(env, id) {
  const raw = await env.PUSH_KV.get(acctKey(id));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function saveAcct(env, id, acct) { await env.PUSH_KV.put(acctKey(id), JSON.stringify(acct)); }
/* 2.0.2: background jobs change one or two fields. They re-read the record and change only those, so
   an older copy read before a sync never writes back an old device list (that signed people out). */
async function patchAcct(env, id, seen, change) {
  const cur = await loadAcct(env, id);
  if (!cur) return;
  if (seen && seen.encPassword && cur.encPassword && seen.encPassword !== cur.encPassword) return; /* signed in again meanwhile */
  change(cur);
  await saveAcct(env, id, cur);
}
async function loadCache(env, id) {
  const raw = await env.PUSH_KV.get(cacheKey(id));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

/* Returns { id, acct, hash } for a valid "Authorization: Bearer <id>.<secret>"
   header, otherwise null. */
/* 2.0.2: device tokens carry a signed timestamp. Cloudflare KV can answer from a copy up to a minute
   old (also "not found" for a key that was just written), so a token made a moment ago was rejected
   right after "Connect" and the app dropped the connection -- the same password then seemed not to
   work. For its first minutes a correctly signed token is accepted even when the stored list does not
   show it yet; a logout writes a short-lived revocation so that window cannot be abused. */
const TOKEN_GRACE_MS = 15 * 60 * 1000;
async function tokenSig(env, id, rnd, ts) { return (await hmacHex(env, 'dev:' + id + ':' + rnd + ':' + ts)).slice(0, 32); }
async function mintSecret(env, id) {
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('');
  if (!credKeySecret(env)) return rnd;
  const ts = Date.now().toString(36);
  return rnd + '-' + ts + '-' + await tokenSig(env, id, rnd, ts);
}
const revokedKey = (h) => 'revoked:' + h;
async function revokeToken(env, hash) { try { await env.PUSH_KV.put(revokedKey(hash), '1', { expirationTtl: Math.ceil(TOKEN_GRACE_MS / 1000) + 60 }); } catch (e) {} }
async function revokeAll(env, id) { try { await env.PUSH_KV.put('revokedall:' + id, String(Date.now()), { expirationTtl: Math.ceil(TOKEN_GRACE_MS / 1000) + 60 }); } catch (e) {} }
/* true when the secret was minted by this relay for this id in the last few minutes and not revoked */
async function tokenFresh(env, id, secret, hash) {
  const m = /^([0-9a-f]{40})-([0-9a-z]{6,12})-([0-9a-f]{32})$/.exec(secret);
  if (!m || !credKeySecret(env)) return false;
  const ts = parseInt(m[2], 36);
  if (!(ts > 0) || Date.now() - ts > TOKEN_GRACE_MS || ts - Date.now() > 60000) return false;
  if ((await tokenSig(env, id, m[1], m[2])) !== m[3]) return false;
  if (await env.PUSH_KV.get(revokedKey(hash))) return false;
  const all = parseInt((await env.PUSH_KV.get('revokedall:' + id)) || '0', 10);
  return !(all && ts <= all);
}
function authPending() { return new StepError('auth-pending', 'Just signed in -- one moment, then try again.'); }
async function authenticate(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+([0-9a-f]{24})\.([A-Za-z0-9_-]{20,})$/.exec(h);
  if (!m) return null;
  const acct = await loadAcct(env, m[1]);
  const hash = await sha256Hex(m[2]);
  if (acct && Array.isArray(acct.devices) && acct.devices.some(d => d.h === hash)) return { id: m[1], acct, hash };
  if (!(await tokenFresh(env, m[1], m[2], hash))) return null;
  if (!acct) throw authPending();
  /* the stored copy is older than the token: count it in, so a save in this request keeps it */
  acct.devices = (Array.isArray(acct.devices) ? acct.devices : []).concat([{ h: hash, label: '', createdAt: Date.now() }]).slice(-MAX_DEVICES);
  return { id: m[1], acct, hash };
}

/* Push endpoints accept either a v2 device token (the account id is the
   group) or, for older clients, an explicit syncCode. */
async function resolveSyncCode(request, env, body) {
  const auth = await authenticate(request, env);
  if (auth) return auth.id;
  return body && body.syncCode ? body.syncCode : null;
}

function validTimeZone(tz) {
  try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return true; } catch (e) { return false; }
}

/* This week and next week in the account's own time zone. On Sat/Sun the
   coming Monday counts as "this week" -- the week that's about to start is
   the one that matters. */
function weekWindow(tz, now = new Date()) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)) parts[p.type] = p.value;
  const base = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  const dow = new Date(base).getUTCDay();
  let toMonday = dow === 0 ? -6 : 1 - dow;
  if (dow === 0 || dow === 6) toMonday += 7;
  const fmt = ms => {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  };
  const day = 86400000;
  const m1 = base + toMonday * day;
  const m2 = m1 + 7 * day;
  return { w1From: fmt(m1), w1To: fmt(m1 + 6 * day), w2From: fmt(m2), w2To: fmt(m2 + 6 * day) };
}

function snapshotModel(model) {
  const out = {};
  for (const date of Object.keys(model.days).sort()) {
    out[date] = model.days[date].map(l => [l.periodIdx, l.span, l.subject, l.room, l.teacher, l.group, l.cancelled ? 1 : 0].join('|'));
  }
  return JSON.stringify([model.periods.map(p => p.num + p.start + p.end), out]);
}


/* ---------- Messages (EduPage "timeline") ----------
   Reads the account's recent messages so the app can turn dates and periods
   mentioned in them into reminders. Request shape follows the community
   edupage-api client: POST /timeline/?module=todo&akcia=getData&filterTab=messages
   with datefrom=YYYY-MM-DD; the login page's own `items` list is the fallback. */
const MESSAGE_TYPES = new Set(['sprava', 'news', 'genotif']);

function plainText(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* A file path EduPage put in a message: a path on the school's site, or a full
   https address on an edupage.org host. Anything else is ignored. */
export function safeEduPath(p) {
  p = String(p || '');
  if (!p || p.length > 400 || /[\s\\<>"]|\.\./.test(p)) return false;
  if (p[0] === '/' && p[1] !== '/') return true;
  try { const u = new URL(p); return u.protocol === 'https:' && /(^|\.)edupage\.org$/.test(u.hostname) && !u.username && !u.password && !u.port; } catch (e) { return false; }
}
/* data.attachements comes as a map {path: name} or a list of {src, name} */
export function shapeAttachments(a) {
  const out = [];
  const push = (src, name) => {
    src = String(src || '').trim(); name = String(name || '').trim();
    if (!safeEduPath(src) || out.some(f => f.path === src)) return;
    const base = decodeURIComponent((src.split('?')[0].split('/').pop() || '').replace(/%(?![0-9a-f]{2})/gi, '%25'));
    out.push({ name: (name || base || 'file').slice(0, 120), path: src });
  };
  if (Array.isArray(a)) a.forEach(x => { if (x && typeof x === 'object') push(x.src || x.url || x.file || x.path, x.name || x.nazov || x.filename); else push(x, ''); });
  else if (a && typeof a === 'object') Object.keys(a).forEach(k => {
    const v = a[k];
    if (v && typeof v === 'object') push(v.src || v.url || v.file || k, v.name || v.nazov || v.filename);
    else if (safeEduPath(k)) push(k, v); else push(v, k);
  });
  return out.slice(0, 12);
}

export function shapeMessages(items) {
  const out = [];
  for (const it of items || []) {
    if (!it || typeof it !== 'object') continue;
    const id = String(it.timelineid || it.id || '');
    const type = String(it.typ || '');
    if (!id || !MESSAGE_TYPES.has(type) || String(it.removed || '') === '1') continue;
    let data = it.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    const raw = (data && (data.messageContent || data.nazov)) || it.text || '';
    const text = plainText(raw).slice(0, 1500);
    const files = shapeAttachments(data && (data.attachements || data.attachments));
    if (!text && !files.length) continue;
    const m = {
      id,
      type,
      at: String(it.cas_pridania || it.timestamp || it.cas_udalosti || ''),
      from: String(it.vlastnik_meno || '').slice(0, 80),
      text
    };
    if (files.length) m.files = files;
    out.push(m);
  }
  out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return out.slice(0, 40);
}

/* Homework items (typ "homework"): cas_udalosti is the deadline day, text the
   title, and userProps[id].doneMaxCas says the student ticked it off. EduPage
   does not document the rest, so the subject is looked up defensively. */
export function shapeHomework(items, userProps, dbi) {
  const out = [];
  const subjects = (dbi && dbi.subjects) || {};
  for (const it of items || []) {
    if (!it || typeof it !== 'object' || String(it.typ || '') !== 'homework' || String(it.removed || '') === '1') continue;
    const id = String(it.timelineid || it.id || '');
    if (!id) continue;
    let data = it.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    data = data && typeof data === 'object' ? data : {};
    const title = plainText(it.text || data.nazov || data.name || '').slice(0, 300);
    const body = plainText(data.popis || data.description || data.messageContent || '').slice(0, 1500);
    const sid = data.predmetid || data.subjectid || data.subject || it.predmetid;
    const subj = sid && subjects[sid] ? (subjects[sid].name || subjects[sid].short || '') : (typeof sid === 'string' && !/^\*?-?\d+$/.test(sid) ? sid : '');
    const props = (userProps && userProps[id]) || {};
    if (!title && !body) continue;
    out.push({
      id,
      title: title || body.slice(0, 120),
      text: body && body !== title ? body : '',
      subject: String(subj || '').slice(0, 80),
      due: String(it.cas_udalosti || '').slice(0, 19),
      at: String(it.cas_pridania || it.timestamp || ''),
      from: String(it.vlastnik_meno || '').slice(0, 80),
      done: !!props.doneMaxCas
    });
  }
  out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return out.slice(0, 60);
}

async function timelinePost(session, filterTab, dateFrom) {
  const res = await jarFetch(session.jar, session.base + '/timeline/?module=todo&filterTab=&akcia=getData&filterTab=' + filterTab, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'datefrom=' + dateFrom
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = JSON.parse(await res.text());
  const list = j && j.timelineItems;
  const items = Array.isArray(list) ? list : (list && typeof list === 'object' ? Object.values(list) : null);
  return { items, props: (j && j.timelineUserProps && typeof j.timelineUserProps === 'object') ? j.timelineUserProps : {} };
}

async function fetchMessages(session, tz) {
  const diag = { source: '', count: 0, error: '', homework: 0, hwKeys: '' };
  const from = new Date(Date.now() - 45 * 86400000);
  const dateFrom = from.getUTCFullYear() + '-' + String(from.getUTCMonth() + 1).padStart(2, '0') + '-' + String(from.getUTCDate()).padStart(2, '0');
  const byId = new Map();
  const add = list => { for (const it of list || []) { const k = String((it && (it.timelineid || it.id)) || ''); if (k && !byId.has(k)) byId.set(k, it); } };
  let props = Object.assign({}, session.userProps || {});
  try {
    const r = await timelinePost(session, 'messages', dateFrom);
    if (r.items) { add(r.items); diag.source = 'history'; Object.assign(props, r.props); }
  } catch (e) { diag.error = String((e && e.message) || e).slice(0, 120); }
  add(session.items || []);
  if (!diag.source) diag.source = 'items';
  // homework is not part of the "messages" tab; ask for it too when the login page had none
  const hasHw = () => Array.from(byId.values()).some(it => it && it.typ === 'homework');
  if (!hasHw()) {
    try { const r = await timelinePost(session, 'homework', dateFrom); if (r.items) { add(r.items); Object.assign(props, r.props); diag.source += '+homework'; } } catch (e) { /* optional */ }
  }
  const all = Array.from(byId.values());
  const messages = shapeMessages(all);
  const homework = shapeHomework(all, props, session.dbi);
  const tests = shapeTests(all, session.dbi);
  diag.tests = tests.length;
  diag.count = messages.length;
  diag.homework = homework.length;
  const sample = all.find(it => it && it.typ === 'homework');
  if (sample) { let d = sample.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } } diag.hwKeys = Object.keys(sample).concat(d && typeof d === 'object' ? Object.keys(d).map(k => 'data.' + k) : []).slice(0, 40).join(',').slice(0, 400); }
  return { messages, homework, tests, diag };
}

/* Fetches this week + next week with an already-logged-in session and stores
   the shaped result. If nothing at all could be fetched, the previous cache is
   kept and only its status fields change, so one bad run never wipes data. */
async function syncWithSession(env, id, acct, session) {
  const win = weekWindow(acct.tz || DEFAULT_TZ);
  const w1 = await fetchTimetableRangeByDay(session, win.w1From, win.w1To);
  const w2 = await fetchTimetableRangeByDay(session, win.w2From, win.w2To);
  const days = Object.assign({}, w1.days, w2.days);
  const failedDays = Object.assign({}, w1.failedDays, w2.failedDays);
  const previous = await loadCache(env, id);

  if (!Object.keys(days).length) {
    const kept = previous || {};
    kept.ok = !!previous;
    kept.lastError = { at: Date.now(), failedDays };
    await env.PUSH_KV.put(cacheKey(id), JSON.stringify(kept));
    throw new StepError('sync-empty', 'EduPage returned no data for any day (' + Object.keys(failedDays).length + ' failed).');
  }

  const model = buildTimetableModel(session.dbi, days);
  const snapshot = snapshotModel(model);
  const cache = {
    ok: true,
    periods: model.periods,
    days: model.days,
    weeks: { w1: win.w1From, w2: win.w2From },
    failedDays,
    updatedAt: Date.now(),
    changedAt: previous && previous.snapshot === snapshot ? previous.changedAt : Date.now(),
    snapshot,
    diag: {
      periodSource: model.inferred ? 'inferred' : 'edupage',
      periodCount: model.periods.length,
      dbiKeys: Object.keys(session.dbi || {}).slice(0, 40),
      rawCounts: Object.assign({}, w1.rawCounts, w2.rawCounts)
    }
  };
  const readJson = async (k) => { try { return JSON.parse((await env.PUSH_KV.get(k)) || 'null'); } catch (e) { return null; } };
  const prevMsgs = await readJson(msgsKey(id)), prevGrades = await readJson(gradesKey(id));
  let msgsNow = null, gradesNow = null;
  try {
    const m = await fetchMessages(session, acct.tz || DEFAULT_TZ);
    cache.diag.messages = m.diag;
    msgsNow = { updatedAt: Date.now(), messages: m.messages, homework: m.homework, tests: m.tests };
    await env.PUSH_KV.put(msgsKey(id), JSON.stringify(msgsNow));
  } catch (e) { cache.diag.messages = { error: String((e && e.message) || e).slice(0, 120) }; }
  try {
    const grades = await fetchGrades(session);
    cache.diag.grades = { count: grades.length };
    gradesNow = { updatedAt: Date.now(), grades };
    await env.PUSH_KV.put(gradesKey(id), JSON.stringify(gradesNow));
  } catch (e) { cache.diag.grades = { error: String((e && e.message) || e).slice(0, 120) }; }
  await env.PUSH_KV.put(cacheKey(id), JSON.stringify(cache));
  try { await alertsAfterSync(env, id, acct, { prevCache: previous, cache, prevMsgs, msgs: msgsNow, prevGrades, grades: gradesNow }); } catch (e) { /* alerts never break a sync */ }
  return { cache, changed: !!previous && previous.snapshot !== snapshot };
}

/* ---------- 1.82: alerts from EduPage ----------
   After every sync the relay compares what it had with what EduPage says now: lessons that are cancelled,
   moved or replaced today and tomorrow, new grades and new messages. Each goes to the account's devices once,
   in the app's language, except what the person switched off; inside their quiet hours it waits until they end.
   The evening digest ("Tomorrow · Friday 12.12.") goes at the time and on the days they chose. */
const alertPrefsKey = (id) => 'alertprefs:' + id;
const alertQueueKey = (id) => 'alertq:' + id;
const alertDigestKey = (id) => 'alertdig:' + id;
const ALERT_DEFAULTS = { subs: true, grades: true, messages: false, tests: true, digest: true, digestAt: '19:00', digestDays: [0, 1, 2, 3, 4], quiet: true, quietFrom: '22:00', quietTo: '06:30', lang: 'sk' };
const alertHHMM = (v, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return m && +m[1] < 24 && +m[2] < 60 ? String(+m[1]).padStart(2, '0') + ':' + m[2] : d; };
const minOf = (v) => { const m = /^(\d{2}):(\d{2})$/.exec(v); return m ? +m[1] * 60 + +m[2] : 0; };
export function cleanAlertPrefs(b) {
  const o = Object.assign({}, ALERT_DEFAULTS);
  for (const k of ['subs', 'grades', 'messages', 'tests', 'digest', 'quiet']) if (b && typeof b[k] === 'boolean') o[k] = b[k];
  o.digestAt = alertHHMM(b && b.digestAt, ALERT_DEFAULTS.digestAt);
  o.quietFrom = alertHHMM(b && b.quietFrom, ALERT_DEFAULTS.quietFrom);
  o.quietTo = alertHHMM(b && b.quietTo, ALERT_DEFAULTS.quietTo);
  if (b && Array.isArray(b.digestDays)) o.digestDays = Array.from(new Set(b.digestDays.map(Number).filter(n => n >= 0 && n <= 6))).sort();
  o.lang = b && b.lang === 'en' ? 'en' : 'sk';
  return o;
}
async function loadAlertPrefs(env, id) { try { const r = await env.PUSH_KV.get(alertPrefsKey(id)); return r ? cleanAlertPrefs(JSON.parse(r)) : null; } catch (e) { return null; } }
async function handlePushPrefs(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  if (request.method === 'GET') return withCors(json({ ok: true, prefs: (await loadAlertPrefs(env, auth.id)) || ALERT_DEFAULTS }, 200));
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const prefs = cleanAlertPrefs(body || {});
  await env.PUSH_KV.put(alertPrefsKey(auth.id), JSON.stringify(prefs));
  return withCors(json({ ok: true, prefs }, 200));
}
const ALERT_TEXT = {
  sk: { days: ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'], subs: 'Suplovanie', grade: 'Nová známka', msg: 'Správa', tomorrow: 'Zajtra', today: 'dnes',
    off: (s, p, d) => s + ' ' + p + '. hodina odpadá · ' + d, swap: (s, o, p, d) => p + '. hodina: ' + s + ' namiesto ' + o + ' · ' + d, room: (s, p, r, d) => s + ' ' + p + '. hodina v ' + r + ' · ' + d,
    added: (s, p, d) => 'Nová hodina: ' + s + ' ' + p + '. hodina · ' + d, lessons: n => n + ' ' + (n === 1 ? 'hodina' : n >= 2 && n <= 4 ? 'hodiny' : 'hodín'), test: 'Test', hw: 'Úloha' },
  en: { days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], subs: 'Substitution', grade: 'New grade', msg: 'Message', tomorrow: 'Tomorrow', today: 'today',
    off: (s, p, d) => s + ' period ' + p + ' is cancelled · ' + d, swap: (s, o, p, d) => 'Period ' + p + ': ' + s + ' instead of ' + o + ' · ' + d, room: (s, p, r, d) => s + ' period ' + p + ' in ' + r + ' · ' + d,
    added: (s, p, d) => 'Extra lesson: ' + s + ' period ' + p + ' · ' + d, lessons: n => n + (n === 1 ? ' lesson' : ' lessons'), test: 'Test', hw: 'Homework' }
};
function alertDayIso(now, tz, plus) { return tzParts(now + plus * 86400000, tz).date; }
function alertWeekday(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }
/* what changed in today's and tomorrow's lessons, as short lines */
export function timetableAlerts(prevDays, nextDays, periods, isos, lang, todayIso) {
  const L = ALERT_TEXT[lang] || ALERT_TEXT.sk, out = [];
  const nm = l => l.short || l.subject || '?';
  const num = p => (periods && periods[p] && periods[p].num !== undefined && periods[p].num !== '' ? periods[p].num : p + 1);
  for (const iso of isos) {
    if (!prevDays || !prevDays[iso] || !nextDays || !nextDays[iso]) continue;
    const day = iso === todayIso ? L.today : L.days[alertWeekday(iso)];
    const byP = list => { const m = new Map(); for (const l of list) if (!m.has(l.periodIdx)) m.set(l.periodIdx, l); return m; };
    const a = byP(prevDays[iso]), b = byP(nextDays[iso]);
    const ps = Array.from(new Set(Array.from(a.keys()).concat(Array.from(b.keys())))).sort((x, y) => x - y);
    for (const p of ps) {
      const x = a.get(p), y = b.get(p);
      if (x && !x.cancelled && (!y || y.cancelled)) out.push({ key: iso + ':' + p + ':off:' + nm(x), text: L.off(nm(x), num(p), day) });
      else if (x && y && !x.cancelled && !y.cancelled && nm(x) !== nm(y)) out.push({ key: iso + ':' + p + ':swap:' + nm(y), text: L.swap(nm(y), nm(x), num(p), day) });
      else if (x && y && !y.cancelled && nm(x) === nm(y) && y.room && x.room && x.room !== y.room) out.push({ key: iso + ':' + p + ':room:' + y.room, text: L.room(nm(y), num(p), y.room, day) });
      else if (!x && y && !y.cancelled) out.push({ key: iso + ':' + p + ':add:' + nm(y), text: L.added(nm(y), num(p), day) });
    }
  }
  return out;
}
function alertInQuiet(prefs, now, tz) {
  if (!prefs.quiet) return false;
  const t = tzParts(now, tz), m = t.h * 60 + t.mi, a = minOf(prefs.quietFrom), b = minOf(prefs.quietTo);
  return a === b ? false : a < b ? m >= a && m < b : m >= a || m < b;
}
async function alertSend(env, id, acct, prefs, items) {
  if (!items.length) return;
  const tz = acct.tz || DEFAULT_TZ, now = Date.now();
  if (alertInQuiet(prefs, now, tz)) {
    const q = JSON.parse((await env.PUSH_KV.get(alertQueueKey(id))) || '[]').concat(items).slice(-20);
    await env.PUSH_KV.put(alertQueueKey(id), JSON.stringify(q));
    return;
  }
  const group = await loadGroup(env, id);
  if (!group.subscriptions.length) return;
  for (const it of items.slice(0, 6)) await sendToAll(env, group.subscriptions, it);
}
export async function alertsAfterSync(env, id, acct, d) {
  const prefs = await loadAlertPrefs(env, id); if (!prefs) return;
  const L = ALERT_TEXT[prefs.lang], tz = acct.tz || DEFAULT_TZ, now = Date.now(), items = [];
  if (prefs.subs && d.prevCache && d.cache) {
    const todayIso = alertDayIso(now, tz, 0);
    for (const a of timetableAlerts(d.prevCache.days, d.cache.days, d.cache.periods, [todayIso, alertDayIso(now, tz, 1)], prefs.lang, todayIso)) items.push({ title: L.subs, body: a.text, tag: 'subs-' + a.key });
  }
  if (prefs.grades && d.prevGrades && d.grades) {
    const seen = new Set((d.prevGrades.grades || []).map(g => g.id));
    for (const g of d.grades.grades || []) if (!seen.has(g.id)) items.push({ title: L.grade + ': ' + (g.short || g.subject || '') + ' ' + (g.value || ''), body: g.title || '', tag: 'grade-' + g.id });
  }
  if (prefs.messages && d.prevMsgs && d.msgs) {
    const seen = new Set((d.prevMsgs.messages || []).map(m => m.id));
    for (const m of d.msgs.messages || []) if (!seen.has(m.id)) items.push({ title: L.msg + (m.from ? ' · ' + m.from : ''), body: String(m.text || '').slice(0, 140), tag: 'msg-' + m.id });
  }
  await alertSend(env, id, acct, prefs, items);
}
/* every cron tick: alerts held back by quiet hours, and the evening digest */
async function alertsTick(env) {
  const now = Date.now();
  let cursor;
  do {
    const listed = await env.PUSH_KV.list({ prefix: 'alertprefs:', cursor });
    for (const key of listed.keys) {
      const id = key.name.slice('alertprefs:'.length);
      const prefs = await loadAlertPrefs(env, id); if (!prefs) continue;
      const acct = await loadAcct(env, id); if (!acct) continue;
      const tz = acct.tz || DEFAULT_TZ;
      if (!alertInQuiet(prefs, now, tz)) {
        const q = JSON.parse((await env.PUSH_KV.get(alertQueueKey(id))) || '[]');
        if (q.length) { await env.PUSH_KV.delete(alertQueueKey(id)); await alertSend(env, id, acct, prefs, q); }
      }
      if (prefs.digest) {
        const t = tzParts(now, tz), m = t.h * 60 + t.mi, at = minOf(prefs.digestAt);
        const wd = alertWeekday(t.date);
        if (m >= at && m < at + 30 && prefs.digestDays.indexOf(wd) !== -1 && (await env.PUSH_KV.get(alertDigestKey(id))) !== t.date) {
          await env.PUSH_KV.put(alertDigestKey(id), t.date, { expirationTtl: 3 * 86400 });
          const dg = await buildDigest(env, id, prefs, tz, now);
          if (dg) { const group = await loadGroup(env, id); if (group.subscriptions.length) await sendToAll(env, group.subscriptions, dg); }
        }
      }
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}
export async function buildDigest(env, id, prefs, tz, now) {
  const L = ALERT_TEXT[prefs.lang], iso = alertDayIso(now, tz, 1);
  const cache = await loadCache(env, id);
  let msgs = null; try { msgs = JSON.parse((await env.PUSH_KV.get(msgsKey(id))) || 'null'); } catch (e) {}
  const lessons = (cache && cache.days && cache.days[iso]) || [];
  const live = lessons.filter(l => !l.cancelled), off = lessons.filter(l => l.cancelled);
  const tests = prefs.tests && msgs ? (msgs.tests || []).filter(t => String(t.date || '').slice(0, 10) === iso) : [];
  const hw = prefs.tests && msgs ? (msgs.homework || []).filter(h => !h.done && String(h.due || '').slice(0, 10) === iso) : [];
  if (!live.length && !tests.length && !hw.length) return null;
  const d = new Date(iso + 'T12:00:00Z'), bits = [];
  if (live.length) bits.push(L.lessons(live.length) + ' · ' + (live[0].start || '') + '–' + (live[live.length - 1].end || ''));
  tests.forEach(t => bits.push(L.test + ' ' + (t.subject || t.title || '')));
  off.forEach(l => bits.push(ALERT_TEXT[prefs.lang].off(l.short || l.subject || '?', l.periodIdx + 1, L.days[d.getUTCDay()]).split(' · ')[0]));
  hw.slice(0, 3).forEach(h => bits.push(L.hw + ' ' + (h.subject || h.title || '')));
  return { title: L.tomorrow + ' · ' + L.days[d.getUTCDay()] + ' ' + d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.', body: bits.join(' · ').slice(0, 220), tag: 'digest-' + iso };
}

async function refreshAccount(env, id, acct) {
  const session = await eduSession(env, acct, id);
  const out = await syncWithSession(env, id, acct, session);
  let dirty = false;
  if (acct.needsRelogin) { delete acct.needsRelogin; dirty = true; }
  if (acct.encSession && session.fromSession) { acct.encSession = await encryptCredential(env, JSON.stringify(Array.from(session.jar.cookies.entries()))); dirty = true; }
  if (dirty) await patchAcct(env, id, acct, (cur) => { delete cur.needsRelogin; if (acct.encSession && session.fromSession) cur.encSession = acct.encSession; });
  return out;
}
/* a signed-in EduPage session for a stored account: the password (or the
   one-tap key EduPage gave a QR sign-in), else the EduPage session the QR
   sign-in left behind, while EduPage keeps it alive */
/* 2.0.2: the relay used to log in to EduPage with the saved password on every lunch view, file and
   refresh, and kept doing so when EduPage refused the password. EduPage then locked people's accounts,
   also on its own website. Now:
   - a signed-in EduPage session is kept (encrypted) for 20 minutes and reused, so most requests do
     not log in at all;
   - a password EduPage refused is never tried again until the person signs in again in Orbit;
   - after a captcha or an unclear refusal automatic logins pause for a while. */
const EDU_SESS_TTL = 12 * 3600; /* reused while EduPage keeps it alive (checked on every use, no login) */
/* hard limits, whatever calls in: never two password logins for one account within 15 minutes and at
   most 6 a day. Past that Orbit shows the saved data. A person can always sign in again themselves. */
const EDU_LOGIN_GAP = 15 * 60, EDU_LOGINS_PER_DAY = 6;
const eduLastKey = (id) => 'edulast:' + id;
const eduDayKey = (id) => 'edulog:' + id + ':' + new Date().toISOString().slice(0, 10);
async function eduLoginBudget(env, id) {
  if (!id) return '';
  if (await env.PUSH_KV.get(eduLastKey(id))) return 'gap';
  return (parseInt((await env.PUSH_KV.get(eduDayKey(id))) || '0', 10) || 0) >= EDU_LOGINS_PER_DAY ? 'day' : '';
}
async function eduLoginSpend(env, id) {
  if (!id) return;
  try {
    await env.PUSH_KV.put(eduLastKey(id), '1', { expirationTtl: EDU_LOGIN_GAP });
    const n = (parseInt((await env.PUSH_KV.get(eduDayKey(id))) || '0', 10) || 0) + 1;
    await env.PUSH_KV.put(eduDayKey(id), String(n), { expirationTtl: 2 * 86400 });
  } catch (e) {}
}
const eduSessKey = (id) => 'edusess:' + id;
const eduFailKey = (id) => 'edufail:' + id;
const EDU_FAIL_TTL = { 'bad-credentials': 12 * 3600, 'captcha-required': 6 * 3600, 'two-factor-required': 12 * 3600, 'login-unavailable': 1800, 'login-rejected': 1800 };
async function saveEduSess(env, id, s) {
  if (!id || !s || !s.jar || !credKeySecret(env)) return;
  try { await env.PUSH_KV.put(eduSessKey(id), JSON.stringify(await encryptCredential(env, JSON.stringify(Array.from(s.jar.cookies.entries())))), { expirationTtl: EDU_SESS_TTL }); } catch (e) {}
}
async function reuseEduSess(env, id, subdomain) {
  if (!id) return null;
  let raw = null; try { raw = await env.PUSH_KV.get(eduSessKey(id)); } catch (e) {}
  if (!raw) return null;
  try {
    const jar = new CookieJar(); jar.cookies = new Map(JSON.parse(await decryptCredential(env, JSON.parse(raw))));
    const base = 'https://' + subdomain + '.edupage.org';
    const res = await jarFetch(jar, base + '/user/');
    const landing = await followRedirects(jar, res, base + '/user/');
    const s = parseUserhome(jar, base, await landing.text()); s.reused = true; return s;
  } catch (e) { try { await env.PUSH_KV.delete(eduSessKey(id)); } catch (e2) {} return null; }
}
async function eduSession(env, acct, id) {
  const again = await reuseEduSess(env, id, acct.subdomain);
  if (again) return again;
  if (acct.encPassword) {
    if (typeof acct.needsRelogin === 'number' && !acct.encSession) throw new StepError('bad-credentials', 'EduPage refused the saved password. Sign in to EduPage again in Orbit.');
    let paused = null; if (id) { try { paused = await env.PUSH_KV.get(eduFailKey(id)); } catch (e) {} }
    if (paused && !acct.encSession) throw new StepError(paused === 'bad-credentials' ? 'bad-credentials' : 'login-paused', paused === 'bad-credentials' ? 'EduPage refused the saved password. Sign in to EduPage again in Orbit.' : 'EduPage did not accept the last sign-in, so Orbit waits a while before trying again.');
    const budget = paused ? '' : await eduLoginBudget(env, id);
    if (budget && !acct.encSession) throw new StepError('login-budget', budget === 'gap' ? 'Orbit signed in to EduPage a moment ago and waits a little before signing in again.' : 'Orbit already signed in to EduPage several times today and shows the saved data until tomorrow.');
    if (!paused && !budget) {
      await eduLoginSpend(env, id);
      try {
        const password = await decryptCredential(env, acct.encPassword);
        const s = await loginToEdupage({ subdomain: acct.subdomain, username: acct.username, password, edupage: acct.edupageParam || '' });
        await saveEduSess(env, id, s);
        return s;
      } catch (e) {
        const st = e && e.step;
        /* any refusal pauses automatic logins (a blocked account can answer with unusual errors);
           only a network hiccup on our side does not */
        const ttl = EDU_FAIL_TTL[st] || (/^(timeout|offline)$/.test(st || '') ? 0 : 6 * 3600);
        if (id && ttl) { try { await env.PUSH_KV.put(eduFailKey(id), EDU_FAIL_TTL[st] ? st : 'login-rejected', { expirationTtl: ttl }); } catch (e2) {} }
        if (id && st === 'bad-credentials' && !acct.encSession) await patchAcct(env, id, acct, (cur) => { cur.needsRelogin = Date.now(); });
        if (!(acct.encSession && st === 'bad-credentials')) throw e;
      }
    }
  }
  if (acct.encSession) {
    const jar = new CookieJar();
    try { jar.cookies = new Map(JSON.parse(await decryptCredential(env, acct.encSession))); } catch (e) {}
    const base = 'https://' + acct.subdomain + '.edupage.org';
    const res = await jarFetch(jar, base + '/user/');
    const landing = await followRedirects(jar, res, base + '/user/');
    try { const s = parseUserhome(jar, base, await landing.text()); s.fromSession = true; return s; }
    catch (e) { throw new StepError('session-ended', 'The EduPage sign-in from the QR code has ended. Scan a new QR code.'); }
  }
  throw new StepError('bad-credentials', 'EduPage rejected the username/password.');
}

function publicCache(cache) {
  if (!cache) return { ok: true, pending: true };
  const { snapshot, ...rest } = cache;
  return rest;
}

async function handleAuthLogin(request, env, ctx) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, step: 'request-body', error: 'Invalid JSON body' }, 400)); }
  const subdomain = String((body && body.subdomain) || '').trim().toLowerCase();
  const username = String((body && body.username) || '').trim();
  const password = String((body && body.password) || '');
  if (!/^[a-z0-9-]{1,60}$/.test(subdomain) || !username || !password) {
    return withCors(json({ ok: false, step: 'request-fields', error: 'Enter your school subdomain, username and password.' }, 400));
  }
  const tz = body && validTimeZone(body.tz) ? body.tz : DEFAULT_TZ;
  const label = String((body && body.label) || '').slice(0, 40);

  const id = await eduAcctId(subdomain, username);
  let session;
  try { session = await guardedLogin(env, id, { subdomain, username, password }); }
  catch (e) {
    if (e && e.step === 'login-wait') return withCors(json({ ok: false, step: e.step, error: e.message }, 429));
    throw e;
  }
  try { await env.PUSH_KV.delete(eduFailKey(id)); await env.PUSH_KV.delete(loginTryKey(id)); } catch (e) {}
  await saveEduSess(env, id, session);
  const secret = await mintSecret(env, id);

  const prev = (await loadAcct(env, id)) || { devices: [] };
  const devices = (prev.devices || []).concat([{ h: await sha256Hex(secret), label, createdAt: Date.now() }]).slice(-MAX_DEVICES);
  const acct = {
    subdomain, username, tz,
    encPassword: await encryptCredential(env, password),
    devices,
    updatedAt: Date.now()
  };
  await saveAcct(env, id, acct);
  if (ctx && ctx.waitUntil) ctx.waitUntil(syncWithSession(env, id, acct, session).catch(() => {}));
  return withCors(json({ ok: true, token: id + '.' + secret, accountId: id, subdomain, username }, 200));
}

async function handleAuthMe(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  return withCors(json({ ok: true, subdomain: auth.acct.subdomain, username: auth.acct.username, devices: auth.acct.devices.length }, 200));
}

async function handleAuthLogout(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: true }, 200));
  auth.acct.devices = auth.acct.devices.filter(d => d.h !== auth.hash);
  await revokeToken(env, auth.hash);
  if (auth.acct.devices.length) {
    await saveAcct(env, auth.id, auth.acct);
  } else {
    await env.PUSH_KV.delete(acctKey(auth.id));
    await env.PUSH_KV.delete(cacheKey(auth.id));
    await env.PUSH_KV.delete(msgsKey(auth.id));
    await env.PUSH_KV.delete(gradesKey(auth.id));
  }
  return withCors(json({ ok: true }, 200));
}

async function handleTimetableGet(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  return withCors(json(publicCache(await loadCache(env, auth.id)), 200));
}

/* ---------- Google accounts (profile "database") ----------
   One KV record per person (user:<id>): name, e-mail, profile picture URL and
   hashed device tokens. The browser signs in with Google (which also grants
   Calendar access straight from the browser); this relay only verifies the
   access token really belongs to OUR Google OAuth client, then remembers who
   the person is. Needs the GOOGLE_CLIENT_ID variable (public, not a secret). */
function userKey(id) { return 'user:' + id; }

async function loadUser(env, id) {
  const raw = await env.PUSH_KV.get(userKey(id));
  if (!raw) return null;
  let u; try { u = JSON.parse(raw); } catch (e) { return null; }
  /* 1.99: the e-mail is stored encrypted; in memory it is plain again for the person it belongs to */
  if (u && u.emailEnc && credKeySecret(env)) { try { u.email = await decryptCredential(env, u.emailEnc); } catch (e) { u.email = ''; } }
  return u;
}
/* the only way a user record is written: the e-mail address never reaches storage in the clear */
async function saveUser(env, id, user) {
  const out = Object.assign({}, user);
  if (credKeySecret(env)) {
    if (out.email) { out.emailEnc = await encryptCredential(env, out.email); out.emailIdx = await hmacHex(env, 'email:' + String(out.email).toLowerCase()); }
    else { delete out.emailEnc; delete out.emailIdx; }
    delete out.email;
  }
  await env.PUSH_KV.put(userKey(id), JSON.stringify(out));
}

async function authenticateUser(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+([0-9a-f]{24})\.([A-Za-z0-9_-]{20,})$/.exec(h);
  if (!m) return null;
  const user = await loadUser(env, m[1]);
  const hash = await sha256Hex(m[2]);
  if (user && Array.isArray(user.devices) && user.devices.some(d => d.h === hash)) return { id: m[1], user, hash };
  if (!(await tokenFresh(env, m[1], m[2], hash))) return null;
  if (!user) throw authPending();
  user.devices = (Array.isArray(user.devices) ? user.devices : []).concat([{ h: hash, label: '', createdAt: Date.now() }]).slice(-(MAX_DEVICES + 3));
  return { id: m[1], user, hash };
}

function publicProfile(id, user) {
  return { id, name: user.name || '', email: user.email || '', picture: user.picture || '' };
}

function handleConfig(env) {
  return withCors(json({ ok: true, googleClientId: env.GOOGLE_CLIENT_ID || '', vapidPublicKey: vapidPublicKey(env), features: ['messages', 'google', 'rooms', 'photos', 'profiles', 'apple-calendar', 'friend-sharing'].concat(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? ['gcal-offline'] : []).concat(vapidPublicKey(env) ? ['push'] : []) }, 200));
}

async function handleGoogleLogin(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  if (!env.GOOGLE_CLIENT_ID) return withCors(json({ ok: false, step: 'google-not-configured', error: 'Google sign-in is not set up on this relay yet (GOOGLE_CLIENT_ID is missing).' }, 503));
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, step: 'request-body', error: 'Invalid JSON body' }, 400)); }
  /* with GOOGLE_CLIENT_SECRET the app signs in with Google's code flow: the relay swaps
     the code for tokens and keeps the refresh token (encrypted) so the calendar stays connected */
  let gTokens = null;
  if (body && body.code) {
    gTokens = await googleExchange(env, { code: String(body.code).slice(0, 2048), grant_type: 'authorization_code', redirect_uri: 'postmessage' });
    if (!gTokens.ok) return withCors(json({ ok: false, step: gTokens.step, error: gTokens.error }, gTokens.status));
  }
  const accessToken = gTokens ? gTokens.access_token : String((body && body.accessToken) || '');
  if (accessToken.length < 20 || accessToken.length > 4096) return withCors(json({ ok: false, step: 'request-fields', error: 'Missing Google access token.' }, 400));

  const info = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(accessToken));
  const tokenInfo = info.ok ? await info.json().catch(() => null) : null;
  if (!tokenInfo || (tokenInfo.aud || tokenInfo.azp) !== env.GOOGLE_CLIENT_ID) {
    return withCors(json({ ok: false, step: 'google-token-rejected', error: 'Google did not accept that sign-in.' }, 401));
  }
  const ui = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + accessToken } });
  const profile = ui.ok ? await ui.json().catch(() => null) : null;
  if (!profile || !profile.sub) return withCors(json({ ok: false, step: 'google-profile', error: 'Could not read your Google profile.' }, 502));

  const id = (await sha256Hex('google:' + profile.sub)).slice(0, 24);
  const secret = await mintSecret(env, id);
  const prev = (await loadUser(env, id)) || { devices: [], createdAt: Date.now() };
  const label = String((body && body.label) || '').slice(0, 40);
  const user = {
    sub: profile.sub,
    name: String(profile.name || profile.given_name || (profile.email || '').split('@')[0] || 'Friend').slice(0, 80),
    email: profile.email_verified === false ? '' : String(profile.email || '').slice(0, 120),
    picture: /^https:\/\//.test(profile.picture || '') ? String(profile.picture).slice(0, 300) : '',
    createdAt: prev.createdAt,
    lastSeen: Date.now(),
    devices: (prev.devices || []).concat([{ h: await sha256Hex(secret), label, createdAt: Date.now() }]).slice(-MAX_DEVICES)
  };
  if (prev.gRefresh) user.gRefresh = prev.gRefresh;
  if (gTokens && gTokens.refresh_token) user.gRefresh = await encryptCredential(env, gTokens.refresh_token);
  await saveUser(env, id, user);
  const out = { ok: true, token: id + '.' + secret, profile: publicProfile(id, user), firstTime: !prev.lastSeen };
  if (gTokens) out.google = { accessToken: gTokens.access_token, expiresIn: gTokens.expires_in, scope: gTokens.scope || '', offline: !!user.gRefresh };
  return withCors(json(out, 200));
}

/* Google's token endpoint with this relay's client id and secret */
async function googleExchange(env, params) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return { ok: false, status: 503, step: 'google-offline-off', error: 'Staying signed in to Google is not set up on this relay.' };
  let res;
  try {
    res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: toFormUrlEncoded(Object.assign({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET }, params)) });
  } catch (e) { return { ok: false, status: 502, step: 'google-unreachable', error: 'Could not reach Google.' }; }
  const j = await res.json().catch(() => null);
  if (!res.ok || !j || !j.access_token) {
    const revoked = j && j.error === 'invalid_grant';
    return { ok: false, status: revoked ? 401 : 502, step: revoked ? 'google-offline-revoked' : 'google-exchange', error: revoked ? 'Google access was removed. Sign in to Google again.' : 'Google did not accept the sign-in.' };
  }
  return Object.assign({ ok: true }, j);
}

/* POST /me/google/token: a fresh calendar access token from the stored refresh token.
   POST /me/google/code {code}: links Google for a person already signed in. */
async function handleMeGoogle(request, env, path) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const user = auth.user;
  if (path === '/me/google/code') {
    let body = {}; try { body = await request.json(); } catch (e) {}
    const t = await googleExchange(env, { code: String(body.code || '').slice(0, 2048), grant_type: 'authorization_code', redirect_uri: 'postmessage' });
    if (!t.ok) return withCors(json({ ok: false, step: t.step, error: t.error }, t.status));
    const ui = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + t.access_token } });
    const prof = ui.ok ? await ui.json().catch(() => null) : null;
    if (!prof || prof.sub !== user.sub) return withCors(json({ ok: false, step: 'google-other-account', error: 'That is a different Google account than the one you signed in with.' }, 409));
    if (t.refresh_token) { user.gRefresh = await encryptCredential(env, t.refresh_token); await saveUser(env, auth.id, user); }
    return withCors(json({ ok: true, accessToken: t.access_token, expiresIn: t.expires_in, scope: t.scope || '', offline: !!user.gRefresh }, 200));
  }
  if (!user.gRefresh) return withCors(json({ ok: false, step: 'google-offline-none', error: 'Google is not linked for staying signed in.' }, 409));
  let refresh = '';
  try { refresh = await decryptCredential(env, user.gRefresh); } catch (e) {}
  const t = refresh ? await googleExchange(env, { refresh_token: refresh, grant_type: 'refresh_token' }) : { ok: false, status: 401, step: 'google-offline-revoked', error: 'Sign in to Google again.' };
  if (!t.ok) {
    if (t.step === 'google-offline-revoked') { delete user.gRefresh; await saveUser(env, auth.id, user); }
    return withCors(json({ ok: false, step: t.step, error: t.error }, t.status));
  }
  return withCors(json({ ok: true, accessToken: t.access_token, expiresIn: t.expires_in, scope: t.scope || '' }, 200));
}

async function handleMe(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  auth.user.lastSeen = Date.now();
  await saveUser(env, auth.id, auth.user);
  return withCors(json({ ok: true, profile: publicProfile(auth.id, auth.user) }, 200));
}

async function handleMeLogout(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: true }, 200));
  auth.user.devices = auth.user.devices.filter(d => d.h !== auth.hash);
  await revokeToken(env, auth.hash);
  await saveUser(env, auth.id, auth.user);
  return withCors(json({ ok: true }, 200));
}

/* ---------- Custom profiles ----------
   A person's own profile (name, picture, banner, style picks, About me). The
   text part is small JSON; the picture and banner image are stored apart and
   served as images under a versioned URL, so <img> tags can cache them. Only
   people who know the 24-character id can read a profile, the same id the
   live rooms already share with collaborators. */
const PROF_ID_RE = /^[0-9a-f]{24}$/;
const PROF_AVATAR_MAX = 140000;
const PROF_BANNER_MAX = 420000;
function profKey(id) { return 'uprof:' + id; }
function cleanProfile(p) {
  p = p && typeof p === 'object' ? p : {};
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
  const pick = v => /^[a-z0-9-]{0,24}$/.test(String(v || '')) ? String(v || '') : '';
  const col = v => /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : '';
  const b = p.banner && typeof p.banner === 'object' ? p.banner : {};
  const bk = ['fx', 'color', 'image'].includes(b.k) ? b.k : 'fx';
  return {
    name: s(p.name, 40).trim(), handle: s(p.handle, 32).toLowerCase().replace(/[^a-z0-9._]/g, ''), pronouns: s(p.pronouns, 24), bio: s(p.bio, 300),
    statusText: s(p.statusText, 80),
    theme: [col(Array.isArray(p.theme) && p.theme[0]), col(Array.isArray(p.theme) && p.theme[1])],
    banner: { k: bk, v: bk === 'color' ? col(b.v) : pick(b.v) }, deco: pick(p.deco), effect: pick(p.effect), nameStyle: pick(p.nameStyle),
    badges: (Array.isArray(p.badges) ? p.badges : []).map(pick).filter(Boolean).slice(0, 8)
  };
}
function imageDataUrl(v, max) {
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  return m && v.length <= max ? v : null;
}
const HANDLE_RE = /^[a-z0-9._]{3,32}$/;
function handleKey(h) { return 'handle:' + h; }
async function loadProfile(env, id) { try { return (await env.PUSH_KV.get(profKey(id), 'json')) || null; } catch (e) { return null; } }
function profilePictureFor(id, prof, user) { return prof && prof.av ? '/avatar/' + id + '?v=' + prof.av : (user && user.picture) || ''; }

async function handleMyProfile(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const prev = (await loadProfile(env, auth.id)) || {};
  if (request.method === 'GET') return withCors(json({ ok: true, profile: publicCard(auth.id, prev, auth.user) }, 200));
  if (request.method !== 'PUT') return withCors(json({ ok: false, error: 'Use PUT' }, 405));
  let body;
  try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, step: 'request-body', error: 'Invalid JSON body' }, 400)); }
  const next = Object.assign(cleanProfile(body && body.profile), { av: prev.av || 0, bv: prev.bv || 0, updatedAt: Date.now() });
  if (!body || !body.profile || body.profile.handle === undefined) next.handle = prev.handle || ''; // only change the username when it is sent
  /* usernames are unique: claim the new one before letting go of the old one */
  if (next.handle && next.handle !== prev.handle) {
    if (!HANDLE_RE.test(next.handle)) return withCors(json({ ok: false, step: 'handle', error: 'Usernames are 3 to 32 letters, numbers, dots or underscores.' }, 400));
    const owner = await env.PUSH_KV.get(handleKey(next.handle));
    if (owner && owner !== auth.id) return withCors(json({ ok: false, step: 'handle-taken', error: 'That username is taken. Try another one.' }, 409));
    await env.PUSH_KV.put(handleKey(next.handle), auth.id);
  }
  if (prev.handle && prev.handle !== next.handle) { const o = await env.PUSH_KV.get(handleKey(prev.handle)); if (o === auth.id) await env.PUSH_KV.delete(handleKey(prev.handle)); }
  if (body && body.avatar !== undefined) {
    if (body.avatar === '') { await env.PUSH_KV.delete('uav:' + auth.id); next.av = 0; }
    else { const d = imageDataUrl(body.avatar, PROF_AVATAR_MAX); if (!d) return withCors(json({ ok: false, step: 'avatar', error: 'That picture is too big or not an image.' }, 400)); await env.PUSH_KV.put('uav:' + auth.id, d); next.av = Date.now(); }
  }
  if (body && body.bannerImage !== undefined) {
    if (body.bannerImage === '') { await env.PUSH_KV.delete('uban:' + auth.id); next.bv = 0; }
    else { const d = imageDataUrl(body.bannerImage, PROF_BANNER_MAX); if (!d) return withCors(json({ ok: false, step: 'banner', error: 'That banner is too big or not an image.' }, 400)); await env.PUSH_KV.put('uban:' + auth.id, d); next.bv = Date.now(); }
  }
  await env.PUSH_KV.put(profKey(auth.id), JSON.stringify(next));
  return withCors(json({ ok: true, profile: publicCard(auth.id, next, auth.user) }, 200));
}
function publicCard(id, prof, user) {
  const c = cleanProfile(prof || {});
  c.id = id; c.googleName = (user && user.name) || '';
  c.picture = profilePictureFor(id, prof, user);
  c.bannerImage = prof && prof.bv ? '/banner/' + id + '?v=' + prof.bv : '';
  c.since = (user && user.createdAt) || 0;
  return c;
}
async function handleProfileGet(request, env, path) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const id = path.slice('/profile/'.length);
  if (!PROF_ID_RE.test(id)) return withCors(json({ ok: false, error: 'Bad id' }, 400));
  const user = await loadUser(env, id);
  if (!user) return withCors(json({ ok: false, error: 'No such person' }, 404));
  const prof = await loadProfile(env, id);
  const card = publicCard(id, prof, user);
  return withCors(json({ ok: true, profile: card }, 200));
}
async function handleProfileImage(env, kind, path) {
  const id = path.split('/')[2] || '';
  if (!PROF_ID_RE.test(id)) return new Response('Not found', { status: 404 });
  const d = await env.PUSH_KV.get((kind === 'avatar' ? 'uav:' : 'uban:') + id);
  const m = d && /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/.exec(d);
  if (!m) return new Response('Not found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  const bin = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  return new Response(bin, { headers: { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' } });
}

/* ---------- Friends ----------
   Add someone by their username. A request waits until they accept; then
   either of you can invite the other straight into a live notebook. The
   invitation waits in their friends list until they join or dismiss it. */
function friendsKey(id) { return 'friends:' + id; }
async function loadFriends(env, id) {
  const f = (await env.PUSH_KV.get(friendsKey(id), 'json').catch(() => null)) || {};
  return { f: Array.isArray(f.f) ? f.f : [], in: Array.isArray(f.in) ? f.in : [], out: Array.isArray(f.out) ? f.out : [], inv: Array.isArray(f.inv) ? f.inv : [] };
}
async function saveFriends(env, id, f) { await env.PUSH_KV.put(friendsKey(id), JSON.stringify({ f: f.f.slice(0, 300), in: f.in.slice(-100), out: f.out.slice(-100), inv: f.inv.slice(-80) })); }
async function personCard(env, id) {
  const user = await loadUser(env, id);
  if (!user) return null;
  const prof = await loadProfile(env, id);
  const c = cleanProfile(prof || {});
  return { id, name: c.name || user.name || 'Friend', handle: c.handle, picture: profilePictureFor(id, prof, user), deco: c.deco, statusText: c.statusText };
}
async function handleFriends(request, env, path) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const me = auth.id;
  if (path === '/users/find') {
    const h = String(new URL(request.url).searchParams.get('u') || '').trim().toLowerCase().replace(/^@/, '');
    if (!HANDLE_RE.test(h)) return withCors(json({ ok: false, step: 'not-found', error: 'No one has that username.' }, 404));
    const id = await env.PUSH_KV.get(handleKey(h));
    const card = id ? await personCard(env, id) : null;
    if (!card) return withCors(json({ ok: false, step: 'not-found', error: 'No one has that username.' }, 404));
    return withCors(json({ ok: true, user: card }, 200));
  }
  const mine = await loadFriends(env, me);
  if (path === '/friends' && request.method === 'GET') {
    const cards = async list => (await Promise.all(list.map(id => personCard(env, id)))).filter(Boolean);
    const invFrom = await Promise.all(mine.inv.map(async v => Object.assign({}, v, { who: await personCard(env, v.from) })));
    return withCors(json({ ok: true, friends: await cards(mine.f), incoming: await cards(mine.in.map(x => x.from)), outgoing: await cards(mine.out.map(x => x.to)), invites: invFrom.filter(v => v.who) }, 200));
  }
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body = {};
  try { body = await request.json(); } catch (e) {}
  let other = String(body.id || '');
  if (path === '/friends/request') {
    const h = String(body.handle || '').trim().toLowerCase().replace(/^@/, '');
    other = PROF_ID_RE.test(String(body.id || '')) ? String(body.id) : HANDLE_RE.test(h) ? (await env.PUSH_KV.get(handleKey(h))) || '' : '';
    if (!other || !(await loadUser(env, other))) return withCors(json({ ok: false, step: 'not-found', error: 'No one has that username.' }, 404));
    if (other === me) return withCors(json({ ok: false, step: 'self', error: 'That is your own username.' }, 400));
    const theirs = await loadFriends(env, other);
    if (mine.f.includes(other)) return withCors(json({ ok: true, state: 'friends' }, 200));
    if (mine.in.some(x => x.from === other)) { // they already asked: this accepts
      mine.in = mine.in.filter(x => x.from !== other); theirs.out = theirs.out.filter(x => x.to !== me);
      mine.f.push(other); if (!theirs.f.includes(me)) theirs.f.push(me);
      await saveFriends(env, me, mine); await saveFriends(env, other, theirs);
      return withCors(json({ ok: true, state: 'friends' }, 200));
    }
    if (!mine.out.some(x => x.to === other)) mine.out.push({ to: other, at: Date.now() });
    if (!theirs.in.some(x => x.from === me)) theirs.in.push({ from: me, at: Date.now() });
    await saveFriends(env, me, mine); await saveFriends(env, other, theirs);
    return withCors(json({ ok: true, state: 'sent' }, 200));
  }
  if (path === '/friends/invites/dismiss') {
    const room = String(body.room || '');
    mine.inv = mine.inv.filter(v => v.room !== room);
    await saveFriends(env, me, mine);
    return withCors(json({ ok: true }, 200));
  }
  if (!PROF_ID_RE.test(other)) return withCors(json({ ok: false, error: 'Bad id' }, 400));
  const theirs = await loadFriends(env, other);
  if (path === '/friends/accept') {
    if (!mine.in.some(x => x.from === other)) return withCors(json({ ok: false, error: 'No request from them.' }, 404));
    mine.in = mine.in.filter(x => x.from !== other); theirs.out = theirs.out.filter(x => x.to !== me);
    if (!mine.f.includes(other)) mine.f.push(other); if (!theirs.f.includes(me)) theirs.f.push(me);
  } else if (path === '/friends/decline') {
    mine.in = mine.in.filter(x => x.from !== other); theirs.out = theirs.out.filter(x => x.to !== me);
  } else if (path === '/friends/cancel') {
    mine.out = mine.out.filter(x => x.to !== other); theirs.in = theirs.in.filter(x => x.from !== me);
  } else if (path === '/friends/remove') {
    mine.f = mine.f.filter(x => x !== other); theirs.f = theirs.f.filter(x => x !== me);
    await shareDropBetween(env, me, other); await shareDropBetween(env, other, me);
  } else if (path === '/friends/invite') {
    if (!mine.f.includes(other)) return withCors(json({ ok: false, step: 'not-friends', error: 'You can only invite friends.' }, 403));
    const room = String(body.room || '');
    if (!ROOM_ID_RE.test(room)) return withCors(json({ ok: false, error: 'Bad notebook' }, 400));
    theirs.inv = theirs.inv.filter(v => !(v.room === room && v.from === me));
    theirs.inv.push({ from: me, room, title: String(body.title || 'Notebook').slice(0, 60), at: Date.now() });
    await saveFriends(env, other, theirs);
    return withCors(json({ ok: true }, 200));
  } else return withCors(json({ ok: false, error: 'Not found' }, 404));
  await saveFriends(env, me, mine); await saveFriends(env, other, theirs);
  return withCors(json({ ok: true }, 200));
}

/* Sign out on every device: all device tokens of this account stop working. */
async function handleMeLogoutAll(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  auth.user.devices = [];
  delete auth.user.gRefresh;
  await revokeAll(env, auth.id);
  await saveUser(env, auth.id, auth.user);
  return withCors(json({ ok: true }, 200));
}

/* Delete the account and everything stored for it: synced documents,
   profile, picture, banner, username, friends (also removed from their
   lists), invitations and the sign-in record. Shared notebooks you created
   stay with the people you shared them with until you close them. */
async function handleMeDelete(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  let body = {}; try { body = await request.json(); } catch (e) {}
  if (body.confirm !== 'DELETE') return withCors(json({ ok: false, step: 'confirm', error: 'Confirmation missing.' }, 400));
  await deleteAccountData(env, auth.id, auth.user);
  return withCors(json({ ok: true }, 200));
}

/* everything stored about one person (used by "Delete my account" and by the owner console) */
async function deleteAccountData(env, id, user) {
  const index = await loadSyncIndex(env, id);
  for (const k of Object.keys(index)) await env.PUSH_KV.delete(syncDocKey(id, k));
  await env.PUSH_KV.delete(syncIndexKey(id));
  const prof = await loadProfile(env, id);
  if (prof && prof.handle) { const o = await env.PUSH_KV.get(handleKey(prof.handle)); if (o === id) await env.PUSH_KV.delete(handleKey(prof.handle)); }
  const fr = await loadFriends(env, id);
  for (const f of fr.f) { try { await shareDropBetween(env, id, f); } catch (e) {} }
  await env.PUSH_KV.delete(shwKey(id));
  const others = new Set(fr.f.concat(fr.in.map(x => x.from), fr.out.map(x => x.to)));
  for (const o of others) {
    if (!PROF_ID_RE.test(o)) continue;
    const t = await loadFriends(env, o);
    t.f = t.f.filter(x => x !== id); t.in = t.in.filter(x => x.from !== id); t.out = t.out.filter(x => x.to !== id); t.inv = t.inv.filter(v => v.from !== id);
    await saveFriends(env, o, t);
  }
  const eduId = user && user.eduAccountId;
  if (eduId && /^[0-9a-f]{24}$/.test(eduId)) for (const k of [acctKey(eduId), cacheKey(eduId), msgsKey(eduId), gradesKey(eduId), alertPrefsKey(eduId), alertQueueKey(eduId), alertDigestKey(eduId)]) await env.PUSH_KV.delete(k);
  for (const k of [profKey(id), 'uav:' + id, 'uban:' + id, 'wsnap:' + id, friendsKey(id), acalKey(id), 'consent:' + id, userKey(id)]) await env.PUSH_KV.delete(k);
  userKeyCache.delete(id);
}

/* Public name + picture of other people (for showing collaborators). */
async function handleUsers(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const ids = (new URL(request.url).searchParams.get('ids') || '').split(',').filter(x => /^[0-9a-f]{24}$/.test(x)).slice(0, 30);
  const users = {};
  for (const id of ids) {
    const u = await loadUser(env, id);
    if (u) users[id] = { name: u.name, picture: u.picture };
  }
  return withCors(json({ ok: true, users }, 200));
}

/* ---------- Shared boards: live rooms ----------
   One Durable Object per room. Clients connect over a WebSocket, say hello with
   their sign-in token, receive the whole board once, then exchange small
   per-item operations (last write wins, ordered by the room). The room keeps
   the board so friends can join later or after everyone left. Anyone who holds
   the room link and is signed in can edit -- that is the point of the feature. */
const ROOM_KINDS = new Set(['note', 'sticky', 'line', 'table', 'checklist', 'connections', 'folder', 'image', 'page', 'block']);
const ROOM_MAX_ITEMS = 3000;
const ROOM_MAX_ITEM_BYTES = 60000;
const ROOM_ID_RE = /^[a-z0-9]{16}$/;

async function authenticateTokenString(env, token) {
  const m = /^([0-9a-f]{24})\.([A-Za-z0-9_-]{20,})$/.exec(String(token || ''));
  if (!m) return null;
  const user = await loadUser(env, m[1]);
  if (!user || !Array.isArray(user.devices)) return null;
  const hash = await sha256Hex(m[2]);
  return user.devices.some(d => d.h === hash) ? { id: m[1], user } : null;
}

function colorForId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return 'hsl(' + h + ' 62% 48%)';
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.rate = new Map();
  }

  async meta() { return (await this.ctx.storage.get('meta')) || null; }

  /* what others in the room see of a person: their own profile name, picture and style picks */
  peerLook(id, prof, user) {
    const c = cleanProfile(prof || {});
    return { name: (c.name || (user && user.name) || 'Friend').slice(0, 40), picture: profilePictureFor(id, prof, user).slice(0, 300), deco: c.deco, ns: c.nameStyle };
  }

  peers() {
    const out = {};
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a && a.id && !a.bg) out[a.id] = { name: a.name, picture: a.picture, color: a.color, deco: a.deco || '', ns: a.ns || '' };
    }
    return out;
  }

  broadcast(obj, except) {
    const text = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || !a.id || ws === except) continue;
      try { ws.send(text); } catch (e) {}
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const m0 = await this.meta();
    if (m0 && !isNew(m0)) {
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(JSON.stringify({ t: 'closed' })); ws.close(1000, 'closed'); } catch (e) {} }
      await this.ctx.storage.deleteAll();
    }
    if (url.pathname === '/init' && request.method === 'POST') {
      if (await this.meta()) return new Response(JSON.stringify({ ok: false }), { status: 409 });
      const b = await request.json();
      await this.ctx.storage.put('meta', { title: String(b.title || 'Shared board').slice(0, 60), owner: b.owner, ownerName: String(b.ownerName || '').slice(0, 80), createdAt: Date.now(), g: APP_GEN });
      return new Response(JSON.stringify({ ok: true }));
    }
    if (url.pathname === '/info') {
      const m = await this.meta();
      return new Response(JSON.stringify(m ? { ok: true, title: m.title, ownerName: m.ownerName, owner: m.owner, locked: !!m.locked } : { ok: false }), { status: m ? 200 : 404 });
    }
    /* who may open this notebook: the owner, plus friends with 'edit' or 'view'.
       Once a notebook has an access list, nobody else can join it. */
    if (url.pathname === '/acl' && request.method === 'POST') {
      const b = await request.json();
      const m = await this.meta();
      if (!m || m.owner !== b.by) return new Response(JSON.stringify({ ok: false }), { status: 403 });
      m.acl = m.acl || {}; m.locked = true;
      if (b.title) m.title = String(b.title).slice(0, 60);
      const set = b.batch && typeof b.batch === 'object' ? b.batch : { [b.friend]: b.perm };
      const now = {};
      for (const [friend, p] of Object.entries(set)) {
        if (!/^[0-9a-f]{24}$/.test(friend)) continue;
        const perm = p === 'edit' || p === 'view' ? p : null;
        if (perm) m.acl[friend] = perm; else delete m.acl[friend];
        now[friend] = perm;
      }
      await this.ctx.storage.put('meta', m);
      for (const ws of this.ctx.getWebSockets()) {
        const a = ws.deserializeAttachment();
        if (!a || !(a.id in now)) continue;
        const perm = now[a.id];
        if (!perm) { try { ws.send(JSON.stringify({ t: 'closed', reason: 'revoked' })); ws.close(1000, 'revoked'); } catch (e) {} continue; }
        a.perm = perm; ws.serializeAttachment(a);
        try { ws.send(JSON.stringify({ t: 'perm', perm })); } catch (e) {}
      }
      return new Response(JSON.stringify({ ok: true }));
    }
    if (url.pathname === '/close' && request.method === 'POST') {
      const b = await request.json();
      const m = await this.meta();
      if (!m || m.owner !== b.by) return new Response(JSON.stringify({ ok: false }), { status: 403 });
      this.broadcast({ t: 'closed' });
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(1000, 'closed'); } catch (e) {} }
      await this.ctx.storage.deleteAll();
      return new Response(JSON.stringify({ ok: true }));
    }
    if (request.headers.get('Upgrade') === 'websocket') {
      if (!(await this.meta())) return new Response('No such room', { status: 404 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 120000) return;
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    const me = ws.deserializeAttachment();

    if (msg.t === 'hello') {
      const auth = await authenticateTokenString(this.env, msg.token);
      const meta = await this.meta();
      if (!auth || !meta) { try { ws.send(JSON.stringify({ t: 'error', error: auth ? 'room-not-found' : 'unauthorized' })); ws.close(1008, 'unauthorized'); } catch (e) {} return; }
      const isOwner = meta.owner === auth.id;
      const perm = isOwner ? 'owner' : meta.locked ? ((meta.acl || {})[auth.id] || '') : 'edit';
      if (!perm) { try { ws.send(JSON.stringify({ t: 'error', error: 'no-access' })); ws.close(1008, 'no-access'); } catch (e) {} return; }
      // one connection per device is fine; the same person may have several
      const prof = await loadProfile(this.env, auth.id);
      /* bg: a notebook kept in sync in the background. It gets every change but
         is not shown as someone in the room (nobody is looking at it). */
      const att = Object.assign({ id: auth.id, color: colorForId(auth.id), c: crypto.randomUUID().slice(0, 8), bg: msg.bg === true, perm }, this.peerLook(auth.id, prof, auth.user));
      ws.serializeAttachment(att);
      const items = {};
      const stored = await this.ctx.storage.list({ prefix: 'i:' });
      for (const [k, v] of stored) items[k.slice(2)] = v;
      ws.send(JSON.stringify({ t: 'welcome', you: { id: att.id, c: att.c, name: att.name, picture: att.picture, color: att.color, deco: att.deco, ns: att.ns }, title: meta.title, owner: meta.owner, perm, peers: this.peers(), items }));
      if (!att.bg) this.broadcast({ t: 'peers', peers: this.peers() }, ws);
      return;
    }
    if (!me || !me.id) return;

    if (msg.t === 'cur') {
      const x = Number(msg.x), y = Number(msg.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const out = { t: 'cur', by: me.id, c: me.c, x, y };
        /* notebook pages: the block under the mouse + the spot inside it (0..1) */
        if (typeof msg.b === 'string' && msg.b.length <= 40 && /^[\w-]+$/.test(msg.b)) {
          const fx = Number(msg.fx), fy = Number(msg.fy);
          if (Number.isFinite(fx) && Number.isFinite(fy)) { out.b = msg.b; out.fx = Math.min(1, Math.max(0, fx)); out.fy = Math.min(1, Math.max(0, fy)); }
        }
        this.broadcast(out, ws);
      }
      return;
    }
    if (msg.t === 'ping') { try { ws.send('{"t":"pong"}'); } catch (e) {} return; }
    if (msg.t === 'profile') {
      const user = await loadUser(this.env, me.id), prof = await loadProfile(this.env, me.id);
      if (!user) return;
      ws.serializeAttachment(Object.assign({}, me, this.peerLook(me.id, prof, user)));
      this.broadcast({ t: 'peers', peers: this.peers() });
      return;
    }
    /* 1.80: which photo someone has open (a ring for the others) */
    if (msg.t === 'view') {
      const b = typeof msg.b === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(msg.b) ? msg.b : '';
      const i = typeof msg.i === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(msg.i) ? msg.i : '';
      this.broadcast({ t: 'view', by: me.id, c: me.c, b, i }, ws);
      return;
    }
    if (msg.t === 'focus') {
      const b = typeof msg.b === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(msg.b) ? msg.b : '';
      this.broadcast({ t: 'focus', by: me.id, c: me.c, b }, ws);
      return;
    }

    if (msg.t === 'ops' && Array.isArray(msg.ops)) {
      if (me.perm === 'view') { try { ws.send(JSON.stringify({ t: 'error', error: 'read-only' })); } catch (e) {} return; }
      const now = Date.now();
      const r = this.rate.get(me.c) || { at: now, n: 0 };
      if (now - r.at > 1000) { r.at = now; r.n = 0; }
      r.n += msg.ops.length;
      this.rate.set(me.c, r);
      if (r.n > 400) return;
      const applied = [], refused = [];
      const meta = await this.meta();
      const isOwner = !!(meta && meta.owner === me.id);
      const batchIds = new Set();
      for (const op of msg.ops) if (op && op.d && Array.isArray(op.d.photos)) for (const ph of op.d.photos) if (ph && ph.id) batchIds.add(ph.id);
      for (const op of msg.ops.slice(0, 250)) {
        if (!op || typeof op.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(op.id)) continue;
        const key = 'i:' + op.id;
        if (op.d === null) {
          if (!isOwner) {
            const was = await this.ctx.storage.get(key);
            if (was && (was.k === 'folder' || (was.d && Array.isArray(was.d.photos) && was.d.photos.length))) { refused.push({ id: op.id, k: was.k, d: was.d, v: was.v }); continue; }
          }
          await this.ctx.storage.delete(key);
          applied.push({ id: op.id, d: null, v: now });
          continue;
        }
        if (!ROOM_KINDS.has(op.k) || typeof op.d !== 'object') continue;
        if (JSON.stringify(op.d).length > ROOM_MAX_ITEM_BYTES) continue;
        const prev = await this.ctx.storage.get(key);
        if (!isOwner && prev && prev.d && Array.isArray(prev.d.photos) && !folderKeepsPhotos(prev.d, op.d, batchIds)) { refused.push({ id: op.id, k: prev.k, d: prev.d, v: prev.v }); continue; }
        if (!prev) {
          const count = (await this.ctx.storage.list({ prefix: 'i:', limit: ROOM_MAX_ITEMS + 1 })).size;
          if (count >= ROOM_MAX_ITEMS) continue;
        }
        const v = Math.max(now, prev ? prev.v + 1 : 0);
        await this.ctx.storage.put(key, { k: op.k, d: op.d, v });
        applied.push({ id: op.id, k: op.k, d: op.d, v });
      }
      if (refused.length) { try { ws.send(JSON.stringify({ t: 'ops', by: '', c: '', refused: true, ops: refused })); } catch (e) {} }
      if (applied.length) {
        this.broadcast({ t: 'ops', by: me.id, c: me.c, ops: applied }, ws);
        try { ws.send(JSON.stringify({ t: 'ack', ids: applied.map(a => a.id) })); } catch (e) {}
      }
    }
  }

  async webSocketClose(ws) {
    let quiet = false; try { const a = ws.deserializeAttachment(); quiet = !!(a && a.bg); } catch (e) {}
    try { ws.close(); } catch (e) {}
    if (!quiet) this.broadcast({ t: 'peers', peers: this.peers() });
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}

/* ---------- Photos for board folders ----------
   Learning-material photos live in a SQLite Durable Object, spread over 32
   shards by photo id. The client shrinks each photo (about 1600 px, under
   1.5 MB) and makes a small thumbnail, and picks the id itself so it can work
   offline and upload later. Photos are read by any signed-in Orbit user
   who has the id (ids are random and only appear on boards you can see);
   a photo can be deleted by whoever uploaded it, or by the owner of the shared
   board it was uploaded to. */
/* A visitor may add, rename and move photos (a move is one batch that takes a
   photo out of one folder and puts it in another), but not remove them. */
export function folderKeepsPhotos(prev, next, batchIds) {
  const ids = new Set(((next && next.photos) || []).map(p => p && p.id));
  return ((prev && prev.photos) || []).every(p => !p || ids.has(p.id) || (batchIds && batchIds.has(p.id)));
}
const PHOTO_ID_RE = /^[A-Za-z0-9_-]{20,40}$/;
const PHOTO_MAX = 1900 * 1024, MID_MAX = 900 * 1024, THUMB_MAX = 160 * 1024;
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
function vaultStub(env, id) {
  const s = env.PHOTOS.get(env.PHOTOS.idFromName('v' + (id.charCodeAt(0) % 32)));
  return s;
}

export class Vault {
  constructor(ctx) {
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, by TEXT, room TEXT, at INTEGER, type TEXT, full BLOB, thumb BLOB)');
    // each size in its own row: a row may hold at most 2 MB
    this.sql.exec('CREATE TABLE IF NOT EXISTS parts (id TEXT, size TEXT, type TEXT, data BLOB, PRIMARY KEY (id, size))');
    // 1.75: what a 1.75 app uploads is marked; anything unmarked is from before the clean start
    try { this.sql.exec('ALTER TABLE photos ADD COLUMN g INTEGER'); } catch (e) {}
  }
  row(id) { const r = this.sql.exec('SELECT id, by, room, at, type FROM photos WHERE id = ?', id).toArray(); return r[0] || null; }
  async fetch(request) {
    const url = new URL(request.url), id = url.searchParams.get('id') || '';
    if (!this.wiped) {
      this.sql.exec('DELETE FROM parts WHERE id NOT IN (SELECT id FROM photos WHERE g >= ?)', APP_GEN);
      this.sql.exec('DELETE FROM photos WHERE g IS NULL OR g < ?', APP_GEN);
      this.wiped = true;
    }
    if (url.pathname === '/ping') return Response.json({ ok: true, left: this.sql.exec('SELECT COUNT(*) AS n FROM photos').toArray()[0].n });
    if (url.pathname === '/meta') { const r = this.row(id); return Response.json(r ? { ok: true, by: r.by, room: r.room } : { ok: false }, { status: r ? 200 : 404 }); }
    if (url.pathname === '/put' && request.method === 'POST') {
      const by = url.searchParams.get('by'), room = url.searchParams.get('room') || '';
      const r = this.row(id);
      if (r && r.by !== by) return Response.json({ ok: false, error: 'taken' }, { status: 409 });
      const form = await request.formData();
      const full = form.get('full');
      this.sql.exec('INSERT OR REPLACE INTO photos (id, by, room, at, type, full, thumb, g) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)', id, by, room, Date.now(), full.type || 'image/jpeg', APP_GEN);
      for (const size of ['full', 'mid', 'thumb']) {
        const f = form.get(size);
        if (!f || typeof f === 'string') continue;
        this.sql.exec('INSERT OR REPLACE INTO parts (id, size, type, data) VALUES (?, ?, ?, ?)', id, size, f.type || 'image/jpeg', new Uint8Array(await f.arrayBuffer()));
      }
      return Response.json({ ok: true });
    }
    if (url.pathname === '/get') {
      const want = url.searchParams.get('size');
      const order = want === 'thumb' ? ['thumb', 'mid', 'full'] : want === 'mid' ? ['mid', 'full'] : ['full'];
      for (const size of order) {
        const p = this.sql.exec('SELECT type, data FROM parts WHERE id = ? AND size = ?', id, size).toArray()[0];
        if (p) return new Response(p.data, { headers: { 'Content-Type': p.type } });
      }
      // photos stored before sizes had their own rows
      const col = want === 'thumb' ? 'COALESCE(thumb, full)' : 'full';
      const r = this.sql.exec('SELECT type, ' + col + ' AS b FROM photos WHERE id = ?', id).toArray()[0];
      if (!r || !r.b) return new Response('Not found', { status: 404 });
      return new Response(r.b, { headers: { 'Content-Type': want === 'thumb' ? 'image/jpeg' : r.type } });
    }
    /* PDFs (1.7): sent in parts of up to 1.9 MB (a row holds at most 2 MB), read back joined */
    if (url.pathname === '/fput' && request.method === 'POST') {
      const by = url.searchParams.get('by'), room = url.searchParams.get('room') || '';
      const part = Number(url.searchParams.get('part')), of = Number(url.searchParams.get('of'));
      const r = this.row(id);
      if (r && r.by !== by) return Response.json({ ok: false, error: 'taken' }, { status: 409 });
      if (!r || part === 0) {
        this.sql.exec('DELETE FROM parts WHERE id = ?', id);
        this.sql.exec('INSERT OR REPLACE INTO photos (id, by, room, at, type, full, thumb, g) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)', id, by, room, Date.now(), 'application/pdf;parts=' + of, APP_GEN);
      }
      this.sql.exec('INSERT OR REPLACE INTO parts (id, size, type, data) VALUES (?, ?, ?, ?)', id, 'p' + String(part).padStart(3, '0'), 'application/pdf', new Uint8Array(await request.arrayBuffer()));
      return Response.json({ ok: true });
    }
    if (url.pathname === '/fget') {
      const r = this.row(id), m = r && /parts=(\d+)/.exec(r.type || '');
      if (!m) return new Response('Not found', { status: 404 });
      const rows = this.sql.exec("SELECT data FROM parts WHERE id = ? AND size LIKE 'p%' ORDER BY size", id).toArray();
      if (rows.length !== Number(m[1])) return new Response('Not complete', { status: 404 });
      const total = rows.reduce((n, x) => n + x.data.byteLength, 0), out = new Uint8Array(total);
      let at = 0; for (const x of rows) { out.set(new Uint8Array(x.data), at); at += x.data.byteLength; }
      return new Response(out, { headers: { 'Content-Type': 'application/pdf' } });
    }
    if (url.pathname === '/delete' && request.method === 'POST') { this.sql.exec('DELETE FROM photos WHERE id = ?', id); this.sql.exec('DELETE FROM parts WHERE id = ?', id); return Response.json({ ok: true }); }
    return new Response('Not found', { status: 404 });
  }
}

/* PDFs for the materials library: same storage and the same delete rules as photos */
const FILE_PART_MAX = 1950 * 1024, FILE_PARTS_MAX = 14;
async function handleFiles(request, env, path) {
  if (!env.PHOTOS) return withCors(json({ ok: false, step: 'photos-unavailable', error: 'Photo storage is not enabled on this relay yet.' }, 503));
  const m = /^\/files\/([A-Za-z0-9_-]{20,40})$/.exec(path);
  if (!m) return withCors(json({ ok: false, error: 'Not found' }, 404));
  const id = m[1];
  if (request.method === 'DELETE') return handlePhotos(request, env, '/photos/' + id);
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Sign in with Google to use files.' }, 401));
  const stub = vaultStub(env, id), q = 'https://vault/?id=' + encodeURIComponent(id);
  if (request.method === 'GET') {
    const res = await stub.fetch(q.replace('/?', '/fget?'));
    if (!res.ok) return withCors(json({ ok: false, step: 'not-found', error: 'File not found.' }, 404));
    return withCors(new Response(res.body, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, max-age=31536000, immutable' } }));
  }
  if (request.method === 'PUT' || request.method === 'POST') {
    if ((Number(new URL(request.url).searchParams.get('g')) || 0) < APP_GEN) return updateApp();
    const url = new URL(request.url), part = Number(url.searchParams.get('part')), of = Number(url.searchParams.get('of')), room = String(url.searchParams.get('room') || '');
    if (!Number.isInteger(part) || !Number.isInteger(of) || of < 1 || of > FILE_PARTS_MAX || part < 0 || part >= of) return withCors(json({ ok: false, error: 'Up to 25 MB per file.' }, 413));
    const body = new Uint8Array(await request.arrayBuffer());
    if (!body.byteLength || body.byteLength > FILE_PART_MAX) return withCors(json({ ok: false, error: 'Part too large.' }, 413));
    if (part === 0 && !(body[0] === 0x25 && body[1] === 0x50 && body[2] === 0x44 && body[3] === 0x46)) return withCors(json({ ok: false, error: 'Only PDF files.' }, 415));
    if (room) {
      if (!/^[a-z0-9]{16}$/.test(room) || !env.ROOM) return withCors(json({ ok: false, error: 'Unknown shared board.' }, 400));
      const info = await roomStub(env, room).fetch('https://room/info');
      if (!info.ok) return withCors(json({ ok: false, error: 'That shared board does not exist any more.' }, 404));
    }
    const res = await stub.fetch(q.replace('/?', '/fput?') + '&by=' + encodeURIComponent(auth.id) + '&room=' + encodeURIComponent(room) + '&part=' + part + '&of=' + of, { method: 'POST', body });
    if (res.status === 409) return withCors(json({ ok: false, error: 'That file id belongs to someone else.' }, 409));
    return withCors(json({ ok: res.ok, id, part }, res.ok ? 200 : 500));
  }
  return withCors(json({ ok: false, error: 'Use GET, PUT or DELETE.' }, 405));
}

async function handlePhotos(request, env, path) {
  if (!env.PHOTOS) return withCors(json({ ok: false, step: 'photos-unavailable', error: 'Photo storage is not enabled on this relay yet.' }, 503));
  const m = /^\/photos\/([A-Za-z0-9_-]{20,40})$/.exec(path);
  if (!m) return withCors(json({ ok: false, error: 'Not found' }, 404));
  const id = m[1];
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Sign in with Google to use photos.' }, 401));
  const stub = vaultStub(env, id);
  const q = 'https://vault/?id=' + encodeURIComponent(id);
  if (request.method === 'GET') {
    const sz = new URL(request.url).searchParams.get('size'), size = sz === 'thumb' || sz === 'mid' ? sz : 'full';
    const res = await stub.fetch(q.replace('/?', '/get?') + '&size=' + size);
    if (!res.ok) return withCors(json({ ok: false, step: 'not-found', error: 'Photo not found.' }, 404));
    const out = new Response(res.body, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' } });
    return withCors(out);
  }
  if (request.method === 'PUT' || request.method === 'POST') {
    if ((Number(new URL(request.url).searchParams.get('g')) || 0) < APP_GEN) return updateApp();
    let form;
    try { form = await request.formData(); } catch (e) { return withCors(json({ ok: false, error: 'Send the photo as form data.' }, 400)); }
    const full = form.get('full'), mid = form.get('mid'), thumb = form.get('thumb'), room = String(form.get('room') || '');
    if (!full || typeof full === 'string') return withCors(json({ ok: false, error: 'No photo in the upload.' }, 400));
    const isFile = (f) => f && typeof f !== 'string';
    if (![full, mid, thumb].every(f => !isFile(f) || PHOTO_TYPES.has(f.type))) return withCors(json({ ok: false, error: 'Only JPEG, PNG or WebP photos.' }, 415));
    if (full.size > PHOTO_MAX || (isFile(mid) && mid.size > MID_MAX) || (isFile(thumb) && thumb.size > THUMB_MAX)) return withCors(json({ ok: false, error: 'That photo is too large.' }, 413));
    if (room) {
      if (!/^[a-z0-9]{16}$/.test(room) || !env.ROOM) return withCors(json({ ok: false, error: 'Unknown shared board.' }, 400));
      const info = await roomStub(env, room).fetch('https://room/info');
      if (!info.ok) return withCors(json({ ok: false, error: 'That shared board does not exist any more.' }, 404));
    }
    const fd = new FormData(); fd.append('full', full); if (isFile(mid)) fd.append('mid', mid); if (isFile(thumb)) fd.append('thumb', thumb);
    const res = await stub.fetch(q.replace('/?', '/put?') + '&by=' + encodeURIComponent(auth.id) + '&room=' + encodeURIComponent(room), { method: 'POST', body: fd });
    if (res.status === 409) return withCors(json({ ok: false, error: 'That photo id belongs to someone else.' }, 409));
    return withCors(json({ ok: res.ok, id }, res.ok ? 200 : 500));
  }
  if (request.method === 'DELETE') {
    const meta = await (await stub.fetch(q.replace('/?', '/meta?'))).json().catch(() => ({ ok: false }));
    if (!meta.ok) return withCors(json({ ok: true, id }, 200));
    let allowed = meta.by === auth.id;
    if (!allowed && meta.room && env.ROOM) {
      const info = await (await roomStub(env, meta.room).fetch('https://room/info')).json().catch(() => ({}));
      allowed = !!(info.ok && info.owner === auth.id);
    }
    if (!allowed) return withCors(json({ ok: false, step: 'forbidden', error: 'Only the board owner or the person who added it can delete this photo.' }, 403));
    await stub.fetch(q.replace('/?', '/delete?'), { method: 'POST' });
    return withCors(json({ ok: true, id }, 200));
  }
  return withCors(json({ ok: false, error: 'Use GET, PUT or DELETE.' }, 405));
}

const ROOM_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
function newRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let out = '';
  for (const b of bytes) out += ROOM_ALPHABET[b % ROOM_ALPHABET.length];
  return out;
}
function roomStub(env, id) { return env.ROOM.get(env.ROOM.idFromName(id)); }

/* ---------- Sharing with friends ----------
   An owner decides per friend which notebooks they can edit or only view.
   The room itself enforces it (see Room /acl); shw:<friend> lists what each
   person has been given, so their devices can add those notebooks on their own. */
const shwKey = (id) => 'shw:' + id;
async function shwLoad(env, id) { try { const o = JSON.parse((await env.PUSH_KV.get(shwKey(id))) || '{}'); return o && typeof o.rooms === 'object' ? o : { rooms: {} }; } catch (e) { return { rooms: {} }; } }
async function shwSave(env, id, o) { if (Object.keys(o.rooms).length) await env.PUSH_KV.put(shwKey(id), JSON.stringify(o)); else await env.PUSH_KV.delete(shwKey(id)); }
/* everything owner shared with friend is withdrawn (used when they stop being friends) */
async function shareDropBetween(env, owner, friend) {
  const o = await shwLoad(env, friend); let n = 0;
  for (const [room, v] of Object.entries(o.rooms)) {
    if (v.o !== owner) continue;
    delete o.rooms[room]; n++;
    if (env.ROOM) { try { await roomStub(env, room).fetch('https://room/acl', { method: 'POST', body: JSON.stringify({ by: owner, friend, perm: null }) }); } catch (e) {} }
  }
  if (n) await shwSave(env, friend, o);
}
async function shareDropRoom(env, owner, room) {
  const fr = await loadFriends(env, owner);
  for (const f of fr.f) { const o = await shwLoad(env, f); if (o.rooms[room] && o.rooms[room].o === owner) { delete o.rooms[room]; await shwSave(env, f, o); } }
}
async function handleShare(request, env, path) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const me = auth.id;
  if (path === '/share/incoming') {
    const o = await shwLoad(env, me), fr = await loadFriends(env, me), cards = {}, out = [];
    if (wipeShares(o)) await shwSave(env, me, o);
    for (const [room, v] of Object.entries(o.rooms)) {
      if (!fr.f.includes(v.o)) continue;
      if (!(v.o in cards)) cards[v.o] = await personCard(env, v.o);
      if (cards[v.o]) out.push({ room, title: v.t, perm: v.p, owner: cards[v.o] });
    }
    return withCors(json({ ok: true, shared: out }, 200));
  }
  if (path === '/share/outgoing') {
    const friend = String(new URL(request.url).searchParams.get('friend') || '');
    if (!PROF_ID_RE.test(friend)) return withCors(json({ ok: false, error: 'Bad id' }, 400));
    const o = await shwLoad(env, friend), rooms = {};
    for (const [room, v] of Object.entries(o.rooms)) if (v.o === me) rooms[room] = v.p;
    return withCors(json({ ok: true, rooms }, 200));
  }
  if (path === '/share/set') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    let body = {}; try { body = await request.json(); } catch (e) {}
    /* many people at once: [{friend, room, perm, title}], one access-list update per notebook */
    if (Array.isArray(body.batch)) {
      const fr = await loadFriends(env, me), done = {}, byRoom = {};
      for (const it of body.batch.slice(0, 400)) {
        const friend = String((it && it.friend) || ''), room = String((it && it.room) || '');
        if (!PROF_ID_RE.test(friend) || !ROOM_ID_RE.test(room)) continue;
        if (!fr.f.includes(friend)) { (done[friend] = done[friend] || {})[room] = 'refused'; continue; }
        const r = byRoom[room] || (byRoom[room] = { title: '', set: {} });
        r.set[friend] = it.perm === 'edit' || it.perm === 'view' ? it.perm : null;
        if (it.title) r.title = String(it.title).slice(0, 60);
      }
      const byFriend = {};
      for (const [room, r] of Object.entries(byRoom)) {
        const res = await roomStub(env, room).fetch('https://room/acl', { method: 'POST', body: JSON.stringify({ by: me, batch: r.set, title: r.title }) });
        for (const [friend, perm] of Object.entries(r.set)) {
          (done[friend] = done[friend] || {})[room] = res.ok ? (perm || 'off') : 'refused';
          if (res.ok) (byFriend[friend] = byFriend[friend] || []).push([room, perm, r.title || 'Notebook']);
        }
      }
      await Promise.all(Object.entries(byFriend).map(async ([friend, list]) => {
        const o = await shwLoad(env, friend);
        for (const [room, perm, title] of list) { if (perm) o.rooms[room] = { o: me, t: title, p: perm, at: Date.now(), g: APP_GEN }; else delete o.rooms[room]; }
        await shwSave(env, friend, o);
      }));
      return withCors(json({ ok: true, done }, 200));
    }
    const friend = String(body.friend || '');
    if (!PROF_ID_RE.test(friend)) return withCors(json({ ok: false, error: 'Bad id' }, 400));
    const fr = await loadFriends(env, me);
    if (!fr.f.includes(friend)) return withCors(json({ ok: false, step: 'not-friends', error: 'You can only share with friends.' }, 403));
    const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
    const o = await shwLoad(env, friend), done = {};
    for (const it of items) {
      const room = String((it && it.room) || ''); if (!ROOM_ID_RE.test(room)) continue;
      const perm = it.perm === 'edit' || it.perm === 'view' ? it.perm : null;
      const title = String(it.title || 'Notebook').slice(0, 60);
      const res = await roomStub(env, room).fetch('https://room/acl', { method: 'POST', body: JSON.stringify({ by: me, friend, perm, title }) });
      if (!res.ok) { done[room] = 'refused'; continue; }
      if (perm) o.rooms[room] = { o: me, t: title, p: perm, at: Date.now(), g: APP_GEN }; else delete o.rooms[room];
      done[room] = perm || 'off';
    }
    await shwSave(env, friend, o);
    return withCors(json({ ok: true, done }, 200));
  }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}

async function handleRooms(request, env, path) {
  if (!env.ROOM) return withCors(json({ ok: false, step: 'sharing-unavailable', error: 'Live sharing is not enabled on this relay yet (Durable Object missing).' }, 503));
  if (path === '/rooms' && request.method === 'POST') {
    const auth = await authenticateUser(request, env);
    if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Sign in with Google to share a board.' }, 401));
    let body = {};
    try { body = await request.json(); } catch (e) {}
    if ((Number(body && body.gen) || 0) < APP_GEN) return updateApp();
    const id = newRoomId();
    await roomStub(env, id).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ owner: auth.id, ownerName: auth.user.name, title: body.title }) });
    return withCors(json({ ok: true, roomId: id }, 200));
  }
  const m = /^\/rooms\/([a-z0-9]{16})(\/ws|\/close)?$/.exec(path);
  if (!m) return withCors(json({ ok: false, error: 'Not found' }, 404));
  const stub = roomStub(env, m[1]);
  if (m[2] === '/ws') {
    if (request.headers.get('Upgrade') !== 'websocket') return withCors(json({ ok: false, error: 'WebSocket expected' }, 426));
    return stub.fetch('https://room/ws', request);
  }
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Sign in with Google first.' }, 401));
  if (m[2] === '/close') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    const res = await stub.fetch('https://room/close', { method: 'POST', body: JSON.stringify({ by: auth.id }) });
    if (res.ok) await shareDropRoom(env, auth.id, m[1]);
    return withCors(json({ ok: res.ok }, res.ok ? 200 : 403));
  }
  const res = await stub.fetch('https://room/info');
  const info = await res.json().catch(() => ({ ok: false }));
  return withCors(json(info.ok ? { ok: true, title: info.title, ownerName: info.ownerName, mine: info.owner === auth.id } : { ok: false, step: 'room-not-found', error: 'That shared board does not exist any more.' }, info.ok ? 200 : 404));
}

/* ---------- Cloud sync for a Google account ----------
   A person's data is kept as small named documents (reminders, settings, each
   board, ...). Every document has its own version (t, the server time of the
   last write); a write must quote the version it was based on, so a stale
   device is told about the conflict instead of silently overwriting newer
   work. EduPage access is never copied: a new device signed in with the same
   Google account is simply given its own device token for the linked EduPage
   account (the password stays encrypted on the relay). */
const SYNC_KEY_RE = /^[a-z0-9:_-]{1,70}$/;
const SYNC_MAX_DOC = 6 * 1024 * 1024;
const SYNC_MAX_TOTAL = 24 * 1024 * 1024;
const SYNC_MAX_DOCS = 80;
function syncDocKey(id, key) { return 'ud:' + id + ':' + key; }
function syncIndexKey(id) { return 'udx:' + id; }
async function loadSyncIndex(env, id) {
  const raw = await env.PUSH_KV.get(syncIndexKey(id));
  if (!raw) return {};
  try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
}

/* Synced documents (notes, reminders, settings...) are stored encrypted:
   AES-256-GCM with a key of their own for every person, derived (HKDF) from
   the relay's secret and the account id. A copy of the database alone shows
   nothing readable. Documents saved before this change are still read and
   are encrypted the next time they are saved. */
const userKeyCache = new Map();
async function userDataKey(env, id) {
  if (userKeyCache.has(id)) return userKeyCache.get(id);
  const secret = credKeySecret(env);
  if (!secret) return null;
  const base = await crypto.subtle.importKey('raw', b64urlDecode(secret), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('notesino-user-data-v1'), info: new TextEncoder().encode('sync:' + id) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  if (userKeyCache.size > 500) userKeyCache.clear();
  userKeyCache.set(id, key);
  return key;
}
async function sealDoc(env, id, key, text) {
  const k = await userDataKey(env, id);
  if (!k) return JSON.stringify({ d: text });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id + ':' + key) }, k, new TextEncoder().encode(text)));
  return JSON.stringify({ v: 1, iv: b64urlEncode(iv), c: b64urlEncode(ct) });
}
async function openDoc(env, id, key, raw) {
  const o = JSON.parse(raw);
  if (typeof o.d === 'string') return o.d; // saved before encryption
  const k = await userDataKey(env, id);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64urlDecode(o.iv), additionalData: new TextEncoder().encode(id + ':' + key) }, k, b64urlDecode(o.c));
  return new TextDecoder().decode(pt);
}


/* ---------- 1.75: a clean start for everyone ----------
   Every notebook and all materials made before 1.75 are deleted: synced
   notebook documents, live shared notebooks (rooms), what was shared with
   friends, and the photos and PDFs. What a 1.75 app writes carries a mark
   (g: 175); whatever has no mark is from before and goes, the moment anyone
   reaches it, and a background sweep (cron) deletes the rest. No clocks are
   compared, so nothing made after the update can be caught by mistake. An app
   older than 1.75 cannot send notebooks, rooms or photos any more. */
const WIPE_SWEEP_KEY = 'wipe175:sweep', NOTE_DOC_RE = /^(manifest|board:.+)$/, APP_GEN = 175;
const isNew = (x) => !!x && Number(x.g) >= APP_GEN;
async function wipeIndex(env, id, index) {
  let n = 0;
  for (const k of Object.keys(index)) {
    if (NOTE_DOC_RE.test(k) && !isNew(index[k])) { await env.PUSH_KV.delete(syncDocKey(id, k)); delete index[k]; n++; }
  }
  if (n) await env.PUSH_KV.put(syncIndexKey(id), JSON.stringify(index));
  return n;
}
function wipeShares(o) { let n = 0; for (const [room, v] of Object.entries(o.rooms)) { if (!isNew(v)) { delete o.rooms[room]; n++; } } return n; }
async function wipeSweep(env) {
  let st = {}; try { st = JSON.parse((await env.PUSH_KV.get(WIPE_SWEEP_KEY)) || '{}') || {}; } catch (e) { st = {}; }
  if (st.done) return st;
  let budget = 36;
  st.vault = st.vault || 0;
  while (env.PHOTOS && st.vault < 32 && budget > 0) { try { await env.PHOTOS.get(env.PHOTOS.idFromName('v' + st.vault)).fetch('https://vault/ping'); } catch (e) {} st.vault++; budget--; }
  if (!env.PHOTOS) st.vault = 32;
  for (const kind of ['udx', 'shw']) {
    if (st[kind + 'Done'] || budget < 6) continue;
    const listed = await env.PUSH_KV.list({ prefix: kind + ':', cursor: st[kind + 'Cur'] || undefined, limit: 3 }); budget--;
    for (const key of listed.keys) {
      const id = key.name.slice(4);
      if (kind === 'udx') budget -= 2 + await wipeIndex(env, id, await loadSyncIndex(env, id));
      else { const o = await shwLoad(env, id); if (wipeShares(o)) await shwSave(env, id, o); budget -= 2; }
    }
    if (listed.list_complete) { st[kind + 'Done'] = 1; st[kind + 'Cur'] = ''; } else st[kind + 'Cur'] = listed.cursor;
  }
  if (st.vault >= 32 && st.udxDone && st.shwDone) st.done = Date.now();
  await env.PUSH_KV.put(WIPE_SWEEP_KEY, JSON.stringify(st));
  return st;
}
const updateApp = () => withCors(json({ ok: false, step: 'update-app', error: 'Update Orbit to the newest version.' }, 426));
async function handleSyncIndex(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const index = await loadSyncIndex(env, auth.id);
  await wipeIndex(env, auth.id, index);
  return withCors(json({ ok: true, docs: index, wipe: APP_GEN }, 200));
}

async function handleSyncPull(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const keys = (Array.isArray(body && body.keys) ? body.keys : []).filter(k => SYNC_KEY_RE.test(k)).slice(0, SYNC_MAX_DOCS);
  const index = await loadSyncIndex(env, auth.id);
  await wipeIndex(env, auth.id, index);
  const docs = {};
  for (const k of keys) {
    if (!index[k]) continue;
    const raw = await env.PUSH_KV.get(syncDocKey(auth.id, k));
    if (raw) { try { docs[k] = { d: await openDoc(env, auth.id, k, raw), t: index[k].t }; } catch (e) {} }
  }
  return withCors(json({ ok: true, docs }, 200));
}

async function handleSyncPush(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const input = (body && body.docs && typeof body.docs === 'object') ? body.docs : {};
  const index = await loadSyncIndex(env, auth.id);
  await wipeIndex(env, auth.id, index);
  const gen = Number(body && body.gen) || 0;
  const results = {};
  let total = Object.values(index).reduce((a, x) => a + (x.size || 0), 0);
  let changed = false;
  for (const key of Object.keys(input).slice(0, SYNC_MAX_DOCS)) {
    const doc = input[key];
    if (!SYNC_KEY_RE.test(key) || !doc) { results[key] = { ok: false, error: 'bad-key' }; continue; }
    if (NOTE_DOC_RE.test(key) && gen < APP_GEN) { results[key] = { ok: false, error: 'update-app' }; continue; }
    if (doc.deleted) {
      if (index[key]) { await env.PUSH_KV.delete(syncDocKey(auth.id, key)); total -= index[key].size || 0; delete index[key]; changed = true; }
      results[key] = { ok: true, deleted: true };
      continue;
    }
    if (typeof doc.d !== 'string') { results[key] = { ok: false, error: 'bad-doc' }; continue; }
    const cur = index[key];
    if ((cur ? cur.t : 0) !== (Number(doc.base) || 0)) { results[key] = { ok: false, conflict: true, t: cur ? cur.t : 0 }; continue; }
    if (doc.d.length > SYNC_MAX_DOC) { results[key] = { ok: false, error: 'too-large' }; continue; }
    if (!cur && Object.keys(index).length >= SYNC_MAX_DOCS) { results[key] = { ok: false, error: 'too-many' }; continue; }
    if (total - (cur ? cur.size || 0 : 0) + doc.d.length > SYNC_MAX_TOTAL) { results[key] = { ok: false, error: 'quota' }; continue; }
    const t = Math.max(Date.now(), (cur ? cur.t : 0) + 1);
    await env.PUSH_KV.put(syncDocKey(auth.id, key), await sealDoc(env, auth.id, key, doc.d));
    total += doc.d.length - (cur ? cur.size || 0 : 0);
    index[key] = NOTE_DOC_RE.test(key) ? { t, size: doc.d.length, g: APP_GEN } : { t, size: doc.d.length };
    results[key] = { ok: true, t };
    changed = true;
  }
  if (changed) await env.PUSH_KV.put(syncIndexKey(auth.id), JSON.stringify(index));
  return withCors(json({ ok: true, results }, 200));
}

/* The EduPage account linked to this Google account. */
async function handleEduLink(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const m = /^([0-9a-f]{24})\.([A-Za-z0-9_-]{20,})$/.exec(String((body && body.eduToken) || ''));
  const acct = m ? await loadAcct(env, m[1]) : null;
  const hash = m ? await sha256Hex(m[2]) : '';
  if (!acct || !Array.isArray(acct.devices) || !acct.devices.some(d => d.h === hash)) {
    return withCors(json({ ok: false, step: 'edu-token', error: 'That EduPage connection is no longer valid on this relay.' }, 400));
  }
  auth.user.eduAccountId = m[1];
  await saveUser(env, auth.id, auth.user);
  return withCors(json({ ok: true, subdomain: acct.subdomain, username: acct.username }, 200));
}

async function handleEduDevice(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const eduId = auth.user.eduAccountId;
  const acct = eduId ? await loadAcct(env, eduId) : null;
  if (!acct) return withCors(json({ ok: true, linked: false }, 200));
  let body = {}; try { body = await request.json(); } catch (e) {}
  const secret = await mintSecret(env, eduId);
  const label = String((body && body.label) || '').slice(0, 40);
  acct.devices = (acct.devices || []).concat([{ h: await sha256Hex(secret), label, createdAt: Date.now() }]).slice(-MAX_DEVICES);
  await saveAcct(env, eduId, acct);
  return withCors(json({ ok: true, linked: true, token: eduId + '.' + secret, subdomain: acct.subdomain, username: acct.username }, 200));
}

async function handleEduStatus(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const acct = auth.user.eduAccountId ? await loadAcct(env, auth.user.eduAccountId) : null;
  return withCors(json({ ok: true, linked: !!acct, subdomain: acct ? acct.subdomain : '', username: acct ? acct.username : '' }, 200));
}

/* ---------- Widgets (iOS lock screen / home screen via Scriptable) ----------
   One small read-only summary for a signed-in person: the lesson now and next
   (from the linked EduPage account), open homework, upcoming reminders (from
   account sync) and the latest school message. Widgets get their own device
   token from POST /me/widget-token, so removing a widget never signs a phone out. */
function tzParts(ts, tz) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(ts))) parts[p.type] = p.value;
  return { y: +parts.year, mo: +parts.month, d: +parts.day, h: +parts.hour % 24, mi: +parts.minute, wd: parts.weekday, date: parts.year + '-' + parts.month + '-' + parts.day };
}
function tzOffset(ts, tz) { const p = tzParts(ts, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ts / 60000) * 60000; }
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export function nextOccurrence(rem, from, tz) {
  const start = Number(rem.start) || 0;
  if (!rem.rrule || start >= from) return start;
  const sp = tzParts(start, tz);
  let codes = WD;
  const m = /BYDAY=([A-Z,]+)/.exec(rem.rrule);
  if (rem.rrule !== 'FREQ=DAILY') codes = m ? m[1].split(',') : [WD[new Date(Date.UTC(sp.y, sp.mo - 1, sp.d)).getUTCDay()]];
  const today = tzParts(from, tz);
  for (let i = 0; i < 9; i++) {
    const dayUtc = Date.UTC(today.y, today.mo - 1, today.d + i, sp.h, sp.mi);
    const cand = dayUtc - tzOffset(dayUtc, tz);
    const dow = new Date(Date.UTC(today.y, today.mo - 1, today.d + i)).getUTCDay();
    if (codes.indexOf(WD[dow]) !== -1 && cand >= from) return cand;
  }
  return start;
}
function hhmm(ts, tz) { const p = tzParts(ts, tz); return String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0'); }
function toMinutes(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; }

export function buildWidget({ now, tz, cache, reminders, message }) {
  const out = { ok: true, tz, at: now, now: null, next: null, after: null, homework: [], reminders: [], message: null, lessonsToday: 0, today: [], upcoming: null, hasTimetable: !!(cache && cache.days && Object.keys(cache.days).length) };
  const tp = tzParts(now, tz);
  const nowMin = tp.h * 60 + tp.mi;
  if (cache && cache.days) {
    const list = (cache.days[tp.date] || []).filter(l => !l.cancelled && (l.subject || l.short));
    out.lessonsToday = list.length;
    const lesson = l => ({ subject: l.subject || l.short, short: l.short || l.subject, room: l.room || '', start: l.start, end: l.end, p: l.periodId && /^\d+$/.test(l.periodId) ? +l.periodId : null });
    /* the whole day, for the bigger widgets: what is left today, or the next school day once today is over */
    out.today = list.map(l => Object.assign(lesson(l), { done: (toMinutes(l.end) || 0) <= nowMin, now: (toMinutes(l.start) || 0) <= nowMin && nowMin < (toMinutes(l.end) || 0) })).slice(0, 12);
    const upcoming = [];
    for (const l of list) {
      const s = toMinutes(l.start), e = toMinutes(l.end);
      if (s === null || e === null) continue;
      if (nowMin >= s && nowMin < e) out.now = Object.assign(lesson(l), { minutesLeft: e - nowMin });
      else if (s > nowMin) upcoming.push(lesson(l));
    }
    out.next = upcoming[0] || null;
    out.after = upcoming[1] || null;
    if (!out.now && !out.next) {
      // first lesson of the next school day
      for (let i = 1; i <= 7; i++) {
        const dp = tzParts(now + i * 86400000, tz);
        const l = (cache.days[dp.date] || []).filter(x => !x.cancelled && (x.subject || x.short))[0];
        if (l) { out.nextDay = Object.assign(lesson(l), { day: dp.wd, date: dp.date }); out.upcoming = { day: dp.wd, date: dp.date, tomorrow: i === 1, lessons: (cache.days[dp.date] || []).filter(x => !x.cancelled && (x.subject || x.short)).map(lesson).slice(0, 12) }; break; }
      }
    }
  }
  const list = Array.isArray(reminders) ? reminders : [];
  out.homework = list.filter(r => r && r.kind === 'homework').sort((a, b) => (a.due || a.start) - (b.due || b.start)).slice(0, 6)
    .map(r => { const dp = tzParts(r.due || r.start, tz); return { title: String(r.title || '').slice(0, 80), due: dp.date, dueDay: dp.wd }; });
  out.reminders = list.filter(r => r && r.kind !== 'homework').map(r => ({ r, at: nextOccurrence(r, now - 5 * 60000, tz) }))
    .filter(x => x.at >= now - 5 * 60000).sort((a, b) => a.at - b.at).slice(0, 6)
    .map(x => { const dp = tzParts(x.at, tz); return { title: String(x.r.title || '').slice(0, 80), at: x.at, time: hhmm(x.at, tz), today: dp.date === tp.date, day: dp.wd, repeats: !!x.r.rrule }; });
  if (message) out.message = { from: String(message.from || '').slice(0, 60), text: String(message.text || '').slice(0, 300), at: message.at || '' };
  return out;
}

async function handleWidget(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This widget is not connected any more. Copy a new widget code from Orbit.' }, 401));
  const eduId = auth.user.eduAccountId;
  const acct = eduId ? await loadAcct(env, eduId) : null;
  const tz = (acct && acct.tz) || DEFAULT_TZ;
  const cache = eduId ? await loadCache(env, eduId) : null;
  let reminders = [];
  try { const raw = await env.PUSH_KV.get(syncDocKey(auth.id, 'reminders')); if (raw) reminders = JSON.parse(await openDoc(env, auth.id, 'reminders', raw)) || []; } catch (e) {}
  let message = null;
  try { const raw = eduId ? await env.PUSH_KV.get(msgsKey(eduId)) : null; if (raw) { const m = JSON.parse(raw); message = (m.messages || [])[0] || null; } } catch (e) {}
  const out = buildWidget({ now: Date.now(), tz, cache, reminders, message });
  try { const raw = await env.PUSH_KV.get('wsnap:' + auth.id); if (raw) out.snap = JSON.parse(raw); } catch (e) {}
  return withCors(json(out, 200));
}

/* what the app wants the iPhone widgets to draw (week A/B grids, colours, dashboard modules) */
const WSNAP_MAX = 64 * 1024;
async function handleWidgetData(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const text = await request.text();
  if (text.length > WSNAP_MAX) return withCors(json({ ok: false, error: 'Too large' }, 413));
  let body; try { body = JSON.parse(text); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON' }, 400)); }
  if (!body || typeof body.snap !== 'object' || !body.snap) return withCors(json({ ok: false, error: 'Missing snap' }, 400));
  await env.PUSH_KV.put('wsnap:' + auth.id, JSON.stringify(Object.assign({}, body.snap, { savedAt: Date.now() })));
  return withCors(json({ ok: true }, 200));
}

async function handleWidgetToken(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const secret = await mintSecret(env, auth.id);
  const widgets = auth.user.devices.filter(d => d.label === 'Widget');
  const others = auth.user.devices.filter(d => d.label !== 'Widget');
  auth.user.devices = others.concat(widgets.slice(-2)).concat([{ h: await sha256Hex(secret), label: 'Widget', createdAt: Date.now() }]).slice(-(MAX_DEVICES + 3));
  await saveUser(env, auth.id, auth.user);
  return withCors(json({ ok: true, token: auth.id + '.' + secret }, 200));
}

/* ---------- Grades and tests ----------
   Grades: the /znamky/ page embeds `.znamkyStudentViewer({...})`; vsetkyZnamky
   holds the grades and vsetkyUdalosti.edupage the details of each graded
   event (title p_meno, subject PredmetID, type p_typ_udalosti, weight p_vaha).
   Tests: timeline items whose typ is one of EduPage's exam kinds; cas_udalosti
   is taken as the test date (the community client names that field as the
   event day, which EduPage does not document). */
const TEST_TYPES = { bexam: 'Test', sexam: 'Short test', oexam: 'Oral exam', rexam: 'Paper', pexam: 'Project', testing: 'Test' };

export function shapeGrades(data, dbi) {
  const out = [];
  const list = data && Array.isArray(data.vsetkyZnamky) ? data.vsetkyZnamky : [];
  const details = (data && data.vsetkyUdalosti && data.vsetkyUdalosti.edupage) || {};
  const subjects = (dbi && dbi.subjects) || {};
  for (const g of list) {
    const ev = String((g && g.udalostid) || '');
    const d = ev && details[ev];
    if (!d) continue;
    const sid = d.PredmetID;
    if (!sid || sid === 'vsetky') continue;
    const sub = subjects[sid] || {};
    const raw = String(g.data == null ? '' : g.data);
    const cut = raw.indexOf(' (');
    const value = (cut === -1 ? raw : raw.slice(0, cut)).trim();
    const comment = cut === -1 ? '' : raw.slice(cut + 2).replace(/\)\s*$/, '');
    const type = String(d.p_typ_udalosti || '');
    const num = /^\d+(?:[.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : null;
    const max = type === '2' ? Number(d.p_vaha) || null : type === '3' ? Number(d.p_vaha_body) || null : null;
    const weight = type === '2' ? null : (d.p_vaha != null && d.p_vaha !== '' ? Number(d.p_vaha) / 20 : null);
    out.push({
      id: ev + ':' + (g.datum || ''),
      subjectId: String(sid), subject: String(sub.name || sub.short || ''), short: String(sub.short || ''),
      title: String(d.p_meno || '').slice(0, 120), value: value.slice(0, 12), num, comment: comment.slice(0, 160),
      type, max, weight, percent: num != null && max ? Math.round(num / max * 1000) / 10 : null,
      date: String(g.datum || '').slice(0, 19), classAvg: d.priemer != null && d.priemer !== '' ? Number(d.priemer) : null
    });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out.slice(0, 300);
}

export function shapeTests(items, dbi) {
  const out = [];
  const subjects = (dbi && dbi.subjects) || {};
  for (const it of items || []) {
    if (!it || typeof it !== 'object' || !TEST_TYPES[it.typ] || String(it.removed || '') === '1') continue;
    const id = String(it.timelineid || it.id || '');
    if (!id) continue;
    let data = it.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    data = data && typeof data === 'object' ? data : {};
    const sid = data.predmetid || data.subjectid || data.PredmetID;
    const sub = sid && subjects[sid] ? subjects[sid] : null;
    const title = plainText(it.text || data.nazov || data.name || '').slice(0, 200);
    if (!title) continue;
    out.push({ id, kind: TEST_TYPES[it.typ], title, subject: sub ? String(sub.name || sub.short || '') : '', date: String(it.cas_udalosti || '').slice(0, 19), from: String(it.vlastnik_meno || '').slice(0, 80) });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out.slice(0, 60);
}

async function fetchGrades(session) {
  const res = await jarFetch(session.jar, session.base + '/znamky/');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  const at = html.indexOf('.znamkyStudentViewer(');
  if (at === -1) throw new Error('grades block not found');
  const raw = extractBalancedJsonObject(html, at);
  if (!raw) throw new Error('grades block not readable');
  return shapeGrades(JSON.parse(raw), session.dbi);
}
function gradesKey(id) { return 'grades:' + id; }

async function handleGradesGet(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  const raw = await env.PUSH_KV.get(gradesKey(auth.id));
  let data = null; try { data = raw ? JSON.parse(raw) : null; } catch (e) {}
  return withCors(json({ ok: true, updatedAt: data ? data.updatedAt : 0, grades: data ? data.grades : [] }, 200));
}

/* GET /edu/file?p=<path>: one attachment from the person's own EduPage messages,
   fetched with their EduPage session and passed through (never stored). */
async function handleEduFile(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  const p = new URL(request.url).searchParams.get('p') || '';
  if (!safeEduPath(p)) return withCors(json({ ok: false, step: 'file-path', error: 'Not an EduPage file.' }, 400));
  let data = null; try { data = JSON.parse((await env.PUSH_KV.get(msgsKey(auth.id))) || 'null'); } catch (e) {}
  const known = ((data && data.messages) || []).some(m => (m.files || []).some(f => f.path === p));
  if (!known) return withCors(json({ ok: false, step: 'file-unknown', error: 'That file is not in your messages.' }, 404));
  const session = await eduSession(env, auth.acct, auth.id);
  const url = p[0] === '/' ? session.base + p : p;
  const first = await jarFetch(session.jar, url);
  const res = await followRedirects(session.jar, first, url);
  if (!res.ok) return withCors(json({ ok: false, step: 'file-fetch', error: 'EduPage did not send the file (' + res.status + ').' }, 502));
  const type = res.headers.get('content-type') || 'application/octet-stream';
  if (/text\/html/i.test(type)) return withCors(json({ ok: false, step: 'file-fetch', error: 'EduPage sent a page instead of the file.' }, 502));
  const f = ((data.messages || []).flatMap(m => m.files || []).find(x => x.path === p) || {}).name || 'file';
  const h = new Headers({ 'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': "inline; filename*=UTF-8''" + encodeURIComponent(f), 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox" });
  const len = res.headers.get('content-length'); if (len) h.set('Content-Length', len);
  return withCors(new Response(res.body, { status: 200, headers: h }));
}

async function handleMessagesGet(request, env) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  const raw = await env.PUSH_KV.get(msgsKey(auth.id));
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
  return withCors(json({ ok: true, updatedAt: data ? data.updatedAt : 0, messages: data ? data.messages : [], homework: data && data.homework ? data.homework : [], tests: data && data.tests ? data.tests : [] }, 200));
}

async function handleTimetableRefresh(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  const existing = await loadCache(env, auth.id);
  if (existing && existing.updatedAt && Date.now() - existing.updatedAt < REFRESH_COOLDOWN_MS) {
    return withCors(json(Object.assign(publicCache(existing), { cached: true }), 200));
  }
  try {
    const { cache } = await refreshAccount(env, auth.id, auth.acct);
    return withCors(json(publicCache(cache), 200));
  } catch (err) {
    const step = err && err.step ? err.step : 'unknown';
    if (step === 'bad-credentials' || step === 'session-ended') {
      await patchAcct(env, auth.id, auth.acct, (cur) => { cur.needsRelogin = Date.now(); });
    }
    return withCors(json({ ok: false, step, error: (err && err.message) || String(err) }, 502));
  }
}

/* Cron: one account per tick (oldest cache first) -- each sync is ~25
   sub-requests and a Worker invocation is limited to 50. */
/* 2.0.2: no automatic EduPage logins until this time, so accounts EduPage blocked can recover.
   The apps keep showing the saved timetable; opening the app still refreshes it. */
const AUTO_LOGIN_PAUSE_UNTIL = Date.parse('2026-12-16T18:00:00Z');
async function refreshAccounts(env) {
  if (!credKeySecret(env)) return;
  if (Date.now() < AUTO_LOGIN_PAUSE_UNTIL) return;
  let oldest = null;
  let cursor;
  do {
    const listed = await env.PUSH_KV.list({ prefix: 'acct:', cursor });
    for (const key of listed.keys) {
      const id = key.name.slice('acct:'.length);
      const acct = await loadAcct(env, id);
      /* a number = EduPage really said "wrong password" (wait for the person);
         true = flagged by the old, too-eager check: worth one more try */
      if (!acct || typeof acct.needsRelogin === 'number') continue;
      if (await env.PUSH_KV.get(eduFailKey(id))) continue; /* 2.0.2: EduPage refused it lately: wait */
      if (await eduLoginBudget(env, id)) continue; /* signed in a moment ago, or enough for today */
      const cache = await loadCache(env, id);
      const at = cache && cache.updatedAt ? cache.updatedAt : 0;
      if (!oldest || at < oldest.at) oldest = { id, acct, at };
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
  if (!oldest) return;
  if (Date.now() - oldest.at < 60 * 60 * 1000) return; /* everyone was refreshed within the hour */
  try {
    const { changed } = await refreshAccount(env, oldest.id, oldest.acct);
    if (changed && !(await loadAlertPrefs(env, oldest.id))) {
      const group = await loadGroup(env, oldest.id);
      if (group.subscriptions.length) {
        await sendToAll(env, group.subscriptions, { title: 'Orbit', body: "Your timetable changed — open the app to see what's new." });
      }
    }
  } catch (err) {
    if (err && (err.step === 'bad-credentials' || err.step === 'session-ended')) {
      await patchAcct(env, oldest.id, oldest.acct, (cur) => { cur.needsRelogin = Date.now(); });
    }
  }
}



/* ---------- QR sign-in (EduPage's own "log in with the EduPage app") ----------
   Like EduPage's login page (login/pics/jsw/qrlogin.js): the page hands out a
   request_code; the QR holds edupage://applogin/?qrlogin=<school>#<code>; the
   phone that is already signed in to the EduPage app scans and confirms; the
   page asks akcia=check every 2 s until it says OK. Then, like "remember me",
   EduPage gives a one-tap key (stored like a password, encrypted); if it does
   not, the EduPage session itself is kept (encrypted) for as long as it lasts. */
const qrKey = (id) => 'qr:' + id;
function balancedArrayAfter(text, marker) {
  const at = text.indexOf(marker); if (at === -1) return null;
  const start = text.indexOf('[', at); if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === '[') depth++; else if (ch === ']') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}
async function qrRpc(jar, base, akcia, params) {
  const res = await jarFetch(jar, base + '/login/?cmd=MainLogin&akcia=' + akcia, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: await encodeRpcBody(params)
  });
  try { return JSON.parse(decodeRpcResponse(await res.text())); } catch (e) { return null; }
}
async function handleQr(request, env, path, ctx) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  if (path === '/qr/start') {
    const want = String((body && body.subdomain) || '').trim().toLowerCase();
    const sub = /^[a-z0-9-]{1,60}$/.test(want) ? want : 'login1';
    const jar = new CookieJar(), base = 'https://' + sub + '.edupage.org';
    const res = await jarFetch(jar, base + '/login/?cmd=MainLogin');
    const html = res.ok ? await res.text() : '';
    const school = (/"school_id":"([a-z0-9-]*)"/.exec(html) || [])[1] || sub;
    const code = (/"request_code":"([0-9a-f]{16,80})"/.exec(html) || [])[1];
    if (!code || !/"qrloginenabled":true/.test(html)) return withCors(json({ ok: false, step: 'qr-unavailable', error: 'EduPage does not offer QR sign-in for this school right now.' }, 400));
    const id = b64urlEncode(crypto.getRandomValues(new Uint8Array(18)));
    await env.PUSH_KV.put(qrKey(id), JSON.stringify({ sub, code, at: Date.now(), ck: await encryptCredential(env, JSON.stringify(Array.from(jar.cookies.entries()))) }), { expirationTtl: 900 });
    return withCors(json({ ok: true, id, qr: 'edupage://applogin/?qrlogin=' + encodeURIComponent(school + '#' + code), school }, 200));
  }
  if (path === '/qr/poll') {
    const id = String((body && body.id) || '');
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(id)) return withCors(json({ ok: false, step: 'qr-expired', error: 'This QR code has expired. Show a new one.' }, 400));
    const raw = await env.PUSH_KV.get(qrKey(id));
    if (!raw) return withCors(json({ ok: false, step: 'qr-expired', error: 'This QR code has expired. Show a new one.' }, 400));
    const st = JSON.parse(raw);
    const jar = new CookieJar(); jar.cookies = new Map(JSON.parse(await decryptCredential(env, st.ck)));
    const base = 'https://' + st.sub + '.edupage.org';
    const ans = await qrRpc(jar, base, 'check', { code: st.code });
    if (!ans) return withCors(json({ ok: true, pending: true }, 200));
    if (ans.status === 'FAIL') { await env.PUSH_KV.delete(qrKey(id)); return withCors(json({ ok: false, step: 'qr-expired', error: (ans.err && ans.err.error_text) || 'This QR code has expired. Show a new one.' }, 400)); }
    if (ans.status !== 'OK' || !ans.redirectUrl) return withCors(json({ ok: true, pending: true }, 200));
    await env.PUSH_KV.delete(qrKey(id));
    /* "remember me": a one-tap key for later sign-ins */
    let key = null;
    if (ans.canRemember) {
      try {
        const rem = await qrRpc(jar, base, 'rememberUser', { loginRes: ans, remember_usr: true, remember_pwd: true, remember_2fa: false });
        if (rem && rem.status === 'OK') {
          const page = await (await jarFetch(jar, base + '/login/?cmd=MainLogin')).text();
          const arr = JSON.parse(balancedArrayAfter(page, '"storedUsers":') || '[]');
          key = arr.filter(u => u && u.ph && (!ans.edumeno || u.em === ans.edumeno))[0] || null;
        }
      } catch (e) { key = null; }
    }
    const redirectAbs = new URL(ans.redirectUrl, base).toString();
    const landing = await followRedirects(jar, await jarFetch(jar, redirectAbs), redirectAbs);
    let host = ''; try { host = new URL(landing.url || redirectAbs).hostname; } catch (e) {}
    const hs = /^([a-z0-9-]+)\.edupage\.org$/.exec(host);
    const subdomain = (hs && hs[1] !== 'login1') ? hs[1] : String((key && key.ep) || ans.edupage || st.sub).toLowerCase();
    const sbase = 'https://' + subdomain + '.edupage.org';
    const session = parseUserhome(jar, sbase, await landing.text());
    const username = String((key && key.em) || ans.edumeno || ('qr-' + session.userId));
    const tz = body && validTimeZone(body.tz) ? body.tz : DEFAULT_TZ;
    const label = String((body && body.label) || '').slice(0, 40);
    const accountId = (await sha256Hex(subdomain + ':' + username.toLowerCase())).slice(0, 24);
    const secret = await mintSecret(env, accountId);
    const prev = (await loadAcct(env, accountId)) || { devices: [] };
    const devices = (prev.devices || []).concat([{ h: await sha256Hex(secret), label, createdAt: Date.now() }]).slice(-MAX_DEVICES);
    const acct = { subdomain, username, tz, devices, loginKind: 'qr', updatedAt: Date.now() };
    if (key && key.ph) { acct.encPassword = await encryptCredential(env, String(key.ph)); if (key.ep) acct.edupageParam = String(key.ep); }
    else if (prev.encPassword) acct.encPassword = prev.encPassword;
    acct.encSession = await encryptCredential(env, JSON.stringify(Array.from(jar.cookies.entries())));
    await saveAcct(env, accountId, acct);
    if (ctx && ctx.waitUntil) ctx.waitUntil(syncWithSession(env, accountId, acct, session).catch(() => {}));
    return withCors(json({ ok: true, token: accountId + '.' + secret, accountId, subdomain, username, remembered: !!(key && key.ph) }, 200));
  }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}
/* ---------- School lunch (EduPage canteen) ----------
   Mirrors edupage-api lunches.py: the /menu/ page carries the menu and what
   you ordered (edupageData.<school>.novyListok); ordering, changing or
   signing off posts akcia=ulozJedlaStravnika for one day. */
const LUNCH_CACHE_MS = 3 * 60 * 1000; /* 2.0: a change made on EduPage itself shows up within minutes */
const lunchKey = (id, d) => 'lunch:' + id + ':' + d;
/* Lunch text from EduPage: HTML line breaks become separate lines, tags and entities go. */
function lunchLines(v) {
  return String(v == null ? '' : v).replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split(/\r?\n|\s*\|\s*/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
/* every readable bit of text nested in a dish or meal (the smaller lines EduPage shows under a menu),
   leaving out ids, dates, times, flags and the fields read on their own */
const LUNCH_OWN = /^(nazov|nazovJedla|nazov_jedla|jedlo|name|text|alergenyStr|hmotnostiStr|menusStr|evidencia|choosableMenus|hodnotenia|rows|isCooking|vydaj_od|vydaj_do|zmen_do|druhov_jedal)$/;
const LUNCH_SKIP = /id$|^id|cas|datum|date|time|stav|typ|poradie|order|farba|color|img|url|obr|cena|price/i;
function lunchLeaves(o, out, depth) {
  if (depth > 4 || o == null) return out;
  if (typeof o === 'string') { for (const l of lunchLines(o)) if (/\p{L}{2}/u.test(l) && l.length <= 300 && !/^\d{4}-\d{2}-\d{2}/.test(l) && out.indexOf(l) === -1) out.push(l); return out; }
  if (Array.isArray(o)) { o.forEach(x => lunchLeaves(x, out, depth + 1)); return out; }
  if (typeof o === 'object') for (const k of Object.keys(o)) if (!LUNCH_SKIP.test(k) && !(depth === 0 && LUNCH_OWN.test(k))) lunchLeaves(o[k], out, depth + 1);
  return out;
}
/* which menus a dish belongs to: "A: ", "A, B: ", "Menu A:", or "1: " meaning the first menu */
export function lunchLetters(str, choices) {
  const s = String(str || ''), out = [];
  const add = x => { if (x && out.indexOf(x) === -1) out.push(x); };
  let m; const re = /(?:^|[^A-Za-z])([A-Z])(?![a-z])/g;
  while ((m = re.exec(s))) add(m[1]);
  if (!out.length) { const rd = /\b(\d)\b/g; while ((m = rd.exec(s))) add((choices || [])[+m[1] - 1] || String.fromCharCode(64 + +m[1])); }
  return out;
}
/* 1.82: some schools (sos-it) list every menu as its own block: a "Menu B" label next to its text
   ("polievka : Krúpková domáca 1" + the dish). Find those blocks anywhere in the meal, the way the EduPage
   app shows them. Returns [{ n: 'B', lines: [...] }] in EduPage's order. */
const LUNCH_LABEL = /^menu\s*([A-Z]|\d{1,2})\s*:?$/i;
export function lunchMenuGroups(m) {
  const groups = [], seen = new Set();
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 6) return;
    if (Array.isArray(o)) { o.forEach(x => walk(x, depth + 1)); return; }
    let label = null; const lines = [];
    for (const k of Object.keys(o)) {
      const v = o[k];
      if ((typeof v !== 'string' && typeof v !== 'number') || LUNCH_SKIP.test(k)) continue;
      for (const l of lunchLines(v)) {
        const mm = LUNCH_LABEL.exec(l);
        if (mm) { if (!label) label = mm[1].toUpperCase(); }
        else if (/\p{L}{2}/u.test(l) && l.length <= 300 && lines.indexOf(l) === -1) lines.push(l);
      }
    }
    if (label) {
      const n = /^\d+$/.test(label) ? String.fromCharCode(64 + Math.max(1, +label)) : label;
      if (!seen.has(n)) { seen.add(n); groups.push({ n, lines }); }
    }
    for (const k of Object.keys(o)) { if (depth === 0 && k === 'rows') continue; const v = o[k]; if (v && typeof v === 'object') walk(v, depth + 1); }
  };
  walk(m, 0);
  return groups;
}
/* EduPage names the menus by letter; a few schools key them by number (1 = A) */
function lunchLetter(c, zeroBased) {
  const s = String(c == null ? '' : c).trim();
  if (/^\d{1,2}$/.test(s)) return String.fromCharCode(65 + +s - (zeroBased ? 0 : 1));
  return s.toUpperCase();
}
function lunchChoices(cm) {
  let keys = Array.isArray(cm) ? cm.map((v, i) => (typeof v === 'string' && /^[A-Za-z]$/.test(v) ? v : String(i + 1))) : Object.keys(cm || {});
  const zero = keys.length && keys.every(k => /^\d+$/.test(k)) && keys.some(k => k === '0');
  return keys.map(k => lunchLetter(k, zero)).filter(k => /^[A-Z]$/.test(k));
}
const lunchDishKey = s => String(s || '').toLowerCase().replace(/\s*:\s*/g, ': ').replace(/\s+/g, ' ').trim();
export function lunchShape(listok, from, days) {
  const out = [];
  const d0 = new Date(from + 'T12:00:00Z');
  for (let i = 0; i < days; i++) {
    const iso = new Date(d0.getTime() + i * 86400000).toISOString().slice(0, 10);
    const day = listok[iso];
    if (!day || typeof day !== 'object') continue;
    const meals = [];
    for (const k of ['1', '2', '3']) {
      const m = day[k];
      if (!m || m.isCooking === false) continue;
      const rec = m.evidencia || null;
      const st = rec ? rec.stav : null;
      let choices = lunchChoices(m.choosableMenus);
      let rows = (Array.isArray(m.rows) ? m.rows : (m.rows && typeof m.rows === 'object' ? Object.values(m.rows) : [])).filter(r => r && typeof r === 'object').map(r => {
        const lines = lunchLines(r.nazov || r.nazovJedla || r.nazov_jedla || r.jedlo || r.name || r.text || '');
        const ns = lunchLetters(r.menusStr, choices);
        const sub = lines.slice(1).concat(lunchLeaves(r, [], 0).filter(l => lines.indexOf(l) === -1 && !LUNCH_LABEL.test(l))).slice(0, 12);
        return { n: ns[0] || '', ns, name: lines[0] || '', sub, al: String(r.alergenyStr || '').trim(), w: String(r.hmotnostiStr || '').trim() };
      }).filter(r => r.name || r.sub.length);
      /* menus given as their own blocks: every line goes into that menu's dropdown */
      const groups = lunchMenuGroups(m), used = new Set();
      if (groups.length) {
        /* 2.0: a line the rows already have is the same dish, not a second one (main dishes used to show twice) */
        const byName = new Map(rows.map(r => [lunchDishKey(r.name), r]));
        groups.forEach(g => {
          if (choices.indexOf(g.n) === -1) choices.push(g.n);
          g.lines.forEach(l => {
            used.add(l); const ex = byName.get(lunchDishKey(l));
            if (ex) { if (ex.ns.length && ex.ns.indexOf(g.n) === -1) ex.ns.push(g.n); return; }
            const r = { n: g.n, ns: [g.n], name: l, sub: [], al: '', w: '' }; rows.push(r); byName.set(lunchDishKey(l), r);
          });
        });
        choices.sort();
      }
      if (!choices.length) choices = Array.from(new Set(rows.reduce((a, r) => a.concat(r.ns), []))).sort();
      /* lines that belong to no menu: shown inside every dropdown, never above them; the canteen's code name goes */
      const rowText = new Set(rows.reduce((a, r) => a.concat([r.name], r.sub), []));
      const note = lunchLeaves(m, [], 0).filter(l => !used.has(l) && !rowText.has(l) && !LUNCH_LABEL.test(l) && !/^[a-z0-9-]+$/.test(l)).slice(0, 6);
      /* 2.0: what the person ordered is the menu in evidencia.obj (EduPage's own apps read it the same way); the
         status letter differs between schools, so only a sign-off record (X / AX) means "signed off" */
      const objRaw = rec && rec.obj != null ? String(rec.obj).trim() : '';
      const signedOff = !!rec && (/^A?X$/i.test(String(st || '').trim()) || /^AX$/i.test(objRaw));
      const ckeys = m.choosableMenus && !Array.isArray(m.choosableMenus) ? Object.keys(m.choosableMenus) : [];
      const zeroKeys = ckeys.length > 0 && ckeys.every(x => /^\d+$/.test(x)) && ckeys.indexOf('0') !== -1;
      let ordered = null;
      if (rec && !signedOff) {
        if (objRaw) { const L = lunchLetter(objRaw, zeroKeys); if (/^[A-Z]$/.test(L)) ordered = L; }
        else if (/^[VA]$/i.test(String(st || '').trim())) ordered = choices[0] || 'A';
      }
      meals.push({
        k, title: lunchLines(m.nazov).join(' '), from: m.vydaj_od || '', to: m.vydaj_do || '', until: m.zmen_do || '',
        choices, ordered, off: signedOff, st: rec ? String(st == null ? '' : st).slice(0, 4) : '',
        rows, note
      });
    }
    if (meals.length) out.push({ date: iso, meals });
  }
  return out;
}
async function lunchFetch(session, subdomain, from) {
  const res = await jarFetch(session.jar, session.base + '/menu/?date=' + from.replace(/-/g, ''));
  if (!res.ok) throw new StepError('lunch-page', 'HTTP ' + res.status + ' loading the lunch menu');
  const html = await res.text();
  const at = html.indexOf('edupageData:');
  if (at === -1) return { none: true };
  const raw = extractBalancedJsonObject(html, at);
  let data; try { data = JSON.parse(raw); } catch (e) { throw new StepError('lunch-parse', 'Could not read the lunch menu.'); }
  const school = data[subdomain] || data[Object.keys(data)[0]] || {};
  const listok = school.novyListok;
  if (!listok || typeof listok !== 'object') return { none: true };
  const boarder = listok.addInfo && listok.addInfo.stravnikid;
  return { boarder: boarder ? String(boarder) : '', listok };
}
async function handleLunch(request, env, path) {
  const auth = await authenticate(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'This device is not logged in.' }, 401));
  const acct = auth.acct;
  if (path === '/lunch' && request.method === 'GET') {
    const q = new URL(request.url).searchParams.get('from') || '';
    const from = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : new Date().toISOString().slice(0, 10);
    const fresh = new URL(request.url).searchParams.get('fresh') === '1';
    if (!fresh) {
      const c = await env.PUSH_KV.get(lunchKey(auth.id, from));
      if (c) { try { const o = JSON.parse(c); if (Date.now() - o.at < LUNCH_CACHE_MS) return withCors(json(Object.assign({ ok: true, cached: true }, o.v), 200)); } catch (e) {} }
    }
    let session;
    try { session = await eduSession(env, acct, auth.id); }
    catch (e) {
      const c = await env.PUSH_KV.get(lunchKey(auth.id, from));
      if (c && e && /^(login-budget|login-paused)$/.test(e.step)) { try { return withCors(json(Object.assign({ ok: true, cached: true, stale: true }, JSON.parse(c).v), 200)); } catch (e2) {} }
      throw e;
    }
    const got = await lunchFetch(session, acct.subdomain, from);
    const v = got.none ? { none: true, days: [] } : { days: lunchShape(got.listok, from, 14), updatedAt: Date.now() };
    await env.PUSH_KV.put(lunchKey(auth.id, from), JSON.stringify({ at: Date.now(), v }), { expirationTtl: 2 * 86400 });
    return withCors(json(Object.assign({ ok: true }, v), 200));
  }
  if (path === '/lunch/order' && request.method === 'POST') {
    let body; try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
    const date = String((body && body.date) || ''), meal = String((body && body.meal) || '2'), choice = String((body && body.choice) || '');
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(body && body.from || '')) ? body.from : date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[123]$/.test(meal) || !/^([A-Z]|AX)$/.test(choice)) return withCors(json({ ok: false, step: 'lunch-fields', error: 'Pick a day and a menu.' }, 400));
    const session = await eduSession(env, acct, auth.id);
    const got = await lunchFetch(session, acct.subdomain, date);
    if (got.none || !got.boarder) return withCors(json({ ok: false, step: 'lunch-none', error: 'Your school has no lunches on EduPage.' }, 400));
    /* the app always says letters; a school that keys its menus by number gets its own key back */
    let send = choice;
    const cm = got.listok && got.listok[date] && got.listok[date][meal] && got.listok[date][meal].choosableMenus;
    const ckeys = cm && !Array.isArray(cm) ? Object.keys(cm) : [];
    if (choice !== 'AX' && ckeys.length && ckeys.every(k => /^\d+$/.test(k))) { const zero = ckeys.indexOf('0') !== -1; const hit = ckeys.find(k => lunchLetter(k, zero) === choice); if (hit) send = hit; }
    const res = await jarFetch(session.jar, session.base + '/menu/', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: toFormUrlEncoded({ akcia: 'ulozJedlaStravnika', jedlaStravnika: JSON.stringify({ stravnikid: got.boarder, mysqlDate: date, jids: { [meal]: send }, view: 'pc_listok', pravo: 'Student' }) })
    });
    let ans = null; try { ans = JSON.parse(await res.text()); } catch (e) {}
    if (!ans || ans.error !== '') return withCors(json({ ok: false, step: 'lunch-refused', error: 'EduPage did not accept the change' + (ans && ans.error ? ': ' + String(ans.error).slice(0, 120) : '') + '.' }, 502));
    const again = await lunchFetch(session, acct.subdomain, from);
    const v = again.none ? { none: true, days: [] } : { days: lunchShape(again.listok, from, 14), updatedAt: Date.now() };
    await env.PUSH_KV.put(lunchKey(auth.id, from), JSON.stringify({ at: Date.now(), v }), { expirationTtl: 2 * 86400 });
    return withCors(json(Object.assign({ ok: true }, v), 200));
  }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}
/* ---------- Safety layer ----------
   Every answer gets safe headers (no sniffing, no referrer, no caching of
   private JSON) and every caller a request budget per minute, tighter on
   sign-in, username lookups, friend requests and uploads, so guessing and
   spamming are slowed down. The budget is kept per Worker instance: it is a
   brake, not an exact meter. */
/* ---------- Apple Calendar (iCloud CalDAV) ----------
   Apple has no sign-in button for calendars, so a person makes an
   app-specific password at account.apple.com and the relay talks to iCloud's
   CalDAV server with it. The password is sealed with the account's own key
   (never stored or returned in plain text) and is only used to list upcoming
   events and to add Orbit reminders as events. */
const ICLOUD_DAV = 'https://caldav.icloud.com';
const ACAL_DOC = 'acal';
const acalKey = (id) => 'acal:' + id;

function xmlUnescape(s) {
  return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
/* A tolerant reader for DAV multistatus answers: any namespace prefix, no DOM. */
function davResponses(xml) {
  return String(xml || '').split(/<(?:[A-Za-z0-9_-]+:)?response(?=[\s>])[^>]*>/).slice(1).map(chunk => chunk.split(/<\/(?:[A-Za-z0-9_-]+:)?response>/)[0]);
}
function davTag(xml, name) {
  const m = new RegExp('<(?:[A-Za-z0-9_-]+:)?' + name + '(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?' + name + '>)').exec(xml || '');
  return m ? (m[1] == null ? '' : m[1]) : null;
}
function davHref(xml) { const h = davTag(xml, 'href'); return h == null ? '' : xmlUnescape(h).trim(); }

function acalHostOk(u) { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)icloud\.com$/i.test(x.hostname); } catch (e) { return false; } }
async function davFetch(url, method, auth, body, depth) {
  if (!acalHostOk(url)) { const e = new Error('That is not an iCloud address.'); e.step = 'apple-dav'; throw e; }
  const headers = { 'Authorization': 'Basic ' + btoa(auth.u + ':' + auth.p), 'Content-Type': 'application/xml; charset=utf-8', 'User-Agent': 'Notesino/1.0' };
  if (depth != null) headers.Depth = String(depth);
  /* follow redirects ourselves (iCloud sends you on to your own pNN server) so the
     credentials go along, but only to Apple's own hosts */
  let res, hops = 0;
  for (;;) {
    res = await fetch(url, { method, headers, body, redirect: 'manual' });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get('Location') : null;
    if (!loc || hops++ >= 4) break;
    const next = new URL(loc, url);
    if (next.protocol !== 'https:' || !/(^|\.)icloud\.com$/i.test(next.hostname)) { const e = new Error('iCloud sent the request somewhere unexpected.'); e.step = 'apple-dav'; throw e; }
    url = next.toString();
  }
  const text = await res.text().catch(() => '');
  if (res.status === 401 || res.status === 403) { const e = new Error('Apple did not accept that Apple ID and app-specific password.'); e.step = 'apple-auth'; e.status = 401; throw e; }
  if (res.status >= 400) { const e = new Error('iCloud Calendar answered ' + res.status + '.'); e.step = 'apple-dav'; throw e; }
  return { text, url };
}
function davAbs(base, href) { try { return new URL(href, base).toString(); } catch (e) { return href; } }

async function acalDiscover(auth) {
  const p1 = await davFetch(ICLOUD_DAV + '/', 'PROPFIND', auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>', 0);
  const cup = davTag(p1.text, 'current-user-principal');
  const principal = cup ? davHref(cup) : '';
  if (!principal) { const e = new Error('iCloud did not say where your calendars are.'); e.step = 'apple-discover'; throw e; }
  const pUrl = davAbs(p1.url, principal);
  const p2 = await davFetch(pUrl, 'PROPFIND', auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>', 0);
  const hs = davTag(p2.text, 'calendar-home-set');
  const home = hs ? davAbs(p2.url, davHref(hs)) : '';
  if (!home) { const e = new Error('iCloud did not list a calendar home.'); e.step = 'apple-discover'; throw e; }
  const p3 = await davFetch(home, 'PROPFIND', auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop><d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/></d:prop></d:propfind>', 1);
  const cals = [];
  for (const r of davResponses(p3.text)) {
    const rt = davTag(r, 'resourcetype') || '';
    if (!/<(?:[A-Za-z0-9_-]+:)?calendar[\s/>]/.test(rt)) continue;
    const comps = davTag(r, 'supported-calendar-component-set');
    if (comps != null && comps !== '' && !/VEVENT/i.test(comps)) continue;
    const priv = davTag(r, 'current-user-privilege-set');
    const ro = priv != null && priv !== '' && !/<(?:[A-Za-z0-9_-]+:)?(write|write-content|all)[\s/>]/.test(priv);
    const href = davAbs(home, davHref(r));
    const color = (xmlUnescape(davTag(r, 'calendar-color') || '').trim().match(/^#[0-9a-f]{6}/i) || [''])[0];
    cals.push({ href, name: xmlUnescape(davTag(r, 'displayname') || '').trim().slice(0, 60) || 'Calendar', color, ro });
  }
  if (!cals.length) { const e = new Error('No calendars were found in this iCloud account.'); e.step = 'apple-discover'; throw e; }
  return { home, cals };
}

/* ----- a small iCalendar reader: enough for start, end, title and repeats ----- */
function icsUnfold(t) { return String(t || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
function icsText(v) { return String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1'); }
function tzOffsetMs(tz, utcMs) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = {}; for (const x of f.formatToParts(new Date(utcMs))) p[x.type] = x.value;
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - utcMs;
  } catch (e) { return 0; }
}
function icsDate(line) {
  const i = line.indexOf(':'); if (i < 0) return null;
  const params = line.slice(0, i), v = line.slice(i + 1).trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(v); if (!m) return null;
  if (!m[4]) return { date: m[1] + '-' + m[2] + '-' + m[3], ms: Date.UTC(+m[1], +m[2] - 1, +m[3]) };
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (m[7]) return { ms: local };
  const tz = (/TZID=("?)([^;:"]+)\1/.exec(params) || [])[2];
  if (!tz) return { ms: local, floating: true };
  let ms = local - tzOffsetMs(tz, local); ms = local - tzOffsetMs(tz, ms);
  return { ms };
}
function icsEvents(ics, calName) {
  const out = [];
  for (const block of icsUnfold(ics).split('BEGIN:VEVENT').slice(1)) {
    const body = block.split('END:VEVENT')[0], lines = body.split('\n');
    const get = (k) => lines.find(l => l.toUpperCase().startsWith(k + ':') || l.toUpperCase().startsWith(k + ';')) || '';
    const s = icsDate(get('DTSTART')); if (!s) continue;
    if (/^STATUS:CANCELLED/im.test(body)) continue;
    const e = icsDate(get('DTEND'));
    const uid = (get('UID').split(':').slice(1).join(':') || '').trim();
    const sum = icsText(get('SUMMARY').split(':').slice(1).join(':'));
    const repeats = !!get('RRULE') || !!get('RECURRENCE-ID');
    out.push({ id: uid + '|' + s.ms, summary: sum.slice(0, 200), allDay: !!s.date, date: s.date || null, start: s.ms, end: e ? e.ms : null, floating: !!s.floating, recurringEventId: repeats ? uid : null, notesino: /^X-NOTESINO:1/im.test(body) || /DESCRIPTION:Added from Notesino/i.test(body), cal: calName });
  }
  return out;
}

async function acalLoad(env, id) {
  const raw = await env.PUSH_KV.get(acalKey(id));
  if (!raw) return null;
  try { return JSON.parse(await openDoc(env, id, ACAL_DOC, raw)); } catch (e) { return null; }
}
async function acalSave(env, id, doc) { await env.PUSH_KV.put(acalKey(id), await sealDoc(env, id, ACAL_DOC, JSON.stringify(doc))); }
function acalPublic(doc) {
  const u = doc.u || '', at = u.indexOf('@');
  return { connected: true, appleId: at > 1 ? u[0] + '•••' + u.slice(at - 1) : u.slice(0, 2) + '•••', calendars: doc.cals.filter(c => !c.ro).map(c => ({ href: c.href, name: c.name, color: c.color })), target: doc.target };
}

async function handleApple(request, env, path) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  const id = auth.id;
  let body = {}; if (request.method === 'POST') { try { body = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); } }

  if (path === '/me/apple/connect') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    if (!(await userDataKey(env, id))) return withCors(json({ ok: false, step: 'no-key', error: 'This relay has no encryption key, so it will not keep an Apple password.' }, 503));
    const u = String(body.appleId || '').trim().slice(0, 120), p = String(body.password || '').replace(/\s+/g, '').slice(0, 64);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u)) return withCors(json({ ok: false, step: 'apple-id', error: 'Enter the email address of your Apple ID.' }, 400));
    if (!/^[a-z]{4}-?[a-z]{4}-?[a-z]{4}-?[a-z]{4}$/i.test(p)) return withCors(json({ ok: false, step: 'apple-password', error: 'Use an app-specific password (it looks like abcd-efgh-ijkl-mnop), not your normal Apple password.' }, 400));
    const pw = p.replace(/-/g, '').toLowerCase().replace(/(.{4})(?!$)/g, '$1-');
    const found = await acalDiscover({ u, p: pw });
    const writable = found.cals.filter(c => !c.ro);
    const pick = writable.find(c => /^(home|domov|calendar|kalendár|kalendar|personal)$/i.test(c.name)) || writable[0] || found.cals[0];
    const doc = { u, p: pw, home: found.home, cals: found.cals, target: pick.href, at: Date.now() };
    await acalSave(env, id, doc);
    return withCors(json(Object.assign({ ok: true }, acalPublic(doc)), 200));
  }
  const doc = await acalLoad(env, id);
  if (path === '/me/apple') {
    if (request.method === 'POST' && body.target && doc) {
      if (!doc.cals.some(c => c.href === body.target && !c.ro)) return withCors(json({ ok: false, error: 'That calendar is not in your iCloud account.' }, 400));
      doc.target = body.target; await acalSave(env, id, doc);
    }
    return withCors(json(Object.assign({ ok: true }, doc ? acalPublic(doc) : { connected: false }), 200));
  }
  if (path === '/me/apple/disconnect') {
    await env.PUSH_KV.delete(acalKey(id));
    return withCors(json({ ok: true, connected: false }, 200));
  }
  if (!doc) return withCors(json({ ok: false, step: 'apple-not-connected', error: 'Apple Calendar is not connected.' }, 400));
  const dauth = { u: doc.u, p: doc.p };

  /* 1.99: remove one event Orbit made (same file name as when it was added) */
  const acalTargetUrl = (rid) => {
    const target = (doc.cals.find(c => c.href === doc.target && !c.ro) || doc.cals.find(c => !c.ro) || {}).href;
    return target && acalHostOk(target) ? target.replace(/\/?$/, '/') + encodeURIComponent('notesino-' + rid) + '.ics' : '';
  };
  const davBasic = 'Basic ' + btoa(dauth.u + ':' + dauth.p);
  if (path === '/me/apple/event/delete') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    const rid = String(body.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64), url = rid && acalTargetUrl(rid);
    if (!url) return withCors(json({ ok: false, error: 'Missing event details.' }, 400));
    const res = await fetch(url, { method: 'DELETE', headers: { 'Authorization': davBasic, 'User-Agent': 'Notesino/1.0' } });
    if (res.status === 401 || res.status === 403) return withCors(json({ ok: false, step: 'apple-auth', error: 'Apple did not accept the saved app-specific password. Connect Apple Calendar again.' }, 400));
    if (res.status >= 400 && res.status !== 404) return withCors(json({ ok: false, step: 'apple-dav', error: 'iCloud Calendar answered ' + res.status + '.' }, 502));
    return withCors(json({ ok: true, removed: res.status < 400 }, 200));
  }
  /* 1.99: "Test connection": log in, list calendars, write a test event, read it back, delete it.
     Every step reports for itself so a person can send a screenshot instead of guessing. */
  if (path === '/me/apple/test') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    const steps = [], t0 = Date.now(); let revoked = false, failed = false, cleanup = '';
    const run = async (key, fn) => {
      if (failed) { steps.push({ key, ok: null }); return; }
      const t = Date.now();
      try { const detail = await fn(); steps.push({ key, ok: true, ms: Date.now() - t, detail: detail || '' }); }
      catch (e) {
        failed = true; if (e && (e.step === 'apple-auth' || e.status === 401)) revoked = true;
        steps.push({ key, ok: false, ms: Date.now() - t, error: String((e && e.message) || 'Something went wrong.').slice(0, 200), revoked: e && e.step === 'apple-auth' ? true : undefined });
      }
    };
    let cals = null;
    await run('login', async () => { await davFetch(ICLOUD_DAV + '/', 'PROPFIND', dauth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>', 0); });
    await run('calendars', async () => { cals = await acalDiscover(dauth); const w = cals.cals.filter(c => !c.ro); if (!w.length) { const e = new Error('None of your iCloud calendars can be written to.'); e.step = 'apple-discover'; throw e; } return cals.cals.length + '/' + w.length; });
    const rid = 'test-' + Math.random().toString(36).slice(2, 10), url = cals ? acalTargetUrl(rid) : '';
    await run('write', async () => {
      if (!url) { const e = new Error('No calendar to write to.'); e.step = 'apple-discover'; throw e; }
      const st = new Date(Date.now() + 30 * 86400000), stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const body2 = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Notesino//Test//EN', 'BEGIN:VEVENT', 'UID:notesino-' + rid + '@notesino.app', 'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(st), 'DTEND:' + stamp(new Date(st.getTime() + 600000)), 'SUMMARY:Orbit connection test (you can delete this)', 'X-NOTESINO:1', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
      cleanup = url;
      const res = await fetch(url, { method: 'PUT', headers: { 'Authorization': davBasic, 'Content-Type': 'text/calendar; charset=utf-8', 'User-Agent': 'Notesino/1.0' }, body: body2 });
      if (res.status === 401 || res.status === 403) { const e = new Error('Apple did not accept the saved app-specific password.'); e.step = 'apple-auth'; throw e; }
      if (res.status >= 400) { const e = new Error('iCloud Calendar answered ' + res.status + ' when writing.'); e.step = 'apple-dav'; throw e; }
    });
    await run('read', async () => {
      const res = await fetch(url, { method: 'GET', headers: { 'Authorization': davBasic, 'User-Agent': 'Notesino/1.0' } });
      const txt = await res.text().catch(() => '');
      if (res.status >= 400) { const e = new Error('iCloud Calendar answered ' + res.status + ' when reading it back.'); e.step = 'apple-dav'; throw e; }
      if (txt.indexOf('notesino-' + rid) < 0) { const e = new Error('The event was written but could not be read back.'); e.step = 'apple-dav'; throw e; }
    });
    /* always try to remove the test event, even when reading it back failed */
    if (cleanup) {
      const t = Date.now();
      try {
        const res = await fetch(cleanup, { method: 'DELETE', headers: { 'Authorization': davBasic, 'User-Agent': 'Notesino/1.0' } });
        if (res.status >= 400 && res.status !== 404) throw new Error('iCloud Calendar answered ' + res.status + ' when deleting it.');
        steps.push({ key: 'delete', ok: true, ms: Date.now() - t });
      } catch (e) { steps.push({ key: 'delete', ok: false, ms: Date.now() - t, error: String(e.message).slice(0, 200) }); }
    } else steps.push({ key: 'delete', ok: null });
    const allOk = steps.every(x => x.ok === true);
    return withCors(json({ ok: true, passed: allOk, revoked, steps, ms: Date.now() - t0 }, 200));
  }

  if (path === '/me/apple/events') {
    const days = Math.max(1, Math.min(31, +(new URL(request.url).searchParams.get('days')) || 14));
    const now = new Date(), until = new Date(now.getTime() + days * 86400000);
    const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const q = '<?xml version="1.0"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data><c:expand start="' + stamp(now) + '" end="' + stamp(until) + '"/></c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="' + stamp(now) + '" end="' + stamp(until) + '"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>';
    let events = [], failed = 0;
    for (const c of doc.cals.slice(0, 12)) {
      try {
        const r = await davFetch(c.href, 'REPORT', dauth, q, 1);
        for (const resp of davResponses(r.text)) { const cd = davTag(resp, 'calendar-data'); if (cd) events = events.concat(icsEvents(xmlUnescape(cd), c.name)); }
      } catch (e) { if (e.status === 401) throw e; failed++; }
    }
    const lo = now.getTime() - 86400000, hi = until.getTime();
    events = events.filter(e => (e.end || e.start) >= lo && e.start <= hi).sort((a, b) => a.start - b.start).slice(0, 300);
    return withCors(json({ ok: true, events, failed }, 200));
  }
  if (path === '/me/apple/event') {
    if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
    const rid = String(body.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    const start = +body.start, end = +body.end;
    const title = String(body.title || '').replace(/[\r\n]+/g, ' ').slice(0, 200);
    if (!rid || !isFinite(start) || !isFinite(end) || end < start || !title) return withCors(json({ ok: false, error: 'Missing event details.' }, 400));
    const esc = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
    const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = (ms) => { const d = new Date(ms + (+body.tzOffset || 0) * -60000); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0'); };
    const uid = 'notesino-' + rid + '@notesino.app';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Notesino//Reminders//EN', 'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp(Date.now()), 'SUMMARY:' + esc(title), 'DESCRIPTION:Added from Orbit', 'X-NOTESINO:1'];
    if (body.allDay) lines.push('DTSTART;VALUE=DATE:' + day(start), 'DTEND;VALUE=DATE:' + day(end));
    else lines.push('DTSTART:' + stamp(start), 'DTEND:' + stamp(end));
    const alarm = Math.max(0, Math.min(1440, body.alarm == null ? 10 : +body.alarm || 0));
    if (alarm || body.alarm === 0) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(title), 'TRIGGER:-PT' + alarm + 'M', 'END:VALARM');
    lines.push('END:VEVENT', 'END:VCALENDAR');
    const target = (doc.cals.find(c => c.href === doc.target && !c.ro) || doc.cals.find(c => !c.ro) || {}).href;
    if (!target || !acalHostOk(target)) return withCors(json({ ok: false, error: 'None of your iCloud calendars can be written to.' }, 400));
    /* the file name comes from the reminder, so adding it twice just updates the same event */
    const url = target.replace(/\/?$/, '/') + encodeURIComponent('notesino-' + rid) + '.ics';
    const res = await fetch(url, { method: 'PUT', headers: { 'Authorization': 'Basic ' + btoa(dauth.u + ':' + dauth.p), 'Content-Type': 'text/calendar; charset=utf-8', 'User-Agent': 'Notesino/1.0' }, body: lines.join('\r\n') + '\r\n' });
    if (res.status === 401 || res.status === 403) return withCors(json({ ok: false, step: 'apple-auth', error: 'Apple did not accept the saved app-specific password. Connect Apple Calendar again.' }, 400));
    if (res.status >= 400) return withCors(json({ ok: false, step: 'apple-dav', error: 'iCloud Calendar answered ' + res.status + '.' }, 502));
    return withCors(json({ ok: true }, 200));
  }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}

const RATE = new Map();
const RATE_RULES = [[/^\/admin\//, 60], [/^\/consent\//, 30], [/^\/(profile\/google|auth\/login)$/, 20], [/^\/users\/find$/, 30], [/^\/friends\/request$/, 20], [/^\/me\/profile$/, 40], [/^\/me\/(delete|logout-all)$/, 10], [/^\/me\/apple\/connect$/, 8], [/^\/share\/set$/, 60], [/^\/me\/apple\/(events|event)$/, 60], [/^\/rooms$/, 30], [/^\/me\/sync\/push$/, 240], [/^\/me\/widget-data$/, 30], [/^\/photos\//, 300], [/^\/files\//, 200], [/^\/lunch/, 30], [/^\/qr\/start$/, 12], [/^\/qr\/poll$/, 60]];
function rateLimited(request, path) {
  let limit = 900, bucket = '*';
  for (const [re, n] of RATE_RULES) if (re.test(path)) { limit = n; bucket = re.source; break; }
  const who = request.headers.get('CF-Connecting-IP') || 'local';
  const k = who + '|' + bucket, now = Date.now();
  let r = RATE.get(k);
  if (!r || now - r.t > 60000) { r = { t: now, n: 0 }; RATE.set(k, r); }
  r.n++;
  if (RATE.size > 20000) RATE.clear();
  return r.n > limit;
}

function withSafety(res) {
  if (!res || res.status === 101 || res.webSocket) return res;
  try {
    const h = res.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('Referrer-Policy', 'no-referrer');
    h.set('Strict-Transport-Security', 'max-age=31536000');
    if ((h.get('Content-Type') || '').indexOf('application/json') === 0) {
      if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store');
      h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
  } catch (e) {}
  return res;
}

/* ===================================================================================================
   1.99 Privacy and the owner console

   - Consent: before anything is stored in the cloud a person agrees to the privacy policy and chooses
     whether to share with friends and whether to sync. (2.0.2: there is no age question or parent step.)
   - The e-mail address is stored encrypted (AES-GCM with the same key as the EduPage logins).
   - The owner console (/admin/*) is open only to the Google account(s) in ADMIN_EMAIL. Every look at
     personal data is written to an audit log. NO endpoint here ever returns a password: EduPage and
     Apple logins stay encrypted and only the relay itself can use them to sync.
   - A daily health check logs in to a test EduPage account and warns the owner when EduPage changed.
   =================================================================================================== */
const POLICY_VERSION = 1;
const ADMIN_TOKEN_TTL = 3600;
const CONSENT_BLOCKING = { withdrawn: 1 };

function adminEmails(env) { return String(env.ADMIN_EMAIL || '').toLowerCase().split(/[\s,;]+/).filter(Boolean); }
async function hmacHex(env, text) {
  const key = await crypto.subtle.importKey('raw', b64urlDecode(credKeySecret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return Array.from(sig).map(b => b.toString(16).padStart(2, '0')).join('');
}
function maskEmail(e) { const t = String(e || ''), at = t.indexOf('@'); return at > 0 ? t.slice(0, 1) + '***' + t.slice(at) : ''; }
const consentKey = (id) => 'consent:' + id;

/* -------- consent -------- */
/* 2.0.2: the under-16 parent step is gone. Records left waiting for a parent become active (and lose the age
   data) the first time they are read, so nobody stays blocked. */
async function loadConsent(env, id) {
  let c; try { const r = await env.PUSH_KV.get(consentKey(id)); c = r ? JSON.parse(r) : null; } catch (e) { return null; }
  if (c && (c.status === 'pending-parent' || 'ageBand' in c || 'parentEmailEnc' in c || 'parentOk' in c)) {
    if (c.status === 'pending-parent') c.status = 'active';
    delete c.ageBand; delete c.parentEmailEnc; delete c.parentOk; delete c.parentAt;
    try { await env.PUSH_KV.put(consentKey(id), JSON.stringify(c)); } catch (e) {}
  }
  return c;
}
async function handleConsent(request, env, path) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  if (path === '/me/consent' && request.method === 'GET') return withCors(json({ ok: true, policyVersion: POLICY_VERSION, consent: publicConsent(await loadConsent(env, auth.id)) }, 200));
  if (path === '/me/consent/withdraw' && request.method === 'POST') {
    const c = (await loadConsent(env, auth.id)) || { v: POLICY_VERSION, items: {} };
    c.status = 'withdrawn'; c.items = { terms: false, sharing: false, sync: false }; c.withdrawnAt = Date.now();
    await env.PUSH_KV.put(consentKey(auth.id), JSON.stringify(c));
    return withCors(json({ ok: true, consent: publicConsent(c) }, 200));
  }
  if (path === '/me/consent' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch (e) { return withCors(json({ ok: false, step: 'request-body', error: 'Invalid JSON body' }, 400)); }
    const items = { terms: !!(b.items && b.items.terms), sharing: !!(b.items && b.items.sharing), sync: !!(b.items && b.items.sync) };
    if (!items.terms) return withCors(json({ ok: false, step: 'consent-terms', error: 'The privacy policy has to be accepted to use an account.' }, 400));
    const c = { v: POLICY_VERSION, at: Date.now(), items, status: 'active' };
    await env.PUSH_KV.put(consentKey(auth.id), JSON.stringify(c));
    return withCors(json({ ok: true, consent: publicConsent(c) }, 200));
  }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}
function publicConsent(c) { return c ? { v: c.v, at: c.at, items: c.items, status: c.status, current: c.v === POLICY_VERSION } : null; }
/* sync, EduPage and calendar linking stop only after consent is withdrawn */
async function consentGate(request, env) {
  if (request.method === 'OPTIONS' || !request.headers.get('Authorization')) return null;
  const auth = await authenticateUser(request, env); if (!auth) return null;
  const c = await loadConsent(env, auth.id);
  if (c && CONSENT_BLOCKING[c.status]) return withCors(json({ ok: false, step: 'consent-required', error: 'Consent was withdrawn.', consent: publicConsent(c) }, 403));
  return null;
}
/* "Download my data": what is stored about the signed-in person, without any secret */
async function handleMeExport(request, env) {
  const auth = await authenticateUser(request, env);
  if (!auth) return withCors(json({ ok: false, step: 'unauthorized', error: 'Not signed in.' }, 401));
  return withCors(json({ ok: true, data: await exportPerson(env, auth.id, auth.user, true) }, 200));
}
async function exportPerson(env, id, user, includeEmail) {
  const index = await loadSyncIndex(env, id).catch(() => ({}));
  return {
    id, createdAt: user.createdAt, lastSeen: user.lastSeen, name: user.name, picture: user.picture, email: includeEmail ? (user.email || '') : maskEmail(user.email),
    devices: (user.devices || []).map(d => ({ label: d.label || '', createdAt: d.createdAt })),
    consent: publicConsent(await loadConsent(env, id)),
    services: { edupage: !!user.eduAccountId, google: !!user.gRefresh, apple: !!(await env.PUSH_KV.get(acalKey(id))) },
    syncedDocuments: Object.keys(index || {}).length
  };
}

/* -------- owner console -------- */
async function auditLog(env, who, action, target, extra) {
  const k = 'audit:' + String(9999999999999 - Date.now()).padStart(13, '0') + ':' + b64urlEncode(crypto.getRandomValues(new Uint8Array(4)));
  await env.PUSH_KV.put(k, JSON.stringify({ at: Date.now(), who, action, target: target || '', extra: extra || '' }), { expirationTtl: 400 * 86400 });
}
async function adminAuth(request, env) {
  const m = /^Bearer\s+adm\.([A-Za-z0-9_-]{30,80})$/.exec(request.headers.get('Authorization') || ''); if (!m) return null;
  const raw = await env.PUSH_KV.get('admin:' + await sha256Hex(m[1])); if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
async function adminLogin(request, env) {
  if (request.method !== 'POST') return withCors(json({ ok: false, error: 'Use POST' }, 405));
  const ip = request.headers.get('CF-Connecting-IP') || 'local', failKey = 'adminfail:' + await sha256Hex(ip);
  const fails = parseInt((await env.PUSH_KV.get(failKey)) || '0', 10);
  if (fails >= 5) return withCors(json({ ok: false, step: 'admin-locked', error: 'Too many tries. Wait 15 minutes.' }, 429));
  const bad = async (why) => { await env.PUSH_KV.put(failKey, String(fails + 1), { expirationTtl: 900 }); await auditLog(env, 'unknown', 'admin-login-failed', '', why); return withCors(json({ ok: false, step: 'admin-denied', error: 'This account is not allowed here.' }, 403)); };
  if (!adminEmails(env).length) return withCors(json({ ok: false, step: 'admin-not-configured', error: 'The owner console is not set up (ADMIN_EMAIL is missing).' }, 503));
  let b; try { b = await request.json(); } catch (e) { return withCors(json({ ok: false, error: 'Invalid JSON body' }, 400)); }
  const at = String((b && b.accessToken) || ''); if (at.length < 20 || at.length > 4096) return bad('no token');
  const info = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(at));
  const ti = info.ok ? await info.json().catch(() => null) : null;
  if (!ti || (ti.aud || ti.azp) !== env.GOOGLE_CLIENT_ID) return bad('token not ours');
  const ui = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + at } });
  const pr = ui.ok ? await ui.json().catch(() => null) : null;
  const email = pr && pr.email_verified !== false ? String(pr.email || '').toLowerCase() : '';
  if (!email || adminEmails(env).indexOf(email) === -1) return bad('not an owner');
  const tok = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
  await env.PUSH_KV.put('admin:' + await sha256Hex(tok), JSON.stringify({ email: maskEmail(email), at: Date.now() }), { expirationTtl: ADMIN_TOKEN_TTL });
  await env.PUSH_KV.delete(failKey); await auditLog(env, maskEmail(email), 'admin-login', '');
  return withCors(json({ ok: true, token: 'adm.' + tok, expiresIn: ADMIN_TOKEN_TTL }, 200));
}
async function listAllUserIds(env, max) {
  const ids = []; let cursor;
  do { const l = await env.PUSH_KV.list({ prefix: 'user:', cursor }); for (const k of l.keys) ids.push(k.name.slice(5)); cursor = l.list_complete ? undefined : l.cursor; } while (cursor && ids.length < (max || 5000));
  return ids;
}
async function adminSummary(env, id, reveal) {
  const u = await loadUser(env, id); if (!u) return null; const c = await loadConsent(env, id);
  return { id, name: u.name, email: reveal ? (u.email || '') : maskEmail(u.email), createdAt: u.createdAt, lastSeen: u.lastSeen, devices: (u.devices || []).length,
    consent: c ? { status: c.status, v: c.v, items: c.items } : null, services: { edupage: !!u.eduAccountId, google: !!u.gRefresh } };
}
async function handleAdmin(request, env, path) {
  if (path === '/admin/login') return adminLogin(request, env);
  const who = await adminAuth(request, env);
  if (!who) return withCors(json({ ok: false, step: 'admin-unauthorized', error: 'Sign in again.' }, 401));
  const url = new URL(request.url), id = String(url.searchParams.get('id') || '');
  const needId = () => (/^[0-9a-f]{24}$/.test(id) ? null : withCors(json({ ok: false, error: 'Bad id' }, 400)));
  if (path === '/admin/stats') {
    const ids = await listAllUserIds(env), now = Date.now(), day = 86400000, perDay = {}, st = { users: ids.length, new7: 0, new30: 0, active7: 0, consent: {}, noConsent: 0, edupage: 0 };
    for (const uid of ids) { const u = await loadUser(env, uid); if (!u) continue; const c = await loadConsent(env, uid);
      if (u.createdAt > now - 7 * day) st.new7++; if (u.createdAt > now - 30 * day) { st.new30++; const d = new Date(u.createdAt).toISOString().slice(0, 10); perDay[d] = (perDay[d] || 0) + 1; }
      if (u.lastSeen > now - 7 * day) st.active7++; if (u.eduAccountId) st.edupage++;
      if (c) st.consent[c.status] = (st.consent[c.status] || 0) + 1; else st.noConsent++; }
    return withCors(json({ ok: true, stats: st, signupsPerDay: perDay, policyVersion: POLICY_VERSION }, 200));
  }
  if (path === '/admin/users') {
    const reveal = url.searchParams.get('reveal') === '1', ids = await listAllUserIds(env), out = [];
    for (const uid of ids.slice(0, 500)) { const s = await adminSummary(env, uid, reveal); if (s) out.push(s); }
    out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    await auditLog(env, who.email, reveal ? 'users-list-with-email' : 'users-list', '', String(out.length));
    return withCors(json({ ok: true, users: out }, 200));
  }
  if (path === '/admin/export') { const bad = needId(); if (bad) return bad; const u = await loadUser(env, id); if (!u) return withCors(json({ ok: false, error: 'No such person' }, 404));
    await auditLog(env, who.email, 'export', id); return withCors(json({ ok: true, data: await exportPerson(env, id, u, true) }, 200)); }
  if (path === '/admin/delete' && request.method === 'POST') { const bad = needId(); if (bad) return bad; const u = await loadUser(env, id); if (!u) return withCors(json({ ok: false, error: 'No such person' }, 404));
    await deleteAccountData(env, id, u); await auditLog(env, who.email, 'delete', id); return withCors(json({ ok: true }, 200)); }
  if (path === '/admin/reset-connection' && request.method === 'POST') { const bad = needId(); if (bad) return bad; const u = await loadUser(env, id); if (!u) return withCors(json({ ok: false, error: 'No such person' }, 404));
    /* wipes the stored school login and calendar credentials; the person signs in again. Nothing is shown to anyone. */
    const eduId = u.eduAccountId; if (eduId && /^[0-9a-f]{24}$/.test(eduId)) for (const k of [acctKey(eduId), cacheKey(eduId), msgsKey(eduId), gradesKey(eduId)]) await env.PUSH_KV.delete(k);
    delete u.eduAccountId; delete u.gRefresh; await saveUser(env, id, u); await env.PUSH_KV.delete(acalKey(id));
    await auditLog(env, who.email, 'reset-connection', id); return withCors(json({ ok: true }, 200)); }
  if (path === '/admin/health') { const last = await env.PUSH_KV.get('health:last'), hist = await env.PUSH_KV.get('health:hist');
    return withCors(json({ ok: true, configured: !!(env.HEALTH_EDU_SUBDOMAIN && env.HEALTH_EDU_USER && env.HEALTH_EDU_PASS), last: last ? JSON.parse(last) : null, history: hist ? JSON.parse(hist) : [] }, 200)); }
  if (path === '/admin/health/run' && request.method === 'POST') { const r = await runHealthCheck(env, true); await auditLog(env, who.email, 'health-run', '', r.ok ? 'ok' : 'failed'); return withCors(json({ ok: true, result: r }, 200)); }
  if (path === '/admin/audit') { const l = await env.PUSH_KV.list({ prefix: 'audit:', limit: 200 }), out = [];
    for (const k of l.keys) { try { out.push(JSON.parse(await env.PUSH_KV.get(k.name))); } catch (e) {} } return withCors(json({ ok: true, entries: out }, 200)); }
  if (path === '/admin/push' && request.method === 'POST') { let b = {}; try { b = await request.json(); } catch (e) {}
    if (!b.subscription || !b.subscription.endpoint) return withCors(json({ ok: false, error: 'No subscription' }, 400));
    await env.PUSH_KV.put('admin:push', JSON.stringify(b.subscription)); await auditLog(env, who.email, 'push-enabled', ''); return withCors(json({ ok: true }, 200)); }
  return withCors(json({ ok: false, error: 'Not found' }, 404));
}

/* -------- daily EduPage health check -------- */
async function runHealthCheck(env, force) {
  const sub = env.HEALTH_EDU_SUBDOMAIN, user = env.HEALTH_EDU_USER, pass = env.HEALTH_EDU_PASS;
  if (!sub || !user || !pass) return { ok: false, at: Date.now(), skipped: true, steps: [], note: 'No test account configured.' };
  const steps = []; let session = null;
  const step = async (name, fn) => { const t0 = Date.now(); try { const detail = await fn(); steps.push({ name, ok: true, ms: Date.now() - t0, detail: detail || '' }); } catch (e) { steps.push({ name, ok: false, ms: Date.now() - t0, error: String((e && e.message) || e).slice(0, 160) }); } };
  const today = new Date(), iso = (d) => d.toISOString().slice(0, 10), from = iso(today), to = iso(new Date(+today + 6 * 86400000));
  /* a test password EduPage refused is not tried again (not even by hand) until the secret changes */
  const credHash = await sha256Hex(sub + ':' + user + ':' + pass);
  if ((await env.PUSH_KV.get('health:refused')) === credHash) return { ok: false, at: Date.now(), skipped: true, steps: [], note: 'EduPage refused the test account password. Update HEALTH_EDU_PASS; until then no login is tried.' };
  await step('login', async () => {
    try { session = await loginToEdupage({ subdomain: sub, username: user, password: pass }); }
    catch (e) { if (!(e && NOT_A_REFUSAL.has(e.step))) await env.PUSH_KV.put('health:refused', credHash); throw e; }
    if (!session || !session.jar) throw new Error('no session');
  });
  if (session) {
    await step('timetable', async () => { const t = await fetchTimetableRangeByDay(session, from, to); const ds = (t && t.days) || {}, lessons = Object.keys(ds).reduce((n, k) => n + (ds[k] ? ds[k].length : 0), 0), fd = (t && t.failedDays) || {}, f0 = Object.keys(fd)[0]; if (f0 && !lessons) throw new Error((fd[f0].step || 'timetable') + ': ' + (fd[f0].message || '')); if (!lessons) throw new Error('the answer has no lessons'); return lessons + ' lessons'; });
    await step('grades', async () => { const g = await fetchGrades(session); if (!g) throw new Error('empty'); return Array.isArray(g) ? g.length + ' grades' : 'ok'; });
    await step('messages', async () => { const m = await fetchMessages(session, 'Europe/Bratislava'); return (m && m.messages ? m.messages.length : Array.isArray(m) ? m.length : 0) + ' messages'; });
    await step('lunch', async () => { const l = await lunchFetch(session, sub, from); return l && l.none ? 'no menu today' : 'menu read'; });
  }
  const result = { ok: steps.length > 0 && steps.every(s => s.ok), at: Date.now(), steps };
  const prevRaw = await env.PUSH_KV.get('health:last'); let prev = null; try { prev = prevRaw ? JSON.parse(prevRaw) : null; } catch (e) {}
  await env.PUSH_KV.put('health:last', JSON.stringify(result));
  let hist = []; try { hist = JSON.parse((await env.PUSH_KV.get('health:hist')) || '[]'); } catch (e) {}
  hist.push({ at: result.at, ok: result.ok, failed: steps.filter(s => !s.ok).map(s => s.name) }); await env.PUSH_KV.put('health:hist', JSON.stringify(hist.slice(-60)));
  /* tell the owner when it breaks, and once when it works again */
  const wasOk = !prev || prev.ok, sub0 = await env.PUSH_KV.get('admin:push');
  if (sub0 && (wasOk !== result.ok)) { try { await sendWebPush(env, JSON.parse(sub0), { title: 'Orbit', body: result.ok ? 'EduPage check is working again.' : 'EduPage check failed: ' + steps.filter(s => !s.ok).map(s => s.name).join(', ') }); } catch (e) {} }
  return result;
}
async function healthTick(env, when) {
  const d = new Date(when || Date.now()); if (d.getUTCHours() !== 5 || d.getUTCMinutes() >= 5) return;
  const day = d.toISOString().slice(0, 10); if ((await env.PUSH_KV.get('health:day')) === day) return;
  await env.PUSH_KV.put('health:day', day, { expirationTtl: 2 * 86400 }); await runHealthCheck(env, false);
}

const RELAY = {
  async fetch(request, env, ctx) {
    const p0 = new URL(request.url).pathname.replace(/\/+$/, '');
    if (request.method !== 'OPTIONS' && rateLimited(request, p0)) return withSafety(withCors(json({ ok: false, step: 'rate-limited', error: 'Too many requests. Wait a minute and try again.' }, 429)));
    return withSafety(await RELAY.route(request, env, ctx));
  },
  async route(request, env, ctx) {
    if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
    const path = new URL(request.url).pathname.replace(/\/+$/, '');

    // Any exception that escapes here (a platform-level error like "Too many
    // subrequests", or a bug in a handler) used to fall through to
    // Cloudflare's own plain-text/HTML error page -- which isn't JSON, so
    // the client's res.json() failed and showed a content-free "The relay
    // did not respond as expected." Catching it here means the client
    // always gets back real JSON with the actual error message instead.
    try {
      if (path === '/me/consent' || path === '/me/consent/withdraw') return await handleConsent(request, env, path);
      if (path === '/me/export') return await handleMeExport(request, env);
      if (path.startsWith('/admin/')) return await handleAdmin(request, env, path);
      if (/^\/me\/(sync|edupage|apple\/connect|google\/code)/.test(path)) { const blocked = await consentGate(request, env); if (blocked) return blocked; }
      if (path === '/auth/login') return await handleAuthLogin(request, env, ctx);
      if (path === '/qr/start' || path === '/qr/poll') return await handleQr(request, env, path, ctx);
      if (path === '/auth/me') return await handleAuthMe(request, env);
      if (path === '/auth/logout') return await handleAuthLogout(request, env);
      if (path === '/timetable') return await handleTimetableGet(request, env);
      if (path === '/rooms' || path.startsWith('/rooms/')) return await handleRooms(request, env, path);
      if (path.startsWith('/photos/')) return await handlePhotos(request, env, path);
      if (path.startsWith('/files/')) return await handleFiles(request, env, path);
      if (path === '/widget') return await handleWidget(request, env);
      if (path === '/me/widget-token') return await handleWidgetToken(request, env);
      if (path === '/me/widget-data') return await handleWidgetData(request, env);
      if (path === '/me/sync') return await handleSyncIndex(request, env);
      if (path === '/me/sync/pull') return await handleSyncPull(request, env);
      if (path === '/me/sync/push') return await handleSyncPush(request, env);
      if (path === '/me/edupage/link') return await handleEduLink(request, env);
      if (path === '/me/edupage/device') return await handleEduDevice(request, env);
      if (path === '/me/edupage') return await handleEduStatus(request, env);
      if (path === '/me/profile') return await handleMyProfile(request, env);
      if (path === '/me/apple' || path.startsWith('/me/apple/')) {
        try { return await handleApple(request, env, path); }
        catch (e) { if (e && /^apple-/.test(e.step || '')) return withCors(json({ ok: false, step: e.step, error: e.message }, 400)); throw e; }
      }
      if (path === '/users/find' || path === '/friends' || path.startsWith('/friends/')) return await handleFriends(request, env, path);
      if (path.startsWith('/share/')) return await handleShare(request, env, path);
      if (path.startsWith('/profile/') && path !== '/profile/google') return await handleProfileGet(request, env, path);
      if (path.startsWith('/avatar/')) return await handleProfileImage(env, 'avatar', path);
      if (path.startsWith('/banner/')) return await handleProfileImage(env, 'banner', path);
      if (path === '/config') return handleConfig(env);
      if (path === '/profile/google') return await handleGoogleLogin(request, env);
      if (path === '/me') return await handleMe(request, env);
      if (path === '/me/logout') return await handleMeLogout(request, env);
      if (path === '/me/google/token' || path === '/me/google/code') return await handleMeGoogle(request, env, path);
      if (path === '/me/logout-all') return await handleMeLogoutAll(request, env);
      if (path === '/me/delete') return await handleMeDelete(request, env);
      if (path === '/users') return await handleUsers(request, env);
      if (path === '/messages') return await handleMessagesGet(request, env);
      if (path === '/edu/file' && request.method === 'GET') return await handleEduFile(request, env);
      if (path === '/grades') return await handleGradesGet(request, env);
      if (path === '/lunch' || path === '/lunch/order') return await handleLunch(request, env, path);
      if (path === '/timetable/refresh') return await handleTimetableRefresh(request, env);
      if (path === '/push/subscribe') return await handlePushSubscribe(request, env);
      if (path === '/push/sync') return await handlePushSync(request, env);
      if (path === '/push/prefs') return await handlePushPrefs(request, env);
      if (path === '/push/test') return await handlePushTest(request, env);

      return await handleEdupageSync(request, env);
    } catch (err) {
      const step = err && err.step ? err.step : 'worker-exception';
      const message = (err && err.message) || String(err);
      return withCors(json({ ok: false, step, error: message }, err && err.step ? 502 : 500));
    }
  },
  /* every 5 minutes: due notifications go out; every 10: EduPage refresh */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sweepAndSendPushes(env));
    ctx.waitUntil(alertsTick(env).catch(() => {}));
    ctx.waitUntil(wipeSweep(env).catch(() => {}));
    ctx.waitUntil(healthTick(env, event.scheduledTime).catch(() => {}));
    if (new Date(event.scheduledTime || Date.now()).getUTCMinutes() % 10 < 5) ctx.waitUntil(refreshAccounts(env));
  }
};
export default RELAY;
