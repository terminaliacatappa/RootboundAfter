import test from 'node:test';
import assert from 'node:assert/strict';
import {openExpeditionCamp,fundedCamp,departFromUi,tap,stored,destroyRa04iSessions,winCurrentBattle,flush} from './helpers.mjs';
test.afterEach(destroyRa04iSessions);

test('no combat presenter keeps expeditions guarded',async()=>{
  const s=await openExpeditionCamp(fundedCamp(),{combat:{}});
  s.camp.open('expedition');
  assert.equal(s.root.button('depart').disabled,true);
});
for(const action of ['suspend','reload']){
  test('old resume button cannot hand off after '+action,async()=>{
    const s=await openExpeditionCamp(fundedCamp());
    await departFromUi(s);
    await tap(s,'route:0:0');
    await s.runtime[action]();
    await tap(s,'resume');
    assert.equal(s.combat.calls.length,1);
    assert.equal(s.camp.getCombatHandoff(),null);
  });
}
test('suspended result is not sent to combat',async()=>{
  const s=await openExpeditionCamp(fundedCamp());
  await departFromUi(s);
  await tap(s,'route:0:0');
  await winCurrentBattle(s);
  const count=s.combat.calls.length;
  await s.runtime.suspend();
  s.camp.open('expedition');
  assert.equal(s.combat.calls.length,count);
});
test('branch-specific Focus receives the displayed branch',async()=>{
  const s=await openExpeditionCamp(fundedCamp(),{startingFocus:({branch})=>branch===1?3:undefined});
  await departFromUi(s);
  assert.equal(s.root.button('route:0:0').disabled,true);
  assert.equal(s.root.button('route:0:1').disabled,false);
  await tap(s,'route:0:1');
  assert.equal(s.combat.calls[0].focus,3);
});
test('read-only report can be closed without dismissing the durable report',async()=>{
  const s=await openExpeditionCamp(fundedCamp({report:{result:'Retreat',steps:1,loot:{}}}),{locks:null});
  s.camp.open('expedition');
  await tap(s,'close');
  assert.equal(s.root.hidden,true);
  assert.ok(stored(s.storage).report);
});
test('destroy during battle start suppresses late presentation',async()=>{
  const s=await openExpeditionCamp(fundedCamp());
  await departFromUi(s);
  s.root.dispatch('click',{target:s.root.button('route:0:0')});
  s.camp.destroy();
  await flush();
  assert.equal(s.combat.calls.length,0);
});
