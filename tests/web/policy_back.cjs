/* 2.0: the privacy policy opens inside the app with a back arrow to the sheet it came from,
   and privacy.html opened on its own has a "Back to Orbit" link. */
const assert = require('assert'); const { open } = require('../lib/common.cjs');
const BASE = process.env.BASE || 'http://localhost:8793';
(async () => {
  for (const phone of [true, false]) {
    const { b, p, errs } = await open({ phone, tab: 'today', lang: 'sk' });
    await p.evaluate(() => window.NotesinoConsent.ask());
    await p.waitForTimeout(400);
    assert(await p.evaluate(() => document.getElementById('consentSheet').classList.contains('open')), 'consent open');
    await p.check('#consentTerms'); await p.uncheck('#consentSync');
    assert(await p.isEnabled('#consentGo'), 'the terms tick alone enables Continue');
    await p.click('#consentSheet a[data-policy]'); await p.waitForTimeout(900);
    assert(await p.evaluate(() => document.getElementById('policySheet').classList.contains('open')), 'policy sheet opens in the app');
    assert.strictEqual(p.url().endsWith('/index.html'), true, 'stays in the app');
    const fr = p.frame({ url: /privacy\.html/ }); assert(fr, 'policy frame loaded');
    await fr.waitForSelector('#sk:not([hidden])'); assert(await fr.evaluate(() => getComputedStyle(document.getElementById('backBar')).display === 'none'), 'no page back bar inside the app');
    const back = p.locator('#policySheet .sheet-back'); assert(await back.isVisible(), 'back arrow visible');
    await back.click(); await p.waitForTimeout(400);
    assert(await p.evaluate(() => document.getElementById('consentSheet').classList.contains('open') && !document.getElementById('policySheet').classList.contains('open')), 'back returns to consent');
    assert(await p.isChecked('#consentTerms') && !(await p.isChecked('#consentSync')) && await p.isEnabled('#consentGo'), 'consent answers kept');
    assert(!errs.length, errs.join('\n'));
    await b.close();
  }
  /* the page on its own */
  const { chromium } = require('../lib/pw.cjs'); const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 800 } });
  await p.goto(BASE + '/index.html?x=1', { waitUntil: 'domcontentloaded' }); await p.goto(BASE + '/privacy.html?lang=sk');
  assert.strictEqual((await p.textContent('#backT')).trim(), 'Späť do Orbitu');
  const box = await p.locator('#backLink').boundingBox(); assert(box.height >= 44, 'back is a 44px target');
  await p.evaluate(() => scrollTo(0, 2000)); const top = (await p.locator('#backBar').boundingBox()).y; assert(top <= 1, 'back bar stays on top while scrolling');
  await p.click('#backLink'); await p.waitForURL(u => !/privacy/.test(String(u))); 
  await b.close(); console.log('policy_back ok');
})().catch(e => { console.error(e); process.exit(1); });
