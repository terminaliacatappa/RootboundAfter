# RA-04I expedition UI runtime integration

Authority: approved RA-04F runtime, RA-04D route rules, RA-04H injected camp UI.
Default play remains on legacy `camp.js`. Runtime-backed expedition UI is opt-in
only through an explicit runtime and a callable `combat.present`.
Starting and retrying a battle additionally require explicit Focus. The policy
receives a cloned save and the displayed step and branch. Resume reads the checkpoint.
No production writable flag was added. RA-04G diagnostic stays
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

## Reviewed integration boundaries

A runtime alone leaves expedition writes guarded. Stale Resume controls must
be rendered again after restoration. A read-only report may be closed locally
without removing it from storage. Writable report exits require a committed
dismissal. Starting Focus and retention remain owner decisions. RA-04J may
use the handoff in isolation. Production injection requires separate review.
