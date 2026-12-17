# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - playable MVP (feature/mvp-vertical-slice)

### Added
- Deterministic fixed-step simulation (20 ticks per second) with units, chambers,
  resources, projectiles, research, abilities, fog of war and day/night.
- Six factions with stat bonuses, a unique unit and a colony ability each.
- Procedural map generator with start positions, resource fields, obstacles, water
  and wildlife lairs.
- A* pathfinding with line-of-sight smoothing, a per-tick path budget and a spatial
  hash for neighbour queries.
- Enemy AI colonies with four play styles and five difficulty levels.
- Hostile wildlife with territories, plus aphid herds that produce honeydew.
- Skirmish and survival modes, victory and defeat, end-of-game statistics.
- Canvas renderer with procedural ant, creature, chamber and terrain art, particles,
  interpolation, minimap and fog.
- HUD: resource bar, selection panel, command card with hotkeys and tooltips,
  production queues, alerts and tutorial hints.
- Main menu, skirmish and survival setup, settings, how to play, pause menu with
  save and load in four slots.
- WebAudio sound effects, generative music and ambience with separate volumes.
- Vitest unit, integration and UI tests, Playwright browser smoke test, CI and a
  GitHub Pages workflow for `main`.
