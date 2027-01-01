/**
 * Rootbound After — RA-04G playable runtime ownership.
 *
 * Loaded only from play/game.js after the existing RA-04B bootstrap, and only
 * when the developer opt-in is present. Importing this module does not read or
 * write camp storage, acquire Web Locks, or construct a runtime.
 *
 * The approved RA-04F runtime is imported here because frozen RA-04B/RA-04F
 * tests forbid adding those exports to play/boot-modules.mjs.
 */

import { createCampRuntime, mapRuntimePresentation } from '../review/ra-04f/runtime.mjs';

export { createCampRuntime, mapRuntimePresentation };

export const OPT_IN_QUERY = 'ra04g';
export const OPT_IN_SESSION_KEY = 'rootboundAfter.ra04g.dev';
export const CAMP_SAVE_KEY = 'rootboundAfter.camp.v1';

const DIAGNOSTIC_ID = 'ra04g-diagnostic';

let ownedSession = null;
let initializationCount = 0;

function randomId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function createInstanceId(randomUUID = randomId) {
  return `play-${randomUUID()}`;
}

export function createUniqueRunIdFactory(instanceId, randomUUID = randomId) {
  return () => `${instanceId}:${randomUUID()}`;
}

export function isRuntimeOptIn({
  search = '',
  sessionStorage = null,
} = {}) {
  try {
    if (new URLSearchParams(search).get(OPT_IN_QUERY) === '1') return true;
  } catch {}
  try {
    if (sessionStorage && sessionStorage.getItem(OPT_IN_SESSION_KEY) === '1') return true;
  } catch {}
  return false;
}

export function isEmbeddedSession({ parent = null, self = null } = {}) {
  return parent != null && self != null && parent !== self;
}

/**
 * Wrap browser storage so a thrown access error stays an access error.
 * Returning null would look like a missing save and must never happen here.
 */
export function createSafeBrowserStorage(resolveStorage = () => globalThis.localStorage) {
  const target = () => {
    const storage = resolveStorage();
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      const error = new Error('storage-unavailable');
      error.name = 'StorageUnavailableError';
      throw error;
    }
    return storage;
  };
  return {
    getItem(key) {
      return target().getItem(key);
    },
    setItem(key, value) {
      target().setItem(key, value);
    },
  };
}

export function resolveBrowserLocks(navigatorObject = globalThis.navigator) {
  const locks = navigatorObject?.locks;
  return locks && typeof locks.request === 'function' ? locks : null;
}

export function bindPlayableHero(hero) {
  if (!hero || typeof hero !== 'object') return { name: 'Freddie' };
  if (hero.design && typeof hero.design === 'object') return { name: hero.name, design: hero.design };
  if (hero.d && typeof hero.d === 'object') return { name: hero.name, d: hero.d };
  return { name: hero.name };
}

export function bindExistingBirdChooser(choice = globalThis.BirdChoice) {
  return () => {
    if (!choice || typeof choice.choose !== 'function') {
      throw new Error('bird-choice-unavailable');
    }
    return choice.choose();
  };
}

export function getOwnedSession() {
  return ownedSession;
}

export function getInitializationCount() {
  return initializationCount;
}

let starting;
let resetting;

export function resetOwnedRuntime() {
  if (resetting) return resetting;
  resetting = resetSession().finally(() => { resetting = null; });
  return resetting;
}

async function resetSession() {
  if (starting) await starting;

  const current = ownedSession;
  ownedSession = null;
  current?.cleanup();
  if (current?.runtime && typeof current.runtime.detach === 'function') {
    await current.runtime.detach();
  }
  return current;
}

function hiddenDocument(documentTarget) {
  return documentTarget?.visibilityState === 'hidden';
}

function snapshotSave(storage) {
  try {
    return storage.getItem(CAMP_SAVE_KEY);
  } catch (error) {
    return { inaccessible: true, name: error?.name ?? 'Error' };
  }
}

function diagnosticRoot(documentTarget) {
  if (!documentTarget || typeof documentTarget.getElementById !== 'function') return null;
  let root = documentTarget.getElementById(DIAGNOSTIC_ID);
  if (root) return root;
  if (typeof documentTarget.createElement !== 'function') return null;
  root = documentTarget.createElement('div');
  root.id = DIAGNOSTIC_ID;
  root.setAttribute('role', 'status');
  root.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:40',
    'overflow:auto',
    'padding:max(18px,env(safe-area-inset-top)) 18px max(18px,env(safe-area-inset-bottom))',
    'background:#081721',
    'color:#fff1c8',
    'font:16px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
  ].join(';');
  const host = documentTarget.body ?? documentTarget.documentElement;
  host?.appendChild(root);
  return root;
}

function renderDiagnostic(session, documentTarget) {
  const root = diagnosticRoot(documentTarget);
  if (!root || !session) return;
  const state = session.runtime?.getState?.() ?? session.loaded ?? {};
  const presentation = state.presentation ?? session.runtime?.getPresentation?.() ?? {};
  const status = session.runtime?.getRuntimeStatus?.() ?? {};
  const raw = session.storage ? snapshotSave(session.storage) : null;
  const saveState = raw && typeof raw === 'object' && raw.inaccessible
    ? `inaccessible (${raw.name})`
    : raw == null
      ? 'missing'
      : 'present';

  root.dataset.screen = presentation.screen ?? session.reason ?? 'unloaded';
  root.dataset.writer = String(presentation.writer ?? status.writer?.writer ?? '');
  root.dataset.instance = session.instanceId ?? '';
  root.dataset.initCount = String(initializationCount);
  root.dataset.mode = String(state.mode ?? '');
  root.dataset.status = String(state.status ?? session.reason ?? '');
  root.dataset.save = saveState;
  root.dataset.holding = String(status.writer?.holding === true);
  root.dataset.suspended = String(status.suspended === true || state.suspended === true);

  const lines = [
    'RA-04G runtime diagnostic',
    'Development opt-in is active. camp.js is not running on this page.',
    'This screen is read-only. Damaged saves are never replaced.',
    '',
    `screen: ${root.dataset.screen}`,
    `status: ${root.dataset.status}`,
    `mode: ${root.dataset.mode || '—'}`,
    `reason: ${state.reason ?? session.reason ?? '—'}`,
    `writer: ${root.dataset.writer || '—'}`,
    `holding: ${root.dataset.holding}`,
    `suspended: ${root.dataset.suspended}`,
    `generation: ${state.generation ?? '—'}`,
    `rev: ${state.rev ?? '—'}`,
    `save: ${saveState}`,
    `instance: ${session.instanceId ?? '—'}`,
    `initializations: ${initializationCount}`,
    `hero: ${session.hero?.name ?? '—'}`,
  ];
  root.replaceChildren();
  const pre = documentTarget.createElement('pre');
  pre.style.cssText = 'white-space:pre-wrap;margin:0 0 16px';
  pre.textContent = lines.join('\n');
  root.appendChild(pre);

  if (session.runtime && typeof documentTarget.createElement === 'function') {
    const reload = documentTarget.createElement('button');
    reload.type = 'button';
    reload.id = 'ra04g-reload';
    reload.textContent = 'Reload authoritative state';
    reload.style.cssText = 'padding:10px 14px;background:#142c2b;color:#fff1c8;border:2px solid #dfba72';
    reload.onclick = () => {
      void session.runtime.reload().then(() => renderDiagnostic(session, documentTarget)).catch(() => {
        renderDiagnostic(session, documentTarget);
      });
    };
    root.appendChild(reload);
  }
}

function publishDiagnosticGlobal(session, windowTarget) {
  if (!windowTarget) return;
  windowTarget.RootboundRuntimeDiagnostic = {
    enabled: true,
    instanceId: session.instanceId ?? null,
    initializationCount,
    skipped: session.skipped === true,
    reason: session.reason ?? null,
    getState: () => session.runtime?.getState?.() ?? null,
    getRuntimeStatus: () => session.runtime?.getRuntimeStatus?.() ?? null,
    reload: () => session.runtime?.reload?.() ?? Promise.resolve(null),
  };
}

/**
 * Construct and optionally load the single playable runtime.
 * Construction never writes a save. Hidden documents do not acquire the writer.
 */
export async function startPlayableRuntime(options = {}) {
  const { enabled, preview, embedded, window: target } = options;
  if (enabled !== true || preview || embedded || isEmbeddedSession(target ?? {})) {
    return { skipped: true, reason: !enabled ? 'disabled' : preview ? 'preview' : 'embedded', runtime: null };
  }
  if (resetting) await resetting;
  if (ownedSession) return ownedSession;
  if (!starting) starting = initialize(options).finally(() => { starting = null; });
  return starting;
}

// Observe the existing lifecycle handlers after their promises settle.
// No independent event listeners or timers are needed for the diagnostic.
function observe(target, refresh) {
  const handlers = new Map();
  return {
    get visibilityState() { return target.visibilityState; },
    addEventListener(type, fn) {
      const handler = event => Promise.resolve(fn(event)).then(refresh, refresh);
      handlers.set(fn, handler);
      target.addEventListener(type, handler);
    },
    removeEventListener(type, fn) {
      target.removeEventListener(type, handlers.get(fn));
      handlers.delete(fn);
    },
  };
}

async function initialize({
  hero, storage, locks, instanceId, createRunId, now, random, chooseBird,
  document: documentTarget, window: windowTarget, navigator: navigatorObject, render = true,
}) {
  const source = storage ?? createSafeBrowserStorage();
  // The legacy park does not participate in Web Locks. Enforce isolation
  // even if a developer calls a runtime command from the console.
  const resolvedStorage = Object.freeze({
    getItem: key => source.getItem(key),
    setItem() { throw new DOMException('Read-only diagnostic', 'SecurityError'); },
  });
  const resolvedLocks = locks !== undefined ? locks : resolveBrowserLocks(navigatorObject ?? windowTarget?.navigator ?? globalThis.navigator);
  const resolvedInstanceId = instanceId ?? createInstanceId();
  const boundHero = bindPlayableHero(hero);


  const runtime = createCampRuntime({
    storage: resolvedStorage,
    locks: resolvedLocks,
    instanceId: resolvedInstanceId,
    createRunId: typeof createRunId === 'function' ? createRunId : createUniqueRunIdFactory(resolvedInstanceId),
    hero: boundHero,
    now: typeof now === 'function' ? now : () => Date.now(),
    random: typeof random === 'function' ? random : Math.random,
    chooseBird: typeof chooseBird === 'function' ? chooseBird : bindExistingBirdChooser(windowTarget?.BirdChoice ?? globalThis.BirdChoice),
  });

  const refresh = () => {
    if (render && ownedSession?.runtime === runtime) renderDiagnostic(ownedSession, documentTarget);
  };
  const cleanup = () => {
    if (windowTarget) delete windowTarget.RootboundRuntimeDiagnostic;
    if (render) documentTarget?.getElementById?.(DIAGNOSTIC_ID)?.remove();
  };
  try {
    if (documentTarget && windowTarget) {
      runtime.attach({ document: observe(documentTarget, refresh), window: observe(windowTarget, refresh) });
    }
    const loaded = hiddenDocument(documentTarget) ? runtime.getState() : await runtime.load();
    const session = {
      skipped: false, reason: null, runtime, loaded, storage: resolvedStorage,
      instanceId: resolvedInstanceId, hero: boundHero, cleanup,
    };
    initializationCount += 1;
    if (render) renderDiagnostic(session, documentTarget);
    publishDiagnosticGlobal(session, windowTarget);
    ownedSession = session;
    return session;
  } catch (error) {
    await runtime.detach();
    cleanup();
    throw error;
  }
}
