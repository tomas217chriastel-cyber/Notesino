/* 2.1: one You screen (profile, look, school, friends, settings), opened from the avatar; every row opens its window, with a way back. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => {
  await Promise.all([[true, false], [false, false], [true, true]].map(async ([phone, signed]) => {
    const { b, p, errs } = await open({ phone, lang: 'sk', tab: 'today' });
    if (signed) { await p.evaluate(() => localStorage.setItem('notesino_user_v1', JSON.stringify({ relayUrl: 'http://127.0.0.1:1', token: 't', profile: { id: 'g1', name: 'Anna Nova' } }))); await p.reload(); await p.waitForTimeout(1800); }
    const nav = await p.evaluate(() => ({ old: ['newsBtn', 'eventBtn', 'settingsBtn', 'meTab', 'moreMenuBtn', 'orbBtn'].map(id => { const e = document.getElementById(id); return e ? e.getBoundingClientRect().width : 0; }), tabs: [...document.querySelectorAll('.tab')].filter(t => t.getBoundingClientRect().width > 0).map(t => t.dataset.tab), on: [...document.querySelectorAll('.tab.active')].filter(t => t.getBoundingClientRect().width > 0).length }));
    assert(nav.old.every(w => w === 0), 'old buttons gone ' + nav.old); assert.deepStrictEqual(nav.tabs, ['today', 'timetable', 'board', 'reminders']); assert.strictEqual(nav.on, 1, 'one tab looks selected');
    for (const [w, h] of phone ? [[320, 568], [393, 852], [740, 360]] : [[1280, 900], [900, 600]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
      await p.click('#avatarBtn'); await p.waitForTimeout(500);
      const g = await p.evaluate(() => { const s = document.getElementById('meSheet'), r = s.getBoundingClientRect(); return { open: s.classList.contains('open'), out: r.left < 0 || r.right > innerWidth + .5 || s.scrollWidth > s.clientWidth + 1, small: [...s.querySelectorAll('button, summary')].filter(e => e.offsetParent && !e.closest('.ns-sec-body')).filter(e => { const q = e.getBoundingClientRect(); return q.height < 43.5 || q.width < 43.5; }).map(e => e.className) }; });
      assert(g.open && !g.out && !g.small.length, w + 'x' + h + ' ' + JSON.stringify(g));
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    }
    await p.setViewportSize(phone ? { width: 393, height: 852 } : { width: 1280, height: 900 });
    const rows = await p.evaluate(() => { document.getElementById('avatarBtn').click(); return document.querySelectorAll('#meSheet .me-tile').length; });
    assert(rows >= (signed ? 6 : 4), 'rows ' + rows);
    for (let i = 0; i < rows; i++) {
      await p.evaluate(() => { window.NotesinoCloseSheets(); document.getElementById('avatarBtn').click(); }); await p.waitForTimeout(250);
      const l = await p.evaluate(i => { const t = document.querySelectorAll('#meSheet .me-tile')[i], s = t.innerText; t.click(); return s; }, i); await p.waitForTimeout(450);
      const st = await p.evaluate(() => { const s = document.querySelector('.sheet.open'), c = document.getElementById('calcWin'); return { sheet: s ? s.id : '', back: !!(s && s.querySelector('.sheet-back:not([hidden])')), calc: !!(c && c.classList.contains('open')) }; });
      assert(st.calc || (st.sheet && st.sheet !== 'meSheet'), l + ' opens a window ' + JSON.stringify(st)); if (st.calc) await p.evaluate(() => window.NsCalc.close());
    }
    await p.evaluate(() => { window.NotesinoCloseSheets(); document.getElementById('avatarBtn').click(); }); await p.waitForTimeout(400);
    await p.click('#meSheet .me-theme .seg-btn >> nth=1'); await p.waitForTimeout(400);
    assert.strictEqual(await p.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'theme switch');
    assert(!errs.length, errs.join(';')); await b.close();
  }));
  console.log('you ok');
})().catch(e => { console.error(e); process.exit(1); });
