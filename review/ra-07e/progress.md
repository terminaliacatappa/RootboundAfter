# Serapong mechanics progress

- RA-07C b14ef50 added continuous travel and combat.
- RA-07D 684202a added awareness and a deliberate opening strike.
- RA-07E adds optional companion detours, individual cargo and stances. Targeted simulation checked one pickup at capacity, passive versus aggressive behaviour and cargo retention at combat entry. No renderer activation.

Next work should preserve stepPatrol → stepScout → stepTrail. Prioritize solid cover during attacks and pursuit, then extraction and run continuity. Preserve the ability to run C and D independently. Keep the morning handoff separate from renderer work.
