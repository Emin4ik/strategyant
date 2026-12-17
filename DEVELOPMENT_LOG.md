# Development log
## 2026-12-17 — initial vertical slice
Repository found empty; initialized main with administrative README, created develop, and opened Issue #1. Work occurs in separate core, interface, testing and documentation branches. Main has no game development commits.
- Chose original Canvas 2D rendering and dependency-free TypeScript with Node 24 type stripping. Rendering and simulation separated; folders src, tests and scripts. No third-party game asset copy.
- Core: finite gathering/deposit, faction stats, building validation, training, research, fighting, victory, AI raids, neutral spider, grid navigation, spatial bucket queries, fog, save format.
- UI: faction/map/difficulty/mode setup, commands, drag selection, minimap, info panel, tutorial, save/load, pause/outcome, opt-in audio.
- 13 engine tests passed locally; 200 additional units simulated for 3 seconds in ~97 ms on the execution host (no rendering).
- Browser attempt: cloud browser cannot reach local server; local Chromium executable is a missing-binary wrapper; Playwright download denied by network. Browser smoke test is committed for CI and should be reviewed before merge.
- Direct git clone succeeds with configured certificate bundle; direct git push needs unavailable credentials. Remote Git objects/refs written through authorized GitHub connector instead; no forced update.
- Fixed ambiguous A/S camera conflicts: arrow keys are camera pan; A/S are attack-move/stop.

## Browser QA follow-up
- Successfully obtained a temporary Chromium from the npm registry (not a game dependency). Ran Playwright smoke: menu, faction, training, construction, drag selection, move orders, save/load, HUD, zero page errors. Standalone local file opened and reached battlefield successfully.
- TypeScript 5.9.3 no-emit checking passed. All 13 engine tests repeated successfully (~0.94 s; 200 extra units, 3s simulated in ~107 ms).
- Corrected smoke assertion: HUD wrapper has fixed-position children and no box; actual topbar visibility checked instead. Visually inspected at 1440×900; tightened title, softened fog and clamped camera so no large off-map blank area initially. Also guarded LocalStorage access.
- Remote CI/review still pending.
