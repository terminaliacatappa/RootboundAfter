import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena,stepArena,restoreArena} from './arena.mjs';
import {circleHitsSector} from './geometry.mjs';
import * as v1 from '../ra-05a/arena.mjs';

const base={seed:0,startingFocus:1,party:[{id:'hero',species:'cat',x:150,y:118,maxHp:36,attack:30,defense:2,speed:14}]};
function fern(){
  return createArena({...base,enemies:[{kind:'fern',x:150,y:78,hp:1},{kind:'mimosa',x:250,y:240}],
    enemyTuning:{enemyIdleTicks:0,fernTelegraphTicks:3,fernMinFireDistance:20,fernPreferredDistance:40}});
}
function until(s,condition){
  for(let i=0;i<90;i++){
    if(condition(s))return s;
    s=stepArena(s).state;
  }
  assert.fail('phase did not start');
}
test('Pandan does not hit past a sector corner',()=>{
  const hit=d=>circleHitsSector({x:d*Math.cos(.77),y:d*Math.sin(.77),radius:12},0,0,1,0,52,.61);
  assert.equal(hit(63),false);
  assert.equal(hit(58),true);
});
test('defeated fern stops firing but airborne spores can still damage',()=>{
  const started=until(fern(),s=>s.projectiles.length);
  const {state}=stepArena(started,{attackPressed:true});
  assert.equal(state.enemies[0].ai,'defeated');
  assert.equal(state.enemies[0].telegraph,null);
  assert.equal(state.projectiles.length,3);
  assert.deepEqual(restoreArena(state),state);
  until(state,s=>s.party[0].hp<36);
});
test('interrupted warning emits one cancellation',()=>{
  const started=until(fern(),s=>s.enemies[0].telegraph);
  const {events}=stepArena(started,{attackPressed:true});
  assert.equal(events.filter(e=>e.type==='telegraph-end'&&e.reason==='cancelled').length,1);
});
test('restore rejects invalid telegraph and projectile provenance',()=>{
  const warning=until(fern(),s=>s.enemies[0].telegraph);
  const live=until(warning,s=>s.projectiles.length);
  warning.enemies[0].telegraph.rays[0].dirX=42;
  assert.throws(()=>restoreArena(warning));
  for(const change of [s=>s.nextProjectileId=1,s=>s.nextAttackId=1,s=>s.projectiles[0].damage=999,
    s=>s.enemies[0].defeated=true,s=>s.party[0].x=-1,s=>s.outcome='defeat']){
    const copy=structuredClone(live);change(copy);assert.throws(()=>restoreArena(copy));
  }
});
test('Mimosa defaults and custom idle delay match v1',()=>{
  const config={...base,enemies:[{kind:'mimosa'}],tuning:{enemyIdleTicks:3}};
  const legacy=v1.createArena(config).enemies[0],enemy=createArena(config).enemies[0];
  assert.deepEqual([enemy.x,enemy.y,enemy.aiTicks],[legacy.x,legacy.y,legacy.aiTicks]);
});
test('a fern pinned at its retreat boundary can fire',()=>{
  const s=createArena({...base,enemies:[{kind:'fern',x:150,y:16}]});
  until(s,a=>a.projectiles.length);
});
