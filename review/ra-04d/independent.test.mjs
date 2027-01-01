import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryController} from '../ra-03f/recovery-controller.mjs';
import {createSaveStore} from '../ra-03f/storage.mjs';
import {expeditionCamp, createMemoryStorage, createMemoryLocks, createBuilders,
  routeCall, harness, playBattle, requestFor, partySnapshot, SAVE_KEY, namedError} from './helpers.mjs';
import {retreatExpedition} from './route.mjs';

test('first action can be departure with one durable write and no reroll',async()=>{
  const storage=createMemoryStorage();
  const store=createSaveStore({storage,locks:createMemoryLocks(),instanceId:'test'});
  const builders=createBuilders();
  const c=createRecoveryController({store,createRunId:()=> 'trip', ...builders,
    createInitialCamp:()=>expeditionCamp({rev:0})});
  await c.load();
  storage.failSet=namedError('QuotaExceededError');
  assert.equal((await routeCall(c,'departExpedition')).status,'paused');
  assert.equal(storage.getItem(SAVE_KEY),null);
  storage.failSet=null;
  await c.retrySave();
  const out=await routeCall(c,'departExpedition');
  assert.equal(out.status,'ok');
  assert.equal(out.rev,1);
  assert.equal(out.save.count,1);
  assert.equal(builders.calls.itinerary,1);
});

function active(stops) {
  const s=expeditionCamp({party:['hero','guava','kelp','visitor']});
  Object.assign(s.units,{guava:s.units['pigeon-1'],kelp:s.units['otter-1'],visitor:{level:1}});
  s.run={pending:false,step:0,party:partySnapshot(s),bag:{wood:5},bonus:[],stops};
  return s;
}
const fight=[{name:'Old footpath',enemies:['mimosa'],loot:{wood:2}}];
for (const outcome of ['Clear','Defeat','intermediate']) test('party eligibility on '+outcome,async()=>{
  const s=active(outcome==='intermediate'?[fight,fight]:[fight]);
  if(outcome==='Defeat') for(const m of s.run.party) Object.assign(m,{hp:1,speed:1});
  const {controller:c,storage}=await harness(s);
  await c.load();
  await routeCall(c,'startBattle',{branch:0,focus:2});
  const result=await playBattle(c);
  const req=requestFor(result.save);
  const before=storage.getItem(SAVE_KEY);
  storage.failSet=namedError('QuotaExceededError');
  assert.equal((await c.acknowledgeResult(req)).status,'paused');
  assert.equal(storage.getItem(SAVE_KEY),before);
  storage.failSet=null;
  await c.retrySave();
  const out=await c.acknowledgeResult(req);
  assert.equal(out.status,'ok');
  assert.equal(out.rev,result.rev+1);
  assert.deepEqual(out.save.units,s.units);
  assert.deepEqual(out.save.party,outcome==='intermediate'?s.party:['hero','visitor']);
  if(outcome!=='intermediate') assert.equal(out.save.report.result,outcome);
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)),out.save);
});

test('idle legacy party filtered before itinerary and snapshot',async()=>{
  const s=active([fight]); s.run=null;
  let size;
  const builders=createBuilders();
  builders.createItinerary=n=>{size=n;return [fight];};
  const {controller:c}=await harness(s,{builders});
  await c.load();
  const out=await routeCall(c,'departExpedition');
  assert.equal(size,2);
  assert.deepEqual(out.save.run.party.map(m=>m.id),['hero','visitor']);
});

test('stale rendered revision cannot start battle',async()=>{
  const {controller:c}=await harness(active([fight]));
  await c.load();
  assert.equal((await routeCall(c,'startBattle',{branch:0,focus:2,rev:0})).status,'stale');
});

test('retreat helper cannot discard a checkpoint with damaged pending flag',()=>{
  const s=active([fight]);s.run.checkpoint={version:1};
  assert.equal(retreatExpedition(s).status,'invalid');
});

for (const amount of [-1,0.5,Number.MAX_SAFE_INTEGER]) test('invalid or overflowing boost '+amount,async()=>{
  const s=active([[{name:'Rest',loot:{},boost:'attack',amount}],fight]);
  const {controller:c}=await harness(s);
  await c.load();
  assert.equal((await routeCall(c,'visitRouteStop',{step:0,branch:0})).status,'invalid');
});
