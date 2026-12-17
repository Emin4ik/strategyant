# Underground module integration contract (v0.2)
**Coordination issue:** #11. **Scope owner:** ChatGPT. Claude Code's active v0.1 branch is `feature/mvp-vertical-slice` (observed at 4bb4f22). The two v0.1 implementations diverged from the repository bootstrap. Do not merge both complete engines blindly. Choose the canonical v0.1 after reviewing both, then port the isolated module.

## Portable part
`src/underground.ts` has zero import dependencies and no DOM, engine, Node or external API requirements. It takes a seed and biome, four-resource wallet (`food, plant, protein, water`), external worker IDs, time in seconds, optional price/work/fungus multipliers. The latest isolated source is available on `feature/v020-underground-portable`; the integration demonstration is in `feature/v020-underground-colony`. A single-file source copy or the two portable-only commits can be brought into the canonical engine without overwriting any existing file. Do not cherry-pick the full adapter into Claude's different architecture.

## Claude's World adapter plan
Observed `src/sim/world.ts`: World has fixed-step DT=0.05, Player.res four-resource wallet, separate pheromone count (`pher`), popUsed/popCap, queenId, units/byId and spatial index. Implement a small adapter there:
1. Instantiate UndergroundColony per player from map seed + stable player ID. Store roster by external Unit.id, without duplicating units in surface arrays or byId. Worker enter order must travel to queen/entrance; use world pathfinder and normal orders to handle transit. Deposit cargo before transfer; on return, re-register in units/byId/spatial, outside the queen collision radius. Maintain population count including underground workers.
2. Call `underground.tick(DT, player.res, factionFungusMultiplier)` each fixed step; consume the returned completion/recall events. Use `bonusCap`, `foodSavings` and `rates` for host metrics. Costs are debited by queue methods; do not debit them twice.
3. Claude's engine already has hunger/consumption rules. Decide whether to replace or adapt that policy with `supplyTick`, not run two independent drains. Apply shortage damage through the standard combat/defeat pipeline; preserve Sandbox and difficulty choices.
4. Commands: queueDig(index, res, costFactor, workFactor), queueRoom(index, chamber, res, ...), cancel(index, res), admit(id), recall(id). Jobs progress only when workers arrive. Surface simulation continues.
5. Save: extend SaveData with snapshot per player, roster and shortage state, version bump and migration from existing v1. Use `UndergroundColony.restore` and ensure identity uniqueness across surface and underground units.
6. Render: use Claude's existing rendering/DOM conventions; `src/underground-ui.ts` in demo host is an example, not a portable dependency. Wire cell selection, queue, dig/build, recall and resource/capacity metrics.
7. Port the portable-domain test cases in `tests/underground.test.mjs`; tests importing demo Game are host adapter tests and need equivalents for World. Ensure deterministic simulation and AI use the same public commands.

## Invariants
- Bedrock and disconnected cells cannot be excavated; only connected tunnels may become chambers.
- One job per tile, one worker per job. Cost paid once; cancellation refunds unspent fraction. Jobs persist in saves.
- No duplicate unit IDs or population bypass through the underground transition.
- Four chamber effects: fungus food production requires water; wet cisterns produce more water; brood capacity +8; food reserve upkeep saving +12%, capped at 36%.
- Supply never goes below zero. Sustained deficit for 15 seconds starts queen damage if using the provided policy.
- Terrain is deterministic and biome-dependent and has a guaranteed adjacent wet seam. Underground topology is a logical local view, not a shared enemy cavern.
