/* 2.0: index.html#calc opens the calculator (widgets link there); a result reaches the lock-screen snapshot
   and the Android home-screen calculator (NotesinoNative.saveCalc). */
const assert = require('assert'); const { chromium } = require('../lib/pw.cjs'); const { devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8793';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(Object.assign({}, devices['Pixel 7'], { serviceWorkers: 'block' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('notesino_lang_v1', 'sk'); localStorage.setItem('notesino_onboard_v1', 'done'); ['1_75', '1_9', '1_95', '1_99', '2_0'].forEach(v => localStorage.setItem('notesino_seen_v' + v, '1')); localStorage.setItem('notesino_welcome_done_v1', '1'); localStorage.setItem('notesino_last_tab_v1', 'today'); }
    window.__native = []; window.NotesinoNative = { saveCalc: j => window.__native.push(JSON.parse(j)), saveTimetable() {}, notifyState: () => 'granted' };
  });
  await p.goto(BASE + '/index.html#calc'); await p.waitForTimeout(2600);
  assert(await p.evaluate(() => document.getElementById('calcWin') && document.getElementById('calcWin').classList.contains('open')), '#calc opens the calculator');
  assert.strictEqual(await p.evaluate(() => location.hash), '', 'the link is used once');
  for (const k of ['7', '×', '6', '=']) await p.evaluate(t => { const b = [...document.querySelectorAll('#calcWin .calc-k')].find(x => x.textContent.trim() === t); b.click(); }, k);
  const nat = await p.evaluate(() => window.__native[window.__native.length - 1]);
  assert(nat && nat.last === '42' && nat.lang === 'sk', 'home-screen calculator told the result and language: ' + JSON.stringify(nat));
  const snap = await p.evaluate(() => window.NotesinoWidgetSnapshot().calc);
  assert(snap && snap.r === '42' && /7\*6/.test(snap.e), 'lock-screen snapshot has the answer: ' + JSON.stringify(snap));
  await p.evaluate(() => window.NsCalc.close()); await p.evaluate(() => { location.hash = 'calc'; }); await p.waitForTimeout(700);
  assert(await p.evaluate(() => document.getElementById('calcWin').classList.contains('open')), 'a later #calc opens it again');
  assert(!errs.length, errs.join('\n')); await b.close(); console.log('calc_deeplink ok');
})().catch(e => { console.error(e); process.exit(1); });
