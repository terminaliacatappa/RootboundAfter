import test from 'node:test';
import assert from 'node:assert/strict';
import {openSession, fundedParty, namedError, tap, departSession, startFirstBattle,
  destroyRa04kSessions, RECOVERY_MODES, waitForPartyTurn, winAndHandoff, stored} from './helpers.mjs';
test.afterEach(destroyRa04kSessions);

test('a camp failure reaches the coordinator without a manual lifecycle sync', async()=>{
  const s=await openSession(fundedParty());
  s.storage.failSet=namedError('QuotaExceededError');
  s.camp.open('expedition');
  await tap(s,'depart');
  assert.equal(s.recoveryView.getRecord().mode,RECOVERY_MODES.CONFIRMED_SAVE_FAILURE);
});
test('stale reread cannot change the generation',async()=>{
  const s=await openSession(fundedParty(),{locks:null});
  const tokens=s.runtime.tokens();
  await s.runtime.reload();
  const before=s.runtime.tokens();
  const result=await s.coordinator.act('reread',tokens);
  assert.equal(result.status,'stale');
  assert.deepEqual(s.runtime.tokens(),before);
});
test('one initial load per session',async()=>{
  const s=await openSession(fundedParty(),{load:false});
  await Promise.all([s.load(),s.load()]);
  const tokens=s.runtime.tokens();
  await s.load();
  assert.deepEqual(s.runtime.tokens(),tokens);
});
test('resuming camp shows player copy without internal identifiers',async()=>{
  const s=await openSession(fundedParty());
  await departSession(s);
  await startFirstBattle(s);
  s.camp.open('expedition');
  assert.doesNotMatch(s.campRoot.text(),/checkpoint|committed|ra04k/i);
});
test('stale overlay control cannot unpause a newer combat failure',async()=>{
  const s=await openSession(fundedParty());
  await departSession(s);
  await startFirstBattle(s);
  await waitForPartyTurn(s.presenter,s.runtime);
  s.storage.failSet=namedError('QuotaExceededError');
  await s.presenter.chooseAction('Guard');
  assert.ok(s.runtime.getState().paused);
  await s.coordinator.act('retry-save',{...s.runtime.tokens(),rev:0});
  assert.ok(s.runtime.getState().paused);
});
test('restored result acknowledgement uses the new generation on first tap',async()=>{
  const s=await openSession(fundedParty());
  await departSession(s);
  await startFirstBattle(s);
  await winAndHandoff(s);
  await s.runtime.suspend();s.sync();
  await s.runtime.resume();s.sync();
  await tap(s,'ack');
  assert.equal(stored(s.storage).run.step,1);
});
test('reload of uncertain battle start waits for a deliberate Resume',async()=>{
  const s=await openSession(fundedParty(),{autoEnemy:false});
  await departSession(s);
  s.storage.failGetAfterSet=true;
  await tap(s,'route:0:0');
  s.sync();
  s.storage.failGetAfterSet=false;s.storage.failGet=null;
  await s.coordinator.act('reload');
  assert.equal(s.runtime.getState().mode,'resume');
  assert.equal(s.presenter.getState().rendered,null);
  assert.ok(s.root.button('resume'));
});
