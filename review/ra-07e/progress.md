# Serapong mechanics progress

- RA-07C b14ef50 added continuous travel and combat.
- RA-07D 684202a added awareness and a deliberate opening strike.
- RA-07E adds optional companion detours, individual cargo and stances. Targeted simulation checked one pickup at capacity, passive versus aggressive behaviour and cargo retention at combat entry. No renderer activation.

Next work should preserve stepPatrol → stepScout → stepTrail. Prioritize solid cover during attacks and pursuit, then extraction and run continuity. Preserve the ability to run C and D independently. Keep the morning handoff separate from renderer work.

- RA-07E landed at 7ff885c. RA-07F adds optional stepField over stepPatrol with cover-aware battle and short detours. No change to the renderer entry point. See ra-07f/notes.md. Next address extraction and run continuity, keeping stepField as the field tick.

- RA-07F landed at 3e102e8. RA-07G adds a run wrapper, two provisional exits, item-based extraction, defeat reports and a snapshot codec. Next add isolated save/reload integration, lifecycle and writer handling without touching campaign data. Keep run.result authoritative over field.mode. See ra-07g/notes.md.

- RA-07G landed at 9e80606. RA-07H adds an isolated session and explicit lifecycle integration. See ra-07h/notes.md. No campaign access or renderer activation. Next consolidate the morning handoff and provide a stable reproducible opt-in departure fixture for renderer integration. Keep production untouched.

- RA-07H landed at 5ea2387. RA-07I adds the two-character field integration entry, distinct skill and Guard controls and paused tactic commits. See review/ra-07i/README.md for the morning handoff. Renderer branch remains separate.
