const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  for (const phone of [true, false]) {
    const { b, p, errs } = await open({ phone, lang: 'sk', tab: 'today' });
    const read = () => p.evaluate(() => { const c = document.getElementById('nsCloud'), r = c.getBoundingClientRect(), chip = document.getElementById('ttSyncChip'); return { state: c.dataset.state, tip: c.dataset.cloudTip, w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 && r.right <= innerWidth && r.top >= 0, chipShown: chip.getBoundingClientRect().width > 0, page: window.openSection }; });
    let c = await read(); console.log(phone ? 'phone' : 'desk', 'signed out', JSON.stringify(c)); assert(c.state === 'off' && c.vis && c.w >= 40, 'off and visible');
    const tab = t => p.evaluate(t => document.querySelector((innerWidth < 720 ? '.tabs-bottom' : '.tabs-top') + ' [data-tab="' + t + '"]').click(), t);
    await tab('timetable'); await p.waitForTimeout(500); c = await read(); console.log(' timetable', JSON.stringify(c)); assert(/EduPage/.test(c.tip) && !c.chipShown, 'timetable shows EduPage and the old chip is gone');
    await tab('reminders'); await p.waitForTimeout(500); c = await read(); console.log(' reminders', c.tip); assert(/Účet|Account/.test(c.tip) && !/EduPage/.test(c.tip), 'reminders shows the account');
    // signed in: the sync cycle fails against a dead relay, so the cloud turns red
    await p.evaluate(() => { localStorage.setItem('notesino_user_v1', JSON.stringify({ relayUrl: 'http://127.0.0.1:1', token: 't', profile: { id: 'g1', name: 'Anna Nova' } })); }); await p.reload(); await p.waitForTimeout(3500);
    c = await read(); console.log(' signed in', JSON.stringify({ s: c.state, tip: c.tip })); assert(['error', 'busy', 'ok'].includes(c.state), 'a live state');
    await p.hover("#nsCloud"); await p.waitForTimeout(500); const op = await p.evaluate(() => getComputedStyle(document.getElementById('nsCloud'), '::after').opacity); if (!phone) assert(+op > .9, 'tooltip shows on hover');
    await p.screenshot({ path: __dirname + '/cloud_' + (phone ? 'phone' : 'desk') + '.png', clip: { x: 0, y: 0, width: phone ? 412 : 1280, height: 120 } });
    assert(!errs.length, errs.join(';')); await b.close();
  }
  console.log('cloud passed');
})().catch(e => { console.error(e.message); process.exit(1); });
