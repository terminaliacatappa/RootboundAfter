// Rootbound After - RA-03F storage and recovery controller.
// Connects approved combat, checkpoint validation and settlement modules.
// Never mutates caller objects, never auto-settles, never auto-restarts,
// never defaults Focus, and never exposes an uncommitted gameplay result.

import { validateCheckpoint } from '../ra-03d/checkpoint.mjs';
import { createBattleCheckpoint, resolveAction, chooseEnemyIntent } from '../ra-03e/combat.mjs';
import { settleResult } from '../ra-03c/settlement.mjs';
import {
  departExpedition as applyDepart,
  visitRouteStop as applyVisit,
  retreatExpedition as applyRetreat,
  dismissExpeditionReport as applyDismiss,
  campPartyEligible, filterEligibleParty,
} from '../ra-04d/route.mjs';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function reply(status, extra = {}) {
  return {
    status,
    reason: extra.reason ?? null,
    mode: extra.mode ?? null,
    generation: extra.generation,
    save: extra.save === undefined ? null : clone(extra.save),
    events: extra.events ?? [],
    intent: extra.intent ?? null,
    paused: extra.paused === true,
    halted: extra.halted === true,
    writer: extra.writer ?? null,
    rev: extra.rev ?? (extra.save && isCount(extra.save.rev) ? extra.save.rev : extra.save ? 0 : null),
    read: clone(extra.read ?? null),
  };
}

function receiptsOf(save) {
  return Array.isArray(save?.settlementReceipts) ? save.settlementReceipts : [];
}

function encounterPaid(save, runId, step) {
  if (!isNonBlankString(runId) || !isCount(step)) return false;
  return receiptsOf(save).some((receipt) => {
    if (!isPlainObject(receipt) || receipt.runId !== runId) return false;
    const match = /:s(0|[1-9]\d*):b(0|[1-9]\d*)$/.exec(receipt.encounterKey ?? '');
    return !!match && Number(match[1]) === step;
  });
}

function livingEntrants(run) {
  return Array.isArray(run?.party) ? run.party.filter((member) => member && member.hp > 0) : [];
}

function verifyBoundary(save) {
  const run = save?.run;
  if (!isPlainObject(run) || !isNonBlankString(run.id) || !isCount(run.step) || !isCount(run.branch)) {
    return { ok: false, reason: 'boundary-unverified' };
  }
  const stop = run.stops?.[run.step]?.[run.branch];
  const boundary = run.battleStart;
  if (!isPlainObject(stop) || !Array.isArray(stop.enemies) || !isPlainObject(boundary)) {
    return { ok: false, reason: 'boundary-unverified' };
  }
  const key = `${run.id}:s${run.step}:b${run.branch}`;
  if (boundary.encounterKey !== key || boundary.step !== run.step || boundary.branch !== run.branch) {
    return { ok: false, reason: 'contradictory-boundary' };
  }
  if (!isCount(boundary.attempt) || boundary.attempt < 1) {
    return { ok: false, reason: 'contradictory-boundary' };
  }
  if (boundary.initialCheckpointId !== `${key}:a${boundary.attempt}:c0`) {
    return { ok: false, reason: 'contradictory-boundary' };
  }
  if (!Array.isArray(boundary.enemies) || boundary.enemies.length !== stop.enemies.length) {
    return { ok: false, reason: 'contradictory-boundary' };
  }
  for (let i = 0; i < stop.enemies.length; i++) {
    const enemy = boundary.enemies[i];
    if (!isPlainObject(enemy) || enemy.slot !== 4 + i || enemy.kind !== stop.enemies[i]) {
      return { ok: false, reason: 'contradictory-boundary' };
    }
  }
  const entrants = livingEntrants(run);
  if (!Array.isArray(boundary.partyEntry) || boundary.partyEntry.length !== entrants.length) {
    return { ok: false, reason: 'contradictory-boundary' };
  }
  for (let i = 0; i < entrants.length; i++) {
    const entry = boundary.partyEntry[i];
    const member = entrants[i];
    if (!isPlainObject(entry) || entry.slot !== i || entry.residentId !== member.id || entry.hp !== member.hp) {
      return { ok: false, reason: 'contradictory-boundary' };
    }
  }
  if (encounterPaid(save, run.id, run.step)) {
    return { ok: false, reason: 'encounter-already-settled' };
  }
  return { ok: true, reason: null, boundary };
}

function isLegacyRun(run) {
  return isPlainObject(run) && (!Object.prototype.hasOwnProperty.call(run, 'id') || run.id === undefined);
}

function battleStop(run, branch) {
  if (!isPlainObject(run) || !Array.isArray(run.stops) || !isCount(run.step) || run.step >= run.stops.length) {
    return null;
  }
  const fork = run.stops[run.step];
  if (!Array.isArray(fork) || !isCount(branch) || branch >= fork.length) return null;
  const stop = fork[branch];
  if (!isPlainObject(stop) || !Array.isArray(stop.enemies) || stop.enemies.length === 0) return null;
  return stop;
}

function requestFromSave(save) {
  const run = save?.run;
  const cp = run?.checkpoint;
  if (!isPlainObject(run) || !isPlainObject(cp) || !isPlainObject(cp.result) || !isPlainObject(cp.encounter)) {
    return null;
  }
  return {
    runId: run.id,
    step: run.step,
    branch: run.branch,
    attempt: cp.encounter.attempt,
    checkpointId: cp.id,
    resultId: cp.result.resultId,
  };
}

function isThenable(value) {
  return value != null && (typeof value === 'object' || typeof value === 'function')
    && typeof value.then === 'function';
}

function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => sameValue(item, b[index]));
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && sameValue(a[key], b[key]));
}

function isSaveData(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (ancestors.has(value)) return false;
  if (Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length !== value.length || keys.some((key,i) => key !== String(i))) return false;
  } else if (!isPlainObject(value)) return false;
  ancestors.add(value);
  const valid = Object.values(value).every(child => isSaveData(child, ancestors));
  ancestors.delete(value);
  return valid;
}

const editableFields = new Set(['wallet', 'homes', 'units', 'party', 'birdForm']);

/**
 * Ordinary camp edits may change idle/route camp fields only. They must not
 * create, advance, retreat or rewrite an expedition, and they must not touch
 * combat checkpoints, settlement receipts, wins or the expedition counter.
 *
 * Route transitions (depart, non-combat visit, retreat, final non-combat Clear,
 * and report dismissal) are not ordinary camp edits. They use dedicated
 * controller methods that may change `run` and `report` under route-transition
 * checks. Those methods still cannot write a combat checkpoint, settle a
 * combat result, or replace a save wholesale.
 * Combat start, retry, action confirm and settlement stay on the existing
 * controller methods.
 */
function ordinaryCampProtection(base, proposed, { creating }) {
  if (!isPlainObject(proposed) || !isSaveData(proposed)) return 'proposed-invalid';
  if (creating && (base.run != null || base.report != null || base.count !== 0 || base.wins !== 0
    || (base.rev ?? 0) !== 0 || (base.settlementReceipts?.length ?? 0) !== 0)) {
    return 'initial-camp-invalid';
  }
  // Protect the factory snapshot exactly as we protect an existing save.
  for (const key of new Set([...Object.keys(base), ...Object.keys(proposed)])) {
    if (editableFields.has(key) || sameValue(base[key], proposed[key])) continue;
    if (key === 'rev') return 'revision-not-owned';
    if (key === 'run') return 'protected-run-changed';
    return 'protected-field-changed';
  }
  for (const key of ['units', 'wallet', 'homes']) {
    if (!isPlainObject(base[key]) || !isPlainObject(proposed[key])
      || Object.keys(base[key]).some(id => !Object.hasOwn(proposed[key], id))) {
      return 'camp-record-missing';
    }
  }
  if (!isPlainObject(proposed.units.hero) || !Object.values(proposed.units).every(isPlainObject)
    || !Array.isArray(proposed.party) || !proposed.party.includes('hero') || proposed.party.length > 4
    || new Set(proposed.party).size !== proposed.party.length
    || proposed.party.some(id => !isNonBlankString(id) || !Object.hasOwn(proposed.units,id))) {
    return 'camp-party-invalid';
  }
  return null;
}

/**
 * @param {object} options
 * @param {ReturnType<import('./storage.mjs').createSaveStore>} options.store
 * @param {() => string} options.createRunId
 * @param {() => object} [options.createInitialCamp] Injected first-camp factory.
 *   Used only when storage has positively confirmed the save key is missing.
 * @param {(save: object) => object[]} [options.createPartySnapshot]
 *   Trusted builder for the expedition party snapshot. Required for depart.
 * @param {(partyLength: number) => object[][]} [options.createItinerary]
 *   Trusted builder for the existing itinerary. Required for depart.
 * @param {(id: string) => boolean} [options.isEligiblePartyMember]
 *   Optional override of the camp.js cats-and-visitor eligibility rule.
 */
export function createRecoveryController({
  arena,recordResidentEvents,
  store,
  createRunId,
  createInitialCamp,
  createPartySnapshot,
  createItinerary,
  isEligiblePartyMember,
} = {}) {
  const checkSave=arena?.validate??validateCheckpoint;
  if (!store || typeof store.read !== 'function' || typeof store.commit !== 'function') {
    throw new TypeError('store is required');
  }
  if (typeof createRunId !== 'function') {
    throw new TypeError('createRunId is required');
  }
  if (createInitialCamp !== undefined && typeof createInitialCamp !== 'function') {
    throw new TypeError('createInitialCamp must be a function');
  }
  if (createPartySnapshot !== undefined && typeof createPartySnapshot !== 'function') {
    throw new TypeError('createPartySnapshot must be a function');
  }
  if (createItinerary !== undefined && typeof createItinerary !== 'function') {
    throw new TypeError('createItinerary must be a function');
  }
  if (isEligiblePartyMember !== undefined && typeof isEligiblePartyMember !== 'function') {
    throw new TypeError('isEligiblePartyMember must be a function');
  }

  let committed = null;
  let mode = null;
  let readInfo = null;
  let paused = false;
  let halted = false;
  let lastEvents = [];
  let loaded = false;
  let generation = 0;
  let writing = false;
  let session = null;
  // Failed departure writes must not reroll a proposed itinerary on retry.
  let pendingDeparture = null;

  function writerState() {
    return store.getStatus?.().writer ?? null;
  }

  function snapshot(status, reason, extra = {}) {
    return reply(status, {
      reason,
      mode,
      generation,
      save: committed,
      events: extra.events ?? [],
      intent: extra.intent ?? null,
      paused,
      halted,
      writer: writerState(),
      rev: committed ? (isCount(committed.rev) ? committed.rev : 0) : (readInfo?.rev ?? null),
      read: readInfo,
      ...extra,
    });
  }

  function classifyRead(result) {
    readInfo = result;
    if (result.status === 'missing') {
      committed = null;
      mode = null;
      return snapshot('missing', 'missing-save');
    }
    if (result.status === 'malformed') {
      committed = null;
      mode = 'blocked';
      return snapshot('blocked', result.reason ?? 'malformed-json');
    }
    if (result.status === 'invalid') {
      committed = null;
      mode = 'blocked';
      return snapshot('blocked', result.reason ?? 'camp-structure-invalid');
    }
    if (result.status === 'inaccessible') {
      committed = null;
      mode = 'blocked';
      return snapshot('blocked', result.reason ?? 'storage-inaccessible');
    }
    if (result.status === 'future') {
      committed = clone(result.save);
      mode = 'future';
      return snapshot('future', result.reason ?? 'checkpoint-version-unsupported');
    }
    if (result.status === 'conflict') {
      committed = result.save ? clone(result.save) : committed;
      mode = 'blocked';
      return snapshot('blocked', 'writer-conflict');
    }

    const save = result.save;
    const checked = checkSave(save);
    committed = clone(save);
    if (checked.mode === 'future') {
      mode = 'future';
      return snapshot('future', checked.reason ?? 'checkpoint-version-unsupported');
    }
    mode = checked.mode;
    if (checked.mode === 'blocked') return snapshot('blocked', checked.reason ?? 'blocked');
    if (checked.mode === 'retry') return snapshot('retry', checked.reason ?? 'retry');
    return snapshot('ok', null);
  }

  // UI callbacks should capture the generation when their controls are rendered.
  function mutationGuard(input) {
    if (input?.generation !== undefined && input.generation !== generation) {
      return snapshot('stale', 'session-invalid');
    }
    if (writing) return snapshot('rejected','write-in-progress');
    if (!loaded) return snapshot('rejected', 'not-loaded');
    if (halted) return snapshot('halted', 'reload-required');
    if (paused) return snapshot('paused', 'save-failed');
    const status = store.getStatus?.();
    if (!status?.canWrite || session !== status.sessionId) {
      return snapshot('rejected', status?.writer === 'unsupported' ? 'web-locks-unavailable' : 'writer-not-owned');
    }
    if (mode === 'future') return snapshot('future', 'future-save-protected');
    if (mode === 'blocked' || committed == null) return snapshot('blocked', readInfo?.reason ?? 'blocked');
    return null;
  }

  async function persist(proposed) {
    const expected = readInfo?.status === 'missing'
      ? { missing: true, rev: 0, save: null, status: 'missing' }
      : { rev: readInfo?.rev ?? (committed ? (isCount(committed.rev) ? committed.rev : 0) : 0), save: committed };
    const token = generation;
    writing = true;
    let result;
    try {
      const next=recordResidentEvents ? recordResidentEvents(committed,proposed) : proposed;
      result = await store.commit({...expected,sessionId:session}, next);
    } finally {
      if (generation === token) writing = false;
    }
    if (generation !== token || session !== store.getStatus().sessionId) {
      return {ok:false, cancelled:true};
    }
    if (result.status === 'committed') {
      committed = clone(result.save);
      readInfo = {
        status: 'ok',
        save: clone(result.save),
        rev: result.rev,
        reason: null,
      };
      paused = false;
      halted = false;
      const checked = checkSave(committed);
      mode = checked.mode === 'future' ? 'future' : checked.mode;
      return { ok: true, result };
    }
    if (result.status === 'rejected' || result.uncertain || result.status === 'uncertain' || result.status === 'halted') {
      halted = true;
      paused = true;
      return { ok: false, result, halt: true };
    }
    paused = true;
    return { ok: false, result, halt: false };
  }

  function persistFailure(outcome) {
    if (outcome.cancelled) return snapshot('stale','session-invalid');
    const reason = outcome.result?.reason ?? 'save-failed';
    if (outcome.halt) return snapshot('halted', reason);
    return snapshot('paused', reason);
  }

  function expectedRevision() {
    if (readInfo?.status === 'missing') return 0;
    if (committed && isCount(committed.rev)) return committed.rev;
    if (readInfo && isCount(readInfo.rev)) return readInfo.rev;
    return committed ? 0 : null;
  }

  function campStorageBlock() {
    const status = readInfo?.status;
    if (status === 'missing') return null;
    if (status === 'inaccessible') return snapshot('blocked', readInfo.reason ?? 'storage-inaccessible');
    if (status === 'malformed') return snapshot('blocked', readInfo.reason ?? 'malformed-json');
    if (status === 'invalid') return snapshot('blocked', readInfo.reason ?? 'camp-structure-invalid');
    if (status === 'future' || mode === 'future') return snapshot('future', readInfo?.reason ?? 'future-save-protected');
    if (status === 'conflict' || mode === 'blocked') return snapshot('blocked', readInfo?.reason ?? 'blocked');
    return null;
  }

  // Delayed camp controls must present both the rendered generation and revision.
  function campMutationGuard(input) {
    if (!isPlainObject(input)) return snapshot('invalid', 'options-malformed');
    if (input.generation === undefined) return snapshot('invalid', 'generation-required');
    if (input.generation !== generation) return snapshot('stale', 'session-invalid');
    if (input.rev === undefined) return snapshot('invalid', 'revision-required');
    if (input.rev !== expectedRevision()) return snapshot('stale', 'stale-revision');
    if (writing) return snapshot('rejected', 'write-in-progress');
    if (!loaded) return snapshot('rejected', 'not-loaded');
    if (halted) return snapshot('halted', 'reload-required');
    if (paused) return snapshot('paused', 'save-failed');
    const status = store.getStatus?.();
    if (!status?.canWrite || session !== status.sessionId) {
      return snapshot('rejected', status?.writer === 'unsupported' ? 'web-locks-unavailable' : 'writer-not-owned');
    }
    const storageBlock = campStorageBlock();
    if (storageBlock) return storageBlock;
    if (readInfo?.status === 'missing') return null;
    if (mode === 'retry' || mode === 'resume' || mode === 'settle') {
      return snapshot('rejected', 'camp-mutation-forbidden');
    }
    if (mode !== 'idle' && mode !== 'route') {
      return snapshot('rejected', 'camp-mutation-forbidden');
    }
    if (committed == null) return snapshot('blocked', readInfo?.reason ?? 'blocked');
    return null;
  }

  function routeMutationGuard(input, allowCreation = false) {
    const blocked = campMutationGuard(input);
    if (blocked?.reason === 'camp-mutation-forbidden') return snapshot('rejected', 'pending-combat');
    if (blocked) return blocked;
    if (!allowCreation && !committed) return snapshot('rejected', 'missing-save');
    return null;
  }

  function initialState() {
    if (!createInitialCamp) return {error:'initial-camp-factory-required'};
    try {
      const produced = createInitialCamp();
      if (asyncResult(produced)) return {error:'async-mutation-rejected'};
      if (!isPlainObject(produced)) return {error:'initial-camp-invalid'};
      const base = clone(produced);
      if (checkSave(base).mode !== 'idle' || ordinaryCampProtection(base, base, {creating:true})) {
        return {error:'initial-camp-invalid'};
      }
      return {base};
    } catch {
      return {error:'initial-camp-factory-threw'};
    }
  }

  function eligibilityFn() {
    return typeof isEligiblePartyMember === 'function' ? isEligiblePartyMember : campPartyEligible;
  }

  function callerRewardOverride(input) {
    return ['loot', 'heal', 'boost', 'amount', 'bag', 'wallet', 'stops', 'party', 'report']
      .some((key) => Object.hasOwn(input, key));
  }

  async function persistRoute(proposed, expectedMode, token) {
    const checked = checkSave(proposed);
    if (!checked.valid || checked.mode !== expectedMode) {
      return { persistStarted: false, reply: snapshot('invalid', checked.reason ?? 'proposed-invalid') };
    }
    if (generation !== token || !loaded) {
      return { persistStarted: false, reply: snapshot('stale', 'session-invalid') };
    }
    const outcome = await persist(proposed);
    if (!outcome.ok) return { persistStarted: true, reply: persistFailure(outcome) };
    lastEvents = [];
    pendingDeparture = null;
    return { persistStarted: true, reply: snapshot('ok', null) };
  }

  /**
   * Controller-owned expedition departure.
   * Requires rendered generation and expected revision. Uses injected trusted
   * builders for the party snapshot and itinerary. Does not assign run.id.
   */
  async function departExpedition(options) {
    const blocked = routeMutationGuard(options, true);
    if (blocked) return blocked;
    if (callerRewardOverride(options)) return snapshot('invalid', 'caller-route-override-forbidden');
    if (committed && mode !== 'idle') {
      return snapshot('rejected', committed?.run ? 'run-already-active' : 'mode-not-idle');
    }
    if (committed?.run != null) return snapshot('rejected', 'run-already-active');
    if (typeof createPartySnapshot !== 'function') {
      return snapshot('invalid', 'party-snapshot-builder-required');
    }
    if (typeof createItinerary !== 'function') {
      return snapshot('invalid', 'itinerary-builder-required');
    }

    const token = generation;
    writing = true;
    let persistStarted = false;
    try {
      // Cache the complete proposal only while the authoritative revision is unchanged.
      if (!pendingDeparture || pendingDeparture.rev !== expectedRevision()) {
        const source = committed ? {base:clone(committed)} : initialState();
        if (source.error) return snapshot('invalid', source.error);
        const base = source.base;
        const filtered = filterEligibleParty(base.party, eligibilityFn());
        if (filtered.error) return snapshot('invalid', filtered.error);
        base.party = filtered.party;
        let party, stops;
        try {
          const snapshotData = createPartySnapshot(clone(base));
          if (asyncResult(snapshotData)) return snapshot('invalid', 'async-builder-rejected');
          party = clone(snapshotData);
        } catch {
          return snapshot('invalid', 'party-snapshot-builder-threw');
        }
        try {
          const itinerary = createItinerary(base.party.length);
          if (asyncResult(itinerary)) return snapshot('invalid', 'async-builder-rejected');
          stops = clone(itinerary);
        } catch {
          return snapshot('invalid', 'itinerary-builder-threw');
        }
        if (generation !== token) return snapshot('stale','session-invalid');
        const applied = applyDepart(base, {party, stops});
        if (applied.status !== 'committed') return snapshot(applied.status, applied.reason);
        pendingDeparture = {rev:expectedRevision(), save:applied.save};
      }
      persistStarted = true;
      const outcome = await persistRoute(pendingDeparture.save, 'route', token);
      persistStarted = outcome.persistStarted;
      if (outcome.reply.status !== 'ok') {
        // Keep the cached proposal after a failed write so a deliberate retry
        // cannot reroll the itinerary. Drop it if the proposal itself was invalid.
        if (outcome.reply.status === 'invalid') pendingDeparture = null;
      }
      return outcome.reply;
    } finally {
      if (!persistStarted && generation === token) writing = false;
    }
  }

  /**
   * Visit a non-combat route stop, including a final non-combat Clear.
   * Combat forks stay on startBattle. Loot, healing and boosts come only
   * from the saved route definition.
   */
  async function visitRouteStop(options) {
    const blocked = routeMutationGuard(options);
    if (blocked) return blocked;
    if (callerRewardOverride(options)) return snapshot('invalid', 'caller-route-override-forbidden');
    if (mode !== 'route') return snapshot('rejected', 'mode-not-route');
    if (options.step === undefined) return snapshot('invalid', 'step-required');
    if (options.branch === undefined) return snapshot('invalid', 'branch-required');

    const token = generation;
    writing = true;
    let persistStarted = false;
    try {
      const applied = applyVisit(clone(committed), {
        step: options.step,
        branch: options.branch,
        isEligiblePartyMember: eligibilityFn(),
      });
      if (applied.status !== 'committed') {
        const status = applied.status === 'stale' ? 'stale'
          : applied.status === 'rejected' ? 'rejected' : 'invalid';
        return snapshot(status, applied.reason);
      }
      const expectedMode = applied.save.run == null ? 'idle' : 'route';
      persistStarted = true;
      const outcome = await persistRoute(applied.save, expectedMode, token);
      persistStarted = outcome.persistStarted;
      return outcome.reply;
    } finally {
      if (!persistStarted && generation === token) writing = false;
    }
  }

  async function retreatExpedition(options) {
    const blocked = routeMutationGuard(options);
    if (blocked) return blocked;
    if (callerRewardOverride(options)) return snapshot('invalid', 'caller-route-override-forbidden');
    if (mode !== 'route') return snapshot('rejected', 'mode-not-route');

    const token = generation;
    writing = true;
    let persistStarted = false;
    try {
      const applied = applyRetreat(clone(committed), {
        isEligiblePartyMember: eligibilityFn(),
      });
      if (applied.status !== 'committed') {
        const status = applied.status === 'rejected' ? 'rejected' : 'invalid';
        return snapshot(status, applied.reason);
      }
      persistStarted = true;
      const outcome = await persistRoute(applied.save, 'idle', token);
      persistStarted = outcome.persistStarted;
      return outcome.reply;
    } finally {
      if (!persistStarted && generation === token) writing = false;
    }
  }

  async function dismissExpeditionReport(options) {
    const blocked = routeMutationGuard(options);
    if (blocked) return blocked;
    if (callerRewardOverride(options)) return snapshot('invalid', 'caller-route-override-forbidden');
    if (mode !== 'idle') return snapshot('rejected', committed?.run ? 'run-already-active' : 'mode-not-idle');

    const token = generation;
    writing = true;
    let persistStarted = false;
    try {
      const applied = applyDismiss(clone(committed));
      if (applied.status !== 'committed') {
        const status = applied.status === 'rejected' ? 'rejected' : 'invalid';
        return snapshot(status, applied.reason);
      }
      persistStarted = true;
      const outcome = await persistRoute(applied.save, 'idle', token);
      persistStarted = outcome.persistStarted;
      return outcome.reply;
    } finally {
      if (!persistStarted && generation === token) writing = false;
    }
  }

  function asyncResult(value) {
    if (!isThenable(value)) return false;
    // Observe rejected promises from accidental async callbacks.
    if (value instanceof Promise) value.catch(() => {});
    return true;
  }

  /**
   * Controller-owned ordinary camp mutation.
   * Requires the rendered generation and expected revision. Mutate the supplied
   * draft synchronously and return undefined or the same draft. No replacements.
   * First-save creation is allowed only after a confirmed missing key.
   */
  async function commitCampChange(options) {
    const blocked = campMutationGuard(options);
    if (blocked) return blocked;
    if (typeof options.mutate !== 'function') return snapshot('invalid', 'mutation-required');

    if (Object.hasOwn(options, 'createInitial')) return snapshot('invalid', 'factory-override-forbidden');
    const creating = readInfo?.status === 'missing';
    const token = generation;
    writing = true;
    let persistStarted = false;
    try {
      let base;
      if (creating) {
        const initial = initialState();
        if (initial.error) return snapshot('invalid', initial.error);
        base = initial.base;
      } else {
        base = clone(committed);
      }

      let draft;
      try {
        draft = clone(base);
      } catch {
        return snapshot('invalid', 'proposed-invalid');
      }

      let proposed;
      try {
        const result = options.mutate(draft);
        if (asyncResult(result)) return snapshot('invalid', 'async-mutation-rejected');
        if (result !== undefined && result !== draft) {
          return snapshot('invalid', isPlainObject(result) ? 'replacement-forbidden' : 'proposed-not-object');
        }
      } catch {
        return snapshot('invalid', 'mutation-threw');
      }
      try {
        proposed = clone(draft);
        const protection = ordinaryCampProtection(base, proposed, { creating });
        if (protection) return snapshot('invalid', protection);
      } catch {
        return snapshot('invalid', 'proposed-invalid');
      }

      const checked = checkSave(proposed);
      if (!checked.valid || (checked.mode !== 'idle' && checked.mode !== 'route')) {
        return snapshot('invalid', checked.reason ?? 'proposed-invalid');
      }
      if (creating && checked.mode !== 'idle') {
        return snapshot('invalid', 'initial-camp-invalid');
      }
      if (!creating && checked.mode !== mode) {
        return snapshot('invalid', 'proposed-mode-changed');
      }

      if (generation !== token || !loaded) return snapshot('stale', 'session-invalid');
      persistStarted = true;
      const outcome = await persist(proposed);
      if (!outcome.ok) return persistFailure(outcome);
      lastEvents = [];
      return snapshot('ok', null);
    } finally {
      if (!persistStarted && generation === token) writing = false;
    }
  }

  async function load() {
    const token = ++generation;
    loaded = false;
    writing = false;
    lastEvents = [];
    paused = false;
    pendingDeparture = null;
    const acquired = await store.acquireWriter();
    if (generation !== token || acquired.sessionId !== store.getStatus().sessionId) return snapshot('stale','session-invalid');
    session = acquired.sessionId;
    const result = typeof store.reload === 'function' ? store.reload() : store.read();
    loaded = true;
    if (store.getStatus?.().halted) halted = true;
    else halted = false;
    const classified = classifyRead(result);
    classified.acquire = {
      status: acquired.status,
      reason: acquired.reason ?? null,
      sessionId: acquired.sessionId ?? null,
    };
    return classified;
  }

  function assignRunId(run) {
    if (isNonBlankString(run.id)) return { ok: true, id: run.id };
    let id;
    try {
      id = createRunId();
    } catch {
      return { ok: false, reason: 'run-id-generation-failed' };
    }
    if (!isNonBlankString(id)) return { ok: false, reason: 'run-id-invalid' };
    run.id = id;
    return { ok: true, id };
  }

  async function startBattle(options) {
    const blocked = mutationGuard(options);
    if (blocked) return blocked;
    if (mode !== 'route') return snapshot('rejected', 'mode-not-route');
    if (!isPlainObject(options)) return snapshot('invalid', 'options-malformed');
    if (options.rev !== undefined && options.rev !== expectedRevision()) return snapshot('stale', 'stale-revision');
    if (options.focus === undefined) return snapshot('invalid', 'focus-required');
    if (!isCount(options.branch)) return snapshot('invalid', 'branch-required');
    if (options.step !== undefined && options.step !== committed.run.step) {
      return snapshot('stale', 'step-mismatch');
    }
    if (!battleStop(committed.run, options.branch)) return snapshot('invalid', 'branch-not-battle');

    const proposed = clone(committed);
    const assigned = assignRunId(proposed.run);
    if (!assigned.ok) return snapshot('invalid', assigned.reason);
    proposed.run.branch = options.branch;
    const created = createBattleCheckpoint(proposed.run, { focus: options.focus });
    if (created.status !== 'created') return snapshot('invalid', created.reason ?? 'checkpoint-create-failed');
    proposed.run = created.run;
    try { arena?.begin(proposed.run); }
    catch { return snapshot('invalid','arena-start-invalid'); }
    const checked = checkSave(proposed);
    if (!checked.valid || checked.mode !== 'resume') {
      return snapshot('invalid', checked.reason ?? 'proposed-invalid');
    }

    const outcome = await persist(proposed);
    if (!outcome.ok) return persistFailure(outcome);
    lastEvents = [];
    return snapshot('ok', null, { events: [] });
  }

  async function retryBattle(options) {
    const blocked = mutationGuard(options);
    if (blocked) return blocked;
    if (mode !== 'retry') return snapshot('rejected', 'mode-not-retry');
    if (!isPlainObject(options)) return snapshot('invalid', 'options-malformed');
    if (options.rev !== undefined && options.rev !== expectedRevision()) return snapshot('stale', 'stale-revision');
    if (options.focus === undefined) return snapshot('invalid', 'focus-required');

    const current = committed;
    const run = current.run;
    const proposed = clone(current);

    if (options.step !== undefined && options.step !== run.step) return snapshot('stale','step-mismatch');
    if (isLegacyRun(run)) {
      if (!isCount(options.branch)) return snapshot('invalid', 'branch-required');
      if (!battleStop(run, options.branch)) return snapshot('invalid', 'branch-not-battle');
      const assigned = assignRunId(proposed.run);
      if (!assigned.ok) return snapshot('invalid', assigned.reason);
      proposed.run.branch = options.branch;
      // RA-03E nextAttempt treats pending:true without battleStart as a retry and
      // then reads battleStart.attempt. Clear pending on the clone only.
      proposed.run.pending = false;
      proposed.run.checkpoint = null;
      proposed.run.battleStart = null;
    } else {
      const verified = verifyBoundary(current);
      if (!verified.ok) return snapshot('blocked', verified.reason);
      if (options.branch !== undefined && options.branch !== run.branch) {
        return snapshot('invalid', 'branch-mismatch');
      }
      proposed.run.checkpoint = null;
    }

    const created = createBattleCheckpoint(proposed.run, { focus: options.focus });
    if (created.status !== 'created') return snapshot('invalid', created.reason ?? 'checkpoint-create-failed');
    proposed.run = created.run;
    try { arena?.begin(proposed.run); }
    catch { return snapshot('invalid','arena-start-invalid'); }

    if (!isLegacyRun(run)) {
      if (proposed.run.battleStart.attempt !== run.battleStart.attempt + 1) {
        return snapshot('invalid', 'attempt-not-incremented');
      }
      if (proposed.run.checkpoint.id === run.battleStart.initialCheckpointId
        || (run.checkpoint && proposed.run.checkpoint.id === run.checkpoint.id)) {
        return snapshot('invalid', 'checkpoint-identity-reused');
      }
    }

    const checked = checkSave(proposed);
    if (!checked.valid || checked.mode !== 'resume') {
      return snapshot('invalid', checked.reason ?? 'proposed-invalid');
    }

    const outcome = await persist(proposed);
    if (!outcome.ok) return persistFailure(outcome);
    lastEvents = [];
    return snapshot('ok', null);
  }

  async function confirmAction(intent) {
    if(arena)return snapshot('rejected','turn-combat-disabled');
    const blocked = mutationGuard(intent);
    if (blocked) return blocked;
    if (mode !== 'resume') return snapshot('rejected', 'mode-not-resume');
    if (!isPlainObject(intent)) return snapshot('invalid', 'intent-malformed');

    const cp = committed.run?.checkpoint;
    if (!isPlainObject(cp)) return snapshot('invalid', 'checkpoint-missing');
    const checkpointId = intent.checkpointId ?? intent.baseCheckpointId;
    const seq = intent.seq ?? intent.baseSequence;
    if (checkpointId !== cp.id || seq !== cp.seq) return snapshot('stale', 'intent-stale');

    const resolved = resolveAction(clone(committed), clone(intent));
    if (resolved.status === 'stale') return snapshot('stale', resolved.reason ?? 'intent-stale');
    if (resolved.status !== 'resolved') return snapshot('invalid', resolved.reason ?? 'action-invalid');

    const checked = checkSave(resolved.save);
    if (!checked.valid || (checked.mode !== 'resume' && checked.mode !== 'settle')) {
      return snapshot('invalid', checked.reason ?? 'proposed-invalid');
    }

    const outcome = await persist(resolved.save);
    if (!outcome.ok) return persistFailure(outcome);
    lastEvents = clone(committed.run?.checkpoint?.lastAction?.events ?? []);
    return snapshot('ok', null, { events: lastEvents });
  }

  function prepareEnemyIntent() {
    if(arena)return snapshot('rejected','turn-combat-disabled');
    const blocked = mutationGuard();
    if (blocked) return blocked;
    if (mode !== 'resume') return snapshot('rejected', 'mode-not-resume');
    const chosen = chooseEnemyIntent(clone(committed));
    if (chosen.status !== 'ready') return snapshot('invalid', chosen.reason ?? 'enemy-intent-unavailable');
    return snapshot('ok', null, { intent: {...chosen.intent, generation} });
  }

  async function commitArena(input) {
    const blocked=mutationGuard(input);
    if(blocked)return blocked;
    if(!arena||mode!=='resume')return snapshot('rejected','arena-inactive');
    const cp=committed.run.checkpoint;
    if(input?.generation!==generation||input.rev!==expectedRevision()||input.checkpointId!==cp.id||input.seq!==cp.seq)
      return snapshot('stale','arena-stale');
    const proposed=clone(committed);
    try { arena.batch(proposed.run,input.inputs); }
    catch { return snapshot('invalid','arena-input-invalid'); }
    if(!checkSave(proposed).valid)return snapshot('invalid','arena-invalid');
    const outcome=await persist(proposed);
    if(!outcome.ok)return persistFailure(outcome);
    lastEvents=[];
    return snapshot('ok',null);
  }

  async function acknowledgeResult(request) {
    const blocked = mutationGuard(request);
    if (blocked) return blocked;
    if (mode !== 'settle') return snapshot('rejected', 'mode-not-settle');
    if (!isPlainObject(request)) return snapshot('invalid', 'acknowledgement-required');

    const expected = requestFromSave(committed);
    if (!expected) return snapshot('invalid', 'result-unreadable');
    for (const key of ['runId', 'step', 'branch', 'attempt', 'checkpointId', 'resultId']) {
      if (request[key] !== expected[key]) return snapshot('stale', 'result-identity-mismatch');
    }

    const checked = checkSave(committed);
    if (!checked.valid || checked.mode !== 'settle') {
      return snapshot('invalid', checked.reason ?? 'pending-result-invalid');
    }

    const settled = settleResult(clone(committed), clone(request));
    if (settled.status === 'already-settled') return snapshot('rejected', 'already-settled');
    if (settled.status === 'stale') return snapshot('stale', settled.reason ?? 'settlement-stale');
    if (settled.status !== 'committed') return snapshot('invalid', settled.reason ?? 'settlement-invalid');

    if(arena && settled.save.run){
      settled.save.run.arenaTactics=Object.fromEntries(Object.entries(committed.run.checkpoint.arena.partyAi)
        .map(([id,brain])=>[id,brain.preset]));
    }
    // Match camp.finish in the same write as the terminal receipt and payout.
    if (settled.save.run === null) {
      const token = generation;
      writing = true;
      try {
        const filtered = filterEligibleParty(settled.save.party, eligibilityFn());
        if (token !== generation) return snapshot('stale','session-invalid');
        if (filtered.error) return snapshot('invalid',filtered.error);
        settled.save.party = filtered.party;
      } finally {
        if (token === generation) writing = false;
      }
    }
    const after = checkSave(settled.save);
    if (after.mode !== 'idle' && after.mode !== 'route') {
      return snapshot('invalid', after.reason ?? 'settlement-output-invalid');
    }

    const outcome = await persist(settled.save);
    if (!outcome.ok) return persistFailure(outcome);
    lastEvents = [];
    return snapshot('ok', settled.reason);
  }

  async function suspend() {
    generation++;
    loaded = false;
    writing = false;
    session = null;
    lastEvents = [];
    pendingDeparture = null;
    if (typeof store.suspend === 'function') await store.suspend();
    else await store.releaseWriter();
    return snapshot('suspended',null);
  }

  async function resume() {
    return load();
  }

  async function retrySave() {
    if (halted) return snapshot('halted', 'reload-required');
    paused = false;
    return snapshot(loaded ? 'ok' : 'rejected', loaded ? null : 'not-loaded');
  }

  function getState() {
    return snapshot(loaded ? (halted ? 'halted' : paused ? 'paused' : (mode ?? 'missing')) : 'unloaded', null, {
      events: [],
    });
  }

  async function handleVisibility(state) {
    if (state === 'hidden') return suspend();
    if (state === 'visible') return resume();
    return getState();
  }

  async function handlePageHide() {
    return suspend();
  }

  async function handlePageShow() {
    return resume();
  }

  return {
    load,
    startBattle,
    retryBattle,
    confirmAction,
    prepareEnemyIntent,
    ...(arena?{commitArena}:{}),
    acknowledgeResult,
    commitCampChange,
    departExpedition,
    visitRouteStop,
    retreatExpedition,
    dismissExpeditionReport,
    suspend,
    resume,
    retrySave,
    getState,
    handleVisibility,
    handlePageHide,
    handlePageShow,
  };
}
