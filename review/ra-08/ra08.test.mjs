import test from 'node:test';
import assert from 'node:assert/strict';
import {generateLayout, exitsReachable, entranceClear} from './rooms.mjs';
import {strikeHits} from './contact.mjs';
import {chooseInstinct, effectiveStats, blankInstincts} from './loadout.mjs';
import {
  startRun, tickRun, departure, chooseRunInstinct, carryRun, confirmExit, exitOptions, blocksOf,
} from './run.mjs';
import {createRa08Session, FIELD_PREFIX} from './session.mjs';
import {PROVISIONAL, OWNER_DECISIONS} from './provisional.mjs';
import {WINDUP} from '../ra-07d/strike.mjs';
import {DODGE} from '../ra-07d/dodge.mjs';

function memory() {
  const data = new Map();
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
  };
}
function locks() {
  return {request: async (_name, _opts, fn) => fn({})};
}

test('seeded rooms stay traversable before and after breakables open', () => {
  for (const seed of ['ra-08', 'alpha', 'bravo']) {
    const layout = generateLayout(seed);
    assert.equal(exitsReachable(layout), true, seed);
    assert.equal(exitsReachable(layout, layout.breakables.map(b => b.id)), true, seed);
    assert.equal(entranceClear(layout), true, seed);
    assert.equal(layout.exits.length, 2);
  }
  assert.deepEqual(generateLayout('ra-08').spawn, generateLayout('ra-08').spawn);
});

test('strike contact uses facing, reach, arc and cover', () => {
  const actor = {x: 0, y: 0, radius: 12, facingX: 1, facingY: 0};
  assert.equal(strikeHits(actor, {x: 30, y: 0, radius: 10}, [], 28), true);
  assert.equal(strikeHits(actor, {x: -30, y: 0, radius: 10}, [], 28), false);
  assert.equal(strikeHits(actor, {x: 80, y: 0, radius: 10}, [], 28), false);
  assert.equal(strikeHits(actor, {x: 30, y: 0, radius: 10}, [[15, 0, 4, 20]], 28), false);
});

test('preparation stays seven ticks and dodge defaults stay intact', () => {
  assert.equal(WINDUP, 7);
  assert.equal(DODGE.cooldown, 60);
  assert.equal(DODGE.ticks, 10);
  assert.equal(DODGE.distance, 60);
  assert.equal(PROVISIONAL.windupTicks, 7);
});

test('duplicate Instincts upgrade, compatible pairs evolve, and extraction expires them', () => {
  let record = chooseInstinct({owned: {}, evolved: null}, 'PLACEHOLDER_INSTINCT_REACH');
  record = chooseInstinct(record, 'PLACEHOLDER_INSTINCT_REACH');
  assert.equal(record.owned.PLACEHOLDER_INSTINCT_REACH, 2);
  const ranked = effectiveStats({baseAttack: 10, baseDefense: 2, baseSpeed: 14, baseMaxHp: 36, gear: null}, record, false);
  const once = effectiveStats({baseAttack: 10, baseDefense: 2, baseSpeed: 14, baseMaxHp: 36, gear: null}, {owned: {PLACEHOLDER_INSTINCT_REACH: 1}, evolved: null}, false);
  assert.ok(ranked.reach > once.reach);
  record = chooseInstinct(record, 'PLACEHOLDER_INSTINCT_DODGE');
  assert.equal(record.evolved, 'PLACEHOLDER_EVOLUTION_REACH_DODGE');
  let run = startRun(departure('instinct'));
  run = {...run, field: {...run.field, choice: {actorId: 'hero', options: Object.keys(PROVISIONAL.instincts)}}};
  run = chooseRunInstinct(run, 'PLACEHOLDER_INSTINCT_SKILL').state;
  assert.equal(run.field.instincts.hero.owned.PLACEHOLDER_INSTINCT_SKILL, 1);
  run = {...run, field: {...run.field, party: run.field.party.map(a => ({...a, x: run.field.layout.exits[0].x, y: run.field.layout.exits[0].y}))}};
  const choice = exitOptions(run)[0];
  const ended = confirmExit(run, choice).state;
  assert.equal(ended.result.instinctsExpired, true);
  assert.deepEqual(ended.field.instincts.hero.owned, {});
});

test('carrying capacity is individual and a full pack leaves the drop', () => {
  let run = startRun(departure('pack'));
  const node = run.field.nodes[0];
  run.field.party[0].x = node.x; run.field.party[0].y = node.y;
  run.field.packs[0].limit = 0;
  run = tickRun(run, {}).state;
  assert.equal(run.field.packs[0].cargo.length, 0);
  assert.equal(run.field.nodes.some(n => n.id === node.id), true);
  run.field.packs[0].limit = 3;
  run = tickRun(run, {}).state;
  assert.equal(run.field.packs[0].cargo.length, 1);
  assert.equal(run.field.packs[1].cargo.length, 0);
});

test('a carrier stays combat-capable at reduced effectiveness', () => {
  let run = startRun(departure('carry'));
  const rescue = run.field.rescue;
  run.field.party[0].x = rescue.x; run.field.party[0].y = rescue.y;
  const before = run.field.party[0].attack;
  const carried = carryRun(run, 'hero');
  assert.equal(carried.reason, undefined);
  run = carried.state;
  assert.equal(run.field.rescue.carriedBy, 'hero');
  assert.ok(run.field.party[0].attack < before);
  assert.ok(run.field.party[0].hp > 0);
  assert.ok(run.field.party[0].reach < 28);
});

test('successful extraction causes no durability loss and gear changes shown values', () => {
  const run = startRun(departure('gear'));
  const hero = run.field.party.find(a => a.id === 'hero');
  const kaya = run.field.party.find(a => a.id === 'kaya');
  assert.equal(hero.gear, 'charm');
  assert.equal(kaya.reach, 32);
  assert.equal(hero.dodgeCooldown, 45);
  assert.equal(hero.durability, 100);
  const placed = {...run, field: {...run.field, party: run.field.party.map(a => ({...a, x: 660, y: 1428}))}};
  const ended = confirmExit(placed, exitOptions(placed)[0]).state;
  assert.equal(ended.result.durabilityLoss, 0);
  assert.equal(ended.field.party[0].durability, 100);
});

test('breakables take one hit per swing and do not grant Focus', () => {
  let run = startRun(departure('crate'));
  const crate = run.field.breakables.find(b => b.id === 'crate-yard');
  run.field.party[0].x = crate.x - 24;
  run.field.party[0].y = crate.y;
  run.field.party[0].facingX = 1;
  run.field.party[0].facingY = 0;
  const focus = run.field.party[0].focus;
  for (let i = 0; i < 12; i++) run = tickRun(run, {attackPressed: i === 0}).state;
  const after = run.field.breakables.find(b => b.id === 'crate-yard');
  assert.equal(after.broken, true);
  assert.equal(run.field.party[0].focus, focus);
  const hp = after.hp;
  for (let i = 0; i < 4; i++) run = tickRun(run, {attackHeld: true}).state;
  assert.equal(run.field.breakables.find(b => b.id === 'crate-yard').hp, hp);
});

test('isolated session writes only the RA-08 playtest key', async () => {
  const storage = memory();
  const session = createRa08Session({slot: 'save', seed: 'ra-08', storage, locks: locks()});
  let view = await session.open();
  assert.equal(view.status, 'missing');
  view = session.begin(view.token);
  assert.equal(view.status, 'playing');
  assert.equal(session.key.startsWith(FIELD_PREFIX), true);
  assert.equal(storage.getItem('rootboundAfter.camp.v1'), null);
  view = session.tick(view.token, {moveY: -1});
  assert.equal(view.status, 'playing');
  assert.ok(storage.getItem(session.key));
});

test('owner decisions stay listed as placeholders', () => {
  assert.ok(OWNER_DECISIONS.length >= 4);
  assert.equal(PROVISIONAL.injured.id, 'PLACEHOLDER_INJURED_CAT');
  assert.ok(blankInstincts([{id: 'hero'}]).hero);
  assert.ok(blocksOf(startRun(departure('blocks'))).length > 10);
});
