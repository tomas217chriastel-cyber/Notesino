/* 2.0: the notebooks button is a tab docked to the side panel's edge, and the panel is slim. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const box = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right }; }, s);
(async () => {
  for (const vp of [{ phone: true }, { phone: true, size: { width: 375, height: 812 } }, { phone: false }]) {
    const { b, p, errs } = await open({ phone: vp.phone, lang: 'sk', tab: 'board' });
    if (vp.size) await p.setViewportSize(vp.size);
    await p.waitForTimeout(500);
    const W = await p.evaluate(() => innerWidth), tag = vp.phone ? 'phone ' + W : 'desk';
    let d = await box(p, '#nbCrumb'), side = await box(p, '#nbSide');
    if (vp.phone) {
      assert(Math.abs(d.x) < 1, tag + ': closed tab touches the left edge ' + d.x);
      assert.strictEqual(await p.getAttribute('#nbCrumb', 'aria-expanded'), 'false');
      await p.click('#nbCrumb'); await p.waitForTimeout(600);
      d = await box(p, '#nbCrumb'); side = await box(p, '#nbSide');
      assert(side.x > -1 && side.w <= 272.5, tag + ': panel open and slim ' + JSON.stringify(side));
      assert(Math.abs(d.x - side.r) < 1.5, tag + ': open tab sits on the panel edge ' + d.x + ' vs ' + side.r);
      assert.strictEqual(await p.getAttribute('#nbCrumb', 'aria-expanded'), 'true');
      assert.strictEqual(await p.getAttribute('#nbCrumb', 'aria-label'), 'Skryť zošity');
    } else {
      assert(Math.abs(d.x - side.r) < 1.5, 'desk: tab on the panel edge');
      assert(side.w <= 249, 'desk panel width ' + side.w);
    }
    const mat = await box(p, '.nb-mat-entry'); assert(mat.h <= 48, tag + ': Materials card is one compact row ' + mat.h);
    const rows = await p.$$eval('#nbSide .nb-book-btn, #nbSide .nb-page-btn, #nbSide .nb-folder-btn', x => x.map(e => e.getBoundingClientRect().height));
    assert(rows.every(h => h <= 44.5), tag + ': rows no taller than 44 ' + rows);
    const small = await p.$$eval('#nbSide *', x => x.filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && e.offsetParent).map(e => parseFloat(getComputedStyle(e).fontSize)).filter(f => f < 12));
    assert(!small.length, tag + ': no text under 12px ' + small);
    const t = await box(p, '#nbCrumb'); assert(t.h >= 44, 'tab 44px tall');
    if (vp.phone) { await p.click('#nbCrumb'); await p.waitForTimeout(600); assert.strictEqual(await p.getAttribute('#nbCrumb', 'aria-expanded'), 'false', 'tab closes the panel'); }
    else { await p.click('#nbCrumb'); await p.waitForTimeout(500); d = await box(p, '#nbCrumb'); const edge = await p.evaluate(() => document.querySelector('.nbk').getBoundingClientRect().left); assert(Math.abs(d.x - edge) < 1, 'desk: hidden panel leaves the tab at the edge of the notes area ' + d.x + ' vs ' + edge); await p.click('#nbCrumb'); await p.waitForTimeout(400); }
    const ph = await p.evaluate(() => getComputedStyle(document.querySelector('.nb-blocks [data-ph]') || document.body).getPropertyValue('--x') || (document.querySelector('.nb-blocks [data-ph]') || {}).dataset?.ph);
    assert(!/Write, or type/.test(ph || ''), 'empty-line hint in Slovak: ' + ph);
    assert(!errs.length, errs.join(';')); await b.close();
  }
  console.log('side_dock ok');
})().catch(e => { console.error(e); process.exit(1); });
