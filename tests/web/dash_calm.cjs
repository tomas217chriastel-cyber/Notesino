/* 2.0: a calmer dashboard: one card look, no tinted tiles, no 3D lunch box, homework as a short list,
   modest text sizes, icon-only Customize. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const items = ['week', 'hero', 'test', 'lunch', 'next', 'timeleft', 'homework', 'reminders', 'note', 'grades', 'messages', 'clock'].map(t => ({ id: t, t, size: ['week', 'hero', 'test', 'lunch', 'reminders', 'note'].includes(t) ? 'w' : 's' }));
(async () => {
  for (const [phone, dark] of [[true, false], [false, false], [true, true]]) {
    const { b, p, errs } = await open({ phone, dark, tab: 'today', lang: 'sk', settings: { dash: { items } }, seed: () => {
      const st = JSON.parse(localStorage.getItem('claude_workspace_v2') || '{}');
      st.timetable = { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], periods: [{ start: '08:00', end: '08:45' }, { start: '08:55', end: '09:40' }], cells: { '0-0': { subject: 'Matematika', short: 'MAT' }, '1-0': { subject: 'Fyzika', short: 'FYZ' }, '2-0': { subject: 'Matematika', short: 'MAT' }, '3-0': { subject: 'Fyzika', short: 'FYZ' }, '4-0': { subject: 'Matematika', short: 'MAT' } }, cellsB: {}, rotation: { enabled: false } };
      localStorage.setItem('claude_workspace_v2', JSON.stringify(st)); } });
    await p.waitForTimeout(800);
    const r = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('.td-grid > .td-tile:not(.td-hero):not(.td-week)')];
      const bgs = new Set(tiles.map(t => getComputedStyle(t).backgroundColor));
      const big = [...document.querySelectorAll('.td-grid .td-big')].map(e => parseFloat(getComputedStyle(e).fontSize));
      const hero = [...document.querySelectorAll('.td-hero-name')].map(e => parseFloat(getComputedStyle(e).fontSize));
      const hw = document.querySelector('.td-hw'); const cz = document.querySelector('.td-custom');
      const dayDots = [...document.querySelectorAll('.td-day.has')].map(d => { const a = getComputedStyle(d, '::after'); return a.position; });
      return { bgs: [...bgs], big, hero, deco: !!document.querySelector('.td-lunch-deco'), hwBig: hw ? !!hw.querySelector('.td-big') : null, hwStripe: hw ? getComputedStyle(hw).borderLeftWidth : '', czText: cz ? cz.innerText.trim() : 'x', czLabel: cz && cz.getAttribute('aria-label'), czBox: cz && cz.getBoundingClientRect().height, live: [...document.querySelectorAll('.td-live')].map(e => getComputedStyle(e).animationName), dayDots };
    });
    const tag = (phone ? 'phone' : 'desk') + (dark ? ' dark' : '');
    assert.strictEqual(r.bgs.length, 1, tag + ': every tile has the same card colour: ' + r.bgs.join(' | '));
    assert(r.big.every(x => x <= 24.5), tag + ': main values at most 24px: ' + r.big);
    assert(r.hero.every(x => x <= 28.5), tag + ': hero name at most 28px: ' + r.hero);
    assert(!r.deco, tag + ': no 3D lunch box');
    assert.strictEqual(r.hwBig, false, tag + ': homework has no big count'); assert(parseFloat(r.hwStripe) < 2, tag + ': no stripe');
    assert(r.czText === '' && r.czLabel && r.czBox >= 44, tag + ': Customize is an icon button with a label');
    assert(r.live.every(a => a === 'none'), tag + ': the hero does not pulse');
    assert(r.dayDots.every(x => x !== 'absolute'), tag + ': week dots sit under the date');
    assert(!errs.length, errs.join('\n')); await b.close();
  }
  console.log('dash_calm ok');
})().catch(e => { console.error(e); process.exit(1); });
