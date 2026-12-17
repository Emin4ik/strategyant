# Testing

| Layer | Tool | Where | Command |
| --- | --- | --- | --- |
| Types | TypeScript strict | all | `npm run typecheck` |
| Lint | ESLint + typescript-eslint | all | `npm run lint` |
| Unit and integration | Vitest (Node) | `tests/*.test.ts` | `npm test` |
| UI | Vitest + happy-dom with a stub canvas | `tests/ui.test.ts` | `npm test` |
| Browser gameplay | Playwright, Chromium | `e2e/` | `npm run test:e2e` |
| Balance | headless 4-AI runs | `tools/sim.debug.ts` | `npx vite-node tools/sim.debug.ts` |

## What is covered
- Map generation is deterministic and every start position is connected.
- Pathfinding avoids blocked tiles.
- Workers gather and deliver; training, building and population caps work.
- Combat: a squad kills a spider; killing a queen eliminates a colony; losing your
  own queen is a defeat.
- Fog of war hides the enemy base at the start.
- Save and load round-trip a running game and the loaded game keeps running.
- Four AI colonies play 8 minutes without errors, build bases and fight, inside a
  time budget (performance check).
- Survival mode spawns waves.
- UI: main menu → skirmish setup → game, selection shows the command card, pause
  menu opens, quitting returns to the menu.
- Browser: the same flow in real Chromium with screenshots saved as a CI artifact
  (`e2e-screenshots`) and a check that no page errors were logged.

## CI
`.github/workflows/ci.yml` runs on every push and pull request: typecheck, lint,
tests, build, `npm audit` (high severity, production deps) and the Playwright test.
`.github/workflows/pages.yml` deploys `dist/` to GitHub Pages on pushes to `main`.
