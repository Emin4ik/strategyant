# Known limitations / bugs
- Local Chromium smoke passed after installing a temporary browser binary from npm. Remote CI and review are still required before integration.
- Pathfinding is a basic grid plus local steering; tight clusters can snag and need more exhaustive collision testing.
- Seeded initial maps are deterministic, but restoring resets RNG state; exact subsequent AI replay is not guaranteed.
- Three biome variants currently differ mainly by terrain palette; map obstacles use a common layout.
- Surface construction is still proximity-based, rather than worker-ordered. Underground construction now uses real worker jobs; underground terrain is per-colony local topology, not a shared cavern battlefield. No enemy underground combat, flooding or collapse yet.
- Food/water consumption and room rates are initial balance values, not validated through long campaign play.
- Two independent v0.1 engine implementations exist; the v0.2 integration demo targets the earlier Canvas/TypeScript host, not Claude’s World. Portable domain integration remains pending.
- Faction-exclusive units, campaign, survival, conquest, multiplayer, ecology/weather and complex AI personalities are not implemented.
- Performance test measures logic, not FPS or memory on browser hardware.
