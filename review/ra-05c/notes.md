# RA-05C real-time enemy variety and attack patterns

Authority: existing RPG rules remain in force. This folder extends the RA-05A
simulation. RA-05A `createArena` remains Mimosa-only so the reviewed tests and
the RA-05B renderer keep working unchanged.

No renderer, DOM, browser input, audio, storage or expedition integration.

## Why RA-05A files changed

- `review/ra-05a/arena.mjs`: `stepArena` now calls exported party-phase helpers
  (`stepPartyPhase`, `finishArenaTick`) and a few kernel accessors. Tick order
  and Mimosa outcomes are unchanged. `createArena` still throws
  `RA-05A supports Mimosa only` for other kinds.
- `review/ra-05a/tuning.mjs`: unchanged. New enemy numbers live here.

## Exported API

From `review/ra-05c/arena.mjs`:

- `createArena(config) -> state`
- `stepArena(state, input) -> { state, events }`
- `pauseArena(state) -> state`
- `resumeArena(state) -> state`
- `serializeArena(state) -> snapshot`
- `restoreArena(snapshot) -> state`
- `collectTelegraphs(state) -> telegraph[]`
- `readArenaInput(input) -> parsedInput`
- `accumulateTicks(accumulator, elapsedSeconds) -> { ticks, accumulator }`
- `ARENA_VERSION` (`2`)
- `VARIETY_VERSION` (`2`)
- `MAX_PARTY` (`4`)
- `MAX_ENEMIES` (`4`)
- `TICK_HZ` (`60`)
- `TICK_DT` (`1/60`)
- `PROVISIONAL_TUNING`

Also:

- `review/ra-05c/tuning.mjs`: `PROVISIONAL_VARIETY_TUNING`, `mergeVarietyTuning`,
  `kindTuning`, `VARIETY_KINDS`, `MAX_ENEMIES`, `VARIETY_VERSION`
- `review/ra-05c/geometry.mjs`: hit tests used by combat and available to tools
- `review/ra-05c/compat.mjs`: `adaptRa05aSnapshot`, `isRa05aSnapshot`
- `review/ra-05c/projectiles.mjs`: projectile spawn and step helpers
- `review/ra-05c/telegraph.mjs`: telegraph constructors and `collectTelegraphs`
- `review/ra-05c/enemies.mjs`: variety factories and steppers

## Config schema

```
{
  seed, startingFocus, party, enemies, playerId?, enemyAi?,
  tuning?,          // RA-05A overlay, including practice-arena overrides
  enemyTuning?      // RA-05C overlay of PROVISIONAL_VARIETY_TUNING
}
```

Enemy: `{ kind: 'mimosa'|'pandan'|'pitcher'|'fern', id?, hp?, maxHp?, attack|atk?, defense|def?, speed?, x?, y?, radius? }`

Missing stats come from `review/ra-03d/enemies.mjs`. Banyan is rejected.

## Enemy behaviour

Shared phases: `idle`, `approach`, `telegraph`, `attack`, `recover`, `defeated`.
Each enemy selects the nearest living party member, then the lowest stable id.
Target and facing lock when the telegraph begins. Recovery timers are independent.
Opening idle is `enemyIdleTicks + index * attackStaggerTicks`.

- Mimosa / Thorn: unchanged RA-05A circle locked to the target position at
  telegraph start.
- Pandan / Blade: approaches, locks facing, sweeps a sector. The player can
  leave sideways or behind.
- Pitcher / Drain: approaches to strike range, locks a directional capsule,
  damages only on a hit, then restores `ceil(actualDamage / 2)` HP without
  exceeding max HP. Misses, invulnerability and zero damage grant no heal.
  A defeated Pitcher cannot resurrect.
- Nest fern / Spore: holds a preferred distance, telegraphs a three-ray fan,
  then releases independent physical spores. No homing. No Regrow, poison or
  paralysis.

## Telegraph schemas

Every telegraph includes `actorId`, `attackId`, `attackName`, `move`, `shape`,
`originX`, `originY`, `targetId`, `targetX`, `targetY`, `dirX`, `dirY`,
`range`, `remainingTicks`, `totalTicks`.

- Circle / Mimosa: plus RA-05A `radius`. Damage uses
  `distance <= target.radius + radius` around `(targetX, targetY)`.
- Sector / Pandan: plus `radius`, `arcRadians`, `halfAngle`, `startAngle`,
  `endAngle`. Origin follows the Pandan body; facing stays locked.
- Strike / Pitcher: plus `width`, `radius = width/2`. Capsule from origin
  along `(dirX, dirY)` for `range`.
- Fan / Nest fern: plus `spreadRadians`, `projectileCount`, `projectileRadius`,
  `projectileSpeed`, `lifetimeTicks`, `rays[{ dirX, dirY, angle, offset }]`.
  The fan itself does not deal damage; the spawned spores do.

## Projectile schema

```
{
  id, sourceActorId, sourceAttackId,
  x, y, vx, vy, radius, damage,
  remainingLifetime, hitIds
}
```

`damage` stores the source Attack. Hits use `rawHit(damage, target.defense)`.
Collision is a swept relative segment against moving party circles. A
projectile records a target in `hitIds` on overlap, including prevented hits.
Spores continue if the source dies. Terminal outcomes clear remaining shots
and freeze the arena.

## Events

Existing RA-05A events are preserved. Additional events:

- `telegraph-start`: telegraph phase begins. Mimosa still also emits
  `enemy-telegraph`.
- `telegraph-end`: telegraph cancelled or attack resolved. `reason` is
  `activated`, `resolved` or `cancelled`.
- `projectile-spawn`: one event per spore.
- `projectile-hit`: first overlap of that spore with a party member.
- `projectile-expire`: lifetime or bounds. `reason` is `lifetime` or `bounds`.
- `heal`: Pitcher Drain after a damaging hit. `source` is `drain`.

Presentation can be rebuilt from `state.enemies[].telegraph` and
`state.projectiles` without historical events.

## Provisional tuning

All values are PROVISIONAL.

| Key | Value |
| --- | --- |
| attack stagger | 14 ticks |
| Pandan speed / detect / prefer / range | 64 / 280 / 34 / 54 |
| Pandan telegraph / active / recover | 42 / 8 / 50 |
| Pandan sweep / arc | 52 / 1.22 rad |
| Pitcher speed / detect / prefer / range | 58 / 280 / 72 / 88 |
| Pitcher telegraph / active / recover | 44 / 6 / 52 |
| Pitcher strike range / width | 92 / 20 |
| Fern speed / detect / prefer / min fire / range | 68 / 280 / 118 / 72 / 156 |
| Fern telegraph / active / recover | 46 / 4 / 56 |
| Fern spore speed / spread / life / radius / count | 102 / 1.12 rad / 72 / 5 / 3 |

Mimosa continues to use RA-05A Thorn tuning.

## Save and restore

Variety snapshots use version 2 and store projectiles, attack ids, hit
histories, RNG and both tuning objects. `restoreArena` accepts valid RA-05A
version 1 Mimosa snapshots and upgrades them. Production saves are untouched.

## Tick order

1. Advance tick.
2. Party timers, movement, Guard and attacks.
3. Independent enemy machines, including Mimosa.
4. Projectile motion, swept hits, expiry.
5. Body separation and arena clamps.
6. Outcome. Terminal arenas discard leftover projectiles.

## Codex review

RA-05A remains the v1 Mimosa entry point. RA-05C provides v2 and its adapter.
Import geometry, projectile and compatibility helpers from their individual
modules. Attached warnings follow the body after separation while aim stays
locked. The finite blade edges count only actual circle intersections.
Defeated ferns stop firing. Released spores survive until expiry or terminal
settlement. Their own hit and expiry events replace a generic attack miss.
A capped Drain may report zero healing, which the practice UI suppresses.
Tuning remains experimental.
