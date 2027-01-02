# RA-12B · Serapong path streaming

Use /review/ra-12b/?seed=ra-08 on the bundled preview. RA-12 remains separate.
The graph in route.mjs places eight existing room modules in four depth bands,
anchors content to local offsets, and rebuilds the links before collision generation.
Upper and lower branches gain pickups. Two paths have extra crates.
The central road remains open. No new enemies, encounter odds or campaign rewards.

scenery.mjs retains procedural paint instructions, a collision mask and shared
sprite assets. Only the local ground tiles have resident backing canvases.
Visible tiles load synchronously, one nearby tile preloads per frame, and
distant tiles are discarded. Room simulation records stay in memory. In debug
mode window.__ra08.scenery() exposes counts. Test fast reversals on device.

The isolated ra12b key stores mutable run data. Restore reconstructs layout
by seed and routeVersion. Bump the version before changing generator geometry
or identifiers. Keep old layouts available before any campaign integration.
