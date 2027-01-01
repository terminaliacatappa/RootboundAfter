# RA-04E behaviour parity notes

Authority: repository-root `camp.js` (the brief’s `play/camp.js` path does not exist).
Approved interfaces: `createRecoveryController`, `commitCampChange`, RA-04D route methods.
This folder is inactive. Playable source is unchanged.

## Ported rules

| Rule | camp.js | RA-04E |
| --- | --- | --- |
| Initial camp | `initial()` line 58 | `createInitialCamp()` |
| Blank resident | `blank()` line 57 | `blankUnit()` |
| Guest stats and species | `guests` lines 21–31 | `GUESTS` |
| Housing prices and beds | `homes` lines 6–10, `stepPrice` 140–143 | `HOMES`, `housingPrice` |
| Gear | `gear` lines 12–20 | `GEAR` |
| Cat designs | `craftDesign` lines 32–35 | `craftDesign` |
| Eligibility | `eligible` line 76 | `isEligiblePartyMember` |
| Party snapshot | `unit()` lines 84–93, depart line 368 | `createPartySnapshot` |
| Itinerary | `itinerary` lines 202–223, `pick` line 38 | `createItinerary` |
| Build / expand | click line 334 | `applyBuildHousing` |
| Invite | click lines 335–338 | `applyInviteResident` |
| Party add/remove | click lines 339–341 | `applyTogglePartyMember` |
| Train | click line 342, `trainCost` line 144 | `applyTrainResident` |
| Jobs | click lines 343–345 | `applyAssignJob` |
| Collect one / all | click lines 346–357 | `applyCollectJob`, `applyCollectAllJobs` |
| Craft / equip / remove | click lines 358–365 | `applyCraftItem` |
| Meet bird | `meetBird` lines 431–433 | `applyMeetBird` |
| Recruit bird | `recruitBird` lines 435–442 | `applyRecruitBird` |

Healing, loot, retreat and report dismissal stay on RA-04D. Combat and settlement stay on RA-03C / RA-03E / RA-03F.

## Discrepancies and ambiguous dependencies

1. **Hero name and design are not on the camp save.** `unit()` reads `hero.name` and `hero.design` from `createCamp({hero})` (`camp.js` lines 66, 87). `play/game.js` line 13 supplies Freddie and `cast.js` defaults when no profile exists. `createPartySnapshot(save)` therefore accepts optional `options.hero` and otherwise uses those playable defaults. The controller calls `createPartySnapshot(save)` with the save only, so integration must bind the live hero through `createCampBuilders({hero})`.

2. **`meetBird` is async.** `camp.js` line 432 awaits `BirdChoice.choose()`, a DOM dialog. `commitCampChange` rejects async mutations (`async-mutation-rejected`). RA-04E accepts an already chosen plumage and documents this approved-interface incompatibility. No new recruitment scene is added.

3. **Unknown party ids.** `camp.js` `species()` line 73 throws when `guests[id]` is missing. RA-04D `campPartyEligible` returns false. `isEligiblePartyMember` returns false so controller injection stays compatible.

4. **Silent no-ops in `click()`.** A full-party add, a failed pay, or collect-all with nothing ready can still reach `save()` or return without a distinct error. Commands reject those cases and skip the write so revision does not advance.

5. **`collectall` with nothing ready.** `camp.js` lines 349–357 still save. Commands return `nothing-to-collect`.

6. **Job clock.** `camp.js` uses `Date.now()` (lines 345, 347, 352). Builders accept `now` for tests. Production default remains `Date.now`.

7. **Itinerary randomness.** `pick` uses `Math.random` (line 38). `createItinerary` accepts `options.random` with the same `Math.floor(random()*length)` mapping. The controller calls `createItinerary(partyLength)` only, so tests bind the generator through `createCampBuilders`.

8. **Focus.** `unit()` never writes Focus. Snapshots omit Focus unless `units[id].focus` is already present. Starting Focus and between-battle retention remain owner decisions.

9. **Bird plumage ids.** `camp.js` stores whatever `BirdChoice` returns and does not revalidate against `birds/sprites.js`. Commands accept any non-blank plumage string.

10. **Visitor recruitment ignores housing.** `recruitBird` lines 437–439 do not check beds or invite seed cost. Commands keep that existing behaviour.

11. **First-save factory preview.** Command helpers preview a missing save against `createInitialCamp()`. The controller must be constructed with that same factory.

## Approved-interface constraints kept

- Ordinary commands write only `wallet`, `homes`, `units`, `party` and `birdForm`.
- `run`, `report`, `count`, `wins`, receipts and `rev` stay controller-owned.
- Depart, visit, retreat and report dismissal use RA-04D controller methods.
- No `localStorage`, no second save system, no playable activation.
