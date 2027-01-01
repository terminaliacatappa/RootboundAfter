import test from 'node:test';
import assert from 'node:assert/strict';
import { loadedRuntime, fundedCamp, createLifecyclePair, rendered, stored, namedError, playBattle, requestFor } from './helpers.mjs';

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
for (const signal of ['pagehide','visibilitychange','detach']) {
  test(signal+' blocks writes synchronously', async () => {
    const {runtime,storage}=await loadedRuntime(fundedCamp());
    const targets=createLifecyclePair();
    runtime.attach(targets);
    const input=rendered(runtime,{id:'kaya'});
    if(signal==='detach') void runtime.detach();
    else if(signal==='pagehide') targets.window.dispatch(signal);
    else {
      targets.document.visibilityState='hidden';
      targets.document.dispatch(signal);
    }
    await runtime.inviteResident(input);
    assert.equal(stored(storage).units.kaya,undefined);
    await runtime.detach();
  });
}
test('hidden pageshow and reload cannot take the writer',async()=>{
  const {runtime,locks}=await loadedRuntime(fundedCamp());
  const pair=createLifecyclePair();
  runtime.attach(pair);
  pair.document.visibilityState='hidden';
  pair.document.dispatch('visibilitychange');
  await tick();
  pair.window.dispatch('pageshow',{persisted:true});
  await tick();
  assert.equal(locks.held.size,0);
  await runtime.reload();
  assert.equal(locks.held.size,0);
  await runtime.detach();
});
test('stale result revision cannot settle a matching result',async()=>{
  const {runtime,storage}=await loadedRuntime(fundedCamp());
  await runtime.depart(rendered(runtime));
  await runtime.startBattle(rendered(runtime,{branch:0,focus:2}));
  await playBattle(runtime);
  const before=stored(storage);
  const reply=await runtime.acknowledgeResult(rendered(runtime,{...requestFor(before),rev:before.rev-1}));
  assert.equal(reply.status,'stale');
  assert.deepEqual(stored(storage),before);
});
for(const input of [{},{rev:0}]) test('retry requires current controls '+JSON.stringify(input),async()=>{
  const {runtime,storage}=await loadedRuntime(fundedCamp());
  storage.failSet=namedError('QuotaExceededError');
  await runtime.inviteResident(rendered(runtime,{id:'kaya'}));
  await runtime.retrySave(input.rev===undefined?input:rendered(runtime,input));
  assert.equal(runtime.getState().paused,true);
});
test('stale bird input never opens chooser',async()=>{
  const {runtime}=await loadedRuntime(fundedCamp());
  let opened=false;
  await runtime.chooseBirdAppearance(rendered(runtime,{rev:0,choose(){ opened=true;return 'myna'; }}));
  assert.equal(opened,false);
});
