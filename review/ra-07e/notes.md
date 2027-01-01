# RA-07E · Companion exploration

Opt in by replacing createScout and stepScout with createPatrol and stepPatrol from companions.mjs. Pass the same input, fixed tick and landscape blocks. No change to RA-07B, C or D callers.

Supply capacity by traveller ID in whole weight units and nodes as an array of {id,x,y,material,quantity,weight}. Weight is per unit. No pickups or capacity are invented by default. Place nodes on clear ground. Read remaining nodes from state.nodes, never respawn them from config. Packs carry load, limit and cargo for each ID, including downed members. Load here covers patrol pickups only. Supply spare capacity after starting equipment. Keep cargo in the run until actual extraction rules resolve it. No wallet writes.

Use setStance(state,actorId,stance) and retain its return. Only living NPCs act on these preferences. Combat tactics stay separate. Provisional behaviours:

- passive (default) leaves engagement to the player and enemy sensing
- defensive intervenes when a close threat has at least half alert
- opportunistic engages a lone nearby foe at half health or better
- aggressive initiates from farther away, even against groups

A companion needs a sight line and proximity to initiate. This starts ordinary combat without free hits. Player detection and manual ambush take priority. Follower movement does not add detection noise yet.

Draw detours from actor coordinates and pack.task (kind, id, x, y, ticks). Work takes 18 ticks at the target. Mark sites by site/<kind> using RA-07A sites. investigated is a discovery hint, never a replacement for the player's own Inspect action. Events gathered, investigated and companion-engaged are one-shot presentation cues. Rebuild from state after resume.

Grok checks pending: turns around dense vegetation, interrupted gathering, four-person reservations, mobile stance controls, return from defeat and mid-task restore. Detours require a direct route. Long-range regrouping still relies on RA-07C breadcrumbs.
