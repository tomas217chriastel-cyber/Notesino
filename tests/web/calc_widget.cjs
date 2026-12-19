/* 2.0: the full calculator as a dashboard widget: same keys as the window, shared history, keyboard only when focused. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const items = [{ id: 'calc_w1', t: 'calc', size: 'w' }, { id: 'memo_1', t: 'memo', size: 'w' }];
const key = (p, t) => p.evaluate(t => { const b = [...document.querySelectorAll('.td-calcw .calc-k')].find(x => x.textContent.trim() === t); if (!b) throw new Error('no key ' + t); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); }, t);
const disp = p => p.evaluate(() => ({ e: document.querySelector('.td-calcw .calc-expr').textContent, r: document.querySelector('.td-calcw .calc-res').textContent }));
(async () => {
  for (const [phone, W] of [[true, 360], [false, 1280]]) {
    const { b, p, errs } = await open({ phone, tab: 'today', lang: 'en', settings: { dash: { items } } });
    if (phone) { await p.setViewportSize({ width: W, height: 780 }); await p.waitForTimeout(300); }
    const w = p.locator('.td-calcw'); assert.strictEqual(await w.count(), 1, 'widget on the dashboard');
    const box = await w.boundingBox(); assert(box.x >= 0 && box.x + box.width <= W + .5, 'fits ' + JSON.stringify(box));
    const keys = await p.$$eval('.td-calcw .calc-k:not([hidden])', x => x.filter(e => e.offsetParent).map(e => e.getBoundingClientRect().height));
    assert(keys.length === 20 && keys.every(h => h >= 44), 'twenty keys, 44px or more: ' + keys);
    await key(p, '1'); await key(p, '2'); await key(p, '+'); await key(p, '3'); await key(p, '×'); await key(p, '2');
    assert.strictEqual((await disp(p)).r, '= 18'); await key(p, '=');
    assert.strictEqual((await disp(p)).e, '18');
    /* keyboard while focused */
    await p.keyboard.press('Delete'); await p.keyboard.type('7*6'); assert.strictEqual((await disp(p)).r, '= 42', 'typing goes to the focused widget');
    await p.keyboard.press('Enter');
    /* not when typing elsewhere */
    await p.click('.td-memo-ed'); await p.keyboard.type('5'); assert.strictEqual((await disp(p)).e, '42', 'keys typed in the note stay in the note');
    /* survives the dashboard redraw */
    await p.evaluate(() => { const b = [...document.querySelectorAll('.td-calcw .calc-k')].find(x => x.textContent.trim() === '9'); b.click(); });
    await p.evaluate(() => document.querySelector('.tabs [data-tab="today"]') && window.dispatchEvent(new Event('focus')));
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(300);
    assert.strictEqual((await disp(p)).e, '9', 'expression survives a redraw');
    /* shared history and expand */
    await p.click('.td-calcw .calc-expand'); await p.waitForTimeout(500);
    assert(await p.evaluate(() => document.getElementById('calcWin').classList.contains('open')), 'expand opens the window');
    await p.click('#calcWin .calc-bar .calc-ib:first-child'); await p.waitForTimeout(400);
    const rows = await p.$$eval('#calcWin .calc-hist-row', r => r.map(x => x.textContent));
    assert(/42/.test(rows[0]) && rows.some(t => /18/.test(t)), 'window history has the widget sums: ' + rows.join(' | '));
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    /* angle is shared */
    await p.click('.td-calcw .calc-chip'); assert.strictEqual(await p.textContent('.td-calcw .calc-chip'), 'RAD');
    await p.evaluate(() => window.NsCalc.open()); await p.waitForTimeout(300); assert.strictEqual(await p.textContent('#calcWin .calc-chip'), 'RAD', 'window follows the widget angle');
    await p.evaluate(() => window.NsCalc.close()); await p.click('.td-calcw .calc-chip');
    assert(!errs.length, errs.join('\n')); await b.close();
  }
  console.log('calc_widget ok');
})().catch(e => { console.error(e); process.exit(1); });
