# Ant Empire: Colony Wars

Build. Evolve. Survive. Conquer.

A real-time strategy game for the browser. You lead an ant colony: gather food, plant
matter, protein and water, dig chambers, raise an army and defeat rival colonies, while
spiders, wasps and antlions hunt anything that strays too far from home.

Active development belongs on `develop` and dedicated feature branches; `main` is
reserved for stable releases.

## Play

```bash
npm ci
npm run dev        # http://localhost:5173
```

`npm run build` writes a static build to `dist/` that runs from any web server or
GitHub Pages.

### What is in v0.1.0 (playable MVP)

- Main menu, skirmish setup (faction, 1–3 rival colonies, difficulty, map size,
  starting resources, seed), survival mode, how-to-play, settings, credits.
- Six factions with their own bonuses, unique unit and colony ability: Black, Fire,
  Army, Carpenter, Leafcutter and Weaver ants.
- Procedurally generated maps with rocks, water, grass, leaves, seeds, honeydew,
  carcasses and aphid herds.
- Gathering with workers that carry cargo home, 11 chamber types, unit queues,
  rally points, 8 research upgrades, population limits.
- RTS controls: click and box select, control groups, smart right-click, attack-move,
  patrol, hold, stop, build menu, hotkeys, minimap, edge scroll and zoom.
- Real-time combat with melee, ranged projectiles, armour, damage bonuses, towers
  and healing.
- Enemy AI colonies with four styles (economic, aggressive, defensive, swarm) and
  five difficulties.
- Hostile wildlife: spiders, beetles, wasps, antlions, mantises, centipedes.
- Day and night cycle, fog of war, victory and defeat, stats screen.
- Save and load (4 slots, browser storage).
- Synthesized sound effects, generative music and ambience with separate volume
  controls.

See [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) for rules and
[docs/ROADMAP.md](docs/ROADMAP.md) for what comes next.

### Controls

| Action | Input |
| --- | --- |
| Select / box select | Left click / drag |
| Add to selection | Shift + click |
| Select all of a type | Double click or Ctrl + click |
| Move, gather, attack, build (smart) | Right click |
| Attack-move / patrol / stop / hold | A / P / S / H |
| Build menu (worker) | B |
| Control groups | Ctrl + 1–9 to set, 1–9 to recall (twice to centre) |
| Idle worker | . or F1 |
| Colony ability | X |
| Camera | Arrow keys, screen edges, middle drag, mouse wheel to zoom |
| Pause and menu | Esc or F10 |

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run typecheck` | TypeScript strict check |
| `npm run lint` | ESLint |
| `npm test` | Unit, integration and UI tests (Vitest) |
| `npm run test:e2e` | Browser gameplay smoke test (Playwright, needs `npx playwright install chromium`) |
| `npm run build` | Production build into `dist/` |

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing the engine and
[docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) before opening a pull request.

## Documentation

[CHANGELOG](docs/CHANGELOG.md) ·
[ROADMAP](docs/ROADMAP.md) ·
[TODO](docs/TODO.md) ·
[DEVELOPMENT_LOG](docs/DEVELOPMENT_LOG.md) ·
[GAME_DESIGN](docs/GAME_DESIGN.md) ·
[ARCHITECTURE](docs/ARCHITECTURE.md) ·
[BUGS](docs/BUGS.md) ·
[TESTING](docs/TESTING.md) ·
[CONTRIBUTING](docs/CONTRIBUTING.md) ·
[AGENTS](docs/AGENTS.md) ·
[LICENSES](docs/LICENSES.md)

## License

All code, art (drawn procedurally in code) and sound (synthesized at runtime) are
original to this project. See [docs/LICENSES.md](docs/LICENSES.md).
