# RA-08 notes

The authorized GDD and `START-HERE.md` were not in the repository, its branches, or the available private stores. This build follows `review/ra-08/BRIEF.md` and the owner constraints.

Play `/review/ra-08/?seed=ra-08`. The RA-07J route remains at `/review/ra-07j/`.

## Provisional Instinct proposals

- Long Reach: swipe reach +4 px, then +3 px per extra rank
- Quick Dodge: dodge wait -15%, then -10% per extra rank
- Wide Skill: skill reach +8 px, then +4 px per extra rank
- Long Reach and Quick Dodge: swipe reach +6 px and dodge wait -22%
- Burrow fern warning distance is tuned so the plant can telegraph after combat starts

Ids in `provisional.mjs` stay provisional. The names above are functional proposals, not lore.

## Controls

Drag to walk, pull farther to run. Attack stays available. Dodge is directional. Skill, Carry, Leave, and character cards stay separate.

## Save

New runs use `rootboundAfter.playtest.ra08.v1.<runId>`. No campaign read, write or migration.
