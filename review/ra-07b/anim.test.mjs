import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnim,applyEvents,swingPose,plantWarning,hurtFlash,strikeStyle,lookFromStep,strikeYaw} from './anim.mjs';
import {createControls} from './controls.mjs';
import {createMotion} from '../ra-04l/park.mjs';

test('a fake attack stream marks a hit on the engine hit tick and sparks',()=>{
 const anim=createAnim();
 applyEvents(anim,[{type:'attack-start',tick:10,actorId:'hero',facingX:1,facingY:0}],10);
 let pose=swingPose(anim.swings.get('hero'),10,0.4);
 assert.equal(pose.phase,'anticipate');
 assert.equal(pose.spark,false);
 applyEvents(anim,[{type:'attack-hit',tick:10,actorId:'hero',targetId:'bend-0',x:1,y:2}],10);
 pose=swingPose(anim.swings.get('hero'),10,0.4);
 assert.equal(pose.phase,'hit');
 assert.equal(pose.spark,true);
 const held=swingPose(anim.swings.get('hero'),11,0.4);
 assert.equal(held.phase,'hitstop');
 assert.equal(held.time,pose.time);
 assert.ok(Math.abs(pose.time-0.4*0.48)<1e-9);
 const wind=swingPose({start:10,hit:false,miss:false},10,0.4);
 assert.equal(wind.phase,'anticipate');
 assert.equal(wind.clip,'Swat');
 assert.ok(wind.squash<0.7);
 assert.ok(pose.time>wind.time);
 assert.ok(wind.reach<0);
 assert.ok(wind.squash<1);
 assert.ok(pose.reach>wind.reach);
 assert.ok(pose.squash>1);
 assert.equal(pose.smear,false);
 assert.equal(pose.arc,true);
 const accel=swingPose({start:10,hit:false,miss:false},11,0.4);
 assert.equal(accel.phase,'smear');
 assert.equal(accel.smear,true);
 assert.equal(swingPose(anim.swings.get('hero'),9,0.4),null);
});

test('a miss follows through without an impact spark',()=>{
 const anim=createAnim();
 applyEvents(anim,[
  {type:'attack-start',tick:4,actorId:'hero'},
  {type:'attack-miss',tick:7,actorId:'hero'}
 ],7);
 const pose=swingPose(anim.swings.get('hero'),7,0.4,false,1,0.95);
 assert.equal(pose.phase,'whiff');
 assert.equal(pose.clip,'Pounce');
 assert.equal(pose.spark,false);
 assert.equal(pose.whiff,true);
 assert.equal(pose.spark,false);
 assert.ok(pose.reach>swingPose({start:4,hit:true,hitTick:7,miss:false},7,0.4).reach);
 assert.equal(pose.arc,true);
 assert.equal(swingPose(anim.swings.get('hero'),7,0.4).clip,'Pounce');
});

test('a damage event does not steal another actor’s unfinished swing',()=>{
 const anim=createAnim();
 applyEvents(anim,[{type:'attack-start',tick:4,actorId:'hero'}],4);
 applyEvents(anim,[{type:'damage',tick:5,targetId:'kaya',amount:3,x:1,y:2}],5);
 const swing=anim.swings.get('hero');
 assert.equal(swing.hit,false);
 assert.equal(swing.miss,false);
});

test('party records get distinct strike personalities without new abilities',()=>{
 const freddie=strikeStyle({id:'hero',species:'cat',speed:14});
 const kaya=strikeStyle({id:'kaya',species:'cat',speed:15});
 const pigeon=strikeStyle({id:'pip',species:'pigeon',speed:16});
 const otter=strikeStyle({id:'ripple',species:'otter',speed:13});
 assert.ok(freddie.weight>kaya.weight);
 assert.ok(kaya.yaw>freddie.yaw);
 assert.equal(pigeon.name,'peck');
 assert.equal(otter.name,'lunge');
 assert.ok(otter.reach>pigeon.reach);
 assert.equal(freddie.name,'heavy');
});

test('plant warnings follow telegraph progress and differ by species',()=>{
 const tel={remainingTicks:9,totalTicks:36};
 const mimosa=plantWarning('mimosa',tel);
 const pandan=plantWarning('pandan',tel);
 const pitcher=plantWarning('pitcher',tel);
 const fern=plantWarning('fern',tel);
 assert.ok(mimosa.warn>0.7);
 assert.ok(mimosa.spread<0);
 assert.ok(pandan.spread>mimosa.spread);
 assert.ok(pitcher.swell>fern.swell-0.01);
 assert.ok(fern.spread>pitcher.spread);
 const calm=plantWarning('mimosa',null);
 assert.equal(calm.warn,0);
});

test('reduced motion drops hurt flashes and softens plant warnings',()=>{
 assert.equal(hurtFlash({tick:3},4,true),0);
 assert.equal(hurtFlash({tick:3},4,false),1);
 const full=plantWarning('pandan',{remainingTicks:0,totalTicks:36},false);
 const soft=plantWarning('pandan',{remainingTicks:0,totalTicks:36},true);
 assert.ok(soft.spread<full.spread);
});

test('one attack press yields one edge and a hold stays held',()=>{
 const c=createControls();
 c.pressAttack();
 const first=c.consume();
 const second=c.consume();
 assert.equal(first.attackPressed,true);
 assert.equal(first.attackHeld,true);
 assert.equal(second.attackPressed,false);
 assert.equal(second.attackHeld,true);
 c.releaseAttack();
 assert.equal(c.consume().attackHeld,false);
});

test('reset clears held attack, stick and keys after cancel or blur',()=>{
 const c=createControls();
 c.pressAttack();c.pressGuard();c.keyDown('ArrowUp');c.setStick(0.4,-0.8);c.setPointer({});
 c.reset();
 const idle=c.consume();
 assert.equal(idle.attackHeld,false);
 assert.equal(idle.attackPressed,false);
 assert.equal(idle.guardPressed,false);
 assert.equal(idle.u,0);
 assert.equal(idle.keys.size,0);
 assert.equal(c.pointer,null);
});

test('idle to run hops once and small speed changes do not retrigger it',()=>{
 const move=createMotion({});
 for(let i=0;i<8;i++)move(1/60,0);
 const launch=move(1/60,1);
 assert.ok(launch.pose.lift>0);
 for(let i=0;i<24;i++)move(1/60,1);
 assert.equal(move(1/60,0.92).pose.lift,0);
 assert.equal(move(1/60,1).pose.lift,0);
});

test('easing into a walk stays grounded',()=>{
 const move=createMotion({});
 for(let i=0;i<6;i++){
  const step=move(1/60,0.5,true);
  assert.equal(step.pose.lift,0);
 }
});

test('a north or south strike stays in a three-quarter view',()=>{
 const north=strikeYaw(0,-1);
 const south=strikeYaw(0.1,1);
 const east=strikeYaw(1,0);
 assert.ok(Math.abs(Math.abs(north)-180)>30);
 assert.ok(Math.abs(Math.abs(north)-90)<20);
 assert.ok(Math.abs(south)>30);
 assert.ok(Math.abs(east+90)<1);
});

test('a step turns the drawing even when simulation facing stays put',()=>{
 const east=lookFromStep({x:10,y:10},{x:14,y:10},{x:0,y:-1});
 assert.ok(east.x>0.9);
 assert.ok(Math.abs(east.y)<0.1);
 const held=lookFromStep({x:14,y:10},{x:14.05,y:10},east);
 assert.equal(held,east);
});
