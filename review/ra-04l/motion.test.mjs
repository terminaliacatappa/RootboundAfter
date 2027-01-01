import test from 'node:test';
import assert from 'node:assert/strict';
import {createMotion} from './park.mjs';

test('a sprint from rest launches once and lands in a run after 320 ms',()=>{
  const move=createMotion({});
  let step;
  for(let i=0;i<4;i++)step=move(.04,1);
  assert.equal(step.velocity,156);
  assert.equal(step.pose.lift,.16);
  assert.equal(step.pose.hopWeight,1);
  for(let i=0;i<10;i++)step=move(.04,1);
  assert.equal(step.pose.lift,0);
  assert.ok(step.pose.runWeight>.99);
  move(.04,0);
  assert.equal(move(.04,1).pose.lift,0);
  for(let i=0;i<7;i++)move(.04,0);
  assert.ok(move(.04,1).pose.lift>0);
});

test('a fast thumb sweep through walking speed launches',()=>{
  const move=createMotion({});
  for(const speed of [.15,.4,.6])assert.equal(move(.04,speed,true).pose.lift,0);
  assert.ok(move(.04,.9,true).pose.lift>0);
});

test('a sustained walk accelerates into a grounded sprint',()=>{
  const move=createMotion({});
  for(let i=0;i<6;i++){
    const step=move(.04,.68,true);
    assert.equal(step.velocity,84);
    assert.equal(step.pose.lift,0);
  }
  assert.equal(move(.04,1,true).pose.lift,0);
});
