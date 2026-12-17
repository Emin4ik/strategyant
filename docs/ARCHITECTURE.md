# Architecture

TypeScript (strict), Vite, HTML5 Canvas 2D and WebAudio. No runtime dependencies.

```
src/
  sim/        Pure game logic, no DOM. Runs in Node for tests and balance scripts.
    types.ts    Shared types (Unit, Building, Node, Player config, events)
    data.ts     Data-driven content: units, chambers, research, factions, creatures
    rng.ts      mulberry32 seeded PRNG
    map.ts      Tile map + procedural generator (value noise, start positions, nodes)
    path.ts     A* on the tile grid with line-of-sight smoothing
    spatial.ts  Uniform spatial hash for neighbour and range queries
    world.ts    The World: entities, orders, combat, economy, fog, events, victory
    ai.ts       AI colony controllers (economy, build order, army, attacks)
    game.ts     createGame(config), serialize/deserialize, save slots
  render/     Canvas drawing
    art.ts      Procedural vector art for ants, creatures, chambers, nodes
    renderer.ts Camera, terrain chunk cache, interpolation, fog, particles, minimap
  audio/      WebAudio SFX, generative music, ambience
  ui/         DOM HUD, menus, input handling, game session loop
  main.ts     App shell: menus <-> game sessions, settings
tests/        Vitest (Node for the sim, happy-dom for the UI)
e2e/          Playwright browser smoke test
tools/        Headless balance scripts (npx vite-node tools/sim.debug.ts)
```

## Simulation

- **Fixed step.** `World.update()` advances exactly 1/20 s. The UI accumulates real
  time and runs at most 8 steps per frame; rendering interpolates between the last
  two snapshots, so the game looks smooth at any frame rate.
- **Deterministic.** All randomness comes from the seeded PRNG, so the same config
  and the same commands give the same game. This is the base for future replays and
  lockstep multiplayer.
- **Entities.** Plain objects in arrays (`units`, `buildings`, `nodes`) with an id
  map. Behaviour lives in systems inside `World` rather than in class methods,
  which keeps the data serializable (an ECS-like layout without the boilerplate).
- **Orders.** Each unit has an order (`move`, `attackMove`, `attack`, `gather`,
  `return`, `build`, `patrol`, `hold`…) and an optional queue. Commands from the
  player and the AI go through the same `cmd*` methods.
- **Pathfinding.** A* with an octile heuristic, corner-cutting prevention and LOS
  smoothing. Requests go through a queue with a node budget per tick so a big
  selection cannot stall a frame. Group moves spread targets in a formation.
- **Spatial hash.** 64 px cells rebuilt each tick; used for separation, target
  acquisition, splash and auras.
- **Fog of war.** Per player `vis` and `explored` byte grids per tile, recomputed
  from unit and chamber vision each few ticks.
- **Events.** The world pushes events (hit, death, built, trained, alert…) that the
  UI turns into sounds, particles and notices, so the sim never touches the DOM.

## Rendering
Terrain is drawn once into 16×16-tile chunk canvases. Each frame draws visible
chunks, then nodes, chambers, units and projectiles sorted by y, then particles,
fog (one ImageData scaled up with smoothing) and a day/night tint. All art is
procedural, drawn with paths, so it scales with zoom and team colours.

## Saving
`serialize(world)` writes plain JSON (fog explored grids are run-length encoded).
Slots live in `localStorage` under `antEmpire.save.N`.

## Performance targets
Hundreds of units: the 4-AI headless test runs about 140 units at 0.05–0.35 ms per
tick in Node, far below the 50 ms budget.
