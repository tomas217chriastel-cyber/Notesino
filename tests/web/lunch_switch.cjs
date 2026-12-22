/* 2.0: one switch signs in to lunch or signs off, right in Orbit; switching back on brings the previous menu;
   opening the sheet asks EduPage again when the copy is old. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
(async () => {
  const state = { ordered: 'B' }, log = [], fresh = [];
  const day = locked => { const d = new Date(), di = iso(d); return { date: di, meals: [{ k: '2', title: 'Obed', from: '23:58', to: '23:59', until: locked ? '2000-01-01 08:00:00' : di + ' 23:59:00', choices: ['A', 'B', 'C'], ordered: state.ordered, off: !state.ordered, st: state.ordered ? 'A' : 'X',
    rows: [{ n: '', ns: [], name: 'polievka : Hrachová', sub: [] }, { n: 'A', ns: ['A'], name: 'Rizoto', sub: [] }, { n: 'B', ns: ['B'], name: 'Rezeň', sub: [] }, { n: 'C', ns: ['C'], name: 'Šalát', sub: [] }] }] }; };
  let locked = false;
  const { b, p, errs } = await open({ phone: true, tab: 'today', lang: 'sk', settings: { dash: { items: [{ id: 'lunch', t: 'lunch', size: 'w' }] } },
    route: async p => {
      await p.addInitScript(() => { if (!localStorage.getItem('notesino_edupage_v2')) localStorage.setItem('notesino_edupage_v2', JSON.stringify({ relayUrl: 'https://relay.test', token: 'abc.def', subdomain: 'gymtest', username: 'ziak' })); });
      await p.route('https://relay.test/**', r => { const u = new URL(r.request().url()); const send = o => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization' }, body: JSON.stringify(o) });
        if (u.pathname === '/lunch') { if (u.searchParams.get('fresh')) fresh.push(Date.now()); return send({ ok: true, days: [day(locked)] }); }
        if (u.pathname === '/lunch/order') { const bd = JSON.parse(r.request().postData()); log.push(bd.choice); state.ordered = bd.choice === 'AX' ? null : bd.choice; return send({ ok: true, days: [day(locked)] }); }
        send({ ok: true, messages: [], homework: [], grades: [] }); });
    } });
  await p.waitForTimeout(1200);
  await p.click('.ty-lunch'); await p.waitForTimeout(700);
  const sw = '.lunch-signin input';
  assert(await p.isChecked(sw), 'signed in on EduPage → switch is on');
  assert(/Prihlásený na obed/.test(await p.textContent('.lunch-signin')), 'Slovak label');
  await p.click(sw); await p.waitForTimeout(900);
  assert.deepStrictEqual(log, ['AX'], 'switching off signs off'); assert(!(await p.isChecked(sw)));
  assert(await p.isVisible('.mo-toast-undo'), 'undo offered');
  await p.click(sw); await p.waitForTimeout(900);
  assert.deepStrictEqual(log, ['AX', 'B'], 'switching on brings the previous menu back'); assert(await p.isChecked(sw));
  assert.strictEqual(await p.$('.lunch-off'), null, 'no separate sign-off button');
  /* an old copy is fetched fresh when the sheet opens */
  await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('notesino_lunch_v1')); c.at = Date.now() - 5 * 60 * 1000; localStorage.setItem('notesino_lunch_v1', JSON.stringify(c)); });
  await p.evaluate(() => window.NotesinoCloseSheets()); await p.waitForTimeout(16000);
  const n0 = fresh.length; await p.evaluate(() => window.NotesinoLunch.open()); await p.waitForTimeout(900);
  assert(fresh.length > n0, 'opening the sheet asks EduPage again');
  /* after the deadline the switch is locked */
  locked = true; await p.evaluate(() => window.NotesinoLunch.refresh(true)); await p.evaluate(() => window.NotesinoLunch.open()); await p.waitForTimeout(600);
  assert(await p.isDisabled(sw), 'locked after the deadline');
  assert(!errs.length, errs.join('\n')); await b.close(); console.log('lunch_switch ok');
})().catch(e => { console.error(e); process.exit(1); });
