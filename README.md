# Ant Empire: Colony Wars
**Build. Evolve. Survive. Conquer.**

An original browser RTS featuring ant colonies, a living garden, economic expansion, and real-time insect warfare. Version **0.2.0 preview**; not the full design yet.

## Run locally
Requires Node.js 24+; no game runtime packages or API keys.

```sh
npm run dev
```

Open http://localhost:4173. Select **New skirmish**, choose a faction, and start. Alternatively run `node scripts/standalone.mjs` to produce `dist/ant-empire.html`, an offline single HTML file.

## Play
- Left-click or drag-select; Shift-click adds/removes units.
- Right-click terrain to move, enemy to attack, resource to gather, or set a building rally.
- Select queen or War Chamber to queue units. Build tab places structures near friendly completed buildings.
- A = attack-move, P = patrol, H = hold, S = stop, B = construction, Space = center queen.
- Ctrl/Command+1–9 registers a control group, 1–9 selects it. Arrow keys pan; scroll zooms; click minimap to jump.
- Workers auto-forage. Protect your queen; destroy the rival queen. The central spider attacks both colonies.
- Press **U** / Underground to open the live underground colony. Send workers below, select adjacent soil/aquifer and excavate; build a chamber on connected tunnels. Recall workers to return them to surface foraging. Surface combat continues while underground.
- Food and water are consumed by colony population. Build a cistern, fungus garden, brood chamber or food reserve to sustain expansion.
- Save uses LocalStorage; pause menu and field manual available. Sound is opt-in.

## Validate
```sh
npm run check
```
Browser test: start server, install Python Playwright and Chromium, then run `python tests/browser_smoke.py` and `python tests/underground_browser.py`.
See [TESTING.md](TESTING.md), [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md).

## Parallel development
Claude Code has a separate v0.1 implementation in `feature/mvp-vertical-slice`. The portable underground core is isolated from both engines. See [integration contract](docs/UNDERGROUND_PORT.md); do not blindly merge the two roots or overwrite Claude’s files.

## Branches
`main` = stable only, `develop` = integration; dedicated feature/testing/docs branches target develop. Review and green CI before integration. GitHub Pages workflow is ready for stable main after enabling Pages → GitHub Actions in repository settings.
