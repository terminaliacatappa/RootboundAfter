# RA-05E real-time companion AI and character switching

Authority: existing RPG rules remain in force. This folder extends the reviewed
RA-05C mixed encounter simulation. RA-05A and RA-05C entry points keep their
reviewed behaviour so RA-05D single-character practice stays unchanged.

No renderer, DOM, browser input, audio, storage or expedition integration.

## Why RA-05A files changed

- `review/ra-05a/arena.mjs`: exported `tickArenaPartyTimers`,
  `controlArenaPartyActor`, `resolveArenaOpeningSwing`, `partyActorCanAct` and
  `moveArenaPartyActor` so each living party member can reuse the same combat
  kernel. `stepPartyPhase` still drives only `playerId`. Tick order, damage,
  Guard, Focus and Mimosa outcomes are unchanged.
- `review/ra-05a/notes.md`: records that reuse.
- `review/ra-05a/tuning.mjs`: unchanged.
- RA-05C simulation modules: unchanged.

## Exported API

From `review/ra-05e/arena.mjs`:

- `createArena(config) -> state`
- `stepArena(state, input) -> { state, events }`
- `pauseArena(state) -> state`
- `resumeArena(state) -> state`
- `serializeArena(state) -> snapshot`
- `restoreArena(snapshot) -> state`
- `readArenaInput(input) -> parsedInput`
- `setCompanionTactic(state, actorId, preset) -> state`
- `collectTelegraphs(state) -> telegraph[]`
- `accumulateTicks(accumulator, elapsedSeconds) -> { ticks, accumulator }`
- `ARENA_VERSION` (`3`)
- `PARTY_VERSION` (`3`)
- `MAX_PARTY` (`4`)
- `MAX_ENEMIES` (`4`)
- `TICK_HZ` (`60`)
- `TICK_DT` (`1/60`)
- `TACTIC_IDS`
- `PROVISIONAL_TUNING`

Also:

- `review/ra-05e/tuning.mjs`: `PROVISIONAL_AI_TUNING`, `PROVISIONAL_TACTICS`,
  `TARGET_SCORE_WEIGHTS`, `mergeAiTuning`, `mergeTactics`, `tacticById`
- `review/ra-05e/threats.mjs`: visible-threat collection and geometry tests
- `review/ra-05e/ai.mjs`: deterministic target scoring and companion planning
- `review/ra-05e/compat.mjs`: RA-05A / RA-05C snapshot upgrade
- `review/ra-05e/fixtures.mjs`: Freddie, Kaya and the Mimosa/Pandan demo
- `review/ra-05e/bench.mjs`: reproducible 60 Hz timing script

## Config schema

```
{
  seed, startingFocus, party, enemies, playerId?, enemyAi?,
  companionAi?,     // default true
  tuning?,          // RA-05A overlay, including practice walk 96.6 / run 179.4
  enemyTuning?,     // RA-05C overlay
  aiTuning?,        // RA-05E overlay of PROVISIONAL_AI_TUNING
  tacticTuning?,    // optional overlay of the four presets
  tactics?          // { [partyId]: 'balanced'|'aggressive'|'defensive'|'support' }
}
```

Freddie and Kaya keep established stats. Starting Focus 1 is a playtest fixture
only.

## Input schema

RA-05A / RA-05C fields plus:

```
{
  switchToId?,     // living party id; invalid or defeated ids are ignored
  switchCycle?,    // -1 previous living, +1 next living, 0 none
  setTactic?       // { id, preset }
}
```

`switchToId` wins if both switch fields are present. There is no switching
cooldown.

## State schema

RA-05C version 2 fields plus:

```
{
  version: 3,
  companionAi,
  aiTuning,
  tactics,          // merged preset table
  holdover: { attackHeld, attackPressed, guardPressed },
  partyAi: {
    [partyId]: {
      preset, targetId, decision,
      intentX, intentY, destX, destY, moveX, moveY, run,
      reactionTicks, decisionTicks, commitTicks, targetCommitTicks, stuckTicks,
      lastX, lastY, threatSeen, latches
    }
  }
}
```

`decision` is `player`, `idle`, `follow`, `approach`, `attack`, `guard`,
`dodge`, `reposition`, `hold` or `defeated`.

## Character switching

- Exactly one living member is `playerId` during an active encounter.
- Manual switch transfers control immediately. The previous member becomes AI.
- Positions, HP, Focus, ultimate, facing, attack recovery, Guard recovery and
  invulnerability stay on the original actor.
- In-flight attacks continue. Switching cannot cancel recovery, grant
  invulnerability or start a second swing.
- Held Attack or Guard is isolated through `holdover` until those inputs
  release, so the newly controlled member does not inherit the hold.
- Invalid or defeated `switchToId` values are ignored.
- One-character parties remain valid; cycling is a no-op.
- If the controlled member falls, control moves to the first living party
  member in array order, matching reviewed RA-05A `selectSurvivor`.
- `control-changed` reports `previousActorId`, `newActorId`, `tick` and
  `reason` (`manual`, `cycle` or `defeat`).

## Tactical presets

All numbers below are PROVISIONAL.

| Preset | Role |
| --- | --- |
| balanced | Default. Attack suitable enemies, avoid significant threats, stay reasonably near allies. |
| aggressive | Prefer offensive pressure and accept more positioning risk. Still leave obviously lethal telegraphs when a safe candidate exists. |
| defensive | Stay close to the controlled member, prefer threats aimed at that member, favour Guard. |
| support | Stay near allies, prioritise survival, attack only when the current tile is safe. `supportExtension` is reserved and unused. |

No healing, resurrection, interception, damage-sharing, taunts or extra
abilities are implemented.

## Target scoring

```
score =
  - distance * distanceWeight * preferNear
  + (1 - hp/maxHp) * remainingHp * preferLowHp
  + selfTelegraph * immediateDanger * threatWeight
  + playerTelegraph * threatToPlayer * protectPlayer
  + currentTarget * commitment
  + accessibility * accessibilityWeight
  - nearbyAllies * nearbyAlliesWeight * spreadTargets
```

PROVISIONAL weights: distance 1, remaining HP 22, immediate danger 16, threat
to player 20, commitment 24, accessibility 12, nearby allies 10.

Ties use the lowest stable enemy id. A committed target is kept unless the
challenger beats it by `retargetScoreDelta` (18) or the commitment expires.

## Threat avoidance

Companions observe only:

- active Mimosa circles, Pandan sectors, Pitcher capsules and Nest fern fans
- live fern projectiles

They do not read idle or approach intent. A newly seen threat is ignored until
`reactionDelayTicks` have elapsed.

Every decision samples a bounded ring of candidate points plus stay and a
preferred combat point. Each candidate is clamped to the arena and tested with
RA-05C geometry, including swept projectile motion. The chosen point minimises
remaining hits, then travel, then preference, with stable coordinate ties.

If no safe candidate exists before impact and Guard is available, the companion
Guards. Decision interval, commitment and dodge commitment prevent per-tick
replanning and oscillation.

## Companion movement and combat

Companions use the same walk/run curve, collision separation and arena clamps
as the player. They approach a personal stand-off point, face the committed
target, and attack or Guard through `controlArenaPartyActor`. Damage, Focus,
knockback and invulnerability are the approved kernel, not a second system.

Party timers advance once per tick for every member, independent of party size.

## Tick order

1. Advance tick.
2. Manual switch and tactic changes, with held-input isolation.
3. Party timers for every member.
4. Player-controlled movement, Guard, attack and ultimate request.
5. Companion planning and the same combat kernel.
6. Opening-swing resolution for every member who started an attack this tick.
7. Independent enemy machines.
8. Projectile motion and hits.
9. Body separation, survivor control and outcome.
10. Automatic `control-changed` if the controlled member fell.

## Compatibility

- RA-05A v1 and RA-05C v2 snapshots restore through `compat.mjs`.
- RA-05C `createArena` / `stepArena` are unchanged, so RA-05D continues to
  import the reviewed single-character encounter.
- A one-member RA-05E encounter matches RA-05C positions, HP and outcome for
  the same seed and inputs.

## Known limitations

- Support has no approved heal or intercept yet.
- Companions can still be hit during the reaction window.
- Four-versus-four planning is bounded but more expensive than a solo bout.
- No renderer, touch HUD or production integration lives here.
