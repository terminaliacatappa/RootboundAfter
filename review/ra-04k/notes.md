# RA-04K recovery screens and integrated playable harness

Authority: approved RA-04F presentation and runtime, RA-04H injected camp UI,
RA-04I expedition handoff, RA-04J combat presenter. Default play remains on
legacy `camp.js`. This folder is inactive. No production activation.

## Coordinator

`createRecoveryCoordinator({ runtime, view, camp, presenter })`

Reads `runtime.getPresentation()` / committed snapshot. Maps onto player modes.
Does not write storage, invent Focus, auto-retry, auto-settle, or steal a writer.

`mapRecoveryPresentation(state, extras)` is the pure mapper.

## Lifecycle ownership

The approved runtime `attach()` remains the only lifecycle owner. The session
observes those handlers after they settle, then calls `coordinator.syncLifecycle()`.
No second visibility owner is registered.

## Interface limitations for Codex review

1. `camp.js` resume copy still prints `Checkpoint <id> · turn <seq>`. This patch
   cannot edit `camp.js`. The coordinator banner uses player language only.
2. `camp.js` recovery alerts still say “Save unavailable” / “read-only”. Harness
   CSS hides `.cp-alert` and presenter `.bt-recovery` so the unified overlay is
   the player-facing recovery surface.
3. `camp.css` `.cp-btn` min-height is 42px. Recovery controls in this folder are
   44px. Camp control height needs a later approved CSS patch.
4. Runtime reacquisition is `reload()` / `load()`. There is no separate approved
   `acquireWriter` export on the runtime.
5. RA-04F lumps writer conflict with missing locks, and malformed with
   inaccessible storage. The coordinator splits those using the same snapshot
   fields.
6. Starting Focus and between-battle Focus retention remain owner decisions.
   The harness uses explicit fixture `HARNESS_STARTING_FOCUS = 1`.

## Isolation

Writable demonstration uses disposable memory storage. The harness does not
read `rootboundAfter.camp.v1` and does not patch `localStorage`.
