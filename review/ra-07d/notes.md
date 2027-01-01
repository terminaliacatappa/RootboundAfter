# Old Footpath · sensing and first strikes

Optional simulation entry point. Existing RA-07C callers retain the same behaviour. Use createScout(config) and stepScout(state,input,blocks) at 60 Hz in place of createTrail and stepTrail. Always pass the live landscape blocks.

In exploration, awareness contains cues keyed by enemy id, sorted nearest first. Show alert (0 to 1) through plant motion. The reason is sight, vibration, contact or null while settling. Show an Attack prompt when any cue is inReach. Use a fresh attackPressed edge, never a held interaction. Successful ambushes execute a real aimed swing once. Render the attack events from that very transition tick. Do not simulate a second attack or apply extra damage.

The first fully alert enemy wins simultaneous detection. The alert and ambush events identify the relevant plant by actorId. The alert opening shortens enemy idle by up to 12 ticks. An ambush adds 18 ticks. Telegraph timing is unchanged. Numbers are provisional. Running noise uses actual displacement. Only the controlled animal currently contributes. Sight checks solid rectangles. Running vibrations can cross cover. Enemy pursuit and projectile collision with solid cover still need work.

Initial headless check with Freddie approaching the bend directly produced a walk-up ambush and a running alert. No browser or device test yet.
