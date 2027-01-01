import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTeam,practice} from '../ra-05f/party.mjs';
import {stepWithSkills,restoreArena,serializeArena} from '../ra-05e/arena.mjs';
import {advanceSkills,available} from './skills.mjs';
const step=(s,i={})=>stepWithSkills(s,i,advanceSkills);
const cast={skillPressed:true};
function fresh(slot=0){
  const s=practice(makeTeam(),3,{});
  s.companionAi=false;
  s.enemyAi=false;
  for(const p of s.party)p.focus=2;
  if(slot)return step(s,{switchToId:s.party[slot].id}).state;
  return s;
}
test('Flurry covers three directions with one hit per enemy, no basic attack or shared cost',()=>{
  let s=fresh();
  const a=s.party[0];
  a.x=140;a.y=130;
  s.enemies.forEach((b,i)=>{
    b.x=a.x+Math.cos(i*2*Math.PI/3)*(44+i);
    b.y=a.y+Math.sin(i*2*Math.PI/3)*(44+i);
  });
  const events=[];
  for(let i=0;i<12;i++){
    const r=step(s,{...cast,attackHeld:true});
    s=r.state;events.push(...r.events);
  }
  assert.deepEqual(s.party.map(p=>p.focus),[0,2,2]);
  assert.equal(events.filter(e=>e.type==='skill-pulse').length,3);
  assert.equal(events.filter(e=>e.type==='attack-start').length,0);
  assert.deepEqual(events.filter(e=>e.type==='damage').map(e=>e.targetId).sort(),s.enemies.map(b=>b.id).sort());
});
test('Balm caps healing, ignores fallen or distant members, and never revives',()=>{
  const s=fresh(1);
  s.party[0].hp=1;s.party[1].hp--;s.party[2].hp=0;s.party[2].defeated=true;
  const r=step(s,cast);
  assert.deepEqual(r.state.party.map(p=>p.hp),[10,25,0]);
  assert.deepEqual(r.events.filter(e=>e.type==='heal').map(e=>e.amount),[9,1]);
  s.party[0].x=15;
  assert.equal(step(s,cast).state.party[0].hp,1);
});
test('unavailable casts do not spend Focus or create events',()=>{
  for(const s of [fresh(),fresh(1),fresh(2)]){
    const a=s.party.find(p=>p.id===s.playerId);
    if(a.id==='kelp')a.focus=1;
    assert.equal(available(s,a),false);
    const r=step(s,cast);
    assert.equal(r.state.party.find(p=>p.id===a.id).focus,a.focus);
    assert.ok(!r.events.some(e=>e.type==='skill-start'));
  }
});
test('Surge travels along the input, ignores defence, does not repeatedly strike',()=>{
  let s=fresh(2);
  const b=s.enemies[0];b.x=210;b.y=140;b.defense=100;
  const old=structuredClone(s);
  let r=step(s,{...cast,moveY:-1});
  assert.deepEqual(s,old);
  assert.equal(r.state.party[2].y,189);
  for(let i=0;i<8;i++)r=step(r.state,cast);
  assert.equal(r.state.enemies[0].hp,Math.max(0,b.hp-18));
  assert.equal(r.state.party[2].cast,undefined);
});
test('switching during a charge preserves the caster and deterministic restore',()=>{
  let s=step(fresh(2),cast).state;
  assert.ok(s.party[2].cast.dy<0);
  for(let i=0;i<9;i++){
    const input={switchToId:'hero',skillPressed:true};
    const r=step(s,input);
    assert.deepEqual(step(restoreArena(serializeArena(s)),input),r);
    assert.equal(r.state.playerId,'hero');
    assert.equal(r.state.party[0].focus,2);
    s=r.state;
  }
  assert.ok(s.party[2].y<150);
});
test('switch and Guard take precedence, holding skill never recasts',()=>{
  const s=fresh(2);s.party[2].focus=5;
  assert.equal(step(s,{...cast,switchToId:'hero'}).state.party[2].focus,5);
  assert.equal(step(s,{...cast,guardPressed:true}).state.party[2].guarding,true);
  let r=step(s,cast);
  for(let i=0;i<40;i++)r=step(r.state,cast);
  assert.equal(r.state.party[2].focus,3);
});
test('paused and terminal arenas leave skill input inert',()=>{
  for(const s of [{...fresh(2),paused:true},{...fresh(2),outcome:'defeat'}]){
    assert.deepEqual(step(s,cast),{state:s,events:[]});
  }
});
