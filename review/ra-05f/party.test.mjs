import test from 'node:test';
import assert from 'node:assert/strict';
import {practice,makeTeam,bouts} from './party.mjs';
import {stepArena,restoreArena} from '../ra-05e/arena.mjs';

test('practice uses level one camp identities and separate Focus',()=>{
  const team=makeTeam({name:'Scout'});
  assert.deepEqual(team.map(a=>a.name),['Scout','Kaya','Pip','Kopi']);
  const state=practice(team,2,{kaya:'support'});
  assert.deepEqual(state.party.map(a=>a.hp),[36,34,29,40]);
  assert.equal(state.partyAi.kaya.preset,'support');
  assert.equal(state.tuning.runSpeed,179.4);
  const {state:s}=stepArena(state,{attackPressed:true});
  assert.deepEqual(s.party.map(a=>a.focus),[2,1,1,1]);
});
test('every practice encounter supports switching and deterministic restore',()=>{
  for(let i=0;i<bouts.length;i++){
    let s=practice(makeTeam(),i,{});
    assert.equal(s.enemies.length,s.party.length);
    for(let tick=0;tick<300&&!s.outcome;tick++){
      const input={switchCycle:tick%37===0?1:0,attackHeld:tick%30<18,moveY:-.55};
      const r=stepArena(s,input);
      if(tick%15===0)assert.deepEqual(stepArena(restoreArena(s),input),r);
      s=r.state;
    }
    assert.deepEqual(restoreArena(s),s);
  }
});
