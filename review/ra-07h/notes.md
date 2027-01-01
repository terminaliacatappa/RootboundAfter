# RA-07H · Isolated field session

Opt-in module. There is no automatic startup, campaign access or renderer activation. Use one createFieldSession({config,blocks,mapVersion,storage,locks}) per live run. Supply the original JSON-safe RA-07G departure (including stable runId), immutable RA-07A blocks, a stable map revision string and guarded references to browser storage and Web Locks. Use a disposable playtest origin. Each run uses rootboundAfter.playtest.footpath.v1.<encoded runId> and its own .writer lock. The host must retain the original departure and run ID across reloads. There is no active-run registry or deletion policy yet.

## Renderer contract

1. Call attach(document,window,notify) once. Retain its returned detach function. Call await open() if visible. Hidden startup waits for visibility. In notify cancel queued frames and input, clear the tick accumulator, and render the returned view. Do not add another writer or save listener.
2. Each call returns {status,reason,epoch,token,run,savedSeq,events}. Render run.field as read-only. Feed the latest token to every command. Old taps keep their original tokens. Animate only the returned events of a successful command. getState() always returns an empty event list.
3. missing offers begin(token), which commits the first frame. paused offers resume(token). Only playing accepts tick(token,input), once per fixed 60 Hz tick. Feed its returned token into the next tick. Stop immediately on any other status.
4. pause() flushes dirty movement before showing a map, inspection, stance or exit menu. Use stance(token,id,value) and render fresh options() after changes. Freeze the clock during confirmation. leave(renderedChoice) spends an item or resolves a valid exit only once. finished shows runReport(run) even when field.mode still says combat. No payouts.
5. busy and unsupported are read-only. Try open() again after another tab releases the writer. failed exposes the last saved run and allows retry(token) to commit the same candidate without replay. Suspend discards failed speculative work. uncertain or conflict requires open() to reread storage. Invalid, incompatible, future or inaccessible data is never replaced. Do not create a fresh run automatically to bypass errors.
6. suspend() invalidates controls, flushes pending movement and releases ownership. On return the lifecycle handler reloads authoritatively, leaving active runs paused. Detach when leaving. Do not use this module in a preview iframe.

All event-bearing ticks, settings, starts, exits, explicit pauses and outcomes commit immediately. Quiet travel batches up to 30 ticks, so abrupt termination may rewind less than half a second of quiet movement. The adapter checks expected raw bytes and verifies writes by reading back. The codec runs before every write. Performance during dense combat still needs profiling.

Targeted in-memory checks covered missing/no write, competing writers, travel to combat, opening-group victory, suspension, paused recovery, failed emergency exit, retry and terminal reload. Browser lifecycle races, eviction, uncertain writes, Web Locks and device performance need Grok coverage.
