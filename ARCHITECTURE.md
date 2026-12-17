# Technical architecture
- src/data.ts: faction, unit/building, technology, resource and biome definitions.
- src/engine.ts: world state, IDs, wallets, construction, unit queues, spatial buckets, navigation grid, orders, AI scheduling, combat, fog and versioned JSON saves. Game uses an entity model with reusable systems, not full ECS.
- src/render.ts: baked procedural ground texture, anatomy/legs, chamber renderers, terrain, fog, selection overlay and minimap.
- src/main.ts: DOM controls, camera/keyboard, commands, LocalStorage, WebAudio and animation loop.
- scripts/build.mjs: dependency-free Node 24 native TS type stripping into dist; native type stripping is experimental and does not type-check.
- scripts/standalone.mjs: bundles known modules into a single offline HTML. CI includes actual TypeScript checking and browser smoke.
- tests: deterministic mechanics tests and optional browser integration.

Spatial buckets reduce local combat/collision scans. Grid A* uses orthogonal neighbors; routes recompute when needed. Simulation advances in clamped frame steps, not deterministic lockstep. Wall-clock effects, rendering and AI can be separated for future multiplayer. No server or accounts needed.

## v0.2 underground
- src/underground.ts is a dependency-free domain module with deterministic seeded terrain, BFS connectivity, worker routes, job IDs, costs, production and supply policy. It is portable to the other engine.
- src/engine.ts integrates actual worker identity/roster transfer, population, AI and symmetric supply, while the surface keeps running. Saves version 2; version 1 migrates from empty 3×3 tunnel grid.
- src/underground-ui.ts renders a dedicated view and dispatches commands, never fabricating resources. It is demo-host-specific.
- docs/UNDERGROUND_PORT.md documents Claude World adapter and prevents double-charging / dual hunger policies.
