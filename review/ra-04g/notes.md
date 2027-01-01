# RA-04G playable runtime bootstrap and ownership

Authority: approved RA-04F runtime, RA-04B module bootstrap, RA-04A integration
plan. This is the first staged playable integration patch. Camp economy UI is
not migrated. Default play remains on `camp.js`.

## Why `play/boot-modules.mjs` is unchanged

RA-04B tests freeze that file:

- imports must be exactly the eight RA-01..RA-03F production modules
- export keys must stay the original namespace list
- the file must not mention `localStorage` or `navigator.locks`

RA-04F tests also require `play/boot-modules.mjs`, `play/game.js` and `camp.js`
to omit the substring `ra-04f`.

This patch therefore keeps the RA-04B entry as the single first import in
`play/game.js` `boot()`. After that import, and only after an explicit developer
opt-in, `boot()` loads `play/camp-runtime.mjs`. That module re-exports
`createCampRuntime` and `mapRuntimePresentation` from the approved RA-04F files.
No second module loader is introduced. Classic script order is unchanged.

Updating RA-04B/RA-04F tests so `boot-modules.mjs` can re-export RA-04F is a
later approval item.

## Default path

Without the opt-in:

- `boot()` still awaits `./boot-modules.mjs`
- `createCamp` still runs
- `play/camp-runtime.mjs` is not imported
- no RA-04F runtime is constructed
- no Web Lock is acquired by the new runtime
- existing tutorial, park, preview and camp behaviour stay on the current code

Editor preview still returns before any module import, so preview never
constructs the runtime and never acquires the camp writer.

## Developer opt-in

Either of these enables the isolated diagnostic session:

1. Open `play/?ra04g=1` over HTTP
2. In the playable tab console:

```js
sessionStorage.setItem('rootboundAfter.ra04g.dev', '1');
location.reload();
```

The query flag and session flag are developer-only. They are not written to
`localStorage` and they do not change chapter, profile or camp keys by
themselves.

When the opt-in is active, `createCamp` is not called. `camp.js` therefore
cannot write `rootboundAfter.camp.v1` on that page. The new runtime is the only
writer candidate. Camp UI is replaced by a read-only diagnostic screen.

Do not open a default `play/` tab and an opted-in tab against the same origin
during testing. Default `camp.js` still writes without Web Locks. Use a
disposable browser profile or a fresh origin.

To leave diagnostic mode:

```js
sessionStorage.removeItem('rootboundAfter.ra04g.dev');
location.search = '';
```

or simply open `play/` with no query string.

## Ownership

`startPlayableRuntime()` creates at most one runtime per page:

- safe browser storage wrapper; access errors stay access errors
- `navigator.locks` when `request` exists, otherwise `null`
- unique per-session `instanceId`
- unique expedition run IDs across reloads (`instanceId` + UUID)
- current playable hero `{ name, design }`
- existing `BirdChoice.choose` when present
- `Date.now` and `Math.random`

Construction does not write a save. `load()` may acquire the writer and read.
Missing, corrupt, future and inaccessible saves stay in those states. Damaged
raw values are left untouched.

Hidden documents attach and suspend; they do not call `load()`, so they do not
acquire the writer. RA-04F `attach`/`detach` owns visibility, `pagehide` and
`pageshow`. Existing `resetInput` listeners in `play/game.js` are unchanged.
Embedded frames refuse runtime start.

## Isolated diagnostic

The opted-in page shows presentation screen, status, writer, generation,
revision and whether the camp key is missing, present or inaccessible. A reload
button calls the runtime's authoritative `reload()`. The diagnostic does not
offer camp mutations and does not copy the player save onto another key.

## Blocker that stopped camp UI activation

Safe writable integration with the current park/camp UI would require
`camp.js` `createCamp` to stop writing `rootboundAfter.camp.v1`. That change is
out of scope. Activating the runtime while `createCamp` still runs would create
parallel writers. This patch therefore isolates opt-in behind a diagnostic
entry and skips `createCamp`.

## Remaining risks

- Diagnostic storage reads the real key and refuses every write. The legacy park can still change that key. Reload the diagnostic to see such changes.
- Starting Focus and between-battle Focus retention remain undecided.
- iPhone Home Screen lifecycle, Safari Web Locks and storage eviction still
  need a real device.
- `boot-modules.mjs` still does not export the RA-04F runtime.
