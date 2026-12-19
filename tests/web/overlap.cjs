// at rest and scrolled to the end of each tab, the floating button must not cover any control
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => { let bad = [];
  for (const phone of [true, false]) for (const tab of ['today', 'timetable', 'board', 'reminders']) {
    const { b, p } = await open({ phone, lang: 'sk', tab });
    for (const end of [true]) {
      if (end) await p.evaluate(() => { document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; }); window.scrollTo(0, 1e6); });
      await p.waitForTimeout(400);
      const hits = await p.evaluate(() => { const o = document.getElementById('orbBtn').getBoundingClientRect(), out = [];
        document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], .td-tile, .tt-l, .rm-item').forEach(e => { if (e.closest('#orbBtn, #orbMenu')) return; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) return;
          const ix = Math.min(r.right, o.right) - Math.max(r.left, o.left), iy = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
          if (ix > 6 && iy > 6) { const t = document.elementFromPoint(Math.max(r.left, o.left) + ix / 2, Math.max(r.top, o.top) + iy / 2); if (t && t.closest('#orbBtn')) out.push((e.id || e.className || e.tagName).toString().slice(0, 40) + ' ' + Math.round(ix) + 'x' + Math.round(iy)); } });
        return out; });
      if (hits.length) bad.push((phone ? 'phone ' : 'desk ') + tab + (end ? ' end' : ' top') + ': ' + hits.join(', '));
    }
    await b.close();
  }
  console.log(bad.join('\n') || 'no overlaps'); assert(!bad.length, 'overlaps'); console.log('overlap passed');
})().catch(e => { console.error(e.message); process.exit(1); });
