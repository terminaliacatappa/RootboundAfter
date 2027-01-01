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
`attack-start`, `attack-hit` and `attack-miss`. Anticipation pulls the
silhouette back, smear frames trail the swing, the strongest pose lands on
the engine hit tick, and a two-paint visual hold never delays input.
Freddie’s strike is heavier and slower to turn; Kaya’s is quicker. Guard,
hurt and skill stay distinct. Reduced motion drops flashes, smear, shake-like
lift, drifting leaves and pollen.

A connecting swing resolves `attack-hit` on the same tick as `attack-start`,
so the first painted pose is the hit. Anticipation and smear play on misses
and on swings that have not yet connected. Catch-up frames can skip the two
hit-stop ticks; the renderer holds the hit and hit-stop drawings for two
paints without pausing ticks or input.

## RA-07D rendering notes

- Sight, vibration and contact alerts are shown as plant sway and a small
  alert bar. No new lore text.
- Running noise uses the simulation’s displacement test. The renderer does
  not invent extra detection.
- Cover still does not block pursuit or projectiles. That remains a Codex
  limitation.
- After victory or retreat, RA-07C resets the follow trail to the leader.
  Companions then walk onto the same point. The renderer fans stacked
  silhouettes by 32 px so each cat stays visible. Simulation positions are
  unchanged.
- Plant warnings now change the plant body: Mimosa leaves fold and bristle,
  Pandan blades draw back, Pitcher pods swell and tilt, Nest fern fronds curl.
  The telegraph shapes from the arena remain.

## Codex note · companion stacking

Repro: clear or retreat from the bend group and stand still. Freddie and
Kaya end on the same coordinates, about `(650, 1406)` after the bend fight.
`stepTrail` sets `trail:[point(leader)]` when combat ends, and followers
steer to that single point. A fix belongs in the simulation: keep a short
follow trail, or place followers on nearby free offsets after the fight.
The renderer only fans the drawings.

## Codex note · retreat HP sample

Repro: engage the bunker Pandan, deal damage, then run south-east until
combat ends. A mid-fight sample can read 20 HP while the saved group HP
after escape reads 13 HP, because companions keep striking until the
retreat conditions are met. Re-engaging then shows the saved 13 HP.
Persistence itself holds. The renderer does not change enemy HP.

## Codex note · same-tick hit

Repro: stand in melee range of the bend Mimosa and press Attack. The arena
emits `attack-start` and `attack-hit` on the same tick. There is no
simulation wind-up for the renderer to play before the hit. A later
wind-up would be a mechanics change.

## Visual baselines

Updated all nine frozen scenes after the verge litter, wet-stone and root
pass: `spawn`, `van` and `lookout` at 375×667, 390×844 and 430×932.
Combat poses and plant warnings are not part of those frozen scenes.

## Frame cost

CPU work is measured with `performance.mark` around simulation ticks and
paint, not the rAF interval. At 390×844, unthrottled cost is about 4.5 ms
per frame (sim 4.2 ms, paint 0.23 ms, 1 tick). Chromium 4× throttle raises
that to about 103 ms because the accumulator catches up about 6 simulation
ticks; paint itself stays near 0.9 ms. The expensive part is `stepScout`,
which this branch does not change.

## Debug

`/review/ra-07b/?debug=1` exposes `window.__ra07b` for review tests only.
