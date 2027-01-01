import test from 'node:test';
import assert from 'node:assert/strict';
import {loadedHarness,campCommandInput} from './helpers.mjs';
import {createInitialCamp,applyCollectAllJobs,blankUnit} from './camp.mjs';

for (const [method,args] of [
  ['assignJob',{id:['hero'],resource:'wood'}],
  ['inviteResident',{id:['kaya']}],
  ['craftItem',{id:'hero',item:'constructor'}],
  ['craftItem',{id:'hero',item:['scarf']}],
  ['buildHousing',{key:['otter']}],
]) test('reject malformed '+method+' '+JSON.stringify(args),async()=>{
  const {controller,commands}=await loadedHarness(createInitialCamp());
  const before=controller.getState();
  const result=await commands[method](controller,campCommandInput(controller,args));
  assert.equal(result.status,'rejected');
  assert.deepEqual(controller.getState().save,before.save);
});

for(const clock of [0,NaN,Infinity]) test('job timing uses trusted clock '+clock,async()=>{
  const save=createInitialCamp();
  save.units.kaya={...blankUnit(),job:{resource:'wood',ends:60000}};
  const {controller,commands}=await loadedHarness(save,{now:()=>clock});
  const result=await commands.collectJob(controller,campCommandInput(controller,{id:'kaya',now:90000}));
  assert.equal(result.status,'rejected');
  assert.equal(result.save.wallet.wood,3);
});

test('first command uses controller factory',async()=>{
  const {controller,commands}=await loadedHarness(null,{createInitialCamp(){
    const save=createInitialCamp();save.wallet.wood=30;save.wallet.fibre=30;save.wallet.shell=10;return save;
  }});
  const result=await commands.buildHousing(controller,campCommandInput(controller,{key:'cat'}));
  assert.equal(result.status,'ok');
  assert.equal(result.save.homes.cat,2);
});

test('batch overflow leaves draft intact',()=>{
  const save=createInitialCamp();
  save.wallet.seed=Number.MAX_SAFE_INTEGER;
  for(const [id,resource] of [['kaya','wood'],['pip','seed']])
    save.units[id]={...blankUnit(),job:{resource,ends:100}};
  const before=structuredClone(save);
  assert.equal(applyCollectAllJobs(save,{now:100}).ok,false);
  assert.deepEqual(save,before);
});
