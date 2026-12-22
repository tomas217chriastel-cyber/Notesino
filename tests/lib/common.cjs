/* open(): the app in a fresh browser with a seeded profile (Slovak or English, light or dark, phone or desktop). */
const { chromium } = require('./pw.cjs'); const { devices } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8793';
exports.open = async (opts = {}) => {
  const b = await chromium.launch(); const ctx = await b.newContext(Object.assign(opts.phone ? Object.assign({}, devices['Pixel 7']) : { viewport: { width: 1280, height: 820 } }, { serviceWorkers: 'block', colorScheme: opts.dark ? 'dark' : 'light' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript((o) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('notesino_lang_v1', o.lang || 'sk'); localStorage.setItem('notesino_onboard_v1', 'done'); ['1_75', '1_9', '1_95', '1_99', '2_0', '2_1'].forEach(v => localStorage.setItem('notesino_seen_v' + v, '1')); localStorage.setItem('notesino_welcome_done_v1', '1'); localStorage.setItem('notesino_last_tab_v1', o.tab || 'board'); localStorage.setItem('notesino_settings_v1', JSON.stringify(Object.assign({ startTab: 'last' }, o.dark ? { appearance: { theme: 'dark' } } : {}, o.settings || {}))); if (o.seed) o.seed(); } }, { lang: opts.lang, tab: opts.tab, dark: opts.dark, settings: opts.settings });
  if (opts.route) await opts.route(p);
  await p.goto(BASE + '/index.html'); await p.waitForTimeout(opts.wait || 1800);
  return { b, p, errs };
};
