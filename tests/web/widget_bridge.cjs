/* 2.0.1: the one Orbit widget gets lunch, homework, the next test and the calculator's last answer:
   on Android through NotesinoNative.saveWidget, on iPhone through the widget snapshot. */
const assert = require('assert'); const { chromium } = require('../lib/pw.cjs'); const { devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8793';
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext(Object.assign({}, devices['Pixel 7'], { serviceWorkers: 'block' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const today = iso(new Date()), in3 = iso(new Date(Date.now() + 3 * 864e5));
  await p.addInitScript(([today, in3]) => {
    if (!sessionStorage.getItem('s')) {
      sessionStorage.setItem('s', '1'); localStorage.setItem('notesino_lang_v1', 'sk'); localStorage.setItem('notesino_onboard_v1', 'done'); ['1_75', '1_9', '1_95', '1_99', '2_0'].forEach(v => localStorage.setItem('notesino_seen_v' + v, '1')); localStorage.setItem('notesino_welcome_done_v1', '1');
      localStorage.setItem('notesino_lunch_v1', JSON.stringify({ at: Date.now(), from: today, days: [{ date: today, meals: [{ k: '2', from: '23:58', to: '23:59', until: today + ' 23:59:00', choices: ['A', 'B'], ordered: 'B', off: false, rows: [{ n: 'B', ns: ['B'], name: 'Rezeň so zemiakmi', sub: [] }] }] }] }));
      localStorage.setItem('notesino_edu_tests_v1', JSON.stringify([{ subject: 'Matematika', kind: 'Písomka', title: 'Funkcie', date: in3 }]));
    }
    window.__w = []; window.NotesinoNative = { saveWidget: j => window.__w.push(JSON.parse(j)), saveCalc() {}, saveTimetable() {}, notifyState: () => 'granted' };
  }, [today, in3]);
  await p.goto(BASE + '/index.html'); await p.waitForTimeout(4500);
  const snap = await p.evaluate(() => window.NotesinoWidgetSnapshot());
  assert(snap.lunch && snap.lunch.letter === 'B' && /Rezeň/.test(snap.lunch.name), 'snapshot lunch: ' + JSON.stringify(snap.lunch));
  assert(snap.test && snap.test.s === 'Matematika' && snap.test.date === in3, 'snapshot test: ' + JSON.stringify(snap.test));
  const last = await p.evaluate(() => window.__w[window.__w.length - 1]);
  assert(last, 'Android widget data sent');
  assert.strictEqual(last.lang, 'sk'); assert(last.lunch && last.lunch.letter === 'B', 'lunch sent');
  assert(Array.isArray(last.hw), 'homework list sent'); assert(last.test && last.test.s === 'Matematika', 'next test sent');
  /* a calculator answer reaches it too */
  await p.evaluate(() => { window.NsCalc.open(); });
  for (const k of ['9', '×', '9', '=']) await p.evaluate(t => [...document.querySelectorAll('#calcWin .calc-k')].find(x => x.textContent.trim() === t).click(), k);
  await p.waitForTimeout(2200);
  assert.strictEqual(await p.evaluate(() => window.__w[window.__w.length - 1].calc), '81', 'calculator answer sent');
  assert(!errs.length, errs.join('\n')); await b.close(); console.log('widget_bridge ok');
})().catch(e => { console.error(e); process.exit(1); });
