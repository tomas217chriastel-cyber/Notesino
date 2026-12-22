/* 2.1: Appearance > Today screen: your own tiles (note, countdown, calculator); saved built-in tiles are kept untouched. */
const assert=require('assert');const {open}=require('../lib/common.cjs');
(async()=>{
 for(const [phone,lang] of [[true,'sk'],[false,'en']]){
  const {b,p,errs}=await open({phone,tab:'today',lang,settings:{dash:{items:['week','lunch','memo','countdown'].map(t=>({id:t,t,size:'s',cfg:t==='memo'?{text:'abc'}:undefined}))}}});
  const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('notesino_settings_v1')).dash.items.map(i=>i.t).join());
  assert.strictEqual(await p.textContent('.ty-own .td-memo-ed'),'abc','an old quick note still shows on Today');
  await p.evaluate(()=>window.NotesinoDash.open());await p.waitForTimeout(800);
  assert.strictEqual(await p.$$eval('#apBody .dk-tile',e=>e.length),2,'only own tiles listed');
  assert.strictEqual(await p.$$eval('#apBody .dk-add',e=>e.length),4);
  await p.click('#apBody .dk-tile:nth-child(2)');await p.waitForTimeout(200);assert(await p.isVisible('#apBody .dk-bar'));
  await p.click('#apBody .dk-act:nth-child(1)');await p.waitForTimeout(300);assert.strictEqual(await saved(),'week,lunch,countdown,memo','moved earlier');
  const m=await p.evaluate(()=>({cut:[...document.querySelectorAll('#apBody .dk-tile small')].filter(s=>s.scrollWidth>s.clientWidth+1).map(s=>s.textContent),over:document.documentElement.scrollWidth>innerWidth}));
  assert(!m.cut.length&&!m.over,JSON.stringify(m));
  await p.click('#apBody .dk-add[data-t="calc"]');await p.waitForTimeout(300);assert.strictEqual(await saved(),'week,lunch,countdown,memo,calc');
  p.on('dialog',d=>d.accept());await p.click('#apBody .dz-reset');await p.waitForTimeout(300);assert.strictEqual(await saved(),'week,lunch','built-in tiles left as saved');
  assert(!errs.length,errs.join(';'));await b.close();
 }
 console.log('dock flow passed');
})().catch(e=>{console.error(e.message);process.exit(1)});
