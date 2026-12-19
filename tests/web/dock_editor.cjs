const assert=require('assert');const {open}=require('../lib/common.cjs');
const ids=['week','hero','test','lunch','next','timeleft','homework','reminders','note','grades','messages','counter','clock'];
(async()=>{
 for(const [phone,lang] of [[true,'sk'],[false,'en'],[true,'en']]){
  const {b,p,errs}=await open({phone,tab:'today',lang,settings:{dash:{items:ids.slice(0,6).map(t=>({id:t,t,size:'s'}))}}});
  await p.evaluate(()=>window.NotesinoDash.open());await p.waitForTimeout(800);
  const names=async()=>p.$$eval('#apBody .dk-add',e=>e.filter(x=>!x.hidden).map(x=>x.dataset.name.split(' ').pop()+'|'+x.dataset.cat));
  const all=await names();assert.strictEqual(all.length,16,'all 16 element types listed (2.0 adds the calculator widget)');
  const chip=async c=>p.click('#apBody .dk-chips [data-cat="'+c+'"]');
  await chip('school');let n=await names();assert.strictEqual(n.length,6);assert(n.every(x=>x.endsWith('|school')),n.join());
  await chip('tools');n=await names();assert.strictEqual(n.length,4);
  await chip('today');n=await names();assert.strictEqual(n.length,6);
  await chip('all');
  await p.fill('#apBody .dk-search','calc');n=await names();assert.strictEqual(n.length,2,'search finds the calculator and its shortcut: '+n);
  await p.fill('#apBody .dk-search','zzzz');assert.strictEqual((await names()).length,0);assert(await p.isVisible('#apBody .ui-empty'),'nothing found shown');
  await p.fill('#apBody .dk-search','');
  // looks: dropdowns
  const sels=await p.$$('#apBody .dk-sel select');assert.strictEqual(sels.length,3);
  await sels[0].selectOption('bold');
  assert.strictEqual(await p.getAttribute('#apBody .dk-grid','data-dstyle'),'bold','dock previews the style');
  assert.strictEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('notesino_settings_v1')).dash.style),'bold','saved');
  await (await p.$$('#apBody .dk-sel select'))[2].selectOption('compact');
  assert.strictEqual(await p.getAttribute('#apBody .dk-grid','data-ddens'),'compact');
  // selecting a tile shows its bar; names are never cut off; chips are 44px
  await p.click('#apBody .dk-tile:nth-child(2)');await p.waitForTimeout(200);assert(await p.isVisible('#apBody .dk-bar'));
  const m=await p.evaluate(()=>({cut:[...document.querySelectorAll('#apBody .dk-tile small')].filter(s=>s.scrollWidth>s.clientWidth+1||s.scrollHeight>s.clientHeight+1).map(s=>s.textContent),small:[...document.querySelectorAll('#apBody .dk-chip,#apBody .dk-sel select,#apBody .dk-search')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<43.5).map(e=>e.className),over:document.documentElement.scrollWidth>innerWidth}));
  assert(!m.cut.length&&!m.small.length&&!m.over,JSON.stringify(m));
  // add the calculator from the list
  await p.fill('#apBody .dk-search','calc');await p.click('#apBody .dk-add:not([hidden])');await p.waitForTimeout(300);
  assert(await p.evaluate(()=>JSON.parse(localStorage.getItem('notesino_settings_v1')).dash.items.some(i=>i.t==='counter')),'calculator added');
  assert.strictEqual(await p.inputValue('#apBody .dk-search'),'','');
  assert(!errs.length,errs.join(';'));await b.close();
 }
 console.log('dock flow passed');
})().catch(e=>{console.error(e.message);process.exit(1)});
