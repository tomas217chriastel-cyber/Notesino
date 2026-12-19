/* 2.0: the menu someone ordered on EduPage is read from evidencia.obj, whatever status letter the school uses;
   only a sign-off record means signed off. */
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url');
(async () => {
  const w = await import(pathToFileURL(path.resolve(__dirname, '../../edupage-relay/worker.js')).href);
  const day = (ev, menus) => ({ '2': { isCooking: true, nazov: 'Obed', vydaj_od: '12:00', vydaj_do: '13:30', zmen_do: '2026-12-14 08:00', choosableMenus: menus || { A: 1, B: 1, C: 1 },
    rows: [{ nazov: 'polievka : Hrachová', menusStr: 'A,B,C' }, { nazov: 'Rizoto', menusStr: 'A' }, { nazov: 'Rezeň', menusStr: 'B' }, { nazov: 'Šalát', menusStr: 'C' }], evidencia: ev } });
  const meal = (ev, menus) => w.lunchShape({ '2026-12-14': day(ev, menus) }, '2026-12-14', 1)[0].meals[0];
  const cases = [
    [{ stav: 'A', obj: 'B' }, null, 'B', false],
    [{ stav: 'V', obj: 'C' }, null, 'C', false],
    [{ stav: 'P', obj: 'A' }, null, 'A', false],
    [{ stav: 'V', obj: '2' }, { 1: 1, 2: 1, 3: 1 }, 'B', false],
    [{ stav: 'V', obj: '1' }, { 0: 1, 1: 1, 2: 1 }, 'B', false],
    [{ stav: 'V' }, null, 'A', false],
    [{ stav: 'X' }, null, null, true],
    [{ stav: 'AX' }, null, null, true],
    [{ stav: 'V', obj: 'AX' }, null, null, true],
    [null, null, null, false]
  ];
  for (const [ev, menus, want, off] of cases) {
    const m = meal(ev, menus);
    assert.strictEqual(m.ordered, want, JSON.stringify(ev) + ' → ordered ' + m.ordered);
    assert.strictEqual(m.off, off, JSON.stringify(ev) + ' → off ' + m.off);
  }
  assert.strictEqual(meal({ stav: 'A', obj: 'B' }).st, 'A', 'raw status passed on for Sync details');
  console.log('lunch_status ok');
})().catch(e => { console.error(e); process.exit(1); });
