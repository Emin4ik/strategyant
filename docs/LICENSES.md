# Licenses and assets

## Project
Code, procedural art and synthesized audio in this repository are original work for
Ant Empire: Colony Wars. No graphics, sounds, music, names or level designs were
copied from other games.

## Assets
- **Graphics:** drawn at runtime with Canvas 2D paths in `src/render/art.ts`. No
  image files.
- **Sound and music:** generated at runtime with WebAudio oscillators, noise and
  filters in `src/audio/audio.ts`. No audio files.
- **Fonts:** system font stack only.

## Development dependencies (not shipped in the game bundle)
| Package | License |
| --- | --- |
| typescript | Apache-2.0 |
| vite | MIT |
| vitest | MIT |
| happy-dom | MIT |
| @playwright/test | Apache-2.0 |
| eslint, @eslint/js, typescript-eslint, globals | MIT |
| vite-node (run on demand with npx for balance scripts) | MIT |

If you add a third-party asset, list it here with its source and license before
merging.
