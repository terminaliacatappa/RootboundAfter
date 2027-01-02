# RA-12C handoff for Codex

Branch `grok/ra-12c`. Base `386496b979f8f260ffcc8de1a1615354e88d29b0`. Head `dd6ec53e684a4246ebf7ef713742ffb337afc181`.
Play `/review/ra-12b/?seed=ra-08&slot=qa`. Drag to walk, pull farther to run. Attack, Dodge, Skill, Leave, map, party cards.

## Try

1. Stand idle, then pull into a run and watch the launch hop.
2. Take Van trail, return, then Canopy walk. Compare the two dirt trails and the fork stones.
3. Break the yard crate from the south, fight, reload, then Leave from the trailhead ring.

## Status

- Baseline repairs: companion catch-up after return; trails no longer share one dirt look.
- Forks: one sign plus a stone landmark. Repeated hall-end signs reduced.
- Streaming: pool + deterministic redraw. Cold ready ~0.9 s. Unthrottled CPU avg ~6–8 ms. 4× throttle avg ~60 ms.
- Attack, dodge, progression unchanged.

## Tests

Node 761 → 769. `node review/ra-12b/verify.mjs` passed the named paths. Real Safari not run.

## Provisional

RA-08 Instincts, gear, carrier, cache rewards, starting Focus 2, hall names and trail fleck rates stay provisional.

## Risks

Physical phones and Safari unverified. 4× throttle still above 16 ms. Some canopy still frames the trails. Cache browser walk was covered in Node, not a full Spillway clear in Chromium.
