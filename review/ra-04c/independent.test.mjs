import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_KEY } from '../ra-03f/storage.mjs';
import { createRecoveryController } from '../ra-03f/recovery-controller.mjs';
import { createMemoryStorage, createMemoryLocks, initialCamp, routeSave } from '../ra-03f/helpers.mjs';

async function setup(save) {
  const storage = createMemoryStorage(save ? {[SAVE_KEY]:JSON.stringify(save)} : {});
  const store = createSaveStore({storage, locks:createMemoryLocks(), instanceId:'test'});
  const controller = createRecoveryController({store,createInitialCamp:initialCamp,createRunId:()=> 'trip'});
  const {generation, rev} = await controller.load();
  const edit = (mutate, extra) => controller.commitCampChange({generation, rev, mutate, ...extra});
  return {controller,storage,edit};
}

for (const [name, save, mutate] of [
  ['new camp counter', null, d=>{ d.count=12; }],
  ['new camp receipt', null, d=>{ d.settlementReceipts=[{runId:'r',encounterKey:'r:s0:b0',attempt:1,
    outcome:'victory',terminal:true,resultId:'r:s0:b0:a1:r1'}]; }],
  ['report fabrication', initialCamp(), d=>{d.report={result:'Clear',steps:1,loot:{}};}],
  ['report dismissal through generic edit', initialCamp({report:{result:'Clear',steps:1,loot:{}}}),d=>{d.report=null;}],
  ['counter deletion', initialCamp(), d=>{delete d.wins;}],
  ['whole save replacement', initialCamp({extra:1}), ()=>initialCamp()],
  ['resident deletion', initialCamp(), d=>{delete d.units['otter-1'];}],
  ['unknown field loss', initialCamp({extra:{keep:true}}), d=>{delete d.extra;}],
  ['corrupt party', initialCamp(), d=>{d.party=['nobody'];}],
  ['lost material',routeSave(), d=>{delete d.wallet.seed;}],
  ['nonfinite job time',initialCamp(), d=>{d.units['otter-1'].job.ends=Infinity;}],
]) test('reject '+name+' without changing storage',async()=>{
  const {storage,edit}=await setup(save);
  const before=storage.getItem(SAVE_KEY);
  assert.equal((await edit(mutate)).status,'invalid');
  assert.equal(storage.getItem(SAVE_KEY),before);
  assert.equal((await edit(d=>{d.wallet.wood++;})).status,'ok');
});

test('per-call factory cannot substitute a different initial economy',async()=>{
  const {edit}=await setup(null);
  const out=await edit(()=>{}, {createInitial:()=>initialCamp({wallet:{seed:999}})});
  assert.equal(out.status,'invalid');
});

test('reload during edit invalidates draft before writing',async()=>{
  const {edit,controller,storage}=await setup(routeSave());
  const before=storage.getItem(SAVE_KEY);
  let reload;
  const out=await edit(d=>{d.wallet.seed++;reload=controller.load();});
  await reload;
  assert.equal(out.status,'stale');
  assert.equal(storage.getItem(SAVE_KEY),before);
});

test('a rejected async edit neither leaks a rejection nor persists its draft',async()=>{
  const {edit,storage}=await setup(initialCamp());
  const before=storage.getItem(SAVE_KEY);
  const result=await edit(async d=>{await Promise.resolve(); d.wallet.seed++; throw Error('cancelled');});
  assert.equal(result.reason,'async-mutation-rejected');
  assert.equal(storage.getItem(SAVE_KEY),before);
});
