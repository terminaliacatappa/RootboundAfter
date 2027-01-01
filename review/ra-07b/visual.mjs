// Deterministic screenshot baselines for RA-07B key scenes.
// Playwright itself stays in /tmp. Run from the repo root:
//   node review/ra-07b/visual.mjs
//   node review/ra-07b/visual.mjs --update
import {createRequire} from 'node:module';
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const require=createRequire('/tmp/pw-ra07b/package.json');
const {chromium}=require('playwright');
const root=dirname(fileURLToPath(import.meta.url));
const baselineDir=join(root,'baselines');
const update=process.argv.includes('--update');
const viewports=[[375,667],[390,844],[430,932]];
const scenes=[
 {name:'spawn',x:650,y:2000},
 {name:'van',x:620,y:1900},
 {name:'lookout',x:664,y:320}
];

async function pixelDelta(page,a,b){
 if(a.equals(b))return 0;
 return page.evaluate(async ([left,right])=>{
  async function load(b64){
   const img=new Image();
   img.src='data:image/png;base64,'+b64;
   await img.decode();
   const c=document.createElement('canvas');
   c.width=img.width;c.height=img.height;
   const g=c.getContext('2d');
   g.drawImage(img,0,0);
   return g.getImageData(0,0,c.width,c.height);
  }
  const A=await load(left),B=await load(right);
  if(A.width!==B.width||A.height!==B.height)return 1;
  let diff=0;
  for(let i=0;i<A.data.length;i+=4){
   if(A.data[i]!==B.data[i]||A.data[i+1]!==B.data[i+1]||A.data[i+2]!==B.data[i+2])diff++;
  }
  return diff/(A.width*A.height);
 },[a.toString('base64'),b.toString('base64')]);
}

mkdirSync(baselineDir,{recursive:true});
const browser=await chromium.launch({headless:true});
let failed=0,checked=0;
for(const [w,h] of viewports){
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
 await page.goto('http://127.0.0.1:8000/review/ra-07b/?debug=1&freeze=1',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.__ra07b?.state&&document.getElementById('hint').textContent.includes('Drag'),{timeout:25000});
 await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
 for(const scene of scenes){
  await page.evaluate(([x,y])=>{
   const s=window.__ra07b.state;
   const p=s.party.find(a=>a.id===s.playerId);
   p.x=x;p.y=y;
   const kaya=s.party.find(a=>a.id!==s.playerId);
   if(kaya){kaya.x=x-16;kaya.y=y+12}
  },[scene.x,scene.y]);
  await page.waitForTimeout(220);
  const shot=await page.screenshot({type:'png'});
  const file=join(baselineDir,`${scene.name}-${w}x${h}.png`);
  checked++;
  if(update||!existsSync(file)){
   writeFileSync(file,shot);
   console.log('wrote',file);
   continue;
  }
  const base=readFileSync(file);
  const delta=await pixelDelta(page,base,shot);
  if(delta>0.012){
   failed++;
   const diff=join('/tmp',`ra07b-diff-${scene.name}-${w}x${h}.png`);
   writeFileSync(diff,shot);
   console.log('DIFF',scene.name,`${w}x${h}`,'delta',delta.toFixed(4),'saved',diff);
  }else console.log('OK',scene.name,`${w}x${h}`,'delta',delta.toFixed(4));
 }
 await page.close();
}
await browser.close();
console.log(`${checked-failed}/${checked} visual checks matched`);
if(failed)process.exit(1);
