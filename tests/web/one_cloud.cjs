/* 2.0: Notes shows one sync cloud (the top-bar one), not a second one next to Undo; offline it says so. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  for (const phone of [true, false]) {
    const { b, p, errs } = await open({ phone, lang: 'sk', tab: 'board', settings: { cloudSync: true } });
    await p.evaluate(() => localStorage.setItem('notesino_user_v1', JSON.stringify({ relayUrl: 'http://127.0.0.1:1', token: 't', profile: { id: 'g1', name: 'Anna Nova' } }))); await p.reload(); await p.waitForTimeout(2500);
    const clouds = await p.evaluate(() => [...document.querySelectorAll('header button, .appbar button, .toolbar button')].filter(x => x.offsetParent && x.querySelector('path[d^="M7 18a4 4 0 0 1-.5-8"]')).map(x => x.id));
    assert.deepStrictEqual(clouds, ['nsCloud'], 'one cloud on Notes: ' + clouds.join(','));
    assert.strictEqual(await p.$('#syncChip'), null, 'old chip gone');
    await p.context().setOffline(true); await p.evaluate(() => dispatchEvent(new Event('offline'))); await p.waitForTimeout(300);
    const st = await p.evaluate(() => ({ s: document.getElementById('nsCloud').dataset.state, t: document.getElementById('nsCloud').dataset.cloudTip }));
    assert.strictEqual(st.s, 'paused', 'offline state: ' + JSON.stringify(st)); assert(/Offline/.test(st.t), st.t);
    await p.context().setOffline(false);
    assert(!errs.length, errs.join(';')); await b.close();
  }
  console.log('one_cloud ok');
})().catch(e => { console.error(e); process.exit(1); });
