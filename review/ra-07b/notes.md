# RA-07B — Serapong environment, encounter rendering and testing

Base: `codex/serapong-checkpoints` at `684202afcf761cae77514e6cec4ef3900f83ed62`
(RA-07D). Playable build: `/review/ra-07b/`.

RA-07A, RA-07C and RA-07D simulation files are unchanged.

## Renderer

The page uses RA-07D `createScout` / `stepScout` at 60 Hz. Awareness cues
drive plant motion. An Attack prompt appears when a cue is `inReach`. Ambush
uses a fresh `attackPressed` edge; the simulation already resolves that
opening swing, and the renderer only plays the returned events.

Freddie’s `createMotion` hop is visual only. Attack poses follow
`attack-start`, `attack-hit` and `attack-miss`. Anticipation crouches and
pulls the silhouette back, smear frames trail the rising swing, the Swat
peak at 0.48 lands on the engine hit tick, and a two-paint visual hold
never delays input. A miss uses the Pounce stretch and ground dust, so the
empty swing does not reuse the reared hit pose. The Swat sprite carries
the paw; a stamped limb on the chest read as a brown panel and is gone.
Freddie’s strike is heavier and slower to turn; Kaya’s is quicker. The
same strike table also covers a pigeon peck and an otter lunge if those
records join the party. Guard, hurt and skill stay distinct. Reduced
motion drops flashes, smear, shake-like lift, drifting leaves and pollen.

Live ticks keep `createMotion` running. Frozen baseline paints pass
`still=true` so the sit pose stays put; gameplay never treats the event
list as that flag.

A connecting swing resolves `attack-hit` on the same tick as `attack-start`,
so the first painted pose is the hit. Anticipation and smear play on misses
and on swings that have not yet connected. The hit pose stays a solid
silhouette; smear trails are limited to the acceleration frames. Catch-up
frames can skip the two hit-stop ticks; the renderer holds the hit and
hit-stop drawings for two paints without pausing ticks or input.

In combat the party paints over the plants so an attack stays readable.
A telegraphing plant is then painted again on top, including while a
companion is mid-swing. A cat that is itself striking is redrawn over that
warning body so the hit or miss silhouette stays visible. Idle drawings
that stand on a telegraphing plant shift aside, far enough that the warning
body stays readable. A striking cat steps farther beside the plant, about
70 px across the approach, so the reared Swat stays out of the Pandan
roots. Hit travel is kept short for the same reason. Simulation
coordinates stay put. Encounter changes clear leftover swings, because
arena ticks restart and a stale swing would otherwise replay.

## RA-07D rendering notes

- Sight, vibration and contact alerts are shown as plant sway and a small
  alert bar. No new lore text.
- Running noise uses the simulation’s displacement test. The renderer does
  not invent extra detection.
- Cover still does not block pursuit or projectiles. That remains a Codex
  limitation.
- After victory or retreat, RA-07C resets the follow trail to the leader.
  Companions then walk onto the same point. The renderer fans drawings that
  collapse within 18 px, 32 px off the shared point, so each cat stays
  visible. Normal follow sits about 30 px apart and is left alone.
  Simulation positions are unchanged.
- Plant warnings change the plant body on the telegraph ticks: Mimosa leaves
  fold and bristle, Pandan blades draw back into an upright crown, Pitcher
  pods swell and tilt, Nest fern fronds curl inward into a nest cup. The
  telegraph shapes from the arena remain. A near-zero Pandan width hid the
  green blades, and a large Pitcher shift smeared the pods, so both poses
  now keep the species silhouette.

## Codex note · companion stacking

Repro: clear or retreat from the bend group and stand still. Freddie and
Kaya end on the same coordinates, about `(650, 1406)` after the bend fight.
`stepTrail` sets `trail:[point(leader)]` when combat ends, and followers
steer to that single point. Measured after the bend fight: 107 px apart at
the return to exploration, 7 px after 400 ms, and 0 px after 1.2 s while
standing still. A fix belongs in the simulation: keep a short follow trail,
or place followers on nearby free offsets after the fight. The renderer
only fans the drawings.

## Codex note · retreat HP sample

Repro: engage the bunker Pandan, deal damage, then run south-east until
combat ends. A mid-fight sample can read 20 HP while the saved group HP
after escape reads 13 HP, because companions keep striking until the
retreat conditions are met. Re-engaging then shows the saved 13 HP.
Persistence itself holds. The renderer does not change enemy HP.

## Codex note · exploration facing

Repro: start at the spawn and walk east, west or south. The party moves,
but `facingX` and `facingY` stay at the spawn values `0, -1`. Combat
movement does update facing. The exploration gap is in `travel()` in
`review/ra-07c/encounters.mjs`, which translates the leader and followers
without writing a facing. The renderer turns the drawings from each step
so walkers face the path. Simulation facing is unchanged.

## Codex note · same-tick hit

Repro: stand in melee range of the bend Mimosa and press Attack. The arena
emits `attack-start` and `attack-hit` on the same tick. There is no
simulation wind-up for the renderer to play before the hit. A later
wind-up would be a mechanics change.

## Visual baselines

Updated all nine frozen scenes after the harbour haze, landmark dressing,
wet-stone rings, companion placement, verge litter, heliconia, drainage
lips and the van visibility fix: `spawn`, `van` and `lookout` at 375×667,
390×844 and 430×932. Combat poses and plant warnings are not part of those
frozen scenes. The van inspect view fades a crown that covers the landmark,
the south ketapang moved west, and the rain tree and canopy lip that sat
on the van moved off the inspect tile so the van stays readable. Frozen
scenes place Kaya just behind the leader so both cats stay in frame.

## Frame cost

CPU work is measured with `performance.mark` around simulation ticks and
paint, not the rAF interval. At 390×844, unthrottled cost is about 4.1 ms
per frame (sim 3.8 ms, paint 0.26 ms, 1 tick, p95 5.6 ms). Chromium 4×
throttle raises that to about 103 ms (p95 109 ms) because the accumulator
catches up about 6 simulation ticks; paint itself stays near 1.3 ms. The
expensive part is `stepScout`, which this branch does not change.

## Debug

`/review/ra-07b/?debug=1` exposes `window.__ra07b` for review tests only.
