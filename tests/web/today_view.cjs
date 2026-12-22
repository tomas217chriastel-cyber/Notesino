/* 2.1: Today: lesson card, day line, one Coming up list, calm sizes; search and "What do I need?" lead to the right place. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const seed = () => {
  const st = JSON.parse(localStorage.getItem('claude_workspace_v2') || '{}'), cells = {};
  for (let d = 0; d < 7; d++) for (let i = 0; i < 2; i++) cells[d + '-' + i] = i ? { subject: 'Fyzika', short: 'FYZ', room: 'Lab 1' } : { subject: 'Matematika', short: 'MAT', room: '12' };
  st.timetable = { days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], periods: [{ start: '00:01', end: '00:02' }, { start: '00:03', end: '23:59' }], cells, cellsB: {}, rotation: { enabled: false } };
  localStorage.setItem('claude_workspace_v2', JSON.stringify(st));
  const now = Date.now(), iso = n => new Date(now - n * 864e5).toISOString().slice(0, 10);
  localStorage.setItem('notesino_edu_grades_v1', JSON.stringify({ grades: [{ subject: 'Fyzika', num: 3, value: '3', type: '1', weight: 1, date: iso(3) }, { subject: 'Fyzika', num: 2, value: '2', type: '1', weight: 1, date: iso(2) }, { subject: 'Matematika', num: 1, type: '1', weight: 1, date: iso(1) }] }));
  const t = new Date(); t.setHours(8, 0, 0, 0);
  localStorage.setItem('notesino-reminders-v1', JSON.stringify([{ id: 'a', title: 'Referát', kind: 'homework', subject: 'Fyzika', start: +t + 864e5, due: +t + 864e5, allDay: true, created: 1 }, { id: 'b', title: 'Tréning', start: +t + 2 * 864e5, created: 1 }]));
};
(async () => {
  await Promise.all([[true, false], [false, false], [true, true]].map(async ([phone, dark]) => {
    const { b, p, errs } = await open({ phone, dark, tab: 'today', lang: 'sk', seed: null, route: async p => p.addInitScript(seed) });
    const tag = (phone ? 'phone' : 'desk') + (dark ? ' dark' : '');
    const r = await p.evaluate(() => { const q = s => [...document.querySelectorAll('#todayWrap ' + s)], cs = getComputedStyle; return { name: q('.ty-hero-name')[0].textContent, segs: q('.ty-seg').length, on: q('.ty-seg.on').length, rows: q('.ty-row').map(e => e.innerText.replace(/\s+/g, ' ')), text: document.getElementById('todayWrap').innerText, big: Math.max(...q('*').map(e => parseFloat(cs(e).fontSize))), small: Math.min(...q('*').filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => parseFloat(cs(e).fontSize))), bgs: new Set(q('.ty-card').map(e => cs(e).backgroundColor)).size }; });
    assert.strictEqual(r.name, 'Fyzika', tag); assert.strictEqual(r.segs, 2); assert.strictEqual(r.on, 1);
    assert.strictEqual(r.rows.length, 2, tag + r.rows); assert(/Referát.*Úloha.*Zajtra/.test(r.rows[0]), r.rows[0]);
    assert(!/undefined|NaN|null/.test(r.text), tag + ' no raw values: ' + r.text); assert(/2,00/.test(r.text), 'average in Slovak form'); assert(/Matematika 1/.test(r.text), 'latest grade named');
    assert(r.big <= 34 && r.small >= 12, tag + ' sizes ' + r.big + ' ' + r.small); assert.strictEqual(r.bgs, 1, 'one card colour');
    assert(!/\b(Coming up|Homework|Tomorrow|Starts|Grades|Latest|lessons)\b/.test(r.text), 'all Slovak: ' + r.text);
    /* search */
    await p.keyboard.press('Control+k'); await p.waitForTimeout(400); await p.keyboard.type('fyz'); await p.waitForTimeout(200);
    const kinds = await p.$$eval('#searchResults .search-result-kind', x => x.map(e => e.textContent)); assert(['Známky', 'Hodina'].every(k => kinds.includes(k)), 'search kinds ' + kinds);
    await p.fill('#searchInput', 'tréning'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    assert.strictEqual(await p.evaluate(() => document.body.getAttribute('data-section')), 'reminders', 'Enter opens the first result'); assert(!(await p.$('.sheet.open')), 'search closed');
    /* what do I need */
    await p.evaluate(() => document.querySelector('.tab[data-tab="today"]').click()); await p.waitForTimeout(500);
    await p.click('.ty-grades'); await p.waitForTimeout(400);
    assert(/Fyzika spraví priemer 2,00/.test(await p.textContent('.gr2-needcard')), await p.textContent('.gr2-needcard'));
    await p.click('.gr2-needcard'); await p.waitForTimeout(300); assert(await p.isVisible('.gr2-calc'), 'calculator for that subject');
    assert(!errs.length, errs.join('\n')); await b.close();
  }));
  console.log('today_view ok');
})().catch(e => { console.error(e); process.exit(1); });
