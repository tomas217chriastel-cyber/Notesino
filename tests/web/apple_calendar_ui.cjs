const BASE = process.env.BASE || 'http://localhost:8793';
const { Miniflare } = require('miniflare'); const { chromium } = require('../lib/pw.cjs');
const crypto = require('crypto'); const assert = require('assert');
const { icloud, puts, PW, AID, state } = require('../relay/fake_icloud.cjs');
const SP = require('os').tmpdir();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
(async () => {
  const mf = new Miniflare({ modules: true, scriptPath: require('path').resolve(__dirname,'../../edupage-relay/worker.js'), modulesRoot: require('path').resolve(__dirname,'../../edupage-relay'), compatibilityDate: '2024-09-01', kvNamespaces: ['PUSH_KV'], durableObjects: { ROOM: 'Room', PHOTOS: { className: 'Vault', useSQLite: true } }, port: 8799, host: '127.0.0.1', bindings: { CRED_KEY_V2: crypto.randomBytes(32).toString('base64url') }, outboundService: icloud });
  await mf.ready; const kv = await mf.getKVNamespace('PUSH_KV');
  const id = sha('user1').slice(0, 24), secret = 'S'.repeat(20) + '1' + 'x'.repeat(20);
  await kv.put('user:' + id, JSON.stringify({ name: 'Anna', email: '', picture: '', devices: [{ h: sha(secret) }, { h: sha(secret + 'b') }] }));
  const U = { relayUrl: 'http://127.0.0.1:8799', token: id + '.' + secret, profile: { id, name: 'Anna', email: '', picture: '' }, calendar: false };
  const b = await chromium.launch(); const errs = [];
  const open = async (u, dev) => {
    const ctx = await b.newContext({ ...require('playwright').devices[dev], serviceWorkers: 'block' });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.addInitScript(u => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('notesino_user_v1', JSON.stringify(u)); localStorage.setItem('notesino_welcome_done_v1', '1'); localStorage.setItem('notesino_last_tab_v1', 'reminders'); localStorage.setItem('notesino_settings_v1', JSON.stringify({ startTab: 'last' })); } }, u);
    await p.goto(BASE + '/index.html'); await p.waitForTimeout(1500); return p;
  };
  const p = await open(U, 'iPhone 15');
  await p.evaluate(() => document.getElementById('setAccountBtn').click()); await p.waitForTimeout(400);
  console.log('status', await p.textContent('#appleCalStatus'));
  await p.evaluate(() => { const d = document.querySelector('details.ns-sec[data-t="Apple Calendar"]'); if (d) d.open = true; }); await p.waitForTimeout(200);
  await p.tap('#appleCalBtn'); await p.waitForTimeout(400);
  assert(await p.isVisible('#appleCalSheet'));
  await p.screenshot({ path: SP + '/acal_sheet.png' });
  await p.fill('#appleCalId', AID); await p.fill('#appleCalPw', 'wrong-pass-word-xxxx'); await p.tap('#appleCalConnect'); await p.waitForTimeout(800);
  console.log('wrong pw msg:', await p.textContent('#appleCalMsg'));
  await p.fill('#appleCalPw', PW); await p.tap('#appleCalConnect'); await p.waitForTimeout(1200);
  console.log('after connect', await p.textContent('#appleCalStatus'), '| account open', await p.isVisible('#accountSheet'), '|', await p.textContent('#accountStatus'));
  const stored = await p.evaluate(() => localStorage.getItem('notesino_user_v1')); assert(!stored.includes(PW) && !stored.includes('abcd'), 'password not on device');
  await p.screenshot({ path: SP + '/acal_account.png' });
  // 1.99: Test connection
  await p.evaluate(() => { const d = document.querySelector('details.ns-sec[data-t="Apple Calendar"]'); if (d) d.open = true; }); await p.waitForTimeout(200);
  assert(await p.isVisible('#appleCalTestBtn'), 'test button shows once connected');
  await p.tap('#appleCalTestBtn'); await p.waitForTimeout(1500);
  const sts = await p.$$eval('#appleCalSteps .ac-step', e => e.map(x => x.dataset.state)); console.log('test steps', sts.join()); assert.strictEqual(sts.join(), 'ok,ok,ok,ok,ok');
  assert.strictEqual(Object.keys(puts).length, 0, 'test event removed');
  await p.screenshot({ path: SP + '/acal_test_ok.png' });
  state.revoke = true; await p.tap('#appleCalTestBtn'); await p.waitForTimeout(1500); state.revoke = false;
  const sts2 = await p.$$eval('#appleCalSteps .ac-step', e => e.map(x => x.dataset.state)); console.log('revoked steps', sts2.join()); assert.strictEqual(sts2.join(), 'bad,skip,skip,skip,skip');
  const st2 = await p.textContent('#appleCalStatus'), bt = await p.textContent('#appleCalBtn'); console.log('status after revoke:', st2, '|', bt); assert(/Needs a new password|Treba nové heslo/.test(st2) && /Reconnect|Pripojiť znova/.test(bt));
  await p.screenshot({ path: SP + '/acal_test_bad.png' });
  await p.tap('#appleCalBtn'); await p.waitForTimeout(500); assert(await p.isVisible('#appleCalSheet'), 'Reconnect opens the password sheet');
  await p.fill('#appleCalId', AID); await p.fill('#appleCalPw', PW); await p.tap('#appleCalConnect'); await p.waitForTimeout(1200);
  const st3 = await p.textContent('#appleCalStatus'); assert(/Connected|Pripojené/.test(st3) && !/password|heslo/i.test(st3), 'reconnected: ' + st3);
  await p.evaluate(() => document.querySelector('#accountSheet [data-sheet-close]').click()); await p.waitForTimeout(300);
  await p.tap('.tabs-bottom [data-tab="reminders"]'); await p.waitForTimeout(1200);
  console.log('apple list:', (await p.textContent('#acalList')).replace(/\s+/g, ' '));
  // add a reminder and send it to Apple Calendar
  await p.fill('#rmInput', 'odovzdať projekt zajtra 14:30'); await p.waitForTimeout(300); await p.tap('#rmAddBtn'); await p.waitForTimeout(500);
  const cal = p.locator('.rm-cal-btn').first(); console.log('cal btn title', await cal.getAttribute('title'));
  await cal.tap(); await p.waitForTimeout(1500);
  const ks = Object.keys(puts); console.log('icloud PUT', ks, (puts[ks[0]] || '').split('\r\n').filter(l => /SUMMARY|DTSTART/.test(l)).join(' | '));
  assert(ks.length === 1 && /SUMMARY:odovzdať projekt/i.test(puts[ks[0]]));
  console.log('button now', (await cal.textContent()).trim());
  await p.screenshot({ path: SP + '/acal_reminders.png' });
  // second device learns about the connection from the relay
  const p2 = await open(Object.assign({}, U, { token: id + '.' + secret + 'b' }), 'Pixel 7');
  await p2.evaluate(() => document.getElementById('setAccountBtn').click()); await p2.waitForTimeout(900);
  console.log('device 2 status', await p2.textContent('#appleCalStatus'));
  // disconnect
  await p2.evaluate(() => { const d = document.querySelector('details.ns-sec[data-t="Apple Calendar"]'); if (d) d.open = true; }); await p2.waitForTimeout(200);
  await p2.tap('#appleCalBtn'); await p2.waitForTimeout(800);
  console.log('after disconnect', await p2.textContent('#appleCalStatus'), '| kv', await kv.get('acal:' + id));
  console.log('errors', errs); assert(!errs.length);
  console.log('acal ui e2e passed'); await b.close(); await mf.dispose();
})().catch(e => { console.error(e); process.exit(1); });
