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

## 2026-12-17 — v0.2 underground expansion
- Synced GitHub; Claude Code active in feature/mvp-vertical-slice, commit 4bb4f22 observed. Separate TS/Vite World architecture; no edits/merges to his branch. Opened coordination #11. Chose portable pure domain module plus working adapter on verified demo base d0f7d3a.
- Portable-core checkpoint published; introduced deterministic terrain, connected dig/build, paid queues, worker routes and cancel/recall, four chamber effects, safe inventory/snapshot validation, supply policy. Added host layer transfer and AI; new UI, v1→v2-compatible save migration, standalone build.
- Tested all earlier 13 mechanics plus 17 underground/supply/transfer/persistence checks: **30/30 passed**. Last unit simulation performance: 200 additional units for 3 simulated seconds in ~98 ms, excludes rendering. TypeScript no-emit passed.
- Chromium exercised both old surface and new underground browser scenario: menu, training, surface movement/construction, layer switch, real worker transit, connected dig, cistern/fungus/nursery/cache effects, refund/cancel, save/load and recall, no page errors. Inspected screenshots 1440×900 and 1024×768; compact breakpoint adjusted.
- Pending canonical-engine integration, remote CI and review. Surface worker-specific construction and shared underground combat are not implemented.
