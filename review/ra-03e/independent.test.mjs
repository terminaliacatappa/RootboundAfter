import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattleCheckpoint, resolveAction, chooseEnemyIntent} from './combat.mjs';

function fresh(kind='pandan') {
  const run = {id:'trip',step:0,branch:0,pending:false,bonus:[],bag:{},
    stops:[[{enemies:[kind],loot:{wood:1}}]],
    party:[{id:'hero',species:'cat',hp:36,maxHp:36,attack:10,defense:2,speed:14}]};
  return {wallet:{},wins:0,run:createBattleCheckpoint(run,{focus:2}).run};
}
const strike = {checkpointId:'trip:s0:b0:a1:c0',seq:0,actorSlot:0,action:'Strike',targetSlot:4};

test('a retry must not resurrect the previous initial intent',()=>{
  const {run}=fresh();
  run.checkpoint=null;
  assert.equal(createBattleCheckpoint(run,{focus:2,attempt:1}).status,'invalid');
  const retry=createBattleCheckpoint(run,{focus:2});
  assert.equal(retry.status,'created');
  assert.equal(retry.run.battleStart.attempt,2);
  assert.equal(resolveAction({wallet:{},wins:0,run:retry.run},strike).status,'stale');
});

test('retry cannot silently replace a mismatched entry boundary',()=>{
  const {run}=fresh();
  run.checkpoint=null;
  run.battleStart.partyEntry[0].hp=1;
  assert.equal(createBattleCheckpoint(run,{focus:2}).status,'invalid');
});

test('ambiguous intent aliases never commit',()=>{
  for(const extra of [{baseCheckpointId:'old'},{baseSequence:1},{target:5}]){
    const s=fresh();
    const out=resolveAction(s,{...strike,...extra});
    assert.equal(out.status,'invalid');
    assert.equal(out.save,s);
  }
});

test('automatic enemy moves reject conflicting target input',()=>{
  const s=fresh('fern');
  const {intent}=chooseEnemyIntent(s);
  assert.equal(intent.action,'Regrow');
  assert.equal(resolveAction(s,{...intent,targetSlot:0}).status,'invalid');
});

test('guard expires after protecting against one pandan hit in this queue',()=>{
  const s=resolveAction(fresh(),{...strike,action:'Guard',targetSlot:undefined}).save;
  const next=resolveAction(s,chooseEnemyIntent(s).intent);
  assert.equal(next.status,'resolved');
  const [hero]=next.save.run.checkpoint.combatants;
  assert.deepEqual([hero.hp,hero.focus,hero.guard],[33,3,false]);
  assert.ok(next.save.run.checkpoint.lastAction.events.some(e=>e.type==='guard' && !e.active && e.slot===0));
});

test('pending modern run without boundary cannot be restarted as attempt one',()=>{
  const {run}=fresh();
  run.checkpoint=null;
  run.battleStart=null;
  assert.equal(createBattleCheckpoint(run,{focus:2}).status,'invalid');
});

test('unrecognised species names cannot select inherited object properties',()=>{
  const s=fresh();
  s.run.party[0].species='constructor';
  const out=resolveAction(s,{...strike,action:'skill'});
  assert.equal(out.status,'resolved');
  assert.equal(out.save.run.checkpoint.lastAction.action,'Flurry');
});
