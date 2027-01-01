# RA-04L player-facing Serapong playtest

Authority: approved RA-04K integrated session, RA-04J combat presenter, RA-04H
injected camp UI, RA-04F runtime. Default play remains on legacy `camp.js`.
This folder is inactive. No production activation.

## Isolation

The approved store still reads `rootboundAfter.camp.v1` and requests
`rootboundAfter.writer`. This build injects wrappers that map those names to
`rootboundAfter.playtest.serapong.v1` and
`rootboundAfter.playtest.serapong.writer`. The wrappers never read, write or
migrate the real player camp save, and they never patch `localStorage`.

## Focus

Starting Focus 1 is an explicit playtest fixture for each new encounter.
Resume restores committed Focus. This is not a production default.

## Fresh camp

A missing playtest save opens the approved first camp. The earlier harness
funded save is not used as the player start.
