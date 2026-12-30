# RootboundAfter

A prototype cat character creator for the sequel to Rootbound. Design a cat, rotate the preview, and try seven animations. Save designs in the current browser or export transparent PNGs.

## Movement test

Open [Free walk](walk/) directly to play as Freddie, or choose Walk in the creator to try your current cat. Drag the left stick to walk and release to stop. The paw button shows a meow and a ripple. On desktop use WASD or the arrow keys and E. The field has no obstacles or interactable objects yet.

## Run locally

From the repository root, run `python -m http.server 8000` and open [localhost:8000](http://localhost:8000). The model loads over HTTP. No build step or package installation is needed.

## Files

- `index.html` contains the layout and styles.
- `app.js` handles the editor, camera, animation controls, and local saves.
- `model.js` renders the animated mesh and applies face, body, and coat changes.
- `freddie.glb` is Freddie's rigged model from Catappa.
- `grove.png` is the forest clearing background.
