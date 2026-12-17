# Known limitations / bugs
- Local Chromium smoke passed after installing a temporary browser binary from npm. Remote CI and review are still required before integration.
- Pathfinding is a basic grid plus local steering; tight clusters can snag and need more exhaustive collision testing.
- Seeded initial maps are deterministic, but restoring resets RNG state; exact subsequent AI replay is not guaranteed.
- Three biome variants currently differ mainly by terrain palette; map obstacles use a common layout.
- Construction is proximity-based rather than worker-ordered; no underground layer, terrain destruction or supply upkeep.
- Faction-exclusive units, campaign, survival, conquest, multiplayer, ecology/weather and complex AI personalities are not implemented.
- Performance test measures logic, not FPS or memory on browser hardware.
