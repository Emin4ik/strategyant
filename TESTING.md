# Validation
Run Node.js 24+: `npm run check`. Local result on 2026-12-17: **13 passed / 0 failed**, total test time ~0.81 seconds. Coverage: faction definitions and seeded map, economy, building validation and production, rally/cap/formation, grid path, AI production, spider attacks both teams, victory and defeat, fog reveal, research, save/load, 200-unit bounded simulation.
200 additional active units for 3 simulated seconds: ~97 ms observed; repeat on target hardware. This is not a rendering benchmark.

Browser smoke (requires Chromium):
1. `npm run dev` in separate terminal.
2. `pip install playwright && python -m playwright install chromium`.
3. `python tests/browser_smoke.py`.
Checks menu, faction change, unit training, construction placement, save/load and page errors. Local test could not run: Chromium executable unavailable; download blocked. CI is configured to run this and TypeScript type validation; do not claim pass until CI reports it.
Manual: drag-select, contextual orders, patrol/hold/stop, camera and minimap, construction feedback, queue, save/load, enemy raid, spider, both outcomes, settings and responsiveness.
