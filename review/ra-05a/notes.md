# RA-05A real-time combat simulation prototype

Authority: existing RPG rules remain in force. This folder is an inactive
experiment. Turn-based combat, production play, saves, settlement, recruitment,
story and economy are unchanged.

No renderer, DOM, browser input, audio or storage.

## Exported API

From `review/ra-05a/arena.mjs`:

- `createArena(config) -> state`
- `stepArena(state, input) -> { state, events }`
- `pauseArena(state) -> state`
- `resumeArena(state) -> state`
- `serializeArena(state) -> snapshot`
- `restoreArena(snapshot) -> state`
- `readArenaInput(input) -> parsedInput`
- `accumulateTicks(accumulator, elapsedSeconds) -> { ticks, accumulator }`
- `TICK_HZ` (`60`)
- `TICK_DT` (`1/60`)
- `MAX_PARTY` (`4`)
- `ARENA_VERSION` (`1`)
- `PROVISIONAL_TUNING`

`createArena`, `pauseArena`, `resumeArena`, `serializeArena` and `restoreArena`
return cloned JSON-compatible objects. `stepArena` never mutates the caller
state or input.

Paused or terminal states ignore input, emit no events and do not advance
`tick`.

## Config schema

```
{
  seed,                 // required safe integer or non-empty string
  startingFocus,        // required: 0-5, array, or { [partyId]: focus }
  party: [PartyMember], // 1-4
  enemies: [Enemy],     // Mimosa only in RA-05A
  playerId?,            // defaults to party[0].id
  enemyAi?,             // default true; false freezes Mimosa in idle
  tuning?               // partial overlay of PROVISIONAL_TUNING
}
```

PartyMember:

```
{
  id, species, maxHp, attack|atk, defense|def, speed,
  hp?, name?, x?, y?, radius?, ultimate?, skillCost? // skillCost 1-3 or omitted
}
```

Enemy:

```
{ kind: 'mimosa', id?, hp?, maxHp?, attack|atk?, defense|def?, speed?, x?, y?, radius? }
```

Missing Mimosa stats come from `review/ra-03d/enemies.mjs`.

## Input schema

```
{
  moveX, moveY,          // analogue axes; magnitude > 1 is normalised
  aimX, aimY,            // optional explicit aim; (0,0) means assisted targeting
  attackPressed,         // edge: one deliberate claw swipe
  attackHeld,            // level: repeat after recovery
  guardPressed,          // edge: one Guard
  skillPressed,          // edge: extension point
  ultimatePressed?,      // edge: extension point, default false
  run?                   // optional force-run while moving, default false
}
```

Omitted fields default to `0` or `false`. Non-finite axes or non-boolean buttons
throw. Held `attackPressed` / `guardPressed` / `skillPressed` do not retrigger.

## State schema

```
{
  version, tick, paused, outcome, seed, rng: { state },
  enemyAi, playerId, tuning, party, enemies, latches
}
```

`outcome` is `null`, `'victory'`, `'defeat'` or `'simultaneous'`.

Party actor: identity, species, HP, Attack, Defence, Speed, Focus, ultimate,
position, radius, facing, guard/attack/recovery timers, invulnerability.

Enemy actor: Mimosa identity, Thorn move, HP, stats, AI phase, serializable
`telegraph` or `null`.

AI phases: `idle`, `approach`, `telegraph`, `attack`, `recover`, `defeated`.

## Events

Presentation only. Each event includes `type`, `tick` and `actorId`. Targeted
events include `targetId`. Spatial events include coordinates.

Required types: `attack-start`, `attack-hit`, `attack-miss`, `damage`,
`guard-start`, `guard-end`, `focus-change`, `enemy-telegraph`, `knockback`,
`defeated`, `victory`, `defeat`.

Extension event: `ultimate-request`.

Simultaneous wipe emits `defeat` with `simultaneous: true` and sets
`outcome: 'simultaneous'`.

## Combat rules reused

- Damage: `max(1, round(Attack) - Defence)`, matching `battle.js`.
- Guard mitigation: `ceil(raw * 0.5)`, matching RA-03E.
- Focus: `nextFocus` from RA-02. Strike and Guard grant 1, cap 5. Skills cost 1-3.
- Starting Focus is never invented. Playtest fixture remains 1 when supplied.

## Provisional tuning

All values below are PROVISIONAL.

| Key | Value |
| --- | --- |
| arena | 360 x 640 |
| player / enemy radius | 12 / 16 |
| walk / run | 84 / 156 |
| melee reach / arc | 28 / 90 degrees |
| attack active / recovery | 4 ticks / `max(8, round(20 * 14 / Speed))` |
| Guard duration / recovery | 30 / 24 ticks |
| invulnerability | 30 ticks |
| knockback | 18 |
| Mimosa idle / approach | 18 ticks / 72 speed |
| Thorn range / telegraph / active / recover | 78 / 36 / 8 / 42 |
| Thorn radius | 34 |

Walk/run curve matches the hub: magnitude `<= 0.68` walks, outer travel runs.
The running-start hop is not simulated and grants no invulnerability.

## Tick order

1. Advance tick.
2. Continue in-flight player swings and timers.
3. Move the player-controlled actor.
4. Guard, attack, skill and ultimate edges.
5. Mimosa AI, including a committed Thorn if Mimosa died this tick.
6. Circular body separation and arena clamps.
7. Victory, defeat or simultaneous outcome.

Attack hitboxes are independent of physical collision.

## Design assumptions

- Only the `playerId` actor reads input. Companions keep independent resources
  and do not act. Future party AI can occupy the same actor records.
- Assisted targeting chooses the nearest living enemy in melee reach, then the
  lowest stable `id`.
- Explicit aim skips assist and uses facing plus arc.
- One Focus is granted when a swing or Guard successfully starts, never per
  frame or per target.
- Skills remain inert until effects are approved. `ultimatePressed` emits `ultimate-request`
  and does not change the gauge.
- Mimosa Thorn locks onto the target's position at telegraph start so the
  player can leave the circle.
- Defeat is a full party wipe. Victory is a full enemy wipe.
- An in-flight Thorn still resolves if Mimosa dies on the same tick, so
  simultaneous defeat is observable.
- Seeded RNG is stored even though Mimosa's loop is deterministic.

## Compatibility

- Approved modules are imported read-only.
- Existing turn-based combat is untouched.
- Ultimate gauge is stored because RA-05A requires the field; current
  turn-based checkpoints do not yet persist it.
- `defense` is accepted as well as `def`.

## RA-05E reuse

`tickArenaPartyTimers`, `controlArenaPartyActor`, `resolveArenaOpeningSwing`,
`partyActorCanAct` and `moveArenaPartyActor` are exported so later party
simulation can drive each living member through the same combat kernel.
`stepPartyPhase` still controls only `playerId` and keeps the reviewed tick
order. RA-05A `createArena` remains Mimosa-only.

## Review decisions

Simultaneous wipes remain distinct in simulation and count as defeat for future
settlement. No arena outcome currently changes expedition progress. Control
passes to the first surviving party member if the controlled actor falls.
Guard halves damage without healing for this experiment. Tuning remains
provisional. No unimplemented skill consumes Focus or recovery time.
