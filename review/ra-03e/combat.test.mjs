import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattleCheckpoint, resolveAction, chooseEnemyIntent } from './combat.mjs';
import { validateCheckpoint } from '../ra-03d/checkpoint.mjs';
import { settleResult } from '../ra-03c/settlement.mjs';
import { ENEMIES } from '../ra-03d/enemies.mjs';

const hit = (atk, def) => Math.max(1, Math.round(atk) - def);

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze(v[k]);
  }
  return v;
}
const clone = (v) => structuredClone(v);
const reload = (v) => JSON.parse(JSON.stringify(v));

function partyOf(members) {
  return members.map((m) => ({
    id: m.id,
    name: m.name ?? m.id,
    species: m.species,
    hp: m.hp ?? m.maxHp,
    maxHp: m.maxHp,
    attack: m.attack,
    defense: m.defense,
    speed: m.speed,
  }));
}

function baseParty() {
  return partyOf([
    { id: 'hero', species: 'cat', hp: 30, maxHp: 36, attack: 10, defense: 2, speed: 14 },
    { id: 'pigeon-1', species: 'pigeon', hp: 20, maxHp: 24, attack: 6, defense: 1, speed: 15 },
    { id: 'otter-1', species: 'otter', hp: 0, maxHp: 28, attack: 9, defense: 3, speed: 11 },
  ]);
}

function livingParty() {
  return partyOf([
    { id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 },
    { id: 'pigeon-1', species: 'pigeon', hp: 24, maxHp: 24, attack: 6, defense: 1, speed: 15 },
    { id: 'otter-1', species: 'otter', hp: 28, maxHp: 28, attack: 9, defense: 3, speed: 11 },
  ]);
}

function baseStops(enemies = ['mimosa']) {
  return [
    [{ name: 'Old footpath', enemies, loot: { seed: 3, wood: 2, shell: 1 } },
     { name: 'Sea wall', enemies: ['pandan', 'mimosa'], loot: { seed: 2, fibre: 3, shell: 1 } }],
    [{ name: 'Sandbar', loot: { shell: 2, seed: 2 } }],
    [{ name: 'Banyan court', enemies: ['banyan'], loot: { wood: 3, fibre: 3, seed: 5, shell: 3 } }],
  ];
}

function makeRun(o = {}) {
  return {
    id: o.id ?? 'exp-1',
    step: o.step ?? 0,
    branch: o.branch ?? 0,
    pending: false,
    party: o.party ?? livingParty(),
    bag: o.bag ?? { seed: 2 },
    bonus: [],
    stops: o.stops ?? baseStops(o.enemies),
  };
}

function makeSave(run, extra = {}) {
  return {
    rev: 7,
    wallet: extra.wallet ?? { wood: 3, fibre: 3, seed: 4, shell: 0 },
    wins: extra.wins ?? 0,
    count: 1,
    units: extra.units ?? {},
    party: extra.partyIds ?? run.party.map((m) => m.id),
    settlementReceipts: extra.receipts ?? [],
    run,
  };
}

function start(o = {}) {
  const run = makeRun(o);
  const created = createBattleCheckpoint(deepFreeze(clone(run)), { focus: o.focus ?? 0, attempt: o.attempt });
  assert.equal(created.status, 'created', created.reason);
  const save = makeSave(created.run, o);
  const mode = validateCheckpoint(save);
  assert.equal(mode.mode, 'resume', mode.reason);
  return save;
}

function unit(save, slot) {
  return save.run.checkpoint.combatants.find((c) => c.slot === slot);
}

function intentFor(save, action, targetSlot) {
  const cp = save.run.checkpoint;
  const intent = { checkpointId: cp.id, seq: cp.seq, actorSlot: cp.actorSlot, action };
  if (targetSlot !== undefined) intent.targetSlot = targetSlot;
  return intent;
}

function partyIntent(save, action, targetSlot) {
  const actor = unit(save, save.run.checkpoint.actorSlot);
  if (actor.side === 'enemy') {
    const chosen = chooseEnemyIntent(save);
    assert.equal(chosen.status, 'ready', chosen.reason);
    return chosen.intent;
  }
  if (action === undefined) {
    const living = save.run.checkpoint.combatants.filter((c) => c.side === 'enemy' && c.hp > 0);
    return intentFor(save, 'Strike', living[0].slot);
  }
  return intentFor(save, action, targetSlot);
}

function act(save, action, targetSlot) {
  const intent = typeof action === 'object' && action !== null && action.checkpointId
    ? action
    : partyIntent(save, action, targetSlot);
  const out = resolveAction(deepFreeze(clone(save)), deepFreeze(clone(intent)));
  assert.equal(out.status, 'resolved', out.reason);
  const checked = validateCheckpoint(out.save);
  assert.equal(checked.valid, true, checked.reason);
  return out.save;
}

function playUntil(save, pred, limit = 80) {
  let current = save;
  for (let i = 0; i < limit; i++) {
    if (pred(current)) return current;
    current = act(reload(current));
  }
  throw new Error('battle did not reach the expected state');
}

function firstLivingEnemy(save) {
  return save.run.checkpoint.combatants.find((c) => c.side === 'enemy' && c.hp > 0).slot;
}

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

test('sequence-zero initialisation is a valid RA-03D resume checkpoint', () => {
  const save = start({ party: baseParty() });
  const cp = save.run.checkpoint;
  assert.equal(cp.seq, 0);
  assert.equal(cp.phase, 'turn');
  assert.equal(cp.lastAction, null);
  assert.equal(cp.id, save.run.battleStart.initialCheckpointId);
  assert.equal(validateCheckpoint(save).mode, 'resume');
  const party = cp.combatants.filter((c) => c.side === 'party');
  assert.equal(party.length, 2);
  assert.deepEqual(party.map((c) => c.slot), [0, 1]);
  assert.equal(party[0].residentId, 'hero');
  assert.equal(party[1].residentId, 'pigeon-1');
  assert.equal(cp.combatants.some((c) => c.residentId === 'otter-1'), false);
  assert.equal(save.run.party.find((m) => m.id === 'otter-1').hp, 0);
  for (const c of cp.combatants) {
    assert.equal(c.turnsTaken, 0);
    assert.equal(c.guard, false);
    assert.equal(c.nextAt, 100 / c.speed);
  }
  assert.equal(party.every((c) => c.focus === 0), true);
  const enemy = cp.combatants.find((c) => c.side === 'enemy');
  assert.equal(enemy.slot, 4);
  assert.equal(enemy.kind, 'mimosa');
  assert.equal(enemy.maxHp, ENEMIES.mimosa.maxHp);
  assert.equal('focus' in enemy, false);
});

test('initial Focus must be supplied and is never defaulted', () => {
  const run = makeRun();
  assert.equal(createBattleCheckpoint(run, {}).reason, 'focus-required');
  assert.equal(createBattleCheckpoint(run).reason, 'options-malformed');
  assert.equal(createBattleCheckpoint(run, { focus: 6 }).reason, 'focus-invalid');
  const mapped = createBattleCheckpoint(run, { focus: { hero: 1, 'pigeon-1': 2, 'otter-1': 3 } });
  assert.equal(mapped.status, 'created');
  assert.equal(mapped.run.checkpoint.combatants[0].focus, 1);
  assert.equal(mapped.run.checkpoint.combatants[1].focus, 2);
  assert.equal(mapped.run.checkpoint.combatants[2].focus, 3);
});

test('compact slots skip a downed resident sitting between living members', () => {
  const party = livingParty();
  party[1].hp = 0;
  const save = start({ party });
  const slots = save.run.checkpoint.combatants.filter((c) => c.side === 'party');
  assert.deepEqual(slots.map((c) => [c.slot, c.residentId]), [[0, 'hero'], [1, 'otter-1']]);
  assert.equal(save.run.battleStart.partyEntry.length, 2);
});

test('createBattleCheckpoint does not mutate the input run', () => {
  const run = deepFreeze(makeRun());
  const before = JSON.stringify(run);
  const out = createBattleCheckpoint(run, deepFreeze({ focus: 2 }));
  assert.equal(out.status, 'created');
  assert.equal(JSON.stringify(run), before);
  assert.notEqual(out.run, run);
});

// ---------------------------------------------------------------------------
// Party actions and Focus
// ---------------------------------------------------------------------------

test('Strike deals battle.js damage and grants one personal Focus', () => {
  let save = start({ party: livingParty() });
  save = playUntil(save, (s) => unit(s, s.run.checkpoint.actorSlot).side === 'party');
  const actorSlot = save.run.checkpoint.actorSlot;
  const actor = unit(save, actorSlot);
  const target = firstLivingEnemy(save);
  const foe = unit(save, target);
  const expected = Math.min(foe.hp, hit(actor.atk, foe.def));
  const beforeFocus = actor.focus;
  save = act(save, 'Strike', target);
  assert.equal(unit(save, target).hp, foe.hp - expected);
  const after = save.run.checkpoint.phase === 'result'
    ? save.run.checkpoint.result.party.find((p) => p.slot === actorSlot)
    : unit(save, actorSlot);
  assert.equal(after.focus, Math.min(5, beforeFocus + 1));
  assert.equal(save.run.checkpoint.lastAction.action, 'Strike');
  assert.deepEqual(save.run.checkpoint.lastAction.targets, [target]);
});

test('Guard heals up to 5, sets Guard, and grants Focus', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 20, maxHp: 36, attack: 10, defense: 2, speed: 11 }]),
    enemies: ['pandan'],
  });
  assert.equal(save.run.checkpoint.actorSlot, 0);
  save = act(save, 'Guard');
  const hero = unit(save, 0);
  assert.equal(hero.hp, 25);
  assert.equal(hero.guard, true);
  assert.equal(hero.focus, 1);
  assert.equal(save.run.checkpoint.actorSlot, 4);
  const heal = save.run.checkpoint.lastAction.events.find((e) => e.type === 'heal');
  assert.equal(heal.amount, 5);
});

test('Guard heal is capped by missing HP and by max Focus', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 34, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
    focus: 5,
  });
  save = act(save, 'Guard');
  assert.equal(unit(save, 0).hp, 36);
  assert.equal(unit(save, 0).focus, 5);
});

test('Flurry hits every living foe at 120% attack and costs two Focus', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    stops: [[{ enemies: ['pandan', 'mimosa'], loot: { seed: 1 } }], [{ enemies: ['banyan'], loot: {} }]],
    focus: 2,
  });
  save = act(save, 'Flurry');
  const pandan = unit(save, 4);
  const mimosa = unit(save, 5);
  assert.equal(pandan.hp, 27 - hit(10 * 1.2, 3));
  assert.equal(mimosa.hp, 16 - hit(10 * 1.2, 0));
  const hero = save.run.checkpoint.phase === 'result' ? save.run.checkpoint.result.party[0] : unit(save, 0);
  assert.equal(hero.focus, 0);
  assert.deepEqual(save.run.checkpoint.lastAction.targets, [4, 5]);
});

test('Surge deals double attack and ignores defence', () => {
  let save = start({
    party: partyOf([{ id: 'otter-1', species: 'otter', hp: 28, maxHp: 28, attack: 9, defense: 3, speed: 20 }]),
    enemies: ['pandan'],
    focus: 2,
  });
  save = act(save, 'Surge', 4);
  assert.equal(unit(save, 4).hp, 27 - 18);
  assert.equal(unit(save, 0).focus, 0);
});

test('Balm heals every living ally by up to 9', () => {
  let save = start({
    party: partyOf([
      { id: 'hero', species: 'cat', hp: 20, maxHp: 36, attack: 10, defense: 2, speed: 10 },
      { id: 'pigeon-1', species: 'pigeon', hp: 10, maxHp: 24, attack: 6, defense: 1, speed: 20 },
    ]),
    enemies: ['pandan'],
    focus: 2,
  });
  assert.equal(save.run.checkpoint.actorSlot, 1);
  save = act(save, 'Balm');
  assert.equal(unit(save, 0).hp, 29);
  assert.equal(unit(save, 1).hp, 19);
  assert.equal(unit(save, 1).focus, 0);
});

test('story bird uses the cat Flurry fallback', () => {
  let save = start({
    party: partyOf([{ id: 'visitor', species: 'bird', hp: 25, maxHp: 25, attack: 8, defense: 1, speed: 20 }]),
    enemies: ['mimosa'],
    focus: 2,
  });
  save = act(save, 'Flurry');
  assert.equal(unit(save, 4).hp, 16 - hit(8 * 1.2, 0));
});

test('independent Focus: only the acting party member changes', () => {
  let save = start({
    party: livingParty(),
    focus: { hero: 1, 'pigeon-1': 4, 'otter-1': 2 },
  });
  const before = Object.fromEntries(save.run.checkpoint.combatants.filter((c) => c.side === 'party').map((c) => [c.slot, c.focus]));
  save = playUntil(save, (s) => unit(s, s.run.checkpoint.actorSlot).side === 'party');
  const actorSlot = save.run.checkpoint.actorSlot;
  save = act(save, 'Strike', firstLivingEnemy(save));
  for (const c of save.run.checkpoint.combatants.filter((x) => x.side === 'party')) {
    if (c.slot === actorSlot) assert.equal(c.focus, Math.min(5, before[c.slot] + 1));
    else assert.equal(c.focus, before[c.slot]);
  }
});

test('insufficient Focus rejects a special without changing state', () => {
  const save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
    focus: 1,
  });
  const frozen = deepFreeze(clone(save));
  const before = JSON.stringify(frozen);
  const out = resolveAction(frozen, intentFor(frozen, 'Flurry'));
  assert.equal(out.status, 'invalid');
  assert.equal(out.reason, 'insufficient-focus');
  assert.equal(out.save, frozen);
  assert.equal(JSON.stringify(frozen), before);
});

test('maximum Focus stays at five after Strike or Guard', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 30, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
    focus: 5,
  });
  save = act(save, 'Strike', 4);
  assert.equal(unit(save, 0).focus, 5);
});

// ---------------------------------------------------------------------------
// Guard expiry, targeting, rounding
// ---------------------------------------------------------------------------

test('Guard expires at the start of the guarder\'s next turn', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 20, maxHp: 36, attack: 10, defense: 2, speed: 11 }]),
    enemies: ['pandan'],
  });
  save = act(save, 'Guard');
  assert.equal(unit(save, 0).guard, true);
  assert.equal(save.run.checkpoint.actorSlot, 4);
  save = playUntil(save, (s) => s.run.checkpoint.phase === 'result' || s.run.checkpoint.actorSlot === 0);
  if (save.run.checkpoint.phase === 'turn') {
    assert.equal(save.run.checkpoint.actorSlot, 0);
    assert.equal(unit(save, 0).guard, false);
  }
});

test('Guard halves incoming damage rounded up', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 1, defense: 2, speed: 11 }]),
    enemies: ['pandan'],
  });
  save = act(save, 'Guard');
  assert.equal(unit(save, 0).guard, true);
  const hp = unit(save, 0).hp;
  save = playUntil(save, (s) => s.run.checkpoint.lastAction?.actorSlot === 4 || s.run.checkpoint.phase === 'result');
  const raw = hit(ENEMIES.pandan.atk, 2);
  const expected = Math.ceil(raw * 0.5);
  assert.equal(hp - unit(save, 0).hp, expected);
});

test('enemies prefer the first guarding living party member', () => {
  let save = start({
    party: partyOf([
      { id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 1, defense: 2, speed: 20 },
      { id: 'pigeon-1', species: 'pigeon', hp: 24, maxHp: 24, attack: 1, defense: 1, speed: 19 },
    ]),
    enemies: ['pandan'],
  });
  assert.equal(save.run.checkpoint.actorSlot, 0);
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.actorSlot, 1);
  save = act(save, 'Guard');
  assert.equal(unit(save, 1).guard, true);
  save = playUntil(save, (s) => s.run.checkpoint.actorSlot === 4 || s.run.checkpoint.phase === 'result');
  assert.equal(save.run.checkpoint.actorSlot, 4);
  assert.equal(unit(save, 1).guard, true);
  const chosen = chooseEnemyIntent(save);
  assert.equal(chosen.status, 'ready');
  assert.equal(chosen.intent.targetSlot, 1);
  const heroHp = unit(save, 0).hp;
  const pigeonHp = unit(save, 1).hp;
  save = act(save, chosen.intent);
  assert.equal(unit(save, 0).hp, heroHp);
  assert.equal(unit(save, 1).hp, pigeonHp - Math.ceil(hit(ENEMIES.pandan.atk, 1) * 0.5));
});

test('damage rounding matches battle.js hit()', () => {
  assert.equal(hit(10 * 1.2, 3), 9);
  assert.equal(hit(13 * 0.78, 2), 8);
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  });
  save = act(save, 'Strike', 4);
  assert.equal(unit(save, 4).hp, 27 - hit(10, 3));
});

// ---------------------------------------------------------------------------
// Enemy actions
// ---------------------------------------------------------------------------

test('default enemy attacks use the shared move and living target order', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 1, defense: 2, speed: 8 }]),
    enemies: ['mimosa'],
  });
  save = playUntil(save, (s) => s.run.checkpoint.actorSlot === 4);
  const chosen = chooseEnemyIntent(save);
  assert.equal(chosen.intent.action, 'Thorn');
  assert.equal(chosen.intent.targetSlot, 0);
  const hp = unit(save, 0).hp;
  save = act(save, chosen.intent);
  assert.equal(unit(save, 0).hp, hp - hit(7, 2));
});

test('Drain heals the pitcher for half the damage dealt, rounded up', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 4, defense: 0, speed: 20 }]),
    enemies: ['pitcher'],
  });
  save = act(save, 'Strike', 4);
  const pitcherHp = unit(save, 4).hp;
  save = playUntil(save, (s) => s.run.checkpoint.lastAction?.action === 'Drain' || s.run.checkpoint.phase === 'result');
  const dmg = save.run.checkpoint.lastAction.events.find((e) => e.type === 'damage').amount;
  const heal = save.run.checkpoint.lastAction.events.find((e) => e.source === 'drain');
  assert.equal(heal.amount, Math.min(25 - pitcherHp, Math.ceil(dmg / 2)));
  assert.equal(unit(save, 4).hp, pitcherHp + heal.amount);
});

test('fern Regrow cycle heals living Unrooted on even completed turns', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 3, defense: 2, speed: 20 }]),
    enemies: ['fern'],
  });
  save = act(save, 'Strike', 4);
  save = playUntil(save, (s) => s.run.checkpoint.actorSlot === 4 || s.run.checkpoint.phase === 'result');
  if (save.run.checkpoint.phase === 'turn') {
    const chosen = chooseEnemyIntent(save);
    assert.equal(chosen.intent.action, 'Regrow');
    const hp = unit(save, 4).hp;
    save = act(save, chosen.intent);
    assert.equal(unit(save, 4).hp, Math.min(21, hp + 5));
  }
});

test('banyan Upheaval hits every living ally on turns 2, 5, 8', () => {
  let save = start({
    party: partyOf([
      { id: 'hero', species: 'cat', hp: 80, maxHp: 80, attack: 1, defense: 2, speed: 20 },
      { id: 'pigeon-1', species: 'pigeon', hp: 80, maxHp: 80, attack: 1, defense: 1, speed: 19 },
    ]),
    stops: [[{ enemies: ['banyan'], loot: { seed: 1 } }], [{ enemies: ['mimosa'], loot: {} }]],
    step: 0,
  });
  let upheavals = 0;
  for (let i = 0; i < 40 && save.run.checkpoint.phase === 'turn'; i++) {
    if (save.run.checkpoint.actorSlot === 4) {
      const chosen = chooseEnemyIntent(save);
      const turns = unit(save, 4).turnsTaken;
      if (turns % 3 === 2) {
        assert.equal(chosen.intent.action, 'Upheaval');
        const living = save.run.checkpoint.combatants
          .filter((c) => c.side === 'party' && c.hp > 0)
          .map((c) => c.slot)
          .sort((a, b) => a - b);
        save = act(save, chosen.intent);
        assert.deepEqual(save.run.checkpoint.lastAction.targets, living);
        assert.deepEqual(living, [0, 1]);
        upheavals += 1;
        continue;
      }
      assert.equal(chosen.intent.action, 'Root lash');
    }
    save = act(save);
  }
  assert.ok(upheavals >= 1);
});

test('chooseEnemyIntent is pure and repeatable', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 1, defense: 2, speed: 8 }]),
    enemies: ['mimosa'],
  });
  save = playUntil(save, (s) => s.run.checkpoint.actorSlot === 4);
  const frozen = deepFreeze(clone(save));
  const first = chooseEnemyIntent(frozen);
  for (let i = 0; i < 20; i++) assert.deepEqual(chooseEnemyIntent(frozen), first);
});

// ---------------------------------------------------------------------------
// Turn order
// ---------------------------------------------------------------------------

test('equal-speed ties prefer the lowest global slot', () => {
  const party = livingParty();
  party[1].speed = 17;
  party[1].hp = 24;
  const save = start({ party, enemies: ['mimosa'] });
  assert.equal(save.run.checkpoint.actorSlot, 1);
});

test('consecutive turns by a faster actor', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 1, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  });
  assert.equal(save.run.checkpoint.actorSlot, 0);
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.actorSlot, 0);
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.actorSlot, 4);
});

test('incapacitated combatants keep slots and are skipped', () => {
  let save = start({
    party: livingParty(),
    stops: [[{ enemies: ['pandan', 'mimosa'], loot: { seed: 1 } }], [{ enemies: ['banyan'], loot: {} }]],
  });
  save = playUntil(save, (s) => s.run.checkpoint.combatants.some((c) => c.side === 'enemy' && c.hp === 0)
    || s.run.checkpoint.phase === 'result');
  if (save.run.checkpoint.phase === 'turn') {
    const down = save.run.checkpoint.combatants.find((c) => c.hp === 0);
    assert.equal(down.down, true);
    assert.notEqual(save.run.checkpoint.actorSlot, down.slot);
    assert.ok(save.run.checkpoint.combatants.some((c) => c.slot === down.slot));
  }
});

test('mid-battle party incapacitation keeps the fallen slot', () => {
  let save = start({
    party: partyOf([
      { id: 'hero', species: 'cat', hp: 1, maxHp: 36, attack: 1, defense: 0, speed: 8 },
      { id: 'pigeon-1', species: 'pigeon', hp: 24, maxHp: 24, attack: 1, defense: 1, speed: 7 },
    ]),
    enemies: ['mimosa'],
  });
  save = playUntil(save, (s) => s.run.checkpoint.phase === 'result'
    || s.run.checkpoint.combatants.some((c) => c.side === 'party' && c.hp === 0));
  if (save.run.checkpoint.phase === 'turn') {
    const fallen = save.run.checkpoint.combatants.find((c) => c.side === 'party' && c.hp === 0);
    assert.equal(fallen.down, true);
    assert.equal(fallen.slot, 0);
    assert.equal(save.run.checkpoint.combatants.find((c) => c.residentId === 'pigeon-1').slot, 1);
    assert.notEqual(save.run.checkpoint.actorSlot, 0);
  }
});

test('mid-battle incapacitation records a down event and never renumbers', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 16, defense: 2, speed: 20 }]),
    enemies: ['mimosa'],
  });
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.phase, 'result');
  assert.equal(save.run.checkpoint.result.outcome, 'victory');
  assert.equal(save.run.checkpoint.combatants.find((c) => c.slot === 4).hp, 0);
  assert.equal(save.run.checkpoint.lastAction.events.some((e) => e.type === 'down' && e.slot === 4), true);
});

// ---------------------------------------------------------------------------
// Invalid, stale, duplicate
// ---------------------------------------------------------------------------

test('invalid targets are rejected without changing state', () => {
  const save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['mimosa'],
  });
  const before = JSON.stringify(save);
  for (const target of [0, 3, 9]) {
    const out = resolveAction(save, intentFor(save, 'Strike', target));
    assert.equal(out.status, 'invalid');
    assert.equal(out.save, save);
  }
  assert.equal(JSON.stringify(save), before);
});

test('stale and duplicate confirmations do not apply twice', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  });
  const firstIntent = intentFor(save, 'Strike', 4);
  save = act(save, firstIntent);
  const hp = unit(save, 4).hp;
  const dup = resolveAction(save, firstIntent);
  assert.equal(dup.status, 'stale');
  assert.equal(dup.save, save);
  assert.equal(unit(save, 4).hp, hp);
  const stale = resolveAction(save, { ...intentFor(save, 'Strike', 4), seq: 0, checkpointId: 'exp-1:s0:b0:a1:c0' });
  assert.equal(stale.status, 'stale');
});

// ---------------------------------------------------------------------------
// Victory, defeat, settlement
// ---------------------------------------------------------------------------

test('victory produces a result checkpoint and does not settle', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 16, defense: 2, speed: 20 }]),
    enemies: ['mimosa'],
    bag: { seed: 2 },
  });
  const wallet = clone(save.wallet);
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.phase, 'result');
  assert.equal(save.run.checkpoint.result.outcome, 'victory');
  assert.equal(save.run.checkpoint.result.terminal, false);
  assert.equal(save.run.checkpoint.result.resultId, `exp-1:s0:b0:a1:r${save.run.checkpoint.seq}`);
  assert.equal(save.run.checkpoint.result.committedAtSeq, save.run.checkpoint.seq);
  assert.equal(save.run.pending, true);
  assert.deepEqual(save.wallet, wallet);
  assert.deepEqual(save.run.bag, { seed: 2 });
  assert.equal(validateCheckpoint(save).mode, 'settle');
});

test('defeat produces a terminal result checkpoint', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 1, maxHp: 36, attack: 1, defense: 0, speed: 8 }]),
    enemies: ['mimosa'],
  });
  save = playUntil(save, (s) => s.run.checkpoint.phase === 'result');
  assert.equal(save.run.checkpoint.result.outcome, 'defeat');
  assert.equal(save.run.checkpoint.result.terminal, true);
  assert.equal(save.run.checkpoint.result.party[0].hp, 0);
  assert.equal(validateCheckpoint(save).mode, 'settle');
});

test('final-step victory is terminal', () => {
  let save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 20, defense: 2, speed: 20 }]),
    step: 2,
    stops: [
      [{ enemies: ['mimosa'], loot: { seed: 1 } }],
      [{ loot: { seed: 1 } }],
      [{ enemies: ['mimosa'], loot: { wood: 1 } }],
    ],
  });
  save = act(save, 'Strike', 4);
  assert.equal(save.run.checkpoint.result.outcome, 'victory');
  assert.equal(save.run.checkpoint.result.terminal, true);
});

// ---------------------------------------------------------------------------
// Purity, JSON, determinism, end-to-end
// ---------------------------------------------------------------------------

test('frozen inputs are not mutated', () => {
  const save = deepFreeze(start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  }));
  const intent = deepFreeze(intentFor(save, 'Strike', 4));
  const before = JSON.stringify(save);
  const out = resolveAction(save, intent);
  assert.equal(out.status, 'resolved');
  assert.equal(JSON.stringify(save), before);
  assert.notEqual(out.save, save);
});

test('JSON save/reload between every action stays valid', () => {
  let save = start({ party: livingParty(), enemies: ['mimosa'] });
  for (let i = 0; i < 30 && save.run.checkpoint.phase === 'turn'; i++) {
    save = reload(save);
    assert.equal(validateCheckpoint(save).mode, 'resume');
    save = act(save);
    save = reload(save);
    const mode = validateCheckpoint(save).mode;
    assert.ok(mode === 'resume' || mode === 'settle', mode);
  }
  assert.equal(save.run.checkpoint.phase, 'result');
});

test('repeated execution is deterministic', () => {
  const save = deepFreeze(start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  }));
  const intent = deepFreeze(intentFor(save, 'Strike', 4));
  const first = JSON.stringify(resolveAction(save, intent));
  for (let i = 0; i < 25; i++) assert.equal(JSON.stringify(resolveAction(save, intent)), first);
});

test('end-to-end: initialise, resolve, reload, settle once', () => {
  let save = start({
    party: livingParty(),
    enemies: ['mimosa'],
    bag: { seed: 2 },
    stops: [
      [{ enemies: ['mimosa'], loot: { seed: 3, wood: 2 } }],
      [{ enemies: ['pandan'], loot: { fibre: 1 } }],
    ],
  });
  assert.equal(validateCheckpoint(save).mode, 'resume');
  for (let i = 0; i < 40 && save.run.checkpoint.phase === 'turn'; i++) {
    save = act(reload(save));
    save = reload(save);
    const mode = validateCheckpoint(save).mode;
    assert.ok(mode === 'resume' || mode === 'settle', `${mode} ${validateCheckpoint(save).reason}`);
  }
  assert.equal(save.run.checkpoint.phase, 'result');
  const req = {
    runId: save.run.id,
    step: save.run.step,
    branch: save.run.branch,
    attempt: save.run.checkpoint.encounter.attempt,
    checkpointId: save.run.checkpoint.id,
    resultId: save.run.checkpoint.result.resultId,
  };
  const settled = settleResult(save, req);
  assert.equal(settled.status, 'committed', settled.reason);
  const again = settleResult(reload(settled.save), req);
  assert.equal(again.status, 'already-settled');
  if (save.run.checkpoint.result.outcome === 'victory') {
    assert.equal(settled.save.run.step, 1);
    assert.deepEqual(settled.save.run.bag, { seed: 5, wood: 2 });
  }
});

test('caller-supplied damage or rewards are ignored', () => {
  const save = start({
    party: partyOf([{ id: 'hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 20 }]),
    enemies: ['pandan'],
  });
  const intent = { ...intentFor(save, 'Strike', 4), damage: 99, healing: 99, cost: 0, reward: { wood: 50 } };
  const out = resolveAction(save, intent);
  assert.equal(out.status, 'resolved');
  assert.equal(unit(out.save, 4).hp, 27 - hit(10, 3));
  assert.deepEqual(out.save.run.bag, save.run.bag);
});
