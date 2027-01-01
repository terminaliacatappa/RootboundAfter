# Old Footpath · morning handoff

The opt-in entry is footpath.mjs. No new production route or deployment. Grok's renderer at b947a5c was inspected separately. It uses RA-07D, so the later mechanics still need a renderer integration pass.

| Revision | Scope |
|---|---|
| 3fe92ee | Scrolling Old Footpath |
| b14ef50 | Field encounters |
| 684202a | Detection and opening attacks |
| 7ff885c | Companion stances, gathering and individual capacity |
| 3e102e8 | Solid cover and local pursuit |
| 9e80606 | Deliberate exits, emergency item and checkpoint codec |
| 5ea2387 | Isolated autosave, lifecycle and writer lock |
| RA-07I | Stable playtest loadout, controls and durable combat tactics |

## Renderer integration

Stay on an isolated test origin. Keep the existing animation, camera, joystick and 60 Hz accumulator. Use one field session in place of createScout and stepScout. Never run both loops. Supply the renderer's collision list and a stable mapVersion that changes whenever geometry changes. Guard browser storage access.

```js
import {createFootpath,present,controlTick} from '../ra-07i/footpath.mjs';

const session=createFootpath({blocks,mapVersion:'07b-b947a5c',storage,locks,slot:'first'});
let frame;
function accept(view){
  frame=present(view);
  // Render frame.state, frame.actor and any fresh frame.events once.
}
const detach=session.attach(document,window,view=>{
  resetControlsAndAccumulator();
  accept(view);
});
if(!document.hidden)accept(await session.open());
// On explicit Begin when missing: accept(session.begin(frame.token))
// On explicit Resume when paused: accept(session.resume(frame.token))
// Per playing tick: accept(controlTick(session,frame,input))
```

Use a fresh slot for a separate attempt. Retain it on refresh. The fixture uses Freddie and Kaya, 1 initial Focus each, passive exploration, balanced tactics, three spare units each, four pickups and one emergency item. These are tuning fixtures. The fourth pickup exceeds Kaya's capacity if she gathered all three earlier ones.

- Preserve the launch hop and thumb movement. Use the controlled actor's position. Never apply a second movement step. Clear held controls and queued edges on pause, mode changes, actor switches and restoration.
- Use frame.primary for Attack or Inspect. Inspect opens the existing panel after pause. Pass a fresh attackPressed on touch or Space down and attackHeld while down. A carried hold cannot initiate combat. Guard and skill use separate guardPressed and skillPressed edges. Replace the current hardcoded false. Use frame.skill for name, cost and affordability. Switch via switchToId or switchCycle.
- For menus call accept(session.pause()) then session.tactic(frame.token,id,preset) or session.stance(frame.token,id,stance). Accept each returned view. Do not edit frozen state. Use session.options() while paused, then session.leave(renderedChoice). Only frame.report ends the run. Show carried goods without paying them to camp. See RA-07H notes for recovery UI and teardown.
- Verify clearance for both exits and pickup nodes on the actual map. Check 375×667 touch layout, mixed plants, projectile cover, overlapping obstacles, phone performance, Safari writer conflict and Home Screen resume. No device sign-off yet.

## Decisions for playtesting

Should emergency extraction remain available under fire? Does passive exploration give enough control? Are the two exits, stealth window and capacities satisfying? Test before changing balance. The current scope excludes permanent rewards, resident rescue penalties, production save migration and full multi-floor progression.

Headless checks used synthetic storage and locks. The final focused run entered combat, persisted a defensive tactic across reload, guarded, used Flurry, resumed mid-skill without replay and extracted. It used an empty collision list. Separate earlier checks covered one obstacle. Dense geometry can stall pursuit. Abrupt termination can rewind quiet movement by up to half a second.
