/* Playwright with today's Advent gift snoozed, so it never covers the screen a test is looking at. */
const pw = require('playwright');
const snooze = () => { const run = () => { try { const d = new Date(); localStorage.setItem('notesino_gift_snooze_v1', d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()); } catch (e) {} }; run(); document.addEventListener('DOMContentLoaded', run); };
const origLaunch = pw.chromium.launch.bind(pw.chromium);
const chromium = Object.create(pw.chromium);
chromium.launch = async function(o) {
  const b = await origLaunch(o);
  const nc = b.newContext.bind(b); b.newContext = async function(opts) { const c = await nc(opts); await c.addInitScript(snooze); return c; };
  const np = b.newPage.bind(b); b.newPage = async function(opts) { const c = await b.newContext(opts); return c.newPage(); };
  return b;
};
module.exports = Object.assign({}, pw, { chromium });
