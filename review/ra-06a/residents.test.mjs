import test from 'node:test';
import assert from 'node:assert/strict';
import {createResidents,residentsAtHome} from './residents.mjs';
import {createPartySnapshot,GUESTS} from '../ra-04e/camp.mjs';

const units=createPartySnapshot({party:Object.keys(GUESTS),units:{}});
const kaya=units.find(u=>u.id==='kaya');
const move=(x,y,u,v)=>({x:x+u,y:y+v});
const far={x:80,y:300};
function pass(sim,seconds,now=0){
  for(let i=0;i<seconds*30;i++)sim.step(1/30,far,now+1000*i/30);
}
test('only recruited residents at home appear, including the returning party',()=>{
  assert.deepEqual(residentsAtHome([],null),[]);
  const sim=createResidents(move);
  const run={party:[{id:'kaya',hp:0},{id:'hero'}]};
  assert.equal(sim.sync([kaya,{id:'hero'}],run).length,0);
  assert.equal(sim.sync([kaya],null)[0].unit.id,'kaya');
});
test('each resident walks and rests independently without changing camp data',()=>{
  const original=structuredClone(units);
  const sim=createResidents(move);
  const list=sim.sync(units);
  const modes=list.map(()=>new Set());
  for(let i=0;i<3600;i++){
    sim.step(1/30,far,i*1000/30);
    list.forEach((a,j)=>{
      modes[j].add(a.mode);
      assert.ok(a.x>=110&&a.x<380&&a.y>=225&&a.y<415);
    });
  }
  for(const set of modes)for(const m of ['walk','idle','rest'])assert.ok(set.has(m),m);
  assert.deepEqual(units,original);
});
test('reopening ledger retains position and picks up appearance changes',()=>{
  const sim=createResidents(move);
  const [a]=sim.sync([kaya]);
  pass(sim,4);
  const xy=[a.x,a.y];
  const [b]=sim.sync([{...kaya,cosmetic:{kind:'scarf'}}]);
  assert.deepEqual([b.x,b.y],xy);
  assert.equal(b.unit.cosmetic.kind,'scarf');
});
test('nearby resident greets once until Freddie leaves',()=>{
  const sim=createResidents(move);
  const [a]=sim.sync([kaya]);
  const near={x:a.x+28,y:a.y};
  sim.step(.04,near,0);
  assert.ok(a.greet>0);
  for(let i=0;i<34;i++)sim.step(.04,near,0);
  assert.equal(a.greet,0);
  sim.step(.04,far,0);
  sim.step(.04,near,0);
  assert.ok(a.greet>0);
});
test('gathering follows committed times and does not collect or reset a job',()=>{
  const sim=createResidents(move);
  const work=units.slice(0,3).map((unit,i)=>({...unit,job:Object.freeze({resource:['wood','seed','fibre'][i],ends:60000})}));
  const actors=sim.sync(work);
  pass(sim,14);
  for(const a of actors)assert.equal(a.mode,'work');
  assert.equal(new Set(actors.map(a=>a.tx)).size,3);
  sim.step(.04,far,60000);
  for(const a of actors){
    assert.equal(a.mode,'ready');
    assert.equal(a.unit.job.ends,60000);
  }
  for(const a of sim.sync(units.slice(0,3)))assert.equal(a.mode,'idle');
});
