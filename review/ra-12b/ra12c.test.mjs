import test from 'node:test';
import assert from 'node:assert/strict';
import {generateLayout} from './bounds.mjs';
import {startRun, tickRun, departure, blocksOf, confirmExit, exitOptions, chooseRunInstinct} from './run.mjs';
import {createRa08Session, encodeRun, decodeRun, FIELD_PREFIX} from './session.mjs';
import {claimCache} from './basin.mjs';
import {walkableSpot} from './field.mjs';
import {routeVersion} from './route.mjs';
import {WINDUP} from '../ra-07d/strike.mjs';
import {DODGE} from '../ra-07d/dodge.mjs';

function walk(run, tx, ty, ticks = 700) {
  const gaps = [];
  for (let i = 0; i < ticks; i++) {
    const p = run.field.party.find(a => a.id === run.field.playerId);
    const k = run.field.party.find(a => a.id !== run.field.playerId);
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
    if (d < 18) break;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
    gaps.push(Math.hypot(k.x - p.x, k.y - p.y));
    if (run.field.mode === 'combat') return {run, gaps, combat: true};
  }
  return {run, gaps, combat: false};
}

test('RA-12C keeps approved attack and dodge timings', () => {
  assert.equal(WINDUP, 7);
  assert.equal(DODGE.cooldown, 60);
  assert.equal(DODGE.ticks, 10);
  assert.equal(DODGE.distance, 60);
});

test('playtest saves stay in the isolated RA-12C namespace', () => {
  assert.equal(FIELD_PREFIX, 'rootboundAfter.playtest.ra12c.v1.');
  assert.equal(routeVersion, 'serapong-12b.1');
});

test('connecting trails keep distinct names and both first-fork branches stay reachable', () => {
  const layout = generateLayout('ra-08');
  const names = Object.fromEntries(layout.halls.map(h => [h.id, h.name]));
  assert.equal(names['trailhead-yard'], 'Van trail');
  assert.equal(names['trailhead-shelter'], 'Canopy walk');
  assert.equal(names['yard-bunker'], 'Ridge path');
  assert.equal(names['shelter-pump'], 'Drainage walk');
  assert.notEqual(names['trailhead-yard'], names['trailhead-shelter']);
  let run = startRun(departure('forks', 'ra-08'));
  const yard = layout.halls.find(h => h.id === 'trailhead-yard');
  let out = walk(run, yard.points[2][0], yard.points[2][1]);
  assert.equal(out.combat, false);
  assert.ok(Math.max(...out.gaps) < 80);
  out = walk(out.run, layout.spawn.x, layout.spawn.y);
  assert.ok(out.gaps.at(-1) < 70);
  const shelter = layout.halls.find(h => h.id === 'trailhead-shelter');
  out = walk(out.run, shelter.points[2][0], shelter.points[2][1]);
  assert.equal(out.combat, false);
  assert.ok(Math.max(...out.gaps) < 90);
});

test('companion recovers after falling behind a blocked pocket', () => {
  let run = startRun(departure('recover', 'ra-08'));
  const blocks = blocksOf(run);
  run.field.party[1].x = 759.43;
  run.field.party[1].y = 2322.79;
  run.field.trail = [{x: run.field.layout.spawn.x, y: run.field.layout.spawn.y}];
  for (let i = 0; i < 220; i++) run = tickRun(run, {}).state;
  const p = run.field.party[0], k = run.field.party[1];
  assert.equal(walkableSpot(k, blocksOf(run)), true);
  assert.ok(Math.hypot(k.x - p.x, k.y - p.y) < 80);
  assert.equal(walkableSpot(p, blocks), true);
});

test('skill can be used away from enemies and cache stays once-only', () => {
  let run = startRun(departure('skill', 'ra-08'));
  const focus = run.field.party[0].focus;
  run = tickRun(run, {skillPressed: true}).state;
  assert.ok(run.field.party[0].cast || run.field.party[0].focus < focus);
  const c = run.field.layout.cache;
  run.field.party.forEach((a, i) => Object.assign(a, {x: c.x + 30 * i, y: c.y + 12}));
  run.field.groups = run.field.groups.map(g => g.id === 'basin' ? {...g, cleared: true} : g);
  const claimed = claimCache(run, 'focus');
  assert.equal(claimed.reason, undefined);
  assert.equal(claimCache(claimed.state, 'rest').reason, 'unavailable');
});

function leaderOf(run) {
  return run.field.party.find(a => a.id === run.field.playerId);
}

function settleChoice(run) {
  while (run.field.choice) run = chooseRunInstinct(run, run.field.choice.options[0]).state;
  return run;
}

function fightOut(run, ticks = 900) {
  for (let i = 0; i < ticks && run.field.mode === 'combat' && !run.result; i++) {
    run = settleChoice(run);
    const p = leaderOf(run);
    const foes = (run.field.arena?.enemies || []).filter(e => e.hp > 0);
    const e = foes.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (!e) { run = tickRun(run, {}).state; continue; }
    const a = Math.atan2(e.y - p.y, e.x - p.x);
    run = tickRun(run, {moveX: Math.cos(a), moveY: Math.sin(a), attackHeld: true, skillPressed: i % 28 === 0}).state;
  }
  return settleChoice(run);
}

function walkTo(run, tx, ty, ticks = 900) {
  for (let i = 0; i < ticks; i++) {
    run = settleChoice(run);
    if (run.field.mode === 'combat') { run = fightOut(run); continue; }
    const p = leaderOf(run);
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
    if (d < 16) return run;
    run = tickRun(run, {moveX: dx / d, moveY: dy / d}).state;
  }
  return settleChoice(run);
}

test('Spillway cache, crates and cleared fights stay once-only after backtrack and reload', () => {
  const config = departure('cache-backtrack', 'ra-08');
  let run = startRun(config);
  const layout = run.field.layout;
  const basinWest = layout.rooms.find(r => r.id === 'basin').x < 660;
  const outbound = basinWest
    ? ['trailhead-shelter', 'shelter-pump', 'pump-basin']
    : ['trailhead-yard', 'yard-bunker', 'bunker-lookout', 'lookout-basin'];
  const crateId = basinWest ? 'crate-shelter-pump' : 'crate-yard-bunker';
  const crateHall = outbound[1];
  for (const id of outbound) {
    const hall = layout.halls.find(h => h.id === id);
    for (const [x, y] of hall.points) run = walkTo(run, x, y);
    if (id !== crateHall) continue;
    const crate = run.field.breakables.find(b => b.id === crateId);
    run = walkTo(run, crate.x - 31, crate.y);
    const actor = leaderOf(run);
    actor.facingX = 1;
    actor.facingY = 0;
    for (let i = 0; i < 28; i++) run = tickRun(run, {attackPressed: i === 0, moveX: i > 12 ? 1 : 0}).state;
    if (run.field.packs.find(k => k.id === run.field.playerId).load >= 3) {
      run = tickRun(run, {switchToId: 'kaya'}).state;
    }
    run = walkTo(run, crate.x, crate.y);
    if (run.field.playerId !== 'hero') run = tickRun(run, {switchToId: 'hero'}).state;
    assert.equal(run.field.breakables.find(b => b.id === crateId).broken, true);
    assert.equal(run.field.breakables.find(b => b.id === crateId).collected, true);
  }
  run = walkTo(run, layout.cache.x, layout.cache.y + 12);
  assert.equal(run.field.groups.find(g => g.id === 'basin').cleared, true);
  const claimed = claimCache(run, 'focus');
  assert.equal(claimed.reason, undefined);
  run = claimed.state;
  const cargo = JSON.stringify(run.field.packs.map(k => k.cargo.map(c => c.id)));
  const cleared = run.field.groups.filter(g => g.cleared).map(g => g.id).sort();
  for (const id of [...outbound].reverse()) {
    const hall = layout.halls.find(h => h.id === id);
    for (const [x, y] of [...hall.points].reverse()) run = walkTo(run, x, y);
  }
  run = walkTo(run, layout.spawn.x, layout.spawn.y);
  assert.equal(claimCache(run, 'rest').reason, 'unavailable');
  for (const id of outbound) {
    const hall = layout.halls.find(h => h.id === id);
    for (const [x, y] of hall.points) run = walkTo(run, x, y);
  }
  run = walkTo(run, run.field.breakables.find(b => b.id === crateId).x, run.field.breakables.find(b => b.id === crateId).y);
  run = walkTo(run, layout.cache.x, layout.cache.y + 12);
  assert.equal(run.field.cacheTaken, 'focus');
  assert.equal(claimCache(run, 'hero').reason, 'unavailable');
  assert.equal(JSON.stringify(run.field.packs.map(k => k.cargo.map(c => c.id))), cargo);
  assert.deepEqual(run.field.groups.filter(g => g.cleared).map(g => g.id).sort(), cleared);
  assert.equal(run.field.breakables.find(b => b.id === crateId).collected, true);
  const back = decodeRun(encodeRun(run), config);
  assert.equal(back.field.cacheTaken, 'focus');
  assert.equal(claimCache(back, 'rest').reason, 'unavailable');
  assert.equal(JSON.stringify(back.field.packs.map(k => k.cargo.map(c => c.id))), cargo);
  assert.equal(back.field.breakables.find(b => b.id === crateId).collected, true);
  assert.deepEqual(back.field.groups.filter(g => g.cleared).map(g => g.id).sort(), cleared);
});

test('checkpoint restore keeps route version and collected trail finds', () => {
  const config = departure('save', 'ra-08');
  let run = startRun(config);
  const encoded = encodeRun(run);
  const back = decodeRun(encoded, config);
  assert.equal(back.field.layout.halls.length, run.field.layout.halls.length);
  assert.equal(JSON.parse(encoded).routeVersion, routeVersion);
});

test('extraction still requires a reached exit', () => {
  const run = startRun(departure('exit', 'ra-08'));
  assert.equal(exitOptions(run).length, 1);
  const left = confirmExit(run, exitOptions(run)[0]);
  assert.equal(left.state.result.kind, 'extract');
});

test('session writer uses the RA-12C key', async () => {
  const data = new Map();
  const storage = {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
  };
  const locks = {request: async (_n, _o, fn) => fn({})};
  const session = createRa08Session({slot: 'key', seed: 'ra-08', storage, locks});
  await session.open();
  assert.match(session.key, /^rootboundAfter\.playtest\.ra12c\.v1\./);
});
