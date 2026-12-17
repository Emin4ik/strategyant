import { createGame } from '../src/sim/game';
import type { GameConfig } from '../src/sim/types';
import type { World } from '../src/sim/world';

export function cfg(over: Partial<GameConfig> = {}): GameConfig {
  return {
    mode: 'skirmish',
    seed: 1234,
    mapSize: 'small',
    startRes: 'standard',
    players: [
      { faction: 'black', ai: false, difficulty: 'normal' },
      { faction: 'fire', ai: true, difficulty: 'normal' },
    ],
    ...over,
  };
}

export function run(w: World, seconds: number) {
  const ticks = Math.round(seconds * 20);
  for (let i = 0; i < ticks && !w.over; i++) {
    w.update();
    w.events.length = 0;
  }
}

export const game = (over: Partial<GameConfig> = {}) => createGame(cfg(over));
