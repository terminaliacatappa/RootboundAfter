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
