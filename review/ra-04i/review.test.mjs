import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fundedCamp, openExpeditionCamp, openGuardedCamp, stored, destroyRa04iSessions, tap, waitFor } from './helpers.mjs';
import { createCombatPresentationAdapter } from './adapter.mjs';

test.afterEach(destroyRa04iSessions);

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

test('playable default path, tutorial, preview and RA-04G diagnostic stay unchanged', async () => {
  const game = await read('play/game.js');
  const camp = await read('camp.js');
  const html = await read('play/index.html');
  const battle = await read('battle.js');
  assert.equal(game.includes('camp=createCamp({root:byId(\'camp\'),hero,battle,refresh})'), true);
  assert.equal(game.includes('runtime:'), false);
  assert.equal(game.includes('startingFocus'), false);
  assert.equal(game.includes("if(preview){"), true);
  assert.equal(game.includes('tutorial:true'), true);
  assert.equal(camp.includes('ra-04f'), false);
  assert.equal(camp.includes('createCampRuntime'), false);
  assert.equal(html.includes('type="module"'), false);
  assert.equal(battle.includes('confirmPlayerAction'), false);
});

test('combat adapter rejects incomplete handoff payloads', () => {
  const adapter = createCombatPresentationAdapter(() => {});
  assert.throws(() => adapter.present({ kind: 'start' }), /tokens-required/);
  assert.throws(() => adapter.present({ kind: 'fight', generation: 1, rev: 1 }), /kind-invalid/);
});

test('injected camp without starting Focus does not start combat on open', async () => {
  const session = await openExpeditionCamp(fundedCamp(), { startingFocus: null });
  await session.runtime.depart(session.runtime.tokens());
  session.camp.open('expedition');
  assert.equal(stored(session.storage).run.pending, false);
  assert.equal(session.combat.calls.length, 0);
});

test('RA-04H runtime injection without Focus or combat keeps expedition guarded', async () => {
  const session = await openGuardedCamp(fundedCamp());
  session.camp.open('expedition');
  assert.equal(session.root.button('depart').disabled, true);
});

test('a Focus policy fixture is consulted instead of a production default', async () => {
  const seen = [];
  const session = await openExpeditionCamp(fundedCamp(), {
    startingFocus: (context) => {
      seen.push(context.kind);
      return 4;
    },
  });
  session.camp.open('expedition');
  await tap(session, 'depart');
  await waitFor(() => stored(session.storage).run);
  await tap(session, 'route:0:0');
  await waitFor(() => session.runtime.getState().mode === 'resume');
  assert.equal(seen.includes('start'), true);
  assert.equal(stored(session.storage).run.checkpoint.combatants.some((unit) => unit.focus === 4), true);
});
