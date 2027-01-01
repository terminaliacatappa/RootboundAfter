// Rootbound After - RA-05E snapshot compatibility.
// Valid RA-05A v1 and RA-05C v2 snapshots upgrade into the party schema.
// Production saves are not modified.

import { restoreArena as restoreRa05c } from '../ra-05c/arena.mjs';
import { PARTY_VERSION, DEFAULT_TACTIC, mergeAiTuning, mergeTactics } from './tuning.mjs';
import { makeBrain } from './ai.mjs';

function clone(value) {
  return structuredClone(value);
}

export function isRa05aSnapshot(snapshot) {
  return snapshot && snapshot.version === 1 && snapshot.enemyVariety !== true && snapshot.partyAi === undefined;
}

export function isRa05cSnapshot(snapshot) {
  return snapshot && snapshot.version === 2 && snapshot.partyAi === undefined;
}

export function defaultHoldover() {
  return {
    attackHeld: false,
    attackPressed: false,
    guardPressed: false,
  };
}

export function attachPartyFields(state, config = {}) {
  const next = clone(state);
  next.version = PARTY_VERSION;
  next.companionAi = config.companionAi === undefined ? true : config.companionAi;
  next.aiTuning = mergeAiTuning(config.aiTuning);
  next.tactics = mergeTactics(config.tacticTuning);
  next.partyAi = Object.create(null);
  const tactics = config.tactics && typeof config.tactics === 'object' ? config.tactics : {};
  for (const member of next.party) {
    const preset = Object.hasOwn(tactics,member.id) ? tactics[member.id] : DEFAULT_TACTIC;
    next.partyAi[member.id] = makeBrain(preset);
    next.partyAi[member.id].lastX = member.x;
    next.partyAi[member.id].lastY = member.y;
    next.partyAi[member.id].destX = member.x;
    next.partyAi[member.id].destY = member.y;
    next.partyAi[member.id].intentX = member.x;
    next.partyAi[member.id].intentY = member.y;
    if (!member.hp) next.partyAi[member.id].decision = 'defeated';
    else if (member.id === next.playerId) next.partyAi[member.id].decision = 'player';
  }
  next.partyAi = {...next.partyAi};
  next.holdover = defaultHoldover();
  return next;
}

export function adaptLegacySnapshot(snapshot) {
  const restored = restoreRa05c(snapshot);
  return attachPartyFields(restored);
}
