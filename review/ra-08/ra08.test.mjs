import test from 'node:test';
import assert from 'node:assert/strict';
import {generateLayout, exitsReachable, entranceClear, inClearing, roomAt, solidBlocks, walkable} from './rooms.mjs';
import {move} from './world.mjs';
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

test('dodge follows stick direction, grants i-frames, and waits out its cooldown', () => {
  let run = startRun(departure('dodge'));
  run.field.party[0].gear = null;
  run = tickRun(run, {}).state;
  const start = {...run.field.party[0]};
  run = tickRun(run, {dodgePressed: true, moveX: 1, moveY: 0}).state;
  assert.equal(run.field.dodge.dx, 1);
  assert.equal(run.field.dodge.dy, 0);
  assert.ok(run.field.party[0].x > start.x);
  assert.ok((run.field.party[0].invulnTicks || 0) >= 2);
  assert.equal(run.field.party[0].stamina, undefined);
  const cooled = run.field.dodgeTimers[0].remaining;
  assert.ok(cooled >= 40);
  const x = run.field.party[0].x;
  run = tickRun(run, {dodgePressed: true, moveX: -1, moveY: 0}).state;
  assert.ok(run.field.party[0].x >= x - 1);
  for (let i = 0; i < 8; i++) {
    assert.ok((run.field.party[0].invulnTicks || 0) >= 2);
    run = tickRun(run, {}).state;
  }
  for (let i = 0; i < 12; i++) run = tickRun(run, {}).state;
  assert.equal(run.field.dodge, null);
  assert.equal(run.field.party[0].focus, start.focus);
});

test('dodge without a stick follows facing', () => {
  let run = startRun(departure('aim'));
  run.field.party[0].facingX = -1;
  run.field.party[0].facingY = 0;
  const start = run.field.party[0].x;
  run = tickRun(run, {dodgePressed: true}).state;
  assert.ok(run.field.dodge.dx < -0.9);
  assert.ok(Math.abs(run.field.dodge.dy) < 0.1);
  assert.ok(run.field.party[0].x < start);
});

test('a combat dodge keeps the leader protected through the dash', () => {
  let run = startRun(departure('iframe'));
  const yard = run.field.groups.find(g => g.id === 'yard').enemies[0];
  for (let i = 0; i < 900 && run.field.mode === 'explore'; i++) {
    const p = run.field.party[0];
    const dx = yard.x - p.x, dy = yard.y - p.y, d = Math.hypot(dx, dy) || 1;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  assert.equal(run.field.mode, 'combat');
  const hp = run.field.party[0].hp;
  run = tickRun(run, {dodgePressed: true, moveX: 0, moveY: -1}).state;
  assert.equal(run.field.dodge.dy, -1);
  for (let i = 0; i < 9; i++) {
    assert.ok((run.field.party[0].invulnTicks || 0) >= 1, 'protected on tick ' + i);
    run = tickRun(run, {}).state;
  }
  assert.equal(run.field.party[0].hp, hp);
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
  const exit = run.field.layout.exits[0];
  const placed = {...run, field: {...run.field, party: run.field.party.map(a => ({...a, x: exit.x, y: exit.y}))}};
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

test('recovery stays finite after arena combat drops base stats', () => {
  let run = startRun(departure('recovery'));
  const yard = run.field.groups.find(g => g.id === 'yard').enemies[0];
  for (let i = 0; i < 900 && run.field.mode === 'explore'; i++) {
    const p = run.field.party[0];
    const dx = yard.x - p.x, dy = yard.y - p.y, d = Math.hypot(dx, dy) || 1;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  assert.equal(run.field.mode, 'combat');
  for (let i = 0; i < 500 && run.field.mode === 'combat'; i++) run = tickRun(run, {attackPressed: i % 12 === 0}).state;
  for (const actor of run.field.party) {
    assert.equal(Number.isFinite(actor.recoveryShown), true);
    assert.equal(Number.isFinite(actor.baseSpeed), true);
    assert.ok(actor.recoveryShown >= 8);
  }
  const stripped = effectiveStats({id: 'hero', gear: 'charm'}, null, false);
  assert.equal(Number.isFinite(stripped.recovery), true);
  assert.equal(stripped.recovery, 14);
});

test('a party wipe ends the expedition in defeat', () => {
  let run = startRun(departure('defeat'));
  const yard = run.field.groups.find(g => g.id === 'yard').enemies[0];
  for (let i = 0; i < 900 && run.field.mode === 'explore'; i++) {
    const p = run.field.party[0];
    const dx = yard.x - p.x, dy = yard.y - p.y, d = Math.hypot(dx, dy) || 1;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  assert.equal(run.field.mode, 'combat');
  run = {...run, field: {...run.field, party: run.field.party.map(a => ({...a, hp: 0})), arena: {...run.field.arena, party: run.field.arena.party.map(a => ({...a, hp: 0}))}}};
  run = tickRun(run, {}).state;
  assert.equal(run.result?.kind, 'defeat');
});

test('diagonal movement slides out of a corner instead of sticking', () => {
  const p = {x: 200, y: 400};
  const blocks = [[230, 400, 12, 28], [200, 430, 28, 12]];
  move(p, 24, 24, blocks);
  assert.ok(p.x > 200 || p.y > 400);
  assert.ok(Math.hypot(p.x - 200, p.y - 400) > 8);
});

test('clearing a fight offers each living cat a separate Instinct choice', () => {
  let run = startRun(departure('queue'));
  const yard = run.field.groups.find(g => g.id === 'yard').enemies[0];
  for (let i = 0; i < 900 && run.field.mode === 'explore'; i++) {
    const p = run.field.party[0];
    const dx = yard.x - p.x, dy = yard.y - p.y, d = Math.hypot(dx, dy) || 1;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  assert.equal(run.field.mode, 'combat');
  for (let i = 0; i < 500 && run.field.mode === 'combat'; i++) run = tickRun(run, {attackPressed: i % 12 === 0}).state;
  assert.equal(run.field.choice?.actorId, 'hero');
  assert.equal(run.field.expeditionXp, 1);
  run = chooseRunInstinct(run, 'PLACEHOLDER_INSTINCT_REACH').state;
  assert.equal(run.field.instincts.hero.owned.PLACEHOLDER_INSTINCT_REACH, 1);
  assert.equal(run.field.choice?.actorId, 'kaya');
  run = chooseRunInstinct(run, 'PLACEHOLDER_INSTINCT_DODGE').state;
  assert.equal(run.field.instincts.kaya.owned.PLACEHOLDER_INSTINCT_DODGE, 1);
  assert.equal(run.field.choice, null);
});

test('clearings stay irregular and rooms keep readable names', () => {
  const layout = generateLayout('ra-08');
  const yard = layout.rooms.find(r => r.id === 'yard');
  assert.equal(roomAt(layout, yard.x, yard.y)?.name, 'Delivery yard');
  const corners = [
    [yard.left + 4, yard.top + 4],
    [yard.right - 4, yard.top + 4],
    [yard.left + 4, yard.bottom - 4],
    [yard.right - 4, yard.bottom - 4],
  ];
  assert.ok(corners.some(([x, y]) => !inClearing(layout, x, y)));
  assert.ok(layout.road.length >= 5);
  const xs = layout.road.map(pt => pt[0]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 40);
  for (const group of layout.encounters) {
    const site = layout.sites.find(s => s.room === group.room);
    for (const enemy of group.enemies) {
      if (site) assert.ok(Math.hypot(enemy.x - site.x, enemy.y - site.y) > 48, group.id);
    }
  }
  const rescue = layout.rescue;
  assert.ok(Math.hypot(rescue.x - layout.spawn.x, rescue.y - layout.spawn.y) > 36);
});

test('encounter plants stand clear of props and the bunker fern can warn', () => {
  for (const seed of ['ra-08', 'alpha', 'bravo']) {
    const layout = generateLayout(seed);
    const blocks = solidBlocks(layout);
    for (const group of layout.encounters) {
      for (const enemy of group.enemies) {
        assert.equal(walkable(layout, enemy.x, enemy.y, blocks), true, seed + ' ' + group.id);
        assert.ok(layout.breakables.every(prop => Math.hypot(enemy.x - prop.x, enemy.y - prop.y) > 36), seed + ' ' + group.id);
      }
    }
  }
  let run = startRun(departure('fernwarn'));
  const fern = run.field.groups.find(g => g.id === 'bunker').enemies[0];
  run = {...run, field: {...run.field, party: run.field.party.map((a, i) => ({...a, x: fern.x - 16 - i * 18, y: fern.y + 64}))}};
  for (let i = 0; i < 180 && run.field.mode === 'explore'; i++) run = tickRun(run, {moveY: -1}).state;
  assert.equal(run.field.mode, 'combat');
  let warned = false;
  for (let i = 0; i < 240; i++) {
    run = tickRun(run, {}).state;
    if (run.field.arena?.enemies.some(enemy => enemy.telegraph)) { warned = true; break; }
    if (run.field.mode !== 'combat') break;
  }
  assert.equal(warned, true);
  assert.ok(PROVISIONAL.enemyTuning.fernPreferredDistance < PROVISIONAL.engageDistance);
});

test('walking into an encounter room starts combat once the plant is in view', () => {
  let run = startRun(departure('engage'));
  const yard = run.field.groups.find(g => g.id === 'yard').enemies[0];
  for (let i = 0; i < 900 && run.field.mode === 'explore'; i++) {
    const p = run.field.party[0];
    const dx = yard.x - p.x, dy = yard.y - p.y, d = Math.hypot(dx, dy) || 1;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  assert.equal(run.field.mode, 'combat');
  assert.ok(Math.hypot(run.field.party[0].x - yard.x, run.field.party[0].y - yard.y) <= PROVISIONAL.engageDistance + 8);
});

test('owner decisions stay listed as placeholders', () => {
  assert.ok(OWNER_DECISIONS.length >= 4);
  assert.equal(PROVISIONAL.injured.id, 'PLACEHOLDER_INJURED_CAT');
  assert.ok(blankInstincts([{id: 'hero'}]).hero);
  assert.ok(blocksOf(startRun(departure('blocks'))).length > 10);
});

test('Instinct proposals use functional names and numerical effects', () => {
  assert.equal(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_REACH.label, 'Long Reach');
  assert.match(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_REACH.detail, /\+4 px/);
  assert.equal(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_DODGE.label, 'Quick Dodge');
  assert.match(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_DODGE.detail, /-15%/);
  assert.equal(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_SKILL.label, 'Wide Skill');
  assert.match(PROVISIONAL.instincts.PLACEHOLDER_INSTINCT_SKILL.detail, /\+8 px/);
  assert.match(PROVISIONAL.evolution.detail, /\+6 px/);
  assert.match(PROVISIONAL.evolution.detail, /-22%/);
});
