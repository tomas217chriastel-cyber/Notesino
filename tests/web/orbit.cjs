const assert = require('assert'); const { open } = require('../lib/common.cjs');
const inView = (p) => p.evaluate(() => { const W = innerWidth, H = innerHeight; return Array.from(document.querySelectorAll('.orb-it')).map(b => { const r = b.getBoundingClientRect(); return { ok: r.left >= 0 && r.top >= 0 && r.right <= W && r.bottom <= H, r: [Math.round(r.left), Math.round(r.top)], l: b.getAttribute('aria-label') }; }); });
(async () => {
  for (const phone of [true, false]) {
    const { b, p, errs } = await open({ phone, lang: 'sk', tab: 'today' });
    const nav = await p.evaluate(() => ({ old: ['avatarBtn', 'newsBtn', 'eventBtn', 'settingsBtn', 'meTab'].map(id => { const e = document.getElementById(id); return e ? e.getBoundingClientRect().width : 0; }), tabs: Array.from(document.querySelectorAll(innerWidth < 720 ? '.tabs-bottom .tab' : '.tabs-top .tab')).filter(t => t.getBoundingClientRect().width > 0).length }));
    console.log(phone ? 'phone' : 'desk', JSON.stringify(nav)); assert(nav.old.every(w => w === 0), 'old nav buttons hidden'); assert.strictEqual(nav.tabs, 4, 'four tabs');
    const bb = await p.evaluate(() => { const r = document.getElementById('orbBtn').getBoundingClientRect(); return { r: innerWidth - r.right, b: innerHeight - r.bottom, w: r.width, face: document.getElementById('orbFace').textContent || document.getElementById('orbFace').innerHTML.length }; });
    console.log('button', JSON.stringify(bb)); assert(bb.w > 40 && bb.r < 40, 'floating button bottom-right');
    await p.click('#orbBtn'); await p.waitForTimeout(700);
    let it = await inView(p); console.log('items', it.map(x => x.l + '@' + x.r).join(' | ')); assert(it.length >= 4 && it.every(x => x.ok), 'all items inside');
    await p.screenshot({ path: __dirname + '/orbit_' + (phone ? 'phone' : 'desk') + '.png' });
    assert.strictEqual(await p.getAttribute('#orbBtn', 'aria-expanded'), 'true');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); assert(!(await p.evaluate(() => document.body.classList.contains('orb-open'))), 'Esc closes');
    // each item opens a window, and the button hides while it is open
    const n = it.length;
    for (let i = 0; i < n; i++) {
      await p.click('#orbBtn'); await p.waitForTimeout(500);
      const lab = await p.evaluate(i => document.querySelectorAll('.orb-it')[i].getAttribute('aria-label'), i);
      await p.evaluate(i => document.querySelectorAll('.orb-it')[i].click(), i); await p.waitForTimeout(600); await p.waitForFunction(() => +getComputedStyle(document.getElementById('orbBtn')).opacity < .5, null, { timeout: 4000 }).catch(() => {});
      const st = await p.evaluate(() => ({ sheet: (document.querySelector('.sheet.open') || {}).id || '', op: getComputedStyle(document.getElementById('orbBtn')).opacity, orb: document.body.classList.contains('orb-open') }));
      console.log(' ', lab, '->', JSON.stringify(st)); assert(st.sheet && !st.orb, lab + ' opens a window'); assert(+st.op < .5, 'button hidden behind the window');
      await p.evaluate(() => { const b = document.querySelector('[data-sheet-close]'); if (b) b.click(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    }
    // tap outside closes
    await p.click('#orbBtn'); await p.waitForTimeout(500); await p.mouse.click(30, 200); await p.waitForTimeout(400);
    assert(!(await p.evaluate(() => document.body.classList.contains('orb-open'))), 'outside tap closes');
    // fits at other sizes
    for (const [w, h] of phone ? [[320, 568], [360, 740], [412, 915], [740, 360]] : [[1280, 900], [900, 600]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
      await p.click('#orbBtn'); await p.waitForTimeout(600); it = await inView(p);
      console.log(w + 'x' + h, it.every(x => x.ok), it.map(x => x.r.join(',')).join(' ')); assert(it.every(x => x.ok), 'inside at ' + w + 'x' + h);
      if (w === 320) await p.screenshot({ path: __dirname + '/orbit_320.png' });
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    }
    assert(!errs.length, 'errors ' + errs.join(';')); await b.close();
  }
  { const { b, p, errs } = await open({ phone: true, lang: 'en', tab: 'today' });
    await p.evaluate(() => { localStorage.setItem('notesino_user_v1', JSON.stringify({ relayUrl: 'http://127.0.0.1:1', token: 't', profile: { id: 'g1', name: 'Anna Nova' } })); }); await p.reload(); await p.waitForTimeout(1800);
    for (const [w, h] of [[320, 568], [412, 915], [740, 360]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); await p.click('#orbBtn'); await p.waitForTimeout(600);
      const it = await inView(p); console.log('signed in', w + 'x' + h, it.length, it.map(x => x.l).join(', ')); assert(it.length === 7 && it.every(x => x.ok), 'seven items inside at ' + w);
      if (w === 412) await p.screenshot({ path: __dirname + '/orbit_signed.png' }); await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    await b.close(); }
  console.log('orbit passed');
})().catch(e => { console.error(e); process.exit(1); });
