# Changelog
## v0.2.0 — underground expansion preview (2026-12-17)
- Added a seeded 15×11 underground layer with soil, clay, bedrock, aquifers, contiguous tunnel pathfinding, paid excavation and chamber construction.
- Workers physically travel to the queen entrance, keep identity/population on transfer, execute queued jobs, and return to surface via recall. Multiple workers operate concurrently; cancel refunds unspent materials.
- Fungus gardens, wet/dry cisterns, brood chambers and reserves bind to live economy/capacity. Both colonies pay food/water upkeep; queen damage follows prolonged shortages. AI sends workers and develops its underground.
- Added v2 saves including underground roster, terrain, queues, paths and deficits; v1 migration supported.
- Added interactive underground view / U shortcut, 17 new automated tests and a new Chromium scenario; 30 engine tests passed, TypeScript passed, both browser smoke scenarios passed locally.
- No stable release or cross-branch merge. Claude’s separate engine is untouched; portable module contract documented.
## v0.1.0 — preview (2026-12-17)
- Implemented real-time simulation, six faction profiles, five finite resources, autonomous worker economy, seven chambers, five playable ant unit classes, hostile spider, enemy AI and five difficulty multipliers.
- Added procedural terrain, three biome palettes, original Canvas ant artwork, selection, formations, command groups, research, population cap, production queues, fog, minimap, local save/load, skirmish and sandbox.
- Implemented opt-in synthesized effects, ambient soundtrack and independent audio sliders.
- Added 13 automated engine tests, browser smoke script, TypeScript config, CI, Pages release workflow and standalone preview build.
- Local browser smoke, standalone file launch and TypeScript validation passed. Fixed menu headline overflow, fog edges and camera framing. Remote CI/review pending; no claim of stable release.
