# RootboundAfter

A mobile-first, single-player prototype of the Rootbound sequel. Design a cat, rotate the preview, and try seven animations. Save designs in the current browser or export transparent PNGs.

## Play

Choose Play in the creator, or [begin with Freddie](play/). Tap the story panel to advance. The opening battle teaches targeting, focus and guarding. Speed determines how often each actor takes a turn.

Explore the park with the stick and paw button. Tap Flora at the Ketapang to inspect the rotating model and nearby species. Use Camp to invite companions, build shelters, train, gather resources or craft equipment and accessories. Select a party of up to four and visit the Trailhead to start a five-stop expedition. Progress is stored in this browser. Replay opening preserves the camp.

## Art direction

Use identifiable Singapore plants suited to each habitat. Check branching, foliage, roots, fruit and growth habit against local botanical references before adding a species. Keep the established Rootbound and Catappa silhouette for The Ketapang. The game renders the tree from geometry in `ketapang.js`. The park, shore and estate use code-drawn pixel scenery.

Local references from NParks include [Ketapang](https://biodiversitysg.nparks.gov.sg/our-biodiversity/flowering-plants/trees/ketapang-/), [Mengkuang laut](https://www.nparks.gov.sg/florafaunaweb/flora/5/2/5242), [sea lettuce](https://www.nparks.gov.sg/florafaunaweb/flora/2/4/2431) and [tapak kuda](https://www.nparks.gov.sg/florafaunaweb/flora/1/4/1431).

## Movement and dialogue test

Open [Free walk](walk/) directly to play as Freddie, or choose Walk in the creator to try your current cat. Drag the left stick to walk, push toward the rim to run and release to stop. After eight seconds idle the cat lies down. Freddie steps straight into a walk and only hops when starting directly into a run. On desktop use WASD or the arrow keys, hold Shift to run and press E to interact.

Two random cats appear in the clearing. Approach the cat with the speech marker and press Talk to open its dialogue. Tap to close, or use Enter, E, Space or Escape. Away from the speaker, Interact makes the player meow and the second cat answers with a speech bubble.

## Run locally

From the repository root, run `python -m http.server 8000` and open [localhost:8000](http://localhost:8000). The model loads over HTTP. No build step or package installation is needed.

## Files

- `index.html` contains the layout and styles.
- `type.css` and `grove-pixel.ttf` provide the shared pixel typeface for the creator, field and dialogue.
- `app.js` handles the editor, camera, animation controls, and local saves.
- `model.js` renders the animated mesh and applies face, body, and coat changes.
- `freddie.glb` is Freddie's rigged model from Catappa.
- `grove.png` is the forest clearing background.
