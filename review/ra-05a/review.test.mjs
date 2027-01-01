import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena, stepArena, restoreArena, accumulateTicks, pauseArena} from './arena.mjs';
const hero={id:'hero',species:'cat',attack:10,defense:2,speed:14,maxHp:36,x:180,y:320};
const create=(options={})=>createArena({seed:5,startingFocus:1,party:[hero],
  enemies:[{kind:'mimosa',x:180,y:270}],...options});

test('fractional frame rounding never poisons the next update',()=>{
  const r=accumulateTicks(0,(1-1e-14)/60);
  assert.equal(r.ticks,1);
  assert.equal(accumulateTicks(r.accumulator,1/60).ticks,1);
  assert.throws(()=>accumulateTicks(0,Number.MAX_VALUE));
});

test('paused and finished arenas ignore invalid input',()=>{
  for(const state of [pauseArena(create()),create({party:[{...hero,hp:0}]})])
    assert.deepEqual(stepArena(state,{moveX:NaN}),{state,events:[]});
});

test('control transfers to a survivor on entry and after Thorn',()=>{
  const ally={...hero,id:'kaya',x:70};
  assert.equal(create({party:[{...hero,hp:0},ally]}).playerId,'kaya');
  let s=create({party:[{...hero,hp:1},ally]});
  for(let i=0;i<90;i++)s=stepArena(s).state;
  assert.equal(s.playerId,'kaya');
  assert.equal(s.outcome,null);
  assert.ok(stepArena(s,{moveX:1}).state.party[1].x>70);
});

test('restore rejects corrupt identity, vitals, timers, tuning and hit records',()=>{
  for(const change of [s=>s.playerId='missing',s=>s.enemies[0].id='hero',
    s=>s.party[0].focus=6,s=>s.party[0].hp=-1,s=>s.party[0].attackTicks=-1,
    s=>delete s.tuning.runSpeed,s=>s.enemies[0].ai='telegraph',s=>s.outcome='victory',
    s=>s.latches.attackPressed=1,s=>s.party[0].swingHits=['ghost']]){
    const s=create();change(s);assert.throws(()=>restoreArena(s));
  }
});

test('all frames in a live encounter round trip including active Thorn and Guard',()=>{
  let s=create();
  for(let i=0;i<360;i++){
    s=stepArena(s,{guardPressed:i===40,attackPressed:i===130}).state;
    assert.deepEqual(restoreArena(JSON.stringify(s)),s);
  }
});

test('reject impossible arena sizes, negative reach and zero active frames',()=>{
  for(const tuning of [{arenaWidth:20},{meleeReach:-1},{attackActiveTicks:0},{enemyAttackActiveTicks:0}])
    assert.throws(()=>create({tuning}));
});
