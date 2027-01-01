import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCheckpoint } from './checkpoint.mjs';

// ---------------------------------------------------------------------------
// Fixtures. Enemy stats mirror the `enemies` table in battle.js at commit
// d4e9307 ([name, hp, attack, defense, speed, move]); test data only.
// ---------------------------------------------------------------------------

const ENEMY_DEFS = Object.freeze({
  mimosa: { maxHp: 16, atk: 7, def: 0, speed: 17 },
  pandan: { maxHp: 27, atk: 8, def: 3, speed: 10 },
  pitcher: { maxHp: 25, atk: 8, def: 1, speed: 13 },
  fern: { maxHp: 21, atk: 6, def: 1, speed: 15 },
  banyan: { maxHp: 90, atk: 13, def: 2, speed: 13 },
});
const OPTS = Object.freeze({ enemyDefinitions: ENEMY_DEFS });

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) deepFreeze(v[k]); }
  return v;
}
const clone = (v) => structuredClone(v);
const mutate = (save, fn) => { const s = clone(save); fn(s); return s; };

function baseParty() {
  return [
    { id: 'hero', species: 'cat', hp: 30, maxHp: 36, attack: 10, defense: 2, speed: 14 },
    { id: 'pigeon-1', species: 'pigeon', hp: 20, maxHp: 24, attack: 6, defense: 1, speed: 15 },
    { id: 'otter-1', species: 'otter', hp: 0, maxHp: 28, attack: 9, defense: 3, speed: 11 }, // down before battle
  ];
}

function baseStops() {
  return [
    [{ name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 3, wood: 2, shell: 1 } },
     { name: 'Sea wall', enemies: ['pandan', 'mimosa'], loot: { seed: 2, fibre: 3, shell: 1 } }],
    [{ name: 'Sandbar', loot: { shell: 2, seed: 2 } },
     { name: 'Wild figs', heal: 0.35, boost: 'speed', amount: 2, loot: { seed: 2, shell: 1 } }],
    [{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 3, fibre: 3, seed: 5, shell: 3 } }],
  ];
}

// Independent test-side re-implementation of battle.js order() for one actor.
function expectedActor(cs) {
  return cs.filter((c) => c.hp > 0).map((c) => ({ c, t: c.nextAt }))
    .sort((a, b) => a.t - b.t || b.c.speed - a.c.speed || a.c.slot - b.c.slot)[0].c.slot;
}
function acc(speed, turns) { let t = 100 / speed; for (let i = 0; i < turns; i++) t += 100 / speed; return t; }

// Build a modern pending run at a battle stop with a turn checkpoint.
// o: { party, step, branch, attempt, turns: {slot:n}, hp: {slot:v}, guard: {slot:true}, focus: {slot:v}, lastAction }
function makeTurnSave(o = {}) {
  const party = o.party ?? baseParty();
  const stops = o.stops ?? baseStops();
  const step = o.step ?? 0, branch = o.branch ?? 0, attempt = o.attempt ?? 1;
  const runId = 'exp-1';
  const key = `${runId}:s${step}:b${branch}`;
  const entrants = party.filter((m) => m.hp > 0);
  const kinds = stops[step][branch].enemies;
  const turns = o.turns ?? {}, hp = o.hp ?? {}, guard = o.guard ?? {}, focus = o.focus ?? {};
  const combatants = [
    ...entrants.map((m, i) => ({
      slot: i, side: 'party', residentId: m.id, hp: hp[i] ?? m.hp, maxHp: m.maxHp, atk: m.attack, def: m.defense,
      speed: m.speed, focus: focus[i] ?? 2, down: (hp[i] ?? m.hp) === 0, guard: !!guard[i],
      turnsTaken: turns[i] ?? 0, nextAt: acc(m.speed, turns[i] ?? 0),
    })),
    ...kinds.map((k, i) => {
      const d = ENEMY_DEFS[k], s = 4 + i, h = hp[s] ?? d.maxHp;
      return { slot: s, side: 'enemy', kind: k, hp: h, maxHp: d.maxHp, atk: d.atk, def: d.def, speed: d.speed,
        down: h === 0, guard: !!guard[s], turnsTaken: turns[s] ?? 0, nextAt: acc(d.speed, turns[s] ?? 0) };
    }),
  ];
  const seq = combatants.reduce((n, c) => n + c.turnsTaken, 0);
  return {
    rev: 7,
    wallet: { wood: 3, fibre: 3, seed: 4, shell: 0 },
    units: {
      'pigeon-1': { kind: 'pigeon', job: null, equipment: 'twig-hat', cosmetic: 'red-band', level: 2 },
      'otter-1': { kind: 'otter', job: 'fisher', equipment: null, cosmetic: null, level: 1 },
    },
    homes: { nest: 1 },
    party: ['hero', 'pigeon-1', 'otter-1'],
    wins: 0,
    count: 1,
    settlementReceipts: o.receipts ?? [],
    run: {
      id: runId, step, branch, pending: true, party, bag: o.bag ?? { seed: 2 }, bonus: [], stops,
      battleStart: {
        encounterKey: key, step, branch, attempt, initialCheckpointId: `${key}:a${attempt}:c0`,
        enemies: kinds.map((kind, i) => ({ slot: 4 + i, kind })),
        partyEntry: entrants.map((m, i) => ({ slot: i, residentId: m.id, hp: m.hp })),
      },
      checkpoint: {
        version: 1, id: `${key}:a${attempt}:c${seq}`, runId, phase: 'turn', seq,
        encounter: { key, step, branch, attempt },
        actorSlot: expectedActor(combatants),
        combatants,
        lastAction: o.lastAction !== undefined ? o.lastAction
          : (seq === 0 ? null : { seq, actorSlot: 0, action: 'strike', targets: [4], events: [] }),
      },
    },
  };
}

// Turn save converted to a result checkpoint at the next seq.
function makeResultSave(o = {}) {
  const outcome = o.outcome ?? 'victory';
  const s = makeTurnSave({ ...o, turns: o.turns ?? { 0: 2, 1: 2, 4: 1 } });
  const cp = s.run.checkpoint;
  const key = cp.encounter.key, attempt = cp.encounter.attempt;
  const seq = cp.seq;
  const isFinal = s.run.step === s.run.stops.length - 1;
  const entrants = s.run.party.filter((m) => m.hp > 0);
  const party = entrants.map((m, i) => {
    const h = o.resultHp?.[i] ?? (outcome === 'defeat' ? 0 : Math.max(1, m.hp - 5));
    return { slot: i, residentId: m.id, hp: h, focus: 3, down: h === 0 };
  });
  s.run.checkpoint = {
    version: 1, id: `${key}:a${attempt}:c${seq}`, runId: 'exp-1', phase: 'result', seq,
    encounter: cp.encounter,
    result: {
      resultId: `${key}:a${attempt}:r${seq}`, committedAtSeq: seq, outcome,
      terminal: o.terminal ?? (outcome === 'defeat' ? true : isFinal), party,
    },
    lastAction: cp.lastAction,
  };
  if (o.withCombatants) {
    s.run.checkpoint.combatants = cp.combatants.map((c) => {
      if (c.side === 'party') { const p = party[c.slot]; return { ...c, hp: p.hp, focus: p.focus, down: p.down }; }
      return outcome === 'victory' ? { ...c, hp: 0, down: true } : c;
    });
  }
  return s;
}

function expectMode(save, mode, reason, opts = OPTS) {
  const out = validateCheckpoint(save, opts);
  assert.equal(out.mode, mode, `expected ${mode}, got ${out.mode} (${out.reason})`);
  assert.equal(out.valid, ['idle', 'route', 'resume', 'settle'].includes(mode));
  if (out.valid) assert.equal(out.reason, null);
  else assert.equal(typeof out.reason, 'string');
  if (reason) assert.equal(out.reason, reason);
  return out;
}

// ---------------------------------------------------------------------------
// Basic states
// ---------------------------------------------------------------------------

test('idle: missing or null run', () => {
  expectMode(deepFreeze({ wallet: {}, units: {} }), 'idle');
  expectMode(deepFreeze({ wallet: {}, run: null }), 'idle');
});

test('route: active expedition without pending combat', () => {
  const s = mutate(makeTurnSave(), (x) => { x.run.pending = false; x.run.checkpoint = null; x.run.battleStart = null; x.run.branch = null; });
  expectMode(deepFreeze(s), 'route');
  // Legacy non-pending run with pigeon and otter residents.
  const legacy = mutate(s, (x) => { delete x.run.id; delete x.run.branch; delete x.run.checkpoint; delete x.run.battleStart; delete x.settlementReceipts; });
  expectMode(deepFreeze(legacy), 'route');
});

test('valid legacy pending encounter retries', () => {
  const s = mutate(makeTurnSave(), (x) => {
    delete x.run.id; delete x.run.branch; delete x.run.checkpoint; delete x.run.battleStart; delete x.settlementReceipts;
  });
  expectMode(deepFreeze(s), 'retry', 'legacy-pending-encounter');
});

test('legacy run carrying modern data or no battle is blocked', () => {
  const withCp = mutate(makeTurnSave(), (x) => { delete x.run.id; });
  expectMode(deepFreeze(withCp), 'blocked', 'legacy-run-with-modern-data');
  const noBattle = mutate(makeTurnSave(), (x) => {
    delete x.run.id; delete x.run.checkpoint; delete x.run.battleStart; x.run.step = 1;
  });
  expectMode(deepFreeze(noBattle), 'blocked', 'legacy-pending-without-battle');
});

test('valid initial checkpoint resumes', () => {
  const s = makeTurnSave();
  assert.equal(s.run.checkpoint.id, s.run.battleStart.initialCheckpointId);
  expectMode(deepFreeze(s), 'resume');
  expectMode(deepFreeze(makeTurnSave({ branch: 1 })), 'resume'); // two enemies, branch 1
});

test('valid mid-battle checkpoint resumes, with and without enemy definitions', () => {
  const s = deepFreeze(makeTurnSave({ turns: { 0: 3, 1: 2, 4: 4 }, hp: { 0: 12, 4: 5 }, focus: { 0: 5, 1: 0 } }));
  expectMode(s, 'resume');
  expectMode(s, 'resume', null, {});
  assert.equal(validateCheckpoint(s).mode, 'resume');
});

test('valid intermediate victory, final victory and defeat settle', () => {
  expectMode(deepFreeze(makeResultSave()), 'settle');
  expectMode(deepFreeze(makeResultSave({ withCombatants: true })), 'settle');
  expectMode(deepFreeze(makeResultSave({ step: 2, turns: { 0: 4, 1: 4, 4: 3 } })), 'settle');
  expectMode(deepFreeze(makeResultSave({ step: 2, withCombatants: true, turns: { 0: 4, 1: 4, 4: 3 } })), 'settle');
  expectMode(deepFreeze(makeResultSave({ outcome: 'defeat' })), 'settle');
  expectMode(deepFreeze(makeResultSave({ outcome: 'defeat', withCombatants: true })), 'settle');
});

// ---------------------------------------------------------------------------
// Future versions and save protection
// ---------------------------------------------------------------------------

test('future checkpoint versions are never downgraded', () => {
  for (const v of [2, 3, 1.5, 99, Infinity]) {
    expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint.version = v; })), 'future', 'checkpoint-version-unsupported');
  }
  // Even when not pending, or when the rest of the checkpoint is unrecognisable.
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.pending = false; x.run.checkpoint = { version: 2 }; })), 'future');
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint = { version: 2, anything: true }; x.run.battleStart = null; })), 'future');
  // String or lower versions are damage, not future.
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint.version = '2'; })), 'retry', 'checkpoint-envelope-invalid');
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint.version = 0; })), 'retry');
});

test('malformed save roots are blocked without throwing', () => {
  for (const s of [null, undefined, 0, 'save', true, [], [makeTurnSave()], new Date(0)]) {
    const out = validateCheckpoint(s);
    assert.deepEqual(out, { valid: false, mode: 'blocked', reason: 'save-malformed' });
  }
  for (const run of [0, 'run', true, [], [{}]]) {
    expectMode(deepFreeze({ run }), 'blocked', 'run-malformed');
  }
  expectMode(makeTurnSave(), 'blocked', 'options-malformed', 'opts');
});

test('malformed JSON-compatible values never throw', () => {
  const junk = [null, 0, -1, 1.5, '', ' ', 'x', true, false, [], [null], {}, { a: 1 }];
  const paths = [
    (s, v) => { s.run.step = v; }, (s, v) => { s.run.branch = v; }, (s, v) => { s.run.party = v; },
    (s, v) => { s.run.party[0] = v; }, (s, v) => { s.run.stops = v; }, (s, v) => { s.run.stops[0] = v; },
    (s, v) => { s.run.battleStart = v; }, (s, v) => { s.run.battleStart.enemies = v; },
    (s, v) => { s.run.battleStart.partyEntry = v; }, (s, v) => { s.run.checkpoint.combatants = v; },
    (s, v) => { s.run.checkpoint.combatants[0] = v; }, (s, v) => { s.run.checkpoint.encounter = v; },
    (s, v) => { s.run.checkpoint.result = v; }, (s, v) => { s.settlementReceipts = v; },
    (s, v) => { s.run.bag = v; }, (s, v) => { s.run.id = v; }, (s, v) => { s.run.checkpoint.seq = v; },
  ];
  for (const p of paths) {
    for (const v of junk) {
      for (const base of [makeTurnSave({ turns: { 0: 1, 4: 1 } }), makeResultSave()]) {
        let s;
        try { s = deepFreeze(mutate(base, (x) => p(x, v))); } catch { continue; } // path absent in this fixture
        const out = validateCheckpoint(s, OPTS);
        assert.ok(['idle', 'route', 'retry', 'resume', 'settle', 'blocked', 'future'].includes(out.mode));
        assert.equal(out.valid, ['idle', 'route', 'resume', 'settle'].includes(out.mode));
        assert.notEqual(out.reason, 'validator-error', `validator-error for ${p} ${JSON.stringify(v)}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Boundary and recovery safety
// ---------------------------------------------------------------------------

test('missing and corrupt boundaries are blocked', () => {
  const cases = [
    [(x) => { x.run.battleStart = null; }, 'boundary-missing'],
    [(x) => { delete x.run.battleStart; }, 'boundary-missing'],
    [(x) => { x.run.battleStart = []; }, 'boundary-malformed'],
    [(x) => { x.run.battleStart.encounterKey = 'exp-1:s0:b1'; }, 'boundary-identity-mismatch'],
    [(x) => { x.run.battleStart.step = 1; }, 'boundary-identity-mismatch'],
    [(x) => { x.run.battleStart.branch = 1; }, 'boundary-identity-mismatch'],
    [(x) => { x.run.battleStart.attempt = 0; }, 'boundary-attempt-invalid'],
    [(x) => { x.run.battleStart.attempt = '1'; }, 'boundary-attempt-invalid'],
    [(x) => { x.run.battleStart.initialCheckpointId = 'exp-1:s0:b0:a1:c1'; }, 'boundary-initial-id-mismatch'],
    [(x) => { x.run.battleStart.enemies = []; }, 'boundary-enemies-mismatch'],
    [(x) => { x.run.battleStart.enemies[0].kind = 'pandan'; }, 'boundary-enemies-mismatch'],
    [(x) => { x.run.battleStart.enemies[0].slot = 5; }, 'boundary-enemies-mismatch'],
    [(x) => { x.run.battleStart.partyEntry[0].hp = 29; }, 'boundary-party-mismatch'],
    [(x) => { x.run.battleStart.partyEntry.reverse(); }, 'boundary-party-mismatch'],
    [(x) => { x.run.battleStart.partyEntry.push({ slot: 2, residentId: 'otter-1', hp: 0 }); }, 'boundary-party-mismatch'],
    [(x) => { x.run.battleStart.partyEntry.pop(); }, 'boundary-party-mismatch'],
  ];
  for (const [fn, reason] of cases) expectMode(deepFreeze(mutate(makeTurnSave(), fn)), 'blocked', reason);
});

test('damaged checkpoint: retry with verified boundary, blocked with compromised boundary', () => {
  const damage = (x) => { x.run.checkpoint.combatants[0].hp = 999; };
  const damaged = deepFreeze(mutate(makeTurnSave({ turns: { 0: 1, 4: 1 } }), damage));
  expectMode(damaged, 'retry', 'combatant-hp-invalid');
  const compromised = deepFreeze(mutate(damaged, (x) => { x.run.battleStart.partyEntry[0].hp = 1; }));
  expectMode(compromised, 'blocked', 'boundary-party-mismatch');
  // Same for a broken envelope.
  const env = deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint.phase = 'fight'; }));
  expectMode(env, 'retry', 'checkpoint-envelope-invalid');
  expectMode(deepFreeze(mutate(env, (x) => { x.run.battleStart = null; })), 'blocked', 'boundary-missing');
});

test('retry classification does not modify the save', () => {
  const raw = mutate(makeTurnSave(), (x) => { x.run.checkpoint = null; });
  const before = JSON.stringify(raw);
  expectMode(deepFreeze(raw), 'retry', 'checkpoint-envelope-invalid');
  assert.equal(JSON.stringify(raw), before);
  assert.equal(raw.run.battleStart.attempt, 1);
});

test('untrusted expedition snapshot is blocked', () => {
  const cases = [
    [(x) => { x.run.party = []; }, 'run-party-size-invalid'],
    [(x) => { x.run.party.push(...baseParty().slice(0, 2).map((m) => ({ ...m, id: m.id + '-b' }))); }, 'run-party-size-invalid'],
    [(x) => { x.run.party[1].id = 'hero'; }, 'run-party-duplicate'],
    [(x) => { x.run.party[0].hp = 40; }, 'run-party-hp-invalid'],
    [(x) => { x.run.party[0].maxHp = 0; }, 'run-party-hp-invalid'],
    [(x) => { x.run.party[0].speed = 0; }, 'run-party-stats-invalid'],
    [(x) => { x.run.party[0].attack = NaN; }, 'run-party-stats-invalid'],
    [(x) => { x.run.step = 3; }, 'run-step-out-of-route'],
    [(x) => { x.run.step = -1; }, 'run-step-invalid'],
    [(x) => { x.run.stops[0][0].enemies = []; }, 'run-stop-enemies-invalid'],
    [(x) => { x.run.stops[0][0].loot = { gold: 1 }; }, 'run-stop-loot-invalid'],
    [(x) => { x.run.bag = { seed: -1 }; }, 'run-bag-invalid'],
    [(x) => { x.run.bonus = 'none'; }, 'run-bonus-invalid'],
    [(x) => { for (const m of x.run.party) m.hp = 0; }, 'run-no-living-entrants'],
  ];
  for (const [fn, reason] of cases) expectMode(deepFreeze(mutate(makeTurnSave(), fn)), 'blocked', reason);
});

// ---------------------------------------------------------------------------
// Encounter identity
// ---------------------------------------------------------------------------

test('mismatched encounter identities', () => {
  const s = makeTurnSave({ turns: { 0: 1, 4: 1 } });
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.runId = 'exp-2'; })), 'retry', 'checkpoint-envelope-invalid');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.encounter.key = 'exp-1:s0:b1'; })), 'retry', 'encounter-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.encounter.step = 1; })), 'retry', 'encounter-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.encounter.attempt = 2; })), 'retry', 'attempt-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.id = 'exp-1:s0:b0:a1:c9'; })), 'retry', 'checkpoint-id-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.seq = 3; x.run.checkpoint.id = 'exp-1:s0:b0:a1:c3'; x.run.checkpoint.lastAction.seq = 3; })), 'retry', 'combatant-turns-seq-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.seq = -1; })), 'retry', 'seq-invalid');
  // A later attempt is valid when boundary and checkpoint agree.
  expectMode(deepFreeze(makeTurnSave({ attempt: 3, turns: { 0: 1, 4: 1 } })), 'resume');
  // Initial checkpoint id must equal the boundary's.
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.run.checkpoint.lastAction = { seq: 0 }; })), 'retry', 'last-action-invalid');
});

test('branch indices, including zero', () => {
  expectMode(deepFreeze(makeTurnSave({ branch: 0 })), 'resume');
  expectMode(deepFreeze(makeTurnSave({ branch: 1 })), 'resume');
  const s = makeTurnSave({ branch: 0 });
  expectMode(deepFreeze(mutate(s, (x) => { x.run.branch = 2; })), 'blocked', 'run-branch-out-of-route');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.branch = -1; })), 'blocked', 'run-branch-invalid');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.branch = '0'; })), 'blocked', 'run-branch-invalid');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.branch = null; })), 'blocked', 'run-branch-invalid');
  expectMode(deepFreeze(mutate(s, (x) => { delete x.run.branch; })), 'blocked', 'run-branch-invalid');
  // Branch 0 run with a branch-1 boundary and checkpoint.
  const b1 = makeTurnSave({ branch: 1 });
  expectMode(deepFreeze(mutate(b1, (x) => { x.run.branch = 0; })), 'blocked', 'boundary-identity-mismatch');
  // Pending at a non-battle stop.
  expectMode(deepFreeze(mutate(s, (x) => { x.run.step = 1; })), 'blocked', 'run-branch-not-battle');
});

// ---------------------------------------------------------------------------
// Combatants
// ---------------------------------------------------------------------------

test('missing and duplicate combatants', () => {
  const s = makeTurnSave({ branch: 1 });
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants.pop(); })), 'retry', 'combatants-count-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[3] = clone(x.run.checkpoint.combatants[2]); })), 'retry', 'combatant-duplicate-slot');
  expectMode(deepFreeze(mutate(s, (x) => { delete x.run.checkpoint.combatants; })), 'retry', 'combatants-missing');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[1].slot = 2; })), 'retry', 'combatant-party-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[2].slot = 6; })), 'retry', 'combatant-enemy-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[0].residentId = 'otter-1'; })), 'retry', 'combatant-party-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[0].side = 'enemy'; })), 'retry', 'combatant-party-mismatch');
  // Combatant order in the array does not matter; slots do.
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants.reverse(); })), 'resume');
});

test('party already down before battle gets no combat slot', () => {
  const s = makeTurnSave();
  assert.equal(s.run.checkpoint.combatants.filter((c) => c.side === 'party').length, 2);
  const withOtter = mutate(s, (x) => {
    x.run.checkpoint.combatants.push({ slot: 2, side: 'party', residentId: 'otter-1', hp: 0, maxHp: 28, atk: 9, def: 3,
      speed: 11, focus: 0, down: true, guard: false, turnsTaken: 0, nextAt: 100 / 11 });
  });
  expectMode(deepFreeze(withOtter), 'retry', 'combatants-count-mismatch');
  // Living entrants get consecutive slots in party order even when a down member sits between them.
  const gap = baseParty(); [gap[1], gap[2]] = [gap[2], gap[1]]; // hero, otter(0hp), pigeon
  expectMode(deepFreeze(makeTurnSave({ party: gap })), 'resume');
});

test('wrong enemy kinds and stats', () => {
  const s = makeTurnSave({ branch: 1 });
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[2].kind = 'mimosa'; })), 'retry', 'combatant-enemy-mismatch');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[2].focus = 1; })), 'retry', 'combatant-enemy-fields-invalid');
  const buffed = deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[2].atk = 99; }));
  expectMode(buffed, 'retry', 'combatant-enemy-stats-mismatch');
  expectMode(buffed, 'retry', 'combatant-enemy-stats-mismatch', {});
  expectMode(deepFreeze(s), 'blocked', 'enemy-definition-missing', { enemyDefinitions: { mimosa: ENEMY_DEFS.mimosa } });
});

test('party stats must match the expedition snapshot', () => {
  const s = makeTurnSave();
  for (const [f, v] of [['atk', 11], ['def', 3], ['speed', 15], ['maxHp', 37]]) {
    expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.combatants[0][f] = v; })), 'retry', 'combatant-party-stats-mismatch');
  }
});

test('invalid HP, Focus, speed and turn counters', () => {
  const s = makeTurnSave({ turns: { 0: 1, 4: 1 } });
  const c = (fn) => deepFreeze(mutate(s, (x) => fn(x.run.checkpoint.combatants)));
  expectMode(c((cs) => { cs[0].hp = -1; }), 'retry', 'combatant-hp-invalid');
  expectMode(c((cs) => { cs[0].hp = 1.5; }), 'retry', 'combatant-hp-invalid');
  expectMode(c((cs) => { cs[0].hp = 37; }), 'retry', 'combatant-hp-invalid');
  expectMode(c((cs) => { cs[0].hp = '30'; }), 'retry', 'combatant-hp-invalid');
  expectMode(c((cs) => { cs[0].down = true; }), 'retry', 'combatant-down-invalid');
  expectMode(c((cs) => { cs[0].hp = 0; }), 'retry', 'combatant-down-invalid');
  for (const f of [-1, 6, 2.5, '2', null, true]) expectMode(c((cs) => { cs[0].focus = f; }), 'retry', 'combatant-focus-invalid');
  expectMode(c((cs) => { delete cs[0].focus; }), 'retry', 'combatant-focus-invalid');
  expectMode(c((cs) => { cs[0].guard = 'no'; }), 'retry', 'combatant-guard-invalid');
  expectMode(c((cs) => { cs[2].speed = 0; }), 'retry', 'combatant-enemy-stats-mismatch');
  expectMode(c((cs) => { cs[2].speed = -17; }), 'retry');
  expectMode(c((cs) => { cs[0].turnsTaken = -1; }), 'retry', 'combatant-turns-invalid');
  expectMode(c((cs) => { cs[0].turnsTaken = 1.5; }), 'retry', 'combatant-turns-invalid');
  expectMode(c((cs) => { cs[0].turnsTaken = Number.MAX_SAFE_INTEGER; }), 'blocked', 'turn-limit');
  expectMode(c((cs) => { cs[0].nextAt = NaN; }), 'retry', 'combatant-next-at-invalid');
  expectMode(c((cs) => { cs[0].nextAt = -1; }), 'retry', 'combatant-next-at-invalid');
  expectMode(c((cs) => { cs[0].nextAt = Infinity; }), 'retry', 'combatant-next-at-invalid');
  // Derived by multiplication instead of accumulation: differs in the last bits for speed 14 after 1 turn? check explicitly.
  expectMode(c((cs) => { cs[0].nextAt += 0.5; }), 'retry', 'combatant-next-at-mismatch');
});

test('accumulated nextAt is preserved, not recomputed by multiplication', () => {
  // Find a speed/turn count where accumulation and multiplication disagree.
  let found = null;
  for (let sp = 3; sp < 40 && !found; sp++) {
    for (let n = 1; n < 40; n++) { if (acc(sp, n) !== (n + 1) * (100 / sp)) { found = { sp, n }; break; } }
  }
  assert.ok(found, 'expected a float divergence case');
  const party = baseParty(); party[0].speed = found.sp;
  const s = makeTurnSave({ party, turns: { 0: found.n } , hp: {} });
  // Enemy turns so that the actor calculation remains consistent.
  expectMode(deepFreeze(s), 'resume');
  const multiplied = mutate(s, (x) => { x.run.checkpoint.combatants[0].nextAt = (found.n + 1) * (100 / found.sp); });
  expectMode(deepFreeze(multiplied), 'retry', 'combatant-next-at-mismatch');
});

// ---------------------------------------------------------------------------
// Turn order
// ---------------------------------------------------------------------------

test('equal-speed tie: lower global slot acts first', () => {
  const party = baseParty(); party[1].speed = 17; // pigeon slot 1 ties mimosa slot 4 (speed 17)
  const s = makeTurnSave({ party, turns: { 0: 0 } });
  // hero 100/14 > 100/17, so the tie is between slot 1 and slot 4.
  assert.equal(s.run.checkpoint.actorSlot, 1);
  expectMode(deepFreeze(s), 'resume');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.actorSlot = 4; })), 'retry', 'actor-mismatch');
});

test('different-speed tie: higher speed acts first', () => {
  const party = [{ id: 'hero', hp: 30, maxHp: 36, attack: 10, defense: 2, speed: 20 }];
  const stops = [[{ enemies: ['pandan'], loot: {} }], [{ enemies: ['banyan'], loot: {} }]];
  // hero after 1 turn: 5 + 5 = 10; pandan after 0 turns: 10. Tie on nextAt, hero faster.
  const s = makeTurnSave({ party, stops, turns: { 0: 1 } });
  assert.equal(s.run.checkpoint.combatants[0].nextAt, s.run.checkpoint.combatants[1].nextAt);
  assert.equal(s.run.checkpoint.actorSlot, 0);
  expectMode(deepFreeze(s), 'resume');
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.actorSlot = 4; })), 'retry', 'actor-mismatch');
});

test('consecutive turns by the same actor', () => {
  const party = [{ id: 'hero', hp: 30, maxHp: 36, attack: 10, defense: 2, speed: 20 }];
  const stops = [[{ enemies: ['pandan'], loot: {} }], [{ enemies: ['banyan'], loot: {} }]];
  const first = makeTurnSave({ party, stops, turns: { 0: 1 } });
  assert.equal(first.run.checkpoint.actorSlot, 0); // acts again after its own turn
  expectMode(deepFreeze(first), 'resume');
  const second = makeTurnSave({ party, stops, turns: { 0: 2 } }); // hero 15, pandan 10
  assert.equal(second.run.checkpoint.actorSlot, 4);
  expectMode(deepFreeze(second), 'resume');
  // A stale copy of the first state presented as seq 2 is rejected.
  expectMode(deepFreeze(mutate(first, (x) => { x.run.checkpoint.seq = 2; x.run.checkpoint.id = 'exp-1:s0:b0:a1:c2'; x.run.checkpoint.lastAction.seq = 2; })), 'retry', 'combatant-turns-seq-mismatch');
});

test('incapacitated combatants keep slots and are skipped', () => {
  const s = makeTurnSave({ branch: 1, turns: { 0: 1, 1: 1, 4: 1, 5: 1 }, hp: { 1: 0 } });
  const cs = s.run.checkpoint.combatants;
  assert.equal(cs.find((c) => c.slot === 1).down, true);
  assert.notEqual(s.run.checkpoint.actorSlot, 1);
  expectMode(deepFreeze(s), 'resume');
  // Forcing the downed member as actor is rejected.
  expectMode(deepFreeze(mutate(s, (x) => { x.run.checkpoint.actorSlot = 1; })), 'retry', 'actor-mismatch');
  // Downed enemy likewise keeps slot 4 while slot 5 fights on.
  const e = makeTurnSave({ branch: 1, turns: { 0: 1, 1: 1, 4: 1, 5: 1 }, hp: { 4: 0 } });
  expectMode(deepFreeze(e), 'resume');
});

test('turn checkpoint after the battle is decided is not resumable', () => {
  expectMode(deepFreeze(makeTurnSave({ turns: { 0: 1, 4: 1 }, hp: { 4: 0 } })), 'retry', 'turn-battle-already-decided');
  expectMode(deepFreeze(makeTurnSave({ turns: { 0: 1, 4: 1 }, hp: { 0: 0, 1: 0 } })), 'retry', 'turn-battle-already-decided');
});

test('guard state', () => {
  // Guarding non-actor is valid.
  const s = makeTurnSave({ turns: { 0: 1, 1: 1, 4: 1 }, guard: { 1: true } });
  assert.notEqual(s.run.checkpoint.actorSlot, 1);
  expectMode(deepFreeze(s), 'resume');
  // Guard must have expired for the current actor.
  const expired = makeTurnSave({ turns: { 0: 1, 1: 1, 4: 2 }, guard: { 1: true } });
  assert.equal(expired.run.checkpoint.actorSlot, 1);
  expectMode(deepFreeze(expired), "retry", "actor-guard-not-expired");
  // No guard in the initial checkpoint.
  expectMode(deepFreeze(makeTurnSave({ guard: { 1: true } })), 'retry', 'initial-state-invalid');
});

test('initial checkpoint must match the boundary exactly', () => {
  expectMode(deepFreeze(makeTurnSave({ hp: { 0: 29 } })), 'retry', 'initial-state-invalid');
  expectMode(deepFreeze(makeTurnSave({ hp: { 4: 15 } })), 'retry', 'initial-state-invalid');
});

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

test('invalid results are retried from the verified boundary', () => {
  const s = makeResultSave();
  const r = (fn) => deepFreeze(mutate(s, (x) => fn(x.run.checkpoint)));
  expectMode(r((cp) => { cp.result.resultId = 'exp-1:s0:b0:a1:r1'; }), 'retry', 'result-id-mismatch');
  expectMode(r((cp) => { cp.result.committedAtSeq -= 1; }), 'retry', 'result-seq-mismatch');
  expectMode(r((cp) => { cp.result.outcome = 'retreat'; }), 'retry', 'result-outcome-invalid');
  expectMode(r((cp) => { cp.result.terminal = 'yes'; }), 'retry', 'result-terminal-invalid');
  expectMode(r((cp) => { cp.result.terminal = true; }), 'retry', 'result-terminal-contradicts-route');
  expectMode(r((cp) => { cp.result.party.pop(); }), 'retry', 'result-party-mismatch');
  expectMode(r((cp) => { cp.result.party[0].slot = 1; cp.result.party[1].slot = 0; }), 'retry', 'result-party-mismatch');
  expectMode(r((cp) => { cp.result.party[0].hp = 37; }), 'retry', 'result-party-hp-invalid');
  expectMode(r((cp) => { cp.result.party[0].focus = 6; }), 'retry', 'result-party-focus-invalid');
  expectMode(r((cp) => { cp.result.party[0].down = true; }), 'retry', 'result-party-down-invalid');
  expectMode(r((cp) => { for (const p of cp.result.party) { p.hp = 0; p.down = true; } }), 'retry', 'result-victory-without-survivor');
  expectMode(r((cp) => { cp.seq = 0; cp.id = 'exp-1:s0:b0:a1:c0'; }), 'retry', 'result-seq-invalid');
  expectMode(r((cp) => { delete cp.result; }), 'retry', 'result-malformed');
  const final = makeResultSave({ step: 2, turns: { 0: 4, 1: 4, 4: 3 } });
  expectMode(deepFreeze(mutate(final, (x) => { x.run.checkpoint.result.terminal = false; })), 'retry', 'result-terminal-contradicts-route');
  const defeat = makeResultSave({ outcome: 'defeat' });
  expectMode(deepFreeze(mutate(defeat, (x) => { x.run.checkpoint.result.terminal = false; })), 'retry', 'result-defeat-not-terminal');
  expectMode(deepFreeze(mutate(defeat, (x) => { Object.assign(x.run.checkpoint.result.party[0], { hp: 3, down: false }); })), 'retry', 'result-defeat-with-survivor');
});

test('result with final combatant state must agree on both sides', () => {
  const v = makeResultSave({ withCombatants: true });
  expectMode(deepFreeze(mutate(v, (x) => { Object.assign(x.run.checkpoint.combatants.find((c) => c.slot === 4), { hp: 3, down: false }); })), 'retry', 'result-victory-enemy-standing');
  expectMode(deepFreeze(mutate(v, (x) => { x.run.checkpoint.combatants[0].hp -= 1; })), 'retry', 'result-combatants-party-mismatch');
  const d = makeResultSave({ outcome: 'defeat', withCombatants: true });
  expectMode(deepFreeze(d), 'settle');
});

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

const receipt = (step, branch, o = {}) => ({
  resultId: `${o.runId ?? 'exp-1'}:s${step}:b${branch}:a${o.attempt ?? 1}:r${o.seq ?? 5}`,
  runId: o.runId ?? 'exp-1', encounterKey: `${o.runId ?? 'exp-1'}:s${step}:b${branch}`,
  attempt: o.attempt ?? 1, outcome: o.outcome ?? 'victory', terminal: o.terminal ?? false,
});

test('already-settled encounters are blocked, across attempts and branches', () => {
  expectMode(deepFreeze(makeResultSave({ receipts: [receipt(0, 0)] })), 'blocked', 'encounter-already-settled');
  expectMode(deepFreeze(makeResultSave({ attempt: 2, receipts: [receipt(0, 0, { attempt: 1 })] })), 'blocked', 'encounter-already-settled');
  expectMode(deepFreeze(makeResultSave({ receipts: [receipt(0, 1)] })), 'blocked', 'encounter-already-settled');
  // Also prevents a paid encounter from becoming a retry.
  const damaged = mutate(makeResultSave({ receipts: [receipt(0, 0)] }), (x) => { x.run.checkpoint = null; });
  expectMode(deepFreeze(damaged), 'blocked', 'encounter-already-settled');
  // Receipts for earlier steps or other runs are fine.
  expectMode(deepFreeze(makeResultSave({ step: 2, turns: { 0: 4, 1: 4, 4: 3 }, receipts: [receipt(0, 1)] })), 'settle');
  expectMode(deepFreeze(makeResultSave({ receipts: [receipt(0, 0, { runId: 'exp-0', terminal: true })] })), 'settle');
});

test('contradictory receipt history is blocked', () => {
  const s = (receipts) => deepFreeze(makeResultSave({ step: 2, turns: { 0: 4, 1: 4, 4: 3 }, receipts }));
  expectMode(s([receipt(0, 0), receipt(0, 1, { seq: 6 })]), 'blocked', 'receipt-duplicate-step');
  expectMode(s([receipt(0, 0, { runId: 'exp-0', terminal: true }), receipt(1, 0, { runId: 'exp-0' })]), 'blocked', 'receipt-terminal-contradiction');
  expectMode(s([receipt(0, 0, { runId: 'exp-0', terminal: true }), receipt(2, 0, { runId: 'exp-0', terminal: true })]), 'blocked', 'receipt-terminal-contradiction');
  expectMode(s([receipt(0, 0, { terminal: true })]), 'blocked', 'receipt-terminal-for-active-run');
  expectMode(deepFreeze(makeResultSave({ receipts: [receipt(2, 0)] })), 'blocked', 'receipt-ahead-of-run');
  // Route state with a receipt for the current step is contradictory too.
  const route = mutate(makeTurnSave({ receipts: [receipt(0, 0)] }), (x) => { x.run.pending = false; });
  expectMode(deepFreeze(route), 'blocked', 'encounter-already-settled');
});

test('malformed receipts are never ignored; missing array is legacy-safe', () => {
  const bad = [
    'x', null, [], {}, { ...receipt(0, 0), attempt: 0 }, { ...receipt(0, 0), outcome: 'clear' },
    { ...receipt(0, 0), terminal: 'no' }, { ...receipt(0, 0), outcome: 'defeat', terminal: false },
    { ...receipt(0, 0), encounterKey: 'exp-1:s0' }, { ...receipt(0, 0), runId: 'exp-9' },
    { ...receipt(0, 0), resultId: 'exp-1:s0:b0:a2:r5' }, { ...receipt(0, 0), resultId: 'exp-1:s0:b0:a1:r0' },
    { ...receipt(0, 0), resultId: 'exp-1:s0:b0:a1:r05' },
  ];
  for (const r of bad) {
    const out = validateCheckpoint(deepFreeze(makeTurnSave({ receipts: [r] })), OPTS);
    assert.equal(out.mode, 'blocked', JSON.stringify(r));
    assert.match(out.reason, /^receipt/);
  }
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { x.settlementReceipts = 'none'; })), 'blocked', 'receipts-not-array');
  expectMode(deepFreeze(mutate(makeTurnSave(), (x) => { delete x.settlementReceipts; })), 'resume');
});

// ---------------------------------------------------------------------------
// Purity
// ---------------------------------------------------------------------------

test('deeply frozen inputs and no mutation', () => {
  for (const s of [makeTurnSave({ turns: { 0: 2, 1: 1, 4: 2 } }), makeResultSave({ withCombatants: true }),
    mutate(makeTurnSave(), (x) => { x.run.checkpoint = null; })]) {
    const before = JSON.stringify(s);
    validateCheckpoint(deepFreeze(s), OPTS);
    assert.equal(JSON.stringify(s), before);
  }
  const opts = deepFreeze(clone(OPTS));
  validateCheckpoint(deepFreeze(makeTurnSave()), opts);
  assert.deepEqual(opts, OPTS);
});

test('pigeon and otter residents and unrelated fields do not affect validity', () => {
  const s = makeTurnSave();
  const out1 = validateCheckpoint(deepFreeze(clone(s)), OPTS);
  const out2 = validateCheckpoint(deepFreeze(mutate(s, (x) => { x.units['pigeon-1'].job = 'builder'; x.homes.nest = 3; x.extra = [1]; })), OPTS);
  assert.deepEqual(out1, out2);
  // The settlement roster is never used to rebuild the party: removing a unit record changes nothing.
  assert.deepEqual(validateCheckpoint(deepFreeze(mutate(s, (x) => { delete x.units['otter-1']; x.party = []; })), OPTS), out1);
});

test('JSON serialisation and reload give identical results', () => {
  const saves = [
    { run: null }, makeTurnSave(), makeTurnSave({ turns: { 0: 2, 1: 2, 4: 3 } }), makeResultSave(),
    makeResultSave({ outcome: 'defeat' }), mutate(makeTurnSave(), (x) => { x.run.checkpoint.version = 2; }),
    mutate(makeTurnSave(), (x) => { x.run.battleStart = null; }),
  ];
  for (const s of saves) {
    assert.deepEqual(validateCheckpoint(JSON.parse(JSON.stringify(s)), OPTS), validateCheckpoint(s, OPTS));
  }
});

test('repeated calls are deterministic', () => {
  const s = deepFreeze(makeTurnSave({ turns: { 0: 3, 1: 2, 4: 4 } }));
  const first = validateCheckpoint(s, OPTS);
  for (let i = 0; i < 100; i++) assert.deepEqual(validateCheckpoint(s, OPTS), first);
});

import { settleResult } from '../ra-03c/settlement.mjs';

for (const [name, edit] of Object.entries({
  'lost pending flag': s => s.run.pending = false,
  'nonboolean pending': s => s.run.pending = 'true',
  'missing bag': s => delete s.run.bag,
  'missing loot': s => delete s.run.stops[0][0].loot,
  'invalid wallet': s => s.wallet.seed = -1,
  'unsafe revision': s => s.rev = -1,
  'unknown enemy throughout boundary': s => {
    s.run.stops[0][0].enemies[0] = s.run.battleStart.enemies[0].kind = 'unknown';
  },
  'legacy party entirely down': s => {
    for (const k of ['id','checkpoint','battleStart','branch']) delete s.run[k];
    for (const m of s.run.party) m.hp = 0;
  },
})) test('block ' + name, () => {
  const s = makeResultSave();
  edit(s);
  expectMode(deepFreeze(s), 'blocked');
});

test('an enemy cannot guard', () => {
  const s = makeTurnSave({turns:{4:1},guard:{4:true}});
  expectMode(s, 'retry');
});

test('both sides down cannot settle', () => {
  const s = makeResultSave({outcome:'defeat',withCombatants:true});
  Object.assign(s.run.checkpoint.combatants.at(-1), {hp:0, down:true});
  expectMode(s,'retry');
});

test('JSON recovery through settlement and duplicate acknowledgement', () => {
  for (const opts of [{}, {step:2}, {outcome:'defeat'}]) {
    const s = JSON.parse(JSON.stringify(makeResultSave({...opts,withCombatants:true})));
    expectMode(s,'settle');
    const {id:runId,step,branch,checkpoint:cp} = s.run;
    const req = {runId,step,branch,attempt:cp.encounter.attempt,checkpointId:cp.id,resultId:cp.result.resultId};
    const out = settleResult(s,req);
    assert.equal(out.status,'committed');
    const restored = JSON.parse(JSON.stringify(out.save));
    expectMode(restored,cp.result.terminal ? 'idle':'route');
    assert.equal(settleResult(restored,req).status,'already-settled');
  }
});
