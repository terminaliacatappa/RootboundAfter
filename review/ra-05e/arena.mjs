// Rootbound After - RA-05E party combat, companion AI and character switching.
// Reuses the reviewed RA-05A combat kernel and RA-05C enemy variety.
// No renderer, DOM, audio, storage or expedition integration.
// Never mutates caller-owned state. Seeded randomness only.

import { seedToUint32 } from '../ra-05a/rng.mjs';
import {
  MAX_PARTY,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
  mergeTuning,
} from '../ra-05a/tuning.mjs';
import {
  accumulateTicks,
  actorIsLiving,
  assertUniqueActorIds,
  cloneArenaState,
  controlArenaPartyActor,
  findActorById,
  finishArenaTick,
  isPlainArenaObject,
  makeArenaPartyActor,
  readArenaFocusFixture,
  readArenaInput as readRa05aInput,
  resolveArenaOpeningSwing,
  tickArenaPartyTimers,
} from '../ra-05a/arena.mjs';
import { MAX_ENEMIES, mergeVarietyTuning } from '../ra-05c/tuning.mjs';
import { makeVarietyEnemy, stepVarietyEnemy } from '../ra-05c/enemies.mjs';
import { clearProjectiles, stepProjectiles } from '../ra-05c/projectiles.mjs';
import { collectTelegraphs, emitTelegraphEnd, refreshAttachedTelegraph } from '../ra-05c/telegraph.mjs';
import { PARTY_VERSION, DEFAULT_TACTIC, TACTIC_IDS, mergeAiTuning, mergeTactics, tacticById } from './tuning.mjs';
import { makeBrain, planCompanion, steerCompanion } from './ai.mjs';
import { adaptLegacySnapshot, defaultHoldover, isRa05aSnapshot, isRa05cSnapshot } from './compat.mjs';

export {
  MAX_PARTY,
  MAX_ENEMIES,
  PROVISIONAL_TUNING,
  TICK_DT,
  TICK_HZ,
  PARTY_VERSION,
  TACTIC_IDS,
  accumulateTicks,
  collectTelegraphs,
};

export const ARENA_VERSION = PARTY_VERSION;

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonBlankString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function living(actor) {
  return actorIsLiving(actor);
}

function allActors(state) {
  return [...state.party, ...state.enemies];
}

function readTactics(config, party) {
  const assigned = {};
  const source = config.tactics;
  if (source === undefined || source === null) {
    for (const member of party) assigned[member.id] = DEFAULT_TACTIC;
    return assigned;
  }
  if (!isPlainArenaObject(source)) throw new TypeError('tactics must be a plain object');
  for (const member of party) {
    const preset = has(source, member.id) ? source[member.id] : DEFAULT_TACTIC;
    tacticById(preset);
    assigned[member.id] = preset;
  }
  return assigned;
}

function makePartyAi(party, playerId, tactics) {
  const partyAi = {};
  for (const member of party) {
    const brain = makeBrain(tactics[member.id] ?? DEFAULT_TACTIC);
    brain.lastX = member.x;
    brain.lastY = member.y;
    brain.destX = member.x;
    brain.destY = member.y;
    brain.intentX = member.x;
    brain.intentY = member.y;
    if (member.id === playerId) brain.decision = 'player';
    partyAi[member.id] = brain;
  }
  return partyAi;
}

export function createArena(config) {
  if (!isPlainArenaObject(config)) throw new TypeError('config must be a plain object');
  if (!has(config, 'seed')) throw new TypeError('seed is required');
  const rngState = seedToUint32(config.seed);
  const tuning = mergeTuning(config.tuning);
  const enemyTuning = mergeVarietyTuning(config.enemyTuning);
  const aiTuning = mergeAiTuning(config.aiTuning);
  const tactics = mergeTactics(config.tacticTuning);
  if (!Array.isArray(config.party) || config.party.length < 1 || config.party.length > MAX_PARTY) {
    throw new RangeError('Party size must be 1-4');
  }
  if (!Array.isArray(config.enemies) || config.enemies.length < 1 || config.enemies.length > MAX_ENEMIES) {
    throw new RangeError('Enemy count must be 1-4');
  }
  const focusValues = readArenaFocusFixture(config.startingFocus, config.party);
  const party = config.party.map((member, index) => (
    makeArenaPartyActor(member, index, config.party.length, focusValues[index], tuning)
  ));
  const enemies = config.enemies.map((entry, index) => (
    makeVarietyEnemy(entry, index, config.enemies.length, tuning, enemyTuning)
  ));
  assertUniqueActorIds([...party, ...enemies]);
  for (const actor of [...party, ...enemies]) {
    if (actor.radius * 2 > Math.min(tuning.arenaWidth, tuning.arenaHeight)) {
      throw new RangeError('Actor cannot fit in arena');
    }
  }
  let playerId = has(config, 'playerId') ? config.playerId : party[0].id;
  if (!party.some((member) => member.id === playerId)) {
    throw new RangeError('playerId must identify a party member');
  }
  if (!party.some((member) => member.id === playerId && living(member))) {
    playerId = party.find(living)?.id ?? playerId;
  }
  const enemyAi = config.enemyAi === undefined ? true : config.enemyAi;
  if (typeof enemyAi !== 'boolean') throw new TypeError('enemyAi must be a boolean');
  const companionAi = config.companionAi === undefined ? true : config.companionAi;
  if (typeof companionAi !== 'boolean') throw new TypeError('companionAi must be a boolean');
  const assigned = readTactics(config, party);
  const state = {
    version: ARENA_VERSION,
    tick: 0,
    paused: false,
    outcome: party.every((member) => member.hp === 0)
      ? (enemies.every((enemy) => enemy.hp === 0) ? 'simultaneous' : 'defeat')
      : (enemies.every((enemy) => enemy.hp === 0) ? 'victory' : null),
    seed: config.seed,
    rng: { state: rngState },
    enemyAi,
    enemyVariety: true,
    companionAi,
    playerId,
    tuning,
    enemyTuning,
    aiTuning,
    tactics,
    party,
    enemies,
    projectiles: [],
    nextProjectileId: 1,
    nextAttackId: 1,
    latches: {
      attackPressed: false,
      guardPressed: false,
      skillPressed: false,
      ultimatePressed: false,
    },
    holdover: defaultHoldover(),
    partyAi: makePartyAi(party, playerId, assigned),
  };
  return state;
}

export function readArenaInput(input) {
  const base = readRa05aInput(input);
  if (input === undefined || input === null) {
    return { ...base, switchToId: null, switchCycle: 0, setTactic: null };
  }
  if (!isPlainArenaObject(input)) throw new TypeError('input must be a plain object');
  let switchToId = null;
  if (has(input, 'switchToId') && input.switchToId !== undefined && input.switchToId !== null) {
    if (!isNonBlankString(input.switchToId)) throw new TypeError('switchToId must be a non-blank string');
    switchToId = input.switchToId;
  }
  let switchCycle = 0;
  if (has(input, 'switchCycle') && input.switchCycle !== undefined) {
    if (input.switchCycle !== -1 && input.switchCycle !== 0 && input.switchCycle !== 1) {
      throw new RangeError('switchCycle must be -1, 0 or 1');
    }
    switchCycle = input.switchCycle;
  }
  let setTactic = null;
  if (has(input, 'setTactic') && input.setTactic !== undefined && input.setTactic !== null) {
    if (!isPlainArenaObject(input.setTactic)) throw new TypeError('setTactic must be a plain object');
    if (!isNonBlankString(input.setTactic.id)) throw new TypeError('setTactic.id must be a non-blank string');
    tacticById(input.setTactic.preset);
    setTactic = { id: input.setTactic.id, preset: input.setTactic.preset };
  }
  return { ...base, switchToId, switchCycle, setTactic };
}

function assertPartyState(state) {
  if (!isPlainArenaObject(state)) throw new TypeError('state must be a plain object');
  if (state.version !== ARENA_VERSION) throw new RangeError('Unsupported arena version');
  if (!isCount(state.tick)) throw new RangeError('Invalid tick');
  if (typeof state.paused !== 'boolean') throw new TypeError('paused must be a boolean');
  if (state.outcome !== null && state.outcome !== 'victory' && state.outcome !== 'defeat' && state.outcome !== 'simultaneous') {
    throw new RangeError('Invalid outcome');
  }
  if (!isPlainArenaObject(state.rng) || !Number.isInteger(state.rng.state)) {
    throw new RangeError('Invalid rng state');
  }
  if (!Array.isArray(state.party) || state.party.length < 1 || state.party.length > MAX_PARTY) {
    throw new RangeError('Invalid party');
  }
  if (!Array.isArray(state.enemies) || state.enemies.length < 1 || state.enemies.length > MAX_ENEMIES) {
    throw new RangeError('Invalid enemies');
  }
  if (!isPlainArenaObject(state.tuning)) throw new TypeError('Invalid tuning');
  if (!isPlainArenaObject(state.enemyTuning)) throw new TypeError('Invalid enemy tuning');
  if (!isPlainArenaObject(state.aiTuning)) throw new TypeError('Invalid AI tuning');
  if (!isPlainArenaObject(state.tactics)) throw new TypeError('Invalid tactics');
  if (!isPlainArenaObject(state.latches)) throw new TypeError('Invalid latches');
  if (!isPlainArenaObject(state.holdover)) throw new TypeError('Invalid holdover');
  if (!isPlainArenaObject(state.partyAi)) throw new TypeError('Invalid party AI');
  if (!isNonBlankString(state.playerId)) throw new TypeError('Invalid playerId');
  if (!Array.isArray(state.projectiles)) throw new TypeError('Invalid projectiles');
  if (!isCount(state.nextProjectileId) || state.nextProjectileId < 1) {
    throw new RangeError('Invalid projectile counter');
  }
  if (!isCount(state.nextAttackId) || state.nextAttackId < 1) {
    throw new RangeError('Invalid attack counter');
  }
  if (typeof state.companionAi !== 'boolean') throw new TypeError('companionAi must be a boolean');
  return state;
}

function livingMembers(state) {
  return state.party.filter(living);
}

function isolateHeldInput(parsed, holdover) {
  return {
    ...parsed,
    attackHeld: holdover.attackHeld ? false : parsed.attackHeld,
    attackPressed: holdover.attackPressed ? false : parsed.attackPressed,
    guardPressed: holdover.guardPressed ? false : parsed.guardPressed,
  };
}

function refreshHoldover(holdover, parsed) {
  if (!parsed.attackHeld) holdover.attackHeld = false;
  if (!parsed.attackPressed) holdover.attackPressed = false;
  if (!parsed.guardPressed) holdover.guardPressed = false;
}

function emitControlChanged(state, events, previousId, nextId, reason) {
  if (previousId === nextId) return;
  events.push({
    type: 'control-changed',
    tick: state.tick,
    actorId: nextId,
    previousActorId: previousId,
    newActorId: nextId,
    reason,
  });
}

function applySwitch(state, nextId, reason, parsed, events) {
  const target = findActorById(state.party, nextId);
  if (!target || !living(target) || target.id === state.playerId) return false;
  const previousId = state.playerId;
  if (state.partyAi[previousId]) {
    state.partyAi[previousId].decision = living(findActorById(state.party, previousId)) ? 'idle' : 'defeated';
    state.partyAi[previousId].decisionTicks = 0;
    state.partyAi[previousId].commitTicks = 0;
  }
  state.playerId = target.id;
  if (state.partyAi[target.id]) {
    state.partyAi[target.id].decision = 'player';
    state.partyAi[target.id].moveX = 0;
    state.partyAi[target.id].moveY = 0;
  }
  state.holdover.attackHeld = parsed.attackHeld;
  state.holdover.attackPressed = parsed.attackPressed;
  state.holdover.guardPressed = parsed.guardPressed;
  state.latches.attackPressed = parsed.attackPressed;
  state.latches.guardPressed = parsed.guardPressed;
  state.latches.skillPressed = parsed.skillPressed;
  state.latches.ultimatePressed = parsed.ultimatePressed;
  emitControlChanged(state, events, previousId, target.id, reason);
  return true;
}

function resolveManualSwitch(state, parsed, events) {
  if (parsed.switchToId) {
    applySwitch(state, parsed.switchToId, 'manual', parsed, events);
    return;
  }
  if (parsed.switchCycle === 0) return;
  const members = livingMembers(state);
  if (members.length <= 1) return;
  const index = members.findIndex((member) => member.id === state.playerId);
  const from = index < 0 ? 0 : index;
  const next = members[(from + parsed.switchCycle + members.length) % members.length];
  applySwitch(state, next.id, 'cycle', parsed, events);
}

function applyTacticChange(state, change, events) {
  if (!change) return;
  const brain = state.partyAi[change.id];
  if (!brain) return;
  if (brain.preset === change.preset) return;
  const previous = brain.preset;
  brain.preset = change.preset;
  events.push({
    type: 'tactic-changed',
    tick: state.tick,
    actorId: change.id,
    previous,
    preset: change.preset,
  });
}

function controlCompanions(state, events) {
  if (!state.companionAi) {
    for (const member of state.party) {
      if (member.id === state.playerId) continue;
      if (state.partyAi[member.id] && !living(member)) state.partyAi[member.id].decision = 'defeated';
    }
    return;
  }
  for (const member of state.party) {
    if (member.id === state.playerId) {
      if (state.partyAi[member.id]) {
        state.partyAi[member.id].decision = living(member) ? 'player' : 'defeated';
      }
      continue;
    }
    planCompanion(state, member, events);
    if (!living(member)) continue;
    const steered = steerCompanion(state, member);
    controlArenaPartyActor(state, member, steered.input, events, steered.edges);
  }
}

function resolveCompanionSwings(state, events) {
  for (const member of state.party) {
    if (member.id === state.playerId) continue;
    resolveArenaOpeningSwing(state, member, events);
  }
}

export function stepArena(state, input) {
  assertPartyState(state);
  const next = cloneArenaState(state);
  if (next.paused || next.outcome !== null) {
    return { state: next, events: [] };
  }

  const parsed = readArenaInput(input);
  const events = [];
  const previousParty = next.party.map((member) => ({ x: member.x, y: member.y }));
  next.tick += 1;
  resolveManualSwitch(next, parsed, events);
  const previousPlayerId = next.playerId;
  applyTacticChange(next, parsed.setTactic, events);
  refreshHoldover(next.holdover, parsed);
  const playerInput = isolateHeldInput(parsed, next.holdover);

  const attackEdge = playerInput.attackPressed && !next.latches.attackPressed;
  const guardEdge = playerInput.guardPressed && !next.latches.guardPressed;
  const ultimateEdge = playerInput.ultimatePressed && !next.latches.ultimatePressed;
  next.latches.attackPressed = parsed.attackPressed;
  next.latches.guardPressed = parsed.guardPressed;
  next.latches.skillPressed = parsed.skillPressed;
  next.latches.ultimatePressed = parsed.ultimatePressed;

  tickArenaPartyTimers(next, events);

  const player = findActorById(next.party, next.playerId);
  controlArenaPartyActor(next, player, playerInput, events, { attackEdge, guardEdge, ultimateEdge });
  controlCompanions(next, events);
  resolveArenaOpeningSwing(next, player, events);
  resolveCompanionSwings(next, events);

  for (const [i, enemy] of next.enemies.entries()) {
    if (state.enemies[i].ai === 'telegraph' && enemy.defeated) {
      emitTelegraphEnd(next, enemy, events, 'cancelled');
    }
    stepVarietyEnemy(next, enemy, events);
  }
  stepProjectiles(next, previousParty, events);
  finishArenaTick(next, events);
  if (next.playerId !== previousPlayerId) {
    emitControlChanged(next, events, previousPlayerId, next.playerId, 'defeat');
    if (next.partyAi[previousPlayerId]) next.partyAi[previousPlayerId].decision = 'defeated';
    if (next.partyAi[next.playerId] && living(findActorById(next.party, next.playerId))) {
      next.partyAi[next.playerId].decision = 'player';
    }
    next.holdover = {
      attackHeld: parsed.attackHeld,
      attackPressed: parsed.attackPressed,
      guardPressed: parsed.guardPressed,
    };
    next.latches.attackPressed = parsed.attackPressed;
    next.latches.guardPressed = parsed.guardPressed;
  }
  for (const member of next.party) {
    if (!living(member) && next.partyAi[member.id]) {
      next.partyAi[member.id].decision = 'defeated';
      next.partyAi[member.id].moveX = 0;
      next.partyAi[member.id].moveY = 0;
    }
  }
  for (const enemy of next.enemies) refreshAttachedTelegraph(enemy);
  if (next.outcome !== null) clearProjectiles(next);
  return { state: next, events };
}

export function pauseArena(state) {
  assertPartyState(state);
  const next = cloneArenaState(state);
  next.paused = true;
  return next;
}

export function resumeArena(state) {
  assertPartyState(state);
  const next = cloneArenaState(state);
  next.paused = false;
  return next;
}

export function serializeArena(state) {
  assertPartyState(state);
  return JSON.parse(JSON.stringify(state));
}

export function setCompanionTactic(state, actorId, preset) {
  assertPartyState(state);
  tacticById(preset);
  const next = cloneArenaState(state);
  if (!next.partyAi[actorId]) throw new RangeError('Unknown party member');
  next.partyAi[actorId].preset = preset;
  return next;
}

function requireValid(ok) {
  if (!ok) throw new RangeError('Invalid arena snapshot');
}

function parseSnapshot(snapshot) {
  if (typeof snapshot === 'string') {
    try {
      snapshot = JSON.parse(snapshot);
    } catch {
      throw new TypeError('snapshot must be JSON-compatible');
    }
  }
  return snapshot;
}

function validateBrain(brain, actor, state) {
  requireValid(isPlainArenaObject(brain));
  requireValid(TACTIC_IDS.includes(brain.preset));
  requireValid(brain.targetId === null || state.enemies.some((enemy) => enemy.id === brain.targetId));
  requireValid([
    'player', 'idle', 'follow', 'approach', 'attack', 'guard', 'dodge', 'reposition', 'hold', 'defeated',
  ].includes(brain.decision));
  requireValid([brain.intentX, brain.intentY, brain.destX, brain.destY, brain.moveX, brain.moveY, brain.lastX, brain.lastY].every(isFiniteNumber));
  requireValid(typeof brain.run === 'boolean');
  for (const key of ['reactionTicks', 'decisionTicks', 'commitTicks', 'targetCommitTicks', 'stuckTicks']) {
    requireValid(isCount(brain[key]));
  }
  requireValid(isPlainArenaObject(brain.threatSeen));
  for (const value of Object.values(brain.threatSeen)) requireValid(isCount(value));
  requireValid(isPlainArenaObject(brain.latches));
  requireValid(typeof brain.latches.attackPressed === 'boolean' && typeof brain.latches.guardPressed === 'boolean');
  if (!living(actor)) requireValid(brain.decision === 'defeated' || actor.id === state.playerId || brain.decision === 'defeated');
}

export function restoreArena(snapshot) {
  snapshot = parseSnapshot(snapshot);
  if (isRa05aSnapshot(snapshot) || isRa05cSnapshot(snapshot)) {
    snapshot = adaptLegacySnapshot(snapshot);
  }
  assertPartyState(snapshot);
  const restored = serializeArena(snapshot);
  const initial = createArena({
    ...restored,
    startingFocus: restored.party.map((actor) => actor.focus),
    tactics: Object.fromEntries(restored.party.map((member) => [member.id, restored.partyAi[member.id]?.preset ?? DEFAULT_TACTIC])),
  });
  requireValid(restored.enemyVariety === true);
  requireValid(typeof restored.enemyAi === 'boolean' && restored.rng.state >>> 0 === restored.rng.state);
  requireValid(Object.keys(initial.tuning).every((key) => has(restored.tuning, key)));
  requireValid(Object.keys(initial.enemyTuning).every((key) => has(restored.enemyTuning, key)));
  requireValid(Object.keys(initial.aiTuning).every((key) => has(restored.aiTuning, key)));
  requireValid(TACTIC_IDS.every((id) => isPlainArenaObject(restored.tactics[id]) && restored.tactics[id].id === id));
  requireValid(Object.keys(initial.latches).every((key) => typeof restored.latches[key] === 'boolean'));
  requireValid(['attackHeld', 'attackPressed', 'guardPressed'].every((key) => typeof restored.holdover[key] === 'boolean'));
  requireValid(!restored.outcome || !restored.projectiles.length);
  requireValid(restored.party.some((member) => member.id === restored.playerId));
  const templates = allActors(initial);
  allActors(restored).forEach((actor, index) => {
    const base = templates[index];
    requireValid(base && actor.id === base.id && actor.side === base.side);
    for (const key of Object.keys(base)) {
      requireValid(has(actor, key));
      if (key.endsWith('Ticks')) requireValid(isCount(actor[key]));
      else if (key === 'facingX' || key === 'facingY') requireValid(isFiniteNumber(actor[key]));
    }
    requireValid(isFiniteNumber(actor.x) && isFiniteNumber(actor.y));
    requireValid(isCount(actor.hp) && actor.hp <= actor.maxHp);
    requireValid(actor.defeated === (actor.hp === 0));
    requireValid(Array.isArray(actor.swingHits) && new Set(actor.swingHits).size === actor.swingHits.length);
    if (actor.side === 'party') {
      requireValid(actor.guarding === (actor.guardTicks > 0));
      requireValid(actor.swingHits.every((id) => restored.enemies.some((enemy) => enemy.id === id)));
      requireValid(isPlainArenaObject(restored.partyAi[actor.id]));
      validateBrain(restored.partyAi[actor.id], actor, restored);
      return;
    }
    requireValid(['mimosa', 'pandan', 'pitcher', 'fern'].includes(actor.kind));
    requireValid(['idle', 'approach', 'telegraph', 'attack', 'recover', 'defeated'].includes(actor.ai));
  });
  requireValid(Object.keys(restored.partyAi).length === restored.party.length);
  return restored;
}
