# Expedition dodge

The player's former Guard control sends dodgePressed on pointer down or G. Use a fresh edge after cooldown. In the isolated session adapter, read frame.dodge.ready and send dodgePressed through controlTick. Exploration and combat use the same per-member timer. AI companions keep Guard.

At 60 Hz the default cooldown is 60 ticks from activation. A dodge covers 60 world pixels over 10 protected ticks, including the first tick. Stick direction locks on activation, with facing as fallback. Collision limits travel. No stamina or Focus cost or grant. Dodge interrupts a basic attack and locks other actions during movement. Wait for active skills to finish. Approaching a plant quickly can still alert it.

For testing future loadouts pass dodgeReductions: {hero: 0.25} at departure for 45 ticks. Supply the combined fractional reduction, capped by a provisional 18-tick cooldown floor. No items or abilities added. Keep the original departure for checkpoint validation.
