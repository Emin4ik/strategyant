# Development log

Newest entries first. Each agent or contributor adds a dated entry when they finish a
working session.

## 2026-12-17 — MVP vertical slice (branch `feature/mvp-vertical-slice`)

- Looked at `develop`, the open issues and the other agents' branches
  (`feature/core-engine`, `feature/user-interface`, `testing/automated-tests`,
  `docs/technical-architecture`, `fix/browser-qa*`). They hold a small prototype;
  this branch is a separate, fuller implementation of the section 18 MVP, built in
  its own branch so nothing of theirs is overwritten.
- Built the simulation first, headless, so it can be tested and balanced in Node.
- Balance passes from 4-AI headless runs:
  - Spiders were killing a third of all workers; wildlife now defends a territory,
    has a shorter leash and lower stats, and the AI clears lairs only with a group.
  - Food and later plant matter ran out first; bigger base fields, costs moved
    towards plant, AI farms and dynamic worker allocation.
  - The player started at the population cap; the queen chamber now gives 15.
- Added the renderer, HUD, menus and audio, then Vitest tests (14) and a Playwright
  smoke test in CI that saves screenshots of the running game.
