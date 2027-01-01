import test from 'node:test';
import assert from 'node:assert/strict';
import {fundedCamp,openInjectedCamp,stored,destroyLiveSessions,flush,tap,SAVE_KEY} from './helpers.mjs';
test.afterEach(destroyLiveSessions);

test('runtime chooser is authoritative',async()=>{
  const s=await openInjectedCamp(fundedCamp(),{chooseBird:async()=> 'oriole'});
  assert.equal((await s.camp.meetBird()).plumage,'oriole');
});
test('only one bird dialog opens for concurrent calls',async()=>{
  let calls=0;
  const choose=async()=>{ calls++; return 'myna'; };
  const s=await openInjectedCamp(fundedCamp(),{chooseBird:choose,BirdChoice:{choose}});
  await Promise.allSettled([s.camp.meetBird(),s.camp.meetBird()]);
  assert.equal(calls,1);
});
test('read-only camp does not start a bird dialog',async()=>{
  let calls=0;
  const choose=async()=>{ calls++; return 'myna'; };
  const s=await openInjectedCamp(fundedCamp(),{locks:null,chooseBird:choose,BirdChoice:{choose}});
  await assert.rejects(s.camp.meetBird());
  assert.equal(calls,0);
});
test('destroyed camp cannot commit an outstanding choice',async()=>{
  let release;
  const choose=()=>new Promise(resolve=>{release=resolve});
  const s=await openInjectedCamp(fundedCamp(),{chooseBird:choose,BirdChoice:{choose}});
  const pending=s.camp.meetBird();
  await flush();
  s.camp.destroy();
  release('myna');
  await Promise.allSettled([pending]);
  assert.equal(stored(s.storage).birdForm,undefined);
});
test('resume does not suggest restarting and blocks unrelated edits',async()=>{
  const s=await openInjectedCamp(fundedCamp());
  await s.runtime.depart(s.runtime.tokens());
  await s.runtime.startBattle({...s.runtime.tokens(),branch:0,focus:1});
  s.camp.open('expedition');
  assert.doesNotMatch(s.root.text(),/Try this encounter again/);
  s.camp.open('cat');
  assert.equal(s.root.button('invite:kaya').disabled,true);
});
test('future checkpoint with unknown route payload stays opaque',async()=>{
  const s=await openInjectedCamp(fundedCamp({run:{pending:true,checkpoint:{version:9}}}));
  s.camp.open('expedition');
  assert.match(s.root.text(),/Save unavailable/);
  assert.equal(stored(s.storage).run.checkpoint.version,9);
});
test('a changed snapshot invalidates a removed crafting selection',async()=>{
  const s=await openInjectedCamp(fundedCamp());
  s.camp.open('cat');
  await tap(s,'invite:kaya');
  s.camp.open('craft');
  await tap(s,'craft:kaya');
  s.storage.setItem(SAVE_KEY,JSON.stringify(fundedCamp({rev:3})));
  await s.runtime.reload();
  s.camp.open('craft');
  assert.ok(s.root.button('craft:hero'));
});
