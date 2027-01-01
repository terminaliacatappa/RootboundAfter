import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startedBattle,attachPresenter,handoffFromRuntime,createFakeClock,actorOf,
  namedError,destroyRa04jSessions,openPresentedCamp,departFromUi,tap,driveUntil,
  waitForPartyTurn,winThroughPresenter} from './helpers.mjs';
test.afterEach(destroyRa04jSessions);

test('harness has no access to browser storage',async()=>{
  assert.doesNotMatch(await readFile(new URL('harness.html',import.meta.url),'utf8'),/localStorage|Storage\.prototype/);
});
test('retry after a failed enemy write schedules exactly one replacement',async()=>{
  const {runtime,storage}=await startedBattle();
  const clock=createFakeClock();
  const {presenter}=attachPresenter(runtime,{clock});
  assert.equal(actorOf(runtime).side,'enemy');
  storage.failSet=namedError('QuotaExceededError');
  presenter.present(handoffFromRuntime(runtime));
  await clock.advance(0);
  assert.ok(runtime.getState().paused);
  storage.failSet=null;
  await presenter.retrySave();
  await clock.advance(0);
  assert.equal(runtime.getState().save.run.checkpoint.seq,1);
});
test('display uses committed HP even if a handoff clone changed',async()=>{
  const {runtime}=await startedBattle();
  const {presenter}=attachPresenter(runtime,{autoEnemy:false});
  const payload=handoffFromRuntime(runtime);
  const hp=payload.checkpoint.combatants[0].hp;
  payload.checkpoint.combatants[0].hp=1;
  presenter.present(payload);
  assert.equal(presenter.getViewModel().units[0].hp,hp);
});
test('a settle label cannot stop an active battle',async()=>{
  const {runtime}=await startedBattle();
  const {presenter}=attachPresenter(runtime);
  assert.notEqual(presenter.present(handoffFromRuntime(runtime,'settle')).status,'ok');
});
test('stale target tap does not refresh its own tokens or change the target',async()=>{
  const {runtime}=await startedBattle();
  const {presenter}=attachPresenter(runtime);
  presenter.present(handoffFromRuntime(runtime));
  await waitForPartyTurn(presenter,runtime);
  const target=presenter.getState().targetSlot;
  presenter.selectTarget(5,{...presenter.getRenderedTokens(),rev:-1});
  assert.equal(presenter.getState().targetSlot,target);
});
test('old result control cannot notify after session change',async()=>{
  const {runtime}=await startedBattle();
  const {presenter,results}=attachPresenter(runtime);
  presenter.present(handoffFromRuntime(runtime));
  await driveUntil(presenter,runtime,()=>runtime.getState().mode==='settle');
  const control=presenter.getRenderedTokens();
  await runtime.reload();
  await presenter.continueResult(control);
  assert.equal(results.length,0);
});
test('repeated result presentation cannot reset notification guard',async()=>{
  const {runtime}=await startedBattle();
  const {presenter,results}=attachPresenter(runtime);
  await winThroughPresenter(presenter,runtime);
  presenter.present(handoffFromRuntime(runtime,'resume'));
  assert.equal(results.length,1);
});
test('camp shows terminal HP before acknowledging without changing route HP',async()=>{
  const {camp,runtime,root,presenter,...rest}=await openPresentedCamp();
  const s={camp,runtime,root,presenter,...rest};
  await departFromUi(s);
  await tap(s,'route:0:0');
  const initial=runtime.getState().save.run.party;
  await driveUntil(presenter,runtime,()=>runtime.getState().mode==='settle');
  camp.open('expedition');
  const run=runtime.getState().save.run;
  assert.deepEqual(run.party,initial);
  const hp=[...root.innerHTML.matchAll(/<meter [^>]*value="(\d+)"/g)].map(m=>Number(m[1]));
  assert.deepEqual(hp,run.checkpoint.result.party.map(m=>m.hp));
});
test('same presenter restores fresh controls without replay',async()=>{
  const {runtime}=await startedBattle();
  const {presenter,view}=attachPresenter(runtime);
  presenter.present(handoffFromRuntime(runtime));
  await waitForPartyTurn(presenter,runtime);
  const count=view.animations.length;
  await runtime.suspend();
  presenter.syncLifecycle();
  await runtime.resume();
  presenter.syncLifecycle();
  assert.equal(presenter.getRenderedTokens().generation,runtime.tokens().generation);
  assert.equal(view.animations.length,count);
  assert.equal(presenter.getState().locked,false);
});
