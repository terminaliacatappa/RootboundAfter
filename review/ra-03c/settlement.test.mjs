import test from 'node:test';
import assert from 'node:assert/strict';
import { settleResult, RECEIPT_LIMIT } from './settlement.mjs';

// ---------- fixtures ----------

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze(v[k]);
  }
  return v;
}

const KEY = (run = 'exp-1', step = 0, branch = 0) => `${run}:s${step}:b${branch}`;

// opts: steps (route length), step, branch, branches, outcome, terminal, attempt, seq, bag, party, resultParty, partyEntry
function makeSave(opts = {}) {
  const {
    steps = 1, step = 0, branch = 0, branches = 1, outcome = 'victory', attempt = 1, seq = 5,
    bag = { wood: 8, seed: 5 },
    party = [{ id: 'hero', hp: 30, maxHp: 36 }],
    resultParty = [{ slot: 0, residentId: 'hero', hp: outcome === 'defeat' ? 0 : 21, focus: 2, down: outcome === 'defeat' }],
    partyEntry = party.filter((m) => m.hp > 0).map((m, i) => ({ slot: i, residentId: m.id, hp: m.hp })),
    wallet = { wood: 3, fibre: 3, seed: 4, shell: 0 },
    receipts = [],
  } = opts;
  const terminal = opts.terminal ?? (outcome === 'defeat' ? true : step === steps - 1);
  const stops = Array.from({ length: steps }, (_, s) =>
    Array.from({ length: branches }, (_, b) => ({ enemies: ['mimosa'], loot: { wood: 3 + s + b, seed: 2 } })));
  const key = KEY('exp-1', step, branch);
  return {
    rev: 10,
    wallet,
    wins: 0,
    count: 1,
    homes: { h1: { owner: 'pigeon-1' } },
    units: {
      'pigeon-1': { kind: 'pigeon', job: 'forager', equipment: ['twig-hat'], cosmetics: ['red-band'] },
      'otter-1': { kind: 'otter', job: 'fisher', equipment: [], cosmetics: [] },
    },
    party: ['hero'],
    report: null,
    extraField: { keep: true },
    settlementReceipts: receipts,
    run: {
      id: 'exp-1', step, branch, pending: true,
      party, bag, bonus: [{ stat: 'atk', value: 1 }], stops,
      battleStart: {
        encounterKey: key, step, branch, attempt,
        initialCheckpointId: `${key}:a${attempt}:c0`,
        enemies: [{ slot: 4, kind: 'mimosa' }],
        partyEntry,
      },
      checkpoint: {
        version: 1, id: `${key}:a${attempt}:c${seq}`, runId: 'exp-1', phase: 'result', seq,
        encounter: { key, step, branch, attempt },
        result: { resultId: `${key}:a${attempt}:r${seq}`, committedAtSeq: seq, outcome, terminal, party: resultParty },
      },
    },
  };
}

function requestFor(save) {
  const r = save.run;
  return { runId: r.id, step: r.step, branch: r.branch, attempt: r.checkpoint.encounter.attempt,
    checkpointId: r.checkpoint.id, resultId: r.checkpoint.result.resultId };
}

function mutate(save, fn) { const s = structuredClone(save); fn(s); return s; }

function expectStatus(save, req, status) {
  const out = settleResult(save, req);
  assert.equal(out.status, status, out.reason);
  if (status !== 'committed') assert.equal(out.save, save, 'non-committed must return the original save');
  return out;
}

// ---------- outcomes ----------

test('provided example: final victory with final encounter loot', () => {
  const save = deepFreeze(makeSave());
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  // bag {wood 8, seed 5} + loot {wood 3, seed 2} = {wood 11, seed 7}
  assert.deepEqual(next.wallet, { wood: 14, fibre: 3, seed: 11, shell: 0 });
  assert.equal(next.wins, 1);
  assert.deepEqual(next.report, { result: 'Clear', loot: { wood: 11, seed: 7 }, steps: 1 });
  assert.equal(next.run, null);
  assert.deepEqual(next.party, ['hero']);
  assert.equal(next.rev, 10);
  assert.equal(next.count, 1);
  assert.deepEqual(next.settlementReceipts, [{ resultId: 'exp-1:s0:b0:a1:r5', runId: 'exp-1',
    encounterKey: 'exp-1:s0:b0', attempt: 1, outcome: 'victory', terminal: true }]);
});

test('final victory on a later step counts all completed steps', () => {
  const save = deepFreeze(makeSave({ steps: 3, step: 2, branches: 2, branch: 1 }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.equal(next.report.steps, 3);
  // loot for step 2 branch 1: wood 6, seed 2
  assert.deepEqual(next.report.loot, { wood: 14, seed: 7 });
});

test('intermediate victory adds selected loot, transfers HP, advances once', () => {
  const save = deepFreeze(makeSave({ steps: 3, step: 0, branches: 2, branch: 1 }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.deepEqual(next.run.bag, { wood: 12, seed: 7 }); // + {wood 4, seed 2}
  assert.equal(next.run.step, 1);
  assert.equal(next.run.pending, false);
  assert.equal(next.run.checkpoint, null);
  assert.equal(next.run.battleStart, null);
  assert.equal(next.run.branch, null);
  assert.deepEqual(next.run.party, [{ id: 'hero', hp: 21, maxHp: 36 }]);
  assert.deepEqual(next.wallet, save.wallet);
  assert.equal(next.wins, 0);
  assert.equal(next.report, null);
  assert.deepEqual(next.run.bonus, [{ stat: 'atk', value: 1 }]);
  assert.equal(next.settlementReceipts.length, 1);
  assert.equal(next.settlementReceipts[0].terminal, false);
});

test('intermediate victory with branch index 0', () => {
  const save = deepFreeze(makeSave({ steps: 2, branches: 2, branch: 0 }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.deepEqual(next.run.bag, { wood: 11, seed: 7 });
});

test('defeat credits 25% rounded down, no loot, no advance, no win', () => {
  const save = deepFreeze(makeSave({ steps: 3, step: 1, outcome: 'defeat', bag: { wood: 8, seed: 5, fibre: 3, shell: 7 } }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  // wood 2, seed 1, fibre 0, shell 1
  assert.deepEqual(next.wallet, { wood: 5, fibre: 3, seed: 5, shell: 1 });
  assert.deepEqual(next.report, { result: 'Defeat', loot: { wood: 2, seed: 1, shell: 1 }, steps: 1 });
  assert.equal(next.wins, 0);
  assert.equal(next.run, null);
  assert.equal(next.settlementReceipts[0].outcome, 'defeat');
});

test('defeat rounding edge values', () => {
  for (const [q, expected] of [[0, 0], [1, 0], [3, 0], [4, 1], [7, 1], [8, 2], [99, 24]]) {
    const save = deepFreeze(makeSave({ outcome: 'defeat', bag: { wood: q }, wallet: {} }));
    const { save: next } = expectStatus(save, requestFor(save), 'committed');
    assert.equal(next.wallet.wood ?? 0, expected, `bag ${q}`);
    assert.deepEqual(next.report.loot, expected ? { wood: expected } : {});
  }
});

test('empty bag: defeat pays nothing, final victory pays only final loot', () => {
  const d = deepFreeze(makeSave({ outcome: 'defeat', bag: {} }));
  const dn = expectStatus(d, requestFor(d), 'committed').save;
  assert.deepEqual(dn.wallet, d.wallet);
  assert.deepEqual(dn.report, { result: 'Defeat', loot: {}, steps: 0 });

  const v = deepFreeze(makeSave({ bag: {} }));
  const vn = expectStatus(v, requestFor(v), 'committed').save;
  assert.deepEqual(vn.report.loot, { wood: 3, seed: 2 });

  const missing = deepFreeze(mutate(makeSave({ outcome: 'defeat' }), (s) => { delete s.run.bag; }));
  expectStatus(missing, requestFor(missing), 'invalid');
});

// ---------- duplicates and staleness ----------

test('duplicate settlement returns already-settled', () => {
  const save = deepFreeze(makeSave({ steps: 2 }));
  const req = requestFor(save);
  const first = expectStatus(save, req, 'committed').save;
  expectStatus(deepFreeze(first), req, 'already-settled');
  const term = deepFreeze(makeSave());
  const t1 = expectStatus(term, requestFor(term), 'committed').save;
  expectStatus(deepFreeze(t1), requestFor(term), 'already-settled');
});

test('JSON round trip then repeated settlement is already-settled', () => {
  for (const opts of [{}, { steps: 2 }, { outcome: 'defeat' }]) {
    const save = deepFreeze(makeSave(opts));
    const req = requestFor(save);
    const next = expectStatus(save, req, 'committed').save;
    const reloaded = JSON.parse(JSON.stringify(next));
    expectStatus(reloaded, JSON.parse(JSON.stringify(req)), 'already-settled');
  }
});

test('stale callback from an earlier state has no effect', () => {
  const oldSave = makeSave({ steps: 3, seq: 5 });
  const staleReq = requestFor(oldSave);
  // Same run moved on to a retry (attempt 2) without settling attempt 1.
  const retried = deepFreeze(makeSave({ steps: 3, attempt: 2, seq: 3 }));
  expectStatus(retried, staleReq, 'stale');
  // Run cleared by something else, no receipt.
  expectStatus(deepFreeze({ ...makeSave(), run: null }), staleReq, 'stale');
  // Different run now active.
  const other = deepFreeze(mutate(makeSave(), (s) => {
    s.run.id = 'exp-2';
    const k = KEY('exp-2'); s.run.battleStart.encounterKey = k; s.run.checkpoint.encounter.key = k;
    s.run.checkpoint.runId = 'exp-2'; s.run.checkpoint.id = `${k}:a1:c5`; s.run.checkpoint.result.resultId = `${k}:a1:r5`;
    s.run.battleStart.initialCheckpointId = `${k}:a1:c0`;
  }));
  expectStatus(other, staleReq, 'stale');
  // Sanity: the other run settles with its own request.
  expectStatus(other, requestFor(other), 'committed');
});

test('run not pending is stale', () => {
  const s = deepFreeze(mutate(makeSave(), (x) => { x.run.pending = false; }));
  expectStatus(s, requestFor(makeSave()), 'stale');
});

test('mismatched run identifiers', () => {
  const save = deepFreeze(makeSave());
  expectStatus(save, { ...requestFor(save), runId: 'exp-9' }, 'stale');
  expectStatus(save, { ...requestFor(save), runId: '' }, 'invalid');
  const badCp = deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.runId = 'exp-9'; }));
  expectStatus(badCp, requestFor(save), 'invalid');
});

test('wrong branch including valid branch index zero', () => {
  const b0 = deepFreeze(makeSave({ branches: 2, branch: 0 }));
  expectStatus(b0, { ...requestFor(b0), branch: 1 }, 'stale');
  const b1 = deepFreeze(makeSave({ branches: 2, branch: 1 }));
  expectStatus(b1, { ...requestFor(b1), branch: 0 }, 'stale');
  expectStatus(b0, { ...requestFor(b0), branch: -1 }, 'invalid');
  expectStatus(b0, { ...requestFor(b0), branch: '0' }, 'invalid');
  // run branch outside route
  const out = deepFreeze(mutate(makeSave({ branches: 1 }), (s) => { s.run.branch = 3; }));
  expectStatus(out, { ...requestFor(makeSave()), branch: 3 }, 'invalid');
  // null branch (already cleared) is malformed for a pending run
  const nul = deepFreeze(mutate(makeSave(), (s) => { s.run.branch = null; }));
  expectStatus(nul, requestFor(makeSave()), 'invalid');
});

test('wrong step', () => {
  const save = deepFreeze(makeSave({ steps: 3, step: 1 }));
  expectStatus(save, { ...requestFor(save), step: 0 }, 'stale');
  expectStatus(save, { ...requestFor(save), step: 2 }, 'stale');
});

test('wrong attempt', () => {
  const save = deepFreeze(makeSave({ attempt: 2 }));
  expectStatus(save, { ...requestFor(save), attempt: 1 }, 'stale');
  expectStatus(save, { ...requestFor(save), attempt: 0 }, 'invalid');
  const boundary = deepFreeze(mutate(makeSave({ attempt: 2 }), (s) => { s.run.battleStart.attempt = 1; }));
  expectStatus(boundary, requestFor(makeSave({ attempt: 2 })), 'invalid');
});

test('wrong checkpoint id or result id', () => {
  const save = deepFreeze(makeSave());
  expectStatus(save, { ...requestFor(save), checkpointId: 'exp-1:s0:b0:a1:c4' }, 'stale');
  expectStatus(save, { ...requestFor(save), resultId: 'exp-1:s0:b0:a1:r4' }, 'stale');
});

test('wrong sequence is invalid', () => {
  const seqOff = deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.seq = 6; }));
  expectStatus(seqOff, requestFor(makeSave()), 'invalid');
  const committed = deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.result.committedAtSeq = 4; }));
  expectStatus(committed, requestFor(makeSave()), 'invalid');
  const resultSeq = deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.result.resultId = 'exp-1:s0:b0:a1:r4'; }));
  expectStatus(resultSeq, { ...requestFor(makeSave()), resultId: 'exp-1:s0:b0:a1:r4' }, 'invalid');
});

test('invalid checkpoint phase, version and shape', () => {
  const base = requestFor(makeSave());
  for (const fn of [
    (s) => { s.run.checkpoint.phase = 'turn'; },
    (s) => { s.run.checkpoint.phase = 'Result'; },
    (s) => { s.run.checkpoint.version = 2; },
    (s) => { s.run.checkpoint.version = '1'; },
    (s) => { s.run.checkpoint = null; },
    (s) => { s.run.checkpoint = []; },
    (s) => { s.run.checkpoint.result = null; },
    (s) => { s.run.checkpoint.encounter.key = 'exp-1:s0:b1'; },
    (s) => { s.run.battleStart = null; },
    (s) => { s.run.battleStart.encounterKey = 'exp-1:s1:b0'; },
  ]) {
    expectStatus(deepFreeze(mutate(makeSave(), fn)), base, 'invalid');
  }
});

test('contradictory outcome and terminal status', () => {
  const base = requestFor(makeSave({ steps: 2 }));
  expectStatus(deepFreeze(makeSave({ steps: 2, terminal: true })), base, 'invalid'); // not final but terminal
  expectStatus(deepFreeze(makeSave({ steps: 1, terminal: false })), requestFor(makeSave()), 'invalid'); // final but not terminal
  expectStatus(deepFreeze(makeSave({ outcome: 'defeat', terminal: false })), requestFor(makeSave()), 'invalid');
  for (const o of ['win', 'Victory', 'retreat', null]) {
    expectStatus(deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.result.outcome = o; })), requestFor(makeSave()), 'invalid');
  }
  expectStatus(deepFreeze(mutate(makeSave(), (s) => { s.run.checkpoint.result.terminal = 'true'; })), requestFor(makeSave()), 'invalid');
});

test('already-settled encounter with a different result id (different attempt)', () => {
  const receipts = [{ resultId: 'exp-1:s0:b0:a1:r5', runId: 'exp-1', encounterKey: 'exp-1:s0:b0', attempt: 1, outcome: 'victory', terminal: false }];
  const save = deepFreeze(makeSave({ steps: 2, attempt: 2, seq: 7, receipts }));
  expectStatus(save, requestFor(save), 'already-settled');
  // A different branch cannot pay the same route step twice.
  const other = [{ ...receipts[0], encounterKey: 'exp-1:s0:b1', resultId: 'exp-1:s0:b1:a1:r5' }];
  const ok = deepFreeze(makeSave({ steps: 2, branches: 2, attempt: 2, seq: 7, receipts: other }));
  expectStatus(ok, requestFor(ok), 'invalid');
});

// ---------- party ----------

test('party HP transfer by resident id, including zero', () => {
  const party = [{ id: 'hero', hp: 30, maxHp: 36 }, { id: 'otter-1', hp: 20, maxHp: 25 }, { id: 'pigeon-1', hp: 10, maxHp: 15 }];
  const resultParty = [
    { slot: 2, residentId: 'pigeon-1', hp: 0, focus: 0, down: true },
    { slot: 0, residentId: 'hero', hp: 5, focus: 1, down: false },
    { slot: 1, residentId: 'otter-1', hp: 25, focus: 3, down: false },
  ];
  const save = deepFreeze(makeSave({ steps: 2, party, resultParty }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.deepEqual(next.run.party, [
    { id: 'hero', hp: 5, maxHp: 36 }, { id: 'otter-1', hp: 25, maxHp: 25 }, { id: 'pigeon-1', hp: 0, maxHp: 15 },
  ]);
});

test('member incapacitated before battle is preserved and stays at 0', () => {
  const party = [{ id: 'hero', hp: 30, maxHp: 36 }, { id: 'otter-1', hp: 0, maxHp: 25 }];
  const save = deepFreeze(makeSave({ steps: 2, party }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.deepEqual(next.run.party[1], { id: 'otter-1', hp: 0, maxHp: 25 });
  // A pre-battle incapacitated member must not appear in combat results.
  const rp = [{ slot: 0, residentId: 'hero', hp: 20, down: false }, { slot: 1, residentId: 'otter-1', hp: 5, down: false }];
  expectStatus(deepFreeze(makeSave({ steps: 2, party, resultParty: rp })), requestFor(save), 'invalid');
});

test('invalid result party data', () => {
  const party = [{ id: 'hero', hp: 30, maxHp: 36 }, { id: 'otter-1', hp: 20, maxHp: 25 }];
  const req = requestFor(makeSave({ steps: 2 }));
  const good = [{ slot: 0, residentId: 'hero', hp: 10, focus: 1, down: false }, { slot: 1, residentId: 'otter-1', hp: 10, focus: 1, down: false }];
  const cases = [
    good.slice(0, 1),                                                             // missing a combatant
    [...good, { slot: 2, residentId: 'stranger', hp: 5, down: false }],           // unknown resident
    [good[0], { ...good[1], residentId: 'hero' }],                                // duplicate
    [good[0], { ...good[1], slot: 0 }],                                           // duplicate slot
    [good[0], { ...good[1], slot: 4 }],                                           // enemy slot
    [good[0], { ...good[1], hp: 26 }],                                            // above maxHp
    [good[0], { ...good[1], hp: -1 }],
    [good[0], { ...good[1], hp: 2.5 }],
    [good[0], { ...good[1], hp: '10' }],
    [good[0], { ...good[1], hp: 0, down: false }],                               // down inconsistent
    [good[0], { ...good[1], down: true }],
    [{ ...good[0], hp: 0, down: true }, { ...good[1], hp: 0, down: true }],       // victory with no survivor
  ];
  for (const rp of cases) expectStatus(deepFreeze(makeSave({ steps: 2, party, resultParty: rp })), req, 'invalid');
  // defeat with a survivor
  expectStatus(deepFreeze(makeSave({ outcome: 'defeat', party, resultParty: good })), requestFor(makeSave()), 'invalid');
});

test('boundary party data conflicting with run.party is invalid', () => {
  const req = requestFor(makeSave());
  expectStatus(deepFreeze(makeSave({ partyEntry: [{ slot: 0, residentId: 'hero', hp: 29 }] })), req, 'invalid');
  expectStatus(deepFreeze(makeSave({ partyEntry: [{ slot: 0, residentId: 'ghost', hp: 30 }] })), req, 'invalid');
  const bad = deepFreeze(mutate(makeSave(), (s) => { s.run.party[0].hp = 40; }));
  expectStatus(bad, req, 'invalid');
});

// ---------- materials ----------

test('invalid material quantities are rejected', () => {
  const req = requestFor(makeSave());
  const badMaps = [{ wood: -1 }, { wood: 1.5 }, { wood: '3' }, { wood: NaN }, { wood: Infinity },
    { wood: null }, { gold: 1 }, { Wood: 1 }, [], null, { wood: Number.MAX_SAFE_INTEGER + 1 }];
  for (const m of badMaps) {
    expectStatus(deepFreeze(makeSave({ bag: m })), req, 'invalid');
    expectStatus(deepFreeze(makeSave({ wallet: m })), req, 'invalid');
    expectStatus(deepFreeze(mutate(makeSave(), (s) => { s.run.stops[0][0].loot = m; })), req, 'invalid');
  }
});

test('arithmetic overflow is rejected without change', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const req = requestFor(makeSave());
  expectStatus(deepFreeze(makeSave({ bag: { wood: max } })), req, 'invalid');                 // bag + loot
  expectStatus(deepFreeze(makeSave({ wallet: { wood: max }, bag: { wood: 1 } })), req, 'invalid'); // wallet + bag
  expectStatus(deepFreeze(mutate(makeSave(), (s) => { s.wins = max; })), req, 'invalid');
  // Defeat credits only 25%, so a large bag is fine but wallet overflow is not.
  const d = deepFreeze(makeSave({ outcome: 'defeat', bag: { wood: max }, wallet: {} }));
  assert.equal(expectStatus(d, requestFor(d), 'committed').save.wallet.wood, Math.floor(max / 4));
  expectStatus(deepFreeze(makeSave({ outcome: 'defeat', bag: { wood: 4 }, wallet: { wood: max } })), requestFor(d), 'invalid');
});

// ---------- preservation ----------

test('pigeon, otter, equipment, cosmetics, jobs, homes and unrelated fields preserved', () => {
  for (const opts of [{}, { steps: 2 }, { outcome: 'defeat' }]) {
    const save = deepFreeze(makeSave(opts));
    const { save: next } = expectStatus(save, requestFor(save), 'committed');
    assert.deepEqual(next.units, save.units);
    assert.deepEqual(next.homes, save.homes);
    assert.deepEqual(next.party, save.party);
    assert.deepEqual(next.extraField, save.extraField);
    assert.equal(next.count, save.count);
    assert.equal(next.rev, save.rev);
    if (next.run) {
      assert.deepEqual(next.run.bonus, save.run.bonus);
      assert.deepEqual(next.run.stops, save.run.stops);
    }
  }
});

// ---------- receipts ----------

test('receipt trimming keeps the most recent 100', () => {
  const receipts = Array.from({ length: RECEIPT_LIMIT }, (_, i) => ({
    resultId: `old-${i}:s0:b0:a1:r1`, runId: `old-${i}`, encounterKey: `old-${i}:s0:b0`, attempt: 1, outcome: 'victory', terminal: true,
  }));
  const save = deepFreeze(makeSave({ receipts }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.equal(next.settlementReceipts.length, RECEIPT_LIMIT);
  assert.equal(next.settlementReceipts[0].runId, 'old-1');
  assert.equal(next.settlementReceipts.at(-1).resultId, 'exp-1:s0:b0:a1:r5');
});

test('receipt trimming protects the active expedition', () => {
  const active = Array.from({ length: 3 }, (_, i) => ({
    resultId: `exp-1:s${i}:b0:a1:r1`, runId: 'exp-1', encounterKey: `exp-1:s${i}:b0`, attempt: 1, outcome: 'victory', terminal: false,
  }));
  const others = Array.from({ length: RECEIPT_LIMIT - 3 }, (_, i) => ({
    resultId: `old-${i}:s0:b0:a1:r1`, runId: `old-${i}`, encounterKey: `old-${i}:s0:b0`, attempt: 1, outcome: 'defeat', terminal: true,
  }));
  const save = deepFreeze(makeSave({ steps: 5, step: 3, receipts: [...active, ...others] }));
  const { save: next } = expectStatus(save, requestFor(save), 'committed');
  assert.equal(next.settlementReceipts.length, RECEIPT_LIMIT);
  const ids = next.settlementReceipts.map((r) => r.resultId);
  for (const r of active) assert.ok(ids.includes(r.resultId));
  assert.ok(!ids.includes('old-0:s0:b0:a1:r1'));
});

test('malformed receipts are invalid, missing receipts list is treated as empty', () => {
  const req = requestFor(makeSave());
  expectStatus(deepFreeze(makeSave({ receipts: 'none' })), req, 'invalid');
  expectStatus(deepFreeze(makeSave({ receipts: [null] })), req, 'invalid');
  expectStatus(deepFreeze(makeSave({ receipts: [{ resultId: 'x' }] })), req, 'invalid');
  const missing = deepFreeze(mutate(makeSave(), (s) => { delete s.settlementReceipts; }));
  assert.equal(expectStatus(missing, req, 'committed').save.settlementReceipts.length, 1);
});

// ---------- purity ----------

test('malformed top-level inputs', () => {
  const req = requestFor(makeSave());
  for (const s of [null, undefined, 1, 'save', [], new Map()]) assert.equal(settleResult(s, req).status, 'invalid');
  const save = deepFreeze(makeSave());
  for (const r of [null, undefined, {}, [], { ...req, attempt: '1' }, { ...req, step: 1.5 }, { ...req, checkpointId: ' ' },
    Object.create({ ...req })]) {
    expectStatus(save, r, 'invalid');
  }
});

test('frozen inputs and input immutability', () => {
  for (const opts of [{}, { steps: 2 }, { outcome: 'defeat' }]) {
    const raw = makeSave(opts);
    const snapshot = JSON.stringify(raw);
    const req = deepFreeze(requestFor(raw));
    const save = deepFreeze(raw);
    const out = settleResult(save, req);
    assert.equal(out.status, 'committed');
    assert.equal(JSON.stringify(save), snapshot);
    assert.notEqual(out.save, save);
    assert.ok(!Object.isFrozen(out.save));
    // No shared mutable references with the input.
    assert.notEqual(out.save.units, save.units);
    assert.notEqual(out.save.wallet, save.wallet);
    if (out.save.run) assert.notEqual(out.save.run.party, save.run.party);
    out.save.units['pigeon-1'].job = 'changed';
    assert.equal(save.units['pigeon-1'].job, 'forager');
  }
});

test('repeated calls on the same input are deterministic', () => {
  const save = deepFreeze(makeSave({ steps: 2 }));
  const req = requestFor(save);
  const first = JSON.stringify(settleResult(save, req));
  for (let i = 0; i < 50; i++) assert.equal(JSON.stringify(settleResult(save, req)), first);
});

for (const [name, damage] of Object.entries({
  'missing loot': r => delete r.stops[0][0].loot,
  'wrong enemy': r => r.battleStart.enemies[0].kind = 'fern',
  'noncombat stop': r => delete r.stops[0][0].enemies,
  'wrong initial checkpoint': r => r.battleStart.initialCheckpointId = 'other',
  'missing living entrant': r => r.party.push({id:'kelp', hp:1, maxHp:40}),
  'swapped slot': r => r.checkpoint.result.party[0].slot = 1,
  'invalid Focus': r => r.checkpoint.result.party[0].focus = 6,
  'empty defeat': r => {
    r.battleStart.partyEntry = [];
    r.checkpoint.result.party = [];
    r.checkpoint.result.outcome = 'defeat';
  },
})) test('rejects ' + name, () => {
  const save = makeSave();
  damage(save.run);
  expectStatus(deepFreeze(save), requestFor(save), 'invalid');
});

test('a previously terminal run cannot pay a later step', () => {
  const save = makeSave({steps:2,step:1,receipts:[{
    runId:'exp-1',encounterKey:'exp-1:s0:b0',attempt:1,
    resultId:'exp-1:s0:b0:a1:r1',outcome:'defeat',terminal:true
  }]});
  expectStatus(save,requestFor(save),'invalid');
});

test('unrelated JSON fields round trip unchanged', () => {
  const save = makeSave();
  save.extraField = JSON.parse('{"__proto__":{"nested":true}}');
  assert.deepEqual(settleResult(save,requestFor(save)).save.extraField,save.extraField);
});
