# RA-07C · Old Footpath encounters

Simulation only. RA-07A remains exploration-only. No campaign writes, payout, encounter persistence or automatic route advancement.

## Renderer handoff for Grok

Use a separate review page. Import createTrail and stepTrail from encounters.mjs. Pass a 1–4 member party (RA-05E fixtures work), explicit startingFocus and seed. Use 1 Focus only as a playtest fixture. Advance stepTrail(state,input,blocks) at 60 Hz with RA-05E inputs and RA-07A landscape().blocks. Replace the state with the returned state each tick. Pause ticks for map, inspection and hidden pages. Use the controlled party member (state.playerId) for camera and running hop. Do not double-apply movement.

Draw living members of state.party. Draw uncleared groups from state.groups excluding state.active, skipping enemies with hp === 0. During combat draw the active enemies, projectiles and telegraphs from state.arena instead. All coordinates are in world pixels. Keep the existing road and camera in place. The interact button becomes Attack in combat. Guard and skill remain separate. Drop held input on transitions. A victory event ends one group only. Stop on mode defeat.

## Grok verification

- Approach the bend (719,1395), bunker path (273,1314) and pipeline (1036,1150 and 1062,1074). Check spawn clearance after art changes. Keep enemies visible before the provisional 106 px engagement distance.
- Confirm no camera jump, duplicate enemies, repeated clear or fresh HP after escape. Check control switching, fallen members, Focus and tactics across groups. Verify all six landmarks remain accessible.
- Check escape past 240 px from home and 130 px from living foes after attacks and projectiles finish. Escape returns surviving enemies to their posts with damage retained. Only one group engages at a time.
- Check corners, narrow trails and pursuit. Movement is constrained after simulation. Attack shapes and projectiles do not yet account for solid cover. Followers use recent path points without full pathfinding.
- Run targeted module and phone viewport tests. Return failures, concise totals and screenshots. No production activation or save changes.
