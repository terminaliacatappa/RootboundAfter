# RA-07F · Cover and pursuit

Use createPatrol from RA-07E and stepField(state,input,blocks) from terrain.mjs. Pass the same RA-07A landscape blocks throughout the run. No extra setup, timer, persistent geometry or new controls. Empty geometry retains the previous simulation. The resolver is also passed through the opening ambush tick.

Solid centre-line cover blocks strikes, Thorn, Blade, Drain, Surge and Flurry. Blocked hits never award hit effects. A spore sweeps against cover expanded by its radius. Listen for projectile-expire with reason cover and retire its sprite. Cover takes priority on the same tick. Telegraph artwork may still overlap scenery. Use createTerrain(blocks).blocked(origin,target) to check individual sight lines. No need to serialize the helper.

Plants use their existing speeds and seek corners of obstructions before starting a telegraph. The search is limited to 20 expansions per approaching enemy per tick. Enclosed targets and complex overlapping obstructions can stall pursuit. No pathfinding for companions yet. Footprint matches the trail walker. The terrain resolver is for the current four trail species only. Keep using the expedition boss simulation for Banyan.

Focused check against a rectangular obstacle verified a blocked opening strike, unobstructed hit control, spore expiration, no transient terrain on the returned arena, and Mimosa moving around cover before telegraphing. Still needs mixed plant, dense obstacle, older arena regression and device performance checks from Grok.
