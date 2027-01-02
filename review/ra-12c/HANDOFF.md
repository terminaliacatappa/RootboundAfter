# RA-12C handoff for Codex

Branch `grok/ra-12c`. Base `386496b979f8f260ffcc8de1a1615354e88d29b0`. Head is the latest `grok/ra-12c` commit.
Play `/review/ra-12b/?seed=ra-08&slot=qa`. Drag to walk, pull farther to run. Attack, Dodge, Skill, Leave, map, party cards.

## Try

1. Stand idle, then pull into a run and watch the launch hop.
2. Take Van trail, return, then Canopy walk. Compare the two dirt trails and the fork stones.
3. Walk Canopy walk to the Spillway cache, claim it, backtrack to Trailhead, return, then reload. Cache, crate and cleared fights stay once-only.

## Status

- Baseline repairs: companion catch-up after return; trails no longer share one dirt look.
- Forks: one sign plus a stone landmark. Repeated hall-end signs reduced.
- Canopy: crowns and shrubs pulled off hall and road mouths so connecting trails stay readable. Foreground layering remains.
- Streaming: pool + deterministic redraw. Cold ready ~0.9 s. Unthrottled CPU avg ~6–8 ms. 4× throttle avg ~60 ms.
- Attack, dodge, progression unchanged.
- Spillway cache: Chromium walk with visible controls, claim, backtrack, crate/fight revisit, reload. No duplicate rewards.

## Tests

Node 761 → 770. `node review/ra-12b/verify.mjs` passed the named paths at 375×667, 390×844 and 430×932. `node review/ra-12b/cache-walk.mjs` walked the Spillway cache in Chromium. Spawn baselines updated for the clearer trail canopy. Real Safari not run.

## Provisional

RA-08 Instincts, gear, carrier, cache rewards, starting Focus 2, hall names and trail fleck rates stay provisional.

## Risks

Physical phones and Safari unverified. 4× throttle still above 16 ms. Some canopy still frames trail edges without covering the dirt.
