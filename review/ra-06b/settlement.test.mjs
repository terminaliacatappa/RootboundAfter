import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialCamp,applyCraftItem,applyBuildHousing} from '../ra-04e/camp.mjs';
import {settlementDetails} from './settlement.mjs';

test('a first camp and saves missing item arrays have no displays',()=>{
  for(const save of [null,createInitialCamp(),{units:{hero:{}}}]){
    assert.deepEqual(settlementDetails(save),{garden:0,workshop:0});
  }
});
test('garden milestones count recruited residents, including those on the trail',()=>{
  const save=createInitialCamp();
  for(const [index,id] of ['kaya','pip','guava','fern','kelp','sage','visitor'].entries()){
    save.units[id]={items:[]};
    save.run={party:[{id:'hero'},{id}]};
    const before=structuredClone(save);
    assert.equal(settlementDetails(save).garden,[1,1,2,2,2,3,3][index]);
    assert.deepEqual(save,before);
  }
});
test('workshop reflects items across residents and keeps displays after unequipping',()=>{
  const save=createInitialCamp();
  save.units.kaya=structuredClone(save.units.hero);
  save.wallet.fibre=6;
  assert.ok(applyCraftItem(save,'kaya','scarf').ok);
  assert.equal(settlementDetails(save).workshop,2);
  assert.ok(applyCraftItem(save,'hero','bark').ok);
  assert.equal(settlementDetails(save).workshop,3);
  assert.ok(applyCraftItem(save,'kaya','scarf').ok);
  assert.equal(save.units.kaya.cosmetic,null);
  assert.equal(settlementDetails(JSON.parse(JSON.stringify(save))).workshop,3);
});
test('failed upgrades are inert and the second level remains the cap',()=>{
  const save=createInitialCamp();
  assert.equal(applyBuildHousing(save,'cat').ok,false);
  assert.equal(save.homes.cat,1);
  save.wallet={wood:5,fibre:4,seed:4,shell:1};
  assert.ok(applyBuildHousing(save,'cat').ok);
  assert.equal(save.homes.cat,2);
  assert.deepEqual(save.wallet,{wood:0,fibre:0,seed:4,shell:0});
  assert.equal(applyBuildHousing(save,'cat').reason,'housing-max-level');
});
