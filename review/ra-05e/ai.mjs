// Rootbound After - RA-05E deterministic companion decisions.
// No wall clock, Math.random, DOM or storage. Ties resolve by stable id.

import { hypot } from '../ra-05c/geometry.mjs';
import { TARGET_SCORE_WEIGHTS, tacticById } from './tuning.mjs';
import {
  chooseSafePoint,
  collectVisibleThreats,
  recognisedThreats,
  rememberThreats,
  threatsHitting,
} from './threats.mjs';

function living(actor) {
  return actor && actor.hp > 0;
}

function byId(list, id) {
  return list.find((entry) => entry.id === id) ?? null;
}

function compareId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function meleeReach(actor, target, tuning) {
  return actor.radius + target.radius + tuning.meleeReach;
}

function inMelee(actor, target, tuning) {
  return hypot(target.x - actor.x, target.y - actor.y) <= meleeReach(actor, target, tuning);
}

function clampDest(x, y, actor, tuning) {
  return {
    x: Math.max(actor.radius, Math.min(tuning.arenaWidth - actor.radius, x)),
    y: Math.max(actor.radius, Math.min(tuning.arenaHeight - actor.radius, y)),
  };
}

function livingAllies(state, actor) {
  return state.party.filter((member) => living(member) && member.id !== actor.id);
}

function livingEnemies(state) {
  return state.enemies.filter(living);
}

function accessibility(actor, enemy, state) {
  const allies = livingAllies(state, actor);
  let blocked = 0;
  const dx = enemy.x - actor.x;
  const dy = enemy.y - actor.y;
  const dist = hypot(dx, dy);
  if (dist <= 1e-8) return 1;
  for (const ally of allies) {
    const ax = ally.x - actor.x;
    const ay = ally.y - actor.y;
    const proj = (ax * dx + ay * dy) / (dist * dist);
    if (proj <= 0.08 || proj >= 0.92) continue;
    const closestX = actor.x + dx * proj;
    const closestY = actor.y + dy * proj;
    if (hypot(ally.x - closestX, ally.y - closestY) < ally.radius + actor.radius + 4) blocked += 1;
  }
  return Math.max(0, 1 - blocked * 0.45);
}

function nearbyAllyCount(enemy, state, actor) {
  let count = 0;
  for (const ally of livingAllies(state, actor)) {
    if (hypot(ally.x - enemy.x, ally.y - enemy.y) <= 56) count += 1;
  }
  return count;
}

export function scoreTarget(actor, enemy, state, brain, tactic, weights = TARGET_SCORE_WEIGHTS) {
  const player = byId(state.party, state.playerId);
  const dist = hypot(enemy.x - actor.x, enemy.y - actor.y);
  const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
  const warning = enemy.telegraph;
  const seen = warning && brain.threatSeen?.['tel:' + (warning.attackId ?? enemy.id)];
  const telegraph = seen > state.aiTuning.reactionDelayTicks ? warning : null;
  const danger = telegraph && telegraph.targetId === actor.id ? 1 : 0;
  const playerThreat = player && telegraph && telegraph.targetId === player.id ? 1 : 0;
  const committed = brain.targetId === enemy.id ? 1 : 0;
  const access = accessibility(actor, enemy, state);
  const allies = nearbyAllyCount(enemy, state, actor);
  return (
    -dist * weights.distance * tactic.preferNear
    + (1 - hpRatio) * weights.remainingHp * tactic.preferLowHp
    + danger * weights.immediateDanger * tactic.threatWeight
    + playerThreat * weights.threatToPlayer * tactic.protectPlayer
    + committed * weights.commitment
    + access * weights.accessibility
    - allies * weights.nearbyAllies * tactic.spreadTargets
  );
}

export function selectTarget(actor, state, brain, tactic, aiTuning) {
  const enemies = livingEnemies(state).sort(compareId);
  if (enemies.length === 0) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const enemy of enemies) {
    const score = scoreTarget(actor, enemy, state, brain, tactic);
    if (
      best === null
      || score > bestScore + 1e-9
      || (Math.abs(score - bestScore) <= 1e-9 && enemy.id < best.id)
    ) {
      best = enemy;
      bestScore = score;
    }
  }
  const current = brain.targetId ? byId(enemies, brain.targetId) : null;
  if (current && brain.targetCommitTicks > 0) {
    const currentScore = scoreTarget(actor, current, state, brain, tactic);
    if (best.id !== current.id && bestScore < currentScore + aiTuning.retargetScoreDelta) {
      return current;
    }
  }
  return best;
}

function followSlot(state, actor, tactic, aiTuning) {
  const player = byId(state.party, state.playerId) ?? actor;
  const allies = state.party.filter(living);
  const index = Math.max(0, allies.findIndex((member) => member.id === actor.id));
  const count = Math.max(1, allies.length);
  const angle = (Math.PI * 2 * index) / count + Math.PI / 2;
  const radius = tactic.followDistance;
  return clampDest(
    player.x + Math.cos(angle) * radius,
    player.y + Math.sin(angle) * radius,
    actor,
    state.tuning,
  );
}

function approachPoint(actor, target, state, aiTuning) {
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = hypot(dx, dy);
  const reach = meleeReach(actor, target, state.tuning) - aiTuning.meleeSlack;
  if (dist <= 1e-8) return { x: actor.x, y: actor.y };
  const nx = dx / dist;
  const ny = dy / dist;
  const side = actor.id < target.id ? -1 : 1;
  const px = -ny * side * (aiTuning.allySeparation * 0.35);
  const py = nx * side * (aiTuning.allySeparation * 0.35);
  const stand = Math.max(0, dist - Math.max(8, reach));
  return clampDest(actor.x + nx * stand + px, actor.y + ny * stand + py, actor, state.tuning);
}

function separationOffset(actor, state, aiTuning) {
  let ox = 0;
  let oy = 0;
  for (const ally of livingAllies(state, actor)) {
    const dx = actor.x - ally.x;
    const dy = actor.y - ally.y;
    const dist = hypot(dx, dy);
    if (dist <= 1e-8) {
      ox += actor.id < ally.id ? -1 : 1;
      continue;
    }
    if (dist < aiTuning.allySeparation) {
      const push = (aiTuning.allySeparation - dist) / aiTuning.allySeparation;
      ox += (dx / dist) * push;
      oy += (dy / dist) * push;
    }
  }
  return { x: ox, y: oy };
}

function unstickOffset(actor, brain, target) {
  if (!target) return { x: 0, y: 0 };
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const side = actor.id < (target.id ?? '') ? -1 : 1;
  return { x: -dy * side, y: dx * side };
}

function canGuard(actor) {
  return living(actor) && !actor.guarding && actor.guardRecoveryTicks === 0 && actor.attackTicks === 0 && actor.recoveryTicks === 0;
}

function canAttack(actor) {
  return living(actor) && !actor.guarding && actor.recoveryTicks === 0 && actor.attackTicks === 0;
}

function emitDecision(state, actor, brain, events, previous) {
  if (previous.decision !== brain.decision) {
    events.push({
      type: 'companion-decision-changed',
      tick: state.tick,
      actorId: actor.id,
      previous: previous.decision,
      decision: brain.decision,
      targetId: brain.targetId,
    });
  }
  if (previous.targetId !== brain.targetId) {
    events.push({
      type: 'companion-target-changed',
      tick: state.tick,
      actorId: actor.id,
      previous: previous.targetId,
      targetId: brain.targetId,
    });
  }
  if (brain.decision === 'dodge' && previous.decision !== 'dodge') {
    events.push({
      type: 'companion-dodge',
      tick: state.tick,
      actorId: actor.id,
      x: actor.x,
      y: actor.y,
      destX: brain.destX,
      destY: brain.destY,
    });
  }
}

function setIntent(brain, decision, dest, run) {
  brain.decision = decision;
  brain.destX = dest.x;
  brain.destY = dest.y;
  brain.intentX = dest.x;
  brain.intentY = dest.y;
  brain.run = run;
}

export function makeBrain(preset = 'balanced') {
  tacticById(preset);
  return {
    preset,
    targetId: null,
    decision: 'idle',
    intentX: 0,
    intentY: 0,
    destX: 0,
    destY: 0,
    moveX: 0,
    moveY: 0,
    run: false,
    reactionTicks: 0,
    decisionTicks: 0,
    commitTicks: 0,
    targetCommitTicks: 0,
    stuckTicks: 0,
    lastX: 0,
    lastY: 0,
    threatSeen: {},
    latches: {
      attackPressed: false,
      guardPressed: false,
    },
  };
}

export function planCompanion(state, actor, events) {
  const brain = state.partyAi[actor.id];
  const previous = {
    decision: brain.decision,
    targetId: brain.targetId,
  };
  if (!living(actor)) {
    brain.decision = 'defeated';
    brain.targetId = null;
    brain.moveX = 0;
    brain.moveY = 0;
    brain.run = false;
    emitDecision(state, actor, brain, events, previous);
    return brain;
  }

  const aiTuning = state.aiTuning;
  const tactic = state.tactics[brain.preset] ?? tacticById(brain.preset);
  const visible = collectVisibleThreats(state, aiTuning);
  rememberThreats(brain, visible);
  const known = recognisedThreats(brain, visible, aiTuning.reactionDelayTicks);
  const hitting = threatsHitting(known, actor);

  if (brain.decisionTicks > 0) brain.decisionTicks -= 1;
  if (brain.commitTicks > 0) brain.commitTicks -= 1;
  if (brain.targetCommitTicks > 0) brain.targetCommitTicks -= 1;

  const moved = hypot(actor.x - brain.lastX, actor.y - brain.lastY);
  if ((brain.moveX !== 0 || brain.moveY !== 0) && moved < aiTuning.stuckMoveEpsilon) {
    brain.stuckTicks += 1;
  } else {
    brain.stuckTicks = 0;
  }
  brain.lastX = actor.x;
  brain.lastY = actor.y;

  const urgent = hitting.length > 0;
  if (brain.decision === 'dodge' && brain.commitTicks > 0 && urgent) {
    const destProbe = { x: brain.destX, y: brain.destY, radius: actor.radius };
    const destStillHit = threatsHitting(known, destProbe).length > 0;
    if (!destStillHit) return brain;
  }
  if (brain.decision === 'guard' && brain.commitTicks > 0 && urgent && actor.guarding) {
    return brain;
  }
  const due = brain.decisionTicks <= 0 || (urgent && brain.decision !== 'dodge' && brain.decision !== 'guard');
  if (!due && brain.commitTicks > 0 && !urgent) {
    return brain;
  }
  if (!due && !urgent) return brain;

  const player = byId(state.party, state.playerId);
  const target = selectTarget(actor, state, brain, tactic, aiTuning);
  if (target && target.id !== brain.targetId) {
    brain.targetId = target.id;
    brain.targetCommitTicks = aiTuning.targetCommitTicks;
  } else if (!target) {
    brain.targetId = null;
  }

  if (urgent) {
    const safe = chooseSafePoint(actor, known, state, aiTuning, actor.x, actor.y);
    const escapeTicks = safe ? safe.travel / Math.max(1e-6, state.tuning.runSpeed) * 60 : Infinity;
    const impact = Math.min(...hitting.map((threat) => threat.remainingTicks));
    const canEscape = safe && safe.hits === 0 && escapeTicks <= impact + tactic.riskTolerance * 10;
    if (canEscape) {
      setIntent(brain, 'dodge', safe.point, true);
      brain.commitTicks = Math.max(aiTuning.dodgeCommitTicks, Math.ceil(escapeTicks) + 2);
      brain.decisionTicks = aiTuning.decisionIntervalTicks;
      emitDecision(state, actor, brain, events, previous);
      return brain;
    }
    if (canGuard(actor)) {
      setIntent(brain, 'guard', { x: actor.x, y: actor.y }, false);
      brain.commitTicks = Math.max(aiTuning.commitTicks, impact);
      brain.decisionTicks = aiTuning.decisionIntervalTicks;
      emitDecision(state, actor, brain, events, previous);
      return brain;
    }
    if (safe) {
      setIntent(brain, 'dodge', safe.point, true);
      brain.commitTicks = aiTuning.dodgeCommitTicks;
      brain.decisionTicks = aiTuning.decisionIntervalTicks;
      emitDecision(state, actor, brain, events, previous);
      return brain;
    }
  }

  if (!target) {
    const slot = followSlot(state, actor, tactic, aiTuning);
    setIntent(brain, 'follow', slot, hypot(slot.x - actor.x, slot.y - actor.y) > aiTuning.approachRunDistance);
    brain.commitTicks = aiTuning.commitTicks;
    brain.decisionTicks = aiTuning.decisionIntervalTicks;
    emitDecision(state, actor, brain, events, previous);
    return brain;
  }

  const playerDist = player ? hypot(player.x - actor.x, player.y - actor.y) : 0;
  if (player && playerDist > tactic.maxPlayerDistance && tactic.holdNearAllies >= 0.85) {
    const slot = followSlot(state, actor, tactic, aiTuning);
    setIntent(brain, 'follow', slot, true);
    brain.commitTicks = aiTuning.commitTicks;
    brain.decisionTicks = aiTuning.decisionIntervalTicks;
    emitDecision(state, actor, brain, events, previous);
    return brain;
  }

  const dangerHere = threatsHitting(known, actor).length > 0;
  const liveThreat = known.length > 0;
  if (inMelee(actor, target, state.tuning) && canAttack(actor) && !dangerHere && (!tactic.attackWhenSafeOnly || !liveThreat)) {
    setIntent(brain, 'attack', { x: target.x, y: target.y }, false);
    brain.commitTicks = aiTuning.commitTicks;
    brain.decisionTicks = aiTuning.decisionIntervalTicks;
    emitDecision(state, actor, brain, events, previous);
    return brain;
  }

  let dest = approachPoint(actor, target, state, aiTuning);
  const sep = separationOffset(actor, state, aiTuning);
  dest = clampDest(dest.x + sep.x * 16, dest.y + sep.y * 16, actor, state.tuning);
  if (liveThreat && threatsHitting(known, { x: dest.x, y: dest.y, radius: actor.radius }).length > 0) {
    const safe = chooseSafePoint(actor, known, state, aiTuning, actor.x, actor.y);
    if (safe && safe.hits === 0) dest = safe.point;
    else {
      setIntent(brain, 'hold', { x: actor.x, y: actor.y }, false);
      brain.commitTicks = aiTuning.commitTicks;
      brain.decisionTicks = aiTuning.decisionIntervalTicks;
      emitDecision(state, actor, brain, events, previous);
      return brain;
    }
  }
  if (brain.stuckTicks >= aiTuning.stuckTicks) {
    const side = unstickOffset(actor, brain, target);
    dest = clampDest(actor.x + side.x, actor.y + side.y, actor, state.tuning);
    brain.stuckTicks = 0;
  }
  const far = hypot(dest.x - actor.x, dest.y - actor.y) > aiTuning.approachRunDistance;
  setIntent(brain, 'approach', dest, far);
  brain.commitTicks = aiTuning.commitTicks;
  brain.decisionTicks = aiTuning.decisionIntervalTicks;
  emitDecision(state, actor, brain, events, previous);
  return brain;
}

export function companionInput(state, actor) {
  const brain = state.partyAi[actor.id];
  const empty = {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    attackPressed: false,
    attackHeld: false,
    guardPressed: false,
    skillPressed: false,
    ultimatePressed: false,
    run: false,
  };
  if (!living(actor) || !brain) return empty;
  const target = brain.targetId ? byId(state.enemies, brain.targetId) : null;
  let destX = brain.destX;
  let destY = brain.destY;
  if (brain.decision !== 'dodge' && brain.decision !== 'guard') {
    const sep = separationOffset(actor, state, state.aiTuning);
    destX += sep.x * 12;
    destY += sep.y * 12;
  }
  const dx = destX - actor.x;
  const dy = destY - actor.y;
  const dist = hypot(dx, dy);
  let moveX = 0;
  let moveY = 0;
  let run = brain.run;
  if (brain.decision !== 'guard' && brain.decision !== 'attack' && dist > state.aiTuning.arriveRadius) {
    const mag = run ? 1 : state.aiTuning.followWalkMagnitude;
    moveX = (dx / dist) * mag;
    moveY = (dy / dist) * mag;
  } else if (brain.decision === 'dodge' && dist > 2) {
    moveX = dx / dist;
    moveY = dy / dist;
    run = true;
  } else if (brain.decision === 'approach' && dist > 2) {
    const mag = run ? 1 : 0.7;
    moveX = (dx / dist) * mag;
    moveY = (dy / dist) * mag;
  }
  brain.moveX = moveX;
  brain.moveY = moveY;
  brain.run = run;

  let aimX = 0;
  let aimY = 0;
  if (target && living(target)) {
    aimX = target.x - actor.x;
    aimY = target.y - actor.y;
  } else if (moveX !== 0 || moveY !== 0) {
    aimX = moveX;
    aimY = moveY;
  }

  const wantsAttack = brain.decision === 'attack' && !!target && living(target) && inMelee(actor, target, state.tuning);
  const wantsGuard = brain.decision === 'guard';
  return {
    moveX,
    moveY,
    aimX,
    aimY,
    attackPressed: wantsAttack,
    attackHeld: wantsAttack,
    guardPressed: wantsGuard,
    skillPressed: false,
    ultimatePressed: false,
    run,
  };
}

export function steerCompanion(state, actor) {
  const input = companionInput(state, actor);
  const brain = state.partyAi[actor.id];
  const attackEdge = input.attackPressed && !brain.latches.attackPressed;
  const guardEdge = input.guardPressed && !brain.latches.guardPressed;
  brain.latches.attackPressed = input.attackPressed;
  brain.latches.guardPressed = input.guardPressed;
  return { input, edges: { attackEdge, guardEdge, ultimateEdge: false } };
}
