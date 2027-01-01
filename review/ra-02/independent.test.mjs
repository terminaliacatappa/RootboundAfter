import test from 'node:test';
import assert from 'node:assert/strict';
import {nextFocus} from './focus.mjs';

test('invalid arguments never trigger object conversion', () => {
  let calls = 0;
  for (const bad of [{toString:null}, Object.create(null), {toString(){ calls++; return 'strike'; }}]) {
    for (const args of [[bad,'strike'],[2,bad],[2,'skill',bad]]) {
      assert.throws(() => nextFocus(...args),RangeError);
    }
  }
  assert.equal(calls,0);
});

test('undefined costs default to zero', () => {
  assert.equal(nextFocus(3,'item',undefined),3);
  assert.throws(() => nextFocus(3,'skill',undefined),RangeError);
});

test('all 216 valid two-action combinations including unaffordable skills', () => {
  const moves = [['strike',0,1],['guard',0,1],['item',0,0],['skill',1,-1],['skill',2,-2],['skill',3,-3]];
  for (let start=0; start<=5; start++) for (const first of moves) for (const second of moves) {
    let value = start;
    for (const [action,cost,delta] of [first,second]) {
      const expected = Math.min(5,value+delta);
      if (expected < 0) assert.throws(() => nextFocus(value,action,cost),RangeError);
      else {
        value = nextFocus(value,action,cost);
        assert.equal(value,expected);
      }
    }
  }
});
