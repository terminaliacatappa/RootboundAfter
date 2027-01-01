import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena, stepArena, restoreArena, setCompanionTactic} from './arena.mjs';
import {demoEncounterConfig as demo} from './fixtures.mjs';
import {createArena as legacy} from '../ra-05c/arena.mjs';
import {scoreTarget} from './ai.mjs';
const fresh=()=>createArena(demo());
test('fallen companion is restorable on creation and migration',()=>{
  const config=demo(); config.party[1].hp=0;
  for(const s of [createArena(config),legacy(config)]){
    const r=restoreArena(JSON.stringify(s));
    assert.equal(r.partyAi.kaya.decision,'defeated');
    assert.deepEqual(restoreArena(r),r);
  }
});
test('v3 preserves v2 checks on outcome, bounds and projectiles',()=>{
  for(const mutate of [s=>s.outcome='defeat',s=>s.party[1].x=-3,s=>s.projectiles.push({}),s=>s.enemies[0].ai='attack']){
    const s=fresh();mutate(s);assert.throws(()=>restoreArena(s));
  }
});
test('only one player and complete tuning are restored',()=>{
  for(const mutate of [s=>s.partyAi.kaya.decision='player',s=>delete s.tactics.support.attackWeight,s=>s.tactics.balanced.guardBias='1']){
    const s=fresh();mutate(s);assert.throws(()=>restoreArena(s));
  }
});
test('invalid tactic target cannot select an inherited property',()=>{
  const s=fresh();
  assert.throws(()=>setCompanionTactic(s,'toString','balanced'));
  const r=stepArena(s,{setTactic:{id:'constructor',preset:'balanced'}});
  assert.ok(!r.events.some(e=>e.type==='tactic-changed'));
});
test('target scoring respects the same reaction delay as dodge',()=>{
  const s=fresh(),a=s.party[1],e=s.enemies[0],b=s.partyAi.kaya;
  const score=()=>scoreTarget(a,e,s,b,s.tactics.balanced);
  const old=score();
  e.telegraph={attackId:'atk-1',targetId:'hero'};
  assert.equal(score(),old);
  b.threatSeen['tel:atk-1']=s.aiTuning.reactionDelayTicks+1;
  assert.ok(score()>old);
});
test('attack remains isolated across switch and restore until release',()=>{
  let s=createArena(demo({companionAi:false,enemyAi:false}));
  s=stepArena(s,{attackHeld:true}).state;
  s=stepArena(s,{switchToId:'kaya',attackHeld:true}).state;
  for(let i=0;i<30;i++)s=stepArena(restoreArena(s),{attackHeld:true}).state;
  assert.equal(s.party[1].focus,1);
  s=stepArena(s,{}).state;
  assert.equal(stepArena(s,{attackHeld:true}).state.party[1].focus,2);
});
