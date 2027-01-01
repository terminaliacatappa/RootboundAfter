import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(root, rel), 'utf8');

const PRODUCTION_IMPORTS = [
  '../review/ra-01/recovery.mjs',
  '../review/ra-02/focus.mjs',
  '../review/ra-03c/settlement.mjs',
  '../review/ra-03d/checkpoint.mjs',
  '../review/ra-03d/enemies.mjs',
  '../review/ra-03e/combat.mjs',
  '../review/ra-03f/storage.mjs',
  '../review/ra-03f/recovery-controller.mjs',
];

const FORBIDDEN_IMPORT = /(?:helpers\.mjs|\.test\.mjs|independent\.test|fixtures?|README|integration-plan)/i;

const EXPECTED_EXPORTS = {
  recovery: ['recoveryMode'],
  focus: ['FOCUS_MIN', 'FOCUS_MAX', 'nextFocus'],
  settlement: ['MATERIALS', 'RECEIPT_LIMIT', 'settleResult'],
  checkpoint: ['MATERIALS', 'MAX_PARTY', 'FIRST_ENEMY_SLOT', 'FOCUS_MAX', 'MAX_TURNS_PER_COMBATANT', 'validateCheckpoint'],
  enemies: ['ENEMIES'],
  combat: ['SKILL_COST', 'GUARD_HEAL', 'BALM_HEAL', 'REGROW_HEAL', 'createBattleCheckpoint', 'chooseEnemyIntent', 'resolveAction'],
  storage: ['SAVE_KEY', 'WRITER_LOCK', 'READ_STATUSES', 'canonicalSave', 'savesEqual', 'revisionOf', 'isCampStructure', 'createSaveStore'],
  recoveryController: ['createRecoveryController'],
};

const CLASSIC_PLAY_SCRIPTS = [
  '../model.js',
  '../birds/sprites.js',
  '../birds/choice.js',
  '../cast.js',
  '../ketapang.js',
  '../shore.js',
  '../estate.js',
  '../park.js',
  '../battle.js',
  '../camp.js',
  'story.js',
  'game.js',
];

test('boot-modules.mjs imports only approved production modules from review/', async () => {
  const source = await read('play/boot-modules.mjs');
  const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(imports, PRODUCTION_IMPORTS);
  for (const specifier of imports) {
    assert.equal(FORBIDDEN_IMPORT.test(specifier), false, specifier);
    assert.match(specifier, /^\.\.\/review\/ra-0[123][a-f]?\/[a-z0-9-]+\.mjs$/);
  }
  assert.equal(source.includes('helpers.mjs'), false);
  assert.equal(source.includes('.test.mjs'), false);
});

test('boot-modules.mjs does not instantiate persistence or combat systems', async () => {
  const source = await read('play/boot-modules.mjs');
  assert.equal(/\bcreateSaveStore\s*\(/.test(source), false);
  assert.equal(/\bcreateRecoveryController\s*\(/.test(source), false);
  assert.equal(/\bacquireWriter\s*\(/.test(source), false);
  assert.equal(/\bcreateBattleCheckpoint\s*\(/.test(source), false);
  assert.equal(/\bresolveAction\s*\(/.test(source), false);
  assert.equal(/\bsettleResult\s*\(/.test(source), false);
  assert.equal(source.includes('localStorage'), false);
  assert.equal(source.includes('navigator.locks'), false);
});

test('boot-modules.mjs exports the documented runtime namespaces', async () => {
  const writes = [];
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem(key) { writes.push(['get', key]); return null; },
    setItem(key, value) { writes.push(['set', key, value]); },
    removeItem(key) { writes.push(['remove', key]); },
    clear() { writes.push(['clear']); },
  };

  try {
    const moduleUrl = pathToFileURL(join(root, 'play/boot-modules.mjs')).href;
    const loaded = await import(moduleUrl);
    assert.deepEqual(Object.keys(loaded).sort(), [
      'checkpoint',
      'combat',
      'enemies',
      'focus',
      'recovery',
      'recoveryController',
      'runtimeModules',
      'settlement',
      'storage',
    ]);
    assert.equal(Object.isFrozen(loaded.runtimeModules), true);
    assert.deepEqual(Object.keys(loaded.runtimeModules), Object.keys(EXPECTED_EXPORTS));

    for (const [namespace, names] of Object.entries(EXPECTED_EXPORTS)) {
      assert.equal(loaded[namespace], loaded.runtimeModules[namespace]);
      for (const name of names) {
        assert.notEqual(loaded[namespace][name], undefined, `${namespace}.${name}`);
      }
    }

    assert.equal(typeof loaded.recovery.recoveryMode, 'function');
    assert.equal(typeof loaded.storage.createSaveStore, 'function');
    assert.equal(typeof loaded.recoveryController.createRecoveryController, 'function');
    assert.equal(typeof loaded.combat.createBattleCheckpoint, 'function');
    assert.equal(loaded.storage.SAVE_KEY, 'rootboundAfter.camp.v1');
    assert.equal(loaded.storage.WRITER_LOCK, 'rootboundAfter.writer');
    assert.equal(loaded.focus.FOCUS_MAX, 5);
    assert.deepEqual(writes, []);
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('play/game.js awaits one dynamic import after preview and before camp creation', async () => {
  const source = await read('play/game.js');
  const bootStart = source.indexOf('async function boot(){');
  const bootEnd = source.indexOf('boot().catch(');
  assert.ok(bootStart >= 0 && bootEnd > bootStart);
  const boot = source.slice(bootStart, bootEnd);

  const previewReturn = boot.indexOf("if(preview){");
  const previewExit = boot.indexOf('connectPreview();requestAnimationFrame(frame);return');
  const renderer = boot.indexOf('startRenderer(buffer);');
  const dynamicImport = boot.indexOf("runtimeModules=await import('./boot-modules.mjs');");
  const campCreate = boot.indexOf('camp=createCamp(');

  assert.ok(previewReturn >= 0);
  assert.ok(previewExit > previewReturn);
  assert.ok(renderer > previewExit);
  assert.ok(dynamicImport > renderer);
  assert.ok(campCreate > dynamicImport);

  assert.equal((source.match(/import\('\.\/boot-modules\.mjs'\)/g) || []).length, 1);
  assert.equal(source.includes('RootboundModules'), false);
  assert.equal(/setInterval\([^)]*boot-modules/.test(source), false);
  assert.equal(source.includes("addEventListener('rootbound"), false);
  assert.match(source, /boot\(\)\.catch\(e=>\{byId\('error'\)\.hidden=false;console\.error\(e\)\}\)/);
});

test('classic playable script order is unchanged and index.html has no module tag', async () => {
  const html = await read('play/index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((match) => match[1]);
  assert.deepEqual(scripts, CLASSIC_PLAY_SCRIPTS);
  assert.equal(html.includes('type="module"'), false);
  assert.equal(html.includes('boot-modules'), false);
});

test('creator, walk, birds and editor stay independent of the module bootstrap', async () => {
  const pages = ['index.html', 'walk/index.html', 'walk/walk.js', 'birds/index.html', 'birds/demo.js', 'editor/index.html', 'editor/editor.js', 'app.js'];
  for (const page of pages) {
    const source = await read(page);
    assert.equal(source.includes('boot-modules'), false, page);
    assert.equal(source.includes('review/ra-0'), false, page);
  }
});

test('boot-modules.mjs is the only new playable runtime entry', async () => {
  const game = await read('play/game.js');
  assert.equal(game.includes("from './boot-modules.mjs'"), false);
  assert.equal(game.includes('await import(\'./boot-modules.mjs\')'), true);
});
