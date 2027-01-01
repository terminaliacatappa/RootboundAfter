// RA-04K integrated session. One runtime, one lifecycle owner.
// Storage is injected. Never reads the player camp key from the browser.

import { createCampRuntime } from '../ra-04f/runtime.mjs';
import { createCombatPresentationAdapter } from '../ra-04i/adapter.mjs';
import { createExpeditionCombatPresenter } from '../ra-04j/presenter.mjs';
import { createRecoveryCoordinator } from './coordinator.mjs';
import { createRecoveryView } from './view.mjs';

export const HARNESS_STARTING_FOCUS = 1;

function requireFocus(startingFocus) {
  if (startingFocus === undefined || startingFocus === null) {
    throw new TypeError('Starting Focus fixture is required');
  }
  return startingFocus;
}

function observeLifecycle(target, runtime, after) {
  const handlers = new Map();
  return {
    get visibilityState() { return target.visibilityState; },
    addEventListener(type, handler) {
      const wrapped = async (event) => {
        const pending = handler(event);
        await pending;
        await after();
      };
      handlers.set(handler, wrapped);
      target.addEventListener(type, wrapped);
    },
    removeEventListener(type, handler) {
      const wrapped = handlers.get(handler);
      if (wrapped) target.removeEventListener(type, wrapped);
      handlers.delete(handler);
    },
  };
}

export function createIntegratedSession({
  arena, recordResidentEvents, createPresenter=createExpeditionCombatPresenter,
  storage,
  locks,
  instanceId = 'ra04k',
  startingFocus,
  createCamp,
  hero = { name: 'Freddie', design: {} },
  random,
  now,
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
  enemyDelayMs,
  animationMs,
  autoEnemy,
  clock,
  onResult,
  onChange,
} = {}) {
  const focusFixture = requireFocus(startingFocus);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new TypeError('injected storage is required');
  }

  const runtime = createCampRuntime({
    arena,recordResidentEvents,
    storage,
    locks,
    instanceId,
    hero,
    random,
    now,
  });

  let camp = null;
  let presenter = null;
  let coordinator = null;
  let destroyed = false;
  let initCount = 0;
  const results = [];

  const view = recoveryView ?? (recoveryRoot
    ? createRecoveryView({
      root: recoveryRoot,
      document: documentTarget ?? recoveryRoot.ownerDocument,
      tokens: () => runtime.tokens(),
    })
    : null);

  coordinator = createRecoveryCoordinator({
    runtime,
    view,
    onChange,
  });

  async function afterLifecycle() {
    if (destroyed) return;
    coordinator.syncLifecycle();
  }

  if (attachLifecycle && documentTarget && windowTarget) {
    runtime.attach({
      document: observeLifecycle(documentTarget, runtime, afterLifecycle),
      window: observeLifecycle(windowTarget, runtime, afterLifecycle),
    });
  }

  presenter = createPresenter({
    runtime,
    root: battleRoot,
    view: battleView,
    document: documentTarget ?? globalThis.document,
    window: windowTarget ?? globalThis.window,
    background,
    reducedMotion,
    clock,
    enemyDelayMs,
    animationMs,
    autoEnemy,
    onResult: onResult ?? ((payload) => {
      results.push(payload);
      if (battleRoot) battleRoot.hidden = true;
      camp?.open('expedition');
      if (!coordinator.getState().syncing) coordinator.syncLifecycle();
    }),
    onFailure: () => {
      coordinator.syncLifecycle();
    },
  });

  const combat = createCombatPresentationAdapter((payload) => presenter.present(payload));

  if (typeof createCamp === 'function' && campRoot) {
    camp = createCamp({
      root: campRoot,
      hero,
      battle() { throw new Error('legacy battle must not launch'); },
      runtime,
      combat,
      startingFocus: focusFixture,
      onCampAction: () => coordinator.render(),
    });
  }

  coordinator.bind({ camp, presenter });

  let loading;
  async function load() {
    if (destroyed) return { status: 'rejected', reason: 'destroyed' };
    if (!loading) loading = initialize();
    await loading;
    return runtime.getState();
  }

  async function initialize() {
    if (destroyed) return { status: 'rejected', reason: 'destroyed' };
    initCount += 1;
    if (documentTarget?.visibilityState === 'hidden') {
      coordinator.syncLifecycle();
      return runtime.getState();
    }
    await runtime.load();
    if (!destroyed) coordinator.syncLifecycle();
  }

  async function destroy() {
    if (destroyed) return;
    destroyed = true;
    coordinator.destroy();
    presenter.destroy();
    camp?.destroy();
    if (typeof runtime.detach === 'function') await runtime.detach();
  }

  return {
    runtime,
    get camp() { return camp; },
    presenter,
    coordinator,
    combat,
    results,
    startingFocus: focusFixture,
    get initCount() { return initCount; },
    load,
    destroy,
    sync() { return coordinator.syncLifecycle(); },
  };
}
