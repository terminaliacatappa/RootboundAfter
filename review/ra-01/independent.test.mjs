import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryMode } from './recovery.mjs';

test('legacy camp snapshot without run ID survives retry', () => {
  const run = {step:4, pending:true, bag:{wood:8, seed:5}, bonus:[],
    party:['hero','guava','kelp'].map(id => ({id,hp:11}))};
  const save = JSON.stringify(run);
  assert.equal(recoveryMode(run), 'retry');
  assert.equal(JSON.stringify(run), save);
});

test('JSON round trip preserves exact identity and pending precedence', () => {
  for (const pending of [true,false,'true']) {
    for (const runId of [' r ', 'r', 'r ', null]) {
      for (const [phase,mode] of [['turn','resume'],['result','settle'],[['result'],'retry']]) {
        const run = {id:' r ',pending,checkpoint:{version:1,id:'c',runId,phase}};
        const expected = pending !== true ? 'route' : runId === run.id ? mode : 'retry';
        assert.equal(recoveryMode(JSON.parse(JSON.stringify(run))),expected);
      }
    }
  }
});

test('blank Unicode IDs cannot authorize settlement', () => {
  const checkpoint = {version:1,id:'\u00a0\u3000',runId:'r',phase:'result'};
  assert.equal(recoveryMode({id:'r',pending:true,checkpoint}),'retry');
});
