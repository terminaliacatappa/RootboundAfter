import {remember} from '../ra-06d/memories.mjs';
// RA-04L player-facing Serapong playtest boot.
// Reuses the approved RA-04K integrated session. Storage and locks are injected
// wrappers. Starting Focus 1 is a playtest-only fixture.

import { createIntegratedSession } from '../ra-04k/session.mjs';
import {
  PLAYTEST_STARTING_FOCUS,
  browserLocksBackend,
  browserStorageBackend,
  createPlaytestLocks,
  createPlaytestStorage,
  peekPlaytestSave,
} from './isolation.mjs';

export { PLAYTEST_STARTING_FOCUS };

function entryLabel(backend) {
  try {
    return peekPlaytestSave(backend) == null ? 'Enter park' : 'Continue';
  } catch {
    return 'Enter park';
  }
}

export function createPlaytestSession({
  arena,createPresenter,
  backend,
  locks,
  instanceId = 'ra04l-playtest',
  startingFocus = PLAYTEST_STARTING_FOCUS,
  createCamp,
  document: documentTarget = null,
  window: windowTarget = null,
  campRoot = null,
  battleRoot = null,
  recoveryRoot = null,
  recoveryView = null,
  battleView = null,
  background = null,
  reducedMotion,
  attachLifecycle = true,
  random,
  enemyDelayMs,
  animationMs,
  autoEnemy,
  clock,
  onChange,
} = {}) {
  if (startingFocus !== PLAYTEST_STARTING_FOCUS) {
    throw new TypeError('Playtest starting Focus fixture must be 1');
  }
  const storage = createPlaytestStorage(backend);
  const isolatedLocks = locks == null ? locks : createPlaytestLocks(locks);
  const session = createIntegratedSession({
    arena,createPresenter,recordResidentEvents:arena?remember:undefined,
    storage,
    locks: isolatedLocks,
    instanceId,
    startingFocus,
    createCamp,
    document: documentTarget,
    window: windowTarget,
    campRoot,
    battleRoot,
    recoveryRoot,
    recoveryView,
    battleView,
    background,
    reducedMotion,
    attachLifecycle,
    random,
    enemyDelayMs,
    animationMs,
    autoEnemy,
    clock,
    onChange,
  });
  return {
    ...session,
    storage,
    backend,
    locks: isolatedLocks,
  };
}

function campIsOpen(campRoot) {
  return campRoot && campRoot.hidden !== true;
}

function battleIsOpen(battleRoot) {
  return battleRoot && battleRoot.hidden !== true;
}

export async function bootPlaytest({
  window: win = globalThis.window,
  document: doc = globalThis.document,
} = {}) {
  if (!doc?.getElementById) return null;

  const entry = doc.getElementById('entry');
  const enter = doc.getElementById('enter');
  const hub = doc.getElementById('hub');
  const openCamp = doc.getElementById('open-camp');
  const campRoot = doc.getElementById('camp');
  const battleRoot = doc.getElementById('battle');
  const recoveryRoot = doc.getElementById('recovery');
  if (!entry || !enter || !hub || !openCamp || !campRoot || !battleRoot || !recoveryRoot) {
    return null;
  }

  const raw=browserStorageBackend(win), writer=browserLocksBackend(win);
  const {backend,locks,arena,createPresenter}=new URLSearchParams(win.location?.search).get('arena')==='1'
    ? (await import('../ra-05i/presenter.mjs')).actionSlice(raw,writer)
    : {backend:raw,locks:writer};
  let session = null;
  let entered = false;
  let model, park;

  function syncChrome() {
    const record = session?.coordinator?.current?.() ?? null;
    const overlay = record?.surface === 'overlay';
    const showPlay = entered && !overlay && !campIsOpen(campRoot) && !battleIsOpen(battleRoot);
    entry.hidden = entered;
    hub.hidden = !showPlay;
    park?.show(showPlay);
    if (!entered) {
      enter.disabled = false;
      enter.textContent = entryLabel(backend);
    }
  }

  async function enterCamp() {
    if (session) return session;
    enter.disabled = true;
    let background = null;
    try { background = win.estate?.().toDataURL?.() ?? null; } catch {}
    session = createPlaytestSession({
      arena,createPresenter,
      backend,
      locks,
      instanceId: `ra04l-${Date.now().toString(36)}`,
      createCamp: win.createCamp,
      document: doc,
      window: win,
      campRoot,
      battleRoot,
      recoveryRoot,
      background,
      reducedMotion: win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true,
      onChange: syncChrome,
    });
    entered = true;
    if (!doc.hidden) await session.load();
    else session.sync();
    const state = session.runtime.getState();
    if (session.camp && model) {
      const { createPark } = await import('./park.mjs');
      park = createPark(hub, session.camp, model, syncChrome,()=>session.runtime.getCommittedSnapshot().save);
      if (!state.save?.run && !state.save?.report) session.camp.close();
    }
    syncChrome();
    return session;
  }

  enter.disabled = true;
  enter.textContent = 'Loading…';
  const controller = new AbortController();
  const timeout = win.setTimeout(() => controller.abort(), 15000);
  const retry = doc.getElementById('retry-load');
  try {
    const res = await win.fetch('../../freddie.glb', {signal:controller.signal});
    if (!res.ok) throw new Error('Model unavailable');
    model = await res.arrayBuffer();
    win.prepareActors(model);
    if (typeof win.createCamp !== 'function' || !win.Park) throw new Error('Park unavailable');
  } catch {
    enter.textContent = 'Couldn’t load the park';
    retry.hidden = false;
    return null;
  } finally {
    win.clearTimeout(timeout);
  }
  retry.hidden = true;
  enter.disabled = false;
  enter.textContent = entryLabel(backend);

  enter.addEventListener('click', () => { void enterCamp(); });
  openCamp.addEventListener('click', () => {
    session?.camp?.open(session.runtime.getState().save?.run || session.runtime.getState().save?.report ? 'expedition' : 'camp');
    syncChrome();
  });
  campRoot.addEventListener('click', () => {
    win.setTimeout?.(syncChrome, 0);
  });
  battleRoot.addEventListener('click', () => {
    win.setTimeout?.(syncChrome, 0);
  });

  new MutationObserver(syncChrome).observe(campRoot, { attributes: true, attributeFilter: ['hidden'] });
  const api = {
    get session() { return session; },
    get runtime() { return session?.runtime; },
    get camp() { return session?.camp; },
    get presenter() { return session?.presenter; },
    get coordinator() { return session?.coordinator; },
    backend,
    enterCamp,
    syncChrome,
    startingFocus: PLAYTEST_STARTING_FOCUS,
  };
  win.RA04LPlaytest = api;
  syncChrome();
  return api;
}

if (typeof document !== 'undefined' && document.getElementById?.('entry')) {
  import("./grove-depth.mjs").then(m => m.renderGrove(document)).catch(() => {});
  void bootPlaytest();
}
