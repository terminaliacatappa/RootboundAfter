# Rootbound After · Serapong · start here

You own implementation, visuals, animation, focused regression tests and the playable review build. The owner playtests and chooses direction. Codex reviews milestones, save safety and GDD conflicts. Keep going through the batch without waiting after each change. Pause for genuine design conflicts or access blockers.

## Baseline and workflow

- Repository `terminaliacatappa/RootboundAfter`. Start from `codex/ra-12b-handoff` and push only to a fresh `grok/ra-12c`. Verify your base contains Grok's RA-08 at `d61a155b85379304f1fc242a90aa50d79d57d0f8` and this file. Do not start from main, RA-08 alone or codex/serapong-checkpoints.
- Work in `review/ra-12b/` on the new branch. Keep one living implementation. Git commits preserve earlier versions. No whole folder forks. Keep existing suites intact. No force push, merge, production activation or deploy. Never touch campaign saves or private documents.
- Run from repo root with `python3 -m http.server 8000`. Open `http://localhost:8000/review/ra-12b/?seed=ra-08&slot=qa` in a fresh browser context. Use localhost or HTTPS for Web Locks. No npm install required. Set `&debug=1` only for diagnostics. Inspect window.__ra08.scenery() and window.__ra08.frame. Do not enable debug in the player build.
- Run `node review/ra-12b/smoke.mjs` for a targeted check. It uses simulated fixtures, including direct placement, not an end-to-end playthrough. The earlier RA-08 suite is valuable but does not cover the newer changes. Run relevant Node suites and phone-size browser checks yourself.
- The cloud preview was bundled with esbuild 0.25.12. To reproduce, bundle trail.mjs with --bundle --minify --format=esm --target=safari15 into a staging copy of the same directory. Include index.html and trail.css. Keep the repository root assets in their original relative locations. Never overwrite the source entry with the bundle.

## What survived

RA-08 is the parent, including its tests, art, rooms, breakables, carry, variants, equipment and Instincts. RA-12B directly imports RA-08 modules. Later changes are consolidated here. Earlier preview directories are unnecessary. Keep shared dependencies intact.

- run.mjs, skills.mjs and terrain.mjs own real-time combat and field actions. session.mjs owns the isolated writer. route.mjs, bounds.mjs, basin.mjs and world.mjs place rooms, connectors and collision. landscape.mjs and scenery.mjs handle procedural art and terrain tile streaming. field.mjs draws danger zones and the map. trail.mjs connects UI and input. anim.mjs, reactions.mjs and slash.mjs drive attack presentation.
- Preserve the original idle-to-run launch hop, responsive movement, independent directional controls, distinct companion motion, manual character switch and companion tactics. Dodge has directional invulnerability, cooldown and no stamina. Use Attack whenever movement is available. Interact appears separately above the right-hand controls only when valid. Preserve anti-zoom, simultaneous movement and button input.
- A cat's basic swipe uses a 110-degree forward cone, no nearest-enemy snapping. Wind-up precedes contact. Keep the white pixelated claw swipe ahead of the body, recoil and hit pause only on real contact. Preserve breakable edge hits and one damage application per swing. Flurry works in empty space. Basic attacks build personal Focus, two Focus per cast. Starting Focus of two is a playtest setting.
- Match the Old Footpath pixel art, existing cat models, plant poses, warm colours and foreground layering. No detached lines or teleporting attacks. Use small floating left-hand notifications. Keep the map out of active play until opened.
- Preserve the eight rooms, optional Spillway, two exits, side court, rescue, individual pack limits, once-only cache, upgrades and checkpoint continuity. The world is still simulated as one expedition. Only ground tiles stream. Keep mutable state separate from deterministic geography. Use the isolated ra12b save namespace. If geometry or serialization changes, use a fresh playtest namespace and route version. Do not migrate or erase earlier runs.
- Exact balance, cache contents, rescue identity and gear values are provisional. No permanent progression, story, bird powers, hub changes or lore. The private GDD is not in this repo. Do not request publication. Flag conflicts for Codex and keep working on other items.

## Next proposed batch · RA-12C

1. Play the baseline first. RA-12B still needs owner feedback. Preserve current travel distances as a comparison. Check both branches, turns, scenery seams, obstacle visibility and companion catch-up. Repair reproducible problems.
2. Make the connecting trails visually distinct with existing pixel-art motifs and clear fork landmarks. Reduce repeated signs. Keep walkable edges and obstacles aligned. Keep quiet stretches. Do not change the approved attack, dodge or progression rules.
3. Improve streaming smoothness on phones. Measure cold startup and frame times when crossing and revisiting tiles. Check canvas eviction, memory and deterministic redraw. Pay attention to canopy overlap and the launch hop at reduced frame rates.
4. Verify the first fork and return, one full extraction, switching, skill use away from enemies, simultaneous movement and rapid attack taps, a breakable, a cache, reload mid-combat and backtracking without duplicate rewards. Check 375×667 and 390×844, reduced motion and throttled Chromium. State what was actually run. Real Safari remains unverified unless tested on hardware.
5. Commit working increments on your branch. Return one short report with base and final SHA, playable route, three things to try, screenshots, tests and unresolved risks. Give a link only if you actually have an authorized accessible preview. Otherwise give the branch and route for Codex to preview. No source dumps.
