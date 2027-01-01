import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_KEY } from './storage.mjs';
import { createRecoveryController } from './recovery-controller.mjs';
import { routeSave, createMemoryLocks, createMemoryStorage } from './helpers.mjs';

function fixture(locks=createMemoryLocks()) {
  const storage=createMemoryStorage({[SAVE_KEY]:JSON.stringify(routeSave())});
  const store=createSaveStore({storage,locks,instanceId:'review'});
  const c=createRecoveryController({store,createRunId:()=> 'trip'});
  return {store,storage,c};
}

test('raw save with rev cannot overwrite a same-revision change',async()=>{
  const {store,storage}=fixture();
  const {read:{save}}=await store.acquireWriter();
  storage.setItem(SAVE_KEY,JSON.stringify({...save,wins:9}));
  assert.equal((await store.commit(save,save)).status,'rejected');
  assert.equal(store.read().save.wins,9);
});

test('invalid ordinary checkpoint cannot replace last good save',async()=>{
  const {store,c}=fixture();
  await c.load();
  await c.startBattle({branch:0,focus:2});
  const r=store.read(), candidate=structuredClone(r.save);
  candidate.run.checkpoint.actorSlot=99;
  assert.equal((await store.commit(r,candidate)).status,'failed');
  assert.deepEqual(store.read().save,r.save);
});

test('blocked proposals cannot be persisted',async()=>{
  const {store}=fixture();
  const {read}=await store.acquireWriter();
  assert.equal((await store.commit(read,{...read.save,wallet:{seed:-1}})).status,'failed');
});

test('read handles expire even after reacquiring identical data',async()=>{
  const {store}=fixture();
  const {read}=await store.acquireWriter();
  await store.releaseWriter();
  await store.acquireWriter();
  assert.equal((await store.commit(read,read.save)).status,'rejected');
});

test('suspension cancels an outstanding lock grant',async()=>{
  const locks=createMemoryLocks(), request=locks.request;
  locks.request=async (...args)=>{await Promise.resolve();return request(...args);};
  const {store}=fixture(locks);
  await Promise.all([store.acquireWriter(),store.suspend()]);
  assert.equal(store.getStatus().canWrite,false);
  assert.equal(locks.held.size,0);
});

test('simultaneous starts never pause the winning action',async()=>{
  const {c}=fixture();
  await c.load();
  const start=()=>c.startBattle({branch:0,focus:2});
  const results=await Promise.all([start(),start()]);
  assert.deepEqual(results.map(r=>r.status),['ok','rejected']);
  assert.equal(c.getState().paused,false);
});

test('old enemy callbacks stay stale after relaunch at same checkpoint',async()=>{
  const {c}=fixture();
  await c.load();
  await c.startBattle({branch:0,focus:2});
  const {intent}=c.prepareEnemyIntent();
  await c.suspend();
  await c.resume();
  assert.equal((await c.confirmAction(intent)).status,'stale');
  assert.equal((await c.confirmAction(c.prepareEnemyIntent().intent)).status,'ok');
});

test('conflicting save requires reconciliation before retry',async()=>{
  const {storage,c}=fixture();
  await c.load();
  storage.setItem(SAVE_KEY,JSON.stringify({...routeSave(),wins:9}));
  assert.equal((await c.startBattle({branch:0,focus:2})).status,'halted');
  assert.equal((await c.retrySave()).status,'halted');
  assert.equal((await c.load()).save.wins,9);
});

test('old route controls cannot start a battle after resume',async()=>{
  const {c}=fixture();
  const {generation}=await c.load();
  await c.suspend();
  await c.resume();
  assert.equal((await c.startBattle({generation,branch:0,focus:2})).status,'stale');
});

test('overlapping requests share one grant and release it once',async()=>{
  const locks=createMemoryLocks();
  const {store}=fixture(locks);
  const [a,b]=await Promise.all([store.acquireWriter(),store.acquireWriter()]);
  assert.equal(a.sessionId,b.sessionId);
  assert.equal(store.getStatus().canWrite,true);
  await store.releaseWriter();
  assert.equal(locks.held.size,0);
});

test('suspend after lock request but before callback never retains authority',async()=>{
  const locks=createMemoryLocks(), request=locks.request;
  let grant;
  locks.request=(...args)=>new Promise(resolve=>{grant=()=>resolve(request(...args));});
  const {store}=fixture(locks);
  const pending=store.acquireWriter();
  await Promise.resolve();
  const hide=store.suspend();
  grant();
  await Promise.all([pending,hide]);
  assert.equal(store.getStatus().canWrite,false);
  assert.equal(locks.held.size,0);
});

test('uncertain combat write reloads the persisted action once without replay',async()=>{
  const {c,storage}=fixture();
  await c.load();
  await c.startBattle({branch:0,focus:2});
  const {intent}=c.prepareEnemyIntent();
  storage.failGetAfterSet=true;
  assert.equal((await c.confirmAction(intent)).status,'halted');
  storage.failGetAfterSet=false;
  storage.failGet=null;
  assert.equal((await c.retrySave()).status,'halted');
  const restored=await c.load();
  assert.equal(restored.save.run.checkpoint.seq,1);
  assert.deepEqual(restored.events,[]);
  assert.equal((await c.confirmAction(intent)).status,'stale');
});
