import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampRuntime} from '../ra-04f/runtime.mjs';
import {createMemoryStorage,createMemoryLocks,requestFor,stored,SAVE_KEY} from '../ra-04f/helpers.mjs';
import {expedition,simulate,moveName} from './expedition.mjs';
import {actionSlice} from '../ra-05i/presenter.mjs';

async function setup(){
  const storage=createMemoryStorage();
  const r=createCampRuntime({storage,locks:createMemoryLocks(),arena:expedition,instanceId:'test',random:()=>0});
  await r.load();
  await r.depart(r.tokens());
  return {r,storage};
}
const ok=s=>{assert.equal(s.status,'ok',s.reason??s.status);return s};
const start=async(r,branch=0)=>ok(await r.startBattle({...r.tokens(),branch,focus:1}));
function batch(r,inputs){
  const cp=r.getState().save.run.checkpoint;
  return {...r.tokens(),seq:cp.seq,checkpointId:cp.id,inputs};
}
async function fight(r,play=true){
  let s=r.getState();
  let upheaval=false;
  for(let n=0;n<100&&s.mode==='resume';n++){
    let a=s.save.run.checkpoint.arena;
    const inputs=[];
    for(let i=0;i<30&&!a.outcome;i++){
      const b=a.enemies.find(b=>b.hp);
      if(moveName(b)==='Upheaval'&&b.telegraph)upheaval=true;
      const p=a.party.find(p=>p.id===a.playerId);
      const d=Math.hypot(b.x-p.x,b.y-p.y);
      const input=play?{attackHeld:d<54,moveX:(b.x-p.x)/d,moveY:(b.y-p.y)/d}:{};
      if(play&&b.telegraph&&b.ai==="telegraph"&&b.aiTicks<=18){
        const dx=b.x-150,dy=b.y-130;
        input.moveX=-dy/Math.max(1,Math.hypot(dx,dy));input.moveY=dx/Math.max(1,Math.hypot(dx,dy));
      }
      if(play&&b.id==="banyan-0"&&moveName(b)==="Upheaval"&&b.telegraph){input.attackHeld=false;input.guardPressed=b.aiTicks<24&&a.tick%2===0;}
      if(play&&b.id==="banyan-0"&&p.focus>=2&&d<=65&&b.invulnTicks<=1&&p.recoveryTicks<=1&&!p.guarding)input.skillPressed=true;
      inputs.push(input);
      a=simulate(a,input).state;
    }
    s=ok(await r.commitArena(batch(r,inputs)));
    assert.deepEqual(s.save.run.checkpoint.arena,a);
  }
  assert.equal(s.mode,'settle');
  return {s,upheaval};
}
test('real route through Banyan, durable result, exactly one receipt per battle',async()=>{
  const {r,storage}=await setup();
  let s;
  for(let step=0;step<5;step++){
    if(step%2){
      ok(await r.visitRouteStop({...r.tokens(),step,branch:step===1?1:0}));
      continue;
    }
    await start(r);
    const {s:done,upheaval}=await fight(r);
    if(step===4)assert.ok(upheaval);
    const cp=done.save.run.checkpoint;
    assert.equal(cp.result.outcome,'victory',step+' enemy '+cp.arena.enemies[0].hp);
    assert.deepEqual(done.save.wallet,{wood:3,seed:4,fibre:3,shell:0});
    await r.suspend();s=ok(await r.resume());
    assert.equal(s.mode,'settle');
    const req=requestFor(s.save);
    s=ok(await r.acknowledgeResult({...r.tokens(),...req}));
    assert.notEqual((await r.acknowledgeResult({...r.tokens(),...req})).status,'ok');
    assert.deepEqual(stored(storage),s.save);
    if(step<4)assert.equal(s.save.run.party[0].hp,cp.result.party[0].hp);
  }
  assert.equal(s.save.report.result,'Clear');
  assert.equal(s.save.report.steps,5);
  assert.equal(s.save.settlementReceipts.length,3);
  assert.equal(s.save.wins,1);
  for(const [key,n] of Object.entries(s.save.report.loot))assert.equal(s.save.wallet[key],{wood:3,seed:4,fibre:3,shell:0}[key]+n);
});
test('defeat reloads and settles once, no win',async()=>{
  const {r}=await setup();await start(r,1);
  const {s}=await fight(r,false);
  assert.equal(s.save.run.checkpoint.result.outcome,'defeat');
  await r.reload();
  const done=ok(await r.acknowledgeResult({...r.tokens(),...requestFor(s.save)}));
  assert.equal(done.save.report.result,'Defeat');
  assert.equal(done.save.wins,0);
  assert.equal(done.save.run,null);
});
test('stale and out-of-range batches cannot replace restored combat',async()=>{
  const {r,storage}=await setup();
  await start(r);
  const request=batch(r,[{attackHeld:true},{moveX:1}]);
  const saved=ok(await r.commitArena(request));
  assert.equal((await r.commitArena(request)).status,'stale');
  await r.suspend();
  const restored=ok(await r.resume());
  assert.deepEqual(restored.save,saved.save);
  assert.equal((await r.commitArena({...request,rev:restored.rev})).status,'stale');
  for(const inputs of [[],Array(31).fill({}),[{moveY:NaN}]]){
    assert.equal((await r.commitArena(batch(r,inputs))).status,'invalid');
  }
  assert.deepEqual(stored(storage),saved.save);
});
test('damaged encounter is blocked without writing',async()=>{
  const {r,storage}=await setup();
  const s=await start(r);
  s.save.run.checkpoint.arena.party[0].attack=999;
  const raw=JSON.stringify(s.save);
  storage.setItem(SAVE_KEY,raw);
  assert.equal((await r.reload()).mode,'blocked');
  assert.equal(storage.getItem(SAVE_KEY),raw);
});
test('isolated action storage leaves both earlier saves alone',()=>{
  const old='rootboundAfter.playtest.serapong.v1';
  const storage=createMemoryStorage({[SAVE_KEY]:'live',[old]:'previous'});
  const {backend}=actionSlice(storage,null);
  assert.equal(backend.getItem(old),null);
  backend.setItem(old,'action');
  assert.equal(storage.getItem(old),'previous');
  assert.equal(storage.getItem(SAVE_KEY),'live');
});

test('restoring a switched duo keeps tactics, HP and Focus on the correct resident',async()=>{
  const storage=createMemoryStorage();
  const r=createCampRuntime({storage,locks:createMemoryLocks(),arena:expedition,instanceId:'duo',random:()=>.9});
  await r.load();
  ok(await r.inviteResident({...r.tokens(),id:'kaya'}));
  ok(await r.depart(r.tokens()));
  await start(r);
  const first=ok(await r.commitArena(batch(r,[{switchToId:'kaya',setTactic:{id:'hero',preset:'support'}},{guardPressed:true}])));
  const restored=ok(await r.reload());
  assert.deepEqual(first.save,restored.save);
  const a=restored.save.run.checkpoint.arena;
  assert.equal(a.playerId,'kaya');
  assert.equal(a.partyAi.hero.preset,'support');
  assert.equal(a.party[1].focus,2);
  assert.equal(a.party[1].guarding,true);
  const {s}=await fight(r);
  const settled=ok(await r.acknowledgeResult({...r.tokens(),...requestFor(s.save)}));
  assert.equal(settled.save.run.arenaTactics.hero,'support');
  ok(await r.visitRouteStop({...r.tokens(),step:1,branch:1}));
  const next=await start(r,1);
  assert.equal(next.save.run.checkpoint.arena.partyAi.hero.preset,'support');
  let seen=false;
  for(let n=0;n<10;n++){
    const result=ok(await r.commitArena(batch(r,Array(15).fill({}))));
    if(result.save.run.checkpoint.arena.projectiles.length){
      seen=true;
      assert.deepEqual(ok(await r.reload()).save,result.save);
      break;
    }
  }
  assert.ok(seen);
});

test('a failed checkpoint does not advance the durable tick',async()=>{
  const {r,storage}=await setup();
  const before=await start(r);
  const request=batch(r,[{guardPressed:true}]);
  storage.failSet=Object.assign(new Error('quota'),{name:'QuotaExceededError'});
  assert.equal((await r.commitArena(request)).status,'paused');
  assert.deepEqual(stored(storage),before.save);
  storage.failSet=null;
  await r.retrySave(r.tokens());
  assert.equal(ok(await r.commitArena(request)).save.run.checkpoint.seq,1);
});
