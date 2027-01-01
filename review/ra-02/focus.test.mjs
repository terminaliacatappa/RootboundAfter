import test from 'node:test';
import assert from 'node:assert/strict';
import { nextFocus } from './focus.mjs';

const VALID = [0, 1, 2, 3, 4, 5];

test('specified examples', () => {
  assert.equal(nextFocus(0, 'strike'), 1);
  assert.equal(nextFocus(4, 'guard'), 5);
  assert.equal(nextFocus(5, 'strike'), 5);
  assert.equal(nextFocus(2, 'skill', 2), 0);
  assert.equal(nextFocus(5, 'skill', 3), 2);
  assert.equal(nextFocus(3, 'item'), 3);
});

test('specified RangeError examples', () => {
  assert.throws(() => nextFocus(1, 'skill', 2), RangeError);
  assert.throws(() => nextFocus(3, 'skill'), RangeError);
  assert.throws(() => nextFocus(5, 'skill', 4), RangeError);
  assert.throws(() => nextFocus(2, 'guard', 1), RangeError);
  assert.throws(() => nextFocus(-1, 'strike'), RangeError);
  assert.throws(() => nextFocus(6, 'strike'), RangeError);
  assert.throws(() => nextFocus(2, 'unknown'), RangeError);
});

test('strike and guard gain 1 from every starting value, capped at 5', () => {
  for (const f of VALID) {
    for (const action of ['strike', 'guard']) {
      assert.equal(nextFocus(f, action), Math.min(f + 1, 5));
      assert.equal(nextFocus(f, action, 0), Math.min(f + 1, 5));
    }
  }
});

test('item leaves Focus unchanged from every starting value', () => {
  for (const f of VALID) {
    assert.equal(nextFocus(f, 'item'), f);
    assert.equal(nextFocus(f, 'item', 0), f);
  }
});

test('skill spends each cost 1-3 when affordable, throws when not', () => {
  for (const f of VALID) {
    for (const c of [1, 2, 3]) {
      if (c <= f) assert.equal(nextFocus(f, 'skill', c), f - c);
      else assert.throws(() => nextFocus(f, 'skill', c), RangeError);
    }
  }
});

test('results are integers within 0-5', () => {
  for (const f of VALID) {
    for (const [a, c] of [['strike', 0], ['guard', 0], ['item', 0], ['skill', 1], ['skill', 2], ['skill', 3]]) {
      if (a === 'skill' && c > f) continue;
      const r = nextFocus(f, a, c);
      assert.ok(Number.isInteger(r) && r >= 0 && r <= 5, `${f} ${a} ${c} -> ${r}`);
    }
  }
});

test('boundaries', () => {
  assert.equal(nextFocus(5, 'guard'), 5);
  assert.equal(nextFocus(0, 'item'), 0);
  assert.equal(nextFocus(1, 'skill', 1), 0);
  assert.equal(nextFocus(3, 'skill', 3), 0);
  assert.throws(() => nextFocus(0, 'skill', 1), RangeError);
});

test('insufficient Focus throws', () => {
  assert.throws(() => nextFocus(0, 'skill', 1), /Insufficient/);
  assert.throws(() => nextFocus(1, 'skill', 3), /Insufficient/);
  assert.throws(() => nextFocus(2, 'skill', 3), /Insufficient/);
});

test('invalid actions throw', () => {
  for (const a of ['Strike', 'GUARD', 'Skill', 'ITEM', ' strike', 'strike ', '', 'attack', 'ultimate',
    'toString', '__proto__', 'constructor', undefined, null, 0, 1, true, ['strike'], { action: 'strike' }, Symbol('strike'),
    new String('strike')]) {
    assert.throws(() => nextFocus(2, a), RangeError, String(typeof a));
  }
});

test('invalid current Focus throws', () => {
  for (const f of [-1, 6, 100, -0.5, 0.5, 2.5, 4.999, NaN, Infinity, -Infinity, '0', '3', '', true, false,
    null, undefined, [], [3], {}, 3n, new Number(3), Symbol('3')]) {
    assert.throws(() => nextFocus(f, 'strike'), RangeError, String(typeof f));
  }
});

test('invalid costs throw', () => {
  for (const c of [0, -1, 4, 10, 1.5, 2.000001, NaN, Infinity, -Infinity, '1', '2', true, false, null, [], [2], {}, 2n, new Number(2)]) {
    assert.throws(() => nextFocus(5, 'skill', c), RangeError, String(typeof c));
  }
});

test('nonzero or invalid costs on strike, guard and item throw', () => {
  for (const a of ['strike', 'guard', 'item']) {
    for (const c of [1, 2, 3, -1, 0.5, NaN, Infinity, '0', false, null, [0]]) {
      assert.throws(() => nextFocus(2, a, c), RangeError, `${a} ${String(c)}`);
    }
  }
});

test('-0 is treated as 0', () => {
  assert.equal(nextFocus(-0, 'strike'), 1);
  assert.equal(nextFocus(2, 'item', -0), 2);
});

test('repeated calls are deterministic', () => {
  const cases = [[0, 'strike', 0], [4, 'guard', 0], [5, 'skill', 3], [3, 'item', 0]];
  const first = cases.map((c) => nextFocus(...c));
  for (let i = 0; i < 100; i++) assert.deepEqual(cases.map((c) => nextFocus(...c)), first);
});

test('two characters alternating keep independent Focus', () => {
  let cat = 0;
  let otter = 3;
  const turns = [
    ['cat', 'strike', 0], ['otter', 'skill', 2], ['cat', 'guard', 0], ['otter', 'strike', 0],
    ['cat', 'skill', 2], ['otter', 'item', 0], ['cat', 'strike', 0], ['otter', 'guard', 0],
  ];
  const history = [];
  for (const [who, action, cost] of turns) {
    if (who === 'cat') cat = nextFocus(cat, action, cost);
    else otter = nextFocus(otter, action, cost);
    history.push([cat, otter]);
  }
  assert.deepEqual(history, [[1, 3], [1, 1], [2, 1], [2, 2], [0, 2], [0, 2], [1, 2], [1, 3]]);
});

test('four-character party: only the acting character changes', () => {
  const party = Object.freeze([
    Object.freeze({ name: 'cat', focus: 0 }),
    Object.freeze({ name: 'pigeon', focus: 2 }),
    Object.freeze({ name: 'otter', focus: 5 }),
    Object.freeze({ name: 'fourth', focus: 3 }),
  ]);
  const act = (members, index, action, cost = 0) =>
    members.map((m, i) => (i === index ? { ...m, focus: nextFocus(m.focus, action, cost) } : m));

  const before = party.map((m) => m.focus);
  const moves = [[0, 'strike'], [1, 'skill', 2], [2, 'guard'], [3, 'item'], [2, 'skill', 3]];
  let state = party;
  for (const [index, action, cost] of moves) {
    const prev = state;
    state = act(prev, index, action, cost);
    state.forEach((m, i) => {
      if (i !== index) assert.equal(m, prev[i], `member ${i} should be untouched`);
    });
  }
  assert.deepEqual(state.map((m) => m.focus), [1, 0, 2, 3]);
  assert.deepEqual(party.map((m) => m.focus), before);
});
