# RootboundAfter

A prototype cat character creator for the sequel to Rootbound. Design a cat, rotate the preview, and try seven animations. Save designs in the current browser or export transparent PNGs.

## Run locally

From the repository root, run `python -m http.server 8000` and open [localhost:8000](http://localhost:8000). The model loads over HTTP. No build step or package installation is needed.

## Files

- `index.html` contains the layout and styles.
- `app.js` handles the editor, camera, animation controls, and local saves.
- `model.js` renders the animated mesh and applies face, body, and coat changes.
- `freddie.glb` is Freddie's rigged model from Catappa.
- `grove.png` is the forest clearing background.
