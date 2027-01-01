# RA-04I expedition UI runtime integration

Authority: approved RA-04F runtime, RA-04D route rules, RA-04H injected camp UI.
Default play remains on legacy `camp.js`. Runtime-backed expedition UI is opt-in
only through explicit `createCamp({ runtime, startingFocus })` or
`createCamp({ runtime, combat })`. A RA-04H injected camp that passes only
`runtime` keeps the previous expedition guard, so the existing 444 tests stay
valid. No production writable flag was added. RA-04G diagnostic stays
read-only and still skips `createCamp`. Starting Focus is never defaulted.

## Expedition action mapping

| UI action | Injected path | Legacy default |
| --- | --- | --- |
| Set out | `runtime.depart({ generation, rev })` | unchanged `itinerary()` + `save()` |
| Visit non-combat stop | `runtime.visitRouteStop({ generation, rev, step, branch })` | unchanged `advance()` |
| Battle | `runtime.startBattle({ generation, rev, step, branch, focus })` then combat handoff | unchanged `fight()` / `battle()` |
| Retry interrupted encounter | `runtime.retryBattle(...)` with explicit branch for a legacy run | unchanged interrupted copy |
| Resume saved encounter | combat handoff only; no `startBattle` | n/a |
| Retreat / End run | `runtime.retreat({ generation, rev })` after the existing confirmation | unchanged `finish('Retreat')` |
| Acknowledge result | `runtime.acknowledgeResult` with rendered result identity, generation and revision | n/a |
| Report Close, Back, Park ledger, Prepare another run | `runtime.dismissReport` then navigate | unchanged local `s.report=null` |

The UI never rolls an itinerary, snapshots a party, applies loot, healing,
boosts, retreat shares or settlement. Those values are read from the committed
snapshot after `status: 'ok'`.

A failed departure stays on the trailhead. The controller caches the first
proposal, so a deliberate retry cannot reroll.

## Combat presentation handoff contract

`createCamp({ combat, startingFocus })` accepts:

- `startingFocus`: a Focus value or policy function. Missing Focus disables
  Battle and Retry. Resume uses Focus already stored on the checkpoint.
- `combat.present(payload)`: RA-04J adapter. See `review/ra-04i/adapter.mjs`.

Payload fields: `kind`, `generation`, `rev`, `mode`, `snapshot`, `checkpoint`,
`result`, `identity`, `focus`, `branch`, `step`.

Kinds: `start`, `retry`, `resume`, `settle`.

Injected mode never calls `window.startBattle` and never clears `run.pending`.
This assignment does not adapt the combat renderer.

## Recovery behaviour

| Mode | Presentation | Writes on open |
| --- | --- | --- |
| Idle | Park ledger / trailhead | none |
| Route | Saved fork, party HP, pack, bonuses | none |
| Retry encounter | Interrupted encounter; deliberate Retry | none |
| Resume encounter | Battle saved; deliberate Resume | none |
| Pending settlement | Saved result; deliberate Acknowledge | none |
| Read-only | Visible committed save; expedition controls disabled | none |
| Confirmed failure | Save unavailable + Retry save | none |
| Uncertain outcome | Reload required | none |
| Malformed / inaccessible | Opaque blocked ledger | none |
| Future save | Opaque blocked ledger | none |
| Suspended | Writes rejected; stale controls keep rendered tokens | none |

Opening a screen never retries an encounter, resumes combat, or settles a
result.

## Isolation

Writable injected expedition UI is demonstrated only with disposable storage in
`review/ra-04i/` tests and `review/ra-04i/harness.html`. Default `play/` still
creates the legacy camp.

## Decisions requiring approval

1. Whether injected `{ runtime }` alone should connect expedition writes.
   This patch keeps the RA-04H guard unless `startingFocus` or `combat` is
   also supplied, because existing RA-04H tests lock that guard and cannot
   be edited here.
2. Starting Focus and between-battle Focus retention remain owner decisions.
3. RA-04J still needs to adapt the combat renderer to the handoff contract.
4. Whether `play/game.js` may later inject the runtime. This patch does not
   change that file.
