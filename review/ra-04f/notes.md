# RA-04F runtime adapter notes

Authority: approved RA-03F store and controller, RA-04D route methods, RA-04E
camp builders and commands. This folder is inactive. Playable source is unchanged.

## Composition

`createCampRuntime()` owns:

- one `createSaveStore`
- one `createRecoveryController`
- RA-04E `createCampBuilders` bound to the injected hero, clock and randomness
- RA-04E `createCampCommands` bound to the same clock
- one authoritative committed snapshot mirrored from `controller.getState()`

Storage is reached only through the RA-03F store. Importing this module does not
load, attach listeners, acquire the writer, or write a save.

## Adapter tightening

The approved controller treats combat `generation` as optional and combat `rev`
as optional. This adapter requires rendered `generation` and `rev` on every
mutation, including battle start, retry, confirm, enemy preparation and
acknowledgement. Missing tokens are rejected. Stale caller tokens are never
replaced with current tokens.

Combat confirmation still requires checkpoint id and sequence.

## Bird choice

`camp.js` `meetBird()` awaits `BirdChoice.choose()`. `commitCampChange` rejects
async mutations. The adapter captures generation and revision, awaits the
injected chooser, then commits the already chosen plumage through RA-04E
`meetBird`. A stale choice is rejected without writing.

## Open approved-interface items

1. Starting Focus is still required from the caller. No default is invented.
2. Between-battle Focus retention remains an owner decision.
3. RA-04B `play/boot-modules.mjs` does not export this runtime. Activation waits
   for a later approved patch.
4. Controller `prepareEnemyIntent()` has no token argument. The adapter checks
   rendered generation and revision before calling it.
5. Web Locks remain required for writes. Missing locks stay read-only.

## Reviewed runtime contract

1. `load()` is also the authoritative reload path after an uncertain write.
2. `detach()` removes listeners, suspends, and releases the writer.
3. Missing-save presentation may describe a first camp without writing.
4. Hero binding accepts RA-04E `{ name, design }` and playable profile `{ name, d }`.
5. Visible `pageshow` resumes and reloads. Hidden documents wait for visibility. After suspension use `resume()` before writing.
6. Presentation screen ids in `presentation.mjs` are integration labels only.
