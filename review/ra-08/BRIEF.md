# RA-08 · Serapong expedition playtest

Grok owns implementation, art, animation and testing for this assignment. Work autonomously through the seven increments on grok/ra-08 from the Codex development branch containing this brief. Push a checkpoint after each increment. Continue through the list without waiting on routine design choices. Do not deploy, open a PR, merge, rewrite history or push to main or Codex branches.

## Start here

Read the authorized GDD and project handoff if available privately. Never upload private documents, summaries of unreleased lore or credentials. If unavailable, say so in the handoff and use the owner's accompanying gameplay constraints, existing game and established art as the brief. Keep undecided values configurable and reversible. Do not add story, dialogue, named characters or bird powers.

Start from RA-07J at ce6c6fe or its descendant. Preserve the original playable route as a comparator. Build one connected, playable opt-in page under review/ra-08/ using relative assets. Read review/ra-07i/README.md, ra-07h/notes.md and ra-07j/dodge.md. The current J renderer has newer controls and different coordinates from the I fixture. Use J as the visual and control baseline. Integrate the session and checkpoint work with the actual map geometry, exits, spawn points, encounters and collectibles. Do not run two simulation loops. Use a new isolated playtest save key and lock, no campaign access or migration.

## Deliver one playable run

1. Breakables. Place old crates, brittle debris and overgrowth at intentional points. Connect exploration strike-contact and combat contact to a common world-space test using facing, reach, arc and solid cover. One hit per object per swing, including across encounter transitions. Show damage stages and material-specific debris. Remove collision when broken. Persist the rolled drop and collection state. No farming Focus, duplicate drops or hitting residents.
2. Combat impact. Remove the current disconnected attack lines. Use the actual paw position and motion to shape a short tapered swipe if needed. Make contact and misses distinct. Keep seven ticks of preparation before the active window. Match impact to the simulation. Never move the drawing sideways to fake contact. Use weight shift, compression, acceleration, brief impact emphasis, recoil and a smooth return. Keep shadows grounded. Test consecutive attacks while running and turning.
3. Enemy variety. Start with existing plant species and tune encounter variants for charging, burrowing, ranged pressure and area denial. Give each a distinct body warning, target commitment, escape route and recovery. Never spawn damage under a player without warning. Make walls, projectile cover and dodge protection reliable. Avoid increasing HP just to extend fights.
4. Rooms. Generate connected, seeded layouts from authored room templates with distinct landmarks, generous combat floors, multiple exits, optional secrets, hazards and loops. Keep a few longer approaches. Prove routes remain traversable before and after props break. Never require an optional ability or consumable to escape. Keep enemy starts clear of entrances and foliage.
5. Instincts. Implement a small functional selection of temporary upgrades affecting attack, dodge and skills. Provide meaningful choices with visible effects and at least one combination. Keep permanent stats untouched. Follow the owner's progression rules.
6. Rescue. Build an optional encounter with an injured animal, a carrier choice, a visible tradeoff and an extraction outcome. The player can continue exploring. Avoid permanent recruitment, unresolved defeat outcomes or story changes. Make the decision matter to the return journey.
7. Equipment. Implement a small test loadout with working effects on cooldown, attack cadence and reach. Reuse the existing reduction hook. Show resulting values. Define modifier order and safe limits. Keep the economy, actual inventory and permanent progression isolated.

## Visual and interaction requirements

Study review/ra-04l/park.mjs and the current character model before editing. Preserve the difference between easing into a walk and launching into a run, including the little hop. Input must feel immediate. No repeated hop on joystick adjustments, teleport offsets, sliding feet or abrupt facing flips. Use the existing pixel palette, sprite proportions, typography, tropical planting, aged concrete, canopy and harbour details. Preserve clear silhouettes, grounded shadows, crisp foreground and atmospheric distance. Sort individual sprites by their feet and trees by their roots. Never bake tall trees into walkable ground or redraw characters above the canopy.

Attack stays enabled under the right thumb whenever movement is available. Interact is a separate contextual button. Keep Dodge and Skill separate, unavailable buttons dimmed, personal Focus, character switching, held attacks, simultaneous movement and no tap zoom. Default Dodge uses 60 ticks of cooldown, 10 protected ticks and 60 pixels of travel at 60 Hz. No stamina. Preserve reduced motion, touch targets and safe areas. Do not replace the player's Dodge with Guard.

## Verification and handoff

Run focused simulation checks at each checkpoint and regression checks before handoff. Exercise the actual integrated page at 375×667, 390×844 and 430×932. Verify rapid taps, movement plus attacks, dodge timing, reduced motion, blocked hits, all room exits, mid-run reload, no rerolls, single writer, defeat and successful extraction. Measure heavy combat on throttled hardware. Keep expected screenshots independent of new captures. Record short clips of movement, a hit and miss, a dodge through danger, breakables and a rescue return.

Return branch, exact SHA, launch route, seed and short playtest instructions, clips or screenshots, concise test totals, performance, missing device checks, remaining issues and provisional assumptions. Distinguish implemented, tested and deferred work. If execution is limited, push a working checkpoint with a continuation note. Prioritize a playable integrated run over disconnected demonstrations.
