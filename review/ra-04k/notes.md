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

## Independent review

Injected camp actions notify the coordinator on completion. Rendering recovery
status no longer navigates away from an open camp section. Recovery controls
capture their rendered tokens. Reload after an uncertain battle start waits for
Resume, and restored results can be acknowledged on the first tap.

Camp recovery copy omits internal identifiers. The harness scopes larger camp
controls and opaque blocking messages to its own layout. Writer reacquisition
uses runtime reload/load. Production integration remains deferred.

Starting Focus and between-battle retention remain owner decisions. The harness
uses an explicit starting Focus fixture of 1.

Seven additional regression cases bring the suite to 551 passing. Reduced-motion
Chromium checks covered five-stop clears and recovery scenarios at 375×667,
390×844 and 430×932. Safari and Home Screen testing remain outstanding.

## Isolation

Writable demonstration uses disposable memory storage. The harness does not
read `rootboundAfter.camp.v1` and does not patch `localStorage`.
