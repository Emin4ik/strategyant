# Contributing

1. Sync: `git fetch origin && git checkout develop && git pull`.
2. Open or pick a GitHub issue describing the change.
3. Branch from `develop`: `feature/…`, `fix/…`, `docs/…`, `testing/…`.
4. Implement with tests. Keep the simulation free of DOM code.
5. Run `npm run typecheck && npm run lint && npm test && npm run build`.
6. Update docs: CHANGELOG (Unreleased), DEVELOPMENT_LOG, and BUGS/TODO if relevant.
7. Commit with [Conventional Commits](https://www.conventionalcommits.org/)
   (`feat(ai): …`, `fix(ui): …`, `docs: …`). Push early and often.
8. Open a pull request into `develop`. Merge only after CI passes and a review.
9. `main` receives reviewed releases from `develop` and is tagged `vX.Y.Z`.

Never commit secrets, `node_modules/`, `dist/` or test output. Never force-push
shared branches or delete someone else's branch.

## Adding content
Units, chambers, research and factions are data in `src/sim/data.ts`. Art is in
`src/render/art.ts` keyed by the `art` field. Give every new action a hotkey and a
tooltip, and add a test for its rules.
