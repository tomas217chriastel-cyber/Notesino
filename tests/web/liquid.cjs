const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  for (const settings of [{}, { appearance: { tabStyle: 'float' } }]) {
    const { b, p, errs } = await open({ phone: true, lang: 'sk', tab: 'today', settings });
    const st = () => p.evaluate(() => { const nav = document.querySelector('.tabs-bottom'), d = nav.querySelector('.lq-drop'), a = nav.querySelector('.tab.active'), ar = a.getBoundingClientRect(), nr = nav.getBoundingClientRect(), ic = a.querySelector('svg').getBoundingClientRect();
      return { on: nav.classList.contains('lq-on'), cx: +d.getAttribute('cx'), tabX: ar.left - nr.left + ar.width / 2, rx: +d.getAttribute('rx'), lift: Math.round(ar.top + ar.height / 2 - (ic.top + ic.height / 2)), stroke: getComputedStyle(a.querySelector('svg')).stroke, path: nav.querySelector('.lq-bg').getAttribute('d').length, tab: a.dataset.tab }; });
    let s = await st(); console.log(JSON.stringify(settings), JSON.stringify(s));
    assert(s.on && Math.abs(s.cx - s.tabX) < 2 && s.path > 20, 'drop under the active tab');
    await p.screenshot({ path: __dirname + '/liquid_' + (settings.appearance ? 'float' : 'classic') + '.png', clip: { x: 0, y: 760, width: 412, height: 155 } });
    await p.tap('.tabs-bottom [data-tab="board"]'); await p.waitForTimeout(260);
    const mid = await st(); console.log('mid', mid.cx.toFixed(0), mid.rx.toFixed(1));
    await p.waitForTimeout(500); s = await st(); console.log('end', JSON.stringify(s));
    assert(mid.rx > 24 && Math.abs(s.cx - s.tabX) < 2 && s.rx === 23 && s.lift > 8 && /255, 255, 255/.test(s.stroke), 'flows, stretches mid-way, lands, icon lifted and white');
    await p.screenshot({ path: __dirname + '/liquid_board.png', clip: { x: 0, y: 760, width: 412, height: 155 } });
    assert(!errs.length, errs.join(';')); await b.close();
  }
  // desktop: pill stretches while moving
  const { b, p } = await open({ lang: 'sk', tab: 'today' });
  await p.click('.tabs-top [data-tab="timetable"]'); await p.waitForTimeout(200);
  const tf = await p.evaluate(() => getComputedStyle(document.querySelector('.tabs-top .tab-pill')).transform); console.log('desk mid', tf);
  assert(/matrix\(1\.[0-9]+/.test(tf) || /matrix\(0\.9/.test(tf), 'stretch'); await b.close();
  console.log('liquid passed');
})().catch(e => { console.error(e); process.exit(1); });
