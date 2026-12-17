import { describe, expect, it } from 'vitest';
import { generateMap, isBlocked, TILE } from '../src/sim/map';
import { Pathfinder } from '../src/sim/path';

describe('map generation', () => {
  it('is deterministic for a seed', () => {
    const a = generateMap(77, 80, 4);
    const b = generateMap(77, 80, 4);
    expect(Array.from(a.map.tiles)).toEqual(Array.from(b.map.tiles));
    expect(a.nodes.length).toBe(b.nodes.length);
    expect(a.nodes.length).toBeGreaterThan(20);
  });

  it('keeps every start walkable and connected', () => {
    const { map } = generateMap(5, 100, 4);
    const pf = new Pathfinder(map);
    const [s0, ...rest] = map.starts;
    for (const s of map.starts) expect(isBlocked(map, s.x, s.y)).toBe(false);
    for (const s of rest) {
      const path = pf.find(s0.x * TILE, s0.y * TILE, s.x * TILE, s.y * TILE, 40000);
      expect(path).not.toBeNull();
      const gx = path![path!.length - 2], gy = path![path!.length - 1];
      expect(Math.hypot(gx - s.x * TILE, gy - s.y * TILE)).toBeLessThan(TILE * 2);
    }
  });
});

describe('pathfinder', () => {
  it('routes around obstacles', () => {
    const { map } = generateMap(9, 80, 2);
    const pf = new Pathfinder(map);
    const a = map.starts[0], b = map.center;
    const path = pf.find(a.x * TILE + 16, a.y * TILE + 16, b.x * TILE + 16, b.y * TILE + 16);
    expect(path).not.toBeNull();
    for (let i = 0; i < path!.length; i += 2) {
      expect(isBlocked(map, Math.floor(path![i] / TILE), Math.floor(path![i + 1] / TILE))).toBe(false);
    }
  });
});
