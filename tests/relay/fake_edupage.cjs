// A small stand-in for EduPage: login (RPC + old form), home page, lunch menu, QR.
const zlib = require('zlib');
const S = { mode: 'rpc-ok', pass: 'heslo123', loginPage503: false, hits: [], lunchOrders: [], qr: { state: 'pending' } };
function decodeBody(txt) {
  const p = new URLSearchParams(txt); const eqap = p.get('eqap') || '';
  if (!eqap.startsWith('dz:')) return Object.fromEntries(p);
  const form = zlib.inflateRawSync(Buffer.from(eqap.slice(3), 'base64')).toString();
  return JSON.parse(new URLSearchParams(form).get('rpcparams'));
}
const HOME = () => 'x\nuserhome(' + JSON.stringify({ userid: 'Student777', dbi: { subjects: { '1': { name: 'Matematika', short: 'MAT' } }, classrooms: {}, teachers: {} }, userProps: {}, items: [] }) + ');\n});';
function lunchDay(date) {
  const o = S.lunchOrders.filter(x => x.date === date).pop();
  if (date === '2026-12-11') { const M = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']; const rows = []; M.forEach(l => { rows.push({ nazov: 'polievka : Zemiaková guľášová', menusStr: l + ': ', alergenyStr: '1' }); rows.push({ nazov: 'Jedlo ' + l, menusStr: l + ': ', alergenyStr: '1,3,7' }); });
    const ch = {}; M.forEach(l => ch[l] = 1); return { '2': { isCooking: true, nazov: 'Obed', vydaj_od: '12:30', vydaj_do: '14:45', druhov_jedal: 9, choosableMenus: ch, zmen_do: date + ' 08:00:00', evidencia: o ? (o.choice === 'AX' ? { stav: 'X' } : { stav: 'V', obj: o.choice }) : { stav: 'V', obj: 'C' }, rows } }; }
  if (date === '2026-12-10') return { '2': { isCooking: true, nazov: 'Obed', vydaj_od: '11:30', vydaj_do: '14:00', druhov_jedal: 2, choosableMenus: { A: 1, B: 1 }, zmen_do: date + ' 08:00:00', poznamka: 'Pitný režim: čaj',
    evidencia: o ? (o.choice === 'AX' ? { stav: 'X' } : { stav: 'V', obj: o.choice }) : { stav: 'V', obj: 'B' },
    rows: [{ nazov: 'Polievka', menusStr: 'A, B: ', popis: 'Hrachová s krutónmi', alergenyStr: '1, 9' },
           { nazov: 'Menu A', menusStr: 'Menu A: ', popis: 'Bravčové na rasci<br>Varené zemiaky', hmotnostiStr: '150 g', menuid: '991' },
           { nazov: 'Menu B', menusStr: 'Menu B: ', zlozky: [{ nazov: 'Cestoviny s tvarohom' }, { nazov: 'Kakao' }] }] }, '1': { isCooking: false } };
  return { '2': { isCooking: true, nazov: 'Obed', vydaj_od: '11:30', vydaj_do: '14:00', druhov_jedal: 2, choosableMenus: { A: 1, B: 1 }, zmen_do: date + ' 08:00:00',
    evidencia: o ? (o.choice === 'AX' ? { stav: 'X' } : { stav: 'V', obj: o.choice }) : { stav: 'V', obj: 'A' },
    rows: [{ nazov: 'Paradajková polievka', alergenyStr: '1, 9', hmotnostiStr: '0,33 l', menusStr: null },
           { nazov: 'Kuracie prsia, ryža', alergenyStr: '1, 3, 7', hmotnostiStr: '120 g', menusStr: 'A: ' },
           { nazov: 'Šošovicový prívarok, vajce', alergenyStr: '3, 7', hmotnostiStr: '300 g', menusStr: 'B: ' }] },
    '1': { isCooking: false } };
}
async function handler(req) {
  const u = new URL(req.url); const k = req.method + ' ' + u.pathname + u.search; S.hits.push(k);
  const html = (b, st = 200, h = {}) => new Response(b, { status: st, headers: Object.assign({ 'Content-Type': 'text/html' }, h) });
  if (!/\.edupage\.org$/.test(u.host)) return new Response('host?', { status: 500 });
  if (u.pathname === '/login/' && req.method === 'GET') {
    if (S.loginPage503) return html('busy', 503);
    const ck = req.headers.get('cookie') || '';
    const stored = /rem=1/.test(ck) && S.qr.giveKey !== false ? [{ em: 'ziak', ep: 'gymtest', ph: 'PHKEY', name: 'Žiak' }] : [];
    return html('<script>var props = {"school_id":"' + u.host.split('.')[0] + '","qrloginenabled":' + (S.qr.disabled ? 'false' : 'true') + ',"csrftoken":"CSRF1","request_code":"c0ffee00c0ffee00c0ffee00","storedUsers":' + JSON.stringify(stored) + ',"ssoLogins":[]};</script>', 200, { 'Set-Cookie': 'PHPSESSID=abc; path=/' });
  }
  if (u.pathname === '/login/' && u.search.includes('akcia=getToken')) return new Response(JSON.stringify({ token: 'TOK1' }));
  if (u.pathname === '/login/' && u.search.includes('akcia=check')) {
    const b = decodeBody(await req.text());
    if (b.code !== 'c0ffee00c0ffee00c0ffee00') return new Response('eqz:' + Buffer.from(JSON.stringify({ status: 'FAIL', err: { error_id: 'code_not_found', error_text: 'Čas pre prihlásenie pomocou QR kódu vypršal' } })).toString('base64'));
    if (S.qr.state === 'ok') return new Response('eqz:' + Buffer.from(JSON.stringify({ status: 'OK', redirectUrl: 'https://gymtest.edupage.org/user/?qr=1', canRemember: true, edupage: 'gymtest', edumeno: 'ziak' })).toString('base64'), { headers: { 'Set-Cookie': 'edid=logged; path=/' } });
    return new Response('eqz:' + Buffer.from(JSON.stringify({ status: 'waiting' })).toString('base64'));
  }
  if (u.pathname === '/login/' && u.search.includes('akcia=rememberUser')) {
    const b = decodeBody(await req.text()); S.qr.remembered = b;
    return new Response(JSON.stringify({ status: 'OK' }), { headers: { 'Set-Cookie': 'rem=1; path=/' } });
  }
  if (u.pathname === '/login/' && u.search.includes('akcia=login')) {
    const b = decodeBody(await req.text());
    if (S.mode === 'rpc-invalid') return new Response(JSON.stringify({ err: { error_id: 'invalid_token' } }));
    if (b.password !== S.pass && !(b.password === 'PHKEY' && !S.qr.keyRevoked)) return new Response(JSON.stringify({ redirectUrl: '/login/?bad=1' }));
    return new Response(JSON.stringify({ redirectUrl: '/user/?ok=1' }));
  }
  if (u.pathname === '/login/edubarLogin.php') {
    const b = Object.fromEntries(new URLSearchParams(await req.text()));
    if (b.csrfauth !== 'CSRF1') return html('bad csrf', 400);
    return new Response(null, { status: 302, headers: { Location: b.password === S.pass ? '/user/' : '/login/?bad=1' } });
  }
  if (u.pathname === '/user/') {
    if (S.sessionDead && !/[?&](ok|qr)=1/.test(u.search) && !(req.headers.get('cookie') || '').includes('fresh=1')) return new Response(null, { status: 302, headers: { Location: '/login/?cmd=MainLogin' } });
    return html(HOME(), 200, { 'Set-Cookie': 'edid=logged; path=/' });
  }
  if (u.pathname === '/menu/' && req.method === 'GET') {
    const ds = u.searchParams.get('date') || '20261208'; const iso = ds.slice(0, 4) + '-' + ds.slice(4, 6) + '-' + ds.slice(6, 8);
    if (S.noCanteen) return html('<html>no menu</html>');
    const days = {}; const d0 = new Date(iso + 'T12:00:00Z');
    for (let i = -3; i < 11; i++) { const d = new Date(d0.getTime() + i * 86400000); const wd = d.getUTCDay(); if (wd === 0 || wd === 6) continue; const di = d.toISOString().slice(0, 10); days[di] = lunchDay(di); }
    const data = { [u.host.split('.')[0]]: { novyListok: Object.assign({ addInfo: { stravnikid: '4242' } }, days) } };
    return html('<script>\r\n$j(function(){ init({\r\nedupageData: ' + JSON.stringify(data) + ',\r\nother: 1});</script>');
  }
  if (u.pathname === '/menu/' && req.method === 'POST') {
    const b = Object.fromEntries(new URLSearchParams(await req.text()));
    if (b.akcia !== 'ulozJedlaStravnika') return new Response(JSON.stringify({ error: 'akcia' }));
    const js = JSON.parse(b.jedlaStravnika);
    if (js.stravnikid !== '4242') return new Response(JSON.stringify({ error: 'stravnik' }));
    S.lunchOrders.push({ date: js.mysqlDate, choice: js.jids['2'] });
    return new Response(JSON.stringify({ error: '' }));
  }
  if (u.pathname === '/timeline/' && req.method === 'POST') {
    const items = (S.timeline || []);
    return new Response(JSON.stringify({ timelineItems: items, timelineUserProps: {} }), { headers: { 'Content-Type': 'application/json' } });
  }
  if (u.pathname.startsWith('/timeline/file/')) {
    S.fileHits = (S.fileHits || 0) + 1;
    if (!(req.headers.get('cookie') || '').includes('edid=logged')) return new Response(null, { status: 302, headers: { Location: '/login/' } });
    if (u.pathname.endsWith('moved.pdf')) return new Response(null, { status: 302, headers: { Location: 'https://cloud-7.edupage.org/cloud/rozvrh.pdf' } });
    return new Response(Buffer.from('%PDF-1.4 fake rozvrh'), { headers: { 'Content-Type': 'application/pdf' } });
  }
  if (u.host === 'cloud-7.edupage.org' && u.pathname === '/cloud/rozvrh.pdf') return new Response(Buffer.from('%PDF-1.4 cloud copy'), { headers: { 'Content-Type': 'application/pdf' } });
  return html('not here ' + u.pathname, 404);
}
module.exports = { S, handler };
