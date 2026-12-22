/* 2.0: a dish the relay hands over twice for one menu (older copies did) shows once, in the sheet and on the tile. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dish = 'Alkazarus šalát : čín. kapusta, paradajka, uhorka, šunka 3,7,10';
function days() {
  const d = new Date(); const di = iso(d);
  return [{ date: di, meals: [{ k: '2', title: 'Obed', from: '23:58', to: '23:59', until: di + ' 23:59:00', choices: ['A', 'G'], ordered: 'G', off: false,
    rows: [{ n: '', ns: [], name: 'polievka : Hrachová so zeleninou 1,9', sub: [] }, { n: 'A', ns: ['A'], name: 'Bravčové stehno', sub: [] },
      { n: 'G', ns: ['G'], name: dish, sub: [], al: '3, 7, 10', w: '300 g' }, { n: 'G', ns: ['G'], name: dish.replace(' : ', ': '), sub: [] }] }] }];
}
(async () => {
  const { b, p, errs } = await open({ phone: true, tab: 'today', lang: 'sk', settings: { dash: { items: [{ id: 'lunch', t: 'lunch', size: 'w' }] } },
    route: async p => {
      await p.addInitScript(() => { if (!localStorage.getItem('notesino_edupage_v2')) localStorage.setItem('notesino_edupage_v2', JSON.stringify({ relayUrl: 'https://relay.test', token: 'abc.def', subdomain: 'gymtest', username: 'ziak' })); });
      await p.route('https://relay.test/**', r => { const u = new URL(r.request().url()); const send = o => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization' }, body: JSON.stringify(o) });
        if (u.pathname === '/lunch') return send({ ok: true, days: days() }); send({ ok: true, messages: [], homework: [], grades: [] }); });
    } });
  await p.waitForTimeout(1500);
  const tile = await p.evaluate(() => document.querySelector('.ty-lunch').innerText);
  assert.strictEqual((tile.match(/Alkazarus/g) || []).length, 1, 'tile names the dish once: ' + tile);
  await p.click('.ty-lunch'); await p.waitForTimeout(700);
  await p.click('.lunch-opt[data-letter="G"] .lunch-opt-h'); await p.waitForTimeout(300);
  const lines = await p.$$eval('.lunch-opt[data-letter="G"] .lunch-line', x => x.map(e => e.textContent));
  assert.strictEqual(lines.filter(t => /Alkazarus/.test(t)).length, 1, 'menu G lists the dish once: ' + lines.join(' | '));
  assert.strictEqual(lines.filter(t => /Hrachová/.test(t)).length, 1, 'soup once');
  assert(!errs.length, errs.join('\n')); await b.close(); console.log('lunch_dedupe_ui ok');
})().catch(e => { console.error(e); process.exit(1); });
