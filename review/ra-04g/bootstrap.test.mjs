// RA-04G playable bootstrap and ownership tests. Does not modify existing tests.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMemoryStorage, createMemoryLocks, namedError } from '../ra-03f/helpers.mjs';
import { createInitialCamp } from '../ra-04e/camp.mjs';
import { SAVE_KEY } from '../ra-03f/storage.mjs';
import { SCREENS } from '../ra-04f/presentation.mjs';
import { createCampRuntime } from '../../play/camp-runtime.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFile(join(root, rel), 'utf8');

async function loadOwnership() {
  const url = pathToFileURL(join(root, 'play/camp-runtime.mjs')).href;
  return import(`${url}?t=${Date.now()}-${Math.random()}`);
}

function fundedCamp(extra = {}) {
  return { ...createInitialCamp(), rev: 1, ...extra };
}

function createEventTarget(extra = {}) {
  const listeners = new Map();
  return {
    visibilityState: extra.visibilityState ?? 'visible',
    addEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    removeEventListener(type, handler) {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((entry) => entry !== handler));
    },
    dispatch(type, event = {}) {
      for (const handler of [...(listeners.get(type) ?? [])]) handler({ type, ...event });
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
  };
}

function createLifecyclePair(visibilityState = 'visible') {
  return {
    document: createEventTarget({ visibilityState }),
    window: createEventTarget(),
  };
}

async function started(save, extra = {}) {
  const ownership = extra.ownership ?? await loadOwnership();
  await ownership.resetOwnedRuntime();
  const storage = extra.storage ?? createMemoryStorage(save ? { [SAVE_KEY]: JSON.stringify(save) } : {});
  const locks = extra.locks === undefined ? createMemoryLocks() : extra.locks;
  const pair = extra.pair ?? createLifecyclePair(extra.visibilityState ?? 'visible');
  const session = await ownership.startPlayableRuntime({
    enabled: extra.enabled ?? true,
    preview: extra.preview === true,
    embedded: extra.embedded === true,
    hero: extra.hero ?? { name: 'Mochi', design: { coat: '#abcdef' } },
    storage,
    locks,
    instanceId: extra.instanceId ?? 'session-a',
    createRunId: extra.createRunId,
    now: extra.now,
    random: extra.random,
    chooseBird: extra.chooseBird,
    document: pair.document,
    window: pair.window,
    render: false,
  });
  return { ownership, storage, locks, pair, session };
}

test('boot-modules.mjs stays the RA-04B entry and does not import RA-04F', async () => {
  const boot = await read('play/boot-modules.mjs');
  const game = await read('play/game.js');
  const camp = await read('camp.js');
  const ownership = await read('play/camp-runtime.mjs');
  assert.equal(boot.includes('ra-04f'), false);
  assert.equal(game.includes('ra-04f'), false);
  assert.equal(camp.includes('ra-04f'), false);
  assert.equal(boot.includes('createCampRuntime'), false);
  assert.equal(game.includes("await import('./boot-modules.mjs')"), true);
  assert.equal((game.match(/import\('\.\/boot-modules\.mjs'\)/g) || []).length, 1);
  assert.equal(game.includes("await import('./camp-runtime.mjs')"), true);
  assert.equal(ownership.includes("from '../review/ra-04f/runtime.mjs'"), true);
  assert.equal(typeof createCampRuntime, 'function');
});

test('classic boot order still awaits RA-04B before camp creation', async () => {
  const source = await read('play/game.js');
  const bootStart = source.indexOf('async function boot(){');
  const bootEnd = source.indexOf('boot().catch(');
  const boot = source.slice(bootStart, bootEnd);
  const previewExit = boot.indexOf('connectPreview();requestAnimationFrame(frame);return');
  const renderer = boot.indexOf('startRenderer(buffer);');
  const dynamicImport = boot.indexOf("runtimeModules=await import('./boot-modules.mjs');");
  const optIn = boot.indexOf('if(runtimeDevOptIn()){');
  const campCreate = boot.indexOf('camp=createCamp(');
  assert.ok(previewExit >= 0);
  assert.ok(renderer > previewExit);
  assert.ok(dynamicImport > renderer);
  assert.ok(optIn > dynamicImport);
  assert.ok(campCreate > optIn);
  assert.match(source, /boot\(\)\.catch\(e=>\{byId\('error'\)\.hidden=false;console\.error\(e\)\}\)/);
});

test('opt-in path skips createCamp and default path still creates camp', async () => {
  const source = await read('play/game.js');
  const optInBlock = source.slice(source.indexOf('if(runtimeDevOptIn()){'), source.indexOf('camp=createCamp('));
  assert.equal(optInBlock.includes('createCamp'), false);
  assert.equal(optInBlock.includes('startPlayableRuntime'), true);
  assert.equal(source.includes("get('ra04g')==='1'"), true);
  assert.equal(source.includes('rootboundAfter.ra04g.dev'), true);
});

test('preview still returns before module import and camp creation', async () => {
  const source = await read('play/game.js');
  const previewReturn = source.indexOf("if(preview){");
  const moduleImport = source.indexOf("runtimeModules=await import('./boot-modules.mjs');");
  assert.ok(previewReturn >= 0 && moduleImport > previewReturn);
  assert.equal(source.includes("window.parent!==window&&location.search==='?preview'"), true);
});

test('existing input reset listeners stay in place', async () => {
  const source = await read('play/game.js');
  assert.equal(source.includes("window.addEventListener('blur',resetInput);"), true);
  assert.equal(source.includes("document.addEventListener('visibilitychange',resetInput);"), true);
  assert.equal(source.includes("window.addEventListener('pagehide',resetInput);"), true);
});

test('developer opt-in is off by default and accepts only explicit flags', async () => {
  const ownership = await loadOwnership();
  assert.equal(ownership.isRuntimeOptIn({ search: '', sessionStorage: { getItem: () => null } }), false);
  assert.equal(ownership.isRuntimeOptIn({ search: '?preview', sessionStorage: { getItem: () => null } }), false);
  assert.equal(ownership.isRuntimeOptIn({ search: '?ra04g=1' }), true);
  assert.equal(ownership.isRuntimeOptIn({
    search: '',
    sessionStorage: { getItem: (key) => key === 'rootboundAfter.ra04g.dev' ? '1' : null },
  }), true);
});

test('disabled start does not construct a runtime or write a save', async () => {
  const { storage, locks, session } = await started(null, { enabled: false });
  assert.equal(session.skipped, true);
  assert.equal(session.reason, 'disabled');
  assert.equal(session.runtime, null);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(locks.held.size, 0);
});

test('preview and embedded sessions never construct a writer', async () => {
  const preview = await started(fundedCamp(), { preview: true, instanceId: 'preview' });
  assert.equal(preview.session.skipped, true);
  assert.equal(preview.session.reason, 'preview');
  assert.equal(preview.locks.held.size, 0);

  const embedded = await started(fundedCamp(), { embedded: true, instanceId: 'embed' });
  assert.equal(embedded.session.skipped, true);
  assert.equal(embedded.session.reason, 'embedded');
  assert.equal(embedded.locks.held.size, 0);
});

test('construction binds hero, clock, random and bird chooser without writing', async () => {
  let chose = 0;
  const { session, storage, locks } = await started(null, {
    chooseBird: async () => {
      chose += 1;
      return 'myna';
    },
    now: () => 123,
    random: () => 0.25,
  });
  assert.equal(session.skipped, false);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(session.runtime.getHero().name, 'Mochi');
  assert.equal(session.runtime.getHero().design.coat, '#abcdef');
  assert.equal(session.loaded.status, 'missing');
  assert.equal(session.loaded.presentation.screen, SCREENS.FIRST_CAMP);
  assert.equal(locks.held.size, 1);
  assert.equal(chose, 0);
});

test('playable profile field d binds as the hero design', async () => {
  const ownership = await loadOwnership();
  assert.deepEqual(ownership.bindPlayableHero({ name: 'Freddie', d: { coat: '#c99d62' } }), {
    name: 'Freddie',
    d: { coat: '#c99d62' },
  });
});

test('safe storage wrapper rethrows access errors instead of reporting a missing save', async () => {
  const ownership = await loadOwnership();
  const storage = ownership.createSafeBrowserStorage(() => {
    throw namedError('SecurityError', 'denied');
  });
  assert.throws(() => storage.getItem(SAVE_KEY), { name: 'SecurityError' });
});

test('missing Web Locks stay read-only', async () => {
  const { session, storage } = await started(fundedCamp(), { locks: null });
  assert.equal(session.loaded.presentation.screen, SCREENS.READ_ONLY_WRITER);
  const write = await session.runtime.inviteResident({
    generation: session.runtime.getState().generation,
    rev: session.runtime.getState().rev,
    id: 'kaya',
  });
  assert.notEqual(write.status, 'ok');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).units.kaya, undefined);
});

test('corrupt and future saves stay blocked and keep the raw value', async () => {
  const malformedStorage = createMemoryStorage({ [SAVE_KEY]: '{not-json' });
  const malformed = await started(null, { storage: malformedStorage });
  assert.equal(malformed.session.loaded.mode, 'blocked');
  assert.equal(malformed.session.loaded.presentation.screen, SCREENS.MALFORMED_OR_INACCESSIBLE);
  assert.equal(malformedStorage.getItem(SAVE_KEY), '{not-json');

  const future = {
    ...createInitialCamp(),
    rev: 4,
    run: {
      id: 'exp-1',
      step: 0,
      branch: 0,
      pending: true,
      party: [{ id: 'hero', name: 'Hero', species: 'cat', hp: 36, maxHp: 36, attack: 10, defense: 2, speed: 14 }],
      bag: {},
      bonus: [],
      stops: [[{ name: 'Old footpath', enemies: ['mimosa'], loot: { seed: 1 } }]],
      checkpoint: { version: 2 },
      battleStart: null,
    },
  };
  const futureStorage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(future) });
  const loadedFuture = await started(null, { storage: futureStorage });
  assert.equal(loadedFuture.session.loaded.mode, 'future');
  assert.equal(loadedFuture.session.loaded.presentation.screen, SCREENS.UNSUPPORTED_FUTURE);
  assert.deepEqual(JSON.parse(futureStorage.getItem(SAVE_KEY)), future);
});

test('inaccessible storage is distinct from a missing save', async () => {
  const storage = createMemoryStorage();
  storage.failGet = namedError('SecurityError');
  const { session } = await started(null, { storage });
  assert.equal(session.loaded.read.status, 'inaccessible');
  assert.equal(session.loaded.presentation.screen, SCREENS.MALFORMED_OR_INACCESSIBLE);
});

test('second runtime loses the writer and stays read-only', async () => {
  const locks = createMemoryLocks();
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const first = await started(null, { storage, locks, instanceId: 'tab-a' });
  assert.equal(first.session.runtime.getRuntimeStatus().writer.holding, true);

  const second = createCampRuntime({
    storage,
    locks,
    instanceId: 'tab-b',
  });
  const loaded = await second.load();
  assert.equal(loaded.presentation.screen, SCREENS.READ_ONLY_WRITER);
  const write = await second.inviteResident({
    generation: second.getState().generation,
    rev: second.getState().rev,
    id: 'kaya',
  });
  assert.notEqual(write.status, 'ok');
  await second.detach();
});

test('writer release lets a later session reacquire', async () => {
  const locks = createMemoryLocks();
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const first = await started(null, { storage, locks, instanceId: 'tab-a' });
  await first.ownership.resetOwnedRuntime();
  assert.equal(locks.held.size, 0);

  const second = await started(null, {
    ownership: first.ownership,
    storage,
    locks,
    instanceId: 'tab-b',
  });
  assert.equal(second.session.runtime.getRuntimeStatus().writer.holding, true);
});

test('hidden documents do not acquire the writer', async () => {
  const { session, locks } = await started(fundedCamp(), { visibilityState: 'hidden' });
  assert.equal(session.runtime.getRuntimeStatus().attached, true);
  assert.equal(session.runtime.getRuntimeStatus().suspended, true);
  assert.equal(locks.held.size, 0);
  const loaded = await session.runtime.load();
  assert.equal(loaded.status, 'rejected');
  assert.equal(locks.held.size, 0);
});

test('suspension invalidates writes and restoration reloads authoritative state', async () => {
  const { session, pair, storage } = await started(fundedCamp());
  const before = session.runtime.getState();
  pair.document.visibilityState = 'hidden';
  pair.document.dispatch('visibilitychange');
  await Promise.resolve();
  await Promise.resolve();
  const blocked = await session.runtime.inviteResident({
    generation: before.generation,
    rev: before.rev,
    id: 'kaya',
  });
  assert.ok(blocked.status === 'stale' || blocked.status === 'rejected');
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).units.kaya, undefined);

  pair.document.visibilityState = 'visible';
  pair.document.dispatch('visibilitychange');
  await new Promise((resolve) => setTimeout(resolve, 0));
  await session.runtime.getState();
  const restored = session.runtime.getState();
  assert.equal(restored.mode, 'idle');
  assert.notEqual(restored.generation, before.generation);
});

test('single initialization reuses the owned runtime', async () => {
  const ownership = await loadOwnership();
  await ownership.resetOwnedRuntime();
  const storage = createMemoryStorage({ [SAVE_KEY]: JSON.stringify(fundedCamp()) });
  const locks = createMemoryLocks();
  const pair = createLifecyclePair();
  const first = await ownership.startPlayableRuntime({
    enabled: true,
    storage,
    locks,
    instanceId: 'once',
    document: pair.document,
    window: pair.window,
    render: false,
    hero: { name: 'Freddie', design: {} },
  });
  const second = await ownership.startPlayableRuntime({
    enabled: true,
    storage,
    locks,
    instanceId: 'twice',
    document: pair.document,
    window: pair.window,
    render: false,
  });
  assert.equal(second, first);
  assert.equal(ownership.getInitializationCount(), 1);
  assert.equal(first.instanceId, 'once');
  await ownership.resetOwnedRuntime();
});

test('run IDs stay unique across factory calls', async () => {
  const ownership = await loadOwnership();
  const createRunId = ownership.createUniqueRunIdFactory('session-a', (() => {
    let n = 0;
    return () => `uuid-${++n}`;
  })());
  const ids = new Set([createRunId(), createRunId(), createRunId()]);
  assert.equal(ids.size, 3);
  assert.equal(ownership.createInstanceId(() => 'abc'), 'play-abc');
});

test('module source documents the isolated diagnostic and disabled default', async () => {
  const notes = await read('review/ra-04g/notes.md');
  const html = await read('play/index.html');
  assert.equal(notes.includes('play/?ra04g=1'), true);
  assert.equal(notes.includes('createCamp` is not called'), true);
  assert.equal(html.includes('camp-runtime'), false);
  assert.equal(html.includes('type="module"'), false);
});
