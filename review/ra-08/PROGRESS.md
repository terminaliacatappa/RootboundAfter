# RA-08 progress

Branch: `grok/ra-08`
Playable page: `/review/ra-08/?seed=ra-08`

## Done

- Rooms use irregular clearings, a curved road and bent trails, with Old Footpath foliage, ruins, landmarks and trail signs.
- Courts and halls carry worn cracks, leaf litter and packed-earth wear in the Old Footpath palette.
- Encounter plants stand clear of breakables and warn through body pose.
- Instinct choices use functional names, ranks and numerical effects.
- Rescue shows a lying injured cat, then a carried cat on the carrier, with reduced carrier effectiveness.
- Directional dodge keeps i-frames, cooldown and no stamina. Dodge and Flurry use distinct body poses.
- Browser paths cover every room, reload, defeat, rescue extraction, Instinct upgrade and evolution.
- Player-facing combat warnings use plant body poses. Detached attack lines are gone.
- Player view hides the debug stat line. Instinct ids stay in provisional config only.
- Frozen camera snapping keeps combat, Instinct and carrier baselines stable.

## In progress

- Rechecking player-tester paths: injured cat always visible, carrying readable, no debug text, every exit/defeat/extraction/rescue/upgrade/evolution/reload path.
- Refreshing movement, combat, dodge, skill, warning, Instinct, rescue, extract and defeat clips.

## Next

- Keep the injured cat readable on the ground and while carried.
- Confirm player UI has no debug text, NaN values or placeholder ids.
- Re-run unit tests, browser playtest, visual regression and 4x frame cost.
- Push the playable checkpoint and finish the handoff.
