import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExpeditionCombatPresenter } from './presenter.mjs';
import { createRecordingView, startedBattle, handoffFromRuntime, destroyRa04jSessions } from './helpers.mjs';

test.afterEach(destroyRa04jSessions);

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(repo, rel), 'utf8');

test('presenter source never uses Math.random or legacy battle resolution', async () => {
  const presenter = await read('review/ra-04j/presenter.mjs');
  const view = await read('review/ra-04j/view.mjs');
  const model = await read('review/ra-04j/model.mjs');
  assert.equal(presenter.includes('Math.random'), false);
  assert.equal(view.includes('Math.random'), false);
  assert.equal(model.includes('Math.random'), false);
  assert.equal(presenter.includes('startBattle('), false);
  assert.equal(presenter.includes('acknowledgeResult'), false);
  assert.equal(presenter.includes('window.startBattle'), false);
});

test('playable files were not switched onto the expedition presenter', async () => {
  const game = await read('play/game.js');
  const boot = await read('play/boot-modules.mjs');
  assert.equal(game.includes('review/ra-04j'), false);
  assert.equal(boot.includes('ra-04j'), false);
});

test('destroy during a scheduled enemy turn suppresses the late confirm', async () => {
  const ctx = await startedBattle({ focus: 1 });
  const view = createRecordingView();
  const presenter = createExpeditionCombatPresenter({
    runtime: ctx.runtime,
    view,
    enemyDelayMs: 30,
    animationMs: 0,
    reducedMotion: false,
  });
  presenter.present(handoffFromRuntime(ctx.runtime, 'resume'));
  presenter.destroy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(ctx.runtime.getState().save.run.checkpoint.seq, 0);
});
