import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryMode } from './recovery.mjs';

const RUN_ID = 'run-42';
const cp = (overrides = {}) => ({ version: 1, id: 'cp-1', runId: RUN_ID, phase: 'turn', ...overrides });
const pendingRun = (checkpoint, overrides = {}) => ({ id: RUN_ID, pending: true, checkpoint, ...overrides });

test('five outcomes', () => {
  assert.equal(recoveryMode(null), 'idle');
  assert.equal(recoveryMode({ id: RUN_ID, pending: false }), 'route');
  assert.equal(recoveryMode(pendingRun(undefined)), 'retry');
  assert.equal(recoveryMode(pendingRun(cp({ phase: 'turn' }))), 'resume');
  assert.equal(recoveryMode(pendingRun(cp({ phase: 'result' }))), 'settle');
});

test('missing and null runs are idle', () => {
  assert.equal(recoveryMode(), 'idle');
  assert.equal(recoveryMode(undefined), 'idle');
  assert.equal(recoveryMode(null), 'idle');
});

test('runs without pending === true route', () => {
  assert.equal(recoveryMode({ id: RUN_ID }), 'route');
  assert.equal(recoveryMode({}), 'route');
  assert.equal(recoveryMode({ id: RUN_ID, pending: false, checkpoint: cp() }), 'route');
});

test('legacy pending encounters (no checkpoint field) retry', () => {
  assert.equal(recoveryMode({ id: RUN_ID, pending: true }), 'retry');
  assert.equal(recoveryMode({ id: RUN_ID, pending: true, encounter: 'e1', party: ['cat'] }), 'retry');
});

test('missing and malformed checkpoints retry', () => {
  for (const bad of [undefined, null, 0, 1, '', 'cp', true, false, () => {}, Symbol('cp')]) {
    assert.equal(recoveryMode(pendingRun(bad)), 'retry', String(typeof bad));
  }
  assert.equal(recoveryMode(pendingRun({})), 'retry');
  const { id, ...noId } = cp();
  const { runId, ...noRunId } = cp();
  const { phase, ...noPhase } = cp();
  const { version, ...noVersion } = cp();
  for (const c of [noId, noRunId, noPhase, noVersion]) assert.equal(recoveryMode(pendingRun(c)), 'retry');
});

test('incorrect and string versions retry', () => {
  for (const v of [0, 2, -1, 1.5, NaN, Infinity, '1', '1.0', true, null, [1], { v: 1 }]) {
    assert.equal(recoveryMode(pendingRun(cp({ version: v }))), 'retry', String(v));
  }
  assert.equal(recoveryMode(pendingRun(cp({ version: 1.0 }))), 'resume');
});

test('empty and whitespace-only identifiers retry', () => {
  for (const blank of ['', ' ', '   ', '\t', '\n', ' \t\n ']) {
    assert.equal(recoveryMode(pendingRun(cp({ id: blank }))), 'retry');
    assert.equal(recoveryMode({ id: blank, pending: true, checkpoint: cp({ runId: blank }) }), 'retry');
  }
  for (const nonString of [1, null, true, {}, ['cp-1']]) {
    assert.equal(recoveryMode(pendingRun(cp({ id: nonString }))), 'retry');
    assert.equal(recoveryMode(pendingRun(cp({ runId: nonString }))), 'retry');
  }
});

test('mismatched run identifiers retry', () => {
  assert.equal(recoveryMode(pendingRun(cp({ runId: 'run-43' }))), 'retry');
  assert.equal(recoveryMode(pendingRun(cp({ runId: ` ${RUN_ID}` }))), 'retry');
  assert.equal(recoveryMode(pendingRun(cp({ runId: RUN_ID.toUpperCase() }))), 'retry');
  assert.equal(recoveryMode({ pending: true, checkpoint: cp() }), 'retry');
  assert.equal(recoveryMode({ id: 42, pending: true, checkpoint: cp({ runId: '42' }) }), 'retry');
});

test('arrays and non-plain objects retry', () => {
  class Checkpoint { constructor() { Object.assign(this, cp()); } }
  assert.equal(recoveryMode(pendingRun([])), 'retry');
  assert.equal(recoveryMode(pendingRun(Object.assign([], cp()))), 'retry');
  assert.equal(recoveryMode(pendingRun(new Checkpoint())), 'retry');
  assert.equal(recoveryMode(pendingRun(Object.assign(new Map(), cp()))), 'retry');
  assert.equal(recoveryMode(pendingRun(Object.assign(new Date(0), cp()))), 'retry');
  assert.equal(recoveryMode(pendingRun(Object.assign(Object.create(cp()), {}))), 'retry');
  assert.equal(recoveryMode(pendingRun(Object.assign(Object.create(null), cp()))), 'resume');
});

test('unknown phases retry', () => {
  for (const p of ['', 'TURN', 'Result', ' turn', 'turn ', 'battle', 'settle', 'resume', 'toString', '__proto__', 'constructor', null, 1, ['turn']]) {
    assert.equal(recoveryMode(pendingRun(cp({ phase: p }))), 'retry', String(p));
  }
});

test('non-boolean pending values route', () => {
  for (const p of [1, 'true', 'yes', {}, [], [true], new Boolean(true), null, undefined, 0]) {
    assert.equal(recoveryMode({ id: RUN_ID, pending: p, checkpoint: cp() }), 'route', String(p));
  }
});

test('frozen inputs are supported', () => {
  const frozenTurn = Object.freeze(pendingRun(Object.freeze(cp())));
  const frozenResult = Object.freeze(pendingRun(Object.freeze(cp({ phase: 'result' }))));
  assert.equal(recoveryMode(frozenTurn), 'resume');
  assert.equal(recoveryMode(frozenResult), 'settle');
  assert.equal(recoveryMode(Object.freeze({ id: RUN_ID, pending: true })), 'retry');
  assert.equal(recoveryMode(Object.freeze({ id: RUN_ID })), 'route');
});

test('inputs are not mutated', () => {
  const run = pendingRun(cp({ extra: { nested: [1, 2] } }), { party: ['cat', 'pigeon', 'otter'] });
  const before = structuredClone(run);
  const keysBefore = Reflect.ownKeys(run);
  recoveryMode(run);
  assert.deepEqual(run, before);
  assert.deepEqual(Reflect.ownKeys(run), keysBefore);
  const legacy = { id: RUN_ID, pending: true };
  recoveryMode(legacy);
  assert.deepEqual(legacy, { id: RUN_ID, pending: true });
  assert.equal(Object.hasOwn(legacy, 'checkpoint'), false);
});

test('repeated calls are consistent', () => {
  const inputs = [null, { id: RUN_ID }, { id: RUN_ID, pending: true }, pendingRun(cp()), pendingRun(cp({ phase: 'result' }))];
  const first = inputs.map(recoveryMode);
  assert.deepEqual(first, ['idle', 'route', 'retry', 'resume', 'settle']);
  for (let i = 0; i < 100; i++) assert.deepEqual(inputs.map((x) => recoveryMode(x)), first);
});
