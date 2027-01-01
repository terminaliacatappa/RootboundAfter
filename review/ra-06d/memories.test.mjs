import test from 'node:test';
import assert from 'node:assert/strict';
import {remember,recollections,personality} from './memories.mjs';
import {conversation} from '../ra-06c/dialogue.mjs';
import {createCampRuntime} from '../ra-04f/runtime.mjs';
import {createMemoryStorage,createMemoryLocks,fundedCamp,requestFor,stored,SAVE_KEY,namedError} from '../ra-04f/helpers.mjs';
import {expedition,simulate} from '../ra-05h/expedition.mjs';

const ok=r=>{assert.equal(r.status,'ok',r.reason??r.status);return r.save};
async function setup(save=fundedCamp()){
  const storage=createMemoryStorage({[SAVE_KEY]:JSON.stringify(save)});
  const runtime=createCampRuntime({recordResidentEvents:remember,arena:expedition,storage,
    locks:createMemoryLocks(),instanceId:'memories',random:()=>0});
  ok(await runtime.load());
  return {r:runtime,storage};
}
test('recruitment, neighbours and housing are recorded in the same save',async()=>{
  const {r,storage}=await setup();
  const invite=id=>r.inviteResident({...r.tokens(),id});
  const first=ok(await invite('kaya'));
  assert.equal(first.rev,2);
  assert.equal(first.residentMemories.kaya.joinedAfter,0);
  const next=ok(await invite('pip'));
  assert.match(recollections(next,'kaya').speech[0],/Pip/);
  assert.equal(next.residentMemories.pip.neighbour,undefined);
  const built=ok(await r.buildHousing({...r.tokens(),key:'cat'}));
  assert.equal(built.rev,4);
  assert.equal(built.homes.cat,2);
  assert.match(recollections(built,'pip').speech[0],/climbing/);
  assert.deepEqual(stored(storage),built);
  assert.deepEqual(ok(await r.reload()),built);
});
test('old saves keep unknown history and never infer who cleared a trail',async()=>{
  const old=fundedCamp({count:8,wins:7});
  old.units.kaya=structuredClone(old.units.hero);
  const {r,storage}=await setup(old);
  assert.deepEqual(stored(storage),old);
  assert.deepEqual(recollections(old,'kaya').rows,[]);
  const next=ok(await r.inviteResident({...r.tokens(),id:'pip'}));
  assert.equal(next.residentMemories.pip.joinedAfter,8);
  assert.deepEqual(next.residentMemories.kaya,{latest:'neighbour',neighbour:'pip'});
});
test('confirmed failure cannot create a phantom recruitment',async()=>{
  const {r,storage}=await setup();
  storage.failSet=namedError('QuotaExceededError');
  assert.equal((await r.inviteResident({...r.tokens(),id:'kaya'})).status,'paused');
  assert.equal(stored(storage).residentMemories,undefined);
  assert.equal(r.getCommittedSnapshot().save.units.kaya,undefined);
});
test('winning a battle and retreating credits only participating residents, once',async()=>{
  const {r,storage}=await setup();
  for(const id of ['kaya','pip'])ok(await r.inviteResident({...r.tokens(),id}));
  ok(await r.togglePartyMember({...r.tokens(),id:'pip'}));
  ok(await r.depart(r.tokens()));
  let save=ok(await r.startBattle({...r.tokens(),branch:0,focus:1}));
  for(let i=0;i<60&&!save.run.checkpoint.result;i++){
    const cp=save.run.checkpoint,inputs=[];
    let arena=cp.arena;
    for(let j=0;j<30&&!arena.outcome;j++){
      const p=arena.party.find(a=>a.id===arena.playerId);
      const b=arena.enemies.find(e=>e.hp);
      const input={moveX:b.x-p.x,moveY:b.y-p.y,attackHeld:true};
      inputs.push(input);
      arena=simulate(arena,input).state;
    }
    save=ok(await r.commitArena({...r.tokens(),checkpointId:cp.id,seq:cp.seq,inputs}));
  }
  assert.equal(save.run.checkpoint.result.outcome,'victory');
  assert.equal(save.residentMemories.kaya.firstBattle,undefined);
  const req=requestFor(save);
  const won=ok(await r.acknowledgeResult({...r.tokens(),...req}));
  assert.equal(won.residentMemories.kaya.firstBattle.stop,'Old footpath');
  assert.equal(won.residentMemories.pip.firstBattle,undefined);
  assert.notEqual((await r.acknowledgeResult({...r.tokens(),...req})).status,'ok');
  const returned=ok(await r.retreat(r.tokens()));
  assert.equal(returned.residentMemories.kaya.trips,1);
  assert.equal(returned.residentMemories.pip.trips,undefined);
  assert.match(recollections(returned,'kaya').speech[0],/Turning back/);
  assert.match(recollections(returned,'pip').speech[0],/back early/);
  ok(await r.dismissReport(r.tokens()));
  const restored=ok(await r.reload());
  assert.deepEqual(restored.residentMemories,returned.residentMemories);
  assert.deepEqual(stored(storage),restored);
});
test('milestones use the expedition snapshot and survive later trips',()=>{
  let save=fundedCamp();
  save.units.kaya={};save.units.pip={};
  save.party=['hero','pip'];
  for(const [index,result] of ['Defeat','Clear','Defeat','Clear','Clear'].entries()){
    const before={...save,count:index+1,run:{party:[{id:'hero'},{id:'kaya',hp:0}]}};
    const next={...before,run:null,report:{result,steps:result==='Clear'?5:2}};
    save=remember(before,next);
    assert.deepEqual(remember(save,save),save);
    if(!index)assert.match(recollections(save,'kaya').speech[0],/looking back/);
  }
  const m=save.residentMemories.kaya;
  assert.equal(m.firstDefeat,1);assert.equal(m.firstClear,2);
  assert.equal(m.trips,5);assert.equal(m.clears,3);assert.equal(m.defeats,2);
  assert.equal(save.residentMemories.pip.firstClear,undefined);
  const line=conversation({unit:{id:'kaya'}},save,0).speech[0];
  assert.match(line,/take the lead/);
  assert.match(recollections(save,'pip').speech[0],/heard you cheering/);
  assert.equal(personality('kaya').trait,personality('kaya',m).trait);
  assert.ok(personality('kaya',m).speed>personality('kaya').speed);
});
test('settlement records the outcome once even across quota failure and reload',async()=>{
  const {r,storage}=await setup();
  ok(await r.inviteResident({...r.tokens(),id:'kaya'}));
  ok(await r.depart(r.tokens()));
  const request=r.tokens();
  storage.failSet=namedError('QuotaExceededError');
  assert.equal((await r.retreat(request)).status,'paused');
  assert.equal(stored(storage).residentMemories.kaya.trips,undefined);
  storage.failSet=null;
  await r.retrySave(r.tokens());
  const done=ok(await r.retreat(request));
  assert.equal(done.residentMemories.kaya.trips,1);
  ok(await r.reload());
  assert.notEqual((await r.retreat(request)).status,'ok');
  assert.deepEqual(stored(storage),done);
});
