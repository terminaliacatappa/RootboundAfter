# RA-04A playable integration plan

This document is the source investigation and patch plan for connecting the
approved expedition combat and persistence modules to the existing playable
browser prototype. It does not change playable source.

- Base branch: `codex/serapong-checkpoints`
- Base commit: `a63bddde367e50ca3f9eff7899bcd015ced1f0cf`
- Module tests on that commit: 227 passing (`node --test review/**/*.test.mjs`)
- Scope: investigation and planning only. Playable integration waits for
  approval.

Approved modules referenced here:

| Assignment | Path | Role |
| --- | --- | --- |
| RA-01 | `review/ra-01/recovery.mjs` | Classify a run as `idle`, `route`, `retry`, `resume`, or `settle` |
| RA-02 | `review/ra-02/focus.mjs` | Personal Focus 0–5 |
| RA-03C | `review/ra-03c/settlement.mjs` | Settle a committed combat result once |
| RA-03D | `review/ra-03d/checkpoint.mjs`, `review/ra-03d/enemies.mjs` | Validate checkpoints; enemy definitions |
| RA-03E | `review/ra-03e/combat.mjs` | Create checkpoints and resolve one action |
| RA-03F | `review/ra-03f/storage.mjs`, `review/ra-03f/recovery-controller.mjs` | Save store, writer lock, recovery controller |

`review/ra-03f/helpers.mjs` is a test double. Playable code must not import it.

---

## Review decisions

These decisions supersede conflicting proposals below. The eight patches are
development checkpoints. Only the bootstrap is cleared for implementation now.

- RA-04B loads the reviewed production exports directly through a single
  dynamic import from classic play/game.js after the preview early return.
  Use a small play/boot-modules.mjs entry. Await the import before normal camp
  creation. Route failures to visible startup error handling. No polling,
  global event race, duplicate runtime copies, writer acquisition or new saves.
  Serve only the explicit runtime dependency graph in a future playtest build.
- Before activating persistence, add one controller-owned path for noncombat
  mutations. UI code must never commit directly. Reuse the controller's writer,
  expected snapshot, revision, generation, busy guard and failure handling.
  Require the rendered revision and generation for delayed inputs. A missing key
  permits an in-memory initial camp and first write on explicit mutation only.
  A storage access exception is not a missing key. No ordinary edits while
  retry, resume, settle, blocked or future is active.
- Build and test the new writer, lifecycle, recovery views and expedition
  adapter together behind an inactive integration path. Activate them as a
  unit. Never mix old and new writers on one save. Test only with disposable
  isolated origins. Never open modern saves with an older writable build on
  rollback. Reacquire on visible restore, invalidate timers on suspension,
  and keep preview free of camp access.
- Keep retreat at half and noncombat clear at full value, rounded down per
  material. Keep original party eligibility filtering on all terminal returns
  in the same durable write. Preserve residents and active party snapshots.
- Assign the run ID in the first successful battle-start write. Legacy retries
  show the saved fork and require an explicit battle choice. Never guess the
  old branch. Modern retries use the verified boundary only.
- Starting Focus and retention await owner choice. Retention requires copying
  personal Focus by resident ID during intermediate settlement in the same
  write, including handling downed and later revived members. A resumed battle
  always uses saved Focus. No tutorial changes.
- Test bootstrap under HTTP, including slow or failed module loading, preview,
  creator handoff, tutorial and existing park saves. Keep all 227 module tests
  passing. Browser and device cases below are acceptance criteria, not results.

## 1. Entry points and module loading

### Playable entry points

The character creator is `index.html`. It loads classic scripts
`model.js` then `app.js` (`index.html` line 72). Creator saves use
`grove-cats` (`app.js` lines 78–80). Opening Play or Walk writes
`sessionStorage.walkCat` (`app.js` lines 102–104). On return, the creator
reads `walkCat` or `rootboundAfter.profile.v1` (`app.js` lines 105–107).
The creator never reads or writes `rootboundAfter.camp.v1`.

The playable game is `play/index.html`. Script order is:

1. `../model.js`
2. `../birds/sprites.js`
3. `../birds/choice.js`
4. `../cast.js`
5. `../ketapang.js`
6. `../shore.js`
7. `../estate.js`
8. `../park.js`
9. `../battle.js`
10. `../camp.js`
11. `story.js`
12. `game.js`

(`play/index.html` lines 42–53.)

Other pages:

- `walk/index.html` is a movement demo. It reads `sessionStorage.walkCat`
  (`walk/walk.js` line 8) and does not load camp or battle scripts.
- `editor/index.html` loads `../play/story.js` and `editor.js`. Preview
  opens `play/?preview` (`play/game.js` lines 70, 487–490). Preview skips
  `createCamp`.
- `birds/index.html` is a companion appearance demo.

`play/game.js` `boot()` (`play/game.js` lines 482–498) fetches
`../freddie.glb`, calls `prepareActors`, constructs the hero from the
profile or `walkCat` (`play/game.js` lines 11–13), then calls
`createCamp({root, hero, battle, refresh})` (`play/game.js` line 492).
`window.createCamp` is defined in `camp.js` line 66. Camp battles call the
`battle` wrapper in `play/game.js` lines 55–61, which calls
`window.startBattle` from `battle.js` line 193.

### Current globals

Playable scripts are classic IIFEs. They publish:

- `window.Freddie` / model helpers from `model.js`
- `window.BirdArt` from `birds/sprites.js`
- `window.BirdChoice` from `birds/choice.js`
- `window.prepareActors`, `window.catDefault`, `window.wear`,
  `window.drawHero` from `cast.js` lines 60–66
- `window.Park` from `park.js`
- `window.tutorialGuests`, `window.drawUnrooted`, `window.startBattle`
  from `battle.js` lines 16, 144, 193
- `window.createCamp` from `camp.js` line 66
- `window.openingStory` from `play/story.js`

`camp.js` line 4 reads `window.Park.image` at load time, so `park.js` must
stay before `camp.js`. `cast.js` `drawHero` routes birds and pigeons
through `BirdArt.draw` (`cast.js` line 45), so `birds/sprites.js` must stay
before `cast.js`.

No playable file currently uses `type="module"` or `import`.

### Safe ES module introduction

Approved modules are ES modules with relative imports. `storage.mjs` and
`recovery-controller.mjs` do not register listeners or touch storage on
import (`review/ra-03f/storage.mjs` lines 4–5; `storage.test.mjs` lines
311–314).

Recommended load path, without converting existing scripts:

1. Keep every current classic script and its order.
2. Add one module entry after those scripts, for example
   `play/boot-modules.js` with `type="module"`.
3. That module imports `createSaveStore` and `createRecoveryController`
   from the approved files and assigns them to a single window namespace
   such as `window.RootboundModules`.
4. `play/game.js` `boot()` waits for that namespace before `createCamp`.
   Classic scripts run immediately; module scripts are deferred. `boot()`
   is already async (`play/game.js` line 482), so it can wait on a
   `window` event or a promise published by the module entry.

Do not add `type="module"` to `camp.js`, `battle.js`, `game.js`, or
`app.js`. Those files rely on classic globals and on being parsed in
document order.

The character creator stays on `index.html` with `model.js` and `app.js`
only. It must not load the save store or recovery controller.

The local server used by this repository is a static HTTP server
(`README.md` lines 23–25). `.mjs` files must be served with a JavaScript
MIME type. Confirm that before the first playable module patch.

### What must not change in this loading patch

- Creator layout, saves, and Play/Walk handoff
- Opening story, tutorial battle, and `?preview` editor path
- Existing classic script order

---

## 2. Camp storage

### Separate keys

These keys stay independent of camp persistence:

| Key | Location | Purpose |
| --- | --- | --- |
| `grove-cats` | `app.js` lines 78–80 | Creator slot list |
| `sessionStorage.walkCat` | `app.js` lines 103, 106; `play/game.js` line 12 | Current creator design handoff |
| `rootboundAfter.profile.v1` | `play/game.js` lines 8–12, 117 | Playable hero name and design |
| `rootboundAfter.chapter.v1` | `play/game.js` lines 8, 16, 35, 66 | Opening chapter: `coast` or `park` |
| `rootboundAfter.writer.v1` | `editor/editor.js` lines 4, 25, 35 | Scene-editor drafts |

Camp progress uses only `rootboundAfter.camp.v1` (`camp.js` line 5).
RA-03F uses the same key (`review/ra-03f/storage.mjs` line 8) and writer
lock `rootboundAfter.writer` (`storage.mjs` line 9).

### Current read and write path

`load()` (`camp.js` lines 59–65) reads `localStorage`, accepts any object
with `units.hero`, `party`, `wallet`, and `homes`, and otherwise returns
`initial()`. Parse failure also returns `initial()`. That fallback would
replace a damaged save with a new camp. RA-03F treats malformed or invalid
saves as blocked and never as a new game
(`review/ra-03f/recovery-controller.mjs` lines 192–204;
`recovery-controller.test.mjs` lines 124–134).

`createCamp` keeps one mutable object `s` (`camp.js` line 67). `save()`
(`camp.js` lines 95–98) writes the whole object with `setItem` and sets
`saving`. There is no revision, no read-back, and no writer lock.

On construction, if there is no run, party ids that are not cats or
`visitor` are dropped in memory (`camp.js` lines 76–77). That mutation is
not saved until a later `save()`.

`open()` currently treats any pending run as an interrupted battle, clears
`pending` in memory, and shows “Interrupted battle. Try this encounter
again.” (`camp.js` lines 105–106). That write is also delayed until the
next `save()`.

### Every current camp mutation

All of these currently end in `save()` unless noted.

| Operation | Source | Current effect |
| --- | --- | --- |
| Close report | `camp.js` line 327 | Clears `s.report` |
| Leave report by navigation | `camp.js` line 376 | Clears `s.report` |
| Build or expand housing | `camp.js` line 334 | Pays price, increments `s.homes[key]` |
| Invite resident | `camp.js` lines 335–338 | Pays seeds, creates `s.units[id]`, may push party |
| Party add/remove | `camp.js` lines 339–341 | Mutates `s.party` when no run is active |
| Train | `camp.js` line 342 | Pays cost, increments level |
| Assign job | `camp.js` lines 343–345 | Sets one-minute job, removes resident from party |
| Collect one job | `camp.js` lines 346–347 | Adds 2 of the resource, clears job |
| Collect all ready jobs | `camp.js` lines 348–357 | Same for every ready job |
| Craft / equip / remove | `camp.js` lines 358–365 | Pays if new, toggles equipment or cosmetic |
| Depart | `camp.js` lines 366–368 | Increments `count`, creates `run` with rolled `stops`, party snapshot, empty bag |
| Choose non-combat route | `camp.js` lines 369–372, `advance()` 264–274 | Adds loot, heal, optional boost, increments `step`; final stop calls `finish('Clear')` |
| Start battle | `camp.js` `fight()` lines 276–279 | Sets `busy`, `pending=true`, hides ledger, saves, then calls `battle()` |
| Battle resolve | `camp.js` lines 280–291 | Defeat calls `finish('Defeat')`. Victory copies HP by resident id, then `advance(route)` |
| Battle start failure | `camp.js` lines 295–297 | Clears `busy` and `pending`, saves, reopens expedition |
| Retreat | `camp.js` line 373, `finish()` 258–263 | Pays 50% of bag rounded down, writes report, clears run |
| Dismiss report / prepare another run | `camp.js` line 374 | Clears `report` |
| Choose story bird appearance | `meetBird()` lines 431–433 | Sets `s.birdForm` if missing |
| Recruit story bird | `recruitBird()` lines 435–442 | Creates `units.visitor` with name and plumage |

`meetBird` and `recruitBird` are exported on the camp API. No current
playable caller invokes them. They still write camp state and must use the
same store when they are called.

Job countdown (`camp.js` lines 109–117) only refreshes the ledger. It does
not write storage.

Reward helpers:

- `reward(factor)` floors each bag material (`camp.js` lines 254–256)
- Clear pays factor 1, Retreat 0.5, Defeat 0.25 (`camp.js` line 259)
- Defeat does not add the current encounter loot (`camp.js` lines 283–284)
- Intermediate victory adds loot in `advance()` before the next stop
  (`camp.js` lines 264–266)

RA-03C preserves those combat reward rates: intermediate victory adds
encounter loot to the bag (`settlement.mjs` lines 249–259); final victory
pays bag plus final loot (`settlement.mjs` lines 260–269); defeat pays 25%
of the bag rounded down (`settlement.mjs` lines 8, 270–277). Retreat is
not a RA-03C outcome.

### Mutations that must pass through the approved store

Every camp write above must go through `createSaveStore.commit`
(`storage.mjs` lines 311–456) after writer acquisition. Combat writes
already go through `createRecoveryController`:

- `startBattle` (`recovery-controller.mjs` lines 328–356)
- `retryBattle` (lines 358–413)
- `confirmAction` (lines 415–440)
- `acknowledgeResult` (lines 451–482)

The controller does not currently expose depart, route advance, retreat,
housing, jobs, party, equipment, recruitment, bird appearance, or report
dismissal. Those writes still need the same store, revision check,
checkpoint validation, and writer session. See open decisions.

`validateCheckpoint` (`checkpoint.mjs` lines 319–325) is the commit gate
inside `storage.mjs` `validateProposed` (lines 287–296). A route save with
`pending: false` is valid only when `checkpoint`, `battleStart`, and
`branch` are all null (`checkpoint.mjs` lines 367–369). After a modern
battle starts, a stale camp object that still has the pre-battle run would
fail that check or the revision check.

### Writes that can overwrite a newer checkpoint or settlement

Because `camp.js` writes the whole in-memory `s`:

1. A second tab can load camp, then write jobs, housing, party, or gear
   over a first tab’s newer checkpoint.
2. `fight()` saves `pending=true` from the local `s` (`camp.js` line 279)
   with no compare against storage.
3. Battle `resolve()` writes HP, bag, step, or a finished report from the
   local `s` (`camp.js` lines 280–291).
4. `open()` clears `pending` in memory (`camp.js` line 106). The next
   unrelated save can persist that clear over a modern pending checkpoint.
5. `meetBird` / `recruitBird` save the whole object.
6. Failed `setItem` leaves `saving=false` and keeps playing from memory
   (`camp.js` lines 96, 388). A later successful write can persist a
   stale object.

After integration, camp UI must render from the controller’s committed
save, not from a long-lived mutated copy. Each mutation clones the last
committed save, applies one change, and commits against the last read.

### Chapter and creator data

`play/game.js` `save()` (lines 9–10) writes chapter and profile keys
directly. Those writes must stay on those keys. Camp integration must not
fold chapter or creator data into `rootboundAfter.camp.v1`. Replay opening
already preserves camp (`README.md` line 9; `startStory(true)` at
`play/game.js` lines 116–120).

---

## 3. Combat integration

### Current presentation

`window.startBattle` (`battle.js` lines 193–450) builds the overlay in
`#battle` (`play/index.html` line 41). It draws:

- Background canvas and Unrooted / hero sprites (`battle.js` lines 173–176,
  397–448)
- Turn-order strip of seven portraits (`queue()` lines 266–274)
- Unit markers, HP bars, Guard label (`indicators()` lines 249–261)
- Actor portrait, name, shared Focus (`showTurn()` / `focus()` lines
  289–301)
- Strike, species special, Guard (`buttons()` lines 275–288)
- Status heading and message (`say()` lines 226–228)

Layout is CSS-pixel based (`layout()` lines 380–396). `battle.css` already
handles portrait, short landscape, and safe-area insets.

Enemy art stays in `battle.js` `drawUnrooted`. Party art stays in
`drawHero`. Expedition integration should keep those painters, the field
layout, and the existing action icons.

### Current calculations and mutations to replace for expeditions

These live battle rules must stop being the expedition authority:

| Current rule | Location | Replacement |
| --- | --- | --- |
| Shared `charge` 0–4 | `battle.js` lines 199, 291–292, 335 | Personal Focus 0–5 on each party combatant (`focus.mjs`; checkpoint `focus`) |
| Strike / Guard add 1 shared Focus, cap 4 | line 335 | `nextFocus` via RA-03E (`combat.mjs` lines 336–338) |
| Special costs 2 shared Focus | lines 282, 335 | Acting member spends 2 personal Focus (`combat.mjs` lines 340–342) |
| Immediate HP, Guard, Drain, Regrow, Upheaval mutation inside `perform()` | lines 325–364 | `resolveAction` (`combat.mjs` lines 520–588) |
| Damage formula | `hit()` line 162; `perform()` lines 345–351 | Same formulas inside RA-03E (`combat.mjs` lines 45, 309–314, 358–377, 398–424) |
| Turn order | `order()` lines 165–171 | Checkpoint `nextAt` / `nextActor` (`combat.mjs` lines 48–59) |
| Enemy target choice, including tutorial override | `chooseTarget()` lines 182–187 | Expedition uses RA-03E `chooseEnemyTarget` (`combat.mjs` lines 88–93). Tutorial keeps `chooseTarget` |
| Enemy intent | `intent()` lines 188–192 | `chooseEnemyIntent` (`combat.mjs` lines 489–514) |
| Guard expire at actor entry | `enter()` line 307 | Guard expire when that actor’s next turn begins (`combat.mjs` lines 466–469) |
| End callback with local HP | `finish()` lines 366–376 | Result checkpoint, then explicit `acknowledgeResult` |
| Camp copies HP and settles immediately | `camp.js` `resolve()` lines 280–291 | Settlement only through RA-03C after acknowledgement |

Enemy stats in `battle.js` lines 5–10 match `review/ra-03d/enemies.mjs`.
Keep those numbers. Do not retune.

Species specials stay Flurry, Balm, and Surge (`battle.js` lines 150–154;
`combat.mjs` lines 14–18). A party member whose species is not cat,
pigeon, or otter uses the cat Flurry fallback (`battle.js` line 277;
`combat.mjs` lines 69–71). The story bird uses that fallback
(`combat.test.mjs` lines 298–306). Do not add a bird special.

### Animation must consume committed events

Current `perform()` changes Focus immediately, then applies HP after 215 ms,
then advances the turn after 800 ms (`battle.js` lines 335–364). Enemy
turns wait 400 ms (`battle.js` line 319). If the page dies in that window,
camp still has only `pending=true`.

Expedition flow:

1. Player or enemy intent is confirmed.
2. `confirmAction` resolves with RA-03E and persists before publishing
   (`recovery-controller.mjs` lines 415–439;
   `recovery-controller.test.mjs` lines 242–258).
3. Only after `status: 'ok'` does the view play the returned `events`.
4. HP bars, Focus, Guard, damage numbers, and downed sprites read those
   events and the committed checkpoint.
5. Reload returns `events: []` (`recovery-controller.test.mjs` lines
   344–347, 461–477). The view shows the committed state and does not
   replay the last action.

`lastAction.events` can include `focus`, `heal`, `guard`, `damage`, and
`down` (`combat.mjs` lines 336–424, 466–469). The view maps `slot` to the
existing unit markers.

If `confirmAction` returns `paused` or `halted`, do not animate. Keep the
previous committed checkpoint on screen.

### Personal Focus display, 0 to 5

Current Focus UI is four diamonds for the shared pool (`battle.js` lines
289–292; `battle.css` lines 44–47). Expedition UI needs five diamonds per
party member.

Use the existing diamond marks. Do not add artwork.

- Actor panel: five diamonds, lit count = acting member’s Focus, label
  `N of 5 Focus`.
- Each living party marker: a compact `Focus N` beside the existing HP
  text (`battle.js` lines 258–259).
- Turn-order portraits: optional `title` already includes name, HP, and
  speed (`battle.js` line 271). Add Focus for party members only.
- Enemies have no Focus (`checkpoint.mjs` lines 205–206). Do not draw
  Focus on Unrooted.

Tutorial keeps the current four-diamond shared meter.

### Mobile expedition HUD

Keep the current command panel structure (`battle.js` lines 210–217;
`battle.css` lines 37–52). Show:

| Need | Existing surface | Expedition content |
| --- | --- | --- |
| Current actor | `.bt-actor` name and portrait (`battle.js` lines 308–309) | Committed `actorSlot` combatant |
| Upcoming turns | `.bt-order` (`queue()` lines 266–274) | Living combatants ordered by committed `nextAt`, speed, slot |
| Personal Focus | `.bt-power` | Five diamonds for the actor; per-member Focus on party markers |
| Selected target | `.bt-selected` marker and status line (`targetTitle()` lines 233–235) | Chosen living enemy slot |
| Action cost | Button `small` text (`buttons()` lines 278–283) | Strike / Guard: `+1 Focus`. Special: `Costs 2 Focus` |
| Disabled actions and reasons | `disabled` plus status message | See below |

Disable an action and put the reason in `.bt-msg` and the button `title`:

- Not this member’s turn
- Enemy turn in progress
- Special needs 2 Focus
- No living target
- Save in progress
- Save failed; retry save
- Reload required after an uncertain write
- This browser instance is read-only
- Checkpoint cannot resume

Keep tap targets at the current `.bt-action` height (`battle.css` line 49)
and the existing short-screen rules (lines 57–96).

Selected target remains tap-to-aim on living Unrooted (`battle.js` lines
240–246). Strike and Surge need a target. Flurry, Balm, and Guard do not
(`combat.mjs` lines 297–301).

---

## 4. Tutorial isolation

The opening tutorial is not an expedition.

`play/game.js` `lesson()` (lines 62–68) starts
`battle({tutorial:true, party:[{...hero}], enemies:['mimosa','pandan','mimosa']})`.
The wrapper does not pass camp state.

Tutorial behaviour that must stay inside current `battle.js`:

- Shared Focus, four diamonds, cap 4 (`battle.js` lines 199, 291–292, 335)
- Tutorial guests Mochi, Bean, and Soot fill empty slots
  (`tutorialGuests()` lines 11–20; `startBattle` line 195)
- First actor timing: hero `at=0`, first foe `at=1` (line 197)
- Scripted hints for Strike, Flurry, Guard, and turn order (`showTurn()`
  lines 296–299; `buttons()` line 284)
- First enemy hit forced onto the hero (`chooseTarget()` line 183)
- Rally: after that hit, if shared Focus is below 2, set it to 2
  (line 360)
- Tutorial defeat restarts the same battle (line 374)
- Tutorial victory writes chapter `coast` when needed and continues the
  opening (`play/game.js` lines 64–67)

`startStory` / chapter keys stay as they are (`play/game.js` lines
116–120). Do not send tutorial battles through `createBattleCheckpoint`.
RA-03E enemy targeting has no tutorial override (`combat.mjs` lines 87–93).

Implementation rule: `play/game.js` `battle()` keeps calling current
`startBattle` when `tutorial===true`. Expedition fights use a separate
adapter that reads the recovery controller. `camp.js` `fight()` is the
only current expedition caller (`camp.js` line 294).

The story bird is not part of the tutorial party. Its expedition special
remains the existing Flurry fallback. Do not change `actions.cat` or the
bird fallback.

---

## 5. Recovery flow

Controller modes come from `validateCheckpoint` / `recoveryMode`
(`recovery.mjs` lines 29–34; `checkpoint.mjs` lines 328–408). `load()`
restores them without writing (`recovery-controller.test.mjs` lines 79–122).

Map each mode onto existing screens. Do not add story content.

| Mode | Existing screen | Integration behaviour |
| --- | --- | --- |
| `idle` | Park roam and Camp ledger (`play/game.js` `stage('park')`, `openCamp`) | Show camp. No expedition controls except Set out |
| `route` | Trailhead expedition view (`camp.js` `travel()` lines 236–252) | Show the saved fork, party HP, and bag. Battle choice calls `startBattle` with branch and explicit Focus |
| `retry` | Current interrupted-battle message (`camp.js` line 106) | Do not clear `pending` on open. Show a deliberate retry. Legacy retry needs an explicit branch (`recovery-controller.mjs` lines 370–376). Modern retry uses the stored branch |
| `resume` | Battle overlay (`#battle`) | Open the committed turn checkpoint. Do not recreate the fight from route HP. `load()` publishes no events |
| `settle` | Current victory / defeat finish panel (`battle.js` `finish()` lines 366–376) and trail report | Show the committed result. Pay only when the player acknowledges. `acknowledgeResult` requires the result identity (`recovery-controller.mjs` lines 451–462) |
| `blocked` | Camp alert area (`camp.js` line 388) | Read-only explanation. No repair, no new game, no overwrite (`storage.mjs` lines 338–340) |
| `future` | Same alert area | Read-only. Never downgrade (`checkpoint.mjs` lines 349–352; controller lines 206–209, 243) |

Missing save: `load()` returns `missing` and does not create a camp
(`recovery-controller.test.mjs` lines 124–128). The first successful camp
commit may create `initial()` data. That creation path is a playable
decision only in the sense of when to write; the store already permits
caller creation.

### Failed save, retry, uncertain outcomes, read-only

- Confirmed write failure (`quota-exceeded`, `set-item-threw`, and similar)
  pauses the controller. Gameplay stays on the previous committed state
  (`recovery-controller.mjs` lines 277–284; tests lines 152–166, 242–258).
  `retrySave()` clears pause only when the controller is not halted
  (lines 499–503). The player then repeats the same deliberate action.
- Rejected, uncertain, or halted writes set `halted`. `retrySave()` stays
  halted (independent test lines 116–129). The page must `load()` again
  before any mutation.
- A second instance that loses the writer lock is read-only
  (`storage.mjs` lines 246–248; controller test lines 480–489). Show the
  committed save. Disable depart, camp edits, battle actions, retry, and
  settlement.
- Unsupported Web Locks also stay read-only (`storage.mjs` lines 141,
  228–231; `storage.test.mjs` lines 228–236).

Current copy “Save unavailable. Keep this tab open.” (`camp.js` line 388)
is not enough. Replace it with the controller status, and do not continue
from unsaved memory.

### Do not replay committed work

| Risk | Current cause | Required behaviour |
| --- | --- | --- |
| Replay damage or heals | Animation applies HP locally | Animate only events from the confirm that just committed |
| Replay enemy actions | `later(()=>perform(...), 400)` | Persist the enemy action first; on reload skip the animation |
| Replay settlement rewards | `resolve()` pays inside the battle callback | Result stays pending until `acknowledgeResult`. Duplicate acknowledgement is rejected (`recovery-controller.test.mjs` lines 377–393) |
| Restart a paid encounter | `open()` clears `pending` | Paid or contradictory encounters stay `blocked` (controller test lines 212–239) |
| Resume from route HP | `fight()` rebuilds from `r.party` | `resume` uses checkpoint combatants |

`fight()` currently filters living members and clones them into
`startBattle` (`camp.js` line 294). Resume must not do that.

---

## 6. Browser lifecycle

Current playable listeners:

- `window.blur` → `resetInput` (`play/game.js` line 276)
- `document.visibilitychange` → `resetInput` (line 277)
- `window.pagehide` → `resetInput` (line 278)

There is no `pageshow` handler, no writer release, and no reacquisition.

RA-03F already exposes:

- Store: `handleVisibility`, `handlePageHide`, `handlePageShow`,
  `suspend`, `resume` (`storage.mjs` lines 464–485)
- Controller: the same names (`recovery-controller.mjs` lines 484–521)

`storage.mjs` does not register listeners (lines 4–5). Playable code must
register them.

Recommended wiring in `play/game.js`, after the controller exists:

1. Keep `resetInput` on blur, hidden, and `pagehide`.
2. On `visibilitychange` hidden, call `controller.handleVisibility('hidden')`.
3. On `visibilitychange` visible, call `controller.handleVisibility('visible')`,
   then refresh UI from `getState()`.
4. On `pagehide`, call `controller.handlePageHide()`.
5. On `pageshow`, call `controller.handlePageShow()`. This covers
   back-forward cache restores that do not run `boot()` again.
6. Treat controller `suspend` / `resume` as the same generation boundary.

Use the corrected RA-03F guards:

- Store `acquireWriter` increments `sessionId` and ignores a grant from an
  older generation (`storage.mjs` lines 224–263).
- Overlapping acquire calls share one grant (`storage.test.mjs` /
  independent test lines 92–100).
- Suspend during an outstanding lock request never keeps authority
  (independent test lines 102–114).
- Controller `suspend` increments `generation`, clears `loaded`, and
  releases the writer (`recovery-controller.mjs` lines 484–492).
- UI callbacks must pass the `generation` captured when the control was
  drawn (`mutationGuard` lines 230–246). Old route buttons after resume
  are stale (independent test lines 84–90). Old enemy intents after
  relaunch are stale (lines 64–73).
- A write that finishes after session change is cancelled
  (`persist` lines 248–262).

Overlapping events: `pagehide` and hidden visibility can both fire.
Controller `suspend` is safe to call twice; the second call still
increments generation and releases. `pageshow` and visible can both fire.
`resume()` calls `load()`, which acquires the writer again. Ignore a
`load` result whose generation is already stale (`load()` lines 293–312).

iPhone Home Screen termination may skip `pagehide`. Recovery therefore
cannot depend on a last-moment save. Every combat action and camp mutation
must already be committed before the UI treats it as done. On next launch,
`boot()` creates a new store and controller and calls `load()`.

If the writer is lost while a battle animation is playing, stop accepting
input, discard the animation as presentation only, and on reacquisition
show the committed checkpoint with no replay.

Preview mode (`play/game.js` lines 487–490) should not acquire the camp
writer.

---

## 7. Legacy compatibility

Preserve these existing saves and appearances.

| Item | Where it lives now | Integration requirement |
| --- | --- | --- |
| Creator appearance | `grove-cats`, `walkCat`, `rootboundAfter.profile.v1` | Do not migrate into camp. Hero design still comes from profile / `walkCat` (`play/game.js` lines 11–13) |
| Chapter progress | `rootboundAfter.chapter.v1` | Unchanged. `park` still skips the opening (`startStory` lines 118–119) |
| Jobs and equipment | `s.units[id].job`, `.equipment`, `.cosmetic`, `.items`, `.level` | Camp commits must copy unknown and unrelated fields. Settlement already preserves them (`review/ra-03c/settlement.test.mjs` line 384; controller test lines 396–423) |
| Pigeon and otter residents | `guests` ids `guava`, `fern`, `kelp`, `pebble` (`camp.js` lines 27–30) | Keep housing, jobs, and unit records. They stay camp residents; party eligibility remains cats and `visitor` (`camp.js` line 76) |
| Active expedition snapshots | `s.run` with `stops`, `party`, `bag`, `bonus`, `step`, `pending` (`depart` lines 366–368) | Load as `route` when `pending` is not true. Do not reroll `itinerary` |
| Legacy interrupted encounters | `pending===true` and no `run.id` | Mode `retry` (`checkpoint.mjs` lines 375–383). Current auto-clear in `open()` must stop |
| Ten story bird appearances | `birds/sprites.js` list lines 3–14; `s.birdForm`; `units.visitor.plumage` (`camp.js` lines 90, 431–438) | Keep appearance-only choice. Do not change skills |
| Reward rates | Clear 100%, Retreat 50%, Defeat 25% (`camp.js` lines 242, 259) | Combat settlement uses RA-03C. Retreat stays a camp mutation at 50% unless a later approved module replaces it |

`isCampStructure` matches the current `load()` shape
(`storage.mjs` lines 75–83). A legacy save without `rev` reads as
`legacy` and revision 0 (`storage.mjs` lines 108–113). The first store
commit writes `rev: 1` (`storage.mjs` lines 367–380).

### Incompatibilities found

1. **Corrupt save becomes a new camp.** `camp.js` `load()` returns
   `initial()`. RA-03F blocks and leaves the raw value untouched.
2. **Interrupted battles auto-clear `pending`.** `open()` line 106. Modern
   recovery requires `retry`, `resume`, or `settle`.
3. **No revision or writer lock.** Two tabs can overwrite each other.
4. **Failed save continues in memory.** RA-03F pauses or halts.
5. **Shared Focus cap 4 versus personal Focus cap 5.** Expedition combat
   must use RA-02 / RA-03E. Tutorial keeps cap 4.
6. **Battle HP is applied during animation.** Recovery needs commit-then-
   animate.
7. **Settlement happens in the battle callback.** RA-03F keeps the result
   until acknowledgement.
8. **Depart does not write `run.id` or `branch`.** `startBattle` assigns
   `run.id` (`recovery-controller.mjs` lines 340–343). Route mode still
   validates without `id` (`checkpoint.mjs` lines 360–369).
9. **`validateCheckpoint` requires `wins` to be a count** when a run
   exists (`checkpoint.mjs` line 361). Current `initial()` writes `wins:0`.
   A hand-edited save that omitted `wins` would load today and block after
   integration.
10. **Web Locks required for writes.** Browsers without
    `navigator.locks` become read-only. Confirm iPhone Home Screen
    behaviour on device.
11. **`meetBird` / `recruitBird` are unused by `play/game.js`.** Preserve
    the data if present. Do not invent a new recruitment scene in this
    integration.
12. **Retreat and non-combat stops are outside RA-03C.** They must keep
    current rewards and still commit through the store.

No change to enemy stats, loot tables, heal fractions, or training costs
is required for compatibility.

---

## 8. Proposed implementation sequence

Each patch is independently testable. None of these patches start until
RA-04A is approved. Do not combine them into one playable rewrite.

Rollback for every patch: revert that patch’s commit. Camp saves written
with `rev` remain readable by current `camp.js` `load()`, because that
function ignores unknown fields. After expedition checkpoints exist, an
older playable build would mishandle `pending` runs; rollback of combat
patches should include a note that in-progress modern encounters need the
integrated build.

### Patch 1 — Module bootstrap

- **Files:** `play/index.html`, `play/game.js`, new `play/boot-modules.js`
- **Locations:** `play/index.html` lines 42–53; `play/game.js` `boot()`
  lines 482–498
- **Changes:** Add one deferred module entry that imports the approved
  store and controller and publishes them on `window`. `boot()` waits for
  that namespace. Classic scripts stay in the current order. Creator,
  walk, editor, and birds pages stay unchanged.
- **Dependencies:** Static server serves `.mjs` as JavaScript. Decision on
  import path (`review/` versus a copied runtime folder).
- **Risks:** `boot()` racing the module; `camp.js` reading `Park.image`
  before park loads; accidental module conversion of classic files.
- **Acceptance:** Title screen still enables Begin. Creator still opens.
  Tutorial still starts. `createCamp` still runs. Module import does not
  write storage.
- **Rollback:** Remove the module tag and wait. No save format change.

### Patch 2 — Store-backed camp load

- **Files:** `play/game.js`, `camp.js`
- **Locations:** `camp.js` `load()` 59–65, `createCamp` 66–67, `save()`
  95–98; `play/game.js` `boot()` 492
- **Changes:** Create the store with `localStorage`, `navigator.locks`,
  and a per-page `instanceId`. Acquire the writer and `load()` before
  drawing camp. Render from the committed save. Missing save may present
  `initial()` in memory and write only on the first mutation. Malformed,
  invalid, inaccessible, blocked, and future saves stay blocked. Stop
  treating parse failure as a new game. Leave chapter and profile writes
  in `play/game.js` lines 9–10.
- **Dependencies:** Patch 1. Decision on first-save creation timing.
- **Risks:** Sync `createCamp` becoming async; preview mode acquiring the
  lock; second tab becoming writable.
- **Acceptance:** Existing idle camp, jobs, homes, party, and report load.
  Corrupt JSON does not create a new camp. Second tab is read-only.
  Creator and chapter keys unchanged. Module tests still 227 passing.
- **Rollback:** Restore `load()` / `save()`. Saves with `rev` still load
  in current `camp.js`.

### Patch 3 — Camp economy writes through `commit`

- **Files:** `camp.js`
- **Locations:** `click()` lines 322–377 for housing, invite, party,
  train, jobs, collect, craft; `meetBird` 431–433; `recruitBird` 435–442
- **Changes:** Each mutation clones the committed save, applies the
  current rule, and `commit`s. Pass `generation`. On pause or halt, keep
  the previous UI and show retry or reload. Read-only instances disable
  these buttons. Do not change prices or job duration.
- **Dependencies:** Patch 2. Decision on who owns non-combat camp commits.
- **Risks:** In-memory `s` drifting from storage; job timer redraw using
  stale data; party filter at `camp.js` line 77 writing unexpectedly.
- **Acceptance:** Invite, train, gather, craft, housing, and party edits
  survive reload. A combat checkpoint in another tab is not overwritten.
  Pigeon and otter residents remain. Bird plumage fields remain if
  present.
- **Rollback:** Revert `camp.js` writes. Store-backed load can remain.

### Patch 4 — Expedition route writes

- **Files:** `camp.js`
- **Locations:** `depart` 366–368; `advance()` 264–274; `finish()`
  258–263 for Retreat and Clear-from-route; `travel()` 236–252; report
  close 327 and 374–376
- **Changes:** Depart, non-combat visit, retreat, and report dismissal
  commit through the store. Keep current loot, heal, boost, and 50%
  retreat. Assign `run.id` on depart or leave assignment to the first
  `startBattle`. Clear `branch`, `battleStart`, and `checkpoint` on route
  saves so `validateCheckpoint` accepts `route`. Do not start combat in
  this patch; Battle can still use current `fight()` only if that path is
  feature-flagged off, otherwise keep the old battle until Patch 6 and
  do not write modern checkpoints yet.
- **Dependencies:** Patch 3. Decision on run-id timing. Decision on
  retreat remaining a camp rule.
- **Risks:** Route save rejected because `branch` or `checkpoint` remains;
  retreat paying twice; final non-combat stop using `finish('Clear')`
  while combat finals later use RA-03C.
- **Acceptance:** Five-stop route, non-combat heals, bag loot, retreat
  50%, and report display match current play. Reload restores the same
  fork. Active snapshot is not rerolled.
- **Rollback:** Revert route writers. Avoid leaving modern pending
  checkpoints behind.

### Patch 5 — Recovery screens

- **Files:** `camp.js`, `camp.css`, `play/game.js`
- **Locations:** `open()` 102–107; `travel()` 236–252; camp alert 388;
  `boot()` load path
- **Changes:** Remove the automatic `pending=false` clear. Map `idle`,
  `route`, `retry`, `resume`, `settle`, `blocked`, and `future` onto the
  screens in section 5. Legacy retry asks for the interrupted branch.
  Modern retry is a deliberate action. Blocked and future are read-only.
- **Dependencies:** Patches 2–4. Starting Focus may still be undecided;
  this patch can show retry without starting combat.
- **Risks:** Players with a legacy pending run seeing a new retry prompt;
  opening the ledger during `resume` skipping the battle.
- **Acceptance:** Each mode opens the mapped screen. Load does not write.
  Legacy pending run keeps party HP, bag, and bonuses. No auto-restart.
- **Rollback:** Restore `open()` interrupt handling only if no modern
  checkpoints have been written.

### Patch 6 — Expedition combat adapter

- **Files:** `camp.js`, `battle.js`, `battle.css`, `play/game.js`
- **Locations:** `play/game.js` `battle()` 55–61 and `lesson()` 62–68;
  `camp.js` `fight()` 276–298; `battle.js` `startBattle` 193–450
- **Changes:** Tutorial continues to call current `startBattle`.
  Expedition `fight()` calls controller `startBattle` with branch and
  explicit Focus, then opens a presentation adapter. The adapter draws
  with existing sprites and layout, sends intents to `confirmAction` /
  `prepareEnemyIntent`, and animates only committed events. Personal
  Focus 0–5 uses the HUD in section 3. Result screen waits for
  acknowledgement, then `acknowledgeResult`. Failed start leaves the
  route save (`recovery-controller.test.mjs` lines 152–166).
- **Dependencies:** Patches 1–5. Starting Focus and between-battle Focus
  retention must be decided before this patch can ship.
- **Risks:** Tutorial accidentally using personal Focus; animation
  applying HP twice; resume rebuilding from route HP; bird special
  changing; settle paying before acknowledgement.
- **Acceptance:** Tutorial script unchanged. Expedition Strike, Guard,
  Flurry, Balm, Surge, Drain, Regrow, and Upheaval match RA-03E. Reload
  mid-battle restores HP and Focus without replay. Victory and defeat
  pay once. Story bird still uses Flurry. No balance change.
- **Rollback:** Point expedition fights back at current `startBattle`
  only if no modern checkpoint remains, or keep the adapter for recovery.

### Patch 7 — Lifecycle and stale-callback guards

- **Files:** `play/game.js`, `camp.js`, expedition battle adapter
- **Locations:** `play/game.js` lines 276–278; controller
  `handleVisibility` / `handlePageHide` / `handlePageShow`
- **Changes:** Connect visibility, `pagehide`, and `pageshow` as in
  section 6. Stamp every camp and battle control with `generation`. Drop
  stale enemy timers after suspend. On iPhone relaunch, `boot()` +
  `load()` is the recovery path.
- **Dependencies:** Patches 2 and 6
- **Risks:** Double `load()` from overlapping `pageshow` and visible;
  animation callback confirming after suspend; preview page taking the
  lock.
- **Acceptance:** Hide releases the writer. Show reacquires and reloads.
  Old buttons cannot start or confirm. Interrupted animation does not
  apply a second action. Module tests still pass.
- **Rollback:** Remove the new listeners. Keep `resetInput`.

### Patch 8 — Browser regression pass

- **Files:** none required if earlier patches passed; otherwise only the
  files those defects touch
- **Changes:** Run the matrix in section 9. Fix only integration defects.
  No new mechanics, story, or balance.
- **Dependencies:** Patches 1–7
- **Risks:** Desktop-only verification missing iPhone lifecycle faults
- **Acceptance:** Matrix complete, including real-iPhone checks listed
  below
- **Rollback:** Revert the defect-fix commit

---

## 9. Test plan

Keep `node --test review/**/*.test.mjs` at 227 passing on every patch.

Browser checks use the local static server. Cover desktop Chromium and a
mobile viewport. Items marked iPhone need a real device, including Home
Screen launch where noted.

### Creator to camp

| ID | Check | iPhone |
| --- | --- | --- |
| C1 | Open `index.html`, change appearance, Play, Begin | |
| C2 | Creator reload still sees `grove-cats` and current design | |
| C3 | Play without a profile uses Freddie defaults | |
| C4 | Chapter `park` Continue goes to the park and keeps camp | |
| C5 | Replay opening keeps camp, jobs, and any active run | |
| C6 | `?preview` does not take the camp writer | |

### Tutorial

| ID | Check | iPhone |
| --- | --- | --- |
| T1 | Opening tutorial still uses shared Focus, four diamonds | |
| T2 | Scripted Strike, Flurry, Guard, and turn-order hints remain | |
| T3 | First enemy hit still targets the hero, then rally Focus | |
| T4 | Tutorial defeat still restarts the tutorial battle | |
| T5 | Tutorial victory still continues the opening | |
| T6 | Tutorial does not write a combat checkpoint | |

### Camp

| ID | Check | iPhone |
| --- | --- | --- |
| K1 | Invite cat, pigeon, otter; housing beds and costs unchanged | |
| K2 | Train, craft, equip, remove accessory | |
| K3 | Assign job, wait, collect one, collect all | |
| K4 | Party add/remove; hero stays; pigeons and otters stay residents | |
| K5 | Existing visitor plumage still draws if already saved | |
| K6 | Save failure pauses; retry does not duplicate the spend | |
| K7 | Second tab is read-only and cannot edit camp | Yes |

### Expedition and combat

| ID | Check | iPhone |
| --- | --- | --- |
| E1 | Depart rolls one itinerary; reload keeps the same forks | |
| E2 | Non-combat visit applies listed heal, boost, and loot | |
| E3 | Retreat pays 50% of bag, rounded down | |
| E4 | Expedition battle shows current actor, next turns, personal Focus 0–5, target, cost, and disable reasons | Yes |
| E5 | Strike and Guard add 1 Focus to the actor only, cap 5 | |
| E6 | Special spends 2 Focus from the actor only | |
| E7 | Story bird in a party still uses Flurry | |
| E8 | Guard, Drain, Regrow, Upheaval match current expedition rules | |
| E9 | Intermediate victory adds loot to the bag and advances one stop | |
| E10 | Final victory pays bag plus final loot and increments wins | |
| E11 | Defeat pays 25% of bag, rounded down, no encounter loot | |
| E12 | Repeated expeditions after report work | |
| E13 | HP carries between battles; rest stops still revive or heal as today | |

### Save, reload, recovery

| ID | Check | iPhone |
| --- | --- | --- |
| R1 | Reload on route restores party HP, bag, bonuses, step | |
| R2 | Reload mid-battle resumes the committed checkpoint, no replayed hit | Yes |
| R3 | Reload on an unsettled result shows settle, wallet unchanged | |
| R4 | Acknowledge pays once; second acknowledge does nothing | |
| R5 | Legacy pending run enters retry and keeps the snapshot | |
| R6 | Deliberate retry starts a new attempt; failed retry write keeps the old pending save | |
| R7 | Damaged modern checkpoint retries only from a verified unpaid boundary | |
| R8 | Blocked or future save cannot be overwritten | |
| R9 | Uncertain write requires reload; old confirm is stale | |
| R10 | Hide / show and Home Screen resume reacquire the writer | Yes |
| R11 | Terminate the Home Screen app mid-battle; relaunch resumes without replay | Yes |
| R12 | Two Home Screen or Safari instances: one writer only | Yes |

### Presentation

| ID | Check | iPhone |
| --- | --- | --- |
| P1 | Existing Unrooted and party sprites still draw | |
| P2 | Safe-area HUD remains usable in portrait and short landscape | Yes |
| P3 | Disabled special explains the Focus cost | |
| P4 | Read-only battle cannot confirm actions | |

---

## 10. Open decisions

These items are undecided or unspecified in the approved modules. They
need Codex or owner approval before the patches that depend on them.

1. **Starting Focus** for each expedition battle. RA-03E and the
   controller refuse to default it (`combat.mjs` lines 95–96;
   `recovery-controller.mjs` lines 333, 363). Tutorial Focus stays the
   current shared rules.

2. **Between-battle Focus retention.** Checkpoints store Focus on
   combatants, and settlement copies result Focus only into the result
   record (`settlement.mjs` lines 224–228). Route party members have no
   Focus field today. Decide whether the next battle starts from the
   chosen starting value or from retained personal Focus.

3. **Owner of non-combat camp commits.** The approved controller writes
   combat start, retry, action, and settlement only. Depart, route
   advance, retreat, housing, jobs, party, gear, recruitment, bird
   appearance, and report dismissal still need a single writer path.
   Decide whether playable code may call `store.commit` directly for
   those operations, or whether a later approved camp-commit module is
   required.

4. **Retreat and final non-combat Clear.** RA-03C settles combat victory
   and defeat only. Current retreat pays 50% (`camp.js` line 259). A
   final non-combat stop currently uses `finish('Clear')` (`advance()`
   line 273). Confirm those remain camp rules with the same rates.

5. **Runtime module path.** Playable code can import the reviewed files
   under `review/`, or a later patch can copy the approved modules to a
   runtime folder. Tests should keep importing `review/`.

6. **Run id timing.** `startBattle` can assign `run.id` on the first
   fight. Depart could assign it earlier. Either works if route saves
   remain valid.

7. **Legacy retry branch UI.** A legacy pending run does not store the
   chosen branch (`checkpoint.mjs` lines 375–383). Retry requires the
   player to choose the interrupted branch again
   (`recovery-controller.mjs` lines 370–376). Confirm that prompt.

No other owner decision is required to start Patches 1–3. Patch 6 must
not ship until items 1 and 2 are decided.

---

## Stop

RA-04A ends with this plan. Do not modify playable source until
integration is approved.
