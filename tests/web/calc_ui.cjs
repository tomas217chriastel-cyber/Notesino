const assert=require('assert');const {open}=require('../lib/common.cjs');
const items=[{id:'counter',t:'counter',size:'s'},{id:'clock',t:'clock',size:'s'}];
const click=(p,txt)=>p.evaluate(t=>{const b=[...document.querySelectorAll('#calcWin .calc-k,#calcWin .calc-m')].find(x=>x.textContent.trim()===t);if(!b)throw new Error('no key '+t);b.click()},txt);
const type=async(p,s)=>{for(const ch of s)await p.keyboard.press(ch)};
const disp=p=>p.evaluate(()=>({e:document.querySelector('#calcWin .calc-expr').textContent,r:document.querySelector('#calcWin .calc-res').textContent}));
(async()=>{
 for(const phone of [true,false]){
  const {b,p,errs}=await open({phone,tab:'today',lang:'en',settings:{dash:{items}}});
  const tile=p.locator('.td-calc'); assert.strictEqual(await tile.count(),1,'calculator tile on the dashboard');
  assert(/Calculator/.test(await tile.textContent()));
  await tile.click(); await p.waitForTimeout(500);
  assert(await p.evaluate(()=>document.getElementById('calcWin').classList.contains('open')),'window opens');
  assert(await p.evaluate(()=>getComputedStyle(document.getElementById('calcWin')).backdropFilter.includes('blur')),'blurred backdrop');
  // keys
  await click(p,'7');await click(p,'×');await click(p,'6');assert.strictEqual((await disp(p)).r,'= 42');
  await click(p,'=');assert.strictEqual((await disp(p)).e,'42');
  // keyboard
  await click(p,'AC');await type(p,'0.1+0.2');assert.strictEqual((await disp(p)).r,'= 0.3','exact decimals');
  await p.keyboard.press('Enter');assert.strictEqual((await disp(p)).e,'0.3');
  await p.keyboard.press('Delete');await type(p,'1/0');await p.keyboard.press('Enter');assert(/divide by zero/i.test((await disp(p)).r),'error text');
  await p.keyboard.press('Delete');await type(p,'200+10%');assert.strictEqual((await disp(p)).r,'= 220');await p.keyboard.press('Enter');
  // brackets + sci
  await p.keyboard.press('Delete');await type(p,'2(3+4');assert.strictEqual((await disp(p)).r,'= 14','auto-closes brackets');
  await p.keyboard.press('Delete');
  if(!await p.evaluate(()=>!document.querySelector('#calcWin .calc-sci').hidden)) await p.click('.calc-fx');
  await click(p,'sin');await type(p,'30');assert.strictEqual((await disp(p)).r,'= 0.5','sin 30 in degrees');
  await p.click('.calc-chip');assert.strictEqual(await p.textContent('.calc-chip'),'RAD');await p.click('.calc-chip');
  await p.keyboard.press('Delete');await click(p,'π');await click(p,'x²');
  assert(Math.abs(parseFloat((await disp(p)).r.replace('= ',''))-Math.PI**2)<1e-9);
  await p.keyboard.press('Delete');await type(p,'5');await click(p,'n!');assert.strictEqual((await disp(p)).r,'= 120');
  await p.keyboard.press('Delete');await type(p,'4');await click(p,'1/x');assert.strictEqual((await disp(p)).r,'= 0.25');
  await p.keyboard.press('Delete');await type(p,'9');await click(p,'±');assert.strictEqual((await disp(p)).e,'(−9)');
  // memory
  await p.keyboard.press('Delete');await type(p,'12');await click(p,'M+');assert(await p.evaluate(()=>!document.querySelector('.calc-mem').hidden),'memory badge');
  await p.keyboard.press('Delete');await click(p,'MR');assert.strictEqual((await disp(p)).e,'12');await click(p,'MC');assert(await p.evaluate(()=>document.querySelector('.calc-mem').hidden));
  // history
  await p.keyboard.press('Delete');await type(p,'8*8');await p.keyboard.press('Enter');
  await p.click('.calc-ib:first-child');await p.waitForTimeout(400);
  const rows=await p.$$eval('.calc-hist-row',r=>r.map(x=>x.textContent));assert(rows.length>=3&&/64/.test(rows[0]),'history lists newest first: '+rows[0]);
  await p.click('.calc-hist-row');await p.waitForTimeout(300);assert.strictEqual((await disp(p)).e,'64');
  // sizes: every key >=44px high and inside the viewport, no horizontal overflow
  const geo=await p.evaluate(()=>{const v=innerWidth,h=innerHeight;const bad=[];document.querySelectorAll('#calcWin button').forEach(b=>{if(!b.offsetParent)return;const r=b.getBoundingClientRect();if(r.height<43.5||r.width<43.5)bad.push(b.textContent+' '+Math.round(r.width)+'x'+Math.round(r.height));if(r.left<0||r.right>v+0.5)bad.push('out '+b.textContent)});return{bad,over:document.documentElement.scrollWidth>innerWidth}});
  assert(!geo.bad.length&&!geo.over,JSON.stringify(geo));
  await p.screenshot({path:require('os').tmpdir()+'/calc_'+(phone?'phone':'desk')+'.png'});
  // escape closes, focus returns to the tile
  await p.keyboard.press('Escape');await p.waitForTimeout(400);assert(!(await p.evaluate(()=>document.getElementById('calcWin').classList.contains('open'))));
  assert(await p.evaluate(()=>document.activeElement.classList.contains('td-calc')),'focus returns');
  assert(!errs.length,errs.join(';'));await b.close();
 }
 // small phone + slovak comma
 const {b,p,errs}=await open({phone:true,tab:'today',lang:'sk',settings:{dash:{items}}});
 await p.setViewportSize({width:320,height:568});await p.waitForTimeout(300);
 await p.click('.td-calc');await p.waitForTimeout(500);
 await type(p,'1,5*2');assert.strictEqual((await disp(p)).r,'= 3');await type(p,'/4');assert.strictEqual((await disp(p)).r,'= 0,75','Slovak decimal comma');
 const g=await p.evaluate(()=>{const c=document.querySelector('.calc-card').getBoundingClientRect();const bad=[];document.querySelectorAll('#calcWin button').forEach(b=>{if(!b.offsetParent)return;const r=b.getBoundingClientRect();if(r.height<43.5||r.width<43.5)bad.push(b.textContent+' '+Math.round(r.width)+'x'+Math.round(r.height))});return{bad,card:[c.left,c.right,c.top,c.bottom,innerWidth,innerHeight],lbl:document.querySelector('.calc-ib').getAttribute('aria-label')}});
 assert(!g.bad.length&&g.card[0]>=0&&g.card[1]<=320,JSON.stringify(g));assert.strictEqual(g.lbl,'História');
 await p.screenshot({path:require('os').tmpdir()+'/calc_320.png'});
 assert(!errs.length,errs.join(';'));await b.close();console.log('calc ui passed');
})().catch(e=>{console.error(e.message);process.exit(1)});
