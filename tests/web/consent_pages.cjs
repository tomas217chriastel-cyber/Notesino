const BASE = process.env.BASE || 'http://localhost:8793';
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  const { b, p, errs } = await open({ phone: true, lang: 'sk', tab: 'today' });
  // the Google button asks for consent first
  await p.evaluate(() => { localStorage.removeItem('notesino_consent_v1'); document.querySelector('[data-sheet-close]'); });
  await p.evaluate(() => { const w = document.getElementById('welcomeSheet'); window.openWelcomeForTest = true; document.getElementById('googleSignInBtn').click(); }); await p.waitForTimeout(500);
  assert(await p.evaluate(() => document.getElementById('consentSheet').classList.contains('open')), 'sign-in asks for consent first');
  const st = () => p.evaluate(() => ({ go: !document.getElementById('consentGo').disabled, parentRow: !document.getElementById('consentParentRow').hidden }));
  assert.deepStrictEqual(await st(), { go: false, parentRow: false }, 'nothing ticked: blocked');
  await p.check('#consentTerms', { force: true }); await p.fill('#consentYear', '2012'); await p.waitForTimeout(100);
  assert.deepStrictEqual(await st(), { go: false, parentRow: true }, 'under 16: parent e-mail asked and required');
  await p.fill('#consentParent', 'not-an-email'); assert(!(await st()).go); await p.fill('#consentParent', 'mum@example.com'); assert((await st()).go, 'valid parent e-mail enables Continue');
  await p.fill('#consentYear', '2000'); await p.waitForTimeout(100); assert.deepStrictEqual(await st(), { go: true, parentRow: false }, 'adult: no parent needed');
  await p.screenshot({ path: __dirname + '/consent_sheet.png' });
  await p.click('#consentGo'); await p.waitForTimeout(300);
  const c = await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')));
  assert(c.v === 1 && c.items.terms === true && c.items.sync === true && c.items.sharing === false && c.ageBand === '16plus' && c.birthYear === 2000 && !c.parentEmail, 'saved choices: ' + JSON.stringify(c));
  // under 16 stores the parent e-mail only until the relay has it
  await p.evaluate(() => window.NotesinoConsent.ask()); await p.waitForTimeout(300); await p.fill('#consentYear', '2013'); await p.fill('#consentParent', 'dad@example.com'); await p.click('#consentGo');
  const k = await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1'))); assert(k.ageBand === 'under16' && k.parentEmail === 'dad@example.com');
  // Account has the privacy rows
  const rows = await p.evaluate(() => ['privacyExport', 'privacyWithdraw'].map(id => !!document.getElementById(id)));
  assert.deepStrictEqual(rows, [true, true]);
  assert(!errs.length, errs.join(';'));
  // static pages
  const pg = await b.newPage(); const e2 = []; pg.on('pageerror', e => e2.push(e.message));
  await pg.goto(BASE + '/privacy.html'); assert(/Orbit privacy/.test(await pg.textContent('h1')));
  await pg.route('https://notesino-edupage-relay.tomas217-notes.workers.dev/consent/parent', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"confirmed":true}' }));
  await pg.goto(BASE + '/parent.html?t=' + 'a'.repeat(40)); await pg.click('#go'); await pg.waitForTimeout(400); assert(/confirmed|potvrden/i.test(await pg.textContent('#msg')), 'parent page confirms');
  await pg.goto(BASE + '/parent.html?t=bad'); assert(await pg.isDisabled('#go'), 'bad token disables the button');
  await pg.goto(BASE + '/admin/index.html'); assert(/Owner console/.test(await pg.textContent('h1'))); assert(await pg.isVisible('#login') && !(await pg.isVisible('#app')), 'console shows only the sign-in until signed in');
  assert(!e2.length, e2.join(';')); await b.close(); console.log('consent passed');
})().catch(e => { console.error(e.message); process.exit(1); });
