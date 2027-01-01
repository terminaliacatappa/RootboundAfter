import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryStorage,createMemoryLocks} from '../ra-03f/helpers.mjs';
import {createLifecyclePair} from '../ra-04f/helpers.mjs';
import {createInitialCamp} from '../ra-04e/camp.mjs';
import {SAVE_KEY} from '../ra-03f/storage.mjs';

async function fixture(t) {
  const owner=await import('../../play/camp-runtime.mjs?case='+encodeURIComponent(t.name));
  t.after(()=>owner.resetOwnedRuntime());
  const storage=createMemoryStorage({[SAVE_KEY]:JSON.stringify(createInitialCamp())});
  const options={enabled:true,storage,locks:createMemoryLocks(),...createLifecyclePair()};
  return {owner,options,start:(extra={})=>owner.startPlayableRuntime({...options,...extra})};
}
test('concurrent starts share ownership',async t=>{
  const {owner,start}=await fixture(t);
  const [a,b]=await Promise.all([start(),start()]);
  assert.equal(owner.getInitializationCount(),1);
  assert.equal(a,b);
});
test('reset releases all listeners and global diagnostic',async t=>{
  const {owner,start,options}=await fixture(t);
  await start();
  await owner.resetOwnedRuntime();
  assert.equal(options.document.listenerTotal()+options.window.listenerTotal(),0);
  assert.equal(options.window.RootboundRuntimeDiagnostic,undefined);
});
test('disabled or embedded calls never receive an existing runtime',async t=>{
  const {start}=await fixture(t);
  await start();
  for(const flags of [{enabled:false},{preview:true},{embedded:true}])
    assert.equal((await start(flags)).runtime,null);
});
test('diagnostic storage cannot persist even via an owned command',async t=>{
  const {options,start}=await fixture(t);
  const before=options.storage.getItem(SAVE_KEY);
  const {runtime}=await start();
  const result=await runtime.inviteResident({...runtime.tokens(),id:'kaya'});
  assert.equal(options.storage.getItem(SAVE_KEY),before);
  assert.notEqual(result.status,'ok');
});
test('reset during startup cannot leak the lock',async t=>{
  const {owner,options,start}=await fixture(t);
  await Promise.all([start(),owner.resetOwnedRuntime()]);
  assert.equal(options.locks.held.size,0);
  assert.equal(owner.getOwnedSession(),null);
});
