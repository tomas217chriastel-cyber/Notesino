/* 2.0: when EduPage lists a menu as its own block ("Menu G" + its lines), a dish the rows already have is the
   same dish. It used to be added a second time, so the menu showed it twice. */
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url');
(async () => {
  const w = await import(pathToFileURL(path.resolve(__dirname, '../../edupage-relay/worker.js')).href);
  const soup = 'polievka : Hrachová so zeleninou 1,9', dish = 'Alkazarus šalát : čín. kapusta, paradajka, uhorka, šunka, vajíčko, syr, kukurica, tatárska omáčka 3,7,10';
  const letters = 'ABCDEFG'.split('');
  const day = { '2': {
    nazov: 'Obed', vydaj_od: '12:00', vydaj_do: '13:30', zmen_do: '2026-12-14 13:45',
    choosableMenus: Object.fromEntries(letters.map(l => [l, 1])),
    rows: [
      { nazov: soup, menusStr: letters.join(',') },
      { nazov: 'Bravčové stehno, zemiaky 1,7', menusStr: 'B' },
      { nazov: dish, menusStr: 'G' }
    ],
    blocks: [{ label: 'Menu B', text: soup + '\nBravčové stehno,  zemiaky 1,7' }, { label: 'Menu G', text: soup + '\n' + dish.replace(' : ', ': ') }]
  } };
  const out = w.lunchShape({ '2026-12-14': day }, '2026-12-14', 1);
  const meal = out[0].meals[0];
  const inMenu = l => meal.rows.filter(r => !r.ns.length || r.ns.indexOf(l) !== -1);
  const norm = s => s.toLowerCase().replace(/\s*:\s*/g, ': ').replace(/\s+/g, ' ');
  for (const l of ['B', 'G']) {
    const names = inMenu(l).map(r => norm(r.name)); assert.strictEqual(new Set(names).size, names.length, 'menu ' + l + ' lists a dish twice: ' + names.join(' | '));
  }
  assert.strictEqual(inMenu('G').filter(r => /alkazarus/i.test(r.name)).length, 1);
  assert.strictEqual(meal.rows.filter(r => /hrachová/i.test(r.name)).length, 1, 'the shared soup once');
  console.log('lunch_dedupe ok');
})().catch(e => { console.error(e); process.exit(1); });
