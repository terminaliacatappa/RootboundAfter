import {startRun,departure,tickRun,blocksOf,chooseRunInstinct} from './run.mjs';
import {encodeRun,decodeRun} from './session.mjs';
import {claimCache} from './basin.mjs';
import assert from 'node:assert/strict';
for(const seed of ['ra-08','water','pier','a','c','f']){
 const r=startRun(departure('t',seed)), l=r.field.layout;
 const grid=new Uint8Array(132*308);
 for(const [x,y,w,h] of blocksOf(r)){
  for(let j=Math.max(0,Math.ceil((y-h-6)/10));j<=(y+h+6)/10;j++)
    grid.fill(1,j*132+Math.max(0,Math.ceil((x-w-8)/10)),j*132+Math.min(132,1+Math.floor((x+w+8)/10)));
 }
 const cell=p=>Math.round(p.y/10)*132+Math.round(p.x/10);
 const queue=[cell(l.spawn)];grid[queue[0]]=2;
 for(const k of queue)for(const i of [k-1,k+1,k-132,k+132]){
  if(grid[i]===0 && i%132>=4 && i%132<129 && i>=26*132 && i<304*132){grid[i]=2;queue.push(i)}
 }
 for(const p of [...l.rooms,...l.exits,l.rescue,l.cache,...l.nodes])assert(queue.some(i=>Math.hypot(i%132*10-p.x,Math.floor(i/132)*10-p.y)<20),seed+' '+p.id);
}
const config=departure('t','ra-08');
let r=startRun(config),f=r.field,prop=f.breakables.find(b=>b.id==='crate-yard-bunker');
Object.assign(f.party[0],{x:prop.x-31,y:prop.y,facingX:1,facingY:0});
for(let i=0;i<24;i++)r=tickRun(r,{attackPressed:i===0,moveX:i>10?1:0}).state;
assert(r.field.breakables.find(b=>b.id===prop.id).collected);
const c=r.field.layout.cache;
r.field.party.forEach((a,i)=>Object.assign(a,{x:c.x+30*i,y:c.y+12}));
for(let i=0;i<850&&!r.result&&!r.field.choice;i++){
 let p=r.field.party.find(a=>a.id===r.field.playerId), foes=(r.field.arena?.enemies||r.field.groups.at(-1).enemies).filter(e=>e.hp>0);
 let d=e=>Math.hypot(e.x-p.x,e.y-p.y),e=foes.sort((a,b)=>d(a)-d(b))[0];
 let a=Math.atan2(e.y-p.y,e.x-p.x);
 r=tickRun(r,{moveX:Math.cos(a),moveY:Math.sin(a),attackHeld:true,skillPressed:i%30===0}).state;
}
console.log(r.field.mode,r.field.groups.at(-1).cleared,r.field.party.map(a=>a.hp));
while(r.field.choice)r=chooseRunInstinct(r,r.field.choice.options[0]).state;
assert(r.field.groups.at(-1).cleared);
Object.assign(r.field.party[0],c);
let out=claimCache(r,'hero');assert(!out.reason);assert.equal(out.state.field.packs[0].load,3);
const back=decodeRun(encodeRun(out.state),config);
assert(back.field.breakables.find(b=>b.id===prop.id).collected);
assert(back.field.groups.at(-1).cleared);
assert(claimCache(back,'focus').reason);
console.log('6 seeds reachable; route, cargo and cache persisted',encodeRun(back).length);
