# Validation
Run Node.js 24+: `npm run check`. Local result on 2026-12-17: **13 passed / 0 failed**, total test time ~0.94 seconds. Coverage: faction definitions and seeded map, economy, building validation and production, rally/cap/formation, grid path, AI production, spider attacks both teams, victory and defeat, fog reveal, research, save/load, 200-unit bounded simulation.
200 additional active units for 3 simulated seconds: ~97–107 ms observed; repeat on target hardware. This is not a rendering benchmark.

Browser smoke (requires Chromium):
1. `npm run dev` in separate terminal.
2. `pip install playwright && python -m playwright install chromium`.
3. `python tests/browser_smoke.py`.
Checks menu, faction change, unit training, construction placement, drag selection, contextual movement, save/load and page errors. **Passed locally** in headless Chromium (npm-provided @sparticuz/chromium; the default browser download was blocked). TypeScript 5.9.3 `tsc --noEmit` also passed. Offline `file://` standalone preview launched and reached the live battlefield without page errors. Visual inspection at 1440×900 completed. Remote GitHub CI still needs verification before merge.
Manual: drag-select, contextual orders, patrol/hold/stop, camera and minimap, construction feedback, queue, save/load, enemy raid, spider, both outcomes, settings and responsiveness.
