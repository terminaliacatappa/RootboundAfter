# RA-04J expedition combat presentation integration

Authority: approved RA-04I handoff, RA-04F runtime, RA-03E combat, RA-02 Focus.
Default play remains on legacy `camp.js` and `battle.js`. The expedition
presenter is opt-in only through `combat.present` in this folder's harness and
tests. No production writable flag was added. Starting Focus is never defaulted.

`battle.js` and `camp.js` were not changed. The presenter reuses battle markup,
`battle.css`, `drawHero` and `drawUnrooted`.

## Presenter interface

`createExpeditionCombatPresenter({ runtime, root, view, onResult, ... })`

`present(payload)` accepts the RA-04I kinds `start`, `retry`, `resume`, `settle`.

Payloads whose generation or revision is no longer current are ignored.

The presenter reads `runtime.getCommittedSnapshot()` and never writes storage.

## Combat action mapping

| Control | Runtime call | Target |
| --- | --- | --- |
| Strike | `confirmPlayerAction` | required living enemy slot |
| Guard | `confirmPlayerAction` | none |
| Flurry / Balm / Surge | `confirmPlayerAction` | Surge requires a living enemy |
| Enemy turn | `prepareEnemyIntent` then `confirmEnemyAction` | engine intent only |

Rendered tokens sent with every confirm: `generation`, `rev`, `checkpointId`,
`seq`, `actorSlot`, `action`, and `targetSlot` when required. Stale controls keep
the tokens stamped at render time.

The approved RA-03E engine has no item action. Healing is Guard and Balm. RA-02
item Focus preservation is unchanged and unused here.

## Animation ownership

Persist first. Animate second.

Only events returned by a newly successful confirm are animated. Resume and
restoration render committed HP and Focus immediately and never replay
`lastAction`. Presentation may interpolate HP bars and sprite flashes. It never
applies gameplay changes.

Reduced motion skips sprite lunges and uses zero animation delay.

## Personal Focus

Each party combatant shows five pips from committed `focus` (0–5). The acting
character's Focus is the HUD value. Skills disable when Focus is below 2.
Enemies have no Focus. Tutorial `battle.js` still uses shared Focus with four
pips.

Harness and tests supply explicit starting Focus fixtures.

## Result handoff

When a confirm produces a result checkpoint, input and enemy scheduling stop.
The committed Victory or Defeat is shown. Continue calls `onResult` once.
Camp owns acknowledgement through `runtime.acknowledgeResult`.

A later `settle` present for the same result id does not notify again.

The presenter never awards loot, changes the wallet, advances the route, clears
pending, applies defeat penalties, recruits, dismisses reports, or calls legacy
battle completion callbacks.

## Isolation

Writable demonstration uses disposable memory storage in `review/ra-04j/`.
The harness refuses to read `rootboundAfter.camp.v1` and never writes
`localStorage`.

## Decisions still requiring approval

1. Starting Focus remains an owner fixture, not a production default.
2. Between-battle Focus retention remains an owner decision.
3. Production injection of this presenter waits for a later approved patch.
4. Expedition item actions are not in the approved combat engine.

## Independent review

The presenter takes HP from the authoritative checkpoint. The injected camp
reads the same HP for resume and pending settlement, leaving entry HP intact.
The harness forwards completion of the runtime's existing lifecycle handlers
to syncLifecycle and uses only memory storage. A failed enemy commit releases
the scheduling ticket so a deliberate retry can continue the turn.

Chromium at 375×667 and 390×844 cleared five stops via the visible controls
with reduced motion and browser storage denied. The smaller run included a
failed enemy save and retry. Both included synthetic pagehide and pageshow.
These checks do not establish Safari or Home Screen lifecycle behaviour.
