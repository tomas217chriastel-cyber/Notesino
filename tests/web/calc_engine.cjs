const assert=require('assert'),fs=require('fs');
global.window={};global.document={};global.localStorage={getItem(){return null},setItem(){}};
new Function('window','document','localStorage',fs.readFileSync(require('path').resolve(__dirname,'../../js/06-calculator.js'),'utf8'))(window,document,localStorage);
const C=window.NsCalc;
const ok=[
['1+2',3],['0.1+0.2',0.3],['0.3-0.1',0.2],['1.1*1.1',1.21],['2+3*4',14],['(2+3)*4',20],['10/4',2.5],['1/3*3',1],['2^10',1024],['2^-2',0.25],['-2^2',-4],['(-2)^2',4],['2^3^2',512],
['5!',120],['0!',1],['10!',3628800],['170!>0'.slice(0,-2)+'/169!',170],['3²',9],['2³',8],['√9',3],['√(16)+1',5],['√9+16',19],['sqrt(2)^2',2],['∛27',3],
['50%',0.5],['200+10%',220],['200-10%',180],['200*10%',20],['50%*200',100],['10%+5',5.1],['100+50%+50%',100*1.5*1.5],
['2π',2*Math.PI],['π',Math.PI],['e',Math.E],['2e',2*Math.E],['pi*2',2*Math.PI],['3(4+1)',15],['(1+1)(2+2)',8],['2(3)(4)',24],
['sin(30)',0.5],['cos(60)',0.5],['tan(45)',1],['sin(90)',1],['cos(90)',0],['sin(180)',0],['cos(180)',-1],['asin(1)',90],['acos(0)',90],['atan(1)',45],['sin 30',0.5],
['log(1000)',3],['log(1)',0],['ln(e)',1],['ln(1)',0],['exp(0)',1],['abs(-5)',5],['abs(-5)+1',6],
['1,5+1,5',3],['2×3',6],['8÷2',4],['5−2',3],['1e3',1000],['2E3+1',2001],['1.5e-3',0.0015],['0.5+0.25',0.75],['100-99.99',0.01],['3*0.1',0.3],['4.35*100',435],
['(1+2',3],['((2)+3',5],['-(3+4)',-7],['--3',3],['+5',5],['2*-3',-6],['6/-3',-2],['1/8',0.125],['7%',0.07],['12345678901',12345678901],['  1 + 1 ',2],
['2^0.5*2^0.5',2],['9^0.5',3],['10^3',1000],['1000000*1000000',1e12]
];
let n=0;for(const[e,v]of ok){const r=C.evaluate(e);assert(Math.abs(r-v)<=1e-9*Math.max(1,Math.abs(v)),`${e} = ${r}, wanted ${v}`);n++}
const rad=(e)=>C.evaluate(e,{angle:'rad'});
assert(Math.abs(rad('sin(π/2)')-1)<1e-11);assert(rad('cos(π)')===-1);assert(Math.abs(rad('tan(π/4)')-1)<1e-11);assert(Math.abs(rad('asin(1)')-Math.PI/2)<1e-11);assert(rad('sin(π)')===0);n+=5;
const bad={'1/0':'div0','0/0':'div0','5/(3-3)':'div0','0^-1':'div0','√-1':'domain','ln(0)':'domain','log(-5)':'domain','(-1)!':'domain','2.5!':'domain','171!':'overflow','tan(90)':'domain','asin(2)':'domain','10^400':'overflow','2++':'syntax','*3':'syntax','3*':'syntax','()':'syntax','2)':'syntax','abc':'syntax','1.2.3':'syntax','':'empty','(-8)^0.5':'domain'};
for(const[e,c]of Object.entries(bad)){let got=null;try{C.evaluate(e)}catch(x){got=x.code}assert.strictEqual(got,c,`${e} -> ${got}, wanted ${c}`);n++}
// format
const F=C.format;assert.strictEqual(F(0.3),'0.3');assert.strictEqual(F(1/3),'0.333333333333');assert.strictEqual(F(2/3,{comma:true}),'0,666666666667');assert.strictEqual(F(1e20),'1e20');assert.strictEqual(F(1.5e-9),'1.5e-9');assert.strictEqual(F(-12.5),'-12.5');assert.strictEqual(F(120),'120');assert.strictEqual(F(1234567890123),'1234567890123');n+=8;
// evil input never runs code
for(const e of ['alert(1)','constructor','process.exit()','1;2','__proto__','`x`','a=1']){let t=false;try{C.evaluate(e)}catch(x){t=x instanceof C.CalcError}assert(t,e);n++}
console.log('engine ok',n,'checks');
