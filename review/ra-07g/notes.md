# RA-07G · Expedition boundaries

Opt-in pure run layer. No live storage, payout, rescue penalty, new item type or renderer changes.

- startRun(config) takes the RA-07E departure plus a unique runId and an optional emergencyItems array of unique item instance IDs already allocated to this run. Capacity is spare capacity after starting equipment. No items are supplied by default.
- tickRun(run,input,blocks) advances one fixed field tick. Render state.field with existing controls. changeStance(run,id,stance) returns the updated run. Never tick field directly underneath this wrapper.
- exitOptions(run,blocks) returns stamped choices. Show a deliberate confirmation and pause ticks while it is open. Cancel without mutation. confirmExit(run,choice,blocks) returns state and events. Accept only a run-ended event as a new outcome. Reject stale UI after any tick, stance change or completion. Always supply the original landscape blocks.
- Provisional exits are at the southern start and the harbour approach. Their radius is 38 world pixels with line of sight, outside combat. Emergency extraction is provisionally allowed during combat and consumes one specified item from the run. Neither winning a skirmish nor arriving at an exit automatically ends a run.
- run.result freezes the entire run even if field.mode still says combat. Stop rendering controls and present runReport(run) on load. A report lists carried goods, not an approved reward. Treat defeat separately. Use result.id for a future durable settlement receipt.

## Continuity

encodeRun(run) produces a versioned JSON string. decodeRun(raw,originalConfig,blocks) requires the trusted departure and returns state only. Restore recreates neither encounters nor presentation events. Keep raw data on any exception. Never replace unreadable or newer snapshots. The checks cover basic corruption and internal consistency, not tamper resistance or detecting rollback to an older valid revision. Keep the departure and geometry version stable. The host still needs isolated persistence, writer ownership and lifecycle handling.

Focused simulation checked trailhead exit, stale choice rejection, identical next tick across mid-combat round trip, emergency item consumption, repeated confirmation, frozen terminal state and defeat restoration. Browser, device, mixed enemy and long session coverage remain with Grok.
