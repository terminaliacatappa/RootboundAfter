# RA-04H camp UI persistence separation

Authority: approved RA-04F runtime, RA-04E commands, RA-04G ownership notes.
Default play remains on legacy `camp.js`. Runtime-backed camp UI is opt-in only
through explicit `createCamp({ runtime })` or `createCamp({ adapter })` injection.
No production writable flag was added. RA-04G diagnostic stays read-only and
still skips `createCamp`.

## Runtime injection interface

`createCamp()` accepts the existing `{ root, hero, battle, refresh }` arguments
and two optional extras:

- `runtime`: an already constructed approved camp runtime
- `adapter`: a narrow wrapper exposing the same methods

Required methods:

- `getCommittedSnapshot()`
- `buildHousing`, `inviteResident`, `togglePartyMember`, `trainResident`
- `assignJob`, `collectJob`, `collectAllJobs`, `craftItem`
- `meetBird`, `recruitBird`
- `retrySave`

Optional methods used when present:

- `getPresentation()`
- `chooseBirdAppearance()`
- `reload()` / `load()`
- `createInitialCamp()`
- `tokens()` is not used to refresh a stale control

Without injection, `createCamp()` still calls legacy `load()` / `save()` and
writes `rootboundAfter.camp.v1`.

With injection:

- legacy `load()` and `save()` are not used
- `localStorage` is not written
- no second runtime or store is constructed
- the caller must load the runtime first
- rendering clones the committed snapshot
- actionable controls stamp the generation and revision captured at render
- a later click sends those stamped tokens and never substitutes fresh ones

## Economy action migration

| UI action | Injected path | Legacy default |
| --- | --- | --- |
| Housing build / expand | `runtime.buildHousing` | unchanged `pay` + `save` |
| Invite resident | `runtime.inviteResident` | unchanged |
| Party add / remove | `runtime.togglePartyMember` | unchanged |
| Training | `runtime.trainResident` | unchanged |
| Job assignment | `runtime.assignJob` | unchanged |
| Collect one job | `runtime.collectJob` | unchanged |
| Collect all | `runtime.collectAllJobs` | unchanged |
| Craft / equip / remove | `runtime.craftItem` | unchanged |
| Bird meeting | `runtime.chooseBirdAppearance` | `BirdChoice.choose` + `save` |
| Bird recruitment | `runtime.recruitBird` | unchanged |

Approved economy calculations stay in RA-04E / RA-04F. The UI waits for
`status: 'ok'` before showing success text.

## Mutation presentation

- Duplicate taps are ignored while a commit is in flight.
- Rejection, pause, halt, stale tokens and read-only sessions restore the
  authoritative snapshot and do not show uncommitted rewards.
- Confirmed save failure keeps the existing “Save unavailable” pause and adds a
  deliberate Retry save control.
- Uncertain outcomes require Reload. `retrySave` is not used to clear halt.
- Read-only writer sessions disable economy buttons.

## Expedition boundaries for RA-04I

Injected mode never lets legacy handlers depart, visit, launch combat, retreat,
settle or dismiss a report. Those controls are disabled and their click paths
return without writing. Opening camp does not clear `run.pending`.

RA-04I still needs to connect:

1. Departure through `runtime.depart` with rendered tokens
2. Non-combat route visits through `runtime.visitRouteStop`
3. Combat launch through `runtime.startBattle` with explicit Focus
4. Interrupted encounter retry / resume presentation
5. Retreat through `runtime.retreat`
6. Settlement acknowledgement through `runtime.acknowledgeResult`
7. Report dismissal through `runtime.dismissReport`
8. Pending-settlement and retry screens from RA-04F presentation

Starting Focus and between-battle Focus retention remain undecided. This patch
does not invent either value.

## Isolation

Writable injected UI is demonstrated only with disposable storage in
`review/ra-04h/` tests and `review/ra-04h/harness.html`. Default `play/` still
creates the legacy camp. `play/?ra04g=1` remains the read-only diagnostic.

## Decisions requiring approval

1. Whether RA-04I should keep the current expedition visuals while swapping in
   runtime commands, including the legacy interrupted-battle copy.
2. Whether report Close / leave-report should call `dismissReport` or remain a
   separate explicit dismiss control.
3. Starting Focus and Focus retention, unchanged from earlier patches.
4. Whether `play/boot-modules.mjs` may later export the runtime. This patch does
   not change that file.

## Independent review

Injected bird selection uses the runtime's configured chooser. Concurrent calls
share one dialog. The optional RA-04F AbortSignal prevents late persistence
after camp destruction without releasing the application-owned writer.
Blocked and future saves stay opaque. Pending battle snapshots disable camp
edits. The isolated harness passed Chromium quota retry and uncertain reload.
