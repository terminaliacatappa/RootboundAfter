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
`attack-start`, `attack-hit` and `attack-miss`. Guard, hurt and skill stay
distinct. Reduced motion drops flashes, shake-like lift and pollen.

## RA-07D rendering notes

- Sight, vibration and contact alerts are shown as plant sway and a small
  alert bar. No new lore text.
- Running noise uses the simulation’s displacement test. The renderer does
  not invent extra detection.
- Cover still does not block pursuit or projectiles. That remains a Codex
  limitation.
- After victory or retreat, RA-07C resets the follow trail to the leader.
  Companions can walk onto the same point. The renderer offsets a stacked
  companion silhouette so both cats stay visible. Simulation positions are
  unchanged.

## Debug

`/review/ra-07b/?debug=1` exposes `window.__ra07b` for review tests only.
