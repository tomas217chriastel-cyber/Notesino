// at rest and scrolled to the end of each tab, nothing that floats (tab bar, top bar) may cover a control for good
const assert = require('assert'); const { open } = require('../lib/common.cjs');
(async () => { const bad = [];
  await Promise.all([true, false].map(async phone => { for (const tab of ['today', 'timetable', 'board', 'reminders']) {
    const { b, p } = await open({ phone, lang: 'sk', tab });
    await p.evaluate(() => { document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; }); window.scrollTo(0, 1e6); });
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const bars = [...document.querySelectorAll('.tabs-bottom, .appbar')].map(e => e.getBoundingClientRect()).filter(o => o.width && o.height), out = [];
      const all = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')].filter(e => { if (e.closest('.tabs-bottom, .appbar, .sheet, .subject-modal-overlay')) return false; const cs = getComputedStyle(e), q = e.getBoundingClientRect(); return q.width && q.height && cs.visibility !== 'hidden' && +cs.opacity; });
      const last = all.sort((a, c) => c.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
      if (last) { const q = last.getBoundingClientRect(); bars.forEach(o => { const ix = Math.min(q.right, o.right) - Math.max(q.left, o.left), iy = Math.min(q.bottom, o.bottom) - Math.max(q.top, o.top); if (ix > 6 && iy > 6) out.push((last.id || last.className) + ' ' + Math.round(ix) + 'x' + Math.round(iy)); }); }
      return { out, wide: document.documentElement.scrollWidth > innerWidth }; });
    if (r.out.length || r.wide) bad.push((phone ? 'phone ' : 'desk ') + tab + ': ' + r.out.join(', ') + (r.wide ? ' sideways scroll' : ''));
    await b.close(); } }));
  console.log(bad.join('\n') || 'no overlaps'); assert(!bad.length, 'overlaps'); console.log('overlap passed');
})().catch(e => { console.error(e.message); process.exit(1); });
