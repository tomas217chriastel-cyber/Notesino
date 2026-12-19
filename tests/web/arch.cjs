const assert = require('assert'); const { open } = require('../lib/common.cjs');
const gaps = (p) => p.evaluate(() => { const W = innerWidth, H = innerHeight, b = Array.from(document.querySelectorAll('.orb-it')).map(e => e.getBoundingClientRect()); let min = 1e9, out = 0;
  for (let i = 0; i < b.length; i++) { if (b[i].left < 0 || b[i].top < 0 || b[i].right > W || b[i].bottom > H) out++; for (let j = i + 1; j < b.length; j++) { const dx = (b[j].left + b[j].right - b[i].left - b[i].right) / 2, dy = (b[j].top + b[j].bottom - b[i].top - b[i].bottom) / 2; min = Math.min(min, Math.hypot(dx, dy) - (b[i].width + b[j].width) / 2); } }
  return { n: b.length, min: Math.round(min * 10) / 10, out, size: Math.round(b[0].width), ys: b.map(r => Math.round(r.top)).join(',') }; });
(async () => {
  for (const phone of [true, false]) {
    const { b, p, errs } = await open({ phone, lang: 'sk', tab: 'today' });
    await p.evaluate(() => { localStorage.setItem('notesino_user_v1', JSON.stringify({ relayUrl: 'http://127.0.0.1:1', token: 't', profile: { id: 'g1', name: 'Anna Nova' } })); }); await p.reload(); await p.waitForTimeout(1800);
    for (const [w, h] of phone ? [[320, 568], [360, 740], [375, 667], [412, 915], [430, 932]] : [[1280, 900], [1920, 1080], [900, 600], [740, 360]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(350); await p.click('#orbBtn'); await p.waitForTimeout(700);
      const g = await gaps(p); console.log((phone ? 'phone ' : 'desk ') + w + 'x' + h, JSON.stringify(g)); assert(g.n === 7 && g.out === 0, 'all inside'); assert(g.min >= 4, 'spacing ' + g.min);
      if (!phone && w >= 900) { for (let i = 0; i < 7; i++) { const c = await p.evaluate(i => { const r = document.querySelectorAll('.orb-it')[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i); await p.mouse.move(c[0], c[1]); await p.waitForTimeout(260); const gh = await gaps(p); assert(gh.min >= 4 && gh.out === 0, 'hover ' + i + ' ' + JSON.stringify(gh)); } console.log('  hover on each item keeps spacing'); await p.mouse.move(5, 5); }
      if (w === 360 || w === 1280) await p.screenshot({ path: __dirname + '/arch_' + (phone ? 'phone' : 'desk') + '.png' });
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    }
    assert(!errs.length, errs.join(';')); await b.close();
  }
  console.log('arch passed');
})().catch(e => { console.error(e.message); process.exit(1); });
