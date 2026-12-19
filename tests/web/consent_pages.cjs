const BASE = process.env.BASE || 'http://localhost:8793';
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  const { b, p, errs } = await open({ phone: true, lang: 'sk', tab: 'today' });
  // 2.0.2: no age question and no parent step anywhere in the app
  assert.deepStrictEqual(await p.evaluate(() => ['consentYear', 'consentParent', 'consentParentRow', 'parentSheet', 'parentLink', 'parentShare', 'parentCheck'].filter(id => document.getElementById(id))), [], 'age and parent fields removed');
  // Orbit has no Google sign-in of its own: the welcome button only links to Multiflow
  assert.strictEqual(await p.evaluate(() => document.getElementById('googleSignInBtn').tagName), 'A', 'welcome button is a link to Multiflow');
  assert(/multiflow-web/.test(await p.evaluate(() => document.getElementById('googleSignInBtn').href)), 'it opens Multiflow');
  // consent is asked when Multiflow hands Orbit the account (mfApply calls askConsent)
  await p.evaluate(() => { localStorage.removeItem('notesino_consent_v1'); });
  await p.evaluate(() => window.NotesinoConsent.ask()); await p.waitForTimeout(500);
  assert(await p.evaluate(() => document.getElementById('consentSheet').classList.contains('open')), 'consent sheet opens');
  const go = () => p.evaluate(() => !document.getElementById('consentGo').disabled);
  assert.strictEqual(await go(), false, 'nothing ticked: blocked');
  await p.check('#consentSharing', { force: true }); await p.waitForTimeout(100); assert.strictEqual(await go(), false, 'sharing alone does not enable Continue');
  await p.uncheck('#consentSharing', { force: true });
  await p.check('#consentTerms', { force: true }); await p.waitForTimeout(100); assert.strictEqual(await go(), true, 'the terms tick alone enables Continue');
  await p.uncheck('#consentTerms', { force: true }); await p.waitForTimeout(100); assert.strictEqual(await go(), false, 'unticking the terms blocks again');
  await p.check('#consentTerms', { force: true }); await p.waitForTimeout(100);
  await p.screenshot({ path: __dirname + '/consent_sheet.png' });
  await p.click('#consentGo'); await p.waitForTimeout(300);
  assert(!(await p.evaluate(() => document.querySelector('.sheet.open#consentSheet'))), 'sheet closes');
  const c = await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')));
  assert(c.v === 1 && c.items.terms === true && c.items.sync === true && c.items.sharing === false, 'saved choices: ' + JSON.stringify(c));
  assert(!/birthYear|ageBand|parentEmail|parentToken|parentOk/.test(JSON.stringify(c)), 'no age data saved: ' + JSON.stringify(c));
  // asking again keeps the earlier answers
  await p.evaluate(() => window.NotesinoConsent.ask()); await p.waitForTimeout(300);
  assert(await p.isChecked('#consentTerms') && !(await p.isChecked('#consentSharing')) && await p.isChecked('#consentSync') && await go(), 'earlier answers shown again');
  await p.check('#consentSharing', { force: true }); await p.click('#consentGo'); await p.waitForTimeout(300);
  assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')).items.sharing), true, 'changed answer saved');
  // Account has the privacy rows
  const rows = await p.evaluate(() => ['privacyExport', 'privacyWithdraw'].map(id => !!document.getElementById(id)));
  assert.deepStrictEqual(rows, [true, true]);
  // a consent stored by 1.99 while waiting for a parent becomes active on the next start, without the age data
  await p.evaluate(() => localStorage.setItem('notesino_consent_v1', JSON.stringify({ v: 1, at: 1, birthYear: 2013, ageBand: 'under16', items: { terms: true, sharing: false, sync: true }, parentEmail: '', status: 'pending-parent', parentOk: false, parentToken: 'a'.repeat(40) })));
  await p.reload(); await p.waitForTimeout(1500);
  const m = await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')));
  assert(m.status === 'active' && m.v === 1 && m.items.terms === true && m.items.sync === true && !/birthYear|ageBand|parentEmail|parentToken|parentOk|current/.test(JSON.stringify(m)), 'pending-parent migrated: ' + JSON.stringify(m));
  assert.strictEqual(await p.evaluate(() => window.NotesinoConsent.local().current), true, 'migrated consent is current');
  // an adult 1.99 consent keeps its status and loses the age fields
  await p.evaluate(() => localStorage.setItem('notesino_consent_v1', JSON.stringify({ v: 1, at: 1, birthYear: 2000, ageBand: '16plus', items: { terms: true, sharing: true, sync: false }, status: 'active', parentOk: true })));
  await p.reload(); await p.waitForTimeout(1200);
  const a = await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')));
  assert(a.status === 'active' && a.items.sharing === true && a.items.sync === false && !/birthYear|ageBand|parentOk/.test(JSON.stringify(a)), 'adult record cleaned: ' + JSON.stringify(a));
  // a withdrawn consent stays withdrawn
  await p.evaluate(() => localStorage.setItem('notesino_consent_v1', JSON.stringify({ v: 1, at: 1, items: { terms: false, sharing: false, sync: false }, status: 'withdrawn' })));
  await p.reload(); await p.waitForTimeout(1200);
  assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('notesino_consent_v1')).status), 'withdrawn', 'withdrawn is left alone');
  assert(!errs.length, errs.join(';'));
  // static pages
  const pg = await b.newPage(); const e2 = []; pg.on('pageerror', e => e2.push(e.message));
  await pg.goto(BASE + '/privacy.html'); assert(/Orbit privacy/.test(await pg.textContent('h1')));
  assert(!/Under 16|Do 16 rokov/.test(await pg.content()), 'policy has no under-16 section');
  // an old parent link only opens the app
  await pg.goto(BASE + '/parent.html?t=' + 'a'.repeat(40) + '&r=https://example.workers.dev');
  await pg.waitForURL(u => !/parent\.html/.test(String(u)), { timeout: 5000 });
  assert(/\/(index\.html)?$/.test(new URL(pg.url()).pathname), 'parent.html redirects to the app: ' + pg.url());
  await pg.goto(BASE + '/admin/index.html'); assert(/Owner console/.test(await pg.textContent('h1'))); assert(await pg.isVisible('#login') && !(await pg.isVisible('#app')), 'console shows only the sign-in until signed in');
  assert(!e2.length, e2.join(';')); await b.close(); console.log('consent passed');
})().catch(e => { console.error(e.message); process.exit(1); });
